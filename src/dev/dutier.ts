// The robot on duty: signs on, walks round the bus, drives every trip, parks and signs off, through the same keys and pedals as a player. Used by tools/duty.mjs (window.dutier).
import * as THREE from 'three';
import { clamp, wrap } from '../core/shared';
import type { Game } from '../game/api';
import type { DutyKind, DutyReport, DutyStage } from '../game/duty/api';
import { hhmm } from '../game/duty/timetable';
import { YARD_LINE } from '../game/duty/way';
import { free, type P2 } from '../game/foot/util';
import { createTrack, type Track } from '../game/track';
import type { RouteDef } from '../core/types';
import type { PaxPlus } from '../game/pax';
import type { Tasks } from '../game/duty/tasks';
import type { Robot } from './robot';

/** helped = the robot could not do it and was put there. */
export interface DutyLog { stages: { stage: DutyStage; trip: number; clock: string; hour: number; night: number; cars: number }[]; trips: { trip: number; seconds: number; early: number; late: number; end: number; stops: number; waits: number; lights: number }[]; helped: string[]; report: DutyReport | null; /** What the duty put in the purse; tips and fines on the way are not part of it. */ paid: number }
const { game: g, robot } = window as unknown as { game: Game; robot: Robot }, DT = 1 / 30, CELL = 0.5, dir = new THREE.Vector3(), loc = { x: 0, z: 0 };
const input = g.input as unknown as { steer: number; throttle: number; brake: number; handbrake: boolean; moveX: number; moveY: number; run: boolean };
const log: DutyLog = { stages: [], trips: [], helped: [], report: null, paid: 0 };
let coolT = 0, keyT = 0, since = 0, path: P2[] | null = null, to: P2 | null = null, tapT = 0, still = 0, lates: number[] = [], drove = '', line: RouteDef | null = null;

g.events.on('duty:stage', ({ stage, trip }) => { since = 0; path = to = null; if (stage !== 'park') { drove = ''; robot.on = false; } robot.topSpeed = 46; log.stages.push({ stage, trip, clock: hhmm(g.duty.clock), hour: +g.env.hour.toFixed(2), night: +g.env.night.toFixed(2), cars: g.traffic.cars.length }); });
g.events.on('duty:end', ({ report }) => { log.report = structuredClone({ ...report, route: { id: report.route.id } }) as unknown as DutyReport; });
g.events.on('money', ({ delta, why }) => { if (why === 'Duty pay') log.paid += delta; });
g.events.on('stop:depart', () => { if (g.duty.on) lates.push(g.shift.late); });
g.events.on('shift:end', ({ result }) => { const R = robot.report; log.trips.push({ trip: g.duty.trip, seconds: result.time, early: Math.round(Math.min(...lates)), late: Math.round(Math.max(...lates)), end: Math.round(g.shift.late), stops: lates.length, waits: Math.round(R.stops.reduce((s, x) => s + x.wait, 0) / Math.max(1, R.stops.length)), lights: robot.track?.lights.length ?? 0 }); lates = []; });

