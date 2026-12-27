// Drives a bus along a line without the game, the way the robot captain does (src/dev/robot.ts, src/game/drive.ts), over the ground of public/world/blocks.bin:
// where does a wheel climb the kerb, what does the body touch? route.mjs moves the line until as little as possible is left.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const D = 400, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), hyp = Math.hypot;
/** The buses of src/actors/specs.ts are all this size or smaller. */
const BUS = { L: 5.9, front: 2.7, rear: 3.4, half: 1.25 };
// how thick things are: src/world/props.ts and chunk.worker.ts
const THICK = { lamp: 0.25, lamp_double: 0.25, signal: 0.25, signal_arm: 0.25, signal_ped: 0.25, stop_pole: 0.25, bin: 0.26, railing: 0.25, bollard: 0.25, barrier: 0.25, bench: 0.35, street_sign: 0.25, dir_sign: 0.4, kopi_table: 0.75, erp: 0.35, stall: 1.3, pillar: 1, shelter: 0.3 }, LONG = { barrier: 0.8, railing: 0.8, shelter: 3.6, stall: 0.9 };
/** What the game lets a bus knock over. */
export const SOFT = new Set(['lamp', 'lamp_double', 'signal', 'signal_arm', 'signal_ped', 'stop_pole', 'bin', 'railing', 'bollard', 'barrier', 'bench', 'street_sign', 'kopi_table']);
const TREE = { rain: 0.75, angsana: 0.45, tembusu: 0.4, palm: 0.22, royalpalm: 0.3, traveller: 0.35, frangipani: 0.25, flame: 0.4, banana: 0.3 };

/** roads: every piece of road, [x0, z0, y0, x1, z1, y1, half the width]; the raised ones are decks, as in src/world/world.ts. */
export function loadGround(dir, roads) {
  const b = fs.readFileSync(path.join(dir, 'blocks.bin')), n = b.readUInt32LE(4), at = new Map(), chunks = new Map(), cells = new Map(), ck = (x, z) => Math.floor(x / 20) * 4096 + Math.floor(z / 20); let o = 8 + n, x0 = 0, z0 = 0;
  for (const [k, len] of JSON.parse(b.subarray(8, 8 + n))) { at.set(k, [o, len]); o += len; }
  for (const d of roads) for (let i = Math.floor((Math.min(d[0], d[3]) - 14) / 20); i <= (Math.max(d[0], d[3]) + 14) / 20; i++) for (let j = Math.floor((Math.min(d[1], d[4]) - 14) / 20); j <= (Math.max(d[1], d[4]) + 14) / 20; j++) { const k = i * 4096 + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(d); }
  /** The game leaves out trees that stand on a road (inTheWay in chunk.worker.ts). */
  const onRoad = (x, z, r) => (cells.get(ck(x, z)) ?? []).some(([ax, az, ay, bx, bz, by, w]) => { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1); return ay + (by - ay) * t < 6.5 && hyp(x - ax - dx * t, z - az - dz * t) < w + r + 0.35; });
  const open = (key) => {
    const [from, len] = at.get(key), c = JSON.parse(zlib.gunzipSync(b.subarray(from, from + len))), things = [];
    const shapes = c.r.map((rings) => rings.map((r) => { const p = []; let x = 0, z = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; z += r[i + 1]; p.push([x / 100, z / 100]); } return p; }));
    const grids = [0.5, 1].map((res) => { // the same even-odd fill as in the game, fine and for phones: the bus has to fit on both
      const n = D / res, grid = new Uint8Array(n * n);
      for (const f of shapes) { let lo = 1e9, hi = -1e9; for (const p of f) for (const q of p) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); }
        for (let j = Math.max(0, Math.floor(lo / res)); j <= Math.min(n - 1, Math.floor(hi / res)); j++) { const z = (j + 0.5) * res, xs = []; for (const p of f) p.forEach((a, i) => { const e = p[(i + 1) % p.length]; if (a[1] <= z !== e[1] <= z) xs.push(a[0] + ((z - a[1]) / (e[1] - a[1])) * (e[0] - a[0])); }); xs.sort((p, q) => p - q); for (let q = 0; q + 1 < xs.length; q += 2) { const s = Math.max(0, Math.ceil(xs[q] / res - 0.5)), e = Math.min(n - 1, Math.floor(xs[q + 1] / res - 0.5)); if (e >= s) grid.fill(1, j * n + s, j * n + e + 1); } } }
      return { res, n, grid };
    });
    for (const k in c.pr) if (THICK[k]) for (const [x, z, h] of c.pr[k]) { const w = LONG[k] ?? 0; for (const u of w ? [-w, -w / 2, 0, w / 2, w] : [0]) things.push([x / 100 + Math.cos(h) * u, z / 100 - Math.sin(h) * u, THICK[k], k, x, z]); }
    for (const k in c.tr) if (TREE[k]) for (let i = 0; i < c.tr[k].length; i += 4) { const x = c.tr[k][i] / 100, z = c.tr[k][i + 1] / 100, r = (TREE[k] * c.tr[k][i + 2]) / 100; if (!onRoad(x, z, r)) things.push([x, z, r, 'tree', c.tr[k][i], c.tr[k][i + 1]]); }
    return { ox: c.o[0], oz: c.o[1], grids, things };
  };
  const first = open('0_0'); x0 = first.ox; z0 = first.oz; const get = (i, j) => { const k = i + '_' + j; if (!chunks.has(k)) chunks.set(k, at.has(k) ? open(k) : null); return chunks.get(k); };
  return {
    /** At this height, or on the ground under it. Outside the map there is only road where a service goes: no kerbs. */
    road(x, z, y) { for (const [ax, az, ay, bx, bz, by, w] of cells.get(ck(x, z)) ?? []) { if (Math.max(ay, by) <= 0.26) continue; const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-6, t = ((x - ax) * dx + (z - az) * dz) / l2; if (t < -0.02 || t > 1.02 || Math.abs((x - ax) * dz - (z - az) * dx) / Math.sqrt(l2) > w + 0.1) continue; const h = ay + (by - ay) * clamp(t, 0, 1); if (h > 0.05 && h <= y + 1.4) return true; }
      if (y > 1) return false; const c = get(Math.floor((x - x0) / D), Math.floor((z - z0) / D)); return !c || c.grids.every(({ res, n, grid }) => grid[Math.min(n - 1, Math.floor((z - c.oz) / res)) * n + Math.min(n - 1, Math.floor((x - c.ox) / res))] === 1); },
    things(x, z, r) { const l = [], i = Math.floor((x - x0) / D), j = Math.floor((z - z0) / D); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of get(i + a, j + b)?.things ?? []) if (Math.abs(t[0] - x) < r && Math.abs(t[1] - z) < r) l.push(t); return l; },
  };
}

