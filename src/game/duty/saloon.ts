// The walk through the empty bus at the end of a trip: down the aisle on foot, looking left and right, for what people leave behind. Sometimes one of them is still there.
import * as THREE from 'three';
import type { PedKind, PersonHandle } from '../../core/types';
import { clamp } from '../../core/shared';
import type { Game } from '../api';
import { VOICE } from '../foot/util';
import { createInside, type Inside } from '../pax/inside';
import type { Prompt } from './tasks';

type Thing = 'umbrella' | 'bag' | 'phone' | 'litter' | 'sleeper';
const LOST: Record<Exclude<Thing, 'litter' | 'sleeper'>, string> = { umbrella: 'umbrella', bag: 'shopping bag', phone: 'phone' };
const DREAMS = ['Huh? Last stop already? I only close my eyes a while.', 'Five more minutes, Mummy.', 'Wah, captain, your aircon too shiok. I sleep like log.', 'I am not sleeping. I was resting my eyes.'];
interface Find { kind: Thing; x: number; y: number; z: number; body: THREE.Object3D | null; man: PersonHandle | null; done: boolean }
export interface Saloon {
  readonly on: boolean; /** Set while something lies within reach. */ readonly prompt: Prompt | null;
  /** sure: control has heard that somebody lost this. */ start(sure: string | null): void; /** push: + down the aisle, - back to the front. */ step(dt: number, push: number): void; stop(): void;
}
const EYE = 1.52, PACE = 1.35, REACH = 0.95;

