// How the bus answers to real key presses: steering, taps, brakes, engine, and what the riders say to it. node tools/feel.mjs ; env BUS=single|double|retro, ONLY=steer,tap,brake,go,riders (any of them)
import { chromium } from 'playwright-core';
import { slot, CHROME, ARGS } from './slot.mjs'; await slot();
const E = process.env, b = await chromium.launch({ executablePath: CHROME, headless: false, args: ARGS }), p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage(); let n = 0;
p.on('console', (m) => { if (m.type() === 'error' && n++ < 8) console.log('error', m.text().slice(0, 300)); }); p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 300)));
await p.goto((E.BASE || 'http://localhost:5180') + '/?free&mute&q=low&dpr=0.5', { waitUntil: 'load' }); await p.waitForFunction('window.__ready===true', null, { timeout: 90000 });
if (E.BUS) await p.evaluate(`game.bus.setKind('${E.BUS}')`);
const out = await p.evaluate(async (only) => {
  const g = window.game, W = g.world, H = 1 / 30, R = [], x0 = g.bus.x, z0 = g.bus.z, on = new Set(), want = (k) => !only || only.split(',').includes(k); robot.on = false;
  const key = (c, d) => { if (d === on.has(c)) return; d ? on.add(c) : on.delete(c); dispatchEvent(new KeyboardEvent(d ? 'keydown' : 'keyup', { code: c })); };
  // an endless flat car park: nothing to hit, so only the bus is measured
  const real = { pushOut: W.pushOut, surface: W.surface, groundY: W.groundY, soft: g.stream.soft, beyond: W.beyond, density: g.traffic.density };
  Object.assign(W, { pushOut: () => false, surface: () => 'road', groundY: () => 0, beyond: () => true }); g.stream.soft = () => {}; g.traffic.density = 0; g.peds.density = 0; g.peds.near = () => null; g.traffic.clear(x0, z0, 9999); g.law.update = () => {}; g.happen.update = () => {};
  /** keys(t) = codes that are down; look(t, bus) sees every step. */
  const play = (kmh, secs, keys, look) => { for (const c of [...on]) key(c, false); g.input.read(1); g.bus.place(x0, z0, 0); g.bus.speed = kmh / 3.6; robot.sim(secs, (t) => { if (t > 0 && look(t, g.bus)) return true; const k = keys(t); for (const c of [...on]) if (!k.includes(c)) key(c, false); for (const c of k) key(c, true); g.input.read(H); return false; }); };
  const hold = (kmh, b) => (Math.abs(b.speed) * 3.6 < kmh ? ['KeyW'] : []), f = (x, d = 2) => +x.toFixed(d);
  if (want('steer')) for (const v of [10, 20, 40, 60]) {
    const y = [], a = [], w = []; play(v, 3.2, (t) => ['KeyA', ...hold(v, g.bus)], (t, b) => { y.push(b.yaw); w.push(b.steer); a.push(b.speed * b.yaw); return false; }); const at = (l, k, end) => { const i = l.findIndex((x) => x >= k * end); return f((i + 1) * H); }, i1 = Math.round(0.9 / H), e = y[i1];
    let left = 0, off = 0, back = 0; play(v, 4, (t) => [...(t < 0.9 ? ['KeyA'] : []), ...hold(v, g.bus)], (t, b) => { if (t >= 0.9) { if (!left) left = b.yaw; if (!off && b.yaw < left * 0.1) off = t - 0.9; back = Math.min(back, b.yaw); } return false; });
    R.push(`steer ${v} km/h: wheels at 50 ms ${f((w[1] / w[i1]) * 100, 0)}%, yaw 63% ${at(y, 0.63, e)} s, 90% ${at(y, 0.9, e)} s, lateral ${f(a[i1])} after 0.9 s, ${f(Math.max(...a))} after 3 s, radius at 0.9 s ${f(v / 3.6 / e, 1)} m, let go: yaw down to 10% in ${f(off)} s, overshoot ${f((-back / e) * 100, 1)}%`);
  }
  if (want('tap')) for (const v of [30, 45]) for (const ms of [80, 150, 300]) { let dx = 0, h = 0, l = 0; play(v, 2, (t) => [...(t < ms / 1000 ? ['KeyA'] : []), ...hold(v, g.bus)], (t, b) => { dx = b.x - x0; h = b.heading; l = Math.max(l, b.speed * b.yaw); return false; }); R.push(`tap ${ms} ms at ${v} km/h: ${f(dx)} m to the side after 2 s, heading ${f(h * 57.3, 1)} deg, peak lateral ${f(l)}`); }
  if (want('brake')) for (const [name, v, keys] of [['tap 200 ms', 50, (t) => (t < 0.2 ? ['KeyS'] : [])], ['S held', 50, () => ['KeyS']], ['S held', 30, () => ['KeyS']], ['S held', 70, () => ['KeyS']], ['S + Space', 50, () => ['KeyS', 'Space']], ['Space', 50, () => ['Space']]]) {
    let pk = 0, T = 0, u = v / 3.6, jerkEnd = 0, was = 0; const c = []; play(v, name[0] === 't' ? 1 : 14, keys, (t, b) => { const d = (u - b.speed) / H; u = b.speed; pk = Math.max(pk, d); if (t >= (c.length + 1) * 0.5) c.push(f(d, 1)); if (u < 0.02) { T = t; jerkEnd = was; return true; } was = d; return false; });
    R.push(`${name} from ${v} km/h: peak ${f(pk)} m/s2, ${T ? `stops in ${f(T, 1)} s and ${f(g.bus.z - z0, 1)} m, last step ${f(jerkEnd, 1)} m/s2` : `then ${f(u * 3.6, 1)} km/h`}, every 0.5 s: ${c.join(' ')}`);
  }
  if (want('go')) { let t30 = 0, t50 = 0, pk = 0, top = 0, u = 0; play(0, 70, () => ['KeyW'], (t, b) => { pk = Math.max(pk, (b.speed - u) / H); u = b.speed; if (!t30 && u > 30 / 3.6) t30 = t; if (!t50 && u > 50 / 3.6) t50 = t; top = u * 3.6; return Math.abs(b.z - z0) > 1500; }); R.push(`W held: 30 km/h in ${f(t30, 1)} s, 50 in ${f(t50, 1)} s, peak ${f(pk)} m/s2, ${f(top, 0)} km/h after 1.5 km`); let z = 0; play(0, 4, () => ['KeyS'], (t, b) => { z = b.speed; return false; }); R.push(`S held at rest for 4 s: ${f(z)} m/s`); }
  if (want('riders')) { // a bus full of people on a working day: who says what, who falls, what it costs
    const { LINES } = await import('/src/game/lines.ts'), { blankTally } = await import('/src/game/shift/notes.ts'), said = [], cries = [], held = [], kinds = ['uncle', 'auntie', 'makcik', 'student_m', 'student_f', 'office_m', 'office_f', 'nsf', 'akka', 'anneh'];
    g.events.on('say', (e) => { if (e.who !== 'boss' && e.who !== 'dj') said.push(e.line); }); g.hud.bubble = (id, text) => { if (id.startsWith('cry') && !cries.includes(text)) cries.push(text); };
    g.voices = { pick: (sit, who) => { const l = LINES[sit].filter((x) => !who || x.who.includes(who)); return l[Math.floor(Math.random() * l.length)] ?? null; }, say: (l, who, pos) => { if (!pos) g.events.emit('say', { who, line: l.text, from: 'bus' }); }, busy: () => false, announce() {}, setListener() {} };
    const spawn = g.crowd.spawn; g.crowd.spawn = (k, s) => { const h = spawn.call(g.crowd, k, s); if (h) held.push(h); return h; }; let complaints = 0; const add = g.law.add; g.law.add = (n, why) => { if (n > 0) complaints += n; add(n, why); };
    const r = W.routes.find((q) => q.id === '121'), duty = g.duty;
    const ride = (name, secs, kmh, keys, on2 = true) => { for (const c of [...on]) key(c, false); g.input.read(1); g.duty = new Proxy(duty, { get: (t, k) => (k === 'on' ? true : k === 'late' ? 0 : t[k]) }); g.shift.stop(); g.pax.reset(); held.length = 0; g.bus.place(x0, z0, 0);
      g.shift.start(r, 0, { next: 3, first: 0, done: r.stops.map(() => ''), score: 0, combo: 0, comfort: 1, along: r.stopS[3] - 40, tally: blankTally(), n: [0, 0, 0, 0, 0, 0, 0, 0, 0], riders: Array.from({ length: 44 }, (_, i) => [kinds[i % 10], 1000 + i * 77, 20]) }); g.pax.update(H); said.length = cries.length = 0; complaints = 0; g.bus.speed = kmh / 3.6; let fell = 0, sway = 0, low = 1;
      robot.sim(secs, (t) => { const k = keys(t); for (const c of [...on]) if (!k.includes(c)) key(c, false); for (const c of k) key(c, true); g.input.read(H); if (Math.abs(g.bus.z - z0) > 300 || Math.abs(g.bus.x - x0) > 300) { g.bus.x = x0; g.bus.z = z0; } for (const h of held) if (h.anim === 'fall') fell += H; low = Math.min(low, g.shift.comfort); return false; });
      R.push(`${name}: comfort ${f(g.shift.comfort)} (lowest ${f(low)}), ${g.pax.aboard} on board, complaint ${f(complaints)}, on the floor ${f(fell, 1)} person-seconds, said ${JSON.stringify(said)}, cries ${JSON.stringify(cries)}`); g.duty = duty; };
    const leg = (T, a, stop) => (t) => { const u = t % T; return u < a ? ['KeyW'] : u > T - stop ? ['KeyS'] : []; };
    ride('5 min of stop and go, W and S only', 300, 0, leg(40, 10, 9)); ride('3 min with a corner every 20 s at 30 km/h', 180, 30, (t) => [...(t % 20 < 1.6 ? [t % 40 < 20 ? 'KeyA' : 'KeyD'] : []), ...hold(30, g.bus)]);
    ride('one S + Space from 50', 15, 50, (t) => (t < 1 ? ['KeyW'] : ['KeyS', 'Space'])); ride('4 min, S + Space every 25 s', 240, 0, (t) => (t % 25 < 12 ? ['KeyW'] : ['KeyS', 'Space'])); ride('60 s of weaving at 45', 60, 45, (t) => [t % 1.2 < 0.6 ? 'KeyA' : 'KeyD', ...hold(45, g.bus)]);
  }
  Object.assign(W, real); return R;
}, E.ONLY || ''); console.log(out.join('\n')); await b.close();
