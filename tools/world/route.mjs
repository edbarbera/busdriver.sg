// Adds a bus service to public/world/city.bin, or lays it again, on the road graph that is already in there. Nothing else in the file moves.
//   node tools/world/route.mjs 121          one service of LINES below
//   node tools/world/route.mjs              all of them
//   WORLD_OUT=dir/                          write there instead (as in build2.py)
// The line is laid the way build2.py does it: nearest lane, right-hand lane before a right turn, swing out before a sharp left, round corners.
// build2.py then cuts the ground a bus sweeps out of the pavement. That needs a new blocks.bin, so here the line gives way instead: `ease` moves it until the wheels stay on the road.
// Two more differences, both for loops: a stop is known by its place in the drive, not by its road, and the way between two stops is searched here (build2.py reads it from OpenStreetMap).
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url'; import { SOFT, drive, loadGround, places, roadsOf } from './sweep.mjs';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../public/world/'), OUT = process.env.WORLD_OUT || DIR;

/** Stops that the city does not have yet. Place and services: data.busrouter.sg, December 2026. */
const NEW_STOPS = { 14291: { name: 'Blk 27', lon: 103.82133, lat: 1.27468, services: ['121', '124', '131', '195', '272', '195A'] } };
const LINES = [
  { id: '121', name: 'The Grand Loop', from: 'Shenton Way Terminal', to: 'Shenton Way Terminal', colour: '#5c6b1c', blurb: 'Office towers to Telok Blangah and all the way back. Forty-three stops, one toilet.', // stops: data.busrouter.sg, the same as on the operator's own page
    stops: '03239 03218 05631 05521 06011 06051 06071 06081 10221 10231 10389 10169 10121 10071 10501 10369 14039 14291 14269 14259 14279 14319 14489 14309 14379 14031 10361 10079 10129 10151 10161 10381 10239 10229 06069 06049 06029 05539 05519 05629 03222 03218 03239'.split(' ') },
];

