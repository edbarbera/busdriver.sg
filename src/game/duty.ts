// Duty mode: one captain's day on service 121, from the desk of the yard and back to it. This runs the day and owns the clock; shift.ts drives each trip, main.ts shows the report.
import * as THREE from 'three';
import type { Game, Objective } from './api';
import { dutyRoute, type Duty, type DutyHud, type DutyJob, type DutyKind, type DutyPlan, type DutyReport, type DutyStage, type DutyTotals, type Spot, type Yard } from './duty/api';
import { createCheck, type Fault } from './duty/check';
import { createCount } from './duty/count';
import { createSaloon } from './duty/saloon';
import { createTasks, type TasksKept } from './duty/tasks';
import { dutyLoops } from './duty/loops';
import { FLY, PACE, READY, hhmm, loopOf, payFor, planDuty, type Loop } from './duty/timetable';
import { createWay } from './duty/way';
import { createYard } from './duty/yard';
import type { FootMore } from './foot';
import { floor, type P2 } from './foot/util';
import { toWorld } from '../world/yard/plan';
import { STEP, timetable } from './shift';
import { createTrack } from './track';

/** Back at the bus this long before the departure when the meal is over. */ const BACK = 10 * 60;
const SALOON: DutyJob = { id: 'saloon', key: 'E', text: 'Look through the saloon', left: 0, of: 0 };
/** Metres between two ends that should be one place. More, and the bus is taken there behind a black screen: 121 is a loop beside the yard, the stand-in 106 is not. */ const AWAY = 400;
/** What start() needs to go on from here. s belongs to shift.ts. */
interface Kept { v: 2; route: string; kind: DutyKind; stage: DutyStage; trip: number; clock: number; signedOn: number; plan: DutyPlan; totals: DutyTotals; checked: number; leg: number; bus: Spot; me: Spot | null; s: unknown; /** Everything beside the driving. */ day?: { faults: Fault[]; found: string[]; saw: boolean; tasks: TasksKept } }

