// What a captain does before the bus may leave: once round it on foot, then the cab. Each is one press of a key, and the bus answers. Now and then something is broken.
import * as THREE from 'three';
import type { SfxName } from '../../audio/sfx';
import type { Game } from '../api';
import { free, freeNear, type P2 } from '../foot/util';

/** fault = what may be wrong here, and what the inspector writes when it was left like that. */
interface Item { id: string; text: string; line: string; note: string; reach: number; sound: SfxName; key?: string; fault?: readonly [found: string, name: string] }
/** Round the bus, in this order: out of the door, forwards, down the driver's side, round the back, and up to the doors again. */
const WALK = [
  { id: 'doors', text: 'Check the doors', line: 'Check the doors', reach: 1.8, note: 'Both open, both shut', sound: 'ui_tick' },
  { id: 'lights', text: 'Check the lights', line: 'Check the lights at the front', reach: 1.8, note: 'Headlights okay', sound: 'ui_tick', fault: ['One headlight is dead', 'Headlight dead'] },
  { id: 'mirrors', text: 'Check the mirrors', line: 'Check the mirrors', reach: 1.8, note: 'Clean, and set for you', sound: 'spray_wipe', fault: ['The right mirror is loose', 'Mirror loose'] },
  { id: 'under', text: 'Look under the bus', line: 'Look under the bus for leaks', reach: 2, note: 'Dry. Only one cat', sound: 'ui_tick', fault: ['Something green is dripping. Coolant', 'Coolant leaking'] },
  { id: 'indicators', text: 'Check the indicators', line: 'Check the indicators at the back', reach: 2.6 /* also from the corner: somebody may have parked close behind */, note: 'Left okay, right okay', sound: 'ui_tick' },
  { id: 'tyres', text: 'Kick the tyres', line: 'Kick the tyres', reach: 1.8, note: 'Hard as durian', sound: 'tyre_kick', fault: ['The rear tyre is soft', 'Tyre soft'] },
  { id: 'ramp', text: 'Try the wheelchair ramp', line: 'Try the ramp at the back door', reach: 1.8, note: 'Out and in again, no squeaking', sound: 'ramp_down', fault: ['The ramp is stuck half way', 'Ramp stuck'] },
] as const satisfies readonly Item[];
const CAB = [
  { id: 'seat', text: 'Set the seat and the mirrors', line: 'Make yourself comfortable', reach: 0, note: 'The last captain was a giant', sound: 'seat_adjust' },
  { id: 'engine', text: 'Start the engine', line: 'Start the engine', reach: 0, note: 'Air pressure coming up', sound: 'key_turn' },
  { id: 'console', text: 'Sign on at the terminal', line: 'Type your captain number', reach: 0, note: 'Hello, captain', sound: 'panel_button', key: 'Tab' },
  { id: 'sign', text: 'Set the sign to 121', line: 'Set the sign to 121', reach: 0, note: 'Now everybody knows where you go', sound: 'ui_tick', key: 'Tab' },
  { id: 'wipers', text: 'Try the wipers', line: 'Try the wipers', reach: 0, note: 'V turns them on, faster, and off', sound: 'ui_tick', key: 'V' },
  { id: 'brake', text: 'Try the parking brake', line: 'Try the parking brake', reach: 0, note: 'Holds like a mother-in-law', sound: 'park_brake', key: 'Space' },
] as const satisfies readonly Item[];
const ALL: readonly Item[] = [...WALK, ...CAB], ENGINE = WALK.length + CAB.findIndex((c) => c.id === 'engine');
/** Something wrong with the bus today. */
export interface Fault { id: string; state: 'open' | 'fixed' | 'left' }
export type Task = Item;
export interface Check {
  /** Tasks done, walk and cab together. */ done: number; /** The next one, null when all is done or the captain waits for the bus to answer. */ readonly task: Item | null; readonly cab: boolean; readonly of: number; /** All done, and the bus has answered. */ readonly ready: boolean;
  /** Where to stand for it. */ readonly spot: P2 | null; faults: Fault[]; readonly engine: boolean; name(f: Fault): string;
  /** What the bus answers in the cab, for as long as it takes. */ readonly answer: string; /** Free ground beside that part of the bus, where it stands now. */ place(id: (typeof WALK)[number]['id']): P2 | null;
  /** A new day: is anything broken? */ roll(): void; begin(done: number): void; act(): void; /** Straight to the cab. How many were left out. */ hurry(): number; step(dt: number): void; end(): void;
}
/** fixed: the workshop has seen to it. work: one more done. */
export function createCheck(g: Game, on: { work(): void; fixed(f: Fault, name: string): void; left(f: Fault, name: string): void }): Check {
  const v = new THREE.Vector3(), loc = { x: 0, z: 0 }; let spots: (P2 | null)[] = [], show = '', t = 0, asking = false, askT = 0, answer: (fix: boolean) => void = () => {};
  /** Places round the bus in its own frame, the best one first. A wall or the kerb of the bay can be in the way of the first. */
  function places() {
    const b = g.bus, S = b.spec, w = S.width / 2 + 0.9, f = S.wheelbase / 2 + S.frontOverhang, r = -S.wheelbase / 2 - S.rearOverhang, at: Record<(typeof WALK)[number]['id'], number[][]> = { doors: [[w, b.model.doorOut.front.z]], lights: [[0, f + 1], [w, f + 0.6]], mirrors: [[-w, f - 0.3], [w, f - 0.3]], under: [[-w, 0], [-w, 1.5], [w, 0]], indicators: [[0, r - 1], [w, r + 0.4]], tyres: [[w, -S.wheelbase / 2]], ramp: [[w, b.model.doorOut.rear.z]] };
    const outside = (x: number, z: number) => { b.toLocal(x, z, loc); return Math.abs(loc.x) > w - 0.45 || loc.z > f + 0.45 || loc.z < r - 0.45; };
    return WALK.map((k): P2 | null => { for (const [x, z] of at[k.id]) { b.toWorld(x, 0, z, v); if (free(g, v.x, v.z, b.y + 0.1, 0.34)) return { x: v.x, z: v.z }; } const [x, z] = at[k.id][0]; b.toWorld(x, 0, z, v); return freeNear(g, v.x, v.z, b.y + 0.1, 0.34, 2.5, true, outside); });
  }
  const skip = () => { while (self.done < WALK.length && !spots[self.done]) self.done++; }; // nobody can stand there: nothing to do
  const next = () => { self.done++; on.work(); skip(); };
  function ask(k: Item, f: Fault) {
    asking = true; askT = 20; g.audio?.play('warn_buzzer'); const end = (fix: boolean) => { if (!asking) return; asking = false; g.hud.choice(null); f.state = fix ? 'fixed' : 'left'; if (fix) on.fixed(f, k.fault![1]); else on.left(f, k.fault![1]); next(); }; answer = end;
    g.hud.choice({ text: `${k.fault![0]}.`, items: [{ text: 'Call the workshop', note: 'They fix it now. Three minutes' }, { text: 'Leave it', note: 'And hope that nobody looks' }], secs: askT, pick: (i) => end(i === 0) });
  }
  const self: Check = {
    done: 0, faults: [], of: WALK.length, get cab() { return self.done >= WALK.length; }, get ready() { return self.done >= ALL.length && !show; }, get engine() { return self.done > ENGINE; },
    get task() { return asking || (self.cab && show) ? null : ALL[self.done] ?? null; }, get spot() { return spots[self.done] ?? null; }, place: (id) => places()[WALK.findIndex((k) => k.id === id)], get answer() { return self.cab && show ? ALL.find((k) => k.id === show)?.note ?? '' : ''; }, name: (f) => ALL.find((k) => k.id === f.id)?.fault?.[1] ?? f.id,
    roll() { const l = WALK.filter((k) => 'fault' in k), r = g.random(), n = r < 0.25 ? 0 : r < 0.8 ? 1 : 2; self.faults = []; while (self.faults.length < n) { const k = l[Math.floor(g.random() * l.length)]; if (!self.faults.some((f) => f.id === k.id)) self.faults.push({ id: k.id, state: 'open' }); } },
    begin(done) { self.done = done; spots = places(); show = ''; asking = false; skip(); },
    act() {
      const k = self.task; if (!k) return; show = k.id; t = 0; g.audio?.play(k.id === 'engine' && g.bus.kind !== 'double' ? 'panel_button' /* the diesel brings its own starter */ : k.sound); const f = self.faults.find((x) => x.id === k.id && x.state === 'open'); if (f) { ask(k, f); return; }
      if (!self.cab) g.hud.toast(k.text.replace(/^(Check the|Try the|Set the|Kick the|Look) /, '').replace(/^./, (c) => c.toUpperCase()), k.note, 'good'); if (k.id === 'wipers') g.bus.wipers = 1; next();
    },
    hurry() { const n = WALK.length - self.done; self.done = ENGINE + 1; show = ''; return n; },
    step(dt) {
      if (asking && (askT -= dt) <= 0) answer(true); if (!show) return; t += dt; const b = g.bus;
      if (show === 'doors') { b.doorsWant = t < 2.2; if (t > 3.5) show = ''; } else if (show === 'lights') { b.head = t < 0.6 || t > 1; if (t > 1.4) show = ''; } else if (show === 'indicators') { b.indicator = t < 2 ? 1 : t < 4 ? -1 : 0; if (t > 4) show = ''; }
      else if (show === 'ramp') { if (t > 1.6) { g.audio?.play('ramp_up'); show = ''; } } else if (show === 'wipers') { if (t > 2.2) { b.wipers = 0; show = ''; } } else if (t > (show === 'engine' ? 1.6 : 0.9)) show = '';
    },
    end() { if (asking) { asking = false; g.hud.choice(null); } if (show === 'indicators') g.bus.indicator = 0; if (show === 'doors') g.bus.doorsWant = false; if (show === 'wipers') g.bus.wipers = 0; show = ''; },
  };
  return self;
}
