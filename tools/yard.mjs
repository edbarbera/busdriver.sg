#!/usr/bin/env node
// The yard tester: drives the bus round the yard beside Shenton Way Terminal with the normal pedals and wheel, walks the captain to the desk and the rest corner and back, and reports what went wrong.
//   node tools/yard.mjs [out] [back] [walk] [stay] [street]     no name = all of them, one after the other, about half a minute
//   out = bay, gate, stand, first stop    back = stand, past the stop, gate, bay    walk = bus, desk, rest, bus    stay = a minute and a half in the bay, on foot and at the wheel: nobody may complain    street = does anybody else come in?
// Ends with exit code 1 when something is wrong. Dev server on BASE (default http://localhost:5180).
import { chromium } from 'playwright-core'; import { slot, CHROME, ARGS } from './slot.mjs';
const all = ['out', 'back', 'walk', 'stay', 'street'], want = process.argv.slice(2).filter((a) => all.includes(a)); await slot();
const b = await chromium.launch({ executablePath: CHROME, headless: false, args: ARGS }); let bad = 0;
try {
  const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage(); let n = 0; p.on('console', (m) => { if (m.type() === 'error' && n++ < 8) { bad++; console.log('error', m.text().slice(0, 300)); } }); p.on('pageerror', (e) => { bad++; console.log('ERR', e.message.slice(0, 300)); });
  await p.goto((process.env.BASE || 'http://localhost:5180') + '/?' + new URLSearchParams({ free: '', mute: '', q: process.env.Q || 'low', dpr: '0.5', hour: '10', at: '-520,2020,-0.73' })); await p.waitForFunction('window.__ready===true', null, { timeout: 60000 });
  await p.evaluate(async () => {
    const plan = await import('/src/world/yard/plan.ts'), { createYard } = await import('/src/game/duty/yard.ts'), g = window.game, bus = g.bus, Y = createYard(g), dt = 1 / 30, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, z) => Math.min(z, Math.max(a, v)), r1 = (v) => +v.toFixed(1);
    const settle = async (s) => { await g.teleport(s.x, s.z, s.h); g.renderer.setAnimationLoop(null); }, uv = (x, z) => plan.toYard(x, z).map(r1);
    /** Everything the game says against us while a test runs. */
    let log = []; for (const e of ['bus:bump', 'offence', 'complaint']) g.events.on(e, (x) => { if (e !== 'complaint' || x.delta > 0) log.push(e === 'bus:bump' ? `bump ${x.what} ${r1(x.speed)} at ${uv(x.x, x.z)}` : `${e} ${x.kind ?? x.why}`); });
    const box = () => { const i = g.world.stops.find((s) => s.code === '03239'); return { x: i.bx, z: i.bz, h: i.heading }; };
    /** The line through the yard as world points, cut from a to b. */
    const line = (bay, a, z) => { const l = plan.way(bay).map(([u, v]) => plan.toWorld(u, v)), near = (s, from = 0) => { let k = from, d = 1e9; for (let i = from; i < l.length; i++) { const e = Math.hypot(l[i].x - s.x, l[i].z - s.z); if (e < d - 0.01) { d = e; k = i; } } return k; }; const i = near(a), j = near(z, i); return l.slice(i, j + 1); };
    /** Metres from the nose to a stop line that is not green, like coach/facts.ts looks at it. */
    const red = () => { const W = g.world, e = W.nearestEdge(bus.x, bus.z, 12, bus.heading, bus.y); if (!e) return Infinity; const back = Math.cos(e.heading - bus.heading) < 0, l = back ? e.edge.sa : e.edge.sb; if (!(l >= 0)) return Infinity; const m = (back ? e.s - l : e.edge.len - l - e.s) - bus.spec.wheelbase / 2 - bus.spec.frontOverhang; return m > -1 && W.signalState(back ? e.edge.a : e.edge.b, back ? e.heading + Math.PI : e.heading) !== 'green' ? Math.max(0, m) : Infinity; };
    /** Follow points with wheel and pedals, stop at the end; `by` = places to pass on the way. */
    const drive = (l, by, top = 14 / 3.6) => {
      const S = bus.spec, L = S.wheelbase, i = g.input, seen = {}, off = new Set(); let k = 0, t = 0, still = 0, stuck = 0, wide = 0, rough = 0; log = [];
      const last = l[l.length - 1], end = Math.atan2(last.x - l[l.length - 2].x, last.z - l[l.length - 2].z); for (let q = 1; q < 12; q++) l.push({ x: last.x + Math.sin(end) * q, z: last.z + Math.cos(end) * q });
      for (; t < 150; t += dt) {
        const s = Math.sin(bus.heading), c = Math.cos(bus.heading), rx = bus.x - s * L / 2, rz = bus.z - c * L / 2; let d = 1e9; for (let q = k; q < Math.min(l.length, k + 14); q++) { const e = Math.hypot(l[q].x - bus.x, l[q].z - bus.z); if (e < d) { d = e; k = q; } } wide = Math.max(wide, d);
        const left = (last.x - bus.x) * Math.sin(end) + (last.z - bus.z) * Math.cos(end), close = k > l.length - 26; let q = k; while (q < l.length - 1 && Math.hypot(l[q].x - rx, l[q].z - rz) < 7.4) q++; const dx = l[q].x - rx, dz = l[q].z - rz, lx = c * dx - s * dz, lz = s * dx + c * dz, v = bus.speed, most = Math.min(0.74, Math.atan((L * 3.4) / Math.max(1, v * v)));
        i.steer = clamp(-Math.atan2(2 * L * lx, lx * lx + lz * lz) / most, -1, 1); let vt = Math.min(top, close ? Math.sqrt(2 * 0.9 * Math.max(0, left - 0.15)) : top); let block = false; for (const o of g.traffic.cars) { const ex = o.x - bus.x, ez = o.z - bus.z, f = s * ex + c * ez, a = c * ex - s * ez; if (f > 5 && f < 20 && Math.abs(a) < 2.4) block = true; } if (g.peds.near(bus.x + s * 10, bus.z + c * 10, 2.2)) block = true; for (let q = k + 6; q < Math.min(l.length, k + 15); q++) if (g.peds.near(l[q].x, l[q].z, 1.9)) block = true; const stop = red(); if (stop < 40) { vt = Math.min(vt, Math.sqrt(2 * 0.9 * Math.max(0, stop - 1))); if (vt < 0.3) { vt = 0; block = true; } } if (block) vt = 0;
        i.handbrake = false; if (v < vt - 0.2) { i.throttle = clamp((vt - v) * 0.6, 0.15, 0.7); i.brake = 0; } else { i.throttle = 0; i.brake = v > vt + 0.15 || vt < 0.1 ? clamp((v - vt) * 0.5, 0.15, 1) : 0; }
        if (close && left < 0.35 && Math.abs(v) < 0.15) break; if (Math.abs(v) < 0.2 && !block && !close) { still += dt; if (still > 4) { stuck++; still = 0; } } else still = 0;
        for (const [n, w] of Object.entries(by)) seen[n] = Math.min(seen[n] ?? 1e9, Math.hypot(w.x - bus.x, w.z - bus.z)); const f = S.wheelbase / 2; for (const [a, z] of [[1, f], [-1, f], [1, -f], [-1, -f]]) { const x = bus.x + c * a * 1.05 + s * z, zz = bus.z - s * a * 1.05 + c * z, m = g.world.surface(x, zz); if (m !== 'road') { rough++; off.add(`${m} ${uv(x, zz)}`); } }
        window.step(dt);
      }
      i.steer = i.throttle = 0; i.brake = 0; return { seconds: r1(t), arrived: t < 150, end: { off: r1(Math.hypot(last.x - bus.x, last.z - bus.z)), turned: +wrap(end - bus.heading).toFixed(2) }, passed: Object.fromEntries(Object.entries(seen).map(([a, z]) => [a, r1(z)])), widest: r1(wide), wheelsOffRoad: rough, where: [...off].slice(0, 6), stuck, log };
    };
    const walkTo = (to, t = 30) => { const i = g.input, me = g.me, from = uv(me.x, me.z); let k = 0, slip = 0; for (; k < t && Math.hypot(to.x - me.x, to.z - me.z) > 0.35; k += dt) { const a = Math.atan2(to.x - me.x, to.z - me.z); walkStep(a); if (g.foot.stuck > 0.6) slip += dt; } i.moveX = i.moveY = 0; return { from, seconds: r1(k), left: r1(Math.hypot(to.x - me.x, to.z - me.z)), stuck: r1(slip) }; };
    /** The stick is read against the picture, so the picture looks where he goes. */
    const cam = g.camera, walkStep = (a) => { cam.rotation.set(0, a + Math.PI, 0); cam.updateMatrixWorld(true); g.input.moveX = 0; g.input.moveY = 0.8; window.step(dt); };
    /** Where he gets on and off. */
    const door = () => { const v = new THREE.Vector3(); bus.toWorld(bus.spec.width / 2 + 0.55, 0, 4.55, v); return { x: v.x, z: v.z }; };
    const out = async () => { g.foot.exit(); for (let k = 0; k < 8 / dt && !(g.foot.state === 'walk' && g.view === 'walk'); k++) window.step(dt); return g.view === 'walk'; };
    window.T = {
      async out() { await settle(Y.bay); return drive(line(true, Y.bay, box()), { gate: Y.gate, stand: Y.stand }); },
      async back() { await settle(Y.stand); const l = plan.way(true).map(([u, v]) => plan.toWorld(u, v)), first = []; for (let u = -30; u < 46; u++) first.push(plan.toWorld(u, u < 0 ? -4.75 + (u + 30) * 0.02 : -4.1)); let k = 0, d = 1e9; l.forEach((q, i) => { const e = Math.hypot(q.x - Y.bay.x, q.z - Y.bay.z); if (e < d) { d = e; k = i; } }); return drive([...first, ...l.slice(1, k + 1)], { stop: box(), gate: Y.gate }); },
      async walk() { await settle(Y.bay); log = []; for (let k = 0; k < 20; k++) window.step(dt); const left = await out(), at = uv(g.me.x, g.me.z), desk = walkTo(Y.desk), rest = walkTo(Y.rest), back = walkTo(door()); g.foot.enter(); for (let k = 0; k < 6 / dt && g.view === 'walk'; k++) window.step(dt); return { gotOff: left, at, desk, rest, back, aboard: g.mode === 'drive', log }; },
      async stay() { await settle(Y.bay); log = []; const said = []; const un = g.events.on('say', (e) => said.push(e.line)); for (let k = 0; k < 45 / dt; k++) window.step(dt); const tow = g.coach.prompt?.text ?? null; const off = await out(); for (let k = 0; k < 45 / dt; k++) window.step(dt); un(); return { tow, gotOff: off, said, log }; },
      async street() { await settle(Y.stand); log = []; const cars = new Set(), people = new Set(); let near = 0, queue = 0; for (let k = 0; k < 90 / dt; k++) { window.step(dt); if (k % 10) continue; let q = 0; for (const c of g.traffic.cars) { const [u, v] = plan.toYard(c.x, c.z); if (v > 1 && v < 48 && u > -75 && u < 95) cars.add(`${c.h.kind} ${uv(c.x, c.z)}`); if (u < -34 && u > -80 && v < -2.5 && v > -8 && Math.abs(c.speed) < 0.3) q++; if (Math.abs(u) < 90 && v < 0 && v > -22) near++; } queue = Math.max(queue, q); for (let u = -50; u < 82; u += 4) for (let v = 12; v < 46; v += 4) { const w = plan.toWorld(u, v), o = g.peds.near(w.x, w.z, 2); if (o) people.add(uv(o.x, o.z).join()); } } return { carsInside: [...cars].slice(0, 8), peopleInside: [...people].slice(0, 8), carsSeen: near, longestQueueBehindStand: queue, log }; },
    };
  });
  for (const t of want.length ? want : all) {
    const t0 = Date.now(), r = await p.evaluate(`T.${t}()`), wrong = []; if ('arrived' in r) { if (!r.arrived) wrong.push('did not arrive'); if (r.end.off > 0.8) wrong.push('stopped away from the place'); if (Math.abs(r.end.turned) > 0.12) wrong.push('not straight'); for (const [k, d] of Object.entries(r.passed)) if (d > 1.5) wrong.push(`passed ${k} at ${d} m`); if (r.wheelsOffRoad) wrong.push('wheels off the road'); if (r.stuck) wrong.push('stuck'); }
    if (t === 'walk') { for (const k of ['desk', 'rest', 'back']) if (r[k].left > 0.4) wrong.push('cannot reach ' + k); if (!r.gotOff || !r.aboard) wrong.push('cannot get off or on'); } if (t === 'stay' && (r.tow || !r.gotOff)) wrong.push('towed or locked in'); if (t === 'street' && (r.carsInside.length || r.peopleInside.length)) wrong.push('somebody came in'); if (r.log.length) wrong.push('the game complained');
    bad += wrong.length; console.log(wrong.length ? 'BAD ' : 'ok  ', t, wrong.join(', '), JSON.stringify(r), `${Date.now() - t0} ms`);
  }
} finally { await b.close(); } process.exit(bad ? 1 : 0);
