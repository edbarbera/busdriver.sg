// The duty tester: the robot captain works a whole duty in simulated time and prints each stage, trip and the totals.
//   node tools/duty.mjs [short|early|late] [resume] [from=N|meal|last] [trips=N]      resume = close and open the page at every stage and check that it goes on there. from=N: begin with trip N (meal: the one before the break, last: the last bus), trips=N: stop after so many (a long day in parts, side by side)
//   node tools/duty.mjs ui      the same buttons as a player: title entry, skip key, pause, early sign-off, duty sheet. OUT=dir also takes pictures
import { chromium } from 'playwright-core';
import { slot, CHROME, ARGS } from './slot.mjs'; await slot();
const args = process.argv.slice(2), kind = args.find((a) => /^(short|early|late)$/.test(a)) ?? 'short', resume = args.includes('resume'), from = args.find((a) => a.startsWith('from='))?.slice(5) ?? '1', most = +(args.find((a) => a.startsWith('trips='))?.slice(6) ?? 99), BASE = process.env.BASE || 'http://localhost:5180', Q = '&mute&dpr=0.5&tour=0&q=' + (process.env.Q || 'low');
const b = await chromium.launch({ executablePath: CHROME, headless: false, args: ARGS }), ctx = await b.newContext({ viewport: process.env.OUT ? { width: 1366, height: 768 } : { width: 640, height: 360 } }), p = await ctx.newPage(); const wrong = [], t0 = Date.now(); let n = 0;
p.on('console', (m) => { if (m.type() === 'error') { wrong.push('console'); if (n++ < 8) console.log('error', m.text().slice(0, 400)); } }); p.on('pageerror', (e) => { wrong.push('page error'); console.log('ERR', e.message.slice(0, 300)); });
const js = (s) => p.evaluate(s), ready = async () => { await p.waitForFunction('window.__ready===true', null, { timeout: 90000 }); await js(`import('/src/dev/dutier.ts')`); }, sec = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
const hhmm = (t) => `${String(Math.floor(t / 3600) % 24).padStart(2, '0')}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`, ok = (yes, what, more) => { if (!yes) wrong.push(what); console.log(yes ? 'ok   ' : 'WRONG', what, more === undefined ? '' : JSON.stringify(more)); };
// somebody who has driven before: the lessons of the first shift are not what is tested here
await ctx.addInitScript(() => { if (!localStorage.getItem('next-stop-lah')) localStorage.setItem('next-stop-lah', JSON.stringify({ v: 1, routes: { 106: { stars: 2, best: 1, plays: 1 } } })); });
// counted from here, not from the wait for a slot: a run that hangs must not keep the browser
setTimeout(async () => { console.log('STOPPED after', process.env.MAX || 100, 's'); await b.close().catch(() => 0); process.exit(1); }, 1000 * (process.env.MAX || 100)).unref();
const logs = []; const keepLog = async () => logs.push(await js('structuredClone(dutier.log)').catch(() => null));

