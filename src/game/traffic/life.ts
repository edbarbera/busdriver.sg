// Who is on the road: which vehicle for this street and hour, where it may appear, when it goes.
import * as THREE from 'three';
import { rng } from '../../core/shared';
import type { CarKind } from '../../core/types';
import type { Auto } from './auto';
import { face } from './auto';
import type { Mind } from './mind';
import type { Mover } from './move';
import type { Seg } from './net';
import type { Sim } from './sim';

/** How busy the streets are through the day, 0..24 h. */
const DAY = [0.28, 0.2, 0.16, 0.15, 0.17, 0.3, 0.6, 0.92, 1, 0.92, 0.8, 0.82, 0.88, 0.85, 0.8, 0.82, 0.9, 1, 1, 0.95, 0.82, 0.72, 0.58, 0.42, 0.28];
export const dayFactor = (h: number) => { const i = Math.floor(h) % 24, t = h - Math.floor(h); return DAY[i] + (DAY[i + 1] - DAY[i]) * t; };
/** Metres of lane per vehicle at the busiest hour, by road class. */
const SPACE = [48, 36, 32, 34, 46, 120, 70];
/** One place where a car may come in: a stretch of STEP metres of one direction of a road. need = cars missing on it. */
interface Spot { e: number; d: 1 | -1; s: number; /** See `group`. */ w: number; need: number }
const STEP = 24;
const between = (h: number, a: number, b: number) => (h >= a && h < b ? 1 : 0);

