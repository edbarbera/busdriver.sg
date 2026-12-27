// The captain's terminal beside the wheel: sign on with a number, answer control, report what goes wrong, change the sign, the aircon and the announcements, sell a ticket, look at the day's trips.
// A few pages with at most six keys each. What has to be done on it comes as one of the small jobs of tasks.ts, with the way through the keys in DutyJob.path.
import type { SpeakerKind } from '../../core/types';
import { clamp } from '../../core/shared';
import type { TermKey, TermView, Tone } from '../../actors/cockpit/console';
import { stopName } from '../../ui/dom';
import type { Game } from '../api';
import type { DutyJob, DutyTerm } from './api';
import { dutyRoute } from './api';
import { hhmm } from './timetable';

export type Sign = 'route' | 'off' | 'last' | 'full';
type Page = 'login' | 'home' | 'msgs' | 'report' | 'sign' | 'cabin' | 'fares' | 'trips' | 'bye' | 'sent';
/** From control, with two answers. An empty second one: there is only 'OK'. */
interface Msg { text: string; a: readonly [string, string]; then?(i: number): void }
export interface TermKept { code: string; user: boolean; sign: Sign; sold: number; cash: number }
/** What can come up during a trip: how likely, and when it makes sense. go() = false: not now. */
export interface Happening { id: string; w: number; when(): boolean; go(): boolean }
/** What the terminal needs from tasks.ts. */
export interface Desk {
  readonly jobs: readonly DutyJob[]; add(id: string, key: string, text: string, secs: number, ok: () => void, miss: () => void, over?: () => boolean, path?: readonly number[]): boolean; /** Done: away with it. false = there was no such job. */ settle(id: string): boolean; /** Away with it, not done. */ fail(id: string): void; name(id: string, text: string): void;
  /** Control says this on the radio in a moment. */ control(line: string): void; bus(who: SpeakerKind, line: string): void; announce(kind: 'move' | 'any' | 'late' | 'next'): void; work(name: string, ok: boolean): void; grumble(n: number, why: string): void;
  readonly level: number; readonly temp: number; air(by: 1 | -1): void;
}
export interface Terminal extends DutyTerm {
  /** Somebody has signed on at it. */ readonly user: boolean; readonly code: string; readonly sign: Sign; /** The bus is waiting at a stop because control asked for it. */ readonly holding: boolean; readonly happenings: readonly Happening[]; /** What the captain wants for lunch, once control has asked. */ meal: string | null;
  open(page?: Page): void; close(): void; logOff(): void; /** Somebody pays with coins: 1 adult, 2 student, 3 senior, 4 child. */ coins(kind: number): void; /** Something to read, no hurry. */ note(text: string): void;
  /** Off trips and on them, every step while the day runs. */ step(dt: number, usable: boolean): void; /** Jobs that come from the terminal itself. */ think(dt: number, trip: boolean, late: number): void; start(kept: TermKept | undefined, signedOn: boolean): void; keep(): TermKept; stop(): void;
}
const PAGES: Record<number, Page> = { 1: 'msgs', 2: 'report', 3: 'sign', 4: 'cabin', 5: 'fares', 6: 'trips' };
const SIGNS: Sign[] = ['route', 'off', 'last', 'full'], HOLD = 20, IDLE = 14, LEVEL = ['off', 'low', 'medium', 'high'];
const FARES = [['Adult', 2.4], ['Student', 1.1], ['Senior', 1.3], ['Child', 0.5]] as const;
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

