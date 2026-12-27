// The route tester: a robot captain drives whole routes and reports bumps, stuck places and how well it stopped. node tools/routes.mjs 106 147 ...
import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
import { slot, CHROME, ARGS } from './slot.mjs'; await slot();
const exe = CHROME, b = await chromium.launch({ executablePath: exe, headless: false, args: ARGS });
const p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage(); let n = 0; p.on('console', (m) => { if (m.type() === 'error' && n++ < 8) console.log('error', m.text().slice(0, 300)); }); p.on('pageerror', (e) => console.log('ERR', e.message.slice(0, 300)));
await p.goto((process.env.BASE || 'http://localhost:5180') + '/?free&mute&q=low&dpr=0.5', { waitUntil: 'load' }); for (let k = 0; ; k++) { try { await Promise.race([p.waitForFunction('window.__ready===true', null, { timeout: 60000 }), p.waitForEvent('pageerror', { timeout: 60000 }).then((e) => { throw e; })]); break; } catch (e) { if (k) { console.error('page does not start:', e.message); process.exit(1); } console.log('page not ready, again'); await p.reload(); } } // somebody may be halfway through an edit
for (const id of process.argv.slice(2)) { const r = await p.evaluate(`(async()=>{ await robot.start('${id}'); let ms=0; for(let k=0;k<60&&robot.on;k++){ ms=robot.sim(15); await new Promise(r=>setTimeout(r,120)); const t0=performance.now(); while(!game.stream.ready(bus.x,bus.z,200)&&performance.now()-t0<9000) await new Promise(r=>setTimeout(r,50)); } robot.on=false; return {ms, ...robot.report}; })()`).catch((e) => String(e)); console.log(JSON.stringify(r)); }
await b.close();
