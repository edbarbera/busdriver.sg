// The model of the BAS LAH bus yard: platform with roof, sign-on kiosk and rest corner, gate, sign, fence, and two buses of the company. One mesh with the landmarks' shared material, one with its own cards.
// Frame while building: x = v (away from Shenton Way), z = u (along it), see plan.ts. The tarmac, its paint and the street furniture come with the chunk (ground.ts).
import * as THREE from 'three';
import type { LandmarkDef } from '../../core/types';
import { GLASSY, Kit, P, type Paint, SEAMS, grow, rect, rounded, tint } from '../landmarks/heartland/kit';
import { solidMaterial } from '../landmarks/heartland/material';
import { uv, yardCards } from './cards';
import { COLUMNS, FENCE, GATE_POSTS, H, KIOSK, PARKED, PLAT, TOTEM, BAY, toWorld } from './plan';

const Q = Math.PI / 2, GREEN = P(0x4f8f2a, { wear: 0.45, r: 0.6 }), INK = P(0x1b241f, { wear: 0.3, r: 0.6 }), CREAM = P(0xe9e4d6, { wear: 0.7 }), STEEL = P(0xdfe2de, { r: 0.5, wear: 0.45 }), GREY = P(0x8b9093, { m: 0.4, r: 0.5, wear: 0.4 }), RUBBER = P(0x1b1c1d, { r: 0.92, wear: 0.2 }), YELLOW = P(0xe0a320, { wear: 0.7 });
const TUBE = P(0xf6fbff, { glow: 1, wear: 0 }), LIT = (p: Paint, g: number) => tint(p, p.key, g), PAVE = SEAMS(P(0xa7a59c, { wear: 0.9, r: 0.9 }), 0.6, 0.3, 0x7f7d75);

/** A card of ours, facing +Z like Kit.card. */
function card(k: Kit, n: string, x: number, y: number, z: number, w: number, h = 0, glow = 0, col = 0xffffff, flat = false) {
  const t = uv(n), p = P(col, { glow }); h ||= w / t.ar; const a = x - w / 2, b = x + w / 2;
  if (flat) k.a.quad([a, y, z + h / 2], [b, y, z + h / 2], [b, y, z - h / 2], [a, y, z - h / 2], p, t.u0, t.v0, t.u1, t.v1); else k.a.quad([a, y, z], [b, y, z], [b, y + h, z], [a, y + h, z], p, t.u0, t.v0, t.u1, t.v1);
}

