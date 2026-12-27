// The contract of duty mode: one captain's day on service 121, from sign-on to sign-off. Types and small shared facts only, no behaviour.
// duty.ts runs the day and owns the clock; shift.ts stays in charge of one trip; yard.ts knows the places; ui/ shows it; the report reads DutyReport.
import type { RouteDef, System } from '../../core/types';
import type { TermView } from '../../actors/cockpit/console';
import type { Game } from '../api';

/** The service a duty is driven on: the whole line. What one trip drives is a part of it, see loops.ts. */
export const DUTY_ROUTE = '121';
export const dutyRoute = (g: Pick<Game, 'world'>): RouteDef => g.world.routes.find((r) => r.id === DUTY_ROUTE) ?? g.world.routes[0];

/** In this order. 'layover', 'trip' and 'break' come round again; 'runout' and 'runin' are off service. */
export type DutyStage = 'signon' | 'check' | 'runout' | 'layover' | 'trip' | 'break' | 'runin' | 'park' | 'signoff';
/** short = one trip, the last bus. */
export type DutyKind = 'early' | 'late' | 'short';

/** All times are seconds since midnight of the day the duty began. They go past 86400: the last bus comes back after midnight. */
export interface DutyTrip { dep: number; arr: number; /** Which of dutyLoops() it drives. */ loop: number; /** The last bus of the day. */ last: boolean; /** Meal break after this trip. */ rest?: boolean; /** When it really left and came back. */ left?: number; came?: number }
/** What a duty is made of, before it is driven. */
export interface DutyPlan { kind: DutyKind; signOn: number; signOff: number; trips: DutyTrip[] }

/** Counted while the duty runs. A run that was cut short counts what was driven. */
export interface DutyTotals {
  /** Bus stops served; passed with nobody waiting and no bell; and driven past while somebody wanted the bus. */ served: number; passed: number; missed: string[];
  /** Departures from timing points (every served stop), and how many were within the tolerance. */ departures: number; onTime: number;
  /** Mean comfort is comfort / comfortT, 0..1. */ comfort: number; comfortT: number;
  /** Reasons, with how often. */ complaints: Record<string, number>; /** By GameEvents['offence'] kind. */ offences: Record<string, number>;
  bumps: number; pax: number; metres: number; /** Dollars. */ pay: number; fines: number;
  /** The work beside the driving, by what it is called on the sheet: [done, left undone]. */ work: Record<string, [number, number]>; /** What was found on the bus and what became of it, one line each. */ notes: string[]; /** Dollars on top of the hours for work done, inside pay. */ extra: number;
}
export const blankTotals = (): DutyTotals => ({ served: 0, passed: 0, missed: [], departures: 0, onTime: 0, comfort: 0, comfortT: 0, complaints: {}, offences: {}, bumps: 0, pax: 0, metres: 0, pay: 0, fines: 0, work: {}, notes: [], extra: 0 });
/** On time: no more than this early or late, in seconds of the clock. */
export const TOLERANCE = { early: 120, late: 300 } as const;

export interface DutyReport { route: RouteDef; plan: DutyPlan; /** Real times. */ signedOn: number; signedOff: number; totals: DutyTotals }

/** A small job beside the driving: which key, a few words, and how long it stays open (of = 0: as long as this part of the day lasts). */
export interface DutyJob { id: string; key: string; text: string; left: number; of: number; /** Done on the terminal: the keys from its first page. A last one that is missing is up to the captain. */ path?: readonly number[] }
/** Keys that only mean something on duty. */
export type DutyKey = 'pa' | 'call' | 'wiper' | 'aircon';

/** The terminal beside the wheel, for whoever draws it and presses its keys. */
export interface DutyTerm {
  view: TermView; /** Grows when the view changes. */ rev: number; /** In the captain's hands, and how it is shown: the real one on the dash while the bus stands, else a panel on the picture. null = nobody looks at it. */ readonly at: 'cab' | 'pad' | null;
  /** Keys pressed so far, and the last one: for the hand that presses them. */ taps: number; last: number; /** The key that brings the captain on, null when nothing is wanted. */ readonly want: number | null;
  /** The captain can reach it now. */ readonly ready: boolean;
  toggle(): void; press(n: number): void; back(): void;
}

/** What the screen shows of a duty. */
export interface DutyHud {
  stage: DutyStage; /** Seconds since midnight. */ clock: number;
  /** What to do now, one short line. */ line: string;
  /** The next time that matters (departure, end of break), or null. */ due: number | null;
  trip: number /* from 1, 0 before the first */; trips: number;
  /** Waiting that may be skipped now, with what the button says. */ skip: string | null;
  /** Small jobs open now, the most urgent first. */ jobs: readonly DutyJob[];
  term?: DutyTerm;
}

export interface Duty extends System {
  /** A duty is running: everybody who would do something arcade asks this first. */ readonly on: boolean;
  readonly stage: DutyStage | null; readonly plan: DutyPlan | null; /** Index into plan.trips of the trip that runs or comes next. */ readonly trip: number;
  /** Seconds since midnight. Runs PACE times as fast as real time, and faster while the captain only waits. */ readonly clock: number;
  readonly totals: DutyTotals;
  /** The places a duty uses. */ readonly yard?: Yard;
  /** Seconds behind the timetable where the bus is now, null when no trip of a duty runs. */ readonly late?: number | null;
  /** Off service: the road to the place the bus has to go to, for the maps, and the next piece of it, for the arrow. */ readonly way?: RouteDef | null; readonly lead?: { x: number; z: number; dist: number } | null;
  start(kind: DutyKind, kept?: unknown): Promise<void>; /** Away with it, without a word: another shift, the title. */ stop(): void;
  /** Sign off now, wherever the bus is: ends the day with 'duty:end' and a report of what was driven. */ signOff(): void;
  /** One plan of each kind, for the title. */ plans(): DutyPlan[];
  /** Jump over a layover or a break, when DutyHud.skip offers it. */ skip(): void;
  /** What start() needs to go on from here later, plain JSON. Null when there is nothing to go on with. */ keep(): unknown;
  /** The one thing the use key does here, or null. */ readonly prompt: null | { key: string; text: string; act(): void };
  readonly hud: DutyHud | null;
  /** The engine runs. Always true without a duty. */ readonly engine: boolean;
  /** One of the keys of a duty was pressed in the driver's seat. */ key(k: DutyKey): void; /** One of hud.jobs was clicked: as if its key was pressed. */ job(id: string): void; readonly term?: DutyTerm;
  /** Takes the pedals while the engine is off or the captain walks through the saloon. Before the bus reads them. */ pedals(i: { throttle: number; brake: number; handbrake: boolean }): void;
}

export interface Spot { x: number; z: number; /** Heading. */ h: number }
/** The places of the invented yard beside Shenton Way Terminal. */
export interface Yard {
  /** Where the bus stands at sign-on and at the end. */ bay: Spot;
  /** Where the captain signs on and off, on foot. */ desk: Spot;
  /** Where the captain eats, on foot. */ rest: Spot;
  /** On the road just outside the gate, facing the way traffic goes: the run out starts here, the run in ends here. */ gate: Spot;
  /** Where the bus waits between trips: layover and break. */ stand: Spot;
}
