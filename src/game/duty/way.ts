// The road off service, for the maps and the arrow: through the yard along its own one way round, and by the streets where the bus is anywhere else. The lanes of the yard are not in the road network, so that alone would lead round the block.
import type { RouteDef } from '../../core/types';
import { toWorld, way as round } from '../../world/yard/plan';
import type { Game } from '../api';
import type { P2 } from '../foot/util';
import { createGuide, type Guide } from '../jobs/guide';
import type { Desk } from '../jobs/kit';
import type { Roads } from '../jobs/roads';
import { createTrack, type Track } from '../track';
import type { Yard } from './api';

export const YARD_LINE = 'duty:yard';
export interface Way { readonly line: RouteDef | null; readonly lead: { x: number; z: number; dist: number } | null; /** in: to the bay. Otherwise out, to the stand. at = where the bus has to go, null = nowhere. */ update(at: P2 | null, inward: boolean, dt: number): void }
export function createWay(g: Game, yard: Yard): Way {
  let guide: Guide | null = null, here: Track | null = null, busy = false; const parts: { in?: Track; out?: Track } = {}, lead = { x: 0, z: 0, dist: 0 }, q = { x: 0, y: 0, z: 0, heading: 0 }, goal = { x: 0, z: 0 };
  /** From the last stop to the bay, or from the bay to the stand. */
  function part(inward: boolean): Track {
    const k = inward ? 'in' : 'out'; if (parts[k]) return parts[k]; const l = round(true).map((p) => toWorld(...p)), near = (s: P2) => l.reduce((b, p, i) => (Math.hypot(p.x - s.x, p.z - s.z) < Math.hypot(l[b].x - s.x, l[b].z - s.z) ? i : b), 0), bay = near(yard.bay), some = inward ? [toWorld(0, -4.1), ...l.slice(0, bay + 1)] : l.slice(bay, near(yard.stand) + 1);
    return (parts[k] = createTrack(g.world, { id: YARD_LINE, service: '', name: '', from: '', to: '', colour: '#b2378f', stops: [], stopS: [], pathEdges: [], pathDirs: [], path: Float32Array.from(some.flatMap((p) => [p.x, 0, p.z])) } as unknown as RouteDef));
  }
  return {
    get line() { return here?.route ?? guide?.line ?? null; }, get lead() { return here ? (lead.dist > 25 ? lead : null) : guide?.lead ?? null; },
    update(at, inward, dt) {
      here = null; if (!at) { if (busy) guide?.update(null, dt); busy = false; return; }
      const b = g.bus, T = part(inward), p = T.project(b.x, b.z);
      if (Math.abs(p.off) < 12) { if (busy) guide?.update(null, dt); busy = false; here = T; T.at(p.along + 14 + Math.abs(b.speed) * 1.6, q); lead.x = q.x; lead.z = q.z; lead.dist = T.length - p.along; return; }
      // somewhere else: by the streets to where the round begins, or to the stand
      if (inward) { goal.x = T.route.path[0]; goal.z = T.route.path[2]; } else { goal.x = at.x; goal.z = at.z; } if (Math.hypot(goal.x - b.x, goal.z - b.z) < 60) { if (busy) guide?.update(null, dt); busy = false; return; }
      guide ??= createGuide(g, (g.jobs as unknown as { roads: Roads }).roads); busy = true; guide.update({ at: goal } as Desk, dt);
    },
  };
}