/** One of our own, parked. Seen from two metres at the closest, so it is a body with bands, doors, wheels and lamps, not the bus of the player. */
function bus(k: Kit, base: number, low: number, seed: number) {
  const body = P(base, { r: 0.32, wear: 0.25 }), skirt = P(low, { r: 0.4, wear: 0.4 }), ring = rounded(rect(2.5, 12), 0.3, k.lo ? 1 : 3), glass = { ...GLASSY(0x1d2a2e, 0, 1.62, 1.5, 0x111416, 0.955, 0.97), key: seed }, pane = P(0x141c20, { r: 0.06, m: 0.75, wear: 0 }), dark = P(0x0b0c0d, { r: 0.8, wear: 0.1 });
  k.prism(grow(ring, -0.06), 0.24, 0.36, RUBBER, null); k.prism(ring, 0.34, 0.62, skirt, null); k.prism(ring, 0.62, 1.02, body, null); k.prism(grow(ring, -0.012), 1.02, 2.42, glass, null); k.prism(ring, 2.42, 2.78, body, null); k.loft(ring, 2.78, grow(ring, -0.2), 3.0, body, body);
  k.box(0, 2.98, -1.6, 1.7, 0.2, 3.4, tint(body, 0xd9dcd8)); if (!k.lo) { k.box(0, 2.98, 3.2, 1.5, 0.13, 1.5, tint(body, 0xd9dcd8)); k.box(0, 3.0, 0.9, 0.7, 0.05, 0.7, GREY); }
  for (const s of [1, -1]) k.at(0, 0, 0, s * Q, () => { // side: x runs along the bus, z out of it
    const out = 1.25, at = (z: number) => -s * z;
    for (const z of [2.95, -2.95]) { const x = at(z), disc = (r: number, zz: number, d: number, p: Paint) => k.plate(Array.from({ length: k.lo ? 8 : 28 }, (_, i): [number, number] => [x + Math.cos(i * 6.2832 / (k.lo ? 8 : 28)) * r, Math.max(0.24, 0.5 + Math.sin(i * 6.2832 / (k.lo ? 8 : 28)) * r)]), zz, d, p); disc(0.63, out + 0.008, 0, dark); k.at(x, 0.48, out + 0.03, 0, () => { const c = (r: number, zz: number, p: Paint) => k.plate(Array.from({ length: k.lo ? 8 : 28 }, (_, i): [number, number] => [Math.cos(i * 6.2832 / (k.lo ? 8 : 28)) * r, Math.sin(i * 6.2832 / (k.lo ? 8 : 28)) * r]), zz, 0.1, p); c(0.48, 0, RUBBER); if (!k.lo) { c(0.29, 0.012, P(0xb9bdbf, { m: 0.6, r: 0.4, wear: 0.5 })); c(0.1, 0.05, GREY); } }); }
    if (s === 1) for (const [z, w] of [[4.55, 1.25], [-0.35, 1.35]]) { k.box(at(z), 0.36, out + 0.006, w, 2.06, 0.03, dark); for (const q of [-1, 1]) k.box(at(z) + q * w * 0.24, 0.5, out + 0.014, w * 0.41, 1.82, 0.03, pane); if (!k.lo) k.box(at(z), 0.36, out + 0.02, w, 0.05, 0.05, YELLOW); }
    card(k, 'side', at(s === 1 ? -4.2 : 0.4), 2.44, out + 0.012, 1.55, 0.33); if (!k.lo) { k.box(0, 0.98, out + 0.004, 11.2, 0.05, 0.02, P(0xe9e6dc, { r: 0.4 })); for (const z of [5.2, 1.4, -1.6, -5.2]) k.box(at(z), 0.7, out + 0.008, 0.12, 0.05, 0.02, P(0xe08a1c, { r: 0.3 })); }
  });
  // front: one big pane, blind, lamps, wipers, mirrors
  k.box(0, 1.0, 5.99, 2.0, 1.44, 0.05, pane); card(k, 'dest', 0, 2.46, 6.03, 1.7, 0.3, 0.25); k.box(0, 0.3, 5.98, 2.0, 0.24, 0.1, INK); card(k, 'plate', 0, 0.36, 6.035, 0.52); badgeOf(k, 0, 0.66, 6.012);
  for (const s of [1, -1]) { k.box(s * 0.86, 0.66, 5.97, 0.34, 0.2, 0.08, P(0xe8eef0, { r: 0.1, m: 0.5, wear: 0 })); k.box(s * 1.2, 1.72, 6.12, 0.1, 0.5, 0.16, INK); k.beam([s * 1.1, 2.3, 5.9], [s * 1.2, 2.16, 6.14], 0.05, 0.05, INK); if (!k.lo) k.beam([s * 0.75, 1.04, 6.03], [s * 0.1, 1.3, 6.04], 0.03, 0.03, INK); }
  k.at(0, 0, 0, Math.PI, () => { k.box(0, 1.28, 5.99, 1.8, 0.9, 0.04, pane); k.box(0, 0.62, 5.99, 1.5, 0.56, 0.04, P(low, { pat: 'louvre', gl: 0x101213, gh: 0.08, fh: 0.5, r: 0.7 })); k.box(0, 0.3, 5.98, 2.1, 0.22, 0.1, INK); for (const s of [1, -1]) { k.box(s * 1.0, 0.72, 5.98, 0.2, 0.5, 0.06, P(0xa3201a, { r: 0.25 })); k.box(s * 1.0, 1.24, 5.98, 0.2, 0.16, 0.06, P(0xd8841c, { r: 0.25 })); } card(k, 'plate', 0, 0.36, 6.035, 0.52); });
}
const badgeOf = (k: Kit, x: number, y: number, z: number) => k.box(x, y, z, 0.5, 0.06, 0.02, P(0xe9e6dc, { r: 0.4 }));

