// Duty mode: one captain's day on service 121, from the desk of the yard and back to it. This runs the day and owns the clock; shift.ts drives each trip, main.ts shows the report.
import type { Game, Objective } from './api';
import { dutyRoute, type Duty, type DutyHud, type DutyKind, type DutyPlan, type DutyReport, type DutyStage, type DutyTotals, type Spot, type Yard } from './duty/api';
import { createCheck } from './duty/check';
import { createCount } from './duty/count';
import { READY, hhmm, loopOf, payFor, planDuty, type Loop } from './duty/timetable';
import { createWay } from './duty/way';
import { createYard } from './duty/yard';
import type { FootMore } from './foot';
import { floor, type P2 } from './foot/util';
import { STEP, timetable } from './shift';
import { createTrack } from './track';

/** Back at the bus this long before the departure when the meal is over. */ const BACK = 5 * 60;
/** Metres between two ends that should be one place. More, and the bus is taken there behind a black screen: 121 is a loop beside the yard, the stand-in 106 is not. */ const AWAY = 400;
/** What start() needs to go on from here. s belongs to shift.ts. */
interface Kept { v: 1; route: string; kind: DutyKind; stage: DutyStage; trip: number; clock: number; signedOn: number; plan: DutyPlan; totals: DutyTotals; checked: number; leg: number; bus: Spot; me: Spot | null; s: unknown }