const tap = () => { if (tapT > 0) return; tapT = 0.9; g.input.tap('use'); g.input.read(DT); };
const inBus = (x: number, z: number) => { const S = g.bus.spec; g.bus.toLocal(x, z, loc); return Math.abs(loc.x) < S.width / 2 + 0.36 && loc.z < S.wheelbase / 2 + S.frontOverhang + 0.36 && loc.z > -S.wheelbase / 2 - S.rearOverhang - 0.36; };
const inCar = (x: number, z: number) => g.traffic.cars.some((c) => { const dx = x - c.x, dz = z - c.z, s = Math.sin(c.heading), k = Math.cos(c.heading); return Math.abs(k * dx - s * dz) < c.h.width / 2 + 0.36 && Math.abs(s * dx + k * dz) < c.h.length / 2 + 0.36; });
/** Round what stands there: breadth first over half metres. */
function way(a: P2, b: P2, near: number): P2[] | null {
  const key = (i: number, j: number) => i * 1000 + j, N = 240, from = new Map<number, number>([[key(0, 0), -1]]), q = [[0, 0]], at = (i: number, j: number) => ({ x: a.x + i * CELL, z: a.z + j * CELL });
  for (let n = 0; n < q.length; n++) { const [i, j] = q[n], p = at(i, j); if (Math.hypot(p.x - b.x, p.z - b.z) < near) { const l = near > 0.7 ? [] : [b]; for (let k = key(i, j); k !== -1; k = from.get(k)!) { const I = Math.round(k / 1000), J = k - I * 1000; l.unshift(at(I, J)); } return l; }
    for (const [u, w] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + u, J = j + w, k = key(I, J), P = at(I, J); if (Math.abs(I) > N || Math.abs(J) > N || from.has(k) || inBus(P.x, P.z) || inCar(P.x, P.z) || !free(g, P.x, P.z, g.me.y, 0.34)) continue; from.set(k, key(i, j)); q.push([I, J]); } }
  return null;
}
function walkTo(p: P2, near: number) {
  const m = g.me, d = Math.hypot(p.x - m.x, p.z - m.z); input.moveX = input.moveY = 0; if (d < near) return true; if (!to || Math.hypot(to.x - p.x, to.z - p.z) > 0.3 || still > 2) { to = { x: p.x, z: p.z }; path = way(m, p, 0.7) ?? way(m, p, near + 0.9); still = 0; if (!path) log.helped.push(`no way on foot in ${g.duty.stage}`); }
  while (path && path.length > 1 && Math.hypot(path[0].x - m.x, path[0].z - m.z) < 0.4) path.shift(); const a = path?.[0] ?? p, dx = a.x - m.x, dz = a.z - m.z, l = Math.hypot(dx, dz) || 1; still = m.speed < 0.2 ? still + DT : 0;
  g.camera.getWorldDirection(dir); const h = Math.atan2(dir.x, dir.z), s = Math.sin(h), c = Math.cos(h), k = 0.8 / l; input.moveY = (s * dx + c * dz) * k; input.moveX = (-c * dx + s * dz) * k; return false;
}
const door = () => { const b = g.bus; b.toWorld(b.spec.width / 2 + 0.7, 0, b.model.doorOut.front.z, dir); return { x: dir.x, z: dir.z }; };
/** Stand still: the brake pedal alone would back the bus up. */
const halt = () => { input.throttle = 0; input.brake = Math.abs(g.bus.speed) > 0.4 ? 0.7 : 0; input.handbrake = true; };
/** Slowly, straight at a place, and stand there. */
function steer(p: P2, stopAt: number) {
  const b = g.bus, L = b.spec.wheelbase, rx = b.x - Math.sin(b.heading) * L / 2, rz = b.z - Math.cos(b.heading) * L / 2, dx = p.x - rx, dz = p.z - rz, d = Math.hypot(p.x - b.x, p.z - b.z), a = wrap(Math.atan2(dx, dz) - b.heading), want = Math.atan2(2 * L * Math.sin(a), Math.max(4, Math.hypot(dx, dz)));
  input.steer = clamp(-want / 0.74, -1, 1); const v = d < stopAt ? 0 : Math.min(5, 1 + d * 0.3); if (v === 0) { halt(); return; } input.throttle = b.speed < v - 0.3 ? 0.5 : 0; input.brake = b.speed > v + 0.3 ? 0.6 : 0; input.handbrake = false;
}
/** One step: what a captain does now. */
function act() {
  const D = g.duty, b = g.bus, o = g.objective; since += DT; tapT -= DT; g.input.spent(); if (!D.on || b.hold) return; const n = D.prompt ?? g.foot.near;
  const tasks = (window as unknown as { __tasks: Tasks }).__tasks, chair = tasks.chair;
  if (g.view === 'walk') {
    if ((g.foot as unknown as { state: string }).state !== 'walk') return; // still on the step of the bus
    if (D.prompt && D.stage !== 'break') { input.moveX = input.moveY = 0; tap(); return; }
    if (D.stage === 'break') { if (D.prompt) { input.moveX = input.moveY = 0; tap(); return; } if (since > 90 && D.hud?.skip) { D.skip(); return; } }
    if (D.stage === 'trip' && chair.line) { b.toWorld(b.spec.width / 2 + 0.75, 0, b.model.doorOut.rear.z - 1.15, dir); walkTo({ x: dir.x, z: dir.z }, 0.5); return; } // the ramp
    if (D.hud && /Get.*in the bus|back in the bus/.test(D.hud.line) || o?.x === undefined) { if (n && /Drive the bus/.test(n.text)) { input.moveX = input.moveY = 0; tap(); } else walkTo(door(), 0.4); return; }
    walkTo(o as P2, D.stage === 'check' ? 0.3 : 1); return;
  }
  const T = D.term, paper = D.hud?.jobs.find((j) => j.path && j.left < j.of - 2); // the terminal, one key in half a second, also while driving
  if (T && (keyT -= DT) <= 0 && (T.at ? T.want !== null : paper)) { keyT = 0.5; if (T.at) T.press(T.want!); else T.toggle(); }
  if (T?.at && (D.stage === 'check' || D.stage === 'signoff')) { halt(); return; }
  if (D.prompt && D.stage !== 'trip') { halt(); if (D.prompt.key === 'W') input.throttle = 1; else tap(); return; } // the cab, and the walk through the saloon
  if (D.stage === 'signoff' || D.stage === 'break') { halt(); if (g.foot.near && /Get off/.test(g.foot.near.text)) tap(); return; }
  if (D.stage === 'layover') { halt(); if (D.hud?.skip && since > 2) D.skip(); else if (o?.x !== undefined) steer(o as P2, 3); return; }
  const job = D.hud?.jobs.find((j) => j.of && !j.path && j.key && j.left < j.of - 3); if (job) { if (job.key === 'L') b.head = job.id === 'lamps' ? !b.head : true; else if (job.key === 'H') D.job(job.id); else if (!(job.key === 'B' && (coolT -= DT) > 0)) { coolT = 1; D.key(({ G: 'call', T: 'pa', V: 'wiper', B: 'aircon' } as const)[job.key as 'G']); } } // a captain takes three seconds to see it
  robot.topSpeed = D.hud?.jobs.some((j) => j.id === 'slow') ? 34 : 46; robot.pass = D.hud?.jobs.some((j) => j.id === 'closed') && !(g.pax as unknown as PaxPlus).wants(g.shift.next) ? g.shift.next : -1;
  if (D.stage === 'trip' && chair.call) { robot.on = false; drove = ''; halt(); if (D.prompt) tap(); return; }
  if (D.stage === 'trip') { if (g.shift.route && drove !== 'trip') { drove = 'trip'; robot.take(createTrack(g.world, g.shift.route), g.shift.next - (g.shift.done[g.shift.next] ? 0 : 1)); }
    const S = g.shift; if (S.route && S.done[S.next] && S.next < S.route.stops.length - 1 && (S.late < -110 || tasks.term.holding) && b.doorF > 0) { halt(); b.doorsWant = true; } return; } // the robot is done here, but the timetable is not
  if (o?.x === undefined) { halt(); return; } const p = o as P2, d = Math.hypot(p.x - b.x, p.z - b.z);
  if (since > 240) { log.helped.push(`put to the place in ${D.stage}`); since = 0; b.place(p.x, p.z, D.stage === 'park' ? g.duty.yard!.bay.h : b.heading); return; }
  if (D.way && (D.way.id === YARD_LINE || d > 60)) { // along the line on the map, as a player does; in the yard slowly, and this brakes for the place itself
    const yard = D.way.id === YARD_LINE; if (line !== D.way || !robot.on) { line = D.way; robot.take(createTrack(g.world, D.way)); } robot.topSpeed = yard ? 16 : 46; const v = Math.abs(b.speed);
    if (yard && D.stage !== 'runin' && !/gate/.test(o.text) && d < 0.8 + (v * v) / 3 && Math.cos(b.heading - (D.stage === 'park' ? D.yard!.bay.h : D.yard!.stand.h)) > 0.8) halt(); return;
  }
  robot.on = false; steer(p, D.stage === 'runin' ? 0.5 : 2);
}
const api = {
  log,
  /** Begin at trip n (from 1) instead, a little before it is called. */
  async from(n: number) { const k = g.duty.keep() as { stage: string; trip: number; clock: number; me: null; bus: unknown; plan: { trips: { dep: number; left?: number; came?: number }[] }; signedOn: number }, t = k.plan.trips; k.stage = 'layover'; k.trip = n - 1; k.me = null; k.bus = { ...g.duty.yard!.stand }; k.clock = t[n - 1].dep - 420; k.signedOn = t[0].dep - 1200; for (let i = 0; i < n - 1; i++) { t[i].left = t[i].dep; t[i].came = t[i + 1].dep - 600; } await (window as unknown as { onDuty(k: DutyKind, kept: unknown): Promise<void> }).onDuty('short', k); },
  /** Go on until the stage changes, `until` says stop, or so many game seconds have passed. */
  async go(seconds: number, until?: () => boolean) {
    const s0 = g.duty.stage, n0 = g.duty.trip; let t = 0, ms = 0, k = 0;
    while (t < seconds && g.duty.on && g.duty.stage === s0 && g.duty.trip === n0 && !until?.()) {
      if (g.bus.hold) { await new Promise((r) => setTimeout(r, 50)); continue; } let w = 0; const m = robot.sim(15, () => { if (!g.duty.on || g.duty.stage !== s0 || g.bus.hold || until?.()) return true; act(); w += DT; }); t += w; ms += m; k++;
      await new Promise((r) => setTimeout(r, 30)); const t0 = performance.now(); while (!g.stream.ready(g.bus.x, g.bus.z, 160) && performance.now() - t0 < 9000) await new Promise((r) => setTimeout(r, 30));
    } return { stage: g.duty.stage, t: Math.round(t), ms: +(ms / Math.max(1, k)).toFixed(2) };
  },
  /** What must be the same after the page was closed and opened again. */
  state() { const D = g.duty, S = g.shift, r = (n: number) => Math.round(n * 10) / 10; return { stage: D.stage, trip: D.trip, clock: r(D.clock), late: D.late == null ? null : r(D.late), aboard: D.stage === 'trip' ? g.pax.aboard : 0, next: S.route && D.stage === 'trip' ? S.next : null, done: D.stage === 'trip' ? S.done.filter(Boolean).length : 0, x: r(g.bus.x), z: r(g.bus.z), foot: g.view === 'walk', me: g.view === 'walk' ? [r(g.me.x), r(g.me.z)] : null, totals: structuredClone(D.totals), left: D.plan?.trips.map((t) => t.left === undefined ? null : r(t.left)) }; },
};
Object.assign(window, { dutier: api });
export type Dutier = typeof api; export type { DutyKind };