/** line: [x, z, y] about every 2 m; stops: metres along it. Returns what was touched: { s, side: + = push the line to the left, what, thing } and how far off the line the bus was.
 *  gone: small things that stand on the road itself. No line gets round them, they have to go. */
export function drive(ground, line, stops = []) {
  const n = line.length, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + hyp(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); const end = cum[n - 1];
  const idx = (s) => { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; } return lo; }, at = (s) => { s = clamp(s, 0, end); const i = idx(s), u = (s - cum[i]) / (cum[i + 1] - cum[i] || 1), a = line[i], b = line[i + 1]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, Math.atan2(b[0] - a[0], b[1] - a[1])]; };
  const curve = line.map((p, i) => { if (i < 3 || i > n - 4) return 0; const a = line[i - 3], b = line[i + 3], t = Math.atan2(b[0] - p[0], b[1] - p[1]) - Math.atan2(p[0] - a[0], p[1] - a[1]); return Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) / Math.max(1, (cum[i + 3] - cum[i - 3]) / 2); }), bend = (a, b) => { let m = 0; for (let i = idx(Math.max(0, a)), e = Math.min(n - 1, idx(Math.min(end, b)) + 1); i <= e; i++) m = Math.max(m, curve[i]); return m; };
  const { L, front, rear, half } = BUS, dt = 1 / 20, hits = [], gone = [], off = []; let [x, z, , h] = at(L), s = L, v = 3, st = 0, yaw = 0, next = 0, last = -9, near = [], nx = 1e9, nz = 1e9;
  for (let k = 0; k < 200000 && s < end - 12; k++) {
    const rx = x - (Math.sin(h) * L) / 2, rz = z - (Math.cos(h) * L) / 2, to = at(s + 6.5 + v * 0.55), dx = to[0] - rx, dz = to[1] - rz, lx = Math.cos(h) * dx - Math.sin(h) * dz, lz = Math.sin(h) * dx + Math.cos(h) * dz, max = Math.min(0.74, Math.atan((L * 3.4) / Math.max(1, v * v))), want = clamp(Math.atan2(2 * L * lx, lx * lx + lz * lz), -max, max), rate = (Math.abs(want) < Math.abs(st) ? 1.9 : 0.95) * dt; st += clamp(want - st, -rate, rate);
    let vt = 12.8; const b0 = bend(s, s + 9), b1 = bend(s + 9, s + 32); if (b0 > 0.012) vt = Math.min(vt, Math.sqrt(1.9 / b0)); if (b1 > 0.012) vt = Math.min(vt, Math.sqrt(1.9 / b1) + 3); while (next < stops.length && stops[next] < s + 1) next++; if (next < stops.length) vt = Math.min(vt, Math.max(1.5, Math.sqrt(3 * (stops[next] - s)))); v = Math.max(1.5, v + clamp(vt - v, -2.4 * dt, 1.1 * dt));
    yaw += ((v * Math.tan(st)) / L - yaw) * (1 - Math.exp(-9 * dt)); const h1 = h + yaw * dt, m = (h + h1) / 2; x = rx + Math.sin(m) * v * dt + (Math.sin(h1) * L) / 2; z = rz + Math.cos(m) * v * dt + (Math.cos(h1) * L) / 2; h = h1;
    let bd = 1e9, bs = s, bo = 0; for (let i = Math.max(0, idx(s) - 3), e = Math.min(n - 2, i + 12); i <= e; i++) { const a = line[i], c = line[i + 1], ex = c[0] - a[0], ez = c[1] - a[1], l2 = ex * ex + ez * ez || 1, u = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / l2, 0, 1), px = x - a[0] - ex * u, pz = z - a[1] - ez * u, d = hyp(px, pz); if (d < bd) { bd = d; bs = cum[i] + Math.sqrt(l2) * u; bo = Math.sign(px * ez - pz * ex) * d; } } s = Math.max(s + 0.02, bs); if (s - last < 0.7) continue; last = s; off.push([s, bo]);
    const sn = Math.sin(h), cs = Math.cos(h), y = at(s)[2];
    for (const lz of [L / 2, -L / 2]) for (const w of [half, -half]) if (!ground.road(x + cs * w + sn * lz, z - sn * w + cs * lz, y)) hits.push({ s: s + lz, side: -Math.sign(w), what: 'kerb' });
    if (y > 1) continue; // up on a flyover: nothing stands there
    if (hyp(x - nx, z - nz) > 8) { near = ground.things(x, z, 20); nx = x; nz = z; }
    for (const t of near) { const dx = t[0] - x, dz = t[1] - z, tx = cs * dx - sn * dz, tz = sn * dx + cs * dz; if (Math.abs(tx) < half + t[2] + 0.4 && tz < L / 2 + front + t[2] && tz > -L / 2 - rear - t[2]) (SOFT.has(t[3]) && ground.road(t[0], t[1], y) ? gone : hits).push({ s: s + tz, side: tx > 0 ? -1 : 1, what: t[3], thing: t, near: Math.abs(tx) > half + t[2] + 0.15 /* not touched, but no captain drives to the centimetre */ }); }
  }
  return { hits, gone, off, end };
}
/** The pieces of road of a city.bin. */
export const roadsOf = (city) => city.edges.flatMap((e) => { const o = []; let x = 0, z = 0, y = 0, q = null; for (let i = 0; i < e[14].length; i += 3) { x += e[14][i] / 100; z += e[14][i + 1] / 100; y += e[14][i + 2] / 100; if (q) o.push([...q, x, z, y, e[5] / 200]); q = [x, z, y]; } return o; });
/** The hits as a list of places: metres along the line, what was touched. */
export function places(r) { const l = []; for (const h of [...r.hits].sort((a, b) => a.s - b.s)) { const p = l[l.length - 1]; if (p && h.s - p.to < 12) { p.to = h.s; p.n++; p.what.add(h.what); } else l.push({ from: h.s, to: h.s, n: 1, what: new Set([h.what]) }); } return l; }
