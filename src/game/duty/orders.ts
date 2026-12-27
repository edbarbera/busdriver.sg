// Control calls, and every call is something to do. The captain answers, control says what it wants, the captain says yes or no on the terminal, and then it has to be done: with the pedals, a key, the microphone or the terminal.
import { stopName } from '../../ui/dom';
import type { Game } from '../api';
import type { PaxPlus } from '../pax';
import { outAt } from '../pax/crowds';
import type { Desk, Happening, Msg, Terminal } from './terminal';

/** What the orders need from tasks.ts beside the desk of the terminal. */
export interface Orders {
  desk: Desk; term(): Terminal; /** Control calls. Answered, it says `line` and waits for one of two answers. */ call(line: string, a: Msg['a'], then: (i: number) => void): boolean;
  /** The microphone, as a job: what it asks for, what is said, what comes after, what it costs to say nothing. */ mic(text: string, says: string, then: () => void, miss: () => void): boolean;
  /** Something for in a few seconds. Forgotten when the trip ends. */ soon(secs: number, f: () => void): void; /** Kept beside the driver until the end of the day. */ keep(what: string): void; /** Look for it in the saloon at the terminal. */ lose(what: string): void; readonly lost: string | null;
}
const YES = ['Can', 'Cannot'] as const, DONE = 'Orders from control', NO = ['Cannot? Okay. I write down "cannot".', 'Never mind. I ask somebody who loves me.', 'Copy. I also say cannot, but nobody listens to me.'];
const SMALLTALK = [
  { q: 'You drink water already or not? Don\'t bluff me.', a: ['Drank already', 'Later'], back: ['Good. I also. It was kopi.', 'Later, later. Then you drive like a raisin.'] },
  { q: 'Your colleague on 106 is asking who took his umbrella. Was it you?', a: ['Not me', 'Which umbrella?'], back: ['I say nothing. I only ask.', 'The black one. All of them are the black one.'] },
  { q: 'We are buying lunch. You want kaya toast or curry puff?', a: ['Kaya toast', 'Curry puff'], back: ['Kaya toast. No crumbs on my buses.', 'Curry puff. I guard it with my life. Maybe half of it.'] },
] as const;
/** km/h that control asks for, and what it lets pass. */ const SLOW = 40, NEARLY = 44;

