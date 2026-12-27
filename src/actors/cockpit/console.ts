// What the captain's terminal shows, as data, and how it is painted. One painter for both places: the screen on the dash and the panel on the picture.
export type Tone = 'ok' | 'warn' | 'bad' | 'info';
/** Something to click, by its number. hot = the one that helps now. Without `at` it is one of the keys at the bottom, and the number keys press it too. */
export interface TermKey { n: number; text: string; badge?: number; on?: boolean; hot?: boolean; /** x, y, width, height on the screen. */ at?: [number, number, number, number]; look?: Look }
/** go, no = a large answer; card = one line across; row = a name in a list; seat = one on the plan of the bus. */
export type Look = 'go' | 'no' | 'card' | 'row' | 'seat' | 'coin' | 'note';
export interface TermView {
  title: string; clock: string; pax: number; bell: boolean;
  /** The service tile and how the bus runs, on the first page. */ service?: string; when?: { text: string; tone: Tone };
  small?: string; /** Wraps onto as many lines as there is room for. */ big?: string;
  rows?: { l: string; r?: string; tone?: Tone }[]; /** What has been typed, in as many boxes. */ typed?: { text: string; of: number };
  /** The bus from above, for the seats. */ plan?: boolean;
  /** Only this, large, in the middle: something was done, or did not work. */ word?: { text: string; tone: Tone };
  keys: TermKey[];
}
export const TERM_W = 512, TERM_H = 320;
const FONT = '"Helvetica Neue", Arial, "Liberation Sans", sans-serif', TONE: Record<Tone, string> = { ok: '#59d98a', warn: '#ffb63d', bad: '#ff6b57', info: '#5fc3ff' };

/** Where each key is, in the 512 x 320 of the screen: two rows of three, or of five for the digits. */
const digits = (keys: TermKey[]) => keys.length > 6 && !keys.some((k) => k.at);
const boxes = (keys: TermKey[]) => { const c = digits(keys) ? 5 : 3, w = (TERM_W - 12 - (c - 1) * 8) / c, h = 52; return keys.map((k, j) => { if (k.at) return { k, x: k.at[0], y: k.at[1], w: k.at[2], h: k.at[3] }; const i = c === 5 ? j : k.n - 1; return { k, x: 6 + (i % c) * (w + 8), y: TERM_H - 2 * (h + 6) + Math.floor(i / c) * (h + 6), w, h }; }); };
/** The number of the key at a point of the screen, or null. */
export const keyAt = (v: TermView, x: number, y: number): number | null => boxes(v.keys).find((b) => x >= b.x - 3 && x <= b.x + b.w + 3 && y >= b.y - 3 && y <= b.y + b.h + 3)?.k.n ?? null;
export const keySpot = (v: TermView, n: number): { x: number; y: number } => { const b = boxes(v.keys).find((q) => q.k.n === n); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : { x: TERM_W / 2, y: TERM_H / 2 }; };

