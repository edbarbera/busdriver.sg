// Lays the yard into the ground of a map chunk: takes the lawn, kerbs, trees and lamps of the map out from under it and puts tarmac in. Runs in the chunk worker, so the yard has the same road, wet and dry, as the street.
import { type Mesh, stamp, strip } from '../marks';
import { ALONG, BACK, BAY, GONE, IN, LANE, LAWN, OUT, PARKED, PLAT, PROPS, TARMAC, posts, toWorld, toYard, walls } from './plan';

type Ring = number[]; // x, z pairs relative to the chunk
const YELLOW = [222, 150, 22], WHITE = [214, 214, 208];
/** Both halves of a convex ring cut by the line through a and b: left of it, right of it. */
function halve(r: Ring, ax: number, az: number, bx: number, bz: number): [Ring, Ring] {
  const l: Ring = [], q: Ring = [], n = r.length, side = (i: number) => (bx - ax) * (r[i + 1] - az) - (bz - az) * (r[i] - ax);
  for (let i = 0; i < n; i += 2) { const j = (i + 2) % n, a = side(i), b = side(j); if (a >= 0) l.push(r[i], r[i + 1]); if (a <= 0) q.push(r[i], r[i + 1]); if (a * b < 0) { const t = a / (a - b), x = r[i] + (r[j] - r[i]) * t, z = r[i + 1] + (r[j + 1] - r[i + 1]) * t; l.push(x, z); q.push(x, z); } }
  return [l, q];
}
const area = (r: Ring) => { let s = 0; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; s += r[i] * r[j + 1] - r[j] * r[i + 1]; } return s / 2; };
/** Counter-clockwise in x, z, so that inside is left of every side. */
const turned = (r: Ring): Ring => { if (area(r) > 0) return r; const o: Ring = []; for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]); return o; };
const sides = (r: Ring, fn: (x0: number, z0: number, x1: number, z1: number) => void) => { for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; fn(r[i], r[i + 1], r[j], r[j + 1]); } };

