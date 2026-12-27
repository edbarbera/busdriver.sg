// Duty mode: how many people wait at a stop, and where they get off. Two small tables, by kind of stop and by hour, instead of figures for each stop.
// Where a trip ends follows the real 121: nobody gets off inside Shenton Way Ter, everybody does at the stop outside it (03218), which the loop calls at twice; on the way back nobody may board there.
// Source: landtransportguru.net/bus121 and /shenton-way-bus-terminal, read 2026-12-27. LTA's Conditions of Carriage say nothing about it.
import type { BusStop, RouteDef, World } from '../../core/types';
import { clamp, rng, toX, toZ } from '../../core/shared';
import { hash, type Plan } from './stop';

type Kind = 'mrt' | 'town' | 'estate' | 'ter';
const TOWN = { x: toX(103.8505), z: toZ(1.2805) }, EDGE = 1500 /* metres from the middle of the offices: further out people live */, MRT = 150, MOST = 14 /* as many as find a place at a stop */;
/** People waiting for this bus on average, at these hours; in between it changes evenly. */
const HOURS = [5.5, 6.5, 8.3, 10.5, 16, 18.3, 20.5, 22.3, 24.5];
const WAIT: Record<Kind, number[]> = {
  mrt: [1.2, 2.5, 5.5, 2.4, 2.8, 6, 2.8, 1, 0.5],
  town: [0.2, 0.5, 1.2, 1.2, 1.5, 4.2, 1.4, 0.4, 0.15],
  estate: [0.6, 2, 3.6, 0.9, 0.9, 1.5, 0.7, 0.25, 0.1],
  ter: [1.5, 2.2, 4, 2.5, 3, 7, 3, 1.5, 1],
};
/** Where they want to go: in the morning, by day, in the evening rush. */
const GO: Record<Kind, [number, number, number]> = { mrt: [3, 2, 2], town: [3, 1.2, 0.6], estate: [0.6, 1, 1.8], ter: [2, 1.5, 1] };

const late = (h: number) => (h < 4 ? h + 24 : h), bump = (h: number, mid: number) => clamp(1.6 - Math.abs(h - mid) / 1.2, 0, 1), am = (h: number) => bump(h, 8.2), pm = (h: number) => bump(h, 18.4);
function level(row: number[], h: number): number { h = clamp(late(h), HOURS[0], HOURS[HOURS.length - 1]); let i = 0; while (i < HOURS.length - 2 && h > HOURS[i + 1]) i++; return row[i] + (row[i + 1] - row[i]) * ((h - HOURS[i]) / (HOURS[i + 1] - HOURS[i])); }
const far = (s: BusStop) => Math.hypot(s.bx - TOWN.x, s.bz - TOWN.z);
export function kindOf(w: World, route: RouteDef, i: number): Kind {
  const s = w.stops[route.stops[i]]; if (i === 0 || i === route.stops.length - 1) return 'ter';
  return /\b(mrt|stn|station)\b/i.test(s.name) || w.places.some((p) => p.kind === 'mrt' && Math.hypot(p.x - s.x, p.z - s.z) < MRT) ? 'mrt' : far(s) < EDGE ? 'town' : 'estate';
}
/** Does the bus go towards the offices from here? */
export function inbound(w: World, route: RouteDef, i: number): boolean { return far(w.stops[route.stops[Math.min(i + 8, route.stops.length - 1)]]) < far(w.stops[route.stops[i]]); }

/** The stop where everybody has to get off: the last one, or the one just before it when the bus calls there in both directions. */
export function outAt(route: RouteDef): number { const S = route.stops, last = S.length - 1; return last > 3 && S[last] === S[0] && S[last - 1] === S[1] ? last - 1 : last; }

/** Everybody who waits along one trip. The hour runs on while the bus is on its way; the same trip always finds the same people. */
export function dutyPlans(w: World, route: RouteDef, hour: number, trip: number): Plan[] {
  const out = outAt(route), last = route.stops.length - 1, rid = [...route.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  return route.stops.map((id, i) => {
    const h = hour + (route.stopS[i] - route.stopS[0]) / 17000, q = rng(hash(rid + i, id, Math.floor(hour * 4) + trip * 97)), to = inbound(w, route, i), peak = to ? 1 + 0.5 * am(h) - 0.6 * pm(h) : 1 - 0.6 * am(h) + 0.5 * pm(h);
    const again = i > last / 2 && route.stops.indexOf(id) < i, mean = i >= out || again ? 0 : level(WAIT[kindOf(w, route, i)], h) * peak * ((out - i) / out < 0.08 ? 0.3 : (out - i) / out < 0.15 ? 0.6 : 1);
    let n = 0; for (let p = q(), e = Math.exp(-mean); p > e && n < MOST; n++) p *= q(); // by chance around the average, so a stop with one or two on average is really empty now and then
    if (i === 0 && n === 0) n = 1; // somebody always waits at the terminal
    return { i, stop: w.stops[id], n, runners: n && i && q() < 0.12 ? 1 : 0, bell: 170 + q() * 80, here: null, line: null, shelter: false, phase: 'wait', doorU: 4.55, rung: false, served: false };
  });
}
/** Where somebody who gets on at i gets off; r is 0..1. Seldom after one stop, about eight on average. many = already going there. */
export function dutyDest(w: World, route: RouteDef, i: number, hour: number, r: number, many: (j: number) => number): number {
  const out = outAt(route), a = am(late(hour)), p = pm(late(hour)), W: number[] = []; let sum = 0;
  for (let j = i + 1; j <= out; j++) { const g = GO[j === out ? 'ter' : kindOf(w, route, j)], n = j - i, v = many(j) >= 9 && j < out ? 0 : (g[1] + (g[0] - g[1]) * a + (g[2] - g[1]) * p) * (n === 1 ? 0.15 : n === 2 ? 0.5 : Math.exp(-(n - 3) / 8)); W.push(v); sum += v; }
  r *= sum; for (let k = 0; k < W.length; k++) if ((r -= W[k]) < 0) return i + 1 + k; return Math.max(out, i + 1);
}
