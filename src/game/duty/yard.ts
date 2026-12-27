// The places of the bus yard beside Shenton Way Terminal, for the duty. Where they are and why is in world/yard/plan.ts, with the ground, the walls and the model made from the same numbers.
import { SPOTS, toWorld } from '../../world/yard/plan';
import type { Game } from '../api';
import type { Spot, Yard } from './api';

const spot = ([u, v, h]: readonly [number, number, number]): Spot => ({ ...toWorld(u, v), h: Math.atan2(Math.sin(h), Math.cos(h)) });
/** The gate stands on the lane both ways: bay, gate, stand, first stop; and last stop, gate, bay. After the last stop the way in is the next mouth on the left. */
export function createYard(_g: Game): Yard { return { bay: spot(SPOTS.bay), desk: spot(SPOTS.desk), rest: spot(SPOTS.rest), gate: spot(SPOTS.gate), stand: spot(SPOTS.stand) }; }
