// One place for keyboard, mouse look, gamepad and touch. Call read(dt) once per frame, also while a menu is open (the gamepad is polled there).
//
// Signs: steer and moveX are +1 to the RIGHT, moveY +1 forward, lookX > 0 looks right, lookY > 0 looks up (invertY flips it).
// pressed(a) is true in the one frame after the press, for everybody who asks in that frame.
// While a menu or the big map is open it holds capture(): the bus then gets zeros and no presses.
import '../ui/theme.css';
import { createTouch, type TouchState } from '../ui/touch';
import { clamp, damp } from './shared';
import type { Mode, SaveData } from './types';

export type Action = 'door' | 'horn' | 'use' | 'camera' | 'indL' | 'indR' | 'lights' | 'radio' | 'map' | 'pause' | 'kneel' | 'jump' | 'photo' | 'back' | 'ok' | 'pa' | 'call' | 'wiper' | 'aircon' | 'term';
export type Nav = 'up' | 'down' | 'left' | 'right';
export type Device = 'keys' | 'touch' | 'pad';
export interface Input {
  steer: number; throttle: number; brake: number; handbrake: boolean;
  moveX: number; moveY: number; run: boolean; lookX: number; lookY: number;
  pressed(a: Action): boolean; held(a: Action): boolean;
  /** A slow frame runs the game in several steps: presses count in the first one only, or one tap opens the doors and shuts them again. With a name: that press has been acted on, nobody else may. */ spent(a?: Action): void;
  /** What a key is worth. A key is all or nothing, so the bus says at every step how much of the full wheel (at once, and when held for longer than a second) and of the brake (an ordinary stop) it means at this speed. 1 = everything. Sticks and the touch wheel have the full range anyway. */
  feel: { steer: number; more: number; brake: number };
  device: Device; read(dt: number): void; setMode(m: Mode, cam: string): void; enabled: boolean;
  /** Last radio press: -1 = Q, 1 = R / next. */
  radioDir: -1 | 1;
  /** The captain has a terminal to use: Tab presses 'term', and the number keys end up in digits. */ term: boolean; digits: number[];
  /** Press an action from code or an on-screen button. */
  tap(a: Action): void;
  /** Call at start and after settings change. Tilt asks iOS for permission, so call it from a click then. */
  configure(o: Partial<Pick<SaveData['settings'], 'steer' | 'invertY'>>): void;
  /** Menus take the controls: they get Esc/arrows/pad presses, the game gets nothing. null gives them back. */
  capture(fn: ((k: Action | Nav) => void) | null): void;
  /** What the touch buttons should show. The HUD calls this. */
  touchState(s: TouchState): void;
  /** Shake the pad or phone. strength 0..1 */
  rumble(strength: number, ms: number): void;
}

