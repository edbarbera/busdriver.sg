// The captain's terminal beside the wheel: sign on with a number, answer control, report what goes wrong, change the sign, the aircon and the announcements, sell a ticket, look at the day's trips.
// A few pages with at most six keys each. What has to be done on it comes as one of the small jobs of tasks.ts, with the way through the keys in DutyJob.path.
import type { SpeakerKind } from '../../core/types';
import { clamp } from '../../core/shared';
import type { TermKey, TermView, Tone } from '../../actors/cockpit/console';
import { stopName } from '../../ui/dom';
import type { Game } from '../api';
import { TOLERANCE, dutyRoute, type DutyJob, type DutyTerm } from './api';
import { hhmm } from './timetable';

export type Sign = 'route' | 'off' | 'last' | 'full';
type Page = 'login' | 'home' | 'call' | 'msgs' | 'line' | 'seats' | 'pay' | 'report' | 'sign' | 'cabin' | 'fares' | 'trips' | 'bye' | 'sent';
/** From control, with two answers. An empty second one: there is only 'OK'. */
export interface Msg { text: string; /** The answer to a call: the call itself is on the sheet already. */ call?: boolean; a: readonly [string, string]; then?(i: number): void }
export interface TermKept { code: string; user: boolean; sign: Sign; sold: number; cash: number }
/** What can come up during a trip: how likely, and when it makes sense. go() = false: not now. */
export interface Happening { /** It comes from control, which has to leave the captain alone most of the time. */ control?: boolean; id: string; w: number; when(): boolean; go(): boolean }
/** What the terminal needs from tasks.ts. */
export interface Desk {
  readonly jobs: readonly DutyJob[]; /** Do what this job wants, as if its key was pressed. */ act(id: string): void; /** Control was calling and the captain does not want to. */ refuse(): void; add(id: string, key: string, text: string, secs: number, ok: () => void, miss: () => void, over?: () => boolean, path?: readonly number[]): boolean; /** Done: away with it. false = there was no such job. */ settle(id: string): boolean; /** Away with it, not done. */ fail(id: string): void; name(id: string, text: string): void;
  /** Control says this on the radio in a moment. */ control(line: string): void; bus(who: SpeakerKind, line: string): void; announce(kind: 'move' | 'any' | 'late' | 'next'): void; work(name: string, ok: boolean): void; grumble(n: number, why: string): void;
  readonly level: number; readonly temp: number; air(by: number): void;
}
export interface Terminal extends DutyTerm {
  /** Somebody has signed on at it. */ readonly user: boolean; readonly code: string; readonly sign: Sign; /** The bus is waiting at a stop because control asked for it. */ readonly holding: boolean; readonly happenings: readonly Happening[]; /** What the captain wants for lunch, once control has asked. */ meal: string | null;
  /** Control is calling: a screen that is open shows it. It never opens by itself, only the captain takes the eyes off the road. */ ring(): void; /** Control writes and wants an answer. */ ask(m: Msg): boolean; /** Where is the bus? The captain clicks on the next stop. */ where(then: (right: boolean) => void): boolean;
  /** Something is on one of the seats: the captain finds it on the plan. */ mark(what: string, work: string, then?: () => void): boolean; /** Wait at the next stop. */ hold(): boolean; /** The list for the inspector has been printed since this was set to false. */ listed: boolean;
  open(page?: Page): void; close(): void; logOff(): void; /** Somebody pays with coins: 1 adult, 2 student, 3 senior, 4 child. */ coins(kind: number): void; /** Something to read, no hurry. */ note(text: string): void;
  /** Off trips and on them, every step while the day runs. */ step(dt: number, usable: boolean): void; /** Jobs that come from the terminal itself. */ think(dt: number, trip: boolean, late: number): void; start(kept: TermKept | undefined, signedOn: boolean): void; keep(): TermKept; stop(): void;
}
const PAGES: Record<number, Page> = { 1: 'msgs', 2: 'report', 3: 'sign', 4: 'cabin', 5: 'fares', 6: 'trips' };
const SIGNS: Sign[] = ['route', 'off', 'last', 'full'], HOLD = 20, IDLE = 14, LEVEL = ['off', 'low', 'medium', 'high'];
const FARES = [['Adult', 2.4], ['Student', 1.1], ['Senior', 1.3], ['Child', 0.5]] as const;
/** Cents: two dollars as a note, the rest coins. */ const MONEY = [200, 100, 50, 20, 10], ROWS = 8, SEAT = 30, STOP = 20, COIN = 41;
const REPORTS = ['Jam', 'Bus is full', 'Spill', 'Sick passenger', 'Rowdy people'];
/** What control says to a report that was called for, and to one that was not. */
const COPY = ['Copy, jam. I tell the bus behind you not to be so eager.', 'Copy. The next one is eight minutes behind you, half empty. Tell them.', 'Aiyo. Cleaner will wait at the terminal, with a face.', 'Copy. Get them a seat and some air. If they get worse, stop and call me at once.', 'Copy. Speak nicely, captain. If nice does not work, I send somebody less nice.'];
const WHY = ['I see your bus moving. What jam?', 'Full? My screen says you have space for a football team.', 'Spill? The floor camera says shiny only.', 'Who is sick? If it is you, drink water.', 'Rowdy? Everybody is looking at their phone.'];
const QUIZ = [
  { q: 'Safety quiz. Wet road, 50 km/h. How much space to the car in front?', a: ['Two car lengths', 'Four seconds'], right: 1, yes: 'Correct! Your certificate is a smiley.', no: 'Two car lengths is for the car park, captain. Four seconds.' },
  { q: 'Safety quiz. Somebody runs for the bus and the doors are shut.', a: ['Wait, if it is safe', 'Wave and go'], right: 0, yes: 'Correct. Somebody will write a nice letter.', no: 'Wave and go? You also want people to wave and go?' },
  { q: 'Safety quiz. You feel sleepy at the wheel.', a: ['Turn up the radio', 'Stop and tell control'], right: 1, yes: 'Correct. I would rather have a late bus than a parked one in a shop.', no: 'Radio does not keep you awake. I do. Stop and call me.' },
  { q: 'Safety quiz. A cyclist in front of you on the left.', a: ['Give them 1.5 metres', 'Horn, then squeeze'], right: 0, yes: 'Correct. One point five, like the sticker says.', no: 'Squeeze is for sugar cane juice. Give 1.5 metres.' },
] as const;

