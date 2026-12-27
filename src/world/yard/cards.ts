// Lettering, notices and the mesh of the fence: one small picture for the whole yard, and the material that shows it.
import * as THREE from 'three';
import { G, rng } from '../../core/shared';
import { makeCanvas } from '../canvas';

type C = CanvasRenderingContext2D;
const W = 1024, HT = 1024, SANS = '"Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif', HAN = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif', TAMIL = '"Tamil Sangam MN", "Noto Sans Tamil", Latha, "Nirmala UI", sans-serif';
const GREEN = '#4f8f2a', INK = '#14201a', CREAM = '#f3efe2', RED = '#d23a26';
const text = (c: C, t: string, x: number, y: number, px: number, col: string, font = SANS, wt = 'bold', max?: number, al: CanvasTextAlign = 'center') => { c.font = `${wt} ${px}px ${font}`; c.fillStyle = col; c.textAlign = al; c.textBaseline = 'middle'; c.fillText(t, x, y, max); };
const box = (c: C, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
/** The mark of the company: a bus front that smiles, in a round badge. */
function badge(c: C, x: number, y: number, r: number, ring = CREAM, face = INK) {
  c.fillStyle = ring; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill(); c.fillStyle = face; c.beginPath(); c.roundRect(x - r * 0.56, y - r * 0.6, r * 1.12, r * 1.08, r * 0.2); c.fill();
  c.fillStyle = ring; c.beginPath(); c.roundRect(x - r * 0.42, y - r * 0.44, r * 0.84, r * 0.4, r * 0.08); c.fill(); for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * r * 0.32, y + r * 0.16, r * 0.1, 0, 6.3); c.fill(); box(c, face, x + s * r * 0.36 - r * 0.09, y + r * 0.4, r * 0.18, r * 0.22); }
  c.strokeStyle = ring; c.lineWidth = r * 0.08; c.beginPath(); c.arc(x, y + r * 0.1, r * 0.2, 0.5, 2.64); c.stroke();
}
function paper(c: C, x: number, y: number, w: number, h: number, head: string, r: () => number, rows = 7) { box(c, '#00000030', x + 2, y + 3, w, h); box(c, '#f7f5ee', x, y, w, h); box(c, head, x, y, w, h * 0.14); for (let i = 0; i < rows; i++) box(c, '#6d7175', x + w * 0.08, y + h * (0.24 + (i * 0.7) / rows), w * (0.4 + r() * 0.44), Math.max(1.5, h * 0.028)); c.fillStyle = RED; c.beginPath(); c.arc(x + w / 2, y + 4, 3, 0, 6.3); c.fill(); }