export function paintTerm(g: CanvasRenderingContext2D, v: TermView) {
  const T = (t: string, x: number, y: number, px: number, c: string, al: CanvasTextAlign = 'left', w = 700, max?: number) => { g.font = `${w} ${px}px ${FONT}`; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(t, x, y, max); };
  const box = (x: number, y: number, w: number, h: number, c: string, r = 9) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const wrap = (t: string, px: number, w: number, max: number, lines: number) => { g.font = `${w} ${px}px ${FONT}`; const out = ['']; for (const q of t.split(' ')) { const n = (out[out.length - 1] + ' ' + q).trim(); if (g.measureText(n).width > max && out[out.length - 1] && out.length < lines) out.push(q); else out[out.length - 1] = n; } return out; };
  const ring = (x: number, y: number, w: number, h: number, r: number) => { g.strokeStyle = '#ffd35c'; g.lineWidth = 4; g.beginPath(); g.roundRect(x + 2, y + 2, w - 4, h - 4, r); g.stroke(); };
  /** What is clicked on the screen itself, away from the keys. */
  function tile(k: TermKey, x: number, y: number, w: number, h: number) {
    const L = k.look, cx = x + w / 2, cy = y + h / 2;
    if (L === 'coin') { const r = Math.min(w, h) / 2; g.fillStyle = k.n % 2 ? '#d9a93f' : '#c3cad0'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.strokeStyle = 'rgb(0 0 0 / .28)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r - 6, 0, 7); g.stroke(); T(k.text, cx, cy + 1, 25, '#1d1708', 'center', 800); if (k.hot) ring(x - 3, y - 3, w + 6, h + 6, r); return; }
    if (L === 'note') { box(x, y + h * 0.16, w, h * 0.68, '#8a6bb0', 6); T(k.text, cx, cy + 1, 27, '#fff', 'center', 800); if (k.hot) ring(x - 3, y + h * 0.16 - 3, w + 6, h * 0.68 + 6, 8); return; }
    if (L === 'seat') { box(x, y, w, h, k.on ? '#ff6b57' : '#2f6f8c', 8); box(x + w - 10, y + 4, 7, h - 8, k.on ? '#ffb1a6' : '#5a9ab6', 3); return; } // the back of the seat away from the front. Which one it is has to be found: no yellow frame
    if (L === 'row') { box(x, y, w, h, '#123646'); g.fillStyle = k.on ? '#59d98a' : '#ffd35c'; g.beginPath(); g.arc(x + 18, cy, 7, 0, 7); g.fill(); T(k.text, x + 34, cy + 1, 20, '#fff', 'left', 700, w - 42); return; }
    if (L === 'card') { box(x, y, w, h, '#4a3a0c'); ring(x, y, w, h, 8); T(k.text, x + 14, cy + 1, 21, '#ffe9ae', 'left', 700, w - 52); T('\u25B6', x + w - 22, cy + 1, 18, '#ffd35c', 'center'); return; }
    box(x, y, w, h, L === 'go' ? '#1f7a4d' : '#7a2a22', 12); const l = wrap(k.text, 28, 800, w - 24, 2); l.forEach((t, i) => T(t, cx, cy + 1 + (i - (l.length - 1) / 2) * 30, 28, '#fff', 'center', 800, w - 20)); if (k.hot) ring(x, y, w, h, 11);
  }
  g.fillStyle = '#07131c'; g.fillRect(0, 0, TERM_W, TERM_H); g.fillStyle = v.bell ? '#d8281c' : '#10303f'; g.fillRect(0, 0, TERM_W, 40);
  T(v.clock, 14, 22, 26, '#e8f4f8'); T(v.bell ? 'BELL · STOPPING' : v.title.toUpperCase(), TERM_W / 2, 22, 21, v.bell ? '#fff' : '#8fb6c6', 'center', 700, 260); T(`${v.pax} on board`, TERM_W - 14, 22, 22, v.bell ? '#fff' : '#a9c9d6', 'right', 600);
  if (v.word) { const l = wrap(v.word.text, 40, 800, 440, 3); box(TERM_W / 2 - 30, 70, 60, 8, TONE[v.word.tone], 4); l.forEach((t, i) => T(t, TERM_W / 2, 185 + (i - (l.length - 1) / 2) * 48, 40, '#fff', 'center', 800, 484)); }
  let y = 46;
  if (v.service) { box(12, y, 128, 62, '#f0b429'); T(v.service, 76, y + 33, 48, '#141005', 'center', 800, 118); box(150, y, 350, 62, '#0d2532'); if (v.when) T(v.when.text, 325, y + 33, 36, TONE[v.when.tone], 'center', 800, 330); y += 68; }
  if (v.small) { T(v.small.toUpperCase(), 14, y + 9, 16, '#7fa7b8', 'left', 600, 484); y += 20; }
  if (v.big) { const px = v.service ? 32 : 27, room = v.service ? 1 : 4, l = wrap(v.big, px, v.service ? 700 : 600, 484, room); l.forEach((t, i) => T(t, 14, y + px * 0.55 + i * px * 1.16, px, '#fff', 'left', v.service ? 700 : 600, 484)); y += l.length * px * 1.16 + 6; }
  if (v.typed) { const w = 54, x0 = (TERM_W - v.typed.of * (w + 10) + 10) / 2; for (let i = 0; i < v.typed.of; i++) { box(x0 + i * (w + 10), y + 4, w, 60, i === v.typed.text.length ? '#1d4d63' : '#0d2532'); T(v.typed.text[i] ?? '', x0 + i * (w + 10) + w / 2, y + 36, 42, '#ffe08a', 'center', 800); } y += 70; }
  for (const r of v.rows ?? []) { T(r.l, 14, y + 13, 23, '#cfe0e7', 'left', 600, r.r ? 330 : 484); if (r.r) T(r.r, TERM_W - 14, y + 13, 23, TONE[r.tone ?? 'info'], 'right', 700, 200); y += 27; }
  if (v.plan) { box(52, 92, 448, 212, '#0d2532', 22); T('F', 68, 146, 18, '#7fa7b8', 'center', 800); T('R', 68, 168, 18, '#7fa7b8', 'center', 800); T('O', 68, 190, 18, '#7fa7b8', 'center', 800); T('N', 68, 212, 18, '#7fa7b8', 'center', 800); T('T', 68, 234, 18, '#7fa7b8', 'center', 800); T('DRIVER', 26, 116, 12, '#7fa7b8', 'center', 700, 44); T('DOOR', 26, 278, 12, '#ffd35c', 'center', 700, 44); box(64, 298, 44, 8, '#ffd35c', 3); box(270, 298, 60, 8, '#ffd35c', 3); }
  const many = digits(v.keys);
  for (const { k, x, y: ky, w, h } of boxes(v.keys)) {
    if (k.look) { tile(k, x, ky, w, h); continue; }
    box(x, ky, w, h, k.on ? '#1f7a4d' : '#174355'); if (k.hot) { g.strokeStyle = '#ffd35c'; g.lineWidth = 4; g.beginPath(); g.roundRect(x + 2, ky + 2, w - 4, h - 4, 8); g.stroke(); }
    if (many) { T(k.text, x + w / 2, ky + h / 2 + 1, 30, '#fff', 'center', 800); continue; }
    if (k.n < 10) T(String(k.n), x + 13, ky + h / 2 + 1, 20, '#ffd35c', 'center', 800); else { T(k.text, x + w / 2, ky + h / 2 + 1, 21, '#fff', 'center', 700, w - 12); continue; } const l = wrap(k.text, 21, 700, w - 32 - (k.badge ? 24 : 0), 2); l.forEach((t, i) => T(t, x + 26, ky + h / 2 + 1 + (i - (l.length - 1) / 2) * 21, 21, '#fff', 'left', 700, w - 32 - (k.badge ? 24 : 0)));
    if (k.badge) { g.fillStyle = '#ff5a45'; g.beginPath(); g.arc(x + w - 18, ky + h / 2, 13, 0, 7); g.fill(); T(String(k.badge), x + w - 18, ky + h / 2 + 1, 18, '#fff', 'center', 800); }
  }
}
