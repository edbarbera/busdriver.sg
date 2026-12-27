#!/usr/bin/env node
// The bus stop tester: a robot captain drives one trip in duty mode at several hours of the day, stops only where somebody waits or the bell has rung, and counts.
//   BASE=http://localhost:5180 node tools/stops.mjs [route] [hours]     node tools/stops.mjs 121 6 8.5 13 18.5 23
// Two hours at a time are quicker: start it twice, each with half of the hours (slot.mjs lets no more than two browsers run).
// PRE=file.js runs a script in the page first. Then one check for each start: a second trip of the same service begins empty, and a captain who stops nowhere misses exactly the stops where he was wanted.
import fs from 'node:fs'; import { chromium } from 'playwright-core';
import { slot, CHROME, ARGS } from './slot.mjs';
const [id = '121', ...rest] = process.argv.slice(2), hours = rest.length ? rest.map(Number) : [6, 8.5, 13, 18.5, 23], base = process.env.BASE || 'http://localhost:5180'; let bad = 0;
await slot(); const b = await chromium.launch({ executablePath: CHROME, headless: false, args: ARGS }), errors = [];
try {
  const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage(); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  await p.goto(`${base}/?free&mute&q=low&dpr=0.5&hour=${hours[0]}&weather=clear`, { waitUntil: 'load' });
  for (let k = 0; ; k++) { try { await Promise.race([p.waitForFunction('window.__ready===true', null, { timeout: 60000 }), p.waitForEvent('pageerror', { timeout: 60000 }).then((e) => { throw e; })]); break; } catch (e) { if (k) throw e; console.log('page not ready, again'); await p.reload(); } }
  if (process.env.PRE) await p.evaluate(fs.readFileSync(process.env.PRE, 'utf8')); // a route made up in the page, for example
  await p.evaluate(() => {
    const g = game, E = g.events, seen = {}, log = (k, v) => (seen[k] ??= []).push(v);
    // a duty that only says "on", so that shift, passengers, surprises and the rest can be tried without the day around them
    g.duty = { on: true, stage: 'trip', plan: null, trip: 0, clock: 0, totals: g.duty.totals, async start() {}, stop() {}, skip() {}, keep: () => null, prompt: null, hud: null, update() {} };
    for (const k of ['stop:arrive', 'stop:passed', 'stop:missed']) E.on(k, (e) => log(k, e.stop.name)); E.on('pax:board', (e) => log('board', g.shift.next)); E.on('pax:alight', () => log('alight', g.shift.next));
    E.on('score', (e) => log('score', e.why)); E.on('collect', (e) => log('collect', e.id)); E.on('hint', (e) => log('hint', e.id)); E.on('offence', (e) => log('offence', e.kind)); E.on('shift:end', (e) => log('end', { aboard: g.pax.aboard, ...e.result }));
    /** One trip. want(i): stop there? limit: give up after so many stops. */
    window.trip = async (id, hour, no, want, limit = 1e9) => {
      for (const k in seen) delete seen[k]; g.duty.trip = no; g.law.reset(); g.duty.clock = hour * 3600; g.sky.setHour(hour); await robot.start(id); const R = robot.track.route, n = R.stops.length, idx = R.stops.map((_, i) => i), stops = [...R.stops], stopS = [...R.stopS]; robot.track = { ...robot.track, route: { ...R, stops, stopS } }; // the robot's own list of stops: what it need not serve is taken out just before it would brake
      let t = 0, most = 0, was = '', done = 0, wait = 0; const asked = [], events = [], onboard = [], crowd = [], left = () => stopS[robot.report.stops.length] - g.shift.along;
      const each = () => {
        t += 1 / 30; g.duty.clock = hour * 3600 + t; /* the sky follows it */ most = Math.max(most, g.pax.aboard); const now = g.happen.current ?? ''; if (now && now !== was) events.push(`${Math.round(t)}s ${now}`); was = now;
        if (!crowd.length && g.pax.waiting(g.world.stops[R.stops[0]])) for (let i = 0; i < n; i++) crowd.push(+g.pax.wants(i));
        const k = robot.report.stops.length, i = idx[k]; if (i !== undefined && i > 0 && i < n - 1 && robot.on && g.shift.next === i && !bus.doorsWant && left() > 0 && left() < 8 + bus.speed * bus.speed / 2.6) { const w = g.pax.wants(i); if (!want(w)) { asked.push([i, w]); idx.splice(k, 1); stops.splice(k, 1); stopS.splice(k, 1); } }
        if (g.shift.next !== onboard.length && onboard.length < n) onboard.push(g.pax.aboard);
        if (g.shift.next >= limit) return true; if (seen.end && (done += 1 / 30) > 3) return true; if (!robot.on && (wait += 1 / 30) > 30) return true;
      };
      for (let k = 0; k < 400 && !(seen.end && done > 3) && g.shift.next < limit && wait <= 30; k++) { robot.sim(15, each); await new Promise((r) => setTimeout(r, 0)); const t0 = performance.now(); while (!g.stream.ready(bus.x, bus.z, 180) && performance.now() - t0 < 9000) await new Promise((r) => setTimeout(r, 30)); if (robot.report.time > 7200) break; }
      robot.on = false; return { n, t: Math.round(t), most, asked, events, onboard, empty: crowd.filter((x) => !x).length, bumps: robot.report.bumps, stuck: robot.report.stuck, along: robot.report.along, length: robot.report.length, seen: { ...seen } };
    };
  });
  const len = (x) => x?.length ?? 0, say = (ok, text) => { if (!ok) bad++; console.log(ok ? 'ok   ' : 'WRONG', text); };
  let no = 0; for (const h of hours) {
    const r = await p.evaluate(`trip('${id}', ${h}, ${no++}, (w) => w)`), s = r.seen, end = s.end?.[0], late = Math.floor(h) + ':' + String(Math.round((h % 1) * 60)).padStart(2, '0');
    say(!!end && end.aboard === 0 && !len(s['stop:missed']) && !len(s.score) && !len(s.collect) && len(s['stop:arrive']) + len(s['stop:passed']) === r.n && len(s.board) === len(s.alight), `${id} at ${late.padStart(5)}: served ${len(s['stop:arrive'])}, passed ${len(s['stop:passed'])}, missed ${len(s['stop:missed'])} of ${r.n}; empty at first ${r.empty}; boarded ${len(s.board)}, most aboard ${r.most}, aboard at the end ${end?.aboard ?? '?'}; ${Math.round(r.t / 60)} min`);
    console.log('      ', JSON.stringify({ events: r.events, offences: s.offence, bumps: r.bumps, stuck: r.stuck, points: len(s.score), hints: [...new Set(s.hint)], onTime: end && +end.onTime.toFixed(2), comfort: end && +end.comfort.toFixed(2), pay: end?.money, stars: end?.stars, along: `${r.along}/${r.length}`, ...(process.env.MORE ? { onboard: r.onboard, passed: s['stop:passed'] } : {}) }));
  }
  const again = await p.evaluate(`(async()=>{ const R=game.world.routes.find((r)=>r.id==='${id}'); setMode('drive'); game.shift.stop(); robot.sim(1,()=>{}); const a=game.pax.aboard; game.duty.trip=9; const s=game.world.stops[R.stops[0]]; await game.teleport(s.bx-Math.sin(s.heading)*40,s.bz-Math.cos(s.heading)*40,s.heading); game.shift.start(R); const at0=game.pax.aboard; robot.sim(1,()=>{}); return [a,at0,game.pax.aboard,game.pax.waiting(s),game.shift.next]; })()`);
  say(!again[0] && !again[1] && !again[2] && again[3] > 0 && again[4] === 0, `a second trip without a reset: aboard ${again.slice(0, 3)}, waiting at the first stop ${again[3]}`);
  const r = await p.evaluate(`trip('${id}', ${hours[0]}, 20, () => false, 14)`), want = r.asked.filter((a) => a[1]).length, free = r.asked.length - want, m = len(r.seen['stop:missed']), q = len(r.seen['stop:passed']);
  say(Math.abs(want + free - m - q) <= 1 && Math.abs(want - m) <= 1 && Math.abs(free - q) <= 1 && m + q > 0, `stops nowhere: wanted at ${want} and missed ${m}, not wanted at ${free} and passed ${q}`);
  say(!errors.length, `console errors ${JSON.stringify([...new Set(errors)].slice(0, 6))}`);
} catch (e) { bad++; console.log('STOPPED', String(e).slice(0, 600)); } finally { await b.close(); }
process.exit(bad ? 1 : 0);
