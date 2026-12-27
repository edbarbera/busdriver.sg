// What comes between a captain and a quiet drive: control on the radio, announcements, the aircon, rain on the glass, warning lights, cards without money, doors that find a bag.
// Small jobs with a key and a little time each, at most three at once. Not done is no disaster: somebody complains, and the sheet says so.
import type { SpeakerKind } from '../../core/types';
import { clamp } from '../../core/shared';
import { stopName } from '../../ui/dom';
import type { Game } from '../api';
import { createChair, type Chair } from './chair';
import type { DutyJob, DutyKey } from './api';
import type { Count } from './count';
import { createOrders } from './orders';
import { createTerminal, type Desk, type Happening, type Msg, type TermKept, type Terminal } from './terminal';

export interface Prompt { key: string; text: string; act(): void }
interface Job extends DutyJob { ok(): void; miss(): void; /** Asked every step: it has settled itself. */ over?(): boolean }
/** What goes with a duty that is put away. */ export interface TasksKept { level: number; temp: number; lost: string | null; term?: TermKept }
export interface Tasks {
  readonly jobs: readonly DutyJob[]; readonly chair: Chair; readonly term: Terminal; /** Something that control says was left on the bus. */ lost: string | null;
  /** Lost property that a passenger handed over during a trip. */ found?(what: string): void; /** One of the jobs was clicked. */ act(id: string): void; key(k: DutyKey): void; /** trip: a trip runs. late: seconds behind. */ step(dt: number, trip: boolean, late: number): void;
  /** The names of what is broken and was left like that. */ faults(l: string[]): void; /** signedOn: the checks in the cab are over. */ start(kept: TasksKept | undefined, signedOn: boolean): void; /** For tests: let this come up now. */ come(id: string): unknown; keep(): TasksKept; /** A trip begins or ends: nothing stays open. */ clear(): void; stop(): void;
}
/** Seconds of driving between two things that passengers and the bus itself come up with, and between two that control wants: two or three in a trip. */
const GAP = [35, 60] as const, CONTROL = [180, 270] as const;
const LEVEL = ['off', 'low', 'medium', 'high'], COOL = [0, 5, 8.5, 12], WARM = 26.8, COLD = 21.2;
const PA = {
  move: ['Please move to the back. The back also got view.', 'Move in, please. There is space for ten more, and a trolley.'],
  seat: ['Somebody needs a seat more than you. If you are pretending to sleep, I can see you.', 'Reserved seat is for those who need it. Thank you, handsome.'],
  loud: ['Whoever is watching drama without earphones: we all know the ending now. Softer, please.', 'Please use earphones. Not everybody likes your song.'],
  late: ['Sorry for the wait. The road is a bit jammed. We are getting there.', 'We are running late. Blame the traffic lights, not the captain.'],
  any: ['Please hold on tight. The bus is moving.', 'Good day, this is your captain. Please have your card ready before you get off.', 'Mind your step and your umbrella.'],
};

