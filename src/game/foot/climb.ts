// Getting into the bus through the captain's own eyes: up the step, a tap on the card reader, round the seat and down behind the wheel. The other way round it is getting out.
import * as THREE from 'three';
import { clamp } from '../../core/shared';
import { COCKPIT_PITCH } from '../../actors/cockpit';
import type { SfxName } from '../../audio/sfx';
import type { Game } from '../api';

export interface Climb { readonly on: boolean; /** secs: how long it takes. */ start(way: 'in' | 'out', secs: number, done: () => void): void; step(dt: number): void; /** Straight to the end. */ skip(): void; /** Away with it, and nothing happens. */ stop(): void }
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export function createClimb(g: Game): Climb {
  let on = false, u = 0, len = 1, out = false, done: () => void = () => {}, eyes: THREE.CatmullRomCurve3, looks: THREE.CatmullRomCurve3, cues: { at: number; name?: SfxName; act?(): void }[] = []; const p = new THREE.Vector3(), a = new THREE.Vector3();
  /** Seven moments in the frame of the bus: where the eyes are, and what they look at. */
  function path() {
    const b = g.bus, S = b.spec, d = b.model.doorOut.front.z, hw = S.width / 2, [ex, ey, ez] = S.eye, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), T = b.cab.term.m.elements, wheel = V(ex, ey - 0.55, ez + 0.55), reader = V(ex + 1.05, ey - 0.6, ez + 0.75);
    eyes = new THREE.CatmullRomCurve3([V(hw + 0.95, 1.68, d - 0.25), V(hw + 0.25, 1.72, d - 0.12), V(hw - 0.32, 1.95, d - 0.1), V(0.3, 2.02, d - 0.35), V(-0.12, 2.1, ez - 0.5), V(ex + 0.12, ey + 0.1, ez - 0.28), V(ex, ey, ez)], false, 'centripetal');
    looks = new THREE.CatmullRomCurve3([V(0, 1.7, d + 0.2), V(0, 1.55, d + 0.5), reader, V(ex + 0.4, 1.5, ez + 0.9), wheel, V(T[12] - 0.2, T[13] - 0.05, T[14]), V(ex, ey + Math.tan(COCKPIT_PITCH) * 3, ez + 3)], false, 'centripetal');
  }
  function end() { on = false; g.bus.climb = false; g.look(null); }
  const self: Climb = {
    get on() { return on; },
    start(way, secs, then) {
      done = then; if (calm.matches) { done(); return; } path(); on = true; u = 0; len = secs; out = way === 'out'; const step = () => g.events.emit('foot:step', { surface: 'plaza', run: false });
      cues = out ? [{ at: 0.04, name: 'belt_click' }, { at: 0.3, act: step }, { at: 0.55, act: step }, { at: 0.8, act: step }] : [{ at: 0.1, act: step }, { at: 0.24, act: step }, { at: 0.34, name: 'tap_adult', act: () => g.bus.cab.tap() }, { at: 0.45, act: step }, { at: 0.6, act: step }, { at: 0.8, name: 'seat_adjust' }, { at: 0.93, name: 'belt_click' }];
    },
    step(dt) {
      if (!on) return; u = Math.min(1, u + dt / len); while (cues.length && u >= cues[0].at) { const c = cues.shift()!; if (c.name) g.audio?.play(c.name); c.act?.(); }
      const e = clamp(u * u * (3 - 2 * u) * 0.35 + u * 0.65, 0, 1), k = out ? 1 - e : e, b = g.bus; eyes.getPoint(k, p); looks.getPoint(Math.min(1, k + 0.02), a); b.climb = k > 0.2; // from the pavement she is seen as everybody sees her
      p.y += Math.abs(Math.sin(k * Math.PI * 4.5)) * 0.03 * clamp((0.8 - k) * 5, 0, 1); b.model.group.updateMatrixWorld(); const M = b.model.group.matrixWorld; p.applyMatrix4(M); a.applyMatrix4(M); g.look([p.x, p.y, p.z, a.x, a.y, a.z, 62 + 4 * k]);
      if (u >= 1) { end(); done(); }
    },
    skip() { if (on) { end(); done(); } }, stop() { if (on) end(); },
  };
  return self;
}
