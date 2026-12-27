// The BAS LAH bus yard beside Shenton Way Terminal, as numbers: what is tarmac, what is solid, where things stand. Read by the chunk worker (ground), the model (build.ts) and the game (duty/yard.ts).
//
// Everything is written in the yard's own frame, in metres from the pole of stop 03239: u runs along Shenton Way with the traffic, v away from the street.
// The map has the old lanes of the terminal here, with a mouth on Shenton Way on either side of the stop. So a bus comes in after the last stop, passes the gate, turns
// right round the parked buses into its bay, and goes on round, past the same gate, out before the first stop. Nobody has to reverse, and there is one way round.
type P = readonly [u: number, v: number];
export const X0 = -535.29, Z0 = 2046.87, H = -0.7336;
const S = Math.sin(H), C = Math.cos(H);
export const toWorld = (u: number, v: number) => ({ x: X0 + S * u + C * v, z: Z0 + C * u - S * v });
export const toYard = (x: number, z: number): P => [S * (x - X0) + C * (z - Z0), C * (x - X0) - S * (z - Z0)];
/** Headings: with the street, against it, away from it, towards it. */
export const ALONG = H, BACK = H + Math.PI, IN = H + Math.PI / 2, OUT = H - Math.PI / 2;

/** The lane past the gate; the player's bay; the platform beside it (u0, u1, v0, v1). */
export const LANE = 17, BAY: P = [40, 37], PLAT = [28.8, 61.2, 39, 47] as const;
/** The company's buses, side by side in the middle of the round. */
export const PARKED: readonly P[] = [[39, 24.6], [43, 29.2]];
/** Kiosk with the sign-on desk: u0, u1, v0, v1. */
export const KIOSK = [48.6, 54, 43.2, 46.4] as const;
export const FENCE = { u0: 2.6, u1: 82, v: 47.6, side: 23 } as const;
/** Columns of the platform roof. */
export const COLUMNS: readonly P[] = [30, 37.4, 44.8, 52.4, 60].map((u) => [u, 40.6] as const);
export const GATE_POSTS: readonly P[] = [[55, 12], [55, 21.4]], TOTEM: P = [79.5, 5.4];

export const SPOTS = {
  bay: [...BAY, ALONG], desk: [50.4, 41.9, IN], rest: [33.2, 41.55, IN], gate: [42, LANE, BACK],
  /** On the line of the services, half a minute before the box of the first stop. */ stand: [-30, -4.75, ALONG + 0.02],
} as const;

/** Tarmac, convex pieces. The wide corners are what twelve metres of bus sweep. Where it runs beside an old kerb it stays inside, or slivers of lawn are left between the two. */
export const TARMAC: readonly (readonly P[])[] = [
  [[4, 14.2], [81, 14.2], [81, 33], [73, 41.5], [11, 41.5], [4, 33]], // lane and round
  [[65, 14.3], [62, 12.3], [38, 12.3], [34, 14.3]], // the nose swings wide where the round meets the lane again
  [[8, 14.2], [8, 21], [-8, 17.3], [-8, 9.4]], [[-57.6, 9.4], [-7.9, 9.4], [-7.9, 17.3], [-57.6, 17.3]], // out, between the terminal and its covered walk
  [[-65.2, 5], [-57.5, 9.4], [-57.5, 17.3], [-65, 16.8], [-72.5, 9], [-71.2, 5]], [[-71.2, 5.1], [-69.3, -4.2], [-65.1, -7], [-65.1, 5.1]], [[-65.2, 1.5], [-65.2, -7], [-54, -7]], // the mouth before the stop
  [[85, -2.4], [91, -2.4], [91.5, 0], [93, 5], [94, 13], [94.5, 21.2], [85, 21.2]], [[85.1, -2.4], [85.1, 2], [79.5, -2.4]], [[85.1, 10], [85.1, 21], [80.9, 21], [80.9, 14.2]], // the mouth after it
];
/** Lawn over what is left of the old lanes. */
export const LAWN: readonly (readonly P[])[] = [[[-5.5, 18.6], [3.9, 20.6], [3.9, 47], [-5.5, 47]], [[-5.5, 41.6], [91.4, 41.6], [90.7, 51.6], [-5.5, 51.6]], [[80.9, 21.1], [91.4, 21.1], [91.4, 41.7], [80.9, 41.7]]];

