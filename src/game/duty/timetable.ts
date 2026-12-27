// The timetable of service 121 and the duties cut out of it. Pure functions: seconds since midnight in, seconds since midnight out.
import type { DutyKind, DutyPlan, DutyTrip } from './api';

const M = 60, H = 3600, at = (h: number, m = 0) => h * H + m * M;
/** Shenton Way Ter, every day of the week: first bus 0550, last bus 2330.
 *  Source: SimplyGo travel guide, travelguide.simplygo.com.sg/Bus/Info/121, read 2026-12-27. landtransportguru.net/bus121 (same day) says the same. */
export const FIRST = at(5, 50), LAST = at(23, 30);
/** Minutes between two buses on a weekday, by the time they leave. Same two sources, same day: 0630-0830 7-9, 0831-1659 7-12, 1700-1900 7, after 1900 10-13 min.
 *  Nothing is published for 0550-0630: 10 min is a guess. Neither source gives single departures, so inside each band they are spread evenly here. */
export const BANDS = [{ from: FIRST, every: 10 }, { from: at(6, 30), every: 8 }, { from: at(8, 30), every: 9.5 }, { from: at(17), every: 7 }, { from: at(19), every: 11.5 }];

/** Every departure of the day from the terminal, on whole minutes. */
export function departures(): number[] {
  const l: number[] = []; BANDS.forEach((b, i) => { const to = BANDS[i + 1]?.from ?? LAST, n = Math.round((to - b.from) / M / b.every); for (let k = 0; k < n; k++) l.push(Math.round((b.from + ((to - b.from) * k) / n) / M) * M); }); l.push(LAST); return l;
}

// ---- one trip
/** Seconds at a bus stop with the doors open, and seconds lost at a traffic light on average, green ones included. The driving time of shift.ts leaves both out.
 *  Measured with the robot captain (tools/duty.mjs, tools/routes.mjs), see the pull request of issue #4. */
export const DWELL = 10, WAIT = 9;
/** Seconds after the departure at which a bus on time is at a place of the line, metres along it. */
export interface Loop { at(s: number): number; arrive(stop: number): number; leave(stop: number): number; total: number }
/** drive = seconds of plain driving from the start of the line to each `step` metres of it. */
export function loopOf(drive: ArrayLike<number>, step: number, stopS: number[], lightS: number[]): Loop {
  const last = stopS.length - 1, d = (s: number) => { const k = Math.min(drive.length - 1.001, Math.max(0, s / step)), i = Math.floor(k); return drive[i] + (drive[i + 1] - drive[i]) * (k - i); }, d0 = d(stopS[0]);
  const reach = (s: number, stops: number) => { let w = 0; for (const l of lightS) if (l > stopS[0] && l < s) w += WAIT; return d(s) - d0 + w + DWELL * Math.max(0, stops); };
  const loop = { at: (s: number) => { let n = 0; while (n + 1 <= last && stopS[n + 1] < s) n++; return reach(s, n); }, arrive: (i: number) => reach(stopS[i], i - 1), leave: (i: number) => (i ? reach(stopS[i], i) : 0), total: 0 }; loop.total = loop.arrive(last); return loop;
}

// ---- one duty
/** Least time at the terminal between two trips, the meal break, from sign-on to the first departure, from the last arrival to sign-off. */
export const TURN = 8 * M, MEAL = 40 * M, PREP = 20 * M, CLOSE = 15 * M;
/** The trip is called this long before the departure: time to pull up at the first stop and let people in. Skipped waiting ends here too. */
export const READY = 90;
/** The longest day from sign-on to sign-off, meal included. */ const DAY = 8.5 * H;

/** run = seconds from the first stop to the last, on time. early begins with the first bus of the day, late and short end with the last one. */
export function planDuty(kind: DutyKind, run: number): DutyPlan {
  const all = departures(), long = Math.ceil(run / M) * M, trip = (dep: number): DutyTrip => ({ dep, arr: dep + long, last: dep === LAST });
  // as many trips as fit into the day, with the meal in the middle
  const n = kind === 'short' ? 2 : Math.max(2, Math.floor((DAY - PREP - CLOSE - MEAL + TURN) / (long + TURN + 5 * M))), rest = kind === 'short' ? -1 : Math.ceil(n / 2) - 1, gap = (i: number) => (i === rest ? MEAL : TURN); // the gap after trip i
  const trips: DutyTrip[] = [];
  if (kind === 'early') for (let i = 0; i < n; i++) { const p = trips[i - 1], dep = p ? all.find((d) => d >= p.arr + gap(i - 1)) : FIRST; if (dep === undefined) break; trips.push(trip(dep)); }
  else for (let i = n - 1; i >= 0; i--) { const next = trips[0], dep = next ? all.findLast((d) => d + long + gap(i) <= next.dep) : LAST; if (dep === undefined) break; trips.unshift(trip(dep)); }
  if (rest >= 0 && trips[rest + 1]) trips[rest].rest = true;
  return { kind, signOn: trips[0].dep - PREP, signOff: trips[trips.length - 1].arr + CLOSE, trips };
}

/** Dollars for each small job done beside the driving (tasks.ts, check.ts). Enough to notice on the sheet, not enough to drive for. */
export const EXTRA = 0.2;
/** Dollars an hour. The whole rule: the hours of the plan times this and the extra for work done, less the fines, never below zero. No points, no tips; whoever skips a break is paid for it all the same, and whoever signs off early is paid up to that minute. */
export const RATE = 18;
export const payFor = (p: DutyPlan, fines: number, extra: number, until = p.signOff) => Math.max(0, Math.round(((Math.max(0, Math.min(until, p.signOff) - p.signOn) / H) * RATE + extra - fines) * 100) / 100);
/** 23:30, also after midnight. */
export const hhmm = (t: number) => `${String(Math.floor(t / H) % 24).padStart(2, '0')}:${String(Math.floor(t / M) % 60).padStart(2, '0')}`;
