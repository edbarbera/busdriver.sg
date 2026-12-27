// The bus under you: engine, gearbox noises, tyres and rattles, driven by EngineFeed.
import { clamp } from './dsp.ts';
import { RPMS, type LoopName } from './loops.ts';
import { Knob, type Loop, type Mixer } from './mixer.ts';

export interface EngineFeed { rpm: number /*0..1*/; load: number /*0..1*/; speed: number /*m/s, negative = reversing*/; retarder: number; electric: boolean; inside: boolean /* cockpit view: muffled, more rattle */; wetRoad: number;
  time: number /* game clock, s: keeps the sound of the wipers on the blades one sees */; steer: number /* front wheels, rad, either way */; wipe: number /* sweeps there and back per second, 0 = off */; pax: number /* people on board */ }
const IDLE = 600, TOP = 2150, NB = RPMS.length;
const ROAD: LoopName[] = ['tyres', 'wetroad', 'rattle', 'scrub', 'crowd'];

export class Engine {
  private m: Mixer; private lp: BiquadFilterNode; private cut: Knob; private body: GainNode; private vol: Knob; private run: Partial<Record<LoopName, Loop>> = {}; private bands: Loop[] = []; private kind: '' | 'diesel' | 'electric' = ''; private beep: Loop | null = null;
  on = false; private t = -1; private boost = 0; private load = 0; private rpm = 0; private slowRpm = 0; private moving = false; private spin = 0; private hunt = 0; private level = 1; private v = 0; private dec = 0; private hardT = 0; private squealAt = -99; private stoodAt = 0; private time = -1; private blade = 0;
  constructor(m: Mixer) {
    this.m = m; this.lp = m.ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.4; this.cut = new Knob(this.lp.frequency, 7000, 60); this.body = m.ctx.createGain(); this.vol = new Knob(this.body.gain, 0); this.lp.connect(this.body); this.body.connect(m.world);
  }
  power(on: boolean, now: number) { if (on === this.on) return; this.on = on; if (on) { if (this.kind !== 'electric') this.m.shot('starter', 1, 1, 0, now); this.spin = now + (this.kind === 'electric' ? 0.1 : 0.85); } else { this.vol.to(0, now, 0.22); this.m.shot('air_puff', 1.2, 0.9, 0, now + 0.35); } }
  /** Overall level, e.g. 0 while on foot far from the bus. */
  setLevel(v: number) { this.level = v; }
  private need(k: LoopName, now: number, to: AudioNode) { const l = this.run[k] ?? this.m.loop('loop/' + k, to, now); if (l) this.run[k] = l; return l; }
  private drop(k: LoopName, now: number) { const l = this.run[k]; if (l) { this.m.end(l, now, 0.4); delete this.run[k]; } }
  /** All eight engine loops start on the same sample and always bend by the same factor, so their firing strokes stay in step and blend instead of beating. */
  private build(kind: 'diesel' | 'electric', now: number) {
    const b = this.m.bank.bufs; if (kind === 'diesel' ? !b.has('loop/eng3p') || !b.has('loop/eng0c') : !b.has('loop/ev_motor')) return false;
    if (kind === 'diesel') { const at = now + 0.02, ls = RPMS.flatMap((r, i) => [this.m.loop(`loop/eng${i}c`, this.lp, at, IDLE / r), this.m.loop(`loop/eng${i}p`, this.lp, at, IDLE / r)]); if (ls.some((l) => !l)) return false; this.bands = ls as Loop[]; this.drop('ev_motor', now); this.drop('ev_hum', now); }
    else { this.bands.forEach((l) => this.m.end(l, now)); this.bands = []; this.drop('turbo', now); }
    this.kind = kind; return true;
  }
  feed(f: EngineFeed, now: number) {
    if (this.t >= 0 && now - this.t < 0.024) return; const dt = this.t < 0 ? 0.03 : Math.min(0.2, now - this.t); this.t = now; const kind = f.electric ? 'electric' : 'diesel'; if (this.kind !== kind && !this.build(kind, now)) return;
    const v = Math.abs(f.speed), going = this.on && now > this.spin, k = 1 - Math.exp(-dt * 9), was = this.load;
    this.load += (clamp(f.load, 0, 1) - this.load) * k; this.rpm += (clamp(f.rpm, 0, 1.1) - this.rpm) * (1 - Math.exp(-dt * 14)); this.slowRpm += (this.rpm - this.slowRpm) * (1 - Math.exp(-dt * 4)); this.hunt += dt;
    if (!f.electric) {
      const idle = Math.max(0, 1 - this.rpm * 9), R = (IDLE + (TOP - IDLE) * this.rpm) * (1 + idle * 0.014 * Math.sin(this.hunt * 2.1) * Math.sin(this.hunt * 0.63)) * (going ? 1 : 0.55); let i = 0; while (i < NB - 2 && R > RPMS[i + 1]) i++;
      const x = clamp(Math.log(R / RPMS[i]) / Math.log(RPMS[i + 1] / RPMS[i]), 0, 1), p = 0.12 + 0.88 * this.load;
      if (Math.abs(R - this.lastR) > 2) { this.lastR = R; for (let b = 0; b < NB; b++) for (let s = 0; s < 2; s++) this.bands[b * 2 + s].src.playbackRate.setTargetAtTime(R / RPMS[b], now, 0.05); }
      for (let b = 0; b < NB; b++) { const w = b === i ? Math.pow(1 - x, 0.7) : b === i + 1 ? Math.pow(x, 0.7) : 0; this.bands[b * 2].vol.to(w * (1 - p), now, 0.05); this.bands[b * 2 + 1].vol.to(w * p, now, 0.05); }
      this.boost += (this.load * clamp(this.rpm * 1.5, 0, 1) - this.boost) * (1 - Math.exp(-dt * 2.2)); const tb = this.need('turbo', now, this.lp); if (tb) { tb.rate.to(0.5 + 0.8 * this.boost, now, 0.12); tb.vol.to(going ? 0.075 * this.boost * this.boost : 0, now, 0.1); }
      if (going && this.boost > 0.42 && was - this.load > 0.05) { this.m.shot('air_puff', this.boost * 0.9, 1.25, 0, now); this.boost *= 0.6; }
      // The gearbox: revs drop fast while the bus is pulling.
      if (going && v > 2 && this.slowRpm - this.rpm > 0.075 && now - this.shiftAt > 1.1) { this.shiftAt = now; this.m.shot('shift', 0.7 + 0.5 * this.load, 1, 0, now); }
      this.vol.to(going ? this.level * (f.inside ? 0.41 : 0.41) * (0.42 + 0.3 * this.rpm + 0.38 * this.load) : 0, now, going ? 0.07 : 0.18);
    } else {
      const mo = this.need('ev_motor', now, this.lp), hu = this.need('ev_hum', now, this.lp); if (mo) { mo.rate.to(0.22 + v / 9.5, now, 0.08); mo.vol.to(clamp(v / 2.5, 0, 1) * (0.1 + 0.3 * this.load + 0.22 * f.retarder), now, 0.08); } if (hu) hu.vol.to(0.3, now, 0.2);
      this.vol.to(going ? this.level * (f.inside ? 0.62 : 0.6) : 0, now, 0.12);
    }
    this.cut.to(f.inside ? 620 + 900 * this.load * this.rpm + (f.electric ? 900 : 0) : 7000, now, 0.12);
    const rt = f.retarder > 0.02 && v > 1 && !f.electric ? this.need('retarder', now, this.m.world) : this.run.retarder; if (rt) { rt.rate.to(0.42 + v / 13, now, 0.08); rt.vol.to(this.on ? this.level * f.retarder * clamp((v - 1) / 6, 0, 1) * (f.inside ? 0.12 : 0.1) : 0, now, 0.1); }
    const s = clamp(v / 17, 0, 1.3); this.road(ROAD[0], v > 0.3, 0.55 + s * 0.65, Math.pow(s, 1.3) * (f.inside ? 0.2 : 0.22), now); this.road(ROAD[1], f.wetRoad > 0.03 && v > 0.5, 0.7 + s * 0.4, f.wetRoad * Math.pow(s, 1.1) * (f.inside ? 0.08 : 0.24), now);
    this.road(ROAD[2], f.inside && going, 0.85 + 0.3 * s, 0.08 + 0.12 * Math.max(0, 1 - this.rpm * 7) + 0.6 * Math.min(1, s * 1.2) + 0.12 * this.load, now);
    const lock = clamp((Math.abs(f.steer) - 0.4) / 0.3, 0, 1) * clamp(v / 1.2, 0, 1) * clamp((6.5 - v) / 3, 0, 1); this.road(ROAD[3], lock > 0.02, 0.85 + 0.05 * v, lock * (1 - 0.6 * f.wetRoad) * (f.inside ? 0.11 : 0.16), now); // the rear tyres are dragged round a tight corner
    this.road(ROAD[4], f.inside && f.pax > 2, 0.93 + 0.03 * Math.sin(now / 17), 0.3 * Math.sqrt(Math.min(1, f.pax / 80)) * (0.85 + 0.15 * Math.sin(now / 7.3)), now); // passengers behind the captain
    this.brakes(f, v, dt, now); this.wipers(f, now);
    const back = f.speed < -0.25 && this.on; if (back && !this.beep) { this.beep = this.m.loop('reverse', this.m.world, now); this.beep?.vol.to(0.15 * (f.inside ? 0.5 : 1), now, 0.005); } else if (!back && this.beep) { this.m.end(this.beep, now, 0.05); this.beep = null; }
  }
  /** Air at every stop and when she is let go again. Linings only sing at the end of a real emergency stop. */
  private brakes(f: EngineFeed, v: number, dt: number, now: number) {
    const near = this.level * (f.inside ? 0.6 : 1); this.dec += ((this.v - v) / dt - this.dec) * (1 - Math.exp(-dt * 6)); this.v = v; this.hardT = this.dec > 4.6 && this.dec < 14 ? this.hardT + dt : v > 4 || v < 0.1 ? 0 : this.hardT;
    if (this.hardT > 2.1 && v < 3.6 && now - this.squealAt > 40) { this.squealAt = now; this.hardT = 0; this.m.shot('brake_squeal', near * 0.45, 0.9 + 0.12 * Math.random(), 0, now); }
    if (v > 1.5) this.moving = true; else if (this.moving && v < 0.1) { this.moving = false; if (this.on) { this.m.shot('air_brake', near * (0.8 + 0.2 * Math.random()), 0.94 + 0.12 * Math.random(), 0, now + 0.12); if (f.inside && Math.random() < 0.3) this.m.shot('creak', 0.3 + 0.2 * Math.random(), 0.85 + 0.2 * Math.random(), 0, now + 0.3); } }
    if (v < 0.1) { if (!this.stoodAt) this.stoodAt = now; } else if (v > 0.25 && this.stoodAt) { if (this.on && now - this.stoodAt > 2.5) this.m.shot('air_puff', near * (1.1 + 0.3 * Math.random()), 0.72 + 0.12 * Math.random(), 0, now); this.stoodAt = 0; }
  }
  /** Runs the same clock as the blades in game/drive.ts, and swishes once for each way across. */
  private wipers(f: EngineFeed, now: number) {
    if (this.time < 0) this.blade = (f.time * f.wipe) % 1; /* sound wakes up later than the game: in steady rain the blades have been going since its start */ const dt = this.time < 0 ? 0 : clamp(f.time - this.time, 0, 0.5), was = this.blade; this.time = f.time; let b = was; if (f.wipe) b = (b + dt * f.wipe) % 1; else if (b > 0) b = b + dt * 0.8 >= 1 ? 0 : b + dt * 0.8; this.blade = b;
    const back = was < 0.5 && b >= 0.5, out = b > 0 && (was === 0 || b < was); if (f.inside && (back || out)) this.m.shot('wiper_swipe', this.level * (0.8 + 0.25 * Math.random()) * Math.sqrt(0.6 / Math.max(0.6, f.wipe)) /* the more often, the softer */, clamp(Math.pow(1.24 * (f.wipe || 0.8), 0.6), 0.8, 1.35) * (back ? 0.95 : 1), back ? 0.12 : -0.12, now);
  }
  private lastR = IDLE; private shiftAt = -9;
  private road(k: LoopName, want: boolean, rate: number, vol: number, now: number) { const l = want ? this.need(k, now, this.m.world) : this.run[k]; if (!l) return; l.rate.to(rate, now, 0.1); l.vol.to(want ? vol * this.level : 0, now, 0.12); if (!want && l.vol.last === 0) { this.m.end(l, now, 0.5); delete this.run[k]; } }
}