/** Street furniture: kind, u, v, heading, height. The light of a lamp falls the way it faces. */
export const PROPS: readonly [string, number, number, number, number][] = [
  ['lamp', 81, -0.7, OUT, 0.15], ['lamp', 14, 13.4, IN, 0.12], ['lamp', 66, 46.6, OUT, 0.12], ['lamp', 14, 46.6, OUT, 0.12], ['lamp', 74, 13.5, IN, 0.12], ['lamp', -34, 8.9, IN, 0.12],
  ['kopi_table', 33.2, 42.9, 0.4, 0.15], ['kopi_table', 36.2, 44.7, 1.1, 0.15], ['vending', 30.4, 46.1, OUT, 0.15], ['bin', 39.2, 46.1, OUT, 0.15], ['bench', 43.8, 46, OUT, 0.15],
  ['planter', 60.2, 44.5, ALONG, 0.15], ['cone', 47.4, 26.9, 0, 0], ['cone', 32, 26.9, 0, 0],
];
/** Furniture of the map that the wide mouth needs out of the way. */
export const GONE: readonly P[] = [[84, -0.7]];

/** Middle of the lane from the mouth after the stop round to the street again, with a turn through the bay when `bay`. Points every metre or so. */
export function way(bay: boolean): P[] {
  const o: P[] = [], arc = (cu: number, cv: number, ru: number, rv: number, a0: number, a1: number) => { for (let i = 0; i <= 16; i++) { const a = a0 + ((a1 - a0) * i) / 16; o.push([cu + ru * Math.cos(a), cv + rv * Math.sin(a)]); } }, Q = Math.PI / 2, m = (LANE + BAY[1]) / 2, r = (BAY[1] - LANE) / 2;
  o.push([46, -4.1]); arc(78, 6.4, 10.6, 10.6, -Q, Q); o.push([62, LANE]); if (bay) { arc(20, m, r, r, -Q, -3 * Q); arc(60, m, r, r, Q, -Q); }
  for (let i = 0; i <= 8; i++) { const t = i / 8, k = t * t * (3 - 2 * t); o.push([14 - 22 * t, LANE + (12.4 - LANE) * k]); } arc(-57.8, 2.7, 9.7, 9.7, Q, 3 * Q); o.push([-45, -6.3], [-36, -5], [-30, -4.75], [0, -4.1]);
  const d: P[] = [o[0]]; for (let i = 1; i < o.length; i++) { const [a, b] = o[i - 1], [c, e] = o[i], n = Math.ceil(Math.hypot(c - a, e - b)); for (let k = 1; k <= n; k++) d.push([a + ((c - a) * k) / n, b + ((e - b) * k) / n]); } return d;
}

export function inside(p: readonly P[], u: number, v: number): boolean { let l = false, r = false; for (let i = 0; i < p.length; i++) { const [a, b] = p[i], [c, d] = p[(i + 1) % p.length], k = (c - a) * (v - b) - (d - b) * (u - a); if (k > 0) l = true; else if (k < 0) r = true; } return !(l && r); }
/** On the yard's tarmac, where the signs say 15. */
export function inYard(x: number, z: number): boolean { const [u, v] = toYard(x, z); return v > 8 && v < FENCE.v && u > 0 && u < FENCE.u1 && TARMAC.some((p) => inside(p, u, v)); }
/** A bus may stand here as long as it likes: in the yard, or at the stand before the first stop. */
export function mayStand(x: number, z: number): boolean { const [u, v] = toYard(x, z); if (u < -75 || u > 96 || v < -8 || v > 48) return false; const s = SPOTS.stand; return Math.hypot(u - s[0], v - s[1]) < 8 || (v > 8 && TARMAC.some((p) => inside(p, u, v))); }

/** Walls as the world wants them: x0 z0 x1 z1 y0 y1, outside on the right-hand side. */
export function walls(): number[] {
  const o: number[] = [], box = (u0: number, u1: number, v0: number, v1: number, h: number) => { const c = ([[u0, v0], [u1, v0], [u1, v1], [u0, v1]] as P[]).map((p) => toWorld(...p)); c.forEach((a, i) => { const b = c[(i + 1) % 4]; o.push(a.x, a.z, b.x, b.z, 0, h); }); }, t = 0.08, F = FENCE;
  for (const [u, v] of PARKED) box(u - 6, u + 6, v - 1.25, v + 1.25, 3); box(...KIOSK, 3); box(PLAT[0], PLAT[1], PLAT[3] - 0.25, PLAT[3], 3);
  box(F.u0, F.u1, F.v - t, F.v + t, 2.4); box(F.u0 - t, F.u0 + t, F.side, F.v, 2.4); box(F.u1 - t, F.u1 + t, F.side, F.v, 2.4); return o;
}
/** Round obstacles: x, z, radius, 4 = something the walking camera keeps clear of. */
export const posts = (): number[] => [...COLUMNS.map((p) => [p, 0.12] as const), ...GATE_POSTS.map((p) => [p, 0.25] as const), [TOTEM, 0.5] as const].flatMap(([p, r]) => { const q = toWorld(...p); return [q.x, q.z, r, 4]; });