export function createDuty(g: Game): Duty {
  const yard: Yard = createYard(g), blankHud: DutyHud = { stage: 'signon', clock: 0, line: '', due: null, trip: 0, trips: 0, skip: null }, hud = { ...blankHud }, use = { key: 'E', text: '', act() {} };
  let on = false, busy = false /* being put somewhere: black screen, the clock stands */, run = 0 /* start() that was overtaken by another one stops here */, stage: DutyStage | null = null, plan: DutyPlan | null = null, trip = 0, clock = 0, signedOn = 0, kind: DutyKind = 'short', loop: Loop | null = null, loopIs = '';
  let leg = 0, over = false /* everybody is off */, tidy = 0 /* seconds until the finished trip is cleared away */, away = 0 /* metres driven since the stage began */, odo = 0, ate = false, prompt: Duty['prompt'] = null, dest: Spot | null = null, lit = '', mine: Objective | null = null;
  const count = createCount(g, () => on, () => on && stage === 'trip'), check = createCheck(g), road = createWay(g, yard), aim = { at: null as P2 | null };
  const route = () => dutyRoute(g), now = () => plan!.trips[trip], onFoot = () => g.view === 'walk', far = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.z - b.z), stood = () => Math.abs(g.bus.speed) < 0.3;
  const boxOf = (id: number): P2 => { const s = g.world.stops[id]; return { x: s.bx, z: s.bz }; }, firstStop = () => boxOf(route().stops[0]), lastStop = () => boxOf(route().stops[route().stops.length - 1]);

  // ---- the timetable of the line, from the same driving time that shift.ts plans with
  function line(): Loop { const r = route(); if (!loop || loopIs !== r.id) { const t = createTrack(g.world, r); loop = loopOf(timetable(t), STEP, r.stopS, t.lights.map((l) => l.s)); loopIs = r.id; } return loop; }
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
  const offer = (at: P2 | null, reach: number, text: string, act: () => void) => { if (!at || !onFoot() || Math.hypot(at.x - g.me.x, at.z - g.me.z) > reach) return; use.text = text; use.act = act; prompt = use; };
  const tell = (line: string) => g.events.emit('say', { who: 'boss', line, from: 'radio' });

  // ---- from one stage to the next
  function enter(s: DutyStage) { if (stage === 'check') check.end(); stage = s; leg = 0; away = 0; odo = g.bus.odo; ate = false; prompt = null; if (s === 'check') check.begin(0); if (s === 'trip') { objective(null); mark(null); aim.at = null; } g.events.emit('duty:stage', { stage: s, trip }); }
  /** Bus to a place, behind a black screen if it is far or not drawn yet. */
  async function move(to: Spot) {
    const mineRun = run; busy = true; dest = to; prompt = null;
    try { if (far(to, g.bus) > 30 || !g.stream.ready(to.x, to.z, 150)) { if (onFoot()) g.view = 'chase'; await g.teleport(to.x, to.z, to.h); } else g.bus.place(to.x, to.z, to.h); } finally { if (mineRun === run) { busy = false; dest = null; } } return mineRun === run;
  }
  const walkTo = (s: Spot) => (g.foot as FootMore).stand(s.x, s.z, s.h);

  function depart(s: unknown = null) { const r = route(); if (g.shift.route) g.shift.stop(); tidy = 0; over = false; enter('trip'); const go = () => g.shift.start(r, 0, s ?? undefined), f = g.world.stops[r.stops[0]]; if (!s && far(yard.stand, firstStop()) > AWAY) void move({ x: f.bx, z: f.bz, h: f.heading }).then((ok) => { if (ok) go(); }); else go(); }
  /** The trip is over. */
  function arrive() {
    const t = now(); t.came = clock; tidy = 6; over = false; // the last people are still getting off
    if (trip >= plan!.trips.length - 1) { enter('runin'); tell('Last bus done. Switch off the sign and come home, captain.'); } else { trip++; enter(t.rest ? 'break' : 'layover'); }
    if (far(firstStop(), lastStop()) > AWAY) { tidy = 0; g.shift.stop(); void move(stage === 'runin' ? yard.gate : yard.stand); }
  }
  /** early: before the bus is back in its bay. */
  function finish(early: boolean) {
    const p = plan!, t = count.t, r = route(); t.pay = payFor(p, t.fines, early ? clock : undefined); const report: DutyReport = { route: r, plan: p, signedOn, signedOff: clock, totals: t }; self.stop(); if (t.pay) g.money(t.pay, 'Duty pay'); g.persist(); g.events.emit('duty:end', { report });
  }

  // ---- the stages, a few lines each
  const STEPS: Record<DutyStage, (dt: number) => void> = {
    signon() { const p = yard.desk; say('Sign on at the desk', `First departure ${hhmm(plan!.trips[0].dep)}`, onFoot() ? p : null); offer(p, 2, 'Sign on for duty', () => { signedOn = clock; g.audio?.play('objective'); g.hud.toast('Signed on', `${plan!.trips.length} trips on ${route().service}. First departure ${hhmm(plan!.trips[0].dep)}`, 'good'); enter('check'); }); },
    check(dt) {
      check.step(dt); const k = check.task; if (!k) { say('All good. Get in the bus', `Drive to the stand for ${hhmm(plan!.trips[0].dep)}`); if (!onFoot()) enter('runout'); return; }
      if (onFoot()) { say(k.line, `${check.done + 1} of 4, round the bus`, check.spot); offer(check.spot, k.reach, k.text, check.act); return; }
      say('Walk round the bus first', 'Doors, lights, mirrors, indicators'); if (away > 20) { g.events.emit('complaint', { level: g.law.level, delta: 0.1, why: 'No check before leaving' }); tell('Captain, you never check the bus! Next time, one round first.'); enter('runout'); }
    },
    runout() {
      const b = g.bus; if (leg === 0 && (far(b, yard.gate) < 14 || far(b, yard.stand) < 14)) leg = 1; if (onFoot()) { say('Get back in the bus'); return; }
      if (leg === 0) say('Leave the yard by the gate', 'Off service', yard.gate, yard.gate); else say('Drive to the stand', `Off service. Departure ${hhmm(now().dep)}`, yard.stand, yard.stand);
      if (stood() && (far(b, yard.stand) < 9 || far(b, firstStop()) < 12)) enter('layover');
    },
    layover() {
      const t = now(), at = `Departure ${hhmm(t.dep)}${t.last ? ', the last bus' : ''}`; if (clock >= t.dep - READY && !onFoot()) { depart(); return; }
      const here = far(g.bus, yard.stand) < 25 || far(g.bus, firstStop()) < 40;
      if (onFoot()) say(clock > t.dep - READY - 60 ? 'Get in the bus' : 'Wait for your time', at); else if (here) say('Wait for your time', at); else say('Wait at the stand', at, yard.stand, yard.stand);
    },
    trip() { if (over) { arrive(); return; } hud.line = g.objective?.text ?? ''; }, // what shift.ts says: the screen shows nothing else in a duty
    break() {
      const p = yard.rest, end = now().dep - BACK; if (clock >= end) { enter('layover'); return; }
      if (onFoot() && !ate) say('Meal break', `Until ${hhmm(end)}. Go and eat`, p); else say('Meal break', `Until ${hhmm(end)}`);
      if (!ate) offer(p, 2.2, 'Eat your lunch', () => { ate = true; g.audio?.play('ui_tick'); g.hud.toast('Chicken rice', `Slowly eat. Back at the bus ${hhmm(end)}`, 'good'); });
    },
    runin() { if (onFoot()) { say('Get back in the bus'); return; } say('Drive back to the yard', 'Off service', yard.gate, yard.gate); if (far(g.bus, yard.gate) < 12) enter('park'); },
    park() { if (onFoot()) { say('Get back in the bus'); return; } const b = g.bus; say('Park in your bay', 'Then sign off at the desk', yard.bay, yard.bay); if (stood() && far(b, yard.bay) < 4 && Math.abs(Math.sin(b.heading - yard.bay.h)) < 0.4 && !b.doorsWant) enter('signoff'); },
    signoff() { const p = yard.desk; if (!onFoot()) { say('Get off the bus', 'Sign off at the desk'); return; } say('Sign off at the desk', undefined, p); offer(p, 2, 'Sign off', () => finish(false)); },
  };
  /** The next time that matters, and the wait that can be left out. */
  function times() {
    const p = plan!, t = now(); hud.stage = stage!; hud.clock = clock; hud.trips = p.trips.length; hud.trip = stage === 'signon' || stage === 'check' || stage === 'runout' ? 0 : trip + 1;
    hud.due = stage === 'break' ? t.dep - BACK : stage === 'trip' ? (t.left === undefined ? t.dep : t.arr) : stage === 'runin' || stage === 'park' || stage === 'signoff' ? p.signOff : t.dep;
    hud.skip = (stage === 'layover' || stage === 'break') && clock < t.dep - READY - 5 ? (stage === 'break' ? 'Skip the break' : 'Skip the wait') : null;
  }

  const self: Duty = {
    yard,
    get on() { return on; }, get stage() { return stage; }, get plan() { return plan; }, get trip() { return trip; }, get clock() { return clock; }, get totals() { return count.t; }, get late() { return late(); },
    get prompt() { return on && !busy ? prompt : null; }, get hud() { return on ? hud : null; }, get way() { return on && aim.at ? road.line : null; }, get lead() { return on && aim.at ? road.lead : null; },
    async start(k, again) {
      self.stop(); const mineRun = run, r = route(), old = again as Kept | undefined, keep = old?.v === 1 && old.route === r.id ? old : null; // another service than before: the kept trip means nothing, a new day begins
      kind = keep?.kind ?? k; plan = keep ? structuredClone(keep.plan) : planDuty(kind, line().total); trip = keep?.trip ?? 0; clock = keep?.clock ?? plan.signOn; signedOn = keep?.signedOn ?? clock; stage = keep?.stage ?? 'signon'; on = true; Object.assign(hud, blankHud); times(); g.sky.setHour((clock / 3600) % 24);
      if (!(await move(keep?.bus ?? yard.bay)) || mineRun !== run) return; const me = keep ? keep.me : { ...yard.desk };
      count.reset(keep?.totals); odo = g.bus.odo; leg = keep?.leg ?? 0; if (stage === 'check') check.begin(keep?.checked ?? 0);
      if (stage === 'trip') depart(keep?.s); else g.events.emit('duty:stage', { stage, trip }); if (me) walkTo(me);
    },
    stop() { run++; if (!on) return; check.end(); mark(null); if (g.objective === mine) objective(null); on = busy = false; stage = null; dest = null; over = false; prompt = null; tidy = 0; aim.at = null; road.update(null, false, 1); if (g.shift.route) g.shift.stop(); },
    signOff() { if (on && plan) finish(true); },
    plans: () => (['short', 'early', 'late'] as const).map((k) => planDuty(k, line().total)),
    skip() { if (!on || busy || !hud.skip || !plan) return; clock = Math.max(clock, now().dep - READY); if (stage === 'break') enter('layover'); times(); },
    keep() {
      if (!on || !stage || !plan) return null; const b = dest ?? g.bus, S = g.shift; let st = stage, s: unknown = null, n = trip, next: number | null = null; const p = structuredClone(plan);
      if (stage === 'trip') { s = S.keep(); const end = !!S.route && !s && (over || (S.next >= S.route.stops.length - 1 && !!S.done[S.next])); // everybody is off: only the last two seconds are missing
        if (end) { p.trips[n].came = clock; if (n >= p.trips.length - 1) st = 'runin'; else { st = p.trips[n].rest ? 'break' : 'layover'; n++; } } else next = s ? (s as { next: number }).next : 0; }
      const k: Kept = { v: 1, route: route().id, kind, stage: st, trip: n, clock, signedOn, plan: p, totals: count.kept(next), checked: check.done, leg, bus: { x: b.x, z: b.z, h: 'h' in b ? b.h : b.heading }, me: onFoot() ? { x: g.me.x, z: g.me.z, h: g.me.heading } : null, s }; return k;
    },
    update(dt) {
      if (!on || busy || !stage || !plan || (g.mode !== 'drive' && g.mode !== 'walk')) return; clock += dt; count.step(dt); away += Math.max(0, g.bus.odo - odo); odo = g.bus.odo; prompt = null; times();
      if (tidy > 0 && (tidy -= dt) <= 0 && stage !== 'trip') g.shift.stop();
      STEPS[stage](dt); if (!on || busy) return; times();
      road.update(onFoot() ? null : aim.at, stage === 'runin' || stage === 'park', dt);
    },
  };
  const E = g.events; // when it really left: a first stop that was driven past counts too
  for (const e of ['stop:depart', 'stop:passed', 'stop:missed'] as const) E.on(e, () => { if (on && stage === 'trip') now().left ??= clock; });
  E.on('shift:end', () => { if (on && stage === 'trip') over = true; });
  return self;
}
