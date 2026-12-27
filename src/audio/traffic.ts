// Other vehicles, heard: engine and tyres of the nearest few, louder and to one side as they come by. Four voices at most, whatever the street holds.
import { clamp } from './dsp.ts';
import type { LoopName } from './loops.ts';
import { Knob, type Loop, type Mixer } from './mixer.ts';

/** What a vehicle has to tell. game/api.ts Car fits. */
export interface Heard { x: number; z: number; speed: number; parked: boolean; h: { kind: string; y: number } }
/** idle, top: playback rate standing and at the end of a gear. gears: m/s at which each begins. far: how many metres away it still counts, against a car's 1. */
interface Sort { loop: LoopName; idle: number; low: number; top: number; gears: number[]; quiet: number; loud: number; tyres: number; far: number }
const CAR: Sort = { loop: 'petrol', idle: 0.55, low: 0.72, top: 1.25, gears: [0, 5, 10, 16, 24], quiet: 0.07, loud: 0.16, tyres: 0.3, far: 1 };
const HEAVY: Sort = { loop: 'eng1c', idle: 0.7, low: 0.95, top: 1.5, gears: [0, 3, 6, 9.5, 14, 20], quiet: 0.17, loud: 0.3, tyres: 0.36, far: 1.5 };
const BIKE: Sort = { loop: 'moto', idle: 0.5, low: 0.85, top: 1.6, gears: [0, 4, 8, 12.5, 18, 26], quiet: 0.07, loud: 0.2, tyres: 0.1, far: 1.2 };
const sortOf = (k: string) => (k === 'motorbike' || k === 'delivery' ? BIKE : k === 'lorry' || k === 'truck' || k === 'cement' || k.startsWith('bus') ? HEAVY : CAR);
const REACH = 46, NEAR = 4;

interface Voice { car: Heard | null; sort: Sort; eng: Loop | null; road: Loop | null; pan: StereoPannerNode; side: Knob; d: number; away: number; v: number; acc: number; tune: number; free: number }
export class Passing {
  private m: Mixer; private lp: BiquadFilterNode; private cut: Knob; private voices: Voice[]; private t = -1; private pickAt = 0; private x = 0; private y = 0; private z = 0;
  constructor(m: Mixer) {
    this.m = m; this.lp = m.ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.3; this.lp.connect(m.world); this.cut = new Knob(this.lp.frequency, 9000, 40);
    this.voices = [0, 1, 2, 3].map(() => { const pan = m.ctx.createStereoPanner(); pan.connect(this.lp); return { car: null, sort: CAR, eng: null, road: null, pan, side: new Knob(pan.pan, 0, 0.02), d: 0, away: 0, v: 0, acc: 0, tune: 1, free: 0 }; });
  }
  private dist(c: Heard) { const dx = c.x - this.x, dy = c.h.y + 0.8 - this.y, dz = c.z - this.z; return Math.sqrt(dx * dx + dy * dy + dz * dz); }
  private drop(o: Voice, now: number) { if (o.eng) this.m.end(o.eng, now, 0.2); if (o.road) this.m.end(o.road, now, 0.2); o.eng = o.road = o.car = null; o.free = now + 0.35; } // the old sound fades on the same panner, so a moment of rest before the next
  private held(c: Heard) { for (const o of this.voices) if (o.car === c) return true; return false; }
  /** Who is worth hearing. A newcomer must be clearly nearer than the one he pushes out, or two cars side by side would swap for ever. */
  private pick(cars: readonly Heard[], now: number) {
    for (const o of this.voices) if (o.car && (o.car.parked || this.dist(o.car) > REACH * 1.15 || cars.indexOf(o.car) < 0)) this.drop(o, now);
    let best: Heard | null = null, bd = REACH; for (const c of cars) { if (c.parked) continue; const d = this.dist(c); if (d < REACH && d / sortOf(c.h.kind).far < bd && !this.held(c)) { bd = d / sortOf(c.h.kind).far; best = c; } }
    if (!best) return; let worst: Voice | null = null, wd = 0; for (const o of this.voices) { if (!o.car) { if (now < o.free) continue; worst = o; wd = Infinity; break; } const d = o.d / o.sort.far; if (d > wd) { wd = d; worst = o; } }
    if (!worst || bd * 1.4 > wd) return; if (worst.car) { this.drop(worst, now); return; } // its place is taken on a later round
    const s = sortOf(best.h.kind), eng = this.m.loop('loop/' + s.loop, worst.pan, now, s.idle, Math.random() * 2); if (!eng) return;
    worst.car = best; worst.sort = s; worst.eng = eng; worst.d = this.dist(best); worst.away = worst.acc = 0; worst.v = Math.abs(best.speed); worst.tune = 0.92 + 0.16 * Math.random();
  }
  /** Every frame: the vehicles of the street, where the ear is and which way its right points. */
  feed(cars: readonly Heard[], x: number, y: number, z: number, rx: number, rz: number, inside: boolean, now: number) {
    if (this.t >= 0 && now - this.t < 0.024) return; const dt = this.t < 0 ? 0.03 : Math.min(0.2, now - this.t); this.t = now; this.x = x; this.y = y; this.z = z; this.cut.to(inside ? 700 : 9000, now, 0.12);
    if (now >= this.pickAt) { this.pickAt = now + 0.12; this.pick(cars, now); }
    for (const o of this.voices) {
      const c = o.car, e = o.eng, s = o.sort; if (!c || !e) continue; const d = this.dist(c), v = Math.abs(c.speed), k = 1 - Math.exp(-dt * 5), off = (d - o.d) / dt; o.d = d;
      if (off < 60 && off > -60) o.away += (off - o.away) * k; /* faster than that is a cut of the camera */ o.acc += ((v - o.v) / dt - o.acc) * k; o.v = v;
      let g = 0; while (g < s.gears.length - 2 && v >= s.gears[g + 1]) g++; const f = clamp((v - s.gears[g]) / (s.gears[g + 1] - s.gears[g]), 0, 1), roll = clamp(v / 1.5, 0, 1), lo = g ? s.low : s.idle, doppler = 1 - clamp(o.away, -28, 28) / 343;
      const near = (d <= NEAR ? 1 : NEAR / (NEAR + 1.1 * (d - NEAR))) * Math.min(1, Math.max(0, (REACH - d) / REACH) * 3) * (inside ? 0.62 : 1), pull = clamp(o.acc / 1.8, 0, 1);
      e.rate.to((lo + (s.top - lo) * f) * o.tune * doppler, now, 0.13); e.vol.to(near * (s.quiet + (s.loud - s.quiet) * roll * (0.35 + 0.65 * Math.max(pull, clamp(v / 18, 0, 1)))), now, 0.08);
      if (!o.road && v > 1) o.road = this.m.loop('loop/tyres', o.pan, now, 1, Math.random() * 4); if (o.road) { o.road.rate.to((0.75 + 0.5 * clamp(v / 16, 0, 1.3)) * o.tune * doppler, now, 0.1); o.road.vol.to(near * s.tyres * Math.pow(clamp(v / 16, 0, 1.4), 1.3), now, 0.08); }
      const dx = c.x - x, dz = c.z - z; o.side.to(d < 0.5 ? 0 : clamp((dx * rx + dz * rz) / d, -1, 1) * 0.8, now, 0.07);
    }
  }
  /** Nobody feeds any more: a menu or a black screen. */
  rest(now: number) { if (this.t >= 0 && now - this.t > 0.5) for (const o of this.voices) if (o.car) this.drop(o, now); }
  get busy() { let n = 0; for (const o of this.voices) if (o.car) n++; return n; }
}
