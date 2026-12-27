// A passenger in a wheelchair: waits at a stop, and the captain gets off, folds out the ramp at the back door, and folds it in again. A few stops later the same the other way round.
import * as THREE from 'three';
import type { BusStop, PersonHandle } from '../../core/types';
import { clamp, wrap } from '../../core/shared';
import type { Game } from '../api';
import { floor, freeNear, speak } from '../foot/util';
import type { Prompt } from './tasks';

/** road = waits on the pavement, on = rolls in, ride, off = rolls out, gone = on the way home. */
type Where = 'road' | 'on' | 'ride' | 'off' | 'gone';
/** What the captain is wanted for: folding the ramp out, waiting while they roll, folding it in. */
type Need = 'out' | 'roll' | 'in' | null;
export interface Chair {
  /** The one thing to do about it, or ''. */ readonly line: string; readonly prompt: Prompt | null; /** One is waiting, riding or rolling. */ readonly busy: boolean; /** Somebody has to get off now. */ readonly call: boolean;
  /** The bus comes to this stop: one waits there. */ wait(stop: BusStop): boolean; /** Doors open at the i-th stop. */ open(i: number, stop: BusStop, last: boolean): void; /** The bus has left it. */ leave(): void; step(dt: number): void; stop(): void;
}
const BAY = 0.72 /* metres ahead of the back door, where the seats leave room */, LONG = 1.15 /* of the ramp */, FEW = 3 /* stops at least */;