export function createSaloon(g: Game, on: { found(what: string): void; swept(): void; woken(): void; /** At the back window. left = what was walked past. */ end(left: string[]): void }): Saloon {
  let run = false, inside: Inside | null = null, z = 0, back = 0, yaw = 0, pitch = 0, bob = 0, was: Game['view'] = 'chase', finds: Find[] = [], prompt: Prompt | null = null; const v = new THREE.Vector3(), at = new THREE.Vector3(), root = new THREE.Group(), use: Prompt = { key: 'E', text: '', act() {} };
  const mat = (hex: number, rough = 0.7, glow = 0) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, emissive: hex, emissiveIntensity: glow });
  /** Made of a few simple shapes each: they are seen for seconds, from one and a half metres. */
  function model(kind: Thing, seed: number): THREE.Object3D {
    const o = new THREE.Group(), put = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, q = 0, rx = 0, ry = 0, rz = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, q); k.rotation.set(rx, ry, rz); k.castShadow = true; o.add(k); };
    if (kind === 'umbrella') { const c = mat([0x1d3557, 0xb23a48, 0x2a6f4e][seed % 3]); put(new THREE.CylinderGeometry(0.035, 0.012, 0.6, 9), c, 0, 0.035, 0, Math.PI / 2, 0.35); put(new THREE.TorusGeometry(0.045, 0.012, 6, 10, Math.PI), mat(0x3a2a1c, 0.4), -0.13, 0.035, -0.36, Math.PI / 2); }
    else if (kind === 'bag') { const c = mat([0xd23b2f, 0xf0b429, 0x3b7ec2][seed % 3]); put(new THREE.BoxGeometry(0.32, 0.27, 0.17), c, 0, 0.135); for (const s of [-1, 1]) put(new THREE.TorusGeometry(0.075, 0.009, 5, 12, Math.PI), c, 0, 0.26, s * 0.06); put(new THREE.SphereGeometry(0.05, 8, 6), mat(0x6db14a), 0.07, 0.29); put(new THREE.SphereGeometry(0.055, 8, 6), mat(0xe07b39), -0.05, 0.28); }
    else if (kind === 'phone') { put(new THREE.BoxGeometry(0.078, 0.01, 0.16), mat(0x111418, 0.25), 0, 0.006, 0, 0, 0.5); put(new THREE.BoxGeometry(0.068, 0.002, 0.145), mat(0x9fd4ff, 0.2, 0.9), 0, 0.012, 0, 0, 0.5); }
    else { put(new THREE.CylinderGeometry(0.032, 0.032, 0.115, 10), mat([0xd23b2f, 0x2a6f4e, 0xe9e5da][seed % 3], 0.3), 0, 0.033, 0, 0, seed, Math.PI / 2); for (let i = 0; i < 3; i++) put(new THREE.IcosahedronGeometry(0.03 + i * 0.006, 0), mat(0xf2efe6, 0.95), Math.sin(seed + i * 2.2) * 0.13, 0.025, Math.cos(seed + i * 2.2) * 0.13, i, seed); }
    return o;
  }
  function lay(sure: string | null) {
    const I = inside!, low = I.seats.filter((s) => s.y < 2 && s.z < 2.4 && s.z > back - 0.2), seat = () => low.splice(Math.floor(g.random() * low.length), 1)[0], add = (kind: Thing, x: number, y: number, q: number) => { const f: Find = { kind, x, y, z: q, body: null, man: null, done: false }; finds.push(f); return f; };
    const lost = Object.keys(LOST) as (keyof typeof LOST)[], what = lost.find((k) => LOST[k] === sure) ?? (g.random() < 0.55 ? lost[Math.floor(g.random() * lost.length)] : null);
    if (what) { const s = seat(); add(what, s.x, s.y + 0.47, s.z); } for (let n = Math.floor(g.random() * 3) + (what ? 0 : 1); n > 0; n--) { const q = 2 - g.random() * (2 - back); add('litter', (g.random() - 0.5) * 0.3, I.floor(q) + 0.005, q); }
    if (g.random() < 0.3) { const s = seat(), kinds: PedKind[] = ['uncle', 'student_m', 'nsf', 'office_f'], f = add('sleeper', s.x, s.y, s.z); f.man = g.crowd.spawn(kinds[Math.floor(g.random() * kinds.length)], Math.floor(g.random() * 9999)); if (!f.man) finds.pop(); }
    for (const [i, f] of finds.entries()) if (!f.man) { f.body = model(f.kind, i + Math.floor(g.random() * 9)); f.body.position.set(f.x, f.y, f.z); root.add(f.body); }
  }
  function take(f: Find) {
    f.done = true; if (f.kind === 'litter') { g.audio?.play('broom'); on.swept(); } else if (f.kind === 'sleeper') { const m = f.man!; m.anim = 'idle'; f.x = Math.sign(f.x) * 0.34; f.z += 0.3; const who = VOICE[m.kind]; g.events.emit('say', { who, line: DREAMS[Math.floor(g.random() * DREAMS.length)], from: 'bus' }); on.woken(); } else { g.audio?.play('panel_button'); on.found(LOST[f.kind]); }
    if (f.body) { root.remove(f.body); f.body = null; }
  }
  const self: Saloon = {
    get on() { return run; }, get prompt() { return run ? prompt : null; },
    start(sure) { if (run) return; run = true; inside = createInside(g.bus.model); z = 2.5; yaw = 0; pitch = -0.12; bob = 0; was = g.view; g.view = 'chase'; /* the bus is drawn whole then, with its cab */ back = Math.min(...inside.seats.filter((s) => s.y < 2).map((s) => s.z)) + 0.7; g.bus.model.group.add(root); lay(sure); },
    step(dt, push) {
      if (!run) return; const b = g.bus, I = inside!; yaw = clamp(yaw - g.input.lookX, -2.6, 2.6); pitch = clamp(pitch + g.input.lookY, -1, 0.5);
      const way = Math.abs(push) < 0.004 ? 0 : Math.sign(push) * (Math.cos(yaw) < 0 ? 1 : -1), z0 = z; z = clamp(z + way * PACE * dt, back, 2.9); bob += Math.abs(z - z0) * 7; if (Math.floor(bob / Math.PI) !== Math.floor((bob - Math.abs(z - z0) * 7) / Math.PI)) g.events.emit('foot:step', { surface: 'plaza', run: false });
      b.model.group.updateMatrixWorld(); const M = b.model.group.matrixWorld, y = I.floor(z) + EYE + Math.abs(Math.sin(bob)) * 0.025, h = Math.PI + yaw, c = Math.cos(pitch); v.set(0, y, z).applyMatrix4(M); at.set(Math.sin(h) * c, y + Math.sin(pitch), z + Math.cos(h) * c).applyMatrix4(M); g.look([v.x, v.y, v.z, at.x, at.y, at.z, 68]);
      let near: Find | null = null; for (const f of finds) { if (f.man) { v.set(f.x, f.y, f.z).applyMatrix4(M); f.man.x = v.x; f.man.y = v.y; f.man.z = v.z; f.man.heading = b.heading + (f.done ? -Math.sign(f.x) * 1.4 : 0); f.man.speed = 0; if (!f.done) { f.man.anim = 'sit'; if (Math.floor(g.time / 3.4) !== Math.floor((g.time - dt) / 3.4)) g.audio?.at('snore', v.x, v.y + 1, v.z); } } if (!f.done && Math.abs(f.z - z) < REACH && (!near || Math.abs(f.z - z) < Math.abs(near.z - z))) near = f; }
      if (near) { const f = near; use.key = 'E'; use.text = f.kind === 'litter' ? 'Sweep it up' : f.kind === 'sleeper' ? 'Wake them up' : `Pick up the ${LOST[f.kind]}`; use.act = () => take(f); prompt = use; } else { use.key = 'W'; use.text = 'Walk to the back'; use.act = () => {}; prompt = use; if (z <= back + 0.02) { const left = finds.filter((f) => !f.done).map((f) => f.kind); self.stop(); on.end(left); } }
    },
    stop() { if (!run) return; run = false; prompt = null; for (const f of finds) if (f.man) g.crowd.free(f.man); finds = []; root.clear(); root.removeFromParent(); g.look(null); g.view = was; },
  };
  return self;
}
