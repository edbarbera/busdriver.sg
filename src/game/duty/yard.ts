// Where the yard is. For now every place is on the street beside the first stop; issue #5 builds the real one.
import type { Game } from '../api';
import { createTrack } from '../track';
import { dutyRoute, type Spot, type Yard } from './api';

export function createYard(g: Game): Yard {
  const r = dutyRoute(g), T = createTrack(g.world, r), q = { x: 0, y: 0, z: 0, heading: 0 };
  const at = (s: number, left = 0): Spot => { T.at(Math.max(4, s), q); return { x: q.x + Math.cos(q.heading) * left, z: q.z - Math.sin(q.heading) * left, h: q.heading }; }, s0 = r.stopS[0], stand = at(s0 - 30);
  return { bay: at(s0 - 60), desk: at(s0 - 56, 5), rest: at(s0 - 28, 5), gate: stand, stand };
}