/** Close the page, open it on the title, press the button there. */
async function reopen(where) {
  await p.waitForFunction('!game.bus.hold', null, { timeout: 30000 }); await p.waitForTimeout(60); const a = await js('dutier.state()'); await keepLog(); await p.goto(BASE + '/?' + Q.slice(1)); await ready(); await p.waitForSelector('.start', { timeout: 20000 }); const kept = await js('!!game.save.going?.duty'); ok(kept, `${where}: kept`); if (!kept) return;
  await p.click('.start'); await p.waitForFunction('game.duty.on && !game.bus.hold && game.duty.stage', null, { timeout: 30000 }); await p.waitForTimeout(250); const c = await js('dutier.state()'), bad = [];
  for (const k of ['stage', 'trip', 'next', 'done', 'foot', 'aboard']) if (a[k] !== c[k]) bad.push(`${k} ${a[k]} > ${c[k]}`);
  if (c.clock < a.clock - 0.5 || c.clock > a.clock + 6) bad.push(`clock ${a.clock} > ${c.clock}`); if (Math.hypot(a.x - c.x, a.z - c.z) > 2) bad.push(`bus moved ${Math.hypot(a.x - c.x, a.z - c.z).toFixed(1)} m`); if (a.me && c.me && Math.hypot(a.me[0] - c.me[0], a.me[1] - c.me[1]) > 1.5) bad.push('captain moved');
  if (a.late !== null && Math.abs(a.late - c.late) > 8) bad.push(`late ${a.late} > ${c.late}`); if (JSON.stringify(a.left) !== JSON.stringify(c.left)) bad.push('departures');
  for (const k of Object.keys(a.totals)) { const x = a.totals[k], y = c.totals[k]; if (typeof x === 'number' ? Math.abs(x - y) > (k === 'metres' || k.startsWith('comfort') ? 5 : 0) : JSON.stringify(x) !== JSON.stringify(y)) bad.push(`${k} ${JSON.stringify(x)} > ${JSON.stringify(y)}`); }
  ok(!bad.length, `${where}: goes on (${c.stage}, ${hhmm(c.clock)})`, bad.length ? bad : undefined);
}
/** Closes the browser after the case of the buttons. */
async function ui() {
  const pic = async (n) => { if (!process.env.OUT) return; await p.waitForTimeout(700); /* cards fade in */ await p.screenshot({ path: `${process.env.OUT}/duty-${n}.png` }); }, text = (q) => js(`document.querySelector(${JSON.stringify(q)})?.innerText.replace(/\\s+/g,' ') ?? ''`);
  await p.goto(`${BASE}/?${Q.slice(1)}`); await ready(); await p.click('[data-go="duty"]'); await p.waitForSelector('[data-duty="short"]'); const plans = await js('game.duty.plans().map(p=>[p.kind,p.trips.length,p.signOn,p.signOff])'); ok(plans.length === 3 && (await text('.cards')).includes(hhmm(plans[0][2])), 'cards show the real times', await text('.cards')); await pic('cards');
  await p.click('[data-duty="short"]'); await p.waitForFunction('game.duty.on && !game.bus.hold && game.view==="walk"', null, { timeout: 30000 }); ok((await js('game.duty.stage')) === 'signon', 'the entry on the title starts at the desk'); await p.waitForTimeout(700); await pic('desk');
  for (const s of ['signon', 'check', 'runout']) { if (s === 'runout' && process.env.OUT) { await js('dutier.go(7)'); await pic('runout'); } if ((await js('game.duty.stage')) === s) await js('dutier.go(300)'); if (s === 'signon') { await p.waitForTimeout(500); await pic('check'); } } ok((await js('game.duty.stage')) === 'layover', 'got to the layover');
  await p.waitForTimeout(500); await pic('layover'); const c0 = await js('game.duty.clock'); await p.keyboard.press('KeyN'); await p.waitForFunction('game.duty.stage==="trip"', null, { timeout: 5000 }).catch(() => 0); const c1 = await js('({clock:game.duty.clock, dep:game.duty.plan.trips[0].dep, stage:game.duty.stage})'); ok(c1.stage === 'trip' && c1.clock > c0 + 60 && Math.abs(c1.dep - 90 - c1.clock) < 5, 'N skips the wait to 90 s before the departure', [hhmm(c0), hhmm(c1.clock)]);
  await js('dutier.go(400, () => game.shift.next>=1 && game.bus.speed>4)'); await p.waitForTimeout(400); await pic('trip'); await p.keyboard.press('Escape'); await p.waitForSelector('[data-go="off"]'); const t0 = await js('game.duty.clock'); await p.waitForTimeout(500); ok((await js('game.duty.clock')) === t0 && !(await js(`!!document.querySelector('[data-go="restart"]')`)), 'the clock stands in the pause, no restart offered'); await pic('pause');
  await p.click('[data-a="resume"]'); await p.waitForTimeout(300); ok((await js('game.duty.on && !game.paused && game.mode')) === 'drive', 'goes on after the pause'); await p.keyboard.press('Escape'); await p.waitForSelector('[data-go="quit"]'); await p.click('[data-go="quit"]'); await p.waitForSelector('.start'); const kept = await text('.start'); ok(/continue duty/i.test(kept) && !(await js('game.duty.on')), 'the main menu keeps it', kept); await pic('title');
  await p.click('.start'); await p.waitForFunction('game.duty.on && !game.bus.hold && game.shift.route', null, { timeout: 30000 }); ok((await js('game.duty.stage')) === 'trip' && (await js('game.shift.next')) >= 1, 'and goes on from there');
  await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.click('[data-go="off"]'); await p.click('[data-go="off"]'); await sheet(); await pic('sheet'); await p.click('.sign'); await p.waitForSelector('.start'); ok(!(await js('game.save.going')) && /start shift/i.test(await text('.start')), 'handed in: back on the title, nothing left to go on with');
}
/** The duty sheet is open and says what was paid. */
async function sheet() { await p.waitForSelector('.dsheet', { timeout: 5000 }).catch(() => 0); const s = await js(`document.querySelector('.dsheet')?.innerText.replace(/\\s+/g,' ') ?? ''`), paid = await js('dutier.log.paid'), rep = await js('dutier.log.report'); ok(!!s && !!rep && Math.abs(paid - rep.totals.pay) < 0.011 && s.includes('$' + rep.totals.pay.toFixed(2)), 'the duty sheet is up, and shows what was paid', { paid, fines: rep?.totals.fines }); if (process.env.LOG) console.log('    ' + s); }