export function createDuty(g: Game): Duty {
  const yard: Yard = createYard(g), blankHud: DutyHud = { stage: 'signon', clock: 0, line: '', due: null, trip: 0, trips: 0, skip: null, jobs: [] }, hud: DutyHud = { ...blankHud }, use = { key: 'E', text: '', act() {} };
  let on = false, busy = false /* being put somewhere: black screen, the clock stands */, run = 0 /* start() that was overtaken by another one stops here */, stage: DutyStage | null = null, plan: DutyPlan | null = null, trip = 0, clock = 0, signedOn = 0, kind: DutyKind = 'short', pace = PACE; const loops = new Map<string, Loop>();
  let leg = 0, over = false /* everybody is off */, tidy = 0 /* seconds until the finished trip is cleared away */, away = 0 /* metres driven since the stage began */, odo = 0, ate = false, prompt: Duty['prompt'] = null, dest: Spot | null = null, lit = '', mine: Objective | null = null;
  let asked = '' /* the check on the terminal that it has been opened for */, push = 0 /* pedals, while they are legs */, wait = 0 /* seconds until the next step of the same stage */, held = 0, saw = true /* the saloon was looked through since the last trip */, wiped = false, drank = false, found: string[] = [] /* lost property not handed in yet */, spot: P2 | null = null, sat = false /* in the driver's seat for the six things in the cab, whatever the camera was before */;
  const count = createCount(g, () => on, () => on && stage === 'trip'), note = (l: string) => count.t.notes.push(l), done = (name: string, ok = true) => count.work(name, ok), check = createCheck(g, { work: () => done('Checks before leaving'), fixed(_, name) { clock += 180; note(`${name}: found and fixed before leaving`); g.audio?.play('tyre_kick'); g.hud.toast('Workshop has fixed it', 'Three minutes, and a story about their son', 'good'); }, left(_, name) { note(`${name}: found, and left like that`); } });
  const tasks = createTasks(g, () => count, () => on), saloon = createSaloon(g, {
    found(what) { found.push(what); done('Lost property'); g.hud.toast(what.replace(/^./, (c) => c.toUpperCase()), 'Hand it in at the desk later', 'good'); if (tasks.lost === what) { tasks.lost = null; tell(`You found the ${what}? Wah. They will cry. Again.`); } }, swept() { done('Saloon swept'); }, woken() { done('Sleeping passengers woken'); },
    end(left) { saw = true; done('Saloon looked through'); if (left.includes('sleeper')) { done('Sleeping passengers woken', false); g.law.add(0.2, 'Somebody was still asleep in the bus'); } for (const l of left) if (l === 'litter') done('Saloon swept', false); else if (l !== 'sleeper') done('Lost property', false); g.hud.toast(left.length ? 'You walked past something' : 'Saloon is clear', left.length ? 'The cleaner will write a poem about you' : 'Nobody and nothing left behind', left.length ? 'bad' : 'good'); if (stage === 'signoff') leg = 3; },
  }), road = createWay(g, yard), aim = { at: null as P2 | null };
  const now = () => plan!.trips[trip], route = () => dutyLoops(g)[plan ? now().loop : 0], onFoot = () => g.view === 'walk', far = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.z - b.z), stood = () => Math.abs(g.bus.speed) < 0.3;
  tasks.found = (what) => { found.push(what); g.hud.toast(what.replace(/^./, (c) => c.toUpperCase()), 'Hand it in at the desk later', 'good'); };
  const boxOf = (id: number): P2 => { const s = g.world.stops[id]; return { x: s.bx, z: s.bz }; }, firstStop = () => boxOf(route().stops[0]), lastStop = () => boxOf(route().stops[route().stops.length - 1]);

  // ---- the timetable of the line, from the same driving time that shift.ts plans with
  function line(r = route()): Loop { let l = loops.get(r.id); if (!l) { const t = createTrack(g.world, r); loops.set(r.id, (l = loopOf(timetable(t), STEP, r.stopS, t.lights.map((x) => x.s)))); } return l; }
  const runs = () => dutyLoops(g).map((r) => line(r).total);
  /** How fast the clock runs. Waiting flies by; before the first trip the clock holds back, so that nobody who still looks for the wiper key has missed the bus. */
  function rate(): number {
    const left = now().dep - READY - clock; if (stage === 'signon' || stage === 'check' || stage === 'runout') return PACE * Math.min(1, Math.max(0, left / 600));
    return left > 0 && !saloon.on && (stage === 'layover' || (stage === 'break' && ate)) ? pace : PACE;
  }
  /** Seconds behind the timetable, where the bus is now. With the doors open: against the time it should leave. */
  function late(): number | null {
    const S = g.shift; if (!on || stage !== 'trip' || !S.route || !plan) return null; const L = line(), i = S.next, last = i >= S.route.stops.length - 1, serving = !!S.done[i];
    return clock - now().dep - (i === 0 ? 0 : serving ? (last ? L.arrive(i) : L.leave(i)) : L.at(Math.min(S.along, S.route.stopS[i])));
  }

  // ---- what to do, in one line, with a light over the place
  function objective(o: Objective | null) { const w = g.objective; mine = o; if (w?.text === o?.text && w?.sub === o?.sub && w?.x === o?.x && w?.z === o?.z) return; g.objective = o; g.events.emit('objective', o ?? { text: '' }); }
  function mark(p: P2 | null, box?: Spot) {
    const near = !p || far(p, { x: g.px, z: g.pz }) < (box ? 25 : 4), k = p ? `${p.x.toFixed(1)},${p.z.toFixed(1)},${!!box},${near}` : ''; if (k === lit) return; lit = k; const P = g.stream.props; P.dropChunk('duty:beacon'); P.dropChunk('duty:zone'); if (!p) return;
    const y = floor(g, p.x, p.z, 0.15); if (!near) P.setChunk('duty:beacon', 'beacon', [{ x: p.x, y, z: p.z, h: 0, seed: 0.5 }]); if (box) P.setChunk('duty:zone', 'zone', [{ x: p.x, y, z: p.z, h: box.h, sx: 2.95, sy: 1.7, sz: 14 }]);
  }
  /** text = what to do; at = where, on foot or (box) with the bus. */
  function say(text: string, sub?: string, at?: P2 | null, box?: Spot) { hud.line = text; objective({ text, sub, x: at?.x, z: at?.z }); mark(at ?? null, box); aim.at = box && at ? at : null; }
  const offer = (at: P2 | null, reach: number, text: string, act: () => void) => { if (!at || !onFoot() || Math.hypot(at.x - g.me.x, at.z - g.me.z) > reach) return; use.key = 'E'; use.text = text; use.act = act; prompt = use; };
  const press = (text: string, act: () => void, key = 'E') => { if (onFoot()) return; use.key = key; use.text = text; use.act = act; prompt = use; };
  /** Standing between two trips there is time to look after the bus. */
  function idle() {
    if (!saw && tidy <= 0 && !onFoot() && stood()) press('Look through the saloon', () => saloon.start(tasks.lost)); if (!onFoot()) return; const S = g.bus.spec;
    if (!wiped) { g.bus.toWorld(0, 0, S.wheelbase / 2 + S.frontOverhang + 0.9, ahead); offer(ahead, 1.5, 'Clean the windscreen', () => { wiped = true; done('Windscreen cleaned'); g.audio?.play('spray_wipe'); g.hud.toast('Windscreen', 'Two mynahs less', 'good'); }); }
    if (!drank) offer(DRINKS, 1.6, 'Buy a drink, $1.40', () => { drank = true; g.money(-1.4, 'Isotonic drink'); g.audio?.play('panel_button'); g.hud.toast('Cold isotonic drink', 'Control will be proud', 'good'); });
  }
  const ahead = new THREE.Vector3(), DRINKS = toWorld(30.6, 45);
  const tell = (line: string) => g.events.emit('say', { who: 'boss', line, from: 'radio' });

  // ---- from one stage to the next
  const rise = () => { if (sat && g.view === 'cockpit') g.view = 'chase'; sat = false; };
  function enter(s: DutyStage) { if (stage === 'check') { check.end(); rise(); } stage = s; leg = 0; away = wait = held = 0; spot = null; odo = g.bus.odo; ate = false; pace = Math.max(PACE, (now().dep - READY - clock) / FLY); prompt = null; asked = ''; if (s === 'check') check.begin(0); if (s === 'trip') { objective(null); mark(null); aim.at = null; } g.events.emit('duty:stage', { stage: s, trip }); }
  /** Bus to a place, behind a black screen if it is far or not drawn yet. */
  async function move(to: Spot) {
    const mineRun = run; busy = true; dest = to; prompt = null;
    try { if (far(to, g.bus) > 30 || !g.stream.ready(to.x, to.z, 150)) { if (onFoot()) g.view = 'chase'; await g.teleport(to.x, to.z, to.h); } else g.bus.place(to.x, to.z, to.h); } finally { if (mineRun === run) { busy = false; dest = null; } } return mineRun === run;
  }
  const walkTo = (s: Spot) => (g.foot as FootMore).stand(s.x, s.z, s.h);

  function depart(s: unknown = null) { const r = route(); if (g.shift.route) g.shift.stop(); tidy = 0; over = false; if (!s) { if (!saw) done('Saloon looked through', false); if (trip === 0) tasks.faults(check.faults.filter((f) => f.state === 'left').map(check.name)); } enter('trip'); const go = () => g.shift.start(r, 0, s ?? undefined), f = g.world.stops[r.stops[0]]; if (!s && far(yard.stand, firstStop()) > AWAY) void move({ x: f.bx, z: f.bz, h: f.heading }).then((ok) => { if (ok) go(); }); else go(); }
  /** The trip is over. */
  function arrive() {
    const t = now(); t.came = clock; tidy = 6; over = saw = wiped = drank = false; // the last people are still getting off
    if (trip >= plan!.trips.length - 1) { enter('runin'); tell(t.last ? 'Last bus done. Switch off the sign and come home, captain.' : 'That was your last trip. Switch off the sign and come home, captain.'); } else { trip++; enter(t.rest ? 'break' : 'layover'); }
    if (far(firstStop(), lastStop()) > AWAY) { tidy = 0; g.shift.stop(); void move(stage === 'runin' ? yard.gate : yard.stand); }
  }
  /** early: before the bus is back in its bay. */
  function finish(early: boolean) {
    const p = plan!, t = count.t, r = route(); t.pay = payFor(p, t.fines, t.extra, early ? clock : undefined); const report: DutyReport = { route: r, plan: p, signedOn, signedOff: clock, totals: t }; self.stop(); if (t.pay) g.money(t.pay, 'Duty pay'); g.persist(); g.events.emit('duty:end', { report });
  }

  // ---- the stages, a few lines each
  const STEPS: Record<DutyStage, (dt: number) => void> = {
    signon(dt) {
      const p = yard.desk, first = `First departure ${hhmm(plan!.trips[0].dep)}`; if (wait > 0) { say('Keep blowing', 'Until it beeps', p); if ((wait -= dt) <= 0) { leg = 1; g.hud.toast('Zero point zero', 'Fit to drive', 'good'); } return; }
      if (leg === 0) { say('Report at the desk', first, onFoot() ? p : null); offer(p, 2, 'Blow into the breathalyser', () => { wait = 2.6; g.audio?.play('breath_test'); }); return; }
      say('Sign on at the desk', first, onFoot() ? p : null); offer(p, 2, 'Sign on for duty', () => { signedOn = clock; g.audio?.play('pen_tick'); g.audio?.play('ticket_print'); g.hud.toast('Signed on', `${plan!.trips.length === 1 ? 'One trip' : `${plan!.trips.length} trips`} on ${route().service}. ${first}`, 'good'); enter('check'); });
    },
    check(dt) {
      check.step(dt); const k = check.task, to = `Drive to the stand for ${hhmm(plan!.trips[0].dep)}`; if (check.ready) { g.hud.toast('Ready to go', to, 'good'); enter('runout'); return; }
      if (!check.cab) {
        if (onFoot()) { if (k) { say(k.line, `${check.done + 1} of ${check.of}, round the bus`, check.spot); offer(check.spot, k.reach, k.text, check.act); } return; }
        say('Walk round the bus first', 'Or press the pedal and hope for the best'); held = push > 0.004 ? held + dt : 0; if (held > 0.7) { for (let n = check.hurry(); n > 0; n--) done('Checks before leaving', false); g.events.emit('complaint', { level: g.law.level, delta: 0.1, why: 'No check before leaving' }); tell('Captain, you never check the bus! Next time, one round first.'); } return;
      }
      if (onFoot()) { say('All good. Get in the bus', 'Six things in the cab, then we go'); return; }
      if (!sat && g.view === 'chase') { sat = true; g.view = 'cockpit'; }
      if (!k) { press(check.answer, () => {}, ''); return; } say(k.line, to); const T = tasks.term; if (k.id === 'console' || k.id === 'sign') { if (k.id === 'console' ? T.user : T.sign === 'route' && T.at === null) { check.act(); return; } if (asked !== k.id) { T.open(); if (T.at) asked = k.id; } if (T.at) press(k.id === 'sign' ? (T.want === null ? '' : `Click on "${T.view.keys.find((x) => x.n === T.want)?.text ?? ''}"`) : `Click ${T.code}`, () => {}, ''); else press(k.text, () => T.open(), 'Tab'); return; }
      press(k.text, check.act, k.key); if ((k.id === 'wipers' && g.bus.wipers) || (k.id === 'brake' && g.input.handbrake)) check.act();
    },
    runout() {
      const b = g.bus; if (leg === 0 && (far(b, yard.gate) < 14 || far(b, yard.stand) < 14)) leg = 1; if (onFoot()) { say('Get back in the bus'); return; }
      if (leg === 0) say('Leave the yard by the gate', 'Off service', yard.gate, yard.gate); else say('Drive to the stand', `Off service. Departure ${hhmm(now().dep)}`, yard.stand, yard.stand);
      if (stood() && (far(b, yard.stand) < 9 || far(b, firstStop()) < 12)) enter('layover');
    },
    layover() {
      const t = now(), at = `Departure ${hhmm(t.dep)}${t.last ? ', the last bus' : ''}`; if (clock >= t.dep - READY && !onFoot()) { depart(); return; } idle();
      const here = far(g.bus, yard.stand) < 25 || far(g.bus, firstStop()) < 40;
      if (onFoot()) say(clock > t.dep - READY - 120 ? 'Get in the bus' : 'Wait for your time', at); else if (here) say('Wait for your time', at); else say('Wait at the stand', at, yard.stand, yard.stand);
    },
    trip() { if (over) { arrive(); return; } prompt = tasks.chair.prompt; hud.line = tasks.chair.line || (g.objective?.text ?? ''); }, // what shift.ts says: the screen shows nothing else in a duty
    break() {
      const p = yard.rest, end = now().dep - BACK; if (clock >= end) { enter('layover'); return; }
      idle(); if (onFoot() && !ate) say('Meal break', `Until ${hhmm(end)}. Go and eat`, p); else say('Meal break', `Until ${hhmm(end)}`);
      if (!ate) offer(p, 2.2, 'Eat your lunch', () => { ate = true; g.audio?.play('eat'); g.hud.toast(tasks.term.meal ?? 'Chicken rice', `Slowly eat. Back at the bus ${hhmm(end)}`, 'good'); });
    },
    runin() { if (onFoot()) { say('Get back in the bus'); return; } say('Drive back to the yard', 'Off service', yard.gate, yard.gate); if (far(g.bus, yard.gate) < 12) enter('park'); },
    park() { if (onFoot()) { say('Get back in the bus'); return; } const b = g.bus; say('Park in your bay', 'Then put her to bed', yard.bay, yard.bay); if (stood() && far(b, yard.bay) < 4 && Math.abs(Math.sin(b.heading - yard.bay.h)) < 0.4 && !b.doorsWant) enter('signoff'); },
    signoff(dt) {
      const b = g.bus, p = yard.desk; if (wait > 0) { wait -= dt; press('', () => {}, ''); return; }
      if (leg < 3) { if (onFoot()) { say('Get back in the bus', 'She is not asleep yet'); return; }
        if (leg === 0) { const set = () => { leg = 1; wait = 0.6; g.audio?.play('park_brake'); }; say('Put on the parking brake', 'Then the engine, then the saloon'); press('Parking brake', set, 'Space'); if (g.input.handbrake) set(); }
        else if (leg === 1 && tasks.term.user) { say('Log off at the terminal', 'Then the engine'); if (tasks.term.at) press('Click on "Log off"', () => {}, ''); else press('Log off at the terminal', () => tasks.term.logOff(), 'Tab'); if (asked !== 'bye') { tasks.term.logOff(); if (tasks.term.at) asked = 'bye'; } }
        else if (leg === 1) { say('Switch off the engine'); press('Switch off the engine', () => { leg = 2; wait = 1.2; b.head = false; b.wipers = 0; g.audio?.play('engine_off'); }); }
        else { say('Look through the saloon', 'Nobody sleeps here tonight'); press('Look through the saloon', () => saloon.start(tasks.lost)); } return; }
      if (!onFoot()) { say('Get off the bus', leg < 5 ? 'One last look round her' : 'Sign off at the desk'); return; }
      if (leg === 3) { spot ??= check.place('indicators'); if (!spot) { leg = 4; return; } const n = count.t.bumps; say('Look for new damage', 'Round the back', spot); offer(spot, 2.6, 'Look for new damage', () => { leg = 4; spot = null; done('Checks after the last trip'); g.audio?.play('pen_tick'); g.hud.toast(n ? `${n} new ${n > 1 ? 'scratches' : 'scratch'}` : 'Not one scratch', n ? 'Written down. With a drawing' : 'She thanks you', n ? 'bad' : 'good'); }); }
      else if (leg === 4) { spot ??= check.place('doors'); if (!spot) { leg = 5; return; } b.doorsWant = false; const plug = b.kind === 'double'; say(plug ? 'Plug in the charger' : 'Fill her up and lock the doors', undefined, spot); offer(spot, 1.8, plug ? 'Plug in the charger' : 'Fill up and lock', () => { leg = 5; spot = null; done('Checks after the last trip'); g.audio?.play('plug_in'); }); }
      else if (found.length) { say('Hand in the lost property', found.join(', '), p); offer(p, 2, 'Hand in the lost property', () => { note(`Handed in: ${found.join(', ')}`); found = []; wait = 0.8; g.audio?.play('locker'); }); }
      else { say('Hand in the key and sign off', undefined, p); offer(p, 2, 'Sign off', () => { g.audio?.play('stamp'); finish(false); }); }
    },
  };
  /** The next time that matters, and the wait that can be left out. */
  function times() {
    const p = plan!, t = now(); hud.stage = stage!; hud.clock = clock; hud.trips = p.trips.length; hud.trip = stage === 'signon' || stage === 'check' || stage === 'runout' ? 0 : trip + 1;
    hud.due = stage === 'break' ? t.dep - BACK : stage === 'trip' ? (t.left === undefined ? t.dep : t.arr) : stage === 'runin' || stage === 'park' || stage === 'signoff' ? p.signOff : t.dep;
    hud.skip = (stage === 'layover' || stage === 'break') && clock < t.dep - READY - 60 && !saloon.on ? (stage === 'break' ? 'Skip the break' : 'Skip the wait') : null;
  }

  const self: Duty = {
    yard,
    get on() { return on; }, get stage() { return stage; }, get plan() { return plan; }, get trip() { return trip; }, get clock() { return clock; }, get totals() { return count.t; }, get late() { return late(); },
    get prompt() { return on && !busy ? prompt : null; }, get engine() { return !on || (stage === 'signon' ? false : stage === 'check' ? check.engine : stage === 'signoff' ? leg < 2 : true); },
    get term() { return on ? tasks.term : undefined; }, key(k) { if (on && !busy && self.engine && !onFoot() && !saloon.on) tasks.key(k); }, job(id) { if (on && !busy && self.engine && !saloon.on) tasks.act(id); },
    pedals(i) { if (!on || (self.engine && !saloon.on)) return; push = i.throttle - i.brake; i.throttle = i.brake = 0; i.handbrake = saloon.on; }, get hud() { return on ? hud : null; }, get way() { return on && aim.at ? road.line : null; }, get lead() { return on && aim.at ? road.lead : null; },
    async start(k, again) {
      self.stop(); const mineRun = run, old = again as Kept | undefined, keep = old?.v === 2 && old.route === dutyRoute(g).id ? old : null; // another service than before: the kept trip means nothing, a new day begins
      kind = keep?.kind ?? k; plan = keep ? structuredClone(keep.plan) : planDuty(kind, runs()); trip = keep?.trip ?? 0; clock = keep?.clock ?? plan.signOn; signedOn = keep?.signedOn ?? clock; stage = keep?.stage ?? 'signon'; on = true; Object.assign(hud, blankHud); hud.term = tasks.term; times(); g.sky.setHour((clock / 3600) % 24);
      if (!(await move(keep?.bus ?? yard.bay)) || mineRun !== run) return; const me = keep ? keep.me : { ...yard.desk };
      count.reset(keep?.totals); odo = g.bus.odo; leg = keep?.leg ?? 0; wait = held = 0; found = [...(keep?.day?.found ?? [])]; saw = keep?.day?.saw ?? true; wiped = drank = false; tasks.start(keep?.day?.tasks, !!keep && stage !== 'signon' && stage !== 'check'); g.bus.auto = false; g.bus.wipers = 0; g.bus.head = !!keep && g.env.night > 0.4; if (keep?.day) check.faults = structuredClone(keep.day.faults); else check.roll(); check.begin(keep?.checked ?? 0);
      if (stage === 'trip') depart(keep?.s); else g.events.emit('duty:stage', { stage, trip }); if (me) walkTo(me);
    },
    stop() { run++; if (!on) return; check.end(); rise(); saloon.stop(); tasks.stop(); g.bus.auto = true; g.bus.wipers = 0; mark(null); if (g.objective === mine) objective(null); on = busy = false; stage = null; dest = null; over = false; prompt = null; tidy = 0; aim.at = null; road.update(null, false, 1); if (g.shift.route) g.shift.stop(); },
    signOff() { if (on && plan) finish(true); },
    plans: () => (['short', 'early', 'late'] as const).map((k) => planDuty(k, runs())),
    skip() { if (!on || busy || !hud.skip || !plan) return; clock = Math.max(clock, now().dep - READY); if (stage === 'break') enter('layover'); times(); },
    keep() {
      if (!on || !stage || !plan) return null; const b = dest ?? g.bus, S = g.shift; let st = stage, s: unknown = null, n = trip, next: number | null = null; const p = structuredClone(plan);
      if (stage === 'trip') { s = S.keep(); const end = !!S.route && !s && (over || (S.next >= S.route.stops.length - 1 && !!S.done[S.next])); // everybody is off: only the last two seconds are missing
        if (end) { p.trips[n].came = clock; if (n >= p.trips.length - 1) st = 'runin'; else { st = p.trips[n].rest ? 'break' : 'layover'; n++; } } else next = s ? (s as { next: number }).next : 0; }
      const k: Kept = { v: 2, route: dutyRoute(g).id, kind, stage: st, trip: n, clock, signedOn, plan: p, totals: count.kept(next), checked: check.done, leg, bus: { x: b.x, z: b.z, h: 'h' in b ? b.h : b.heading }, me: onFoot() ? { x: g.me.x, z: g.me.z, h: g.me.heading } : null, s, day: { faults: structuredClone(check.faults), found: [...found], saw, tasks: tasks.keep() } }; return k;
    },
    update(dt) {
      if (!on || busy || !stage || !plan || (g.mode !== 'drive' && g.mode !== 'walk')) return; clock += dt * rate(); count.step(dt); away += Math.max(0, g.bus.odo - odo); odo = g.bus.odo; prompt = null; times();
      if (tidy > 0 && (tidy -= dt) <= 0 && stage !== 'trip') g.shift.stop();
      if (saloon.on) { say('Walk down the aisle', 'Look left and right'); saloon.step(dt, push); prompt = saloon.prompt; } else STEPS[stage](dt); tasks.term.step(dt, !onFoot() && !saloon.on && stage !== 'signon'); push = 0; if (!on || busy) return; times();
      if (stage !== 'signon' && stage !== 'check' && stage !== 'signoff') tasks.step(dt, stage === 'trip' && !over, late() ?? 0); hud.jobs = !saw && (stage === 'layover' || stage === 'break') ? [...tasks.jobs, SALOON] : tasks.jobs;
      road.update(onFoot() ? null : aim.at, stage === 'runin' || stage === 'park', dt);
    },
  };
  if (import.meta.env.DEV) Object.assign(window, { __tasks: tasks }); // for tools/duty.mjs
  const E = g.events; // when it really left: a first stop that was driven past counts too
  for (const e of ['stop:depart', 'stop:passed', 'stop:missed'] as const) E.on(e, () => { if (on && stage === 'trip') now().left ??= clock; });
  E.on('shift:end', () => { if (on && stage === 'trip') over = true; });
  return self;
}