/** What has to be found on the screen: one of the seats, or a stop of the line. */
interface Find { page: 'seats' | 'line'; what?: string; text: string; right: number; ok(n: number): boolean; then(n: number): void }

export function createTerminal(g: Game, desk: Desk): Terminal {
  let find: Find | null = null, change: { fare: number; name: string; paid: number; hand: number } | null = null;
  let page: Page = 'login', open = false, idle = 0, typed = '', msgs: Msg[] = [], sent = { text: '', tone: 'ok' as Tone, t: 0, back: 'home' as Page }, signT = 0, hold: null | { from: number } = null, cashAt = -999, eyesAt = -999, scroll = 0, quiz = 0, json = '', slow = 0, viewT = 0, usable = false;
  let k: TermKept = { code: '0000', user: false, sign: 'off', sold: 0, cash: 0 };
  const pick = <T>(l: readonly T[]) => l[Math.floor(g.random() * l.length)], beep = () => g.audio?.play('term_beep'), route = () => dutyRoute(g), job = (id: string) => desk.jobs.find((j) => j.id === id), jobbed = () => desk.jobs.find((j) => j.key === 'Tab' && j.path), ringing = () => !!job('call')?.path, now = () => g.duty.plan?.trips[g.duty.trip];
  const signText = (s: Sign) => (s === 'route' ? route().service : s === 'off' ? 'Off service' : s === 'last' ? 'Last bus' : 'Bus full');
  const blind = () => g.bus.model.setBlind(k.sign === 'off' ? '' : route().service, k.sign === 'route' ? stopName(route().to) : signText(k.sign));
  /** The camera leans over to the real screen only if it was opened like that: a panel that is open when the bus stops stays a panel. */ let lean = false; const inCab = () => g.view === 'cockpit' && Math.abs(g.bus.speed) < 0.5;
  /** A word on the screen for a moment, then the first page again. */
  const tell = (text: string, tone: Tone = 'ok', back: Page = 'home') => { sent = { text, tone, t: 1.5, back }; page = 'sent'; };
  const target = (path?: readonly number[]): Page | undefined => (path?.[0] === 7 ? find?.page : PAGES[path?.[0] ?? 0]), names = () => (g.shift.route?.stops ?? []).map((i) => stopName(g.world.stops[i].name)), dollars = (c: number) => `$${(c / 100).toFixed(2)}`;
  /** The key that helps now, by the way through the keys that comes with the job. */
  function want(): { n: number; sure: boolean } | null {
    if (page === 'login') return { n: +k.code[typed.length], sure: true }; if (page === 'bye') return { n: 1, sure: true }; if (page === 'sent') return null;
    if (page === 'call') return { n: 1, sure: true }; if (page === 'home' && ringing()) return { n: 7, sure: false }; if (page === 'msgs' && msgs.length) return { n: 1, sure: false }; if (find && page === find.page) return { n: find.right, sure: false }; if (page === 'pay' && change) { const left = change.paid - change.fare - change.hand; return { n: COIN + MONEY.findIndex((m) => m <= left), sure: false }; }
    const path = g.duty.stage === 'check' ? [3, 1] : jobbed()?.path; if (!path) return null; if (page === 'home') return { n: path[0], sure: true }; if (page !== target(path)) return { n: 6, sure: true }; return { n: path[1] ?? 1, sure: path[1] !== undefined };
  }

  // ---- the pages
  function rows(): Pick<TermView, 'title' | 'small' | 'big' | 'rows' | 'typed' | 'service' | 'when' | 'word' | 'plan'> & { keys: TermKey[] } {
    const D = g.duty, S = g.shift, back: TermKey = { n: 6, text: 'Back' }, t = now();
    switch (page) {
      case 'login': return { title: 'Sign on', small: `Your captain number is ${k.code}`, big: sent.t > 0 ? sent.text : undefined, typed: { text: typed, of: 4 }, keys: [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => ({ n, text: String(n) })) };
      case 'sent': return { title: `Captain ${k.code}`, word: sent, keys: [] };
      case 'msgs': { const m = msgs[0]; return m ? { title: 'Message', small: 'From control', big: m.text, keys: [{ n: 1, text: m.a[0], look: 'go', at: [12, 218, m.a[1] ? 240 : 488, 88] }, ...(m.a[1] ? [{ n: 2, text: m.a[1], look: 'no', at: [260, 218, 240, 88] } as TermKey] : [])] } : { title: 'Messages', big: 'No new message. Enjoy it.', keys: [back] }; }
      case 'call': return { title: 'Radio', small: 'Control', big: 'Control is calling you', keys: [{ n: 1, text: 'Answer', look: 'go', at: [12, 150, 300, 150] }, { n: 2, text: 'Not now', look: 'no', at: [324, 150, 176, 150] }] };
      case 'line': return { title: 'The line', big: find?.text, keys: names().map((text, i) => ({ n: STOP + i, text, look: 'row', at: [i < 5 ? 10 : 260, 84 + (i % 5) * 46, 242, 41] })) };
      case 'seats': return { title: 'Your bus', small: find?.what, big: find?.text, plan: true, keys: Array.from({ length: ROWS * 4 }, (_, i) => ({ n: SEAT + i, text: '', look: 'seat', at: [90 + (i >> 2) * 50, [96, 139, 207, 250][i & 3], 43, 38] })) };
      case 'pay': { const c = change!; return { title: 'Change', big: `${c.name} ${dollars(c.fare)}. They give you ${dollars(c.paid)}.`, rows: [{ l: 'Give back', r: dollars(c.paid - c.fare), tone: 'warn' }, { l: 'In your hand', r: dollars(c.hand), tone: 'ok' }], keys: [...MONEY.map((m, i): TermKey => ({ n: COIN + i, text: m < 100 ? `${m}\u00A2` : `$${m / 100}`, look: i ? 'coin' : 'note', at: [14 + i * 99, 164, 88, 88] })), { n: 46, text: 'Start again', at: [12, 266, 240, 44] }] }; }
      case 'report': return { title: 'Report', small: 'To control', big: 'What is wrong on your bus?', keys: [...REPORTS.map((text, i) => ({ n: i + 1, text })), back] };
      case 'sign': return { title: 'Sign', small: 'The sign outside shows', big: k.sign === 'route' ? `${route().service} ${stopName(route().to)}` : signText(k.sign), keys: [...SIGNS.map((s, i) => ({ n: i + 1, text: signText(s), on: k.sign === s })), back] };
      case 'cabin': { const out = 27 + 6 * (1 - g.env.night) - g.env.rain * 3; return { title: 'Cabin', rows: [{ l: 'Saloon', r: `${desk.temp.toFixed(0)}°`, tone: desk.temp > 26.8 || desk.temp < 21.2 ? 'warn' : 'ok' }, { l: 'Aircon', r: LEVEL[desk.level] }, { l: 'Outside', r: `${out.toFixed(0)}°` }], keys: [...LEVEL.map((l, i): TermKey => ({ n: 11 + i, text: l.replace(/^./, (c) => c.toUpperCase()), on: desk.level === i, at: [6 + i * 126, 136, 118, 52] })), { n: 1, text: 'Say next stop' }, { n: 2, text: 'Say move in' }, { n: 3, text: 'Say hold tight' }, back] }; }
      case 'fares': return { title: 'Cash fares', small: 'One ticket for', rows: [{ l: 'Sold today', r: `${k.sold}, $${k.cash.toFixed(2)}` }], keys: [...FARES.map(([text, p], i) => ({ n: i + 1, text: `${text} $${p.toFixed(2)}` })), { n: 5, text: 'Print the list' }, back] };
      case 'trips': { const l = D.plan?.trips ?? [], at = clamp(scroll, 0, Math.max(0, l.length - 5)); return { title: 'Your day', rows: l.slice(at, at + 5).map((q, i) => { const n = at + i, L = q.left === undefined ? 0 : q.left - q.dep; return { l: `Trip ${n + 1}, ${hhmm(q.dep)} to ${hhmm(q.arr)}${q.last ? ', last bus' : q.rest ? ', then lunch' : ''}`, r: q.came !== undefined ? `back ${hhmm(q.came)}` : q.left !== undefined ? 'running' : '', tone: (q.came !== undefined && q.came > q.arr + TOLERANCE.late) || L > TOLERANCE.late ? 'warn' : 'ok' } as const; }), keys: l.length > 5 ? [{ n: 1, text: 'Earlier' }, { n: 2, text: 'Later' }, back] : [back] }; }
      case 'bye': { const c = D.totals, w = Object.values(c.work).reduce((s, x) => s + x[0], 0); return { title: 'End of the day', rows: [{ l: 'Stops left on time', r: `${c.onTime} of ${c.departures}` }, { l: 'Passengers', r: String(c.pax) }, { l: 'Driven', r: `${(c.metres / 1000).toFixed(1)} km` }, { l: 'Extra jobs done', r: String(w) }], keys: [{ n: 1, text: 'Log off' }] }; }
      default: { // the first page
        const L = D.late, m = Math.round(Math.abs(L ?? 0) / 60), r = S.route, stop = r ? stopName(g.world.stops[r.stops[Math.min(S.next, r.stops.length - 1)]].name) : '', gap = 7 + ((D.trip * 5 + 3) % 4), ahead = Math.max(1, Math.round(gap + (L ?? 0) / 60)), behind = Math.max(1, Math.round(gap + 1 - (L ?? 0) / 60));
        const keys: TermKey[] = [{ n: 1, text: 'Messages', badge: msgs.length || undefined }, { n: 2, text: 'Report' }, { n: 3, text: 'Sign' }, { n: 4, text: 'Cabin' }, { n: 5, text: 'Fares' }, { n: 6, text: 'Trips' }], todo = desk.jobs.find((j) => j.key);
        if (todo) keys.push({ n: 7, text: todo.text, look: 'card', at: [12, 156, 488, 42] });
        if (D.stage === 'trip' && r) return { title: `Captain ${k.code}`, service: r.service, when: m < 1 ? { text: 'ON TIME', tone: 'ok' } : { text: `${m} MIN ${L! > 0 ? 'LATE' : 'EARLY'}`, tone: L! > 0 ? (m > 5 ? 'bad' : 'warn') : 'info' }, small: todo ? undefined : 'Next stop', big: stop, rows: todo ? undefined : [{ l: `Bus ahead ${ahead} min`, r: `Bus behind ${behind} min` }], keys };
        return { title: `Captain ${k.code}`, service: route().service, when: { text: /^(runin|park|signoff)$/.test(D.stage ?? '') ? 'HOME TIME' : t ? `DEPARTS ${hhmm(t.dep)}` : '', tone: 'info' }, small: todo ? undefined : t?.last ? 'Next trip, the last bus' : 'Next trip', big: /^(runin|park|signoff)$/.test(D.stage ?? '') ? 'Back to the yard' : `Trip ${D.trip + 1} of ${D.plan?.trips.length ?? 1}`, keys };
      }
    }
  }
  function draw() {
    if ((!find && (page === 'seats' || page === 'line')) || (!change && page === 'pay')) page = 'home';
    const v = rows(), w = open ? want() : null; for (const q of v.keys) if (w?.sure && q.n === w.n && q.look !== 'card') q.hot = true;
    const view: TermView = { clock: hhmm(g.duty.clock), pax: g.pax.aboard, bell: g.pax.wantOff > 0, ...v }, s = JSON.stringify(view); if (s !== json) { json = s; self.view = view; self.rev++; }
  }

  // ---- what the keys do
  function answer(i: number) { const m = msgs[0]; if (!m || (i && !m.a[1])) return; msgs.shift(); const asked = desk.settle('msg'); tell('Sent'); if (asked && !m.call) desk.work('Messages answered', true); m.then?.(i); }
  function setSign(s: Sign) {
    if (s === k.sign) { tell('It says that already', 'info'); return; } k.sign = s; blind(); tell(`Sign: ${signText(s)}`); if (g.duty.stage !== 'trip' || !g.pax.aboard) return;
    if (s === 'off') desk.bus('auntie', 'Eh captain, the sign says off service. Then I sit here for what?'); else if (s === 'full' && g.pax.aboard < g.bus.spec.seats * 0.8) desk.bus('uncle', 'Bus full? I can lie down on five seats.');
  }
  function report(i: number) {
    const j = job('rep'); if (j?.path?.[1] === i + 1) { desk.settle('rep'); desk.work('Reports to control', true); tell('Report sent'); return; }
    tell('Report sent'); const true1 = (i === 0 && (g.duty.late ?? 0) > TOLERANCE.late) || (i === 1 && g.pax.aboard > g.bus.spec.seats * 0.9); desk.control(true1 ? COPY[i] : WHY[i]);
  }
  function ticket(i: number) {
    const j = job('cash'), [name, price] = FARES[i]; g.audio?.play('ticket_print'); if (j && j.path?.[1] !== i + 1) { tell(`${name} ticket printed`, 'warn'); desk.bus('auntie', i === 2 ? 'Senior? Excuse me, who is senior?' : 'Captain, that is the wrong ticket.'); desk.grumble(0.04, 'Wrong ticket'); return; }
    if (!j) { tell(`${name} ticket printed`, 'warn'); desk.control('Captain, who buys that ticket? The paper is not free.'); return; }
    const fare = Math.round(price * 100); change = { fare, name, paid: [100, 200, 500].find((p) => p > fare)!, hand: 0 }; page = 'pay';
  }
  /** Coins into the hand, until it is the right change. */
  function pay(n: number) {
    const c = change!, due = c.paid - c.fare; if (n === 46) { c.hand = 0; return; } c.hand += MONEY[n - COIN]; g.audio?.play('coins'); if (c.hand < due) return; if (c.hand > due) { c.hand = 0; g.audio?.play('term_no'); tell('Too much. Count again.', 'warn', 'pay'); return; }
    change = null; k.sold++; k.cash = Math.round(k.cash * 100 + c.fare) / 100; tell(`${c.name} ticket, change ${dollars(due)}`); desk.settle('cash'); desk.work('Tickets sold', true);
  }
  /** Something on the screen was clicked that had to be found there. */
  function found(n: number) { const f = find!; if (f.page === 'seats' && !f.ok(n)) { g.audio?.play('term_no'); tell('Not that seat. Count from the front.', 'warn', 'seats'); return; } find = null; f.then(n); }
  function look(f: Find, id: string, text: string, secs: number, miss: () => void) { if (find || !desk.add(id, 'Tab', text, secs, () => {}, () => { find = null; if (page === f.page || (page === 'sent' && sent.back === f.page)) page = 'home'; miss(); }, undefined, [7, f.right])) return false; find = f; if (open && (page === 'home' || page === 'sent')) { page = f.page; idle = 0; } return true; }
  function press(n: number) {
    if (!usable) return; if (!open) { self.open(); return; } if (page === 'sent') { if (!k.user) return; sent.t = 0; page = sent.back; } if (!rows().keys.some((q) => q.n === n)) return; idle = 0; beep(); self.taps++; self.last = n;
    if (Math.abs(g.bus.speed) > 6 && g.time - eyesAt > 150 && g.pax.aboard && g.random() < 0.25) { eyesAt = g.time; desk.bus(pick(['auntie', 'makcik', 'uncle']), pick(['Captain, road is in front, not in the screen.', 'You texting your wife? Drive first.'])); }
    if (page === 'login') { typed += n; if (typed.length < 4) return; if (typed === k.code) { k.user = true; typed = ''; tell(`Hello, captain ${k.code}`); g.audio?.play('term_msg'); } else { typed = ''; sent = { text: 'Unknown captain. Try once more.', tone: 'bad', t: 2.2, back: 'home' }; g.audio?.play('term_no'); } return; }
    if (page === 'bye') { k.user = false; tell('Good night, captain'); return; }
    if (page === 'call') { if (n === 1) { desk.settle('call'); tell('Listen', 'info'); } else { page = 'home'; desk.refuse(); } return; }
    if (page === 'pay') { pay(n); return; } if (page === 'seats' || page === 'line') { found(n); return; }
    if (n === 7) { const j = desk.jobs.find((q) => q.key), to = target(j?.path); if (to) page = to; else if (j) desk.act(j.id); return; }
    if (page === 'home') { page = PAGES[n]; scroll = Math.max(0, g.duty.trip - 2); return; } if (n === 6) { page = 'home'; return; }
    if (page === 'msgs') answer(n - 1); else if (page === 'report') report(n - 1); else if (page === 'sign') setSign(SIGNS[n - 1]); else if (page === 'fares') { if (n === 5) { self.listed = true; g.audio?.play('ticket_print'); tell('List printed'); } else ticket(n - 1); } else if (page === 'trips') scroll = clamp(scroll + (n === 1 ? -3 : 3), 0, Math.max(0, (g.duty.plan?.trips.length ?? 0) - 5));
    else if (page === 'cabin') { if (n > 10) desk.air(n - 11 - desk.level); else desk.announce(n === 1 ? 'next' : n === 2 ? 'move' : 'any'); }
  }

  // ---- what comes up
  /** Control writes and wants an answer. */
  function ask(m: Msg) { if (!desk.add('msg', 'Tab', 'Control wants an answer', 50, () => {}, () => { msgs = msgs.filter((x) => x !== m); desk.work('Messages answered', false); }, undefined, [1])) return false; msgs.unshift(m); g.audio?.play('term_msg'); if (open && (page === 'home' || page === 'sent')) { page = 'msgs'; idle = 0; } return true; }
  const trouble = (n: number, text: string, who: SpeakerKind, line: string) => { if (!desk.add('rep', 'Tab', text, 50, () => {}, () => { desk.work('Reports to control', false); desk.grumble(0.12, 'Nobody told control'); }, undefined, [2, n])) return false; desk.bus(who, line); return true; };
  const stopsLeft = () => (g.shift.route ? g.shift.route.stops.length - 1 - g.shift.next : 0);
  const happenings: Happening[] = [
    { control: true, id: 'road', w: 1, when: () => stopsLeft() > 1, go: () => ask({ text: pick(['One lane is closed further on. Somebody is looking for a pipe. Tell your passengers?', 'Event at the Bay tonight, many people on the road. Tell your passengers?']), a: ['Tell them', 'Noted'], then: (i) => { if (i) desk.control('Copy. Then you explain when they ask.'); else { desk.announce('late'); desk.work('Announcements', true); } } }) },
    { control: true, id: 'quiz', w: 0.9, when: () => true, go: () => { const q = QUIZ[quiz++ % QUIZ.length]; return ask({ text: q.q, a: q.a, then: (i) => desk.control(i === q.right ? q.yes : q.no) }); } },
    { control: true, id: 'meal', w: 2.5, when: () => !self.meal && !!g.duty.plan?.trips.some((t, i) => t.rest && i >= g.duty.trip), go: () => ask({ text: 'The canteen asks what you want for lunch.', a: ['Chicken rice', 'Mee rebus'], then: (i) => { self.meal = i ? 'Mee rebus' : 'Chicken rice'; desk.control(i ? 'Mee rebus. Mind the uniform.' : 'Chicken rice. Everybody says chicken rice.'); } }) },
    { control: true, id: 'extra', w: 0.7, when: () => true, go: () => ask({ text: 'Raju has a wedding on Sunday. Can you take his early duty?', a: ['Can', 'Sorry, cannot'], then: (i) => desk.control(i ? 'Never mind. I ask everybody, then I ask you again.' : 'You are an angel. He will bring you briyani.') }) },
    { id: 'spill', w: 1.4, when: () => !find && g.pax.aboard > 3, go: () => { if (!self.mark('Spilled kopi', 'Seats marked for the cleaner')) return false; desk.bus(pick(['student_f', 'office_f', 'auntie']), pick(['Captain, somebody\'s bubble tea is going for a walk back here.', 'Eh, this seat all wet! Kopi everywhere!'])); return true; } },
    { id: 'sick', w: 0.8, when: () => !find && g.pax.aboard > 3, go: () => { if (!self.mark('Sick uncle', 'Seats marked for the ambulance man')) return false; desk.bus(pick(['akka', 'nsf', 'makcik']), 'Captain, this uncle is not feeling well. He is a bit green.'); return true; } },
    { id: 'rowdy', w: 1, when: () => g.pax.aboard > 8, go: () => trouble(5, 'Trouble at the back: report it', pick(['auntie', 'office_m', 'anneh']), pick(['These two are fighting over one seat. Both are standing!', 'Boys at the back are doing pull-ups on the handrail, captain.'])) },
    { id: 'full', w: 2.4, when: () => g.pax.aboard > g.bus.spec.seats * 0.95, go: () => trouble(2, 'The bus is full: report it', 'office_m', 'Captain, no more space. I am standing on somebody.') },
  ];
  /** Waiting because control asked for it. True = done. */
  function held() { if (!hold) return true; if (!hold.from) return false; const left = HOLD - (g.time - hold.from); if (left > 0) { desk.name('hold', `Hold here, ${Math.ceil(left)} s to go`); return false; } hold = null; desk.work('Held for the bus ahead', true); return true; }
  /** What the sign should say. null = whatever. */
  function should(): Sign | null { const s = g.duty.stage; if (s === 'runin' || s === 'park') return 'off'; if (s !== 'trip' && s !== 'layover') return null; if (k.sign === 'full' && g.pax.aboard > g.bus.spec.seats * 0.8) return null; return now()?.last ? 'last' : 'route'; }
  function signs(dt: number) {
    signT -= dt; const s = should(); if (!s || k.sign === s || signT > 0 || job('sign')) return; const n = SIGNS.indexOf(s) + 1;
    desk.add('sign', 'Tab', `Change the sign to ${s === 'route' ? signText(s) : `"${signText(s)}"`}`, 70, () => {}, () => { signT = 60; desk.work('Signs', false); desk.grumble(0.1, 'Wrong sign on the bus'); }, () => { const w = should(); if (w === s && k.sign !== s) return false; if (k.sign === s) desk.work('Signs', true); return true; }, [3, n]);
  }
  const E = g.events, live = () => g.duty.on && g.duty.stage === 'trip';
  E.on('stop:arrive', () => { if (live() && hold && !hold.from) hold.from = g.time; });
  E.on('stop:depart', () => { if (!live() || !hold?.from) return; hold = null; desk.fail('hold'); desk.work('Held for the bus ahead', false); desk.control('I said hold. Now two buses come together, like twins.'); });
  E.on('pax:board', () => { if (!live() || g.time - cashAt < 200 || g.random() > 0.05) return; const kid = g.random() < 0.4; if (self.coins(kid ? 4 : 1), job('cash')) desk.bus('tourist', kid ? 'One child ticket, please. He is six. And a half!' : 'Hello! One adult, please. You take coins? I have so many.'); });

  const self: Terminal = {
    view: { title: '', clock: '', pax: 0, bell: false, keys: [] }, rev: 0, taps: 0, last: 0, meal: null, happenings, listed: false, ask,
    get ready() { return usable && (k.user || g.duty.stage === 'check'); }, ring() { if (open && k.user && !find && !change) { page = 'call'; idle = 0; } },
    where(then) { const S = g.shift, on = names(), at = Math.min(S.next + (S.done[S.next] ? 1 : 0), on.length - 1), same = (n: number) => on[n - STOP] === on[at]; return look({ page: 'line', text: 'Click on your next stop', right: STOP + at, ok: () => true, then: (n) => { const S = g.shift, l = names(), now = Math.min(S.next, l.length - 1), ok = same(n) || l[n - STOP] === l[now]; desk.settle('find'); tell('Sent'); then(ok); } }, 'find', 'Show control where you are', 40, () => { desk.work('Told control the place', false); desk.control('No answer. I ask the bus stops, one by one.'); }); },
    mark(what, work, then) { const seat = Math.floor(g.random() * ROWS * 4), c = seat & 3, text = `Row ${(seat >> 2) + 1}, ${c < 2 ? 'driver' : 'door'} side, ${c === 0 || c === 3 ? 'window' : 'aisle'}`; return look({ page: 'seats', what, text, right: SEAT + seat, ok: (n) => n === SEAT + seat, then: () => { desk.settle('find'); desk.work(work, true); tell('Seat marked'); then?.(); } }, 'find', `${what}: mark the seat`, 55, () => { desk.work(work, false); desk.grumble(0.1, 'Nobody looked after the seat'); }); },
    hold() { if (hold) return false; hold = { from: 0 }; if (desk.add('hold', '', 'Hold 20 seconds at the next stop', 420, () => {}, () => { hold = null; }, held)) return true; hold = null; return false; },
    get at() { return !open ? null : lean && inCab() ? 'cab' : 'pad'; }, get user() { return k.user; }, get code() { return k.code; }, get sign() { return k.sign; }, get holding() { return !!hold?.from; }, get want() { return want()?.n ?? null; },
    open(p) { if (!usable) return; if (!open) { beep(); lean = inCab(); } open = true; idle = 0; page = !k.user && g.duty.stage !== 'signoff' ? 'login' : p ?? (g.duty.stage === 'signoff' && k.user ? 'bye' : g.duty.stage === 'check' ? 'sign' : change ? 'pay' : ringing() ? 'call' : target(jobbed()?.path) ?? 'home'); }, // straight to what is wanted now
    close() { open = false; if (page !== 'login') page = 'home'; typed = ''; }, toggle() { if (open) self.close(); else self.open(); }, back() { if (!open) return; if (page === 'login' && typed) { typed = typed.slice(0, -1); beep(); } else if (page === 'home' || page === 'login' || page === 'bye') self.close(); else { page = 'home'; beep(); } }, press,
    logOff() { if (open && page === 'bye') return; self.open('bye'); page = 'bye'; }, note(text) { msgs.push({ text, a: ['OK', ''] }); if (msgs.length > 4) msgs.shift(); },
    coins(kind) { cashAt = g.time; desk.add('cash', 'Tab', `Cash fare: print ${kind === 1 ? 'an' : 'a'} ${FARES[kind - 1][0].toLowerCase()} ticket`, 45, () => {}, () => { change = null; if (page === 'pay' || (page === 'sent' && sent.back === 'pay')) page = 'home'; desk.work('Tickets sold', false); desk.grumble(0.06, 'Paid and got no ticket'); }, undefined, [5, kind]); },
    step(dt, can) {
      usable = can; if (!can && open) self.close(); if (!inCab()) lean = false; if (open && page === 'home' && k.user && g.duty.stage === 'signoff') page = 'bye'; if (sent.t > 0 && (sent.t -= dt) <= 0 && page === 'sent') { page = sent.back; if (!k.user || (g.duty.stage === 'check' && k.sign === 'route')) self.close(); else if (!jobbed() && page === 'home' && g.duty.stage !== 'check') idle = Math.max(idle, IDLE - 3); }
      if (open && g.duty.stage !== 'check' && g.duty.stage !== 'signoff' && (idle += dt) > IDLE) self.close(); if (page === 'call' && !ringing()) page = 'home'; if ((viewT -= dt) <= 0) { viewT = 0.05; draw(); }
    },
    think(dt, trip, late) { // a queue that does not move is worth a word to control
      if (!trip) { hold = null; find = null; change = null; } signs(dt); slow = trip && Math.abs(g.bus.speed) < 2 && g.bus.doorF < 0.05 ? slow + dt : Math.max(0, slow - dt * 0.4); if (slow > 35 && late > 150) { slow = -240; trouble(1, 'Nothing moves: report the jam', 'office_m', 'Is there a jam, or are you admiring the view?'); }
    },
    start(kept, signedOn) { self.stop(); k = kept ? { ...kept } : { code: String(1000 + Math.floor(g.random() * 9000)), user: false, sign: 'off', sold: 0, cash: 0 }; if (signedOn) { k.user = true; if (!kept) k.sign = 'route'; } page = k.user ? 'home' : 'login'; self.meal = null; blind(); if (!k.user) self.note(`Good ${g.env.hour < 12 ? 'morning' : g.env.hour < 18 ? 'afternoon' : 'evening'}, captain. ${g.env.rain > 0.1 ? 'Rain today. Brake early, smile anyway.' : 'Dry roads today. No excuse.'}`); },
    keep: () => ({ ...k }), stop() { open = false; typed = ''; msgs = []; sent.t = 0; sent.back = 'home'; find = change = null; self.listed = false; signT = 0; hold = null; slow = 0; cashAt = eyesAt = -999; page = 'login'; json = ''; },
  };
  return self;
}