const KEYS: Record<string, Action> = { KeyF: 'door', Enter: 'door', KeyH: 'horn', KeyE: 'use', KeyC: 'camera', KeyZ: 'indL', KeyX: 'indR', KeyL: 'lights', KeyQ: 'radio', KeyR: 'radio', KeyM: 'map', Escape: 'pause', KeyK: 'kneel', KeyP: 'photo', KeyT: 'pa', KeyG: 'call', KeyV: 'wiper', KeyB: 'aircon', Backspace: 'back' };
const NAV: Record<string, Nav> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const PAD: Record<number, Action> = { 0: 'door', 2: 'use', 3: 'camera', 4: 'indL', 5: 'indR', 8: 'map', 9: 'pause', 10: 'horn', 11: 'photo', 12: 'lights', 13: 'kneel', 14: 'radio', 15: 'radio' };
const PADWALK: Record<number, Action> = { 0: 'jump', 2: 'use', 3: 'camera', 8: 'map', 9: 'pause', 11: 'photo' };
const PADMENU: Record<number, Action | Nav> = { 0: 'ok', 1: 'back', 8: 'map', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const dead = (v: number, p = 1.5) => { const a = Math.abs(v); return a < 0.12 ? 0 : Math.sign(v) * Math.pow((a - 0.12) / 0.88, p); };
const toward = (v: number, t: number, step: number) => (v < t ? Math.min(t, v + step) : Math.max(t, v - step));
/** At once, then softly into the place, and really there in the end: r is the part that does not get slower. */
const ease = (v: number, t: number, k: number, r: number, dt: number) => toward(damp(v, t, k, dt), t, r * dt);

export function createInput(root: HTMLElement): Input {
  const down = new Set<string>(), hold = new Map<Action, number>(); // hold counts sources, so key + touch together still release right
  let queue = new Set<Action>(), fresh = new Set<Action>(), mode: Mode = 'title', grab: ((k: Action | Nav) => void) | null = null;
  let mx = 0, my = 0, drag = false, locked = false, unlocking = false, invert = 1, padWas: boolean[] = [], navAt = 0, navWas = '', turned = 0 /* the way the keys steer */, turnT = 0, foot = 0 /* the brake pedal under a key */, footT = 0, stopWas = 0;
  const playing = () => (mode === 'drive' || mode === 'walk') && !grab && me.enabled;

  const root0 = document.documentElement, ring = (on: boolean) => root0.toggleAttribute('data-nav', on); // focus ring only for people who steer the menus without a pointer
  const setDevice = (d: Device) => { if (me.device === d) return; me.device = d; root0.dataset.device = d; };
  const press = (a: Action) => { if (grab) { grab(a); return; } if (!me.enabled) return; if (a === 'radio') me.radioDir = 1; queue.add(a); };
  const setHeld = (a: Action, on: boolean) => hold.set(a, Math.max(0, (hold.get(a) ?? 0) + (on ? 1 : -1)));
  const touch = createTouch(root, (a, on) => { setHeld(a, on); if (on) { press(a); if (a !== 'horn') navigator.vibrate?.(8); } });
  const letGo = () => { down.clear(); hold.clear(); drag = false; touch.reset(); padWas = []; };
  const unlock = () => { if (locked) { unlocking = true; document.exitPointerLock(); } };

  const me: Input = {
    steer: 0, throttle: 0, brake: 0, handbrake: false, moveX: 0, moveY: 0, run: false, lookX: 0, lookY: 0, feel: { steer: 1, more: 1, brake: 1 },
    device: matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0 ? 'touch' : 'keys', enabled: true, radioDir: 1, term: false, digits: [],
    spent: (a) => { if (a) fresh.delete(a); else fresh.clear(); }, pressed: (a) => fresh.has(a), held: (a) => (hold.get(a) ?? 0) > 0,
    tap: press,
    setMode(m, cam) { if (m !== mode) { mode = m; letGo(); if (m !== 'walk') unlock(); } touch.setMode(m, cam); },
    configure(o) { if (o.steer) touch.setSteer(o.steer); if (o.invertY !== undefined) invert = o.invertY ? -1 : 1; },
    capture(fn) { grab = fn; letGo(); queue.clear(); me.digits.length = 0; if (fn) unlock(); touch.el.toggleAttribute('data-off', !!fn); },
    touchState: (s) => touch.state(s),
    rumble(k, ms) {
      if (me.device === 'touch') navigator.vibrate?.(Math.min(ms, 20 + k * 80));
      else if (me.device === 'pad') for (const p of navigator.getGamepads()) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: k, weakMagnitude: k * 0.6 }).catch(() => undefined);
    },
    read(dt) {
      const pad = pollPad(dt); touch.step(dt);
      fresh = queue; queue = new Set();
      const on = playing(), k = (...c: string[]) => on && c.some((x) => down.has(x)) ? 1 : 0;
      const L = k('KeyA', 'ArrowLeft'), R = k('KeyD', 'ArrowRight'), U = k('KeyW', 'ArrowUp'), D = k('KeyS', 'ArrowDown'), drive = on && mode === 'drive', walk = on && mode === 'walk';
      // keys: the wheel answers at once and comes back even faster, so a tap is a small, exact correction; the pedals are squeezed, not stamped
      const want = drive ? R - L : 0, F = me.feel; turnT = want === turned ? turnT + dt : 0; turned = want;
      if (pad.active && drive) me.steer = damp(me.steer, pad.lx, 14, dt); else if (me.device === 'touch' && drive) me.steer = damp(me.steer, touch.steer, 18, dt);
      else { const to = F.steer + (F.more - F.steer) * clamp((turnT - 1) / 0.8, 0, 1), out = want !== 0 && want * me.steer >= 0; me.steer = ease(me.steer, want * to, out ? 3 : 12, out ? 1.6 * to : 0.3, dt); }
      const go = drive ? U : 0, st = drive && (D || (touch.stop > 0 && touch.stop >= stopWas)); stopWas = touch.stop;
      me.throttle = drive ? Math.max(toward(me.throttle, go, dt * (go ? 4.5 : 7)) * (pad.active || me.device === 'touch' ? 0 : 1), pad.rt, touch.go) : 0;
      // the brake: bites softly, builds to an ordinary stop and stays there; whoever keeps standing on it gets more and more
      footT = st ? footT + dt : 0; const quick = F.brake > 0.9 ? 3 : 1; foot = st ? (foot < F.brake ? Math.min(F.brake, foot + dt * quick * (foot < 0.2 ? 2 : 1.1)) : footT > 2.6 ? Math.min(1, foot + dt * (footT > 6 ? 0.25 : 0.06)) : foot) : toward(foot, 0, dt * 5);
      me.brake = drive ? Math.max(foot, Math.pow(pad.lt, 1.4)) : 0;
      me.handbrake = drive && (down.has('Space') || pad.b);
      let x = walk ? R - L + pad.lx + touch.moveX : 0, y = walk ? U - D - pad.ly + touch.moveY : 0; const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; }
      me.moveX = x; me.moveY = y; me.run = walk && (down.has('ShiftLeft') || down.has('ShiftRight') || touch.run || pad.run);
      if (on) { me.lookX = clamp(mx + touch.lookX + pad.rx * dt * 2.6, -1.2, 1.2); me.lookY = clamp((my + touch.lookY - pad.ry * dt * 1.9) * invert, -0.8, 0.8); } else me.lookX = me.lookY = 0;
      mx = my = touch.lookX = touch.lookY = 0;
    },
  };

  let padSeen = false; addEventListener('gamepadconnected', () => { padSeen = true; });
  function pollPad(dt: number) {
    const o = { active: me.device === 'pad', lx: 0, ly: 0, rx: 0, ry: 0, rt: 0, lt: 0, b: false, run: false };
    if (!padSeen) return { ...o, active: false }; // asking the browser costs up to a millisecond, so wait for its first sign of a pad
    let p: Gamepad | null = null; for (const g of navigator.getGamepads()) if (g?.connected && g.mapping === 'standard') { p = g; break; }
    if (!p) return { ...o, active: false };
    const btn = p.buttons.map((b) => b.pressed || b.value > 0.5), ax = p.axes;
    if (btn.some(Boolean) || ax.some((v) => Math.abs(v) > 0.35)) { setDevice('pad'); ring(true); o.active = true; }
    const map: Record<number, Action | Nav> = grab ? PADMENU : mode === 'walk' ? PADWALK : PAD;
    btn.forEach((v, i) => {
      if (v === !!padWas[i]) return; const a = map[i]; if (!a) return;
      if (grab) { if (v) grab(a); return; }
      setHeld(a as Action, v); if (v && !(mode === 'title' || mode === 'results')) { press(a as Action); if (i === 14) me.radioDir = -1; }
    });
    padWas = btn;
    if (grab) { // stick moves the focus, with repeat
      const dir = ax[1] < -0.5 ? 'up' : ax[1] > 0.5 ? 'down' : ax[0] < -0.5 ? 'left' : ax[0] > 0.5 ? 'right' : ''; navAt -= dt;
      if (dir && (dir !== navWas || navAt <= 0)) { grab(dir); navAt = dir !== navWas ? 0.4 : 0.13; } navWas = dir;
      return { ...o, active: false };
    }
    if (!o.active || !playing()) return { ...o, active: false };
    o.lx = dead(ax[0]); o.ly = dead(ax[1], 1.2); o.rx = dead(ax[2] ?? 0, 1.8); o.ry = dead(ax[3] ?? 0, 1.8); o.rt = mode === 'drive' ? p.buttons[7]?.value ?? 0 : 0; o.lt = mode === 'drive' ? p.buttons[6]?.value ?? 0 : 0; o.b = !!btn[1]; o.run = !!btn[10] || !!btn[7];
    return o;
  }

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const el = e.target as HTMLElement, field = el instanceof HTMLInputElement;
    ring(true); if (e.code !== 'Tab') setDevice('keys');
    if (grab) {
      const nav = NAV[e.code];
      if (nav) { if (field && el.type === 'range' && (nav === 'left' || nav === 'right')) return; e.preventDefault(); grab(nav); }
      else if (!e.repeat && (e.code === 'Escape' || e.code === 'Backspace')) { e.preventDefault(); grab('back'); } else if (!e.repeat && e.code === 'KeyM') grab('map');
      return;
    }
    if (e.code === 'Tab' && !field && me.term && mode === 'drive' && playing()) { e.preventDefault(); ring(false); if (!e.repeat) press('term'); return; } if (field || e.code === 'Tab') return;
    if (/^(Arrow|Space|Backspace|Enter)/.test(e.code)) { e.preventDefault(); if (el !== document.body) el.blur?.(); }
    if (e.repeat) return; down.add(e.code); const num = /^(?:Digit|Numpad)(\d)$/.exec(e.code); if (num) { if (me.term && mode === 'drive' && playing()) me.digits.push(+num[1]); return; }
    const a = e.code === 'Space' ? (mode === 'walk' ? 'jump' : null) : e.code === 'Enter' && mode !== 'drive' ? 'ok' : KEYS[e.code]; if (!a) return;
    setHeld(a, true); press(a); if (e.code === 'KeyQ') me.radioDir = -1;
  });
  addEventListener('keyup', (e) => { if (!down.delete(e.code)) return; const a = e.code === 'Space' ? 'jump' : KEYS[e.code]; if (a) setHeld(a, false); if (e.code === 'Enter') hold.set('ok', 0); });
  addEventListener('blur', letGo);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { letGo(); if (playing()) queue.add('pause'); } });

  // mouse look: hold a button and drag; on foot a click locks the pointer, Esc frees it and pauses
  const onUi = (t: EventTarget | null) => t instanceof Element && !!t.closest('button, input, .ns-menus, .ns-map');
  addEventListener('pointerdown', (e) => {
    ring(false);
    if (e.pointerType !== 'mouse') { setDevice('touch'); return; }
    if (onUi(e.target) || !playing()) return; setDevice('keys'); drag = true;
    if (mode === 'walk' && !locked) try { (root.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => undefined); } catch { /* not allowed here: dragging still works */ }
  });
  addEventListener('pointerup', () => (drag = false));
  addEventListener('mousemove', (e) => { if ((drag || locked) && me.device !== 'touch') { mx += e.movementX * 0.0024; my -= e.movementY * 0.0021; } });
  document.addEventListener('pointerlockchange', () => { const was = locked; locked = document.pointerLockElement === root; if (was && !locked && !unlocking && playing()) press('pause'); unlocking = false; });

  // no page zoom, scroll or long-press menu
  let vp = document.querySelector<HTMLMetaElement>('meta[name=viewport]'); if (!vp) { vp = document.createElement('meta'); vp.name = 'viewport'; document.head.appendChild(vp); }
  vp.content = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
  document.body.style.touchAction = 'none';
  for (const t of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', (e) => { if (!(e.target instanceof Element && e.target.closest('.ns-scroll'))) e.preventDefault(); }, { passive: false });
  root0.dataset.device = me.device;
  return me;
}
