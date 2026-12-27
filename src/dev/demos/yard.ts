// ?d=yard  the model of the bus yard on a bare floor, without the tarmac and the street furniture that come with the map.
import type { Stage } from '../gallery';
import { yard } from '../../world/yard/build';
export function demo(s: Stage) {
  const o = yard.build(s.quality), S = 60; s.scene.add(o);
  Object.assign(s.sun.shadow.camera, { left: -S, right: S, top: S, bottom: -S, far: 500 }); s.sun.position.normalize().multiplyScalar(200); s.sun.shadow.camera.updateProjectionMatrix(); s.look([-40, 14, -30], [0, 2, 0], 45);
}
