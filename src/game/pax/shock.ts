// What the driving does to the people inside. An ordinary stop or bend: a hand on the pole. A firm one: perhaps a quiet word, rarely. An emergency: a gasp, and thanks if somebody jumped out. Again and again: a complaint. Only a crash throws people over, and then somebody's oranges may get loose; at the next stop the oranges get off first.
import * as THREE from 'three';
import { clamp } from '../../core/shared';
import type { Game } from '../api';
import type { Driven } from '../drive';
import type { Folk } from './folk';
import type { Inside } from './inside';
import { BEND, FIRM, GRUMBLE, REFLEX, createRemarks } from './remarks';
import type { Talk } from './talk';

const CRIES = ['Aiyo!', 'Walao!', 'Eh eh eh!', 'Alamak!', 'Adoi!', 'My kopi!', 'My phone!', 'Hold tight!', 'Wah!', 'Oh!'];
const WAIT = 150, ENOUGH = 6; // seconds until the next word about the driving, at least; how much is too much: a firm stop is 1, an emergency 2, and one is forgotten in three minutes
const FRUIT = 9, R = 0.045, LIE = 1.7; // oranges in one bag; metres; seconds on the floor
interface Orange { x: number; y: number; z: number; vx: number; vy: number; vz: number; out: boolean; spin: THREE.Quaternion }
interface Cry { t: number; text: string; z: number; side: number }