function platform(k: Kit) {
  const [u0, u1, v0, v1] = PLAT, w = v1 - v0, L = u1 - u0, cu = (u0 + u1) / 2, back = v1 - 0.25, eave = 3.95, wall = 3.5, slope = (v: number) => eave - ((v - v0) / w) * (eave - wall);
  k.box(v0 + w / 2, -0.1, cu, w, 0.25, L, P(0x9a978d, { wear: 0.9 }), LIT(PAVE, 0.12)); k.box(v0 + 0.1, 0.02, cu, 0.22, 0.135, L, YELLOW, LIT(YELLOW, 0.1)); k.box(v0 + 0.75, 0.13, cu, 0.3, 0.026, L - 0.6, SEAMS(YELLOW, 0.3, 0.3, 0xa97a14), LIT(SEAMS(YELLOW, 0.3, 0.3, 0xa97a14), 0.1));
  // back wall: green tiles below, cream above, a coping between wall and roof
  k.box(back + 0.125, 0.15, cu, 0.25, 1.1, L, LIT(SEAMS(P(0x3f7a4a, { r: 0.35, wear: 0.5 }), 0.3, 0.15, 0x2c5836), 0.1)); k.box(back + 0.125, 1.25, cu, 0.25, 1.75, L, LIT(CREAM, 0.13)); k.box(back + 0.12, 1.22, cu, 0.3, 0.07, L, INK); k.box(back + 0.12, 2.98, cu, 0.32, 0.08, L, GREY);
  // roof: a sheet on beams, columns in front, tubes below
  const r0 = v0 - 0.1, r1 = v1 + 0.5, y0 = slope(r0), y1 = slope(r1), z0 = u0 - 0.7, z1 = u1 + 0.7, sheet = P(0x5f7a6b, { pat: 'rafters', gl: 0x4c6458, gw: 0.4, gh: 9, m: 0.3, r: 0.55, wear: 0.7 }), soffit = LIT(P(0xd3d9d2, { pat: 'rafters', gl: 0xb4bdb4, gw: 0.4, gh: 9, wear: 0.4 }), 0.14), waves = Math.round((z1 - z0) / 0.4);
  k.g.quad([r0, y0 + 0.2, z0], [r0, y0 + 0.2, z1], [r1, y1 + 0.2, z1], [r1, y1 + 0.2, z0], sheet, 0, 0, waves, 1); k.g.quad([r0, y0, z1], [r0, y0, z0], [r1, y1, z0], [r1, y1, z1], soffit, waves, 0, 0, 1);
  k.box(r0, y0 - 0.12, (z0 + z1) / 2, 0.12, 0.52, z1 - z0, GREEN); k.box(r1, y1 - 0.06, (z0 + z1) / 2, 0.16, 0.24, z1 - z0, GREY); for (const z of [z0, z1]) k.beam([r0, y0 - 0.02, z], [r1, y1 - 0.02, z], 0.1, 0.26, GREEN);
  for (const u of [u0 + 8.6, u1 - 8.6]) k.at(r0 - 0.07, y0 - 0.11, u, -Q, () => card(k, 'roof', 0, 0, 0, 9.8, 0.5, 0.35));
  for (const [u, v] of COLUMNS) { k.box(v, 0.15, u, 0.2, slope(v) - 0.35, 0.2, STEEL); k.box(v, 0.15, u, 0.225, 1.0, 0.225, GREEN); k.box(v, 0.15, u, 0.34, 0.1, 0.34, INK); k.beam([r0 + 0.1, slope(r0) - 0.2, u], [r1 - 0.2, slope(r1) - 0.2, u], 0.12, 0.2, STEEL); }
  for (let i = 0; i < (k.lo ? 4 : 8); i++) { const u = u0 + (L * (i + 0.5)) / (k.lo ? 4 : 8); for (const v of [41.9, 45]) { k.box(v, slope(v) - 0.1, u, 0.2, 0.07, 1.5, STEEL); k.box(v, slope(v) - 0.135, u, 0.07, 0.04, 1.36, TUBE); } }
  // what hangs and stands along the wall; faces the street
  const on = (u: number, fn: () => void) => k.at(back - 0.02, 0, u, -Q, fn);
  on(45.6, () => card(k, 'notice', 0, 1.45, 0.02, 3.0, 1.4, 0.1)); on(40.8, () => card(k, 'poster', 0, 1.4, 0.02, 0.95, 0, 0.1)); on(55.6, () => card(k, 'rules', 0, 1.35, 0.02, 0.9, 0, 0.1)); on(35.2, () => { k.box(0, 1.95, 0.08, 1.24, 0.76, 0.12, INK); card(k, 'tv', 0, 1.99, 0.15, 1.14, 0.68, 0.6); });
  for (const u of [57.3, 58.7]) on(u, () => { k.box(0, 0.15, 0.24, 1.4, 1.75, 0.46, P(0x6f8a93, { wear: 0.5, r: 0.6 })); card(k, 'locker', 0, 0.17, 0.476, 1.38, 1.7, 0.06); });
  on(42, () => { k.box(0, 0.15, 0.24, 0.36, 0.92, 0.36, P(0xeceae4, { r: 0.4 })); k.cyl(0, 1.07, 0.24, 0.14, 0.14, 0.34, 10, P(0x5d9bc0, { r: 0.1, m: 0.3, wear: 0 })); k.box(0, 0.78, 0.43, 0.2, 0.04, 0.06, INK); }); // water
  on(37.9, () => { k.box(0, 0.15, 0.3, 1.5, 0.78, 0.55, P(0x8a5f3c, { wear: 0.6 }), P(0xd8d4c6, { r: 0.4 })); k.cyl(-0.4, 0.93, 0.3, 0.13, 0.11, 0.3, 10, P(0xc9ced0, { m: 0.8, r: 0.25 })); for (const x of [0.05, 0.2, 0.35]) k.cyl(x, 0.93, 0.34, 0.04, 0.045, 0.09, 8, P(0xf2efe6, { r: 0.3 })); k.box(0.55, 0.93, 0.28, 0.24, 0.2, 0.18, P(0xc9402c, { r: 0.6 })); }); // kopi corner: urn, cups, biscuit tin
  on(47.8, () => { k.box(0, 0.75, 0.14, 0.3, 0.68, 0.22, P(0xc0281d, { r: 0.4 })); k.box(0, 0.9, 0.26, 0.18, 0.36, 0.02, P(0xf2f0e8)); }); // extinguisher box
  // the fan that never stops, on the first column of the rest corner
  k.at(40.72, 2.45, 37.4, -2.5, () => { k.beam([0, 0, -0.1], [0, 0, 0.2], 0.05, 0.05, GREY); if (k.lo) return; const ring = (r: number, z: number): [number, number, number][] => Array.from({ length: 13 }, (_, i) => [Math.cos((i * 6.2832) / 12) * r, 0.02 + Math.sin((i * 6.2832) / 12) * r, z]);
    k.cyl(0, -0.05, 0.12, 0.08, 0.08, 0.14, 8, GREY); for (const [rad, z] of [[0.3, 0.2], [0.3, 0.32], [0.2, 0.35], [0.1, 0.36]]) { const l = ring(rad, z); for (let i = 0; i < 12; i++) k.beam(l[i], l[i + 1], 0.012, 0.012, STEEL); }
    for (let i = 0; i < 6; i++) { const a = (i * 6.2832) / 6; k.beam([Math.cos(a) * 0.3, 0.02 + Math.sin(a) * 0.3, 0.2], [Math.cos(a) * 0.3, 0.02 + Math.sin(a) * 0.3, 0.32], 0.012, 0.012, STEEL); k.beam([Math.cos(a) * 0.3, 0.02 + Math.sin(a) * 0.3, 0.32], [0, 0.02, 0.37], 0.012, 0.012, STEEL); }
    for (let i = 0; i < 3; i++) { const a = i * 2.0944 + 0.4, p = (r: number, t: number): [number, number] => [Math.cos(a + t) * r, 0.02 + Math.sin(a + t) * r]; k.plate([p(0.05, -0.5), p(0.26, -0.42), p(0.27, 0.1), p(0.05, 0.5)], 0.26, 0.01, P(0x6fa0a8, { r: 0.4, wear: 0.1 })); } });
}