export interface YardGround {
  /** Take a flat layer of the map away where the yard lies. */ cut(m: Mesh): void;
  /** What is left of a kerb line outside the yard. */ kerb(p: Float32Array): Float32Array[];
  /** Is this place, relative to the chunk, on ground the yard has changed? */ on(x: number, z: number): boolean;
  /** Surfaces: one byte per cell, see SURF in world.ts. */ fill(grid: Uint8Array, n: number, res: number): void;
  lay(road: Mesh, grass: Mesh, paint: Mesh): void;
  /** Edges that need a kerb: tarmac on one side of the line and none on the other, asked from `road`. */ edges(road: (x: number, z: number) => boolean): Float32Array[];
  walls: number[]; posts: number[]; props: Record<string, { x: number; y: number; z: number; h: number; seed: number }[]>; gone(x: number, z: number): boolean;
}
/** Null for the chunks that have no part of it. */
export function yardGround(ox: number, oz: number, D: number): YardGround | null {
  const local = (p: readonly (readonly [number, number])[]) => turned(p.flatMap(([u, v]) => { const q = toWorld(u, v); return [q.x - ox, q.z - oz]; })), near = (r: Ring) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); b = Math.max(b, r[i]); c = Math.min(c, r[i + 1]); d = Math.max(d, r[i + 1]); } return b > 0 && a < D && d > 0 && c < D; };
  const tar = TARMAC.map(local).filter(near), lawn = LAWN.map(local).filter(near), all = [...tar, ...lawn]; if (!all.length) return null;
  const has = (l: Ring[], x: number, z: number) => l.some((r) => { let ok = true; sides(r, (a, b, c, d) => { if ((c - a) * (z - b) - (d - b) * (x - a) < 0) ok = false; }); return ok; }), here = (x: number, z: number) => x >= 0 && z >= 0 && x < D && z < D;
  /** The part of a ring in this chunk and under none of `over`, in convex pieces. */
  const pieces = (r: Ring, over: Ring[]): Ring[] => { let q = r; for (const [a, b, c, d] of [[0, 0, D, 0], [D, 0, D, D], [D, D, 0, D], [0, D, 0, 0]]) q = halve(q, a, b, c, d)[0]; let l = q.length > 5 ? [q] : []; for (const o of over) l = l.flatMap((p) => minus(p, o)); return l; };
  const minus = (p: Ring, o: Ring): Ring[] => { const out: Ring[] = []; let rest = p; sides(o, (a, b, c, d) => { if (rest.length < 6) return; const [l, r] = halve(rest, a, b, c, d); if (r.length > 5 && Math.abs(area(r)) > 1e-3) out.push(r); rest = l; }); return rest.length > 5 && Math.abs(area(rest)) > 1e-3 ? out : [p]; };
  const put = (m: Mesh, r: Ring, y: number) => { const i: number[] = []; for (let k = 0; k < r.length; k += 2) i.push(m.v(r[k], y, r[k + 1])); for (let k = 1; k + 1 < i.length; k++) m.i.push(i[0], i[k + 1], i[k]); };
  const at = (u: number, v: number) => { const q = toWorld(u, v); return [q.x - ox, q.z - oz] as const; };
  return {
    on: (x, z) => has(all, x, z),
    cut(m) {
      const keep: number[] = [], lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (const r of all) for (let i = 0; i < r.length; i++) { lo[i % 2] = Math.min(lo[i % 2], r[i]); hi[i % 2] = Math.max(hi[i % 2], r[i]); }
      const old = m.i; m.i = [];
      for (let i = 0; i < old.length; i += 3) {
        const t = [old[i], old[i + 1], old[i + 2]], x = t.map((k) => m.p[k * 3]), z = t.map((k) => m.p[k * 3 + 2]);
        if (Math.max(...x) < lo[0] || Math.min(...x) > hi[0] || Math.max(...z) < lo[1] || Math.min(...z) > hi[1]) { keep.push(...t); continue; }
        const whole = turned([x[0], z[0], x[1], z[1], x[2], z[2]]); let l = [whole]; for (const o of all) l = l.flatMap((p) => minus(p, o)); if (l.length === 1 && l[0] === whole) keep.push(...t); else for (const p of l) put(m, p, m.p[t[0] * 3 + 1]);
      }
      m.i = keep.concat(m.i);
    },
    kerb(p) {
      const o: Float32Array[] = []; let run: number[] = [];
      const end = () => { if (run.length > 3) o.push(Float32Array.from(run)); run = []; };
      for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25)); let on = false; for (let k = 0; k <= n && !on; k++) on = has(all, p[i] + (dx * k) / n, p[i + 1] + (dz * k) / n);
        if (!on) { if (!run.length) run.push(p[i], p[i + 1]); run.push(p[i + 2], p[i + 3]); continue; } // only a side that touches the yard is taken apart
        for (let k = 0; k <= n; k++) { const x = p[i] + (dx * k) / n, z = p[i + 1] + (dz * k) / n; if (has(all, x, z)) end(); else { const j = run.length; if (j > 3 && k > 1 && k < n) run.length = j - 2; if (k || !j) run.push(x, z); } } }
      end(); return o;
    },
    fill(grid, n, res) {
      const [u0, u1, v0, v1] = PLAT, plat = local([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
      for (const [l, val] of [[lawn, 0], [tar, 1], [[plat], 2]] as const) for (const r of l) {
        const x = r.filter((_, i) => !(i % 2)), z = r.filter((_, i) => i % 2), cell = (v: number) => Math.min(n, Math.max(0, Math.floor(v / res)));
        for (let j = cell(Math.min(...z)); j < cell(Math.max(...z) + res); j++) for (let i = cell(Math.min(...x)); i < cell(Math.max(...x) + res); i++) if (has([r], (i + 0.5) * res, (j + 0.5) * res)) grid[j * n + i] = val;
      }
    },
    lay(road, grass, paint) {
      tar.forEach((r, i) => pieces(r, tar.slice(0, i)).forEach((p) => put(road, p, 0))); lawn.forEach((r, i) => pieces(r, [...tar, ...lawn.slice(0, i)]).forEach((p) => put(grass, p, 0.12)));
      const line = (pts: (readonly [number, number])[], w: number, col: number[], dash?: readonly [number, number]) => { const q = pts.map(([u, v]) => at(u, v)); if (here(...q[0])) strip(paint, q.flatMap(([x, z]) => [x, z, 0]), w, 0, col, dash); }, mark = (kind: string, u: number, v: number, h: number, w: number, l: number) => { const [x, z] = at(u, v); if (here(x, z)) stamp(paint, kind, x, z, h, w, l, 0); };
      const bay = ([u, v]: readonly [number, number], col: number[]) => { for (const s of [-1, 1]) line([[u - 6.8, v + s * 1.75], [u + 6.8, v + s * 1.75]], 0.13, col); line([[u + 6.8, v - 1.75], [u + 6.8, v + 1.75]], 0.3, col); };
      bay(BAY, YELLOW); for (const p of PARKED) bay(p, WHITE); line([[14, 21.3], [70, 21.3]], 0.13, WHITE, [2, 3]);
      for (const u of [72, 30, -22, -46]) mark('aS', u, u > 0 ? LANE : 12.4, BACK, 1, 4.6); mark('aS', 24, BAY[1], ALONG, 1, 4.6); mark('aS', 60, BAY[1], ALONG, 1, 4.6); mark('give', 73.6, 25, OUT, 5.6, 1); mark('give', -69, -2.6, OUT, 5.4, 1); mark('aS', 90, 3.4, IN, 1, 4.6);
    },
    edges(road) {
      const o: Float32Array[] = []; for (const [r, mine] of [...tar.map((r) => [r, true] as const), ...lawn.map((r) => [r, false] as const)]) sides(r, (x0, z0, x1, z1) => {
        const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 0.25), nx = (z1 - z0) / L, nz = -(x1 - x0) / L; let run = -1; // the normal looks out
        for (let k = 0; k <= n; k++) { const t = Math.min(n - 0.5, k + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, need = k < n && here(x, z) && road(x - nx * 0.7, z - nz * 0.7) === mine && road(x + nx * 0.7, z + nz * 0.7) !== mine && !has(tar, x + nx * 0.1, z + nz * 0.1); if (need && run < 0) run = k; if (!need && run >= 0) { o.push(Float32Array.from([x0 + ((x1 - x0) * run) / n, z0 + ((z1 - z0) * run) / n, x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n])); run = -1; } }
      }); return o;
    },
    walls: ox < toWorld(40, 27).x && toWorld(40, 27).x < ox + D ? walls() : [], posts: ox < toWorld(40, 27).x && toWorld(40, 27).x < ox + D ? posts() : [],
    props: PROPS.reduce<YardGround['props']>((o, [k, u, v, h, y], i) => { const [x, z] = at(u, v); if (here(x, z)) (o[k] ??= []).push({ x: x + ox, y, z: z + oz, h, seed: 700 + i }); return o; }, {}),
    gone: (x, z) => { const [u, v] = toYard(x, z); return GONE.some((p) => Math.hypot(p[0] - u, p[1] - v) < 1); },
  };
}
