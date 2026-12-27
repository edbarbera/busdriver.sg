// The trips of a duty are short workings of 121: out of the terminal for a few stops, round some corners, and home on the other side of the same streets.
// The whole line is 17.6 km and takes 55 minutes to drive. It is still there as an ordinary shift.
import type { RouteDef, World } from '../../core/types';
import type { Game } from '../api';
import type { JobsPlus } from '../jobs';
import { createTrack } from '../track';
import { DUTY_ROUTE, dutyRoute } from './api';

/** The last stop on the way out, and the first one on the way back, by their place on the whole line. */
const TURNS = [[1, 40], [2, 39], [3, 37]] as const;
const made = new WeakMap<World, RouteDef[]>();

/** Every loop a trip can have, the shortest first. A city without 121 has its whole stand-in and nothing else. */
export function dutyLoops(g: Game): RouteDef[] {
  let l = made.get(g.world); if (l) return l; const r = dutyRoute(g); l = r.id === DUTY_ROUTE ? TURNS.map(([a, b], k) => cut(g, r, a, b, k)).filter((x) => x !== null) : []; if (!l.length) l = [r]; made.set(g.world, l); return l;
}
/** The road finder keeps to the left lane also in a turn to the right, where the nose then meets the far kerb. So these turns are rounded, over 12 m on both sides; the ones to the left stay wide. */
function round(p: Float32Array): Float32Array {
  const n = p.length / 3, at = new Float32Array(n), q = p.slice(); for (let i = 1; i < n; i++) at[i] = at[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1]);
  const spot = (s: number, k: number) => { let i = 1; while (i < n - 1 && at[i] < s) i++; const u = Math.min(1, Math.max(0, (s - at[i - 1]) / (at[i] - at[i - 1] || 1))); return p[i * 3 - 3 + k] + (p[i * 3 + k] - p[i * 3 - 3 + k]) * u; };
  for (let i = 1; i < n - 1; i++) { const r = Math.min(12, at[i], at[n - 1] - at[i]), ax = p[i * 3] - spot(at[i] - r, 0), az = p[i * 3 + 2] - spot(at[i] - r, 2), bx = spot(at[i] + r, 0) - p[i * 3], bz = spot(at[i] + r, 2) - p[i * 3 + 2]; if (ax * bz - az * bx <= 0) continue; for (const k of [0, 2]) { let s = 0; for (let j = -4; j <= 4; j++) s += spot(at[i] + (r * j) / 4, k); q[i * 3 + k] = s / 9; } }
  return q;
}
function cut(g: Game, r: RouteDef, a: number, b: number, k: number): RouteDef | null {
  const W = g.world, R = (g.jobs as JobsPlus).roads, sa = W.stops[r.stops[a]], sb = W.stops[r.stops[b]]; R.search(R.at(sa), 2500); const link = R.line(R.at(sb)); if (!link) return null;
  const cum = createTrack(W, r).cum, p: number[] = [], add = (l: Float32Array, i: number) => { const n = p.length; if (!n || Math.hypot(p[n - 3] - l[i * 3], p[n - 1] - l[i * 3 + 2]) > 0.5) p.push(l[i * 3], l[i * 3 + 1], l[i * 3 + 2]); }, long = () => { let s = 0; for (let i = 3; i < p.length; i += 3) s += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]); return s; };
  for (let i = 0; cum[i] < r.stopS[a]; i++) add(r.path, i); const over = round(link.route.path); for (let i = 0; i < over.length / 3; i++) add(over, i); const joint = long() - r.stopS[b]; for (let i = 0; i < cum.length; i++) if (cum[i] > r.stopS[b]) add(r.path, i);
  const on = (s: typeof sa) => (e: number, i: number) => e === s.edge && r.pathDirs[i] === s.dir, from = r.pathEdges.findIndex(on(sa)), to = r.pathEdges.findLastIndex(on(sb)); if (from < 0 || to < 0) return null;
  return { ...r, id: `${r.id}.${k + 1}`, stops: [...r.stops.slice(0, a + 1), ...r.stops.slice(b)], path: new Float32Array(p), pathEdges: [...r.pathEdges.slice(0, from), ...link.route.pathEdges, ...r.pathEdges.slice(to + 1)], pathDirs: Int8Array.from([...r.pathDirs.slice(0, from), ...link.route.pathDirs, ...r.pathDirs.slice(to + 1)]), stopS: [...r.stopS.slice(0, a + 1), ...r.stopS.slice(b).map((s) => s + joint)], length: long() };
}