function kiosk(k: Kit) {
  const [u0, u1, v0, v1] = KIOSK, L = u1 - u0, D = v1 - v0, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, top = 2.75, panel = LIT(P(0xe7e3d5, { wear: 0.5, r: 0.6 }), 0.12);
  k.box(cv, 0.15, cu, D, 0.95, L, LIT(SEAMS(GREEN, 0.9, 1.2, 0x3a6d20), 0.1)); k.box(cv, 2.32, cu, D, top - 2.32, L, panel); k.box(cv, top, cu, D + 0.3, 0.1, L + 0.3, INK); for (const u of [u0 + 0.06, u1 - 0.06]) for (const v of [v0 + 0.06, v1 - 0.06]) k.box(v, 1.1, u, 0.12, 1.22, 0.12, STEEL);
  k.at(v0, 0, cu, -Q, () => { // front, x along the street
    card(k, 'office', 0, 1.1, -0.35, L - 0.24, 1.24, 0.55); k.g.quad([-L / 2, 1.108, 0], [L / 2, 1.108, 0], [L / 2, 1.108, -0.4], [-L / 2, 1.108, -0.4], P(0xc9c4b4), 0, 0, 1, 1);
    k.box(0, 1.04, 0.14, L - 0.3, 0.06, 0.42, P(0x7a5535, { r: 0.35, wear: 0.4 })); for (const x of [-1.55, 1.55]) k.box(x, 1.1, 0, 0.05, 1.22, 0.05, STEEL); card(k, 'desk', 0, 2.33, 0.012, 3.0, 0.4, 0.8);
    k.box(-0.35, 1.1, 0.18, 0.2, 0.25, 0.1, INK); k.box(-0.35, 1.17, 0.235, 0.14, 0.12, 0.012, P(0x6fd05a, { glow: 0.8, wear: 0 })); k.box(0.45, 1.1, 0.16, 0.36, 0.025, 0.24, P(0xf4f1e4)); k.box(1.35, 1.1, 0.18, 0.12, 0.12, 0.12, P(0xc9402c)); // card reader, log sheet, pens
  });
  for (const [u, h] of [[u0, Math.PI], [u1, 0]] as const) k.at(cv, 0, u, h, () => { k.g.quad([-D / 2, 1.1, -0.02], [D / 2, 1.1, -0.02], [D / 2, 2.32, -0.02], [-D / 2, 2.32, -0.02], { ...GLASSY(0x7d9a90, 0.9, 1.5, 1.2, 0xc9ccc6), key: 1 }, 0, 0, 2, 1); if (h === 0) { k.box(-0.6, 0.15, 0.02, 0.92, 2.1, 0.05, P(0x3f7a4a, { wear: 0.4, r: 0.5 })); k.box(-0.26, 1.15, 0.06, 0.05, 0.14, 0.05, GREY); } });
  k.at(cv, 0, u0, Math.PI, () => { k.box(0.6, 1.95, 0.2, 0.8, 0.55, 0.32, P(0xe4e4de, { r: 0.5, wear: 0.7 })); k.box(0.5, 2.0, 0.37, 0.42, 0.42, 0.02, P(0x4a5054, { pat: 'louvre', gl: 0x1c1f21, gh: 0.05, fh: 0.5 })); });
}