/** name: x, y, w, h, painter */
const TILES: Record<string, [number, number, number, number, (c: C, w: number, h: number) => void]> = {
  gate: [0, 0, 1024, 112, (c, w, h) => { box(c, GREEN, 0, 0, w, h); box(c, INK, 0, h - 9, w, 9); badge(c, 58, 51, 42); text(c, 'BAS LAH', 118, 54, 70, CREAM, SANS, '900', 330, 'left'); box(c, '#ffffff70', 474, 18, 3, 68); text(c, 'Shenton Way Bus Yard', 500, 35, 36, CREAM, SANS, 'bold', 500, 'left'); text(c, 'Depoh Bas', 500, 78, 24, CREAM, SANS, '500', 150, 'left'); text(c, '巴士车厂', 680, 78, 26, CREAM, HAN, '500', 150, 'left'); text(c, 'பேருந்து பணிமனை', 812, 78, 21, CREAM, TAMIL, '500', 200, 'left'); }],
  roof: [0, 114, 1024, 52, (c, w, h) => { box(c, GREEN, 0, 0, w, h); box(c, CREAM, 0, h - 6, w, 3); badge(c, 34, 23, 19); text(c, 'BAS LAH', 64, 25, 34, CREAM, SANS, '900', 200, 'left'); text(c, 'Bus captains only', w - 26, 25, 22, CREAM, SANS, '500', 260, 'right'); }],
  totem: [0, 168, 176, 448, (c, w, h) => { box(c, GREEN, 0, 0, w, h); box(c, INK, 0, h - 96, w, 96); badge(c, w / 2, 84, 62); text(c, 'BAS', w / 2, 188, 60, CREAM, SANS, '900', 150); text(c, 'LAH', w / 2, 244, 60, CREAM, SANS, '900', 150); text(c, 'Shenton Way', w / 2, 298, 23, CREAM, SANS, 'bold', 156); text(c, 'Bus Yard', w / 2, 327, 23, CREAM, SANS, 'bold', 156); text(c, 'STAFF BUSES', w / 2, h - 66, 20, '#ffd34a', SANS, 'bold', 156); text(c, 'ENTRY', w / 2, h - 34, 34, CREAM, SANS, '900', 156); }],
  office: [180, 168, 420, 188, (c, w, h) => { // what one sees through the window of the kiosk
    const r = rng(31), g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f1ead2'); g.addColorStop(1, '#a89c7c'); c.fillStyle = g; c.fillRect(0, 0, w, h); box(c, '#fffdf2', 60, 0, 300, 7);
    box(c, '#58616a', 14, 26, 96, 82); for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) { box(c, '#cfd4d6', 22 + i * 15, 34 + j * 18, 2, 5); box(c, ['#e0b53a', '#c9ced1', '#4f8f2a', '#d23a26'][Math.floor(r() * 4)], 20 + i * 15, 39 + j * 18, 6, 9); }
    c.fillStyle = '#fdfcf6'; c.beginPath(); c.arc(140, 44, 19, 0, 6.3); c.fill(); c.strokeStyle = INK; c.lineWidth = 3; c.stroke(); c.beginPath(); c.moveTo(140, 44); c.lineTo(140, 32); c.moveTo(140, 44); c.lineTo(149, 48); c.stroke();
    paper(c, 172, 22, 44, 58, GREEN, r, 6); paper(c, 222, 28, 38, 48, '#2a5f9e', r, 5); box(c, '#7b8288', 330, 20, 76, 168); for (let j = 0; j < 4; j++) { box(c, '#959ca1', 334, 26 + j * 38, 68, 33); box(c, '#3f454a', 360, 40 + j * 38, 16, 4); }
    // the auntie of the control point: hair, neck, uniform with collar, face, glasses, smile
    const oval = (f: string, x: number, y: number, a: number, b: number) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y, a, b, 0, 0, 6.3); c.fill(); }; oval('#2c2420', 291, 88, 21, 22); oval('#2c2420', 291, 100, 23, 14); box(c, '#b57f5a', 284, 104, 14, 16);
    c.fillStyle = GREEN; c.beginPath(); c.roundRect(258, 115, 66, 80, 20); c.fill(); c.fillStyle = CREAM; c.beginPath(); c.moveTo(279, 115); c.lineTo(303, 115); c.lineTo(291, 131); c.fill(); c.fillStyle = '#b57f5a'; c.beginPath(); c.moveTo(284, 114); c.lineTo(298, 114); c.lineTo(291, 124); c.fill(); box(c, '#f7f5ee', 303, 134, 13, 6);
    oval('#d39c74', 291, 94, 14.5, 17); c.fillStyle = '#2c2420'; c.beginPath(); c.ellipse(291, 84, 16, 9, -0.12, 3.05, 6.4); c.fill(); for (const e of [-1, 1]) { oval('#231a16', 291 + e * 6, 93, 1.7, 2); c.strokeStyle = '#3a2c28'; c.lineWidth = 1.2; c.strokeRect(286.6 + e * 6, 89.5, 8.8, 7); oval('#dd9a7c', 291 + e * 8.5, 100, 2.8, 1.8); }
    c.strokeStyle = '#8e3f30'; c.lineWidth = 1.8; c.beginPath(); c.arc(291, 99, 5.5, 0.45, 2.7); c.stroke();
    box(c, '#1c2023', 176, 108, 74, 50); box(c, '#9fc6d8', 180, 112, 66, 40); for (let i = 0; i < 5; i++) box(c, i % 2 ? '#e9f3f6' : GREEN, 184, 117 + i * 7, 30 + r() * 26, 4); box(c, '#6b4a30', 0, 166, w, 22); box(c, '#d9432e', 130, 146, 15, 20); box(c, '#f4f1e6', 104, 152, 16, 14); }],
  desk: [180, 360, 420, 56, (c, w, h) => { box(c, INK, 0, 0, w, h); text(c, 'SIGN ON  ·  SIGN OFF', w / 2, h / 2 + 2, 35, '#ffd34a', SANS, '900', w - 24); }],
  notice: [180, 420, 420, 196, (c, w, h) => { const r = rng(5); box(c, '#8a9196', 0, 0, w, h); box(c, '#2f6a45', 7, 7, w - 14, h - 14); text(c, 'DUTY ROSTER', 98, 24, 20, CREAM, SANS, 'bold', 170); box(c, '#f7f5ee', 16, 38, 170, 142);
    for (let j = 0; j < 9; j++) { box(c, '#c6c9c6', 16, 38 + j * 15.7, 170, 1.5); if (j) text(c, String(['121', '106', '133', '70', '107'][j % 5]), 34, 46 + j * 15.7, 12, INK); for (let i = 0; i < 4; i++) box(c, !j ? GREEN : ['#ffe9a0', '#cfe6c0', '#f7f5ee', '#f3c3b8'][Math.floor(r() * 4)], 56 + i * 32, 41 + j * 15.7, 29, 11); }
    paper(c, 200, 22, 62, 82, RED, r); paper(c, 270, 18, 58, 74, '#2a5f9e', r); paper(c, 338, 26, 66, 88, '#e0a52a', r); paper(c, 206, 114, 90, 62, GREEN, r, 5); box(c, '#ffe45e', 308, 124, 42, 42); text(c, 'Who take', 329, 138, 9, INK); text(c, 'my cup??', 329, 150, 9, RED); paper(c, 358, 122, 46, 58, '#6b4a86', r, 5); }],
  poster: [604, 168, 150, 212, (c, w, h) => { box(c, '#f2b63c', 0, 0, w, h); c.fillStyle = '#fbe2a0'; c.beginPath(); c.arc(w / 2, 92, 52, 0, 6.3); c.fill(); box(c, '#fff', 50, 66, 50, 50); c.strokeStyle = '#fff'; c.lineWidth = 8; c.beginPath(); c.arc(102, 90, 14, -1.4, 1.4); c.stroke(); box(c, '#6b3d1e', 54, 70, 42, 9); text(c, 'TIRED?', w / 2, 28, 32, INK, SANS, '900'); text(c, 'Kopi first.', w / 2, 158, 24, INK); text(c, 'Drive later.', w / 2, 184, 24, INK); }],
  rules: [758, 168, 130, 212, (c, w, h) => { box(c, '#f7f5ee', 0, 0, w, h); c.lineWidth = 11; c.strokeStyle = '#c3271b'; c.beginPath(); c.arc(w / 2, 62, 48, 0, 6.3); c.stroke(); text(c, '15', w / 2, 65, 58, INK, SANS, '900'); text(c, 'km/h in yard', w / 2, 130, 18, INK); box(c, '#c3271b', 0, 148, w, 64); text(c, 'NO SMOKING', w / 2, 168, 17, '#fff'); text(c, '禁止吸烟', w / 2, 192, 18, '#fff', HAN); }],
  height: [892, 168, 128, 128, (c) => { c.fillStyle = '#c3271b'; c.beginPath(); c.arc(64, 64, 63, 0, 6.3); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(64, 64, 49, 0, 6.3); c.fill(); text(c, '4.8 m', 64, 66, 32, INK, SANS, '900', 88); for (const s of [-1, 1]) { c.beginPath(); c.moveTo(64, 64 + s * 24); c.lineTo(52, 64 + s * 40); c.lineTo(76, 64 + s * 40); c.fill(); } }],
  one: [892, 300, 60, 90, (c) => text(c, '1', 30, 48, 104, '#e3a01c', SANS, '900')], two: [956, 300, 60, 90, (c) => text(c, '2', 30, 48, 100, '#dcdcd4', SANS, '900', 60)], three: [892, 394, 60, 90, (c) => text(c, '3', 30, 48, 100, '#dcdcd4', SANS, '900', 60)],
  dest: [604, 384, 280, 44, (c, w, h) => { box(c, '#0a0b0a', 0, 0, w, h); text(c, 'OFF SERVICE', w / 2, h / 2 + 2, 33, '#ffa51e', SANS, 'bold', w - 20); }],
  side: [604, 432, 280, 60, (c, w, h) => { badge(c, 30, h / 2, 27, CREAM, INK); text(c, 'BAS LAH', 66, h / 2 + 3, 46, CREAM, SANS, '900', 210, 'left'); }],
  plate: [604, 496, 120, 30, (c, w, h) => { box(c, '#101010', 0, 0, w, h); text(c, 'BL 1965 K', w / 2, h / 2 + 1, 21, '#f2f2ee', SANS, 'bold'); }],
  tv: [728, 496, 150, 92, (c, w, h) => { box(c, '#101214', 0, 0, w, h); box(c, '#3b7fb0', 6, 6, w - 12, h - 12); box(c, '#5c9a45', 6, 52, w - 12, 34); c.fillStyle = '#f4f4f0'; c.beginPath(); c.arc(92, 60, 5, 0, 6.3); c.fill(); for (const [x, y, k] of [[40, 50, RED], [70, 56, '#f4f4f0'], [112, 48, RED]] as const) { box(c, k, x, y, 7, 11); box(c, '#5a3a26', x + 1, y - 6, 5, 6); } box(c, '#14182a', 6, 6, 62, 13); text(c, 'SIN 1 - 1', 37, 13, 10, '#fff'); }],
  locker: [604, 530, 120, 150, (c, w, h) => { box(c, '#6f8a93', 0, 0, w, h); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const x = 2 + i * 40, y = 2 + j * 75; box(c, '#8fa9b1', x, y, 36, 71); for (let k = 0; k < 4; k++) box(c, '#4f656d', x + 9, y + 8 + k * 5, 18, 2); box(c, '#33434a', x + 28, y + 36, 4, 9); box(c, CREAM, x + 10, y + 32, 14, 8); } }],
  mesh: [728, 592, 256, 256, (c, w, h) => { // chain link: one panel of the fence, its rails and the wire
    c.strokeStyle = '#ffffff'; c.lineWidth = 3; for (let i = -16; i < 17; i++) { c.beginPath(); c.moveTo(i * 16, 0); c.lineTo(i * 16 + h, h); c.moveTo(i * 16, h); c.lineTo(i * 16 + h, 0); c.stroke(); } box(c, '#fff', 0, 0, w, 7); box(c, '#fff', 0, h - 8, w, 8); }],
  white: [990, 600, 8, 8, (c, w, h) => box(c, '#fff', 0, 0, w, h)],
};
export type CardName = keyof typeof TILES;
/** u0, v0, u1, v1 and width over height. */
export const uv = (n: string) => { const [x, y, w, h] = TILES[n]; return { u0: (x + 0.6) / W, u1: (x + w - 0.6) / W, v0: 1 - (y + h - 0.6) / HT, v1: 1 - (y + 0.6) / HT, ar: w / h }; };

let made: THREE.MeshStandardMaterial | null = null;
/** Vertex colour times picture; its alpha is how much it shines at night. */
export function yardCards(low: boolean): THREE.MeshStandardMaterial {
  if (made) return made; const k = low ? 0.5 : 1, cv = makeCanvas(W * k, HT * k), c = cv.getContext('2d')!; c.scale(k, k);
  for (const [x, y, w, h, draw] of Object.values(TILES)) { c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); draw(c, w, h); c.restore(); }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = low ? 2 : 8; map.name = 'yard';
  made = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.4, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, name: 'yard-cards' });
  made.onBeforeCompile = (s) => {
    s.uniforms.uNight = G.uNight; s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vColor = vec4(pow(color.rgb, vec3(2.2)), color.a);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;').replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vColor.a * mix(.04, 1.5, uNight);');
  };
  made.customProgramCacheKey = () => 'yard-cards'; return made;
}