export function createTerminal(g: Game, desk: Desk): Terminal {
  let page: Page = 'login', open = false, idle = 0, typed = '', msgs: Msg[] = [], sent = { text: '', tone: 'ok' as Tone, t: 0 }, signT = 0, hold: null | { from: number } = null, cashAt = -999, eyesAt = -999, scroll = 0, quiz = 0, json = '', slow = 0, viewT = 0, usable = false;
  let k: TermKept = { code: '0000', user: false, sign: 'off', sold: 0, cash: 0 };
  const pick = <T>(l: readonly T[]) => l[Math.floor(g.random() * l.length)], beep = () => g.audio?.play('term_beep'), route = () => dutyRoute(g), job = (id: string) => desk.jobs.find((j) => j.id === id), jobbed = () => desk.jobs.find((j) => j.key === 'Tab' && j.path), now = () => g.duty.plan?.trips[g.duty.trip];
  const signText = (s: Sign) => (s === 'route' ? route().service : s === 'off' ? 'Off service' : s === 'last' ? 'Last bus' : 'Bus full');
  const blind = () => g.bus.model.setBlind(k.sign === 'off' ? '' : route().service, k.sign === 'route' ? stopName(route().to) : signText(k.sign));
  /** A word on the screen for a moment, then the first page again. */
  const tell = (text: string, tone: Tone = 'ok') => { sent = { text, tone, t: 1.5 }; page = 'sent'; };
  /** The key that helps now, by the way through the keys that comes with the job. */
  function want(): { n: number; sure: boolean } | null {
    if (page === 'login') return { n: +k.code[typed.length], sure: true }; if (page === 'bye') return { n: 1, sure: true }; if (page === 'sent') return null;
    const path = g.duty.stage === 'check' ? [3, 1] : jobbed()?.path; if (!path) return null; if (page === 'home') return { n: path[0], sure: true }; if (page !== PAGES[path[0]]) return { n: 6, sure: true }; return { n: path[1] ?? 1, sure: path[1] !== undefined };
  }

  // ---- the pages
  function rows(): Pick<TermView, 'title' | 'small' | 'big' | 'rows' | 'typed' | 'service' | 'when' | 'word'> & { keys: TermKey[] } {
    const D = g.duty, S = g.shift, back: TermKey = { n: 6, text: 'Back' }, t = now();
    switch (page) {
      case 'login': return { title: 'Sign on', small: `Your captain number is ${k.code}`, big: sent.t > 0 ? sent.text : undefined, typed: { text: typed, of: 4 }, keys: [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => ({ n, text: String(n) })) };
      case 'sent': return { title: `Captain ${k.code}`, word: sent, keys: [] };
      case 'msgs': { const m = msgs[0]; return m ? { title: 'Message', small: 'From control', big: m.text, keys: [{ n: 1, text: m.a[0] }, ...(m.a[1] ? [{ n: 2, text: m.a[1] }] : []), back] } : { title: 'Messages', big: 'No new message. Enjoy it.', keys: [back] }; }
      case 'report': return { title: 'Report', small: 'To control', big: 'What is wrong on your bus?', keys: [...REPORTS.map((text, i) => ({ n: i + 1, text })), back] };
      case 'sign': return { title: 'Sign', small: 'The sign outside shows', big: k.sign === 'route' ? `${route().service} ${stopName(route().to)}` : signText(k.sign), keys: [...SIGNS.map((s, i) => ({ n: i + 1, text: signText(s), on: k.sign === s })), back] };
      case 'cabin': { const out = 27 + 6 * (1 - g.env.night) - g.env.rain * 3; return { title: 'Cabin', rows: [{ l: 'Saloon', r: `${desk.temp.toFixed(0)}°`, tone: desk.temp > 26.8 || desk.temp < 21.2 ? 'warn' : 'ok' }, { l: 'Aircon', r: LEVEL[desk.level] }, { l: 'Outside', r: `${out.toFixed(0)}°` }], keys: [{ n: 1, text: 'Cooler' }, { n: 2, text: 'Warmer' }, { n: 3, text: 'Say next stop' }, { n: 4, text: 'Say move in' }, { n: 5, text: 'Say hold tight' }, back] }; }
      case 'fares': return { title: 'Cash fares', small: 'One ticket for', rows: [{ l: 'Sold today', r: `${k.sold}, $${k.cash.toFixed(2)}` }], keys: [...FARES.map(([text, p], i) => ({ n: i + 1, text: `${text} $${p.toFixed(2)}` })), back] };
      case 'trips': { const l = D.plan?.trips ?? [], at = clamp(scroll, 0, Math.max(0, l.length - 5)); return { title: 'Your day', rows: l.slice(at, at + 5).map((q, i) => { const n = at + i, L = q.left === undefined ? 0 : q.left - q.dep; return { l: `Trip ${n + 1}, ${hhmm(q.dep)} to ${hhmm(q.arr)}${q.last ? ', last bus' : q.rest ? ', then lunch' : ''}`, r: q.came !== undefined ? `back ${hhmm(q.came)}` : q.left !== undefined ? 'running' : '', tone: q.came !== undefined && q.came > q.arr + 180 ? 'warn' : L > 180 ? 'warn' : 'ok' } as const; }), keys: l.length > 5 ? [{ n: 1, text: 'Earlier' }, { n: 2, text: 'Later' }, back] : [back] }; }
      case 'bye': { const c = D.totals, w = Object.values(c.work).reduce((s, x) => s + x[0], 0); return { title: 'End of the day', rows: [{ l: 'Stops left on time', r: `${c.onTime} of ${c.departures}` }, { l: 'Passengers', r: String(c.pax) }, { l: 'Driven', r: `${(c.metres / 1000).toFixed(1)} km` }, { l: 'Extra jobs done', r: String(w) }], keys: [{ n: 1, text: 'Log off' }] }; }
      default: { // the first page
        const L = D.late, m = Math.round(Math.abs(L ?? 0) / 60), r = S.route, stop = r ? stopName(g.world.stops[r.stops[Math.min(S.next, r.stops.length - 1)]].name) : '', gap = 7 + ((D.trip * 5 + 3) % 4), ahead = Math.max(1, Math.round(gap + (L ?? 0) / 60)), behind = Math.max(1, Math.round(gap + 1 - (L ?? 0) / 60));
        const keys: TermKey[] = [{ n: 1, text: 'Messages', badge: msgs.length || undefined }, { n: 2, text: 'Report' }, { n: 3, text: 'Sign' }, { n: 4, text: 'Cabin' }, { n: 5, text: 'Fares' }, { n: 6, text: 'Trips' }];
        if (D.stage === 'trip' && r) return { title: `Captain ${k.code}`, service: r.service, when: m < 1 ? { text: 'ON TIME', tone: 'ok' } : { text: `${m} MIN ${L! > 0 ? 'LATE' : 'EARLY'}`, tone: L! > 0 ? (m > 2 ? 'bad' : 'warn') : 'info' }, small: 'Next stop', big: stop, rows: [{ l: `Bus ahead ${ahead} min`, r: `Bus behind ${behind} min` }], keys };
        return { title: `Captain ${k.code}`, service: route().service, when: { text: /^(runin|park|signoff)$/.test(D.stage ?? '') ? 'HOME TIME' : t ? `DEPARTS ${hhmm(t.dep)}` : '', tone: 'info' }, small: t?.last ? 'Next trip, the last bus' : 'Next trip', big: /^(runin|park|signoff)$/.test(D.stage ?? '') ? 'Back to the yard' : `Trip ${D.trip + 1} of ${D.plan?.trips.length ?? 1}`, keys };
      }
    }
  }
  function draw() {
    const v = rows(), w = open ? want() : null; for (const q of v.keys) if (w?.sure && q.n === w.n) q.hot = true;
    const view: TermView = { clock: hhmm(g.duty.clock), pax: g.pax.aboard, bell: g.pax.wantOff > 0, ...v }, s = JSON.stringify(view); if (s !== json) { json = s; self.view = view; self.rev++; }
  }

  // ---- what the keys do
  function answer(i: number) { const m = msgs[0]; if (!m || (i && !m.a[1])) return; msgs.shift(); const asked = desk.settle('msg'); tell('Sent'); if (asked) desk.work('Messages answered', true); m.then?.(i); }
  function setSign(s: Sign) {
    if (s === k.sign) { tell('It says that already', 'info'); return; } k.sign = s; blind(); tell(`Sign: ${signText(s)}`); if (g.duty.stage !== 'trip' || !g.pax.aboard) return;
    if (s === 'off') desk.bus('auntie', 'Eh captain, the sign says off service. Then I sit here for what?'); else if (s === 'full' && g.pax.aboard < g.bus.spec.seats * 0.8) desk.bus('uncle', 'Bus full? I can lie down on five seats.');
  }
  function report(i: number) {
    const j = job('rep'); if (j?.path?.[1] === i + 1) { desk.settle('rep'); desk.work('Reports to control', true); tell('Report sent'); desk.control(COPY[i]); return; }
    tell('Report sent'); const true1 = (i === 0 && (g.duty.late ?? 0) > 150) || (i === 1 && g.pax.aboard > g.bus.spec.seats * 0.9); desk.control(true1 ? COPY[i] : WHY[i]);
  }
  function ticket(i: number) {
    const j = job('cash'), [name, price] = FARES[i]; g.audio?.play('ticket_print'); if (j && j.path?.[1] !== i + 1) { tell(`${name} ticket printed`, 'warn'); desk.bus('auntie', i === 2 ? 'Senior? Excuse me, who is senior?' : 'Captain, that is the wrong ticket.'); desk.grumble(0.04, 'Wrong ticket'); return; }
    k.sold++; k.cash = Math.round((k.cash + price) * 100) / 100; tell(`${name} ticket, $${price.toFixed(2)}`); if (j) { desk.settle('cash'); desk.work('Tickets sold', true); g.audio?.play('coins'); } else desk.control('Captain, who buys that ticket? The paper is not free.');
  }
  function press(n: number) {
    if (!usable) return; if (!open) { self.open(); return; } if (page === 'sent') { if (!k.user) return; sent.t = 0; page = 'home'; } if (!rows().keys.some((q) => q.n === n)) return; idle = 0; beep(); self.taps++; self.last = n;
    if (Math.abs(g.bus.speed) > 6 && g.time - eyesAt > 150 && g.pax.aboard && g.random() < 0.25) { eyesAt = g.time; desk.bus(pick(['auntie', 'makcik', 'uncle']), pick(['Captain, road is in front, not in the screen.', 'You texting your wife? Drive first.'])); }
    if (page === 'login') { typed += n; if (typed.length < 4) return; if (typed === k.code) { k.user = true; typed = ''; tell(`Hello, captain ${k.code}`); g.audio?.play('term_msg'); } else { typed = ''; sent = { text: 'Unknown captain. Try once more.', tone: 'bad', t: 2.2 }; g.audio?.play('term_no'); } return; }
    if (page === 'bye') { k.user = false; tell('Good night, captain'); return; }
    if (page === 'home') { page = PAGES[n]; scroll = Math.max(0, g.duty.trip - 2); return; } if (n === 6) { page = 'home'; return; }
    if (page === 'msgs') answer(n - 1); else if (page === 'report') report(n - 1); else if (page === 'sign') setSign(SIGNS[n - 1]); else if (page === 'fares') ticket(n - 1); else if (page === 'trips') scroll = clamp(scroll + (n === 1 ? -3 : 3), 0, Math.max(0, (g.duty.plan?.trips.length ?? 0) - 5));
    else if (page === 'cabin') { if (n < 3) desk.air(n === 1 ? 1 : -1); else desk.announce(n === 3 ? 'next' : n === 4 ? 'move' : 'any'); }
  }

  // ---- what comes up
  /** Control writes and wants an answer. */
  function ask(m: Msg) { if (!desk.add('msg', 'Tab', 'Control has written to you: read it', 50, () => {}, () => { msgs = msgs.filter((x) => x !== m); desk.work('Messages answered', false); desk.control('Captain, I wrote to you. The screen is not a night light.'); }, undefined, [1])) return false; msgs.unshift(m); g.audio?.play('term_msg'); return true; }
  const trouble = (n: number, text: string, who: SpeakerKind, line: string) => { if (!desk.add('rep', 'Tab', text, 50, () => {}, () => { desk.work('Reports to control', false); desk.grumble(0.12, 'Nobody told control'); }, undefined, [2, n])) return false; desk.bus(who, line); return true; };
  const stopsLeft = () => (g.shift.route ? g.shift.route.stops.length - 1 - g.shift.next : 0);
  const happenings: Happening[] = [
    { id: 'hold', w: 1.6, when: () => !hold && stopsLeft() > 3 && (g.duty.late ?? 99) < 100, go: () => ask({ text: 'You are too close to the bus ahead. Hold 20 seconds at the next stop?', a: ['Can, I hold', 'Cannot'], then: (i) => { if (i) { desk.control('Cannot, cannot. Then you two go hand in hand.'); return; } hold = { from: 0 }; if (!desk.add('hold', '', 'Hold 20 seconds at the next stop', 420, () => {}, () => { hold = null; }, held)) hold = null; } }) },
    { id: 'road', w: 1, when: () => stopsLeft() > 1, go: () => ask({ text: pick(['One lane is closed further on. Somebody is looking for a pipe. Tell your passengers?', 'Event at the Bay tonight, many people on the road. Tell your passengers?']), a: ['Tell them', 'Noted'], then: (i) => { if (i) desk.control('Copy. Then you explain when they ask.'); else { desk.announce('late'); desk.work('Announcements', true); } } }) },
    { id: 'quiz', w: 0.9, when: () => true, go: () => { const q = QUIZ[quiz++ % QUIZ.length]; return ask({ text: q.q, a: q.a, then: (i) => desk.control(i === q.right ? q.yes : q.no) }); } },
    { id: 'meal', w: 2.5, when: () => !self.meal && !!g.duty.plan?.trips.some((t, i) => t.rest && i >= g.duty.trip), go: () => ask({ text: 'The canteen asks what you want for lunch.', a: ['Chicken rice', 'Mee rebus'], then: (i) => { self.meal = i ? 'Mee rebus' : 'Chicken rice'; desk.control(i ? 'Mee rebus. Mind the uniform.' : 'Chicken rice. Everybody says chicken rice.'); } }) },
    { id: 'extra', w: 0.7, when: () => true, go: () => ask({ text: 'Raju has a wedding on Sunday. Can you take his early duty?', a: ['Can', 'Sorry, cannot'], then: (i) => desk.control(i ? 'Never mind. I ask everybody, then I ask you again.' : 'You are an angel. He will bring you briyani.') }) },
    { id: 'spill', w: 1.4, when: () => g.pax.aboard > 5, go: () => trouble(3, 'Something is spilled: report it', pick(['student_f', 'office_f', 'auntie']), pick(['Captain, somebody\'s bubble tea is going for a walk back here.', 'Eh, floor all wet! Kopi everywhere!'])) },
    { id: 'sick', w: 0.8, when: () => g.pax.aboard > 5, go: () => trouble(4, 'Somebody feels sick: report it', pick(['akka', 'nsf', 'makcik']), 'Captain, this uncle is not feeling well. He is a bit green.') },
    { id: 'rowdy', w: 1, when: () => g.pax.aboard > 8, go: () => trouble(5, 'Trouble at the back: report it', pick(['auntie', 'office_m', 'anneh']), pick(['These two are fighting over one seat. Both are standing!', 'Boys at the back are doing pull-ups on the handrail, captain.'])) },
    { id: 'full', w: 2.4, when: () => g.pax.aboard > g.bus.spec.seats * 0.95, go: () => trouble(2, 'The bus is full: report it', 'office_m', 'Captain, no more space. I am standing on somebody.') },
  ];
  /** Waiting because control asked for it. True = done. */
  function held() { if (!hold) return true; if (!hold.from) return false; const left = HOLD - (g.time - hold.from); if (left > 0) { desk.name('hold', `Hold here, ${Math.ceil(left)} s to go`); return false; } hold = null; desk.work('Held for the bus ahead', true); desk.control('Thank you, captain. Now you may go.'); return true; }
  /** What the sign should say. null = whatever. */
  function should(): Sign | null { const s = g.duty.stage; if (s === 'runin' || s === 'park') return 'off'; if (s !== 'trip' && s !== 'layover') return null; if (k.sign === 'full' && g.pax.aboard > g.bus.spec.seats * 0.8) return null; return now()?.last ? 'last' : 'route'; }
  function signs(dt: number) {
    signT -= dt; const s = should(); if (!s || k.sign === s || signT > 0 || job('sign')) return; const n = SIGNS.indexOf(s) + 1;
    desk.add('sign', 'Tab', `Change the sign to ${s === 'route' ? signText(s) : `"${signText(s)}"`}`, 70, () => {}, () => { signT = 60; desk.work('Signs', false); desk.grumble(0.1, 'Wrong sign on the bus'); desk.control(`Captain, your sign still says ${signText(k.sign).toLowerCase()}. People are asking me.`); }, () => { const w = should(); if (w === s && k.sign !== s) return false; if (k.sign === s) desk.work('Signs', true); return true; }, [3, n]);
  }
  const E = g.events, live = () => g.duty.on && g.duty.stage === 'trip';
  E.on('stop:arrive', () => { if (live() && hold && !hold.from) hold.from = g.time; });
  E.on('stop:depart', () => { if (!live() || !hold?.from) return; hold = null; desk.fail('hold'); desk.work('Held for the bus ahead', false); desk.control('I said hold. Now two buses come together, like twins.'); });
  E.on('pax:board', () => { if (!live() || g.time - cashAt < 200 || g.random() > 0.05) return; const kid = g.random() < 0.4; if (self.coins(kid ? 4 : 1), job('cash')) desk.bus('tourist', kid ? 'One child ticket, please. He is six. And a half!' : 'Hello! One adult, please. You take coins? I have so many.'); });

  const self: Terminal = {
    view: { title: '', clock: '', pax: 0, bell: false, keys: [] }, rev: 0, taps: 0, last: 0, meal: null, happenings,
    get at() { return !open ? null : g.view === 'cockpit' && Math.abs(g.bus.speed) < 0.5 ? 'cab' : 'pad'; }, get user() { return k.user; }, get code() { return k.code; }, get sign() { return k.sign; }, get holding() { return !!hold?.from; }, get want() { return want()?.n ?? null; },
    open(p) { if (!usable) return; if (!open) beep(); open = true; idle = 0; page = !k.user && g.duty.stage !== 'signoff' ? 'login' : p ?? (g.duty.stage === 'check' ? 'sign' : PAGES[jobbed()?.path?.[0] ?? 0] ?? 'home'); }, // straight to what is wanted now
    close() { open = false; if (page !== 'login') page = 'home'; typed = ''; }, toggle() { if (open) self.close(); else self.open(); }, back() { if (!open) return; if (page === 'login' && typed) { typed = typed.slice(0, -1); beep(); } else if (page === 'home' || page === 'login' || page === 'bye') self.close(); else { page = 'home'; beep(); } }, press,
    logOff() { if (open && page === 'bye') return; self.open('bye'); page = 'bye'; }, note(text) { msgs.push({ text, a: ['OK', ''] }); if (msgs.length > 4) msgs.shift(); },
    coins(kind) { cashAt = g.time; desk.add('cash', 'Tab', `Cash fare: print ${kind === 1 ? 'an' : 'a'} ${FARES[kind - 1][0].toLowerCase()} ticket`, 45, () => {}, () => { desk.work('Tickets sold', false); desk.grumble(0.06, 'Paid and got no ticket'); }, undefined, [5, kind]); },
    step(dt, can) {
      usable = can; if (!can && open) self.close(); if (sent.t > 0 && (sent.t -= dt) <= 0 && page === 'sent') { page = 'home'; if (!k.user || (g.duty.stage === 'check' && k.sign === 'route')) self.close(); else if (!jobbed() && g.duty.stage !== 'check') idle = Math.max(idle, IDLE - 3); }
      if (open && g.duty.stage !== 'check' && g.duty.stage !== 'signoff' && (idle += dt) > IDLE) self.close(); if ((viewT -= dt) <= 0) { viewT = 0.05; draw(); }
    },
    think(dt, trip, late) { // a queue that does not move is worth a word to control
      if (!trip) hold = null; signs(dt); slow = trip && Math.abs(g.bus.speed) < 2 && g.bus.doorF < 0.05 ? slow + dt : Math.max(0, slow - dt * 0.4); if (slow > 45 && late > 90) { slow = -240; trouble(1, 'Nothing moves: report the jam', 'office_m', 'Is there a jam, or are you admiring the view?'); }
    },
    start(kept, signedOn) { self.stop(); k = kept ? { ...kept } : { code: String(1000 + Math.floor(g.random() * 9000)), user: false, sign: 'off', sold: 0, cash: 0 }; if (signedOn) { k.user = true; if (!kept) k.sign = 'route'; } page = k.user ? 'home' : 'login'; self.meal = null; blind(); if (!k.user) self.note(`Good ${g.env.hour < 12 ? 'morning' : g.env.hour < 18 ? 'afternoon' : 'evening'}, captain. ${g.env.rain > 0.1 ? 'Rain today. Brake early, smile anyway.' : 'Dry roads today. No excuse.'}`); },
    keep: () => ({ ...k }), stop() { open = false; typed = ''; msgs = []; sent.t = 0; signT = 0; hold = null; slow = 0; cashAt = eyesAt = -999; page = 'login'; json = ''; },
  };
  return self;
}
