// A click on the real screen of the terminal on the dash: from the pointer through the camera onto the glass, and from there to the key.
import * as THREE from 'three';
import { TERM_H, TERM_W, keyAt } from '../../actors/cockpit/console';
import type { Game } from '../api';

export function tapTerminal(g: Game) {
  const ray = new THREE.Raycaster(), at = new THREE.Vector2(), inv = new THREE.Matrix4();
  addEventListener('pointerdown', (e) => {
    const T = g.duty.term, C = g.bus.cab.term; if (!T || g.mode !== 'drive' || g.view !== 'cockpit' || Math.abs(g.bus.speed) > 0.5 || !(e.target instanceof HTMLCanvasElement)) return; const b = e.target.getBoundingClientRect(); at.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2);
    ray.setFromCamera(at, g.camera); inv.copy(g.bus.cab.group.matrixWorld).multiply(C.m).invert(); const r = ray.ray.applyMatrix4(inv); if (r.direction.z >= 0) return; const k = -r.origin.z / r.direction.z, x = (r.origin.x + r.direction.x * k) / C.w + 0.5, y = 0.5 - (r.origin.y + r.direction.y * k) / C.h; if (x < 0 || x > 1 || y < 0 || y > 1) return;
    if (!T.at) { T.toggle(); return; } const n = keyAt(T.view, x * TERM_W, y * TERM_H); if (n !== null) T.press(n);
  });
}
