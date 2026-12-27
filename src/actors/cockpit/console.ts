// What the captain's terminal shows, as data, and how it is painted. One painter for both places: the screen on the dash and the panel on the picture.
export type Tone = 'ok' | 'warn' | 'bad' | 'info';
/** A key under the screen, by its number. hot = the one that helps now. */
export interface TermKey { n: number; text: string; badge?: number; on?: boolean; hot?: boolean }
export interface TermView {
  title: string; clock: string; pax: number; bell: boolean;
  /** The service tile and how the bus runs, on the first page. */ service?: string; when?: { text: string; tone: Tone };
  small?: string; /** Wraps onto as many lines as there is room for. */ big?: string;
  rows?: { l: string; r?: string; tone?: Tone }[]; /** What has been typed, in as many boxes. */ typed?: { text: string; of: number };
  /** Only this, large, in the middle: something was done, or did not work. */ word?: { text: string; tone: Tone };
  keys: TermKey[];
}
export const TERM_W = 512, TERM_H = 320;
const FONT = '"Helvetica Neue", Arial, "Liberation Sans", sans-serif', TONE: Record<Tone, string> = { ok: '#59d98a', warn: '#ffb63d', bad: '#ff6b57', info: '#5fc3ff' };

/** Where each key is, in the 512 x 320 of the screen: two rows of three, or of five for the digits. */
const boxes = (keys: TermKey[]) => { const c = keys.length > 6 ? 5 : 3, w = (TERM_W - 12 - (c - 1) * 8) / c, h = 52; return keys.map((k, j) => { const i = c === 5 ? j : k.n - 1; return { k, x: 6 + (i % c) * (w + 8), y: TERM_H - 2 * (h + 6) + Math.floor(i / c) * (h + 6), w, h }; }); };
/** The number of the key at a point of the screen, or null. */
export const keyAt = (v: TermView, x: number, y: number): number | null => boxes(v.keys).find((b) => x >= b.x - 3 && x <= b.x + b.w + 3 && y >= b.y - 3 && y <= b.y + b.h + 3)?.k.n ?? null;
export const keySpot = (v: TermView, n: number): { x: number; y: number } => { const b = boxes(v.keys).find((q) => q.k.n === n); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : { x: TERM_W / 2, y: TERM_H / 2 }; };

export function paintTerm(g: CanvasRenderingContext2D, v: TermView) {
  const T = (t: string, x: number, y: number, px: number, c: string, al: CanvasTextAlign = 'left', w = 700, max?: number) => { g.font = `${w} ${px}px ${FONT}`; g.textAlign = al; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(t, x, y, max); };
  const box = (x: number, y: number, w: number, h: number, c: string, r = 9) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const wrap = (t: string, px: number, w: number, max: number, lines: number) => { g.font = `${w} ${px}px ${FONT}`; const out = ['']; for (const q of t.split(' ')) { const n = (out[out.length - 1] + ' ' + q).trim(); if (g.measureText(n).width > max && out[out.length - 1] && out.length < lines) out.push(q); else out[out.length - 1] = n; } return out; };
  g.fillStyle = '#07131c'; g.fillRect(0, 0, TERM_W, TERM_H); g.fillStyle = v.bell ? '#d8281c' : '#10303f'; g.fillRect(0, 0, TERM_W, 40);
  T(v.clock, 14, 22, 26, '#e8f4f8'); T(v.bell ? 'BELL · STOPPING' : v.title.toUpperCase(), TERM_W / 2, 22, 21, v.bell ? '#fff' : '#8fb6c6', 'center', 700, 260); T(`${v.pax} on board`, TERM_W - 14, 22, 22, v.bell ? '#fff' : '#a9c9d6', 'right', 600);
  if (v.word) { const l = wrap(v.word.text, 40, 800, 440, 3); box(TERM_W / 2 - 30, 70, 60, 8, TONE[v.word.tone], 4); l.forEach((t, i) => T(t, TERM_W / 2, 185 + (i - (l.length - 1) / 2) * 48, 40, '#fff', 'center', 800, 484)); }
  let y = 46;
  if (v.service) { box(12, y, 128, 62, '#f0b429'); T(v.service, 76, y + 33, 48, '#141005', 'center', 800, 118); box(150, y, 350, 62, '#0d2532'); if (v.when) T(v.when.text, 325, y + 33, 36, TONE[v.when.tone], 'center', 800, 330); y += 68; }
  if (v.small) { T(v.small.toUpperCase(), 14, y + 9, 16, '#7fa7b8', 'left', 600, 484); y += 20; }
  if (v.big) { const px = v.service ? 32 : 27, room = v.service ? 1 : 4, l = wrap(v.big, px, v.service ? 700 : 600, 484, room); l.forEach((t, i) => T(t, 14, y + px * 0.55 + i * px * 1.16, px, '#fff', 'left', v.service ? 700 : 600, 484)); y += l.length * px * 1.16 + 6; }
  if (v.typed) { const w = 54, x0 = (TERM_W - v.typed.of * (w + 10) + 10) / 2; for (let i = 0; i < v.typed.of; i++) { box(x0 + i * (w + 10), y + 4, w, 60, i === v.typed.text.length ? '#1d4d63' : '#0d2532'); T(v.typed.text[i] ?? '', x0 + i * (w + 10) + w / 2, y + 36, 42, '#ffe08a', 'center', 800); } y += 70; }
  for (const r of v.rows ?? []) { T(r.l, 14, y + 13, 23, '#cfe0e7', 'left', 600, r.r ? 330 : 484); if (r.r) T(r.r, TERM_W - 14, y + 13, 23, TONE[r.tone ?? 'info'], 'right', 700, 200); y += 27; }
  for (const { k, x, y: ky, w, h } of boxes(v.keys)) {
    const digits = v.keys.length > 6; box(x, ky, w, h, k.on ? '#1f7a4d' : '#174355'); if (k.hot) { g.strokeStyle = '#ffd35c'; g.lineWidth = 4; g.beginPath(); g.roundRect(x + 2, ky + 2, w - 4, h - 4, 8); g.stroke(); }
    if (digits) { T(k.text, x + w / 2, ky + h / 2 + 1, 30, '#fff', 'center', 800); continue; }
    T(String(k.n), x + 13, ky + h / 2 + 1, 20, '#ffd35c', 'center', 800); const l = wrap(k.text, 21, 700, w - 32 - (k.badge ? 24 : 0), 2); l.forEach((t, i) => T(t, x + 26, ky + h / 2 + 1 + (i - (l.length - 1) / 2) * 21, 21, '#fff', 'left', 700, w - 32 - (k.badge ? 24 : 0)));
    if (k.badge) { g.fillStyle = '#ff5a45'; g.beginPath(); g.arc(x + w - 18, ky + h / 2, 13, 0, 7); g.fill(); T(String(k.badge), x + w - 18, ky + h / 2 + 1, 18, '#fff', 'center', 800); }
  }
}
