// Two test browsers at a time on this laptop, whoever starts them, and only while there is RAM for them: each takes about 2.5 GB. await slot() before launch; it is given back when the process ends.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { execFileSync } from 'node:child_process';
/** macOS keeps little memory free on purpose: what counts is the share the system says is left before it must swap. */
const macRoom = () => { try { return (+/(\d+)%/.exec(execFileSync('memory_pressure', ['-Q'], { encoding: 'utf8' }).split('free percentage')[1])[1] / 100) * os.totalmem() / 1073741824; } catch { return 99; } };
/** GB that programs can still get. */
const room = () => { if (process.platform === 'darwin') return macRoom(); try { return +/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1] / 1048576; } catch { return 99; } };
export async function slot(max = 2) {
  const dir = path.join(os.tmpdir(), 'sgbus-shots'); fs.mkdirSync(dir, { recursive: true }); let mine = null;
  let told = false;
  while (!mine) { const gb = room(), n = gb < 3.5 ? 0 : gb < 7 ? 1 : max; if (!n && !told) { told = true; console.error(`waiting: only ${gb.toFixed(1)} GB of RAM left`); }
    for (let i = 0; i < n && !mine; i++) { const f = path.join(dir, 's' + i); try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); mine = f; } catch { try { process.kill(+fs.readFileSync(f, 'utf8'), 0); } catch { try { fs.unlinkSync(f); } catch {} } } } if (!mine) await new Promise((r) => setTimeout(r, 700 + Math.random() * 600)); }
  process.on('exit', () => { try { fs.unlinkSync(mine); } catch {} }); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
}
/** CHROME, else the newest Chromium that Playwright has put on this machine (npx playwright install chromium). */
function browser() {
  const mac = process.platform === 'darwin', dir = path.join(os.homedir(), mac ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright'), exes = mac ? ['chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'] : ['chrome-linux64/chrome', 'chrome-linux/chrome'];
  let all = []; try { all = fs.readdirSync(dir).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => +b.slice(9) - +a.slice(9)); } catch { /* nothing installed: the launch says so */ }
  for (const d of all) for (const e of exes) { const f = path.join(dir, d, e); if (fs.existsSync(f)) return f; } return path.join(dir, 'chromium', exes[0]);
}
export const CHROME = process.env.CHROME || browser();
export const ARGS = ['--headless=new', process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--mute-audio'];