try { if (args.includes('ui')) await ui(); else {
  await p.goto(`${BASE}/?duty=${kind}${Q}`); await ready(); const plan = await js('structuredClone(game.duty.plan)'); if (!plan) throw new Error('no duty runs');
  console.log(`${kind} on ${await js('game.duty.plan && (game.world.routes.find(r=>r.id==="121")??game.world.routes[0]).id')}: sign on ${hhmm(plan.signOn)}, off ${hhmm(plan.signOff)}, trips ${plan.trips.map((t) => `${hhmm(t.dep)}-${hhmm(t.arr)}${t.rest ? ' meal' : ''}${t.last ? ' last' : ''}`).join(', ')}`);
  const first = from === 'meal' ? plan.trips.findIndex((t) => t.rest) + 1 : from === 'last' ? plan.trips.length : +from; if (first > 1) { await js(`dutier.from(${first})`); await p.waitForFunction('!game.bus.hold'); }
  const seen = new Set(); let stage = '', trips = 0;
  for (let guard = 0; guard < 80; guard++) {
    const s = await js('({stage:game.duty.stage, trip:game.duty.trip, clock:game.duty.clock, hour:game.env.hour, night:game.env.night, cars:game.traffic.cars.length, on:game.duty.on})'); if (!s.on) break;
    if (s.stage !== stage) { if (stage === 'trip') trips++; stage = s.stage; console.log(`${hhmm(s.clock)} ${s.stage}${s.stage === 'trip' ? ' ' + (s.trip + 1) : ''}  sky ${s.hour.toFixed(2)} h, night ${s.night.toFixed(2)}, ${s.cars} cars   (${sec()})`); if (trips >= most) break; }
    if (resume && !seen.has(s.stage)) {
      seen.add(s.stage); await reopen(s.stage);
      if (s.stage === 'check') { await js(`dutier.go(60, () => game.duty.stage==='check' && /mirrors/.test(game.duty.hud.line))`); await reopen('check half done'); }
      if (s.stage === 'trip') { await js(`dutier.go(900, () => game.shift.next>=2 && game.bus.speed>5)`); await reopen('between two stops'); await js(`dutier.go(900, () => game.shift.done[game.shift.next]!=='' && !game.pax.done && game.pax.aboard>0)`); await reopenAtStop(); }
      if (s.stage === 'break') { await js(`dutier.go(60, () => game.view==='walk' && game.foot.state==='walk')`); await reopen('break on foot'); }
    }
    const r = await js('dutier.go(2400)'); if (process.env.LOG) console.log('   ', JSON.stringify(r)); if (r.t >= 2400 && r.stage === s.stage && s.stage !== 'trip') throw new Error(`stuck in ${s.stage}: ${JSON.stringify(await js('({line:game.duty.hud.line,o:game.objective,me:[game.me.x,game.me.z],bus:[bus.x,bus.z],view:game.view,foot:game.foot.state})'))}`);
  }
  await keepLog(); const L = logs.filter(Boolean), rep = L.map((l) => l.report).find(Boolean); for (const l of L) for (const t of l.trips) console.log(`trip ${t.trip + 1}: ${Math.floor(t.seconds / 60)}:${String(Math.round(t.seconds % 60)).padStart(2, '0')} min driven, ${t.stops} stops, departures ${t.early} to ${t.late} s, in at ${t.end} s, doors open ${t.waits} s on average, ${t.lights} lights`);
  const helped = L.flatMap((l) => l.helped); if (helped.length) console.log('helped:', JSON.stringify(helped));
  if (most === 99) { ok(!!rep, 'signed off with a report'); if (rep) { const t = rep.totals; console.log('totals', JSON.stringify({ ...t, comfort: +(t.comfort / Math.max(1, t.comfortT)).toFixed(3), comfortT: Math.round(t.comfortT), metres: Math.round(t.metres) })); console.log('left / came', rep.plan.trips.map((x) => `${hhmm(x.left)}/${hhmm(x.came)}`).join(' '), 'signed', hhmm(rep.signedOn), hhmm(rep.signedOff)); ok(rep.plan.trips.every((x) => x.left && x.came), 'every trip left and came back'); ok(!(await js('game.save.going')), 'nothing left to go on with'); await sheet(); } }
} } catch (e) { wrong.push('stopped'); console.log('STOPPED', e.message.slice(0, 700)); } finally { await b.close(); }
console.log(wrong.length ? `${wrong.length} WRONG: ${[...new Set(wrong)].join('; ')}` : 'all fine', `(${sec()})`); process.exitCode = wrong.length ? 1 : 0;

/** With the doors open that stop is done again, so only the stop before it counts as done. */
async function reopenAtStop() { const a = await js('({next:game.shift.next, served:game.duty.totals.served, clock:game.duty.clock})'); await p.goto(BASE + '/?' + Q.slice(1)); await ready(); await p.click('.start'); await p.waitForFunction('game.duty.on && !game.bus.hold', null, { timeout: 30000 }); await p.waitForTimeout(250); const c = await js('({next:game.shift.next, served:game.duty.totals.served, clock:game.duty.clock, stage:game.duty.stage})'); ok(c.stage === 'trip' && c.next === a.next && c.served === a.served && Math.abs(c.clock - a.clock) < 6, 'doors open at a stop: goes on there', c.next === a.next ? undefined : [a, c]); }
