// What a duty is measured by, collected from the events of the street and of shift.ts. No judgement here: the report does that.
import { stopName } from '../../ui/dom';
import type { Game } from '../api';
import { SUMMONS } from '../law';
import { EXTRA } from './timetable';
import { TOLERANCE, blankTotals, type DutyTotals } from './api';

export interface Count { t: DutyTotals; reset(from?: DutyTotals): void; step(dt: number): void; /** A piece of work beside the driving was done, or not. */ work(name: string, done: boolean): void; /** A fine that no camera and no officer wrote. */ fine(dollars: number, why: string): void; /** The totals to go on with later. next = the stop where the running trip will go on, null when no trip runs. */ kept(next: number | null): DutyTotals }
/** on: is a duty running? driving: is a trip? */
export function createCount(g: Game, on: () => boolean, driving: () => boolean): Count {
  let odo = 0, paxWas = 0; const E = g.events, more = (o: Record<string, number>, k: string) => { o[k] = (o[k] ?? 0) + 1; }, last = () => { const S = g.shift; return !!S.route && S.next >= S.route.stops.length - 1; };
  const inTime = (late: number) => late >= -TOLERANCE.early && late <= TOLERANCE.late;
  const self: Count = {
    t: blankTotals(),
    reset(from) { self.t = { ...blankTotals(), ...(from ? structuredClone(from) : {}) }; odo = g.bus.odo; paxWas = self.t.pax; },
    step(dt) { const t = self.t, m = g.bus.odo - odo; odo = g.bus.odo; if (m > 0) t.metres += m; if (driving() && g.shift.route && Math.abs(g.bus.speed) > 2) { t.comfort += g.shift.comfort * dt; t.comfortT += dt; } },
    work(name, done) { const w = (self.t.work[name] ??= [0, 0]); w[done ? 0 : 1]++; if (done) self.t.extra = Math.round((self.t.extra + EXTRA) * 100) / 100; },
    fine(n, why) { more(self.t.offences, why); fined(n); },
    kept(next) {
      const t = structuredClone(self.t), S = g.shift; if (next === null || !S.route || !S.done[S.next]) return t; // only a stop with the doors open is half counted
      if (next > S.next) { t.served++; t.departures++; if (inTime(S.late)) t.onTime++; } else t.pax = paxWas; // everybody was on board: shift.ts counts this stop as done. Otherwise it is done again, and so are its passengers
      return t;
    },
  };
  E.on('stop:arrive', () => { if (driving()) paxWas = self.t.pax; });
  // nobody departs from the last stop: how late the trip came in is kept with the trip
  E.on('stop:depart', ({ late }) => { if (!driving()) return; self.t.served++; if (last()) return; self.t.departures++; if (inTime(late)) self.t.onTime++; });
  E.on('stop:passed', () => { if (driving()) self.t.passed++; }); E.on('stop:missed', ({ stop }) => { if (driving()) self.t.missed.push(stopName(stop.name)); });
  const fined = (n: number) => { self.t.fines = Math.round((self.t.fines + n) * 100) / 100; };
  E.on('offence', ({ kind, fine }) => { if (!on()) return; more(self.t.offences, kind); fined(fine); });
  E.on('money', ({ delta, why }) => { if (!on() || delta >= 0 || !why.startsWith(SUMMONS)) return; more(self.t.offences, SUMMONS); fined(-delta); }); // the officer's ticket is no 'offence' event
  E.on('complaint', ({ delta, why }) => { if (on() && delta > 0) more(self.t.complaints, why); });
  E.on('pax:board', ({ count }) => { if (driving()) self.t.pax += count; });
  E.on('bus:bump', ({ what }) => { if (on() && what !== 'kerb' && what !== 'person' /* that is an offence, or the captain fell over */) self.t.bumps++; });
  return self;
}