export interface Life {
  update(dt: number, density: number): void; make(kind: CarKind): Auto | null; put(c: Auto, s: Seg, at: number, speed: number): boolean;
  /** Free a place for somebody important. */
  room(): boolean; clear(x: number, z: number, r: number): void; seen(x: number, y: number, z: number): boolean; reach: number;
}
export function createLife(S: Sim, mind: Mind, mover: Mover): Life {
  const { g, net, cars } = S, q = g.quality, E = g.world.edges, near: number[] = [], pool: Spot[] = [], pt = { x: 0, y: 0, z: 0 }, fr = new THREE.Frustum(), pm = new THREE.Matrix4(), box = new THREE.Sphere(); let serial = 1, poolT = 0, sum = 0, want = 0, fx = 0, fz = 1, own: string | undefined, goal = 0, tail: (Spot & { li: number }) | null = null;
  const on = new Int16Array(E.length * 2);
  let lastX = 1e9, lastZ = 1e9, purgeT = 20, quiet = { x: 0, z: 0, r: 0, t: 0 }, parkT = 0, sweep = 0;
  const reach = q.tier === 'low' ? 185 : q.tier === 'mid' ? 225 : 260, RIM = 60;
  /** How far away a place is for the player: what lies behind him counts more, and most of all who drives away from him there. So the few cars there are stand where he looks. */
  const far = (x: number, z: number, sn: number, cs: number) => { const dx = x - g.px, dz = z - g.pz, d = Math.hypot(dx, dz), f = dx * fx + dz * fz; return f > -10 ? d : d * (sn * fx + cs * fz > 0.5 ? 1.7 : 2.6); };
  /** 0 the player's road his way, 1 the same road the other way, 2 all others. */
  const group = (e: number, sn: number, cs: number) => (own && E[e].name === own ? (sn * fx + cs * fz > 0 ? 0 : 1) : 2), have = [0, 0, 0], due = [0, 0, 0];

  const mix = (cls: number, h: number): CarKind => {
    const day = between(h, 7, 18), food = between(h, 11, 14) + between(h, 17.5, 22), late = h < 6 || h > 22 ? 1 : 0, big = cls < 3 ? 1 : cls < 5 ? 0.6 : 0.15;
    const w: [CarKind, number][] = [['sedan', 22], ['hatch', 10], ['mpv', 16], ['suv', 14], ['taxi_blue', 8 + late * 6], ['taxi_yellow', 4 + late * 3], ['taxi_red', 4 + late * 2], ['van', 3 + day * 7], ['lorry', 1 + day * 7 * (0.5 + big)], ['truck', day * 3 * big], ['cement', between(h, 8, 17) * 1.6 * big], ['motorbike', 9], ['delivery', cls < 1 ? 1 : 3 + food * 6], ['bus_single', !S.easy && cls > 0 && cls < 5 && h > 5.5 ? 3 : 0], ['bus_double', !S.easy && cls > 0 && cls < 5 && h > 5.5 ? 3.6 : 0]];
    let t = 0; for (const k of w) t += k[1]; let r = S.rnd() * t; for (const k of w) if ((r -= k[1]) <= 0) return k[0]; return 'sedan';
  };
  function make(kind: CarKind): Auto | null {
    if (cars.length >= q.maxCars) return null; const seed = serial++, h = g.fleet.spawn(kind, seed); if (!h) return null; const r = rng(seed * 101 + 7), bus = kind.startsWith('bus'), bike = kind === 'motorbike' || kind === 'delivery', heavy = kind === 'lorry' || kind === 'truck' || kind === 'cement', L = h.length, hot = r();
    const fo = bus ? 2.7 : bike ? L * 0.16 : L * 0.19, ro = bus ? 3.4 : bike ? L * 0.16 : L * 0.21, calm = bus || heavy;
    return { h, id: seed, kind, who: 'car', doing: 'drive', x: 0, y: 0, z: 0, heading: 0, sn: 0, cs: 1, hl: L / 2, hw: h.width / 2, hr: Math.hypot(L, h.width) / 2, speed: 0, hitX: 0, hitZ: 0, spin: 0, angry: 0, parked: false, police: kind === 'police',
      zf: L / 2 - fo, zr: L / 2 - ro, nose: fo, heavy, bike, bus, pace: calm ? 0.8 + 0.12 * hot : hot < 0.2 ? 0.8 + 0.4 * hot : hot < 0.8 ? 0.84 + 0.2 * hot : 0.7 + 0.45 * hot /* a few dawdle, most keep to the limit, a few are late */, react: (calm ? 0.4 : 0.45 - 0.3 * hot) + 0.35 * r(), gapT: calm ? 1.5 : 1.4 - 0.55 * hot, acc: bus ? 1.15 : heavy ? 1 : bike ? 2.4 : 1.5 + 0.8 * hot, brk: calm ? 1.8 : 2.1 + 0.6 * hot, gapS: bike ? 1 : 1.6 + 0.9 * r(), silent: !bus && kind !== 'police' && r() < 0.06, kind70: r() < 0.8, home: bike ? (r() - 0.5) * 1.5 : (r() - 0.5) * 0.3,
      plan: [], at: 0, s: 0, lat: 0, latV: 0, latT: 0, ox: 0, oz: 0, swerve: 0, wx: 0, wz: 0, slope: 0, tick: 0, ax: 0, wake: 0, gap: Infinity, gapV: 0, gapA: 0, gap0: 2, line: Infinity, cap: 10, why: '', blk: null, near: [], held: Infinity, sure: [], dodge: null, want: 0, wantT: 0, coolT: r() * 6, halt: null, lastStop: -1, leave: 0, stuck: 0, still: 0, shut: 0, brisk: false, yieldT: 0, greenT: 0, honkT: 0, flashT: 0, waitT: 0, pauseT: 0, room: 0, tries: 0, back: 0, force: 0, gaveT: 0, hardT: 0, filter: 0, doneT: 0, sign: 0, mate: 15 + r() * 90 };
  }
  function put(c: Auto, s: Seg, at: number, speed: number): boolean {
    mind.place(c, s, at); c.lat = c.latT = c.home; c.ox = c.oz = 0; let k = 0; while (k < s.cum.length - 2 && s.cum[k + 1] < at) k++; const t = (at - s.cum[k]) / (s.cum[k + 1] - s.cum[k] || 1), tx = s.tx[k], tz = s.tz[k];
    face(c, Math.atan2(tx, tz)); c.x = s.x[k] + (s.x[k + 1] - s.x[k]) * t + tz * c.lat - c.sn * c.zf; c.z = s.z[k] + (s.z[k + 1] - s.z[k]) * t - tx * c.lat - c.cs * c.zf; c.y = s.y[k];
    if (mover.hits(c, c.x, c.z, c.sn, c.cs, 1.5)) { mind.release(c); return false; } mover.pose(c); c.speed = Math.min(speed, Math.max(0, Math.sqrt(2 * 1.8 * Math.max(0, mind.probe(c, c.lat, 45) - 3)))); return true;
  }
  const seen = (x: number, y: number, z: number) => { const cam = g.camera, d = Math.hypot(cam.position.x - x, cam.position.z - z); if (d > reach + 25) return false; box.center.set(x, y + 1.5, z); box.radius = 7; if (!fr.intersectsSphere(box)) return false; return cam.position.y > 25 || g.world.clear(cam.position.x, cam.position.z, x, z); };

  /** What is missing where. anywhere: also in sight, for a world that has just been entered. */
  const refill = (anywhere: boolean) => {
    const x = g.px, z = g.pz, walk = S.walking, m = g.camera.matrixWorld.elements, l = walk ? Math.hypot(m[8], m[10]) || 1 : 1; fx = walk ? -m[8] / l : Math.sin(g.bus.heading); fz = walk ? -m[10] / l : Math.cos(g.bus.heading); own = g.world.nearestEdge(x, z, 40, undefined, g.bus.y)?.edge.name || own; // a slip road has no name: still the same street
    net.around(x, z, reach + 90, near); pool.length = 0; sum = want = 0; have.fill(0); due.fill(0); on.fill(0); const f = dayFactor(S.hour);
    for (const c of cars) { const s = c.doing === 'drive' && c.plan[c.at]; if (!s || far(c.x, c.z, c.sn, c.cs) > reach + RIM) continue; on[s.edge.id * 2 + (s.dir === 1 ? 0 : 1)]++; have[group(s.edge.id, c.sn, c.cs)]++; }
    for (const i of near) { const e = E[i], n = Math.max(1, Math.round(e.len / STEP)); for (const d of [1, -1] as const) { const k = net.lanes(i, d); if (!k || net.dead(i, d)) continue; let mine = on[i * 2 + (d === 1 ? 0 : 1)];
      for (let j = 0; j < n; j++) { const s = ((j + 0.5) * e.len) / n; net.spot(i, Math.max(0, s - 3), pt); const ax = pt.x, az = pt.z; net.spot(i, Math.min(e.len, s + 3), pt); const L = Math.hypot(pt.x - ax, pt.z - az) || 1, sn = ((pt.x - ax) / L) * d, cs = ((pt.z - az) / L) * d; if (far(pt.x, pt.z, sn, cs) > reach + RIM) continue;
        const w = group(i, sn, cs), each = ((e.len / n) * k * f) / Math.min(SPACE[e.cls] ?? 150, w < 2 ? 60 : 1e9) /* a street with a bus is no backwater */, need = each - mine; mine = Math.max(0, mine - each); want += each; due[w] += each; if (need <= 0) continue; const D = Math.hypot(pt.x - x, pt.z - z); if (D < (anywhere ? 26 : 66) || (!anywhere && seen(pt.x, pt.y, pt.z))) continue;
        const v = need * (w === 1 ? 4 : w === 0 ? ((pt.x - x) * fx + (pt.z - z) * fz < 0 ? 5 : 1.5) /* his way they rather come up from behind and pass: far ahead they only drive off */ : e.cls < 5 ? 1 : 0.4); sum += v; pool.push({ e: i, d, s: d === 1 ? s : e.len - s, w, need: v }); } } }
  };
  /** Cars a group may have. The side streets get what the player's own road leaves over, but never nothing; its two directions share the rest. */
  const share = (w: number) => { const both = due[0] + due[1], side = Math.max(goal * 0.25, goal - both); return w === 2 ? side : ((goal - side) * due[w]) / (both || 1); };
  function spawnOne(anywhere: boolean): boolean {
    if (!pool.length) return false;
    for (let k = 0; k < 7; k++) {
      let o: Spot | null = null, li = -1; const t = tail; tail = null;
      if (t) { o = t; li = t.li; } else { let r = S.rnd() * sum; for (const p of pool) { if (p.need <= 0) continue; o = p; if ((r -= p.need) <= 0) break; } } if (!o || have[o.w] >= share(o.w) + 0.5) continue;
      const e = E[o.e], n = net.lanes(o.e, o.d), kind = mix(e.cls, S.hour), bus = kind.startsWith('bus'); if (bus) li = 0; else if (li < 0 || S.rnd() < 0.5) li = (S.rnd() * n) | 0; const s = net.lane(o.e, o.d, li); if (s.inner || s.len < 10) continue; if (li === 0 && e.busLane && !bus && S.rnd() < 0.7) continue;
      const at = t ? t.s : Math.min(s.len - 1, Math.max(5, o.s - (e.len - s.len) / 2 + (S.rnd() - 0.5) * STEP)), i = Math.min(s.x.length - 1, Math.round((at / s.len) * (s.x.length - 1))), x = s.x[i], z = s.z[i], D = Math.hypot(x - g.px, z - g.pz); if (at > s.len || D > reach + 75 || D < (anywhere ? 26 : 66) || (quiet.t > 0 && Math.hypot(x - quiet.x, z - quiet.z) < quiet.r) || (!anywhere && seen(x, s.y[i], z)) || cars.some((c) => c.plan[c.at] === s && Math.abs(c.s - at) < 13)) continue;
      const c = make(kind); if (!c) return false; if (!put(c, s, Math.max(at, Math.min(s.len, c.zf + c.zr)), s.limit * 0.8)) { g.fleet.free(c.h); continue; } cars.push(c); have[o.w]++; if (!t) { sum -= o.need; o.need = 0; }
      const back = at - c.hl * 2 - 9 - S.rnd() * 9; if (S.rnd() < 0.6 && back > 5) tail = { e: o.e, d: o.d, s: back, w: o.w, need: 0, li }; return true; // the lights upstream send them in bunches
    }
    return false;
  }
  function park() { // vans and cars at the kerb of streets nobody drives through
    let n = 0; for (const c of cars) if (c.doing === 'parked') n++; if (n >= Math.round(q.maxCars * 0.08)) return;
    for (let k = 0; k < 5; k++) { const i = near[(S.rnd() * near.length) | 0]; if (i === undefined) return; const e = E[i]; if (e.cls !== 5 || net.onRoute(i) || e.len < 28 || e.width < 6.2 /* a bus must get past */ || e.bridge) continue; const d = net.dead(i, 1) ? 1 : e.lanesB && net.dead(i, -1) ? -1 : e.lanesF > 1 && !e.lanesB ? 1 : 0; if (!d || !net.lanes(i, d)) continue;
      const s = net.lane(i, d, 0), at = 8 + S.rnd() * Math.max(0, s.len - 16), j = Math.min(s.x.length - 1, Math.round((at / s.len) * (s.x.length - 1))); if (s.len < 18 || Math.hypot(s.x[j] - g.px, s.z[j] - g.pz) < 45 || seen(s.x[j], s.y[j], s.z[j]) || s.halts.length || s.cross.some((o) => Math.abs(o.s - at) < 9)) continue;
      const c = make(S.rnd() < 0.45 ? 'van' : S.rnd() < 0.3 ? 'lorry' : 'mpv'); if (!c) return; c.home = s.lw / 2 - c.hw - 0.02; if (!put(c, s, at, 0)) { g.fleet.free(c.h); return; } mind.release(c); c.doing = 'parked'; c.parked = true; cars.push(c); return; }
  }
  const drop = (c: Auto) => S.remove(c);

  return {
    make, put, reach, seen,
    room() { if (cars.length < q.maxCars) return true; let best: Auto | null = null, bd = 0; for (const c of cars) if (!(c.police && c.h.siren) && c.doing !== 'led' && !seen(c.x, c.y, c.z)) { const d = Math.hypot(c.x - g.px, c.z - g.pz); if (d > bd) { bd = d; best = c; } } if (!best) return false; drop(best); return true; },
    clear(x, z, r) { for (let i = cars.length - 1; i >= 0; i--) if (Math.hypot(cars[i].x - x, cars[i].z - z) < r) drop(cars[i]); quiet = { x, z, r: Math.min(r, 45), t: 4 }; },
    update(dt, density) {
      const x = g.px, z = g.pz, jump = Math.hypot(x - lastX, z - lastZ) > 60; lastX = x; lastZ = z; quiet.t -= dt; poolT -= dt; purgeT -= dt; parkT -= dt; fr.setFromProjectionMatrix(pm.multiplyMatrices(g.camera.projectionMatrix, g.camera.matrixWorldInverse));
      if (jump) { for (let i = cars.length - 1; i >= 0; i--) if (cars[i].doing !== 'led' && Math.hypot(cars[i].x - x, cars[i].z - z) > reach + 20) drop(cars[i]); poolT = 0; } if (poolT <= 0) { poolT = 0.8; refill(jump); }
      const cap = q.maxCars - (S.sirens.length ? 0 : q.tier === 'low' ? 1 : 2); goal = Math.min(cap, Math.round(Math.min(want, cap * 1.02 * Math.min(1, dayFactor(S.hour) + 0.12)) * density)); let n = cars.length;
      if (jump) { for (let i = 0; i < 6 && n < goal; i++) park(); for (let i = 0; i < goal * 3 && cars.length < goal; i++) spawnOne(true); } else { if (parkT <= 0) { parkT = 1.5; if (n < goal) park(); } n = cars.length; if (n < goal) spawnOne(false); }
      // far away, or no longer needed: gone. A few checks each step are enough. Who is one too many here gives his place to where one is missing
      const lack = cars.length >= goal - 1 && (have[0] < share(0) - 1 || have[1] < share(1) - 1);
      for (let k = 0; k < 4 && cars.length; k++) { sweep = (sweep + 1) % cars.length; const c = cars[sweep], d = Math.hypot(c.x - x, c.z - z); if ((c.police && c.h.siren) || c.doing === 'led') continue; if (d > reach + 90) { drop(c); continue; } if (d < (c.still > 30 ? 25 : 66) || seen(c.x, c.y, c.z)) continue;
        const edge = c.plan[c.at]?.edge, w = edge ? group(edge.id, c.sn, c.cs) : -1; if ((c.doing === 'parked' ? d : far(c.x, c.z, c.sn, c.cs)) > reach + RIM + 25 || (c.doing !== 'parked' && ((c.still > 30 && c.why !== 'light') || (cars.length > goal + 1 && d > 90) || (lack && w >= 0 && have[w] > share(w) && S.rnd() < 0.1)))) { if (w >= 0) have[w]--; drop(c); } }
      if (purgeT <= 0) { purgeT = 20; net.purge(x, z); }
    },
  };
}