export function createOrders(g: Game, k: Orders): Happening[] {
  const d = k.desk, pick = <T>(l: readonly T[]) => l[Math.floor(g.random() * l.length)], pax = () => g.pax as PaxPlus, S = () => g.shift, kmh = () => Math.abs(g.bus.speed) * 3.6;
  const order = (line: string, act: () => void, a: Msg['a'] = YES) => k.call(line, a, (i) => { if (i) d.control(pick(NO)); else act(); });
  const good = (line: string) => { d.work(DONE, true); d.control(line); }, bad = (line: string) => { d.work(DONE, false); d.control(line); };
  /** A stop far enough ahead that nobody has been drawn there yet, and early enough on the line to matter. */
  const ahead = (): number => { const s = S(), r = s.route; if (!r) return -1; for (let i = s.next + (s.done[s.next] ? 1 : 0); i < outAt(r); i++) if (r.stopS[i] - s.along > 380) return i; return -1; };
  /** One wish about a stop at a time: nobody can hold at a stop that is closed. */ const free = () => !d.jobs.some((j) => j.id === 'closed' || j.id === 'more' || j.id === 'hold');
  const name = (i: number) => stopName(g.world.stops[S().route!.stops[i]].name), togo = () => (S().route ? outAt(S().route!) - S().next : 0);
  /** Past the i-th stop, whatever happened there. */ const past = (i: number) => S().next > i || (S().next === i && !!S().done[i]);

  let toots = 0; g.events.on('bus:horn', ({ on }) => { if (on) toots++; });

  return [
    { id: 'where', w: 1.2, when: () => togo() > 0, go: () => k.call('121, my map is sleeping. Which stop is next for you? Click on it.', ['I show you', 'On the road'], (i) => { if (i) d.control('On the road. Very helpful. The road is 3,500 kilometres long.'); else k.term().where((right) => { d.work('Told control the place', right); d.control(right ? 'Copy, I see you now. You are the red one.' : 'There? Then who is driving the bus that I see? Look outside, captain.'); }); }) },
    { id: 'chat', w: 0.6, when: () => true, go: () => { const t = pick(SMALLTALK); return k.call(t.q, t.a, (i) => d.control(t.back[i])); } },
    { id: 'slow', w: 1.4, when: () => togo() > 0, go: () => order(pick(['Schoolchildren are out for a walk near you, forty of them, all holding one rope. Stay below 40 until I say so?', 'Somebody lost a tortoise on your road. Stay below 40 until we have it?']), () => {
      let was = g.time, over = 0; d.add('slow', '', `Stay below ${SLOW} km/h`, 30, () => {}, () => good('Everybody is safe. You may drive like normal again. Normal, I said.'), () => { const t = g.time - was; was = g.time; if (kmh() > NEARLY) over += t; if (over < 2) return false; bad(`${Math.round(kmh())}! I said ${SLOW}. The camera also can count.`); return true; });
    }) },
    { id: 'horn', w: 0.8, when: () => g.env.hour > 7 && g.env.hour < 22, go: () => order('Raju is coming the other way and it is his birthday. One horn for him?', () => { const n = toots; d.add('horn', 'H', 'One horn for Raju', 25, () => {}, () => bad('He waited for it, you know. He looked at every bus.'), () => toots > n && (good('He heard it! He is crying. Happy crying.'), true)); }) },
    { id: 'reset', w: 1, when: () => k.term().sign !== 'off', go: () => order('Your sign outside shows only dots on my camera. Switch it to "Off service", then back to normal?', () => { d.add('reset', 'Tab', 'Restart the sign: set "Off service"', 40, () => {}, () => bad('Still dots. Now people think it is a disco.'), () => k.term().sign === 'off' && (good('Good, dots are gone. Now put the right sign back.'), true), [3, 2]); }) },
    { id: 'cooler', w: 1, when: () => !d.jobs.some((j) => j.id === 'air'), go: () => { const to = d.level >= 2 ? d.level - 1 : d.level + 1, less = to < d.level, what = ['off', 'low', 'medium', 'high'][to]; return order(less ? `Somebody phones me from your bus. Her ice cream is getting colder. Put the aircon on ${what}?` : `Somebody phones me from your bus. He is melting. Put the aircon on ${what}?`, () => { d.add('set', 'Tab', `Set the aircon to ${what}`, 40, () => {}, () => bad('They phone again. Now they are singing to me.'), () => d.level === to && (good('They stopped phoning. Thank you.'), true), [4, 11 + to]); }); } },
    { id: 'hold', w: 1.5, when: () => free() && togo() > 1 && (g.duty.late ?? 999) < 120, go: () => order('You are too close to the bus ahead. Hold 20 seconds at the next stop?', () => { k.term().hold(); }) },
    { id: 'closed', w: 1.6, when: () => free() && ahead() > 0, go: () => { const i = ahead(), n = name(i); return order(`A water pipe burst at ${n}. The stop is a swimming pool. Tell your passengers, and drive past it?`, () => {
      if (past(i) || !pax().close(i)) { d.control('Too late, you are there already. Lift up your trousers.'); return; }
      k.mic(`Tell them ${n} is closed`, `${n} is closed today, somebody opened the sea there. We stop at the next one.`, () => d.work('Announcements', true), () => { d.work('Announcements', false); d.grumble(0.12, 'Nobody said the stop is closed'); });
      d.add('closed', '', `Do not stop at ${n}`, 600, () => {}, () => {}, () => { if (!past(i)) return false; if (S().done[i]) bad('I said drive past! Now they all need new shoes.'); else good('Well done. The plumber says hello.'); return true; });
    }); } },
    { id: 'more', w: 1.5, when: () => free() && ahead() > 0, go: () => { const i = ahead(), n = name(i); return order(`The bus ahead broke down at ${n}. Take all its passengers with you?`, () => {
      if (past(i) || !pax().more(i, 7)) { d.control('Oh, they walked already. Healthy people.'); return; } d.add('more', '', `Pick up everybody at ${n}`, 600, () => {}, () => {}, () => { if (S().next <= i) return false; if (S().done[i] && S().done[i] !== 'missed') good('All on board? You are a hero, until the next complaint.'); else bad('You drove past them. They waved with both hands.'); return true; });
    }); } },
    { id: 'inspector', w: 1.3, when: () => togo() > 0, go: () => order('An inspector gets on at your next stop. Print the list of the day for him, and check your sign and your lights?', () => {
      const t = k.term(), i = S().next + (S().done[S().next] ? 1 : 0); t.listed = false; d.add('list', 'Tab', 'Print the list for the inspector', 90, () => {}, () => {}, () => t.listed, [5, 5]);
      const see = () => { if (!S().route) return; if (S().next < i || !S().done[i]) { if (S().next <= i) k.soon(1, see); return; } const dark = g.env.night > 0.42 && !g.bus.head, sign = t.sign === 'off', why = !t.listed ? 'no list' : sign ? 'wrong sign' : dark ? 'no lights' : ''; d.fail('list'); d.work('Inspector', !why); d.bus('office_m', why ? `Inspector. I write down: ${why}. My pen is very sharp.` : 'Inspector. List, sign, lights, all in order. So boring. Well done, captain.'); if (why) d.grumble(0.15, `Inspector: ${why}`); else g.audio?.play('stamp'); }; see();
    }) },
    { id: 'lost', w: 1.3, when: () => !k.lost && g.pax.aboard > 2, go: () => { const what = pick(['umbrella', 'phone', 'shopping bag']); return order(`One passenger got off without the ${what}. Can you ask your people if they see it?`, () => {
      k.mic(`Ask who has seen the ${what}`, `Has anybody seen a lonely ${what}? It looks like all the others.`, () => k.soon(6, () => {
        if (g.random() < 0.7 && k.term().mark(`The ${what}`, 'Lost property', () => { k.keep(what); d.control(`You found the ${what}? Wah. They will cry. Again.`); })) { d.bus(pick(['auntie', 'uncle', 'student_f']), `Captain! The ${what} is here, beside me!`); return; }
        k.lose(what); d.control('Nobody? Then look for it at the terminal. They called four times already.');
      }), () => { k.lose(what); bad(`You did not ask. Then look for the ${what} yourself at the terminal.`); });
    }); } },
    { id: 'lamps', w: 0.9, when: () => true, go: () => order('The workshop wants to know if your headlights work. Switch them two times? I watch the camera.', () => { let was = g.bus.head, n = 0; d.add('lamps', 'L', 'Headlights: switch them twice', 30, () => {}, () => bad('I saw nothing. Either the lamp is dead or the captain is.'), () => { if (g.bus.head !== was) { was = g.bus.head; n++; } if (n < 2) return false; good('I saw it. Also a moth saw it. Thank you.'); return true; }); }) },
    { id: 'wet', w: 1.4, when: () => g.env.rain > 0.1 && !g.bus.head && !d.jobs.some((j) => j.id === 'dark'), go: () => order('Raining on your side. Put your lights on? My laundry is also out there.', () => { d.add('dark', 'L', 'Lights on in the rain', 22, () => {}, () => bad('Still dark. Only my socks can see you.'), () => g.bus.head && (good('Now I see you. Brake early.'), true)); }) },
    { id: 'jam', w: 1.2, when: () => (g.duty.late ?? 0) > 240, go: () => order('I can see the jam on my screen. Not your fault. Tell your passengers something nice?', () => { k.mic('Tell them why it takes so long', 'Sorry for the wait. The road is a bit jammed. We are getting there.', () => d.work('Announcements', true), () => { d.work('Announcements', false); d.grumble(0.12, 'Nobody said why the bus is late'); }); }) },
  ];
}