const cm = (v) => Math.round(v * 100), hyp = Math.hypot, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), X = (lon) => (lon - 103.852) * 111291, Z = (lat) => -(lat - 1.293) * 110574;
const text = zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'city.bin'))).toString(), city = JSON.parse(text);
const edges = city.edges.map((e, id) => {
  const p = []; let x = 0, z = 0, y = 0; for (let i = 0; i < e[14].length; i += 3) { x += e[14][i]; z += e[14][i + 1]; y += e[14][i + 2]; p.push([x / 100, z / 100, y / 100]); }
  const cum = [0]; for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + hyp(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return { id, a: e[0], b: e[1], c: e[2], lf: e[3], lb: e[4], w: e[5] / 100, name: city.names[e[7]], ma: e[10] / 100, mb: e[11] / 100, sa: e[12] / 100, sb: e[13] / 100, p, cum, L: cum[cum.length - 1] };
});
/** The middle of the road at s, measured a -> b. */
function mid(e, s) { s = clamp(s, 0, e.L); let i = 0; while (i < e.p.length - 2 && e.cum[i + 1] < s) i++; const u = (s - e.cum[i]) / (e.cum[i + 1] - e.cum[i] || 1), a = e.p[i], b = e.p[i + 1]; return a.map((v, k) => v + (b[k] - v) * u); }
/** The same with the direction of travel; d = -1 drives b -> a, s still from a. */
function along(e, s, d, r) { const a = mid(e, s - r), b = mid(e, s + r), h = (hyp(b[0] - a[0], b[1] - a[1]) || 1) * d, m = mid(e, s); return { x: m[0], z: m[1], y: m[2], tx: (b[0] - a[0]) / h, tz: (b[1] - a[1]) / h }; }
const laneoff = (e, lane) => e.w / 2 - 0.35 - ((e.w - 0.7) / (e.lf + e.lb)) * (lane + 0.5); // metres left of the middle

// ---- stops
/** place_stop of build2.py, for a stop on whatever road is nearest. */
function placeStop(code, n) {
  const px = X(n.lon), pz = Z(n.lat); let best = null;
  for (const e of edges) {
    if (e.c === 0 || e.L < 12) continue; let dist = 1e9, s = 0;
    for (let i = 1; i < e.p.length; i++) { const a = e.p[i - 1], dx = e.p[i][0] - a[0], dz = e.p[i][1] - a[1], u = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = hyp(a[0] + dx * u - px, a[1] + dz * u - pz); if (d < dist) { dist = d; s = e.cum[i - 1] + (e.cum[i] - e.cum[i - 1]) * u; } }
    if (dist > 32) continue; const m = along(e, s, 1, 1), side = (px - m.x) * m.tz - (pz - m.z) * m.tx;
    for (const d of e.lb ? [1, -1] : [1]) { const score = Math.abs(dist - e.w / 2 - 1.5) + (side * d > 0 ? 0 : 25) + (e.c === 6 ? 6 : 0) + (e.L < 30 ? 4 : 0); if (!best || score < best.score) best = { score, e, d, s }; }
  }
  if (!best || best.score > 45) throw new Error(`no road for stop ${code}`);
  const { e, d } = best, room = 9, lo = d === 1 ? e.ma + room : Math.max(e.ma, e.sa) + room, hi = e.L - (d === 1 ? Math.max(e.mb, e.sb) + room : e.mb + room), s = hi > lo ? clamp(best.s, lo, hi) : e.L / 2;
  const m = along(e, s, d, 3), off = d === 1 || e.lb ? laneoff(e, 0) : 0, k = e.w / 2 + 2.1;
  return [code, n.name, cm(m.x + m.tz * k), cm(m.z - m.tx * k), cm(m.y), +Math.atan2(m.tx, m.tz).toFixed(4), cm(m.x + m.tz * off), cm(m.z - m.tx * off), n.services, e.name, e.id, cm(s), d];
}
/** Index of the stop. A new one goes to the end of the list, so that no other stop gets another number. */
function stopIndex(code) { let i = city.stops.findIndex((s) => s[0] === code); if (NEW_STOPS[code]) { const s = placeStop(code, NEW_STOPS[code]); if (i < 0) i = city.stops.push(s) - 1; else city.stops[i] = s; } if (i < 0) throw new Error(`stop ${code} is not in the city: add it to NEW_STOPS`); return i; }

// ---- the way from stop to stop
const ends = (e, d) => (d === 1 ? [e.a, e.b] : [e.b, e.a]), out = city.nodes.map(() => []); for (const e of edges) { out[e.a].push([e, 1]); if (e.lb) out[e.b].push([e, -1]); }
// The extract ends in the middle of some streets, a little outside the map. Where one stops within 20 m of the start of another, the bus drives on across the gap (a negative id: not a road of the city, so not in `sq`).
{ const [x0, x1, z0, z1] = city.bounds, N = city.nodes.map((n) => [n[0] / 100, n[1] / 100]), away = (n) => N[n][0] < x0 || N[n][0] > x1 || N[n][1] < z0 || N[n][1] > z1, uses = new Array(N.length).fill(0); for (const e of edges) { uses[e.a]++; uses[e.b]++; }
  for (const f of [...edges]) if (away(f.b) && uses[f.b] === 1) for (const t of [...edges]) { const L = hyp(N[f.b][0] - N[t.a][0], N[f.b][1] - N[t.a][1]); if (t !== f && away(t.a) && uses[t.a] === 1 && L < 20) out[f.b].push([{ ...f, id: -1 - f.id, a: f.b, b: t.a, p: [f.p[f.p.length - 1], t.p[0]], cum: [0, L], L }, 1]); } }
/** Degrees from one piece of road into the next, + = to the right. */
function turnAt([e1, d1], [e2, d2]) { const p = d1 === 1 ? e1.p : [...e1.p].reverse(), o = d2 === 1 ? e2.p : [...e2.p].reverse(), n = p.length - 1, a = p[Math.max(0, n - 2)], b = o[Math.min(2, o.length - 1)], ax = p[n][0] - a[0], az = p[n][1] - a[1], bx = b[0] - o[0][0], bz = b[1] - o[0][1]; return (Math.atan2(ax * bz - az * bx, ax * bx + az * bz) * 180) / Math.PI; }
/** Shortest drive, no U-turns, corners and service roads count extra. Returns the pieces after `from`, `to` as the last one. */
function way(from, to) {
  const key = ([e, d]) => e.id * 2 + (d === 1 ? 0 : 1), cost = new Map(), prev = new Map(), open = [[0, from]], goal = key(to);
  while (open.length) {
    let k = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i; const [c, u] = open.splice(k, 1)[0], ku = key(u);
    if (ku === goal && c > 0) { const r = [u]; for (let q = prev.get(ku); q && key(q) !== key(from); q = prev.get(key(q))) r.unshift(q); return r; }
    if (c > (cost.get(ku) ?? 1e9)) continue;
    for (const v of out[ends(...u)[1]]) { if (v[0] === u[0]) continue; const t = Math.abs(turnAt(u, v)), n = c + v[0].L * (v[0].c === 6 ? 1.5 : v[0].c === 0 ? 3 : 1) + (t > 150 ? 500 : t > 48 ? 25 : 0), kv = key(v); if (n < (cost.get(kv) ?? 1e9)) { cost.set(kv, n); prev.set(kv, u); open.push([n, v]); } }
  }
  throw new Error(`no way from ${from[0].name} to ${to[0].name}`);
}

// ---- the line of the bus
const smooth = (a, n) => { const k = Array.from({ length: 2 * n + 1 }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * (i + 1)) / (n + 1))), sum = k.reduce((x, y) => x + y); return a.map((_, i) => { let v = 0; for (let j = -n; j <= n; j++) v += a[clamp(i + j, 0, a.length - 1)] * k[j + n]; return v / sum; }); };
const grad = (a) => a.map((_, i) => (i === 0 ? a[1] - a[0] : i === a.length - 1 ? a[i] - a[i - 1] : (a[i + 1] - a[i - 1]) / 2));
const ground = loadGround(DIR, roadsOf(city));
/** Drives the line and pushes it away from what the bus touches, place by place, again and again. free: 0 = this point has to stay (the box of a stop). */
function ease(line, free, stops) {
  const n = line.length, run = (l, from = 0, to = n) => { const cum = [0]; for (let i = 1; i < l.length; i++) cum.push(cum[i - 1] + hyp(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); return { cum, ...drive(ground, l, stops.filter((i) => i >= from && i < to).map((i) => cum[i - from])) }; };
  let all = run(line);
  for (let round = 0; round < 4 && all.hits.length; round++) { // moving one corner changes how the bus comes to the next
    const spans = []; for (const p of places(all)) { const a = Math.max(0, all.cum.findIndex((s) => s > p.from - 75)), e = all.cum.findIndex((s) => s > p.to + 60), b = e < 0 ? n : e, l = spans[spans.length - 1]; if (l && a < l[1] - 25) l[1] = b; else spans.push([a, b]); }
    for (const [a, b] of spans) {
      const part = line.slice(a, b), m = part.length, nx = part.map((_, i) => { const p = part[Math.max(0, i - 2)], q = part[Math.min(m - 1, i + 2)], l = hyp(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; }), loose = part.map((_, i) => free[a + i] * clamp(Math.min(a ? i - 3 : 99, b < n ? m - 4 - i : 99) / 8, 0, 1));
      let off = part.map(() => 0), best = null; const still = () => { const o = smooth(off, 3); return part.map((p, i) => { const v = clamp(o[i], -4, 4) * loose[i]; return [p[0] + nx[i][0] * v, p[1] + nx[i][1] * v, p[2]]; }); };
      for (let k = 0; k < 150; k++) {
        const pts = still(), r = run(pts, a, b), bad = r.hits.length; if (!best || bad < best.bad) best = { bad, pts }; if (!bad) break;
        const push = new Array(m).fill(0); let i = 0; for (const h of r.hits.sort((p, q) => p.s - q.s)) { while (i < m - 1 && r.cum[i] < h.s) i++; push[i] = h.side; } const step = k < 50 ? 0.5 : 0.2; smooth(push, 4).forEach((v, q) => { off[q] = off[q] * 0.998 + v * step; });
      }
      line = [...line.slice(0, a), ...best.pts, ...line.slice(b)];
    }
    all = run(line);
  }
  const gone = new Map(); for (const h of [...all.gone, ...all.hits]) if (h.thing && !h.near && SOFT.has(h.what)) gone.set(h.thing[4] + '_' + h.thing[5], h.thing); // the game does not put these up: src/world/stream.ts
  return { pts: line, left: places({ hits: all.hits.filter((h) => !SOFT.has(h.what)) }), gone: [...gone.values()].sort((a, b) => a[4] - b[4] || a[5] - b[5]) };
}
function lay(line) {
  const ids = line.stops.map(stopIndex), st = ids.map((i) => ({ e: edges[city.stops[i][10]], s: city.stops[i][11] / 100, d: city.stops[i][12], x: city.stops[i][6] / 100, z: city.stops[i][7] / 100, name: city.stops[i][1] }));
  const sq = [[st[0].e, st[0].d]], at = [0]; // at = which piece of the drive a stop is on
  for (let i = 1; i < st.length; i++) { const a = st[i - 1], b = st[i]; if (a.e !== b.e || a.d !== b.d || (b.s - a.s) * a.d < 0) sq.push(...way([a.e, a.d], [b.e, b.d])); at.push(sq.length - 1); }
  // a run-up to the first stop and a bit of road after the last one
  let lead = 0; const come = st[0].e === st[st.length - 1].e ? sq.slice(0, -1) : []; while (lead < 80) { const e = come.pop() ?? edges.filter((e) => e.b === ends(...sq[0])[0] && e.c < 6).map((e) => [e, 1]).sort((a, b) => Math.abs(turnAt(a, sq[0])) - Math.abs(turnAt(b, sq[0])))[0]; if (!e) break; sq.unshift(e); lead += e[0].L; for (let i = 0; i < at.length; i++) at[i]++; }
  for (let i = 0; i < 2; i++) { const u = sq[sq.length - 1], v = out[ends(...u)[1]].filter((v) => v[0] !== u[0] && v[0].c < 6).sort((a, b) => Math.abs(turnAt(u, a)) - Math.abs(turnAt(u, b)))[0]; if (v) sq.push(v); }
  // every 2 m of the middle line: x, z, y, direction, metres driven, which piece
  const S = [], info = []; let dist = 0;
  sq.forEach(([e, d], k) => { const n = Math.max(1, Math.floor(e.L / 2)); info.push([dist, dist + e.L]); for (let i = 0; i < n + (k === sq.length - 1 ? 1 : 0); i++) { const s = (e.L * i) / n; S.push({ ...along(e, d === 1 ? s : e.L - s, d, 1.5), s: dist + s, k }); } dist += e.L; });
  const right = [], wide = [];
  for (let k = 0; k < sq.length - 1; k++) { let a = turnAt(sq[k], sq[k + 1]); for (let j = k + 1; j < sq.length - 1 && info[j][1] - info[k][1] < 28; j++) a += turnAt(sq[j], sq[j + 1]); if (a > 48) right.push(info[k][1]); if (a < -42) wide.push(info[k][1]); }
  const box = st.map((s, i) => info[at[i]][0] + (s.d === 1 ? s.s : s.e.L - s.s)), clear = (v, r) => box.every((b) => Math.abs(v - b) >= r);
  let off = S.map((p) => { const [e, d] = sq[p.k], n = d === 1 ? e.lf : e.lb; return laneoff(e, right.some((c) => p.s > c - 120 && p.s < c + 6) && clear(p.s, 26) ? n - 1 : 0); });
  off = smooth(off, 9); for (const c of wide) { const half = clear(c, 24.001) ? 1 : 0.5; off = off.map((o, i) => o - 1.9 * Math.exp(-(((S[i].s - c) / 13) ** 2)) * half); }
  const rx = S.map((p, i) => p.x + p.tz * off[i]), rz = S.map((p, i) => p.z - p.tx * off[i]), bx = smooth(rx, 8), bz = smooth(rz, 8); let px = smooth(rx, 4), pz = smooth(rz, 4);
  const gx = grad(px), gz = grad(pz), hd = gx.map((x, i) => Math.atan2(x, gz[i])); for (let i = 1; i < hd.length; i++) hd[i] -= Math.round((hd[i] - hd[i - 1]) / (2 * Math.PI)) * 2 * Math.PI;
  const gh = grad(hd).map(Math.abs); let mix = smooth(gh.map((_, i) => { let v = 0; for (let j = -7; j <= 7; j++) v += gh[clamp(i + j, 0, gh.length - 1)]; return clamp((v - 0.5) / 0.5, 0, 1); }), 5); mix = mix.map((m, i) => m * Math.min(1, ...box.map((b) => clamp((Math.abs(S[i].s - b) - 9) / 14, 0, 1))));
  px = px.map((x, i) => x + (bx[i] - x) * mix[i]); pz = pz.map((z, i) => z + (bz[i] - z) * mix[i]); const py = smooth(S.map((p) => p.y), 3);
  const keep = [0]; for (let i = 1; i < px.length; i++) { const j = keep[keep.length - 1]; if (hyp(px[i] - px[j], pz[i] - pz[j]) > 1.6) keep.push(i); }
  const free = keep.map((i) => Math.min(1, ...box.map((b) => clamp((Math.abs(S[i].s - b) - 6) / 12, 0, 1)))), { pts, left, gone } = ease(keep.map((i) => [px[i], pz[i], py[i]]), free, box.map((b) => keep.findIndex((i) => S[i].s >= b)));
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  // a stop is looked for only where the drive passes it as this stop: the same road may come again later
  const sS = st.map((s, i) => { let b = -1, bd = 1e9; keep.forEach((j, k) => { if (Math.abs(S[j].s - box[i]) > 30) return; const d = hyp(pts[k][0] - s.x, pts[k][1] - s.z); if (d < bd) { bd = d; b = k; } }); return cum[b]; });
  const enc = []; let q = [0, 0, 0]; for (const p of pts) { const v = p.map(cm); enc.push(...v.map((a, k) => a - q[k])); q = v; }
  const names = []; for (const [e] of sq) if (e.name && names[names.length - 1] !== e.name) names.push(e.name);
  console.log(`${line.id} ${line.name}: ${Math.round(cum[cum.length - 1])} m, ${ids.length} stops\n  ${names.join(' > ')}\n  still touched: ${left.map((p) => `${Math.round(p.from)} m ${[...p.what].join('+')}`).join(', ') || 'nothing'}\n  taken away: ${gone.map((t) => t[3]).join(', ') || 'nothing'}`); st.forEach((s, i) => { if (i && sS[i] - sS[i - 1] < 20) console.log(`  !! ${s.name} is right behind the stop before it`); });
  return { id: line.id, name: line.name, frm: line.from, to: line.to, blurb: line.blurb, col: line.colour, stops: ids, path: enc, sq: sq.filter(([e]) => e.id >= 0).map(([e, d]) => [e.id, d]), sS: sS.map(cm), gone: gone.flatMap((t) => [t[4], t[5]]), made: [...new Set(ids.filter((_, i) => NEW_STOPS[line.stops[i]]))] };
}

// ---- write: the text of everything else is copied as it is, down to the last digit
const want = process.argv.slice(2), lines = want.length ? want.map((id) => { const l = LINES.find((l) => l.id === id); if (!l) throw new Error(`no service ${id} in LINES`); return l; }) : LINES;
const A = text.indexOf('],"routes":['), B = text.indexOf('],"rings":['), had = city.stops.length, old = city.stops.map((s) => JSON.stringify(s)); if (A < 0 || B < A) throw new Error('city.bin looks different than expected');
const routes = text.slice(A + 12, B).split(/(?<=\}),(?=\{"id":)/); for (const l of lines) { const r = JSON.stringify(lay(l)), i = routes.findIndex((t) => JSON.parse(t).id === l.id); if (i < 0) routes.push(r); else routes[i] = r; }
let head = text.slice(0, A); city.stops.forEach((s, i) => { const t = JSON.stringify(s); if (i >= had) head += ',' + t; else if (t !== old[i]) head = head.replace(old[i], () => t); });
const next = head + '],"routes":[' + routes.join(',') + text.slice(B); JSON.parse(next);
fs.mkdirSync(OUT, { recursive: true }); const z = zlib.gzipSync(next, { level: 9, memLevel: 9 }); z[9] = 255; fs.writeFileSync(path.join(OUT, 'city.bin'), z); console.log(`city.bin ${(z.length / 1e6).toFixed(2)} MB${next === text ? ', nothing changed' : ''}`);