function gate(k: Kit) {
  const [[u, a], [, b]] = GATE_POSTS, w = b - a, m = (a + b) / 2;
  for (const v of [a, b]) { k.box(v, 0, u, 0.36, 5.9, 0.36, STEEL); k.box(v, 0, u, 0.4, 1.15, 0.4, GREEN); k.box(v, 1.15, u, 0.4, 0.12, 0.4, YELLOW); k.box(v, 0, u, 0.62, 0.16, 0.62, P(0x9a978d, { wear: 0.9 })); }
  k.box(m, 4.86, u, w, 0.1, 0.3, STEEL); k.box(m, 5.86, u, w + 0.5, 0.1, 0.46, INK); k.box(m, 4.96, u, w - 0.3, 0.9, 0.16, INK); for (const h of [0, Math.PI]) k.at(m, 0, u, h, () => { card(k, 'gate', 0, 4.98, 0.1, 7.9, 0.864, 0.75); card(k, 'height', -w / 2 - 0.02, 2.1, 0.22, 0.62, 0.62, 0.12); card(k, 'rules', w / 2 + 0.02, 1.7, 0.22, 0.66, 0, 0.12); for (const x of [-2.6, 0, 2.6]) { k.beam([x, 5.92, 0.1], [x, 5.98, 0.55], 0.04, 0.04, INK); k.box(x, 5.92, 0.55, 0.5, 0.06, 0.12, TUBE); } });
  // the barrier, up: nobody has seen it down since 2019
  const s = b + 0.55; k.box(s, 0, u - 0.9, 0.34, 1.05, 0.34, P(0xe0a320, { wear: 0.5, r: 0.5 })); k.box(s, 1.05, u - 0.9, 0.38, 0.06, 0.38, INK); for (let i = 0; i < 9; i++) { const y = 0.9 + i * 0.5; k.beam([s + 0.06 * i * 0.5, y, u - 0.68], [s + 0.06 * (i + 1) * 0.5, y + 0.5, u - 0.68], 0.05, 0.1, i % 2 ? P(0xc3271b, { r: 0.5 }) : P(0xf1efe8, { r: 0.5 })); }
}