export function createChair(g: Game, on: { /** Helped, or left alone. */ done(ok: boolean): void }): Chair {
  let where: Where | null = null, man: PersonHandle | null = null, dest = 0, at = -1, need: Need = null, fold = 0, want = 0, u = 0, far = 0, path: THREE.Vector3[] = [], who: 'uncle' | 'auntie' = 'uncle', hint = ''; const p = new THREE.Vector3(), v = new THREE.Vector3(), use: Prompt = { key: 'E', text: '', act() {} }; let head = 0, prompt: Prompt | null = null, chair: THREE.Group | null = null, ramp: THREE.Group | null = null;
  function build() {
    const frame = new THREE.MeshStandardMaterial({ color: 0x3a4148, roughness: 0.4, metalness: 0.5 }), black = new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.8 }), seat = new THREE.MeshStandardMaterial({ color: 0x1f4f8b, roughness: 0.9 }), c = (chair = new THREE.Group());
    const put = (to: THREE.Group, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.rotation.set(rx, ry, rz); k.castShadow = true; k.receiveShadow = true; to.add(k); }, bar = (x: number, y: number, z: number, l: number, rx: number) => put(c, new THREE.CylinderGeometry(0.013, 0.013, l, 7), frame, x, y, z, rx);
    put(c, new THREE.BoxGeometry(0.44, 0.04, 0.42), seat, 0, 0.44, 0.02); put(c, new THREE.BoxGeometry(0.44, 0.44, 0.03), seat, 0, 0.7, -0.22, -0.1); put(c, new THREE.BoxGeometry(0.36, 0.02, 0.16), frame, 0, 0.1, 0.46);
    for (const s of [-1, 1]) { put(c, new THREE.TorusGeometry(0.29, 0.02, 6, 22), black, s * 0.29, 0.31, -0.1, 0, Math.PI / 2); put(c, new THREE.TorusGeometry(0.25, 0.008, 5, 20), frame, s * 0.33, 0.31, -0.1, 0, Math.PI / 2); for (let i = 0; i < 4; i++) put(c, new THREE.BoxGeometry(0.005, 0.56, 0.008), frame, s * 0.29, 0.31, -0.1, (i * Math.PI) / 4); put(c, new THREE.CylinderGeometry(0.07, 0.07, 0.03, 12), black, s * 0.22, 0.07, 0.32, 0, 0, Math.PI / 2); bar(s * 0.23, 0.62, 0.02, 0.4, Math.PI / 2); bar(s * 0.23, 0.55, -0.24, 0.8, -0.1); bar(s * 0.23, 0.28, 0.38, 0.4, -0.35); put(c, new THREE.CylinderGeometry(0.018, 0.018, 0.12, 7), black, s * 0.23, 0.94, -0.33, Math.PI / 2); }
    ramp = new THREE.Group(); put(ramp, new THREE.BoxGeometry(LONG, 0.03, 0.86), new THREE.MeshStandardMaterial({ color: 0x8d9296, roughness: 0.55, metalness: 0.5 }), LONG / 2, 0, 0); for (const s of [-1, 1]) put(ramp, new THREE.BoxGeometry(LONG, 0.05, 0.03), new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.6 }), LONG / 2, 0.02, s * 0.43);
  }
  const rz = () => g.bus.model.doorOut.rear.z, sill = () => (g.bus.kind === 'retro' ? 0.78 : 0.36), hw = () => g.bus.spec.width / 2, inBus = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  /** All in the bus's own frame. The street side ends on whatever is out there: kerb or road. */
  function route(out: boolean) { const b = g.bus, y = (x: number) => { b.toWorld(x, 0, rz(), v); return floor(g, v.x, v.z, b.y + 0.15) - b.y; }, end = hw() + LONG; const l = [inBus(end + 0.9, y(end + 0.9), rz()), inBus(end, y(end), rz()), inBus(hw(), sill(), rz()), inBus(0.25, sill(), rz()), inBus(0.55, sill(), rz() + BAY)]; if (out) return l.reverse(); b.toLocal(p.x, p.z, v as unknown as { x: number; z: number }); const x = v.x, z = v.z; return [inBus(x, p.y - b.y, z), ...l]; }
  function drop() { if (man) g.crowd.free(man); man = null; chair?.removeFromParent(); ramp?.removeFromParent(); where = null; need = null; fold = want = 0; prompt = null; path = []; at = -1; }
  function finish(ok: boolean) { need = null; want = 0; prompt = null; path = []; on.done(ok); }
  const stand = () => { g.bus.toWorld(hw() + 0.75, 0, rz() - 1.15, v); return Math.hypot(g.me.x - v.x, g.me.z - v.z) < 1.7; }, offer = (text: string, act: () => void) => { use.text = text; use.act = act; prompt = use; };
  const self: Chair = {
    get line() { return need ? hint : ''; }, get prompt() { return prompt; }, get busy() { return where !== null; }, get call() { return !!need && g.view !== 'walk'; },
    wait(s) {
      if (where) return false; if (!chair) build(); const h = s.heading, sn = Math.sin(h), cs = Math.cos(h), back = rz() - 1.6, side = 3.4, q = freeNear(g, s.bx + sn * back + cs * side, s.bz + cs * back - sn * side, s.y, 0.45, 3, false); if (!q) return false;
      who = g.random() < 0.5 ? 'uncle' : 'auntie'; man = g.crowd.spawn(who, Math.floor(g.random() * 9999)); if (!man) return false; p.set(q.x, floor(g, q.x, q.z, s.y), q.z); head = wrap(h - Math.PI / 2); where = 'road'; at = s.id; far = 0; g.scene.add(chair!); return true;
    },
    open(i, stop, last) { if (where === 'road' && stop.id === at) { need = 'out'; dest = i + FEW + Math.floor(g.random() * 3); hint = 'Get off and fold out the ramp'; speak(g, who, 'Captain! Can help me with the ramp or not?', p); } else if (where === 'ride' && (i >= dest || last)) { need = 'out'; hint = 'Get off and fold out the ramp'; g.events.emit('say', { who, line: 'This one my stop, captain. Ramp, please.', from: 'bus' }); } },
    leave() { if (!need) return; if (where === 'road') speak(g, who, 'Never mind! I wait for a captain with eyes!', p); if (where !== 'ride') where = 'gone'; finish(false); },
    step(dt) {
      prompt = null; if (!where || !chair || !ramp || !man) return; const b = g.bus, foot = g.view === 'walk'; far = Math.hypot(p.x - b.x, p.z - b.z);
      if ((where === 'gone' && far > 70) || (where === 'road' && far > 260)) { drop(); return; }
      if (need && !foot) { if (Math.abs(b.speed) < 0.3) offer(need === 'out' ? 'Get off and help with the ramp' : 'Get off again: the ramp is out', () => g.foot.exit()); }
      else if (need === 'out') { hint = 'Fold out the ramp at the back door'; if (!want && stand()) offer('Fold out the ramp', () => { want = 1; g.audio?.play('ramp_down'); b.model.group.add(ramp!); }); if (want && fold >= 1) { const off = where === 'ride'; path = route(off); u = 0; where = off ? 'off' : 'on'; need = 'roll'; } }
      else if (need === 'roll') { hint = 'Slowly, slowly'; if (where === 'ride' || where === 'gone') need = 'in'; }
      else if (need === 'in') { hint = 'Fold in the ramp'; if (stand()) offer('Fold in the ramp', () => { g.audio?.play('ramp_up'); g.hud.toast(where === 'ride' ? 'All strapped in' : 'Safely down', where === 'ride' ? 'Now back to the wheel' : 'They wave until you are gone', 'good'); finish(true); }); }
      fold = clamp(fold + (want ? dt : -dt) / 1.1, 0, 1); if (fold <= 0 && !want) ramp.removeFromParent(); else { const k = fold * fold * (3 - 2 * fold); ramp.position.set(hw() - 0.03, sill() - 0.02, rz()); ramp.rotation.z = Math.PI * 0.98 * (1 - k) - 0.17 * k; }
      if (where === 'on' || where === 'off') { // along the way, at a careful hand's pace
        const i = Math.min(path.length - 2, Math.floor(u)), a = path[i], c = path[i + 1], l = a.distanceTo(c) || 1; u += (dt * 0.85) / l; const f = Math.min(1, u - i); b.model.group.updateMatrixWorld(); v.lerpVectors(a, c, f).applyMatrix4(b.model.group.matrixWorld); p.copy(v); const dx = c.x - a.x, dz = c.z - a.z, to = b.heading + Math.atan2(dx, dz); head = wrap(head + clamp(wrap(to - head), -1, 1) * (1 - Math.exp(-5 * dt)));
        if (u >= path.length - 1) { u = path.length - 1; if (where === 'on') { where = 'ride'; g.events.emit('say', { who, line: 'Thank you, captain. You got heart.', from: 'bus' }); } else { where = 'gone'; speak(g, who, 'Thank you ah! Drive safe!', p); } }
      } else if (where === 'ride') { b.model.group.updateMatrixWorld(); p.set(0.55, sill(), rz() + BAY).applyMatrix4(b.model.group.matrixWorld); head = wrap(head + wrap(b.heading - head) * (Math.abs(b.speed) > 1 ? 1 : 1 - Math.exp(-3 * dt))); }
      else if (where === 'gone' && !need) { const x = p.x + Math.sin(head) * 0.7 * dt, z = p.z + Math.cos(head) * 0.7 * dt; if (g.world.surface(x, z, p.y) !== 'road' && !g.world.pushOut(x, z, p.y, 0.35, out as never)) { p.x = x; p.z = z; p.y = floor(g, x, z, p.y); } else head = wrap(head + dt); }
      chair.position.copy(p); chair.rotation.y = head; man.x = p.x; man.y = p.y; man.z = p.z; man.heading = head; man.anim = 'sit'; man.speed = 0;
    },
    stop: drop,
  };
  const out = { x: 0, z: 0, nx: 0, nz: 0, hit: null };
  return self;
}