export interface Shock { /** The bus has hit something, this fast in m/s. */ crash(speed: number, on: Folk[]): void; /** Those who stand hold on to something. */ readonly grip: boolean; /** Nothing to complain about lately. */ readonly calm: boolean; update(dt: number, on: Folk[], inside: Inside, frame: THREE.Matrix4): void; /** Is this rider on the floor? */ down(p: Folk): boolean; clear(): void }
export function createShock(g: Game, talk: Talk): Shock {
  const fell = new Map<Folk, number>(), cries: Cry[] = [], fruit: Orange[] = [], v = new THREE.Vector3(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3(), dq = new THREE.Quaternion(); const bag: string[] = [], cry = () => { if (!bag.length) { bag.push(...CRIES); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(g.random() * (i + 1)), t = bag[i]; bag[i] = bag[j]; bag[j] = t; } } return bag.pop()!; }; /* each once before one comes again */ let mesh: THREE.InstancedMesh | null = null, age = 0, told = false, bags = 0;
  let cool = 0, crashT = 0, topV = 0 /* speed when the braking began */, firmT = 0, rashT = 0, bendT = 0, gripT = 0, thankT = 0, thanked = 0, rough = 0, quiet = 0 /* nobody says anything before */, wait = WAIT, wrote = -1e3; const remark = createRemarks(g);
  function spill(on: Folk[]) { // one bag a trip is enough
    if (fruit.length || bags) return; const p = on.find((q) => q.st === 'ride' && (q.who === 'auntie' || q.who === 'makcik' || q.who === 'akka') && q.y < 2) ?? on.find((q) => q.st === 'ride' && q.y < 2); if (!p) return;
    bags++; age = 0; told = false; for (let i = 0; i < FRUIT; i++) fruit.push({ x: clamp(p.x * 0.4, -0.3, 0.3) + (g.random() - 0.5) * 0.2, y: 0.9, z: p.z + (g.random() - 0.5) * 0.3, vx: (g.random() - 0.5) * 1.2, vy: 1 + g.random(), vz: 1 + g.random() * 2, out: false, spin: new THREE.Quaternion() });
    if (!mesh) { mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(R, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf08a1c, roughness: 0.62 }), FRUIT); mesh.frustumCulled = false; mesh.castShadow = true; } mesh.count = fruit.length; g.scene.add(mesh);
  }
  function drop() { fruit.length = 0; if (mesh) g.scene.remove(mesh); }
  function roll(dt: number, inside: Inside, B: THREE.Matrix4) {
    age += dt; const b = g.bus, open = b.doorF > 0.6 || b.doorR > 0.6, dz = b.doorR > 0.6 && b.doorF <= 0.6 ? inside.rz : inside.fz, back = -b.spec.wheelbase / 2 - b.spec.rearOverhang + 1, front = b.spec.wheelbase / 2 + b.spec.frontOverhang - 1.2; let left = 0, seen = false;
    fruit.forEach((o, i) => {
      if (!o.out) { // in the frame of the bus: what the bus does, they do the other way round
        const fl = inside.floor(o.z) + R; o.vz += -b.acc * 0.75 * dt; o.vx += -b.lat * 0.75 * dt; o.vy -= 9.8 * dt; const slow = Math.exp(-0.7 * dt); o.vx *= slow; o.vz *= slow;
        if (open && Math.abs(b.speed) < 0.4) { const ax = 1.35 - o.x, az = dz - o.z, d = Math.hypot(ax, az) || 1, k = Math.abs(az) > 0.4 ? 0.25 : 1; o.vx += ((ax / d) * k * 1.6 - o.vx) * 2.2 * dt; o.vz += ((az / d) * 1.9 - o.vz) * 2.2 * dt; }
        o.x += o.vx * dt; o.z += o.vz * dt; o.y += o.vy * dt; if (o.y < fl) { o.y = fl; o.vy = o.vy < -0.6 ? -o.vy * 0.35 : 0; } const through = open && Math.abs(o.z - dz) < 0.6, side = through ? 9 : Math.abs(o.x) > 0.42 ? 0.95 : 0.4; if (Math.abs(o.x) > side) { o.x = Math.sign(o.x) * side; o.vx *= -0.4; } if (o.z > front) { o.z = front; o.vz *= -0.4; } if (o.z < back) { o.z = back; o.vz *= -0.4; }
        if (o.x > 1.3) { o.out = true; v.set(o.x, o.y, o.z).applyMatrix4(B); const s = Math.sin(b.heading), c = Math.cos(b.heading), x = 1 + g.random() * 1.6, z = (g.random() - 0.5) * 2.4; o.x = v.x; o.y = v.y; o.z = v.z; o.vx = c * x + s * z; o.vz = -s * x + c * z; o.vy = 0.4; }
      } else {
        o.vy -= 9.8 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; const gy = Math.max(0, g.world.groundY(o.x, o.z, o.y)) + (g.world.surface(o.x, o.z, o.y) === 'road' ? 0 : 0.12) + R; if (o.y < gy) { o.y = gy; o.vy = o.vy < -0.8 ? -o.vy * 0.4 : 0; const f = Math.exp(-0.8 * dt); o.vx *= f; o.vz *= f; } left++;
      }
      const sp = Math.hypot(o.vx, o.vz); if (sp > 0.03) { axis.set(o.vz / sp, 0, -o.vx / sp); o.spin.premultiply(dq.setFromAxisAngle(axis, (sp * dt) / R)); }
      v.set(o.x, o.y, o.z); if (!o.out) v.applyMatrix4(B); m.compose(v, o.spin, one); mesh!.setMatrixAt(i, m); if (Math.hypot(v.x - g.px, v.z - g.pz) < 60) seen = true;
    });
    mesh!.instanceMatrix.needsUpdate = true; if (left > 2 && !told && !g.duty.on) { told = true; g.hud.toast('Somebody\'s oranges got off', 'Without tapping out', 'info'); g.points(10, 'Fruit delivery', { x: v.x, y: v.y + 1, z: v.z }); }
    if (!seen || (left && age > 90)) drop();
  }
  /** The captain could not help it: somebody was in the way a moment ago. */
  const excused = () => g.time - (g.bus as Driven).fright < 2.5 || !!g.happen.spot;
  /** n = how bad. Somebody may say a word, the next one much later; who drives like this all the time gets a complaint in the end. */
  function mind(n: number, on: Folk[], say: () => boolean) {
    rough += n; if (rough >= ENOUGH && g.time - wrote > 300) { wrote = g.time; rough = 2; quiet = g.time + wait; remark(GRUMBLE, on); g.law.add(0.5, 'Rough driving'); return; }
    if (g.time > quiet && say()) { quiet = g.time + wait; wait = Math.min(900, wait * 1.7); }
  }
  /** Cries out of the windows, from n people, one after the other. */
  function gasp(n: number) { const L = g.bus.spec.wheelbase / 2 + 1; for (let i = 0; i < n; i++) cries.push({ t: 1.82 + i * 0.35 + g.random() * 0.15, text: cry(), z: L - (i + 0.5) * ((2 * L) / n), side: i % 2 ? -1 : 1 }); }
  /** An emergency stop. */
  function alarm(on: Folk[]) {
    if (!on.length || cool > 0) return; cool = 20; gasp(on.length > 12 && g.random() < 0.5 ? 2 : 1); if (excused()) { if (g.time > thanked) thankT = 1.6; } else mind(2, on, () => talk.say('hard_brake', on, false, true));
  }
  const self: Shock = {
    get grip() { return gripT > 0; }, get calm() { return rough < 1; }, down: (p) => (fell.get(p) ?? 0) > 0,
    clear() { fell.clear(); cries.length = 0; drop(); cool = crashT = bags = firmT = rashT = bendT = topV = gripT = thankT = rough = quiet = thanked = 0; wait = WAIT; wrote = -1e3; },
    crash(speed, on) {
      if (!on.length || crashT > 0) return; crashT = 4; cool = 20; gripT = 5; thankT = 0; const bad = speed > 5; gasp(Math.min(bad ? 3 : 1, on.length)); g.shake(0.2); mind(bad ? 3 : 2, on, () => talk.say('hard_brake', on, false, true));
      if (!bad) return; for (const p of on) if (p.st === 'ride' && p.seat < 0 && p.r < 0.35) fell.set(p, LIE + g.random() * 0.8); if (g.random() < 0.3) spill(on);
    },
    update(dt, on, inside, B) {
      cool -= dt; crashT -= dt; gripT -= dt; rough = Math.max(0, rough - dt / 180); wait = Math.max(WAIT, wait - dt / 4); for (const [p, t] of fell) if (t - dt <= 0 || p.st !== 'ride') fell.delete(p); else fell.set(p, t - dt);
      if (thankT > 0 && (thankT -= dt) <= 0 && remark(REFLEX, on)) thanked = g.time + 240;
      // braking and bends, as those who stand feel them: up to 3 m/s2 is a bus, up to 5 is firm, over that is an emergency
      const b = g.bus, av = Math.abs(b.speed), a = -b.acc * Math.sign(b.speed || 1), side = Math.abs(b.lat); if (Math.abs(b.acc) > 1.8 || side > 1.8) gripT = Math.max(gripT, 4);
      if (a > 3.5) firmT += dt; if (a > 5.2 && topV > 6 && (rashT += dt) > 0.25 && rashT - dt <= 0.25) alarm(on);
      if (a < 1.2) { if (firmT > 0.6 && rashT <= 0.25 && topV > 5 && !excused()) mind(1, on, () => rough >= 2 && remark(FIRM, on)); firmT = rashT = 0; topV = av; } else topV = Math.max(topV, av);
      if (side > 3.15 && av > 4) { if ((bendT += dt) > 1 && bendT - dt <= 1) mind(0.7, on, () => rough >= 1.4 && remark(BEND, on)); } else if (side < 2) bendT = 0;
      for (let i = cries.length - 1; i >= 0; i--) {
        const c = cries[i]; if ((c.t -= dt) <= 0) { cries.splice(i, 1); continue; } if (c.t > 1.7) continue; let sx = 0, sy = 0, k = 1;
        if (g.view === 'cockpit') { sx = innerWidth * (c.side > 0 ? 0.2 + 0.05 * (i % 3) : 0.8 - 0.05 * (i % 3)); sy = innerHeight * (0.5 + 0.07 * (i % 3)); } // from behind
        else { b.toWorld(c.side * (b.spec.width / 2 + 0.2), 2.1, c.z, v); const d = v.distanceTo(g.camera.position); v.project(g.camera); if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue; sx = (v.x * 0.5 + 0.5) * innerWidth; sy = (0.5 - v.y * 0.5) * innerHeight; k = clamp(17 / d, 0.78, 1.15); }
        g.hud.bubble('cry' + c.z.toFixed(1) + c.side, c.text, sx, sy, k);
      }
      if (fruit.length) roll(dt, inside, B);
    },
  };
  return self;
}
