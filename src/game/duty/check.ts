// The walk round the bus before it leaves the yard: doors, lights, mirrors, indicators. Each is one press of the use key, and the bus answers.
import * as THREE from 'three';
import type { Game } from '../api';
import { free, freeNear, type P2 } from '../foot/util';

const TASKS = [
  { id: 'doors', text: 'Check the doors', line: 'Check the doors', reach: 1.8, note: 'Both open, both shut' },
  { id: 'lights', text: 'Check the lights', line: 'Check the lights at the front', reach: 1.8, note: 'Headlights okay' },
  { id: 'mirrors', text: 'Check the mirrors', line: 'Check the mirrors', reach: 1.8, note: 'Clean, and set for you' },
  { id: 'indicators', text: 'Check the indicators', line: 'Check the indicators at the back', reach: 2.6 /* also from the corner: somebody may have parked close behind */, note: 'Left okay, right okay' },
] as const;
export type Task = (typeof TASKS)[number];
export interface Check { /** Tasks done. */ done: number; readonly task: Task | null; /** Where to stand for it. */ readonly spot: P2 | null; begin(done: number): void; act(): void; step(dt: number): void; end(): void }

export function createCheck(g: Game): Check {
  const v = new THREE.Vector3(), loc = { x: 0, z: 0 }; let spots: (P2 | null)[] = [], show: (typeof TASKS)[number]['id'] | null = null, t = 0;
  /** Places round the bus in its own frame, the best one first. A wall or the kerb of the bay can be in the way of the first. */
  function places() {
    const b = g.bus, S = b.spec, w = S.width / 2 + 0.9, f = S.wheelbase / 2 + S.frontOverhang, r = -S.wheelbase / 2 - S.rearOverhang, at: Record<(typeof TASKS)[number]['id'], number[][]> = { doors: [[w, b.model.doorOut.front.z]], lights: [[0, f + 1], [w, f + 0.6]], mirrors: [[-w, f - 0.3], [w, f - 0.3]], indicators: [[0, r - 1], [w, r + 0.4]] };
    const outside = (x: number, z: number) => { b.toLocal(x, z, loc); return Math.abs(loc.x) > w - 0.45 || loc.z > f + 0.45 || loc.z < r - 0.45; };
    return TASKS.map((k): P2 | null => { for (const [x, z] of at[k.id]) { b.toWorld(x, 0, z, v); if (free(g, v.x, v.z, b.y + 0.1, 0.34)) return { x: v.x, z: v.z }; } const [x, z] = at[k.id][0]; b.toWorld(x, 0, z, v); return freeNear(g, v.x, v.z, b.y + 0.1, 0.34, 2.5, true, outside); });
  }
  const skip = () => { while (self.done < TASKS.length && !spots[self.done]) self.done++; }; // nobody can stand there: nothing to do
  const self: Check = {
    done: 0, get task() { return TASKS[self.done] ?? null; }, get spot() { return spots[self.done] ?? null; },
    begin(done) { self.done = done; spots = places(); show = null; skip(); },
    act() { const k = self.task; if (!k) return; show = k.id; t = 0; g.audio?.play('ui_tick'); g.hud.toast(k.text.replace('Check the ', '').replace(/^./, (c) => c.toUpperCase()), k.note, 'good'); self.done++; skip(); },
    step(dt) {
      if (!show) return; t += dt; const b = g.bus;
      if (show === 'doors') { b.doorsWant = t < 2.2; if (t > 3.5) show = null; } else if (show === 'lights') { b.head = t < 0.6 || t > 1; if (t > 1.4) show = null; } else if (show === 'indicators') { b.indicator = t < 2 ? 1 : t < 4 ? -1 : 0; if (t > 4) show = null; } else show = null;
    },
    end() { if (show) { if (show === 'indicators') g.bus.indicator = 0; if (show === 'doors') g.bus.doorsWant = false; } show = null; },
  };
  return self;
}