function fence(k: Kit) {
  const F = FENCE, t = uv('mesh'), h = 2.1, post = tint(GREEN, 0x3f6b46), run = (v0: number, u0: number, v1: number, u1: number) => {
    const L = Math.hypot(v1 - v0, u1 - u0), n = Math.round(L / 2.6), at = (i: number, y: number): [number, number, number] => [v0 + ((v1 - v0) * i) / n, y, u0 + ((u1 - u0) * i) / n], p = P(0x5f8f66, { r: 0.6 });
    for (let i = 0; i <= n; i++) { const [x, , z] = at(i, 0); k.box(x, 0, z, 0.08, h + 0.28, 0.08, post); if (i < n) { k.a.quad(at(i, 0.2), at(i + 1, 0.2), at(i + 1, 0.2 + h), at(i, 0.2 + h), p, t.u0, t.v0, t.u1, t.v1); if (!k.lo) k.beam(at(i, 0.2 + h), at(i + 1, 0.2 + h), 0.05, 0.05, post); } }
  };
  run(F.v, F.u0, F.v, PLAT[0]); run(F.v, PLAT[1], F.v, F.u1); run(F.side, F.u0, F.v, F.u0); run(F.side, F.u1, F.v, F.u1);
}
function totem(k: Kit) {
  const [u, v] = TOTEM; k.box(v, -0.1, u, 1.9, 0.32, 0.7, P(0x9a978d, { wear: 0.9 })); k.box(v, 0.2, u, 1.5, 3.95, 0.24, INK); for (const h of [0, Math.PI]) k.at(v, 0, u, h, () => card(k, 'totem', 0, 0.42, 0.13, 1.42, 3.6, 0.7)); k.box(v, 4.1, u, 1.6, 0.08, 0.34, GREEN);
}

const C = toWorld(40, 27), place = (k: Kit, fn: () => void) => k.at(0, 0, 0, H, () => k.at(-27, 0, -40, 0, fn));
export const yard: LandmarkDef = {
  id: 'yard', name: 'BAS LAH Bus Yard', x: C.x, z: C.z, radius: 62, replaces: [],
  build(q) {
    const k = new Kit(q.tier === 'low'), o = new THREE.Group(); o.name = 'yard';
    place(k, () => {
      platform(k); kiosk(k); gate(k); fence(k); totem(k); [[0x5f9f33, 0x2c5a22, 2], [0xefece4, 0xb3202a, 3]].forEach(([a, b, s], i) => k.at(PARKED[i][1], 0, PARKED[i][0], 0, () => bus(k, a, b, s)));
      for (const [n, [u, v]] of [['one', BAY], ['two', PARKED[0]], ['three', PARKED[1]]] as const) k.at(v, 0, u - 8, Math.PI, () => card(k, n, 0, 0.02, 0, 0.95, 1.5, 0, 0xffffff, true));
    });
    o.add(k.g.mesh(solidMaterial(k.lo), false), k.a.mesh(yardCards(k.lo), true)); return o;
  },
};