export function createTasks(g: Game, count: () => Count, live: () => boolean): Tasks {
  let jobs: Job[] = [], trip = false, late = 0, wait = 0, talk = 0 /* seconds until the last call is over */, after: (() => void) | null = null, paT = 0, level = 2, temp = 25, airT = 0, wetT = 0, dryT = 0, darkT = 0, blockT = 0, blockAt = -999, cardT = 0, asking: ((i: number) => void) | null = null, broken: string[] = [], chairs = 0, ringT = 0, lamp = false /* one warning light a trip is enough */, recent: string[] = [], stops = 0, bossT = 0, bossAt = -99 /* when control last said something, whatever about */, later: { t: number; f(): void }[] = []; const E = g.events, pick = <T>(l: readonly T[]) => l[Math.floor(g.random() * l.length)];
  const bus = (who: SpeakerKind, line: string) => E.emit('say', { who, line, from: 'bus' }), control = (line: string) => E.emit('say', { who: 'boss', line, from: 'radio' }), grumble = (n: number, why: string) => g.law.add(n, why), work = (name: string, ok: boolean) => count().work(name, ok);
  const chair = createChair(g, { done(ok) { work('Ramp for wheelchairs', ok); if (!ok) grumble(0.4, 'Left a wheelchair behind'); } });
  const has = (id: string) => jobs.some((j) => j.id === id), drop = (j: Job) => { jobs = jobs.filter((x) => x !== j); };
  function add(id: string, key: string, text: string, secs: number, ok: () => void, miss: () => void, over?: () => boolean, path?: readonly number[]) { if (has(id) || jobs.length > 2) return false; jobs.push({ id, key, text, left: secs, of: secs, ok, miss, over, path }); return true; }

  // ---- the radio
  /** Control calls, on the radio and on the screen of the terminal. Answered, it says what it wants, and the terminal takes the answer. */
  function call(line: string, a: Msg['a'], then: (i: number) => void) {
    ringT = 0; if (!add('call', 'G', 'Control is calling: answer', 26, () => { g.audio?.play('radio_click'); work('Calls from control', true); after = () => { control(line); term.ask({ text: line, a, then, call: true }); }; talk = 0.6; }, () => { work('Calls from control', false); }, undefined, [])) return false; term.ring(); return true;
  }

  // ---- the microphone
  const say = (l: readonly string[]) => { paT = 7; g.audio?.play('pa_chime'); after = () => E.emit('say', { who: 'announcer', line: pick(l), from: 'announce' }); talk = 0.9; };
  const speakUp = (id: keyof typeof PA, text: string, who: SpeakerKind, line: string, why: string) => { if (!add('pa', 'T', text, 32, () => { say(PA[id]); work('Announcements', true); }, () => { work('Announcements', false); grumble(0.12, why); })) return false; bus(who, line); return true; };

  // ---- the terminal
  const outside = () => 27 + 6 * (1 - g.env.night) - g.env.rain * 3, cool = (by: number) => { level = clamp(level + by, 0, 3); g.audio?.play('aircon_fan'); };
  const desk: Desk = {
    get jobs() { return jobs; }, add, settle(id) { const j = jobs.find((x) => x.id === id); if (j) { drop(j); j.ok(); } return !!j; }, fail(id) { const j = jobs.find((x) => x.id === id); if (j) drop(j); }, name(id, text) { const j = jobs.find((x) => x.id === id); if (j) j.text = text; },
    control(line) { after = () => control(line); talk = 1.6; }, act(id) { tasks.act(id); }, refuse() { const j = jobs.find((x) => x.id === 'call'); if (!j) return; drop(j); work('Calls from control', false); }, bus, work, grumble, get level() { return level; }, get temp() { return temp; }, air: cool,
    announce(kind) { if (has('pa')) { tasks.key('pa'); return; } if (kind !== 'next') { say(PA[kind]); return; } const S = g.shift, r = S.route; say([r ? `Next stop, ${stopName(g.world.stops[r.stops[Math.min(S.next, r.stops.length - 1)]].name)}.` : 'This bus is not in service. Not even a little.']); },
  };
  const term = createTerminal(g, desk);

  const orders = createOrders(g, {
    desk, term: () => term, call, soon: (t, f) => { later.push({ t, f }); }, keep: (what) => tasks.found?.(what), lose: (what) => { tasks.lost = what; }, get lost() { return tasks.lost; },
    mic: (text, says, then, miss) => add('pa', 'T', text, 32, () => { say([says]); then(); }, miss),
  });

  // ---- what can come up, how likely, and when it makes sense
  const EVENTS: Happening[] = [
    { id: 'move', w: 2, when: () => g.pax.aboard > g.bus.spec.seats * 0.45, go: () => speakUp('move', 'Ask them to move to the back', pick(['auntie', 'makcik', 'office_f']), 'Eh, the back so empty, why everybody stand here?', 'Nobody moves to the back') },
    { id: 'seat', w: 2, when: () => g.pax.aboard > 8, go: () => speakUp('seat', 'Ask for a seat for the ah ma', pick(['akka', 'nsf', 'student_f']), 'Excuse me, this ah ma has nowhere to sit.', 'Nobody gave up a seat') },
    { id: 'loud', w: 2, when: () => g.pax.aboard > 4, go: () => speakUp('loud', 'Loud phone: say something', pick(['uncle', 'pakcik', 'office_m']), 'Whose phone is that? Whole bus also listening to the drama.', 'Loud phone, no captain') },
    { id: 'lamp', w: 1.1, when: () => !lamp && stops > 1, go: () => { lamp = true; const what = broken[0] ?? pick(['Door sensor', 'Battery charge', 'Washer fluid low']); g.audio?.play('warn_buzzer'); return add('call', 'G', `Warning light: ${what.toLowerCase()}. Tell control`, 40, () => { g.audio?.play('radio_click'); work('Faults reported', true); after = () => control(broken.length ? 'And you saw that this morning? Drive gently. Workshop will wait for you.' : 'That sensor is always crying. Carry on, I make a note.'); talk = 0.7; }, () => { work('Faults reported', false); grumble(0.15, 'Drove on with a warning light'); }); } },
    ...term.happenings, ...orders,
  ];
  function something(id?: string, boss = false) {
    if (id) return !!EVENTS.find((e) => e.id === id && e.when())?.go(); const l = EVENTS.filter((e) => !!e.control === boss && !recent.includes(e.id) && e.when()); let r = g.random() * l.reduce((s, e) => s + e.w, 0); const e = l.find((x) => (r -= x.w) <= 0); if (!e || !e.go()) return false; recent.push(e.id); if (recent.length > 4) recent.shift(); return true;
  }

  // ---- the saloon's air, the glass, the lamps
  function climate(dt: number) {
    const out = outside(), to = out + g.pax.aboard * 0.06 - COOL[level], open = g.bus.doorF; temp += (to - temp) * (dt / 80) + (out - temp) * open * (dt / 90); airT -= dt; if (airT > 0 || has('air') || (temp < WARM && temp > COLD)) return;
    const hot = temp > WARM, good = () => { const t = outside() + g.pax.aboard * 0.06 - COOL[level]; return hot ? t < WARM - 0.6 : t > COLD + 0.6; }; if (good()) return; // it is getting there by itself
    if (add('air', 'B', '', 60, () => {}, () => { airT = 90; work('Aircon', false); grumble(0.12, hot ? 'Saloon like an oven' : 'Saloon like a fridge'); }, () => { if (!good()) return false; airT = 60; work('Aircon', true); return true; })) bus(hot ? 'auntie' : 'student_f', hot ? 'So hot! This is a bus or a steamboat?' : 'So cold. Next time I bring blanket.');
  }
  function glass(dt: number) {
    const b = g.bus, rain = g.env.rain > 0.07; wetT = rain && !b.wipers ? wetT + dt : 0; dryT = !rain && b.wipers ? dryT + dt : 0; darkT = !b.head && (g.env.night > 0.42 || g.env.rain > 0.5) ? darkT + dt : 0;
    if (wetT > 2) add('wipe', 'V', 'Rain on the glass: wipers', 22, () => {}, () => { work('Wipers and lights', false); grumble(0.12, 'Cannot see through the rain'); wetT = -40; }, () => (g.bus.wipers > 0 || g.env.rain < 0.05) && (work('Wipers and lights', true), true));
    if (dryT > 9) add('dry', 'V', 'The glass is dry: wipers off', 30, () => {}, () => { dryT = -60; }, () => !g.bus.wipers || g.env.rain > 0.07);
    if (darkT > 2) add('dark', 'L', 'Getting dark: lights on', 22, () => {}, () => { work('Wipers and lights', false); grumble(0.2, 'No lights in the dark'); darkT = -40; }, () => g.bus.head && (work('Wipers and lights', true), true));
  }

  // ---- at the doors
  E.on('pax:tap', ({ ok, kind }) => {
    if (ok || !live() || !trip || asking || g.view === 'walk' || g.random() > 0.6) return; cardT = 11;
    asking = (i) => { asking = null; g.hud.choice(null); work('Cards without money', true); if (i === 0) bus(kind === 'senior' ? 'uncle' : kind === 'student' ? 'student_m' : 'office_f', 'Thank you, captain! Next time I top up, promise.'); else if (g.random() < 0.6) { bus(kind === 'senior' ? 'uncle' : 'student_f', 'Wait ah... got coins. All ten cents, sorry.'); g.audio?.play('coins'); term.coins(kind === 'senior' ? 3 : kind === 'student' ? 2 : 1); } else { bus('uncle', 'Wah, two dollars also must fight. Take, take!'); grumble(0.05, 'Fought over a fare'); } };
    g.hud.choice({ text: 'The card has no money left, and they look at you.', items: [{ text: 'Let them ride', note: 'Pay double next time' }, { text: 'Ask for coins', note: 'Rules are rules' }], secs: cardT, pick: (i) => asking?.(i) });
  });
  E.on('bus:door', ({ door, open }) => { if (door === 'front' && !open && live() && trip && g.view !== 'walk' && g.pax.done && g.pax.aboard > 6 && g.time - blockAt > 240 && g.random() < 0.09) { blockAt = g.time; blockT = 0.55; } });
  E.on('say', ({ who }) => { if (who === 'boss') bossAt = g.time; });
  E.on('stop:arrive', ({ stop }) => { if (!live() || !trip) return; stops++; chair.open(g.shift.next, stop, g.shift.next >= (g.shift.route?.stops.length ?? 1) - 1); });
  E.on('stop:depart', () => { if (!live() || !trip) return; chair.leave(); if (stops === 3 && broken.length) { const f = broken.shift()!; after = () => { control(`Captain, the inspector was at that stop. He wrote: ${f.toLowerCase()}. Ten dollars, from your pay.`); count().fine(10, `Inspector: ${f.toLowerCase()}`); g.hud.toast('Inspector', `${f}. $10`, 'bad'); }; talk = 4; } });
  E.on('bus:bump', ({ what, speed }) => { if (!live() || what === 'kerb' || what === 'person' || speed < 1.2) return; add('bump', 'G', 'You hit something: tell control', 45, () => { g.audio?.play('radio_click'); work('Bumps reported', true); after = () => control('Copy. Anybody hurt? No? Good. The rest is paint.'); talk = 0.7; }, () => { work('Bumps reported', false); grumble(0.25, 'Bump not reported'); }); });

  /** Somebody in a wheelchair at the next stop, once or twice a trip, seen from far enough to be ready for it. */
  function chairAhead() {
    const S = g.shift, r = S.route; if (!r || chair.busy || chairs <= 0 || S.next < 1 || S.next > r.stops.length - 4) return; const left = r.stopS[S.next] - S.along, s = g.world.stops[r.stops[S.next]]; if (left < 70 || left > 150 || !g.pax.waiting(s) || !g.stream.ready(s.x, s.z, 20) || g.random() > 0.012) return;
    if (chair.wait(s)) { chairs--; control('Next stop, one passenger with a wheelchair. You know what to do.'); }
  }
  const tasks: Tasks = {
    get jobs() { return jobs; }, chair, term, lost: null, faults(l) { broken = [...l]; },
    key(k) {
      if (k === 'wiper') { const b = g.bus; b.wipers = ((b.wipers + 1) % 3) as 0 | 1 | 2; g.audio?.play('wiper_swipe'); return; }
      if (k === 'aircon') { level = (level + 1) % 4; g.audio?.play('aircon_fan'); if (!has('air')) g.hud.toast(`Aircon ${LEVEL[level]}`, `Saloon ${temp.toFixed(0)}°`, 'info'); return; }
      const K = k === 'pa' ? 'T' : 'G', j = jobs.find((x) => x.key === K); if (j) { drop(j); j.ok(); } else if (k === 'pa') { if (paT <= 0) say(PA.any); } else { g.audio?.play('radio_click'); if (talk <= 0) { after = () => control(pick(['Yes, captain? No? Then why you press?', 'Control here. All quiet on your side? Good.'])); talk = 0.6; } }
    },
    act(id) {
      if (id === 'saloon') { g.input.tap('use'); return; } const j = jobs.find((x) => x.id === id), k = j && ({ T: 'pa', G: 'call', V: 'wiper', B: 'aircon' } as Record<string, DutyKey>)[j.key]; if (!j || g.view === 'walk') return;
      if (k) tasks.key(k); else if (j.key === 'L') g.input.tap('lights'); else if (j.key === 'H') { E.emit('bus:horn', { on: true }); setTimeout(() => E.emit('bus:horn', { on: false }), 350); } else if (j.key === 'Tab') { term.close(); term.open(); }
    },
    step(dt, onTrip, l) {
      if (onTrip !== trip) { trip = onTrip; tasks.clear(); stops = 0; lamp = false; wait = 20 + g.random() * 15; bossT = 60 + g.random() * 40; if (trip) chairs = 1 + +(g.random() < 0.4); } late = l; paT -= dt; const b = g.bus;
      if (talk > 0 && (talk -= dt) <= 0 && after) { const f = after; after = null; f(); }
      for (const x of later.splice(0)) if ((x.t -= dt) <= 0) x.f(); else later.push(x); term.think(dt, trip, late); if (blockT > 0 && (blockT -= dt) <= 0) { b.doorsWant = true; g.audio?.play('door_alarm'); g.hud.toast('Something is in the door', 'Shut them once more', 'bad'); bus('auntie', 'Eh, eh, my trolley! Wait, wait!'); }
      if (asking && (cardT -= dt) <= 0) asking(0);
      climate(dt); glass(dt); if (trip) { chairAhead(); if (Math.abs(b.speed) > 2 && !chair.call && (wait -= dt) <= 0) { if (jobs.some((j) => j.key) || asking) wait = 5; /* one thing after the other */ else { wait = GAP[0] + g.random() * (GAP[1] - GAP[0]); something(); } } if (Math.abs(b.speed) > 2 && !chair.call && (bossT -= dt) <= 0) bossT = !jobs.some((j) => j.key) && !asking && g.time - bossAt > 25 && something(undefined, true) ? CONTROL[0] + g.random() * (CONTROL[1] - CONTROL[0]) : 8; } chair.step(dt);
      if (has('call') && (ringT -= dt) <= 0 && !jobs.find((j) => j.id === 'call')!.text.startsWith('Warning')) { ringT = 11; g.audio?.play('radio_call'); }
      for (const j of jobs) { if (j.over?.()) { drop(j); continue; } if (j.id === 'air') j.text = `Saloon ${temp.toFixed(0)}°, too ${temp > 24 ? 'warm' : 'cold'}. Aircon is ${LEVEL[level]}`; if (g.view === 'walk') continue; /* nobody can do that from outside */ j.left = clamp(j.left - dt, 0, j.of); if (j.left <= 0) { drop(j); j.miss(); } }
    },
    start(k, signedOn) { tasks.stop(); term.start(k?.term, signedOn); level = k?.level ?? (g.env.night > 0.5 ? 1 : 2); temp = k?.temp ?? 27; tasks.lost = k?.lost ?? null; airT = 45; },
    come: (id) => something(id), keep: () => ({ level, temp: Math.round(temp * 10) / 10, lost: tasks.lost, term: term.keep() }),
    clear() { jobs = jobs.filter((j) => j.id === 'air'); if (asking) { asking = null; g.hud.choice(null); } after = null; later = []; talk = blockT = 0; chair.stop(); },
    stop() { tasks.clear(); jobs = []; trip = false; recent = []; wetT = dryT = darkT = 0; tasks.lost = null; broken = []; term.stop(); },
  };
  return tasks;
}
