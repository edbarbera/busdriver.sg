// Quiet words about the driving: subtitles without a voice, so nobody shouts. Each is said once, and then not again for a long while.
import type { SpeakerKind } from '../../core/types';
import type { Game } from '../api';
import type { Folk } from './folk';

type Words = [who: SpeakerKind, line: string][];
export const FIRM: Words = [
  ['uncle', 'Wah. Lucky I holding the pole.'], ['auntie', 'Captain, brake a bit earlier, can?'], ['makcik', 'Never mind, dear. Slowly, slowly.'], ['pakcik', 'Easy, bro. We all got time.'], ['anneh', 'Gently, boss, gently. No hurry.'], ['akka', 'Aiyo, my bag slide already.'],
  ['student_m', 'Okay, next time I sit down.'], ['student_f', 'Eh, nearly drop my phone.'], ['office_m', 'Good thing my kopi got cover.'], ['office_f', 'Okay. Lipstick on my chin now.'], ['nsf', 'Hold tight, everybody.'],
], BEND: Words = [
  ['uncle', 'This corner can go slower one.'], ['auntie', 'Lean left, lean right. Like morning exercise.'], ['pakcik', 'Slow a bit at the bend, bro.'], ['akka', 'Wait ah, I hold the pole first.'], ['student_f', 'Wah, this corner got power.'], ['office_m', 'Two hands on the pole already.'],
], REFLEX: Words = [
  ['uncle', 'Good reflex, captain.'], ['auntie', 'Aiyo, who go in front like that? Captain, well done.'], ['makcik', 'Lucky you see, captain. Lucky.'], ['pakcik', 'Okay, okay. Nobody hurt. Good braking.'], ['anneh', 'Sharp eyes, boss. Steady.'], ['akka', 'Not your fault, captain. We all saw.'], ['student_m', 'Wah, nice save.'], ['office_m', 'Nice save, captain.'],
], GRUMBLE: Words = [
  ['uncle', 'Every stop also like that. I write in, you know.'], ['auntie', 'My back pain already. I call the hotline.'], ['makcik', 'Captain, many old people here. Please, slowly.'], ['anneh', 'Boss, like this I must tell the control room.'], ['office_m', 'I take down the bus number already.'], ['office_f', 'Sorry, captain. This one I must complain.'],
];
const AGAIN = 1500; // seconds before the same words may come back

/** One of these, from somebody on board who would say it. false = nobody has anything new to say. */
export function createRemarks(g: Game) {
  const heard = new Map<string, number>();
  return (words: Words, on: Folk[]) => {
    const l = words.filter(([who, line]) => g.time - (heard.get(line) ?? -1e9) > AGAIN && on.some((p) => p.who === who)); if (!l.length) return false;
    const [who, line] = l[Math.floor(g.random() * l.length)]; heard.set(line, g.time); g.events.emit('say', { who, line, from: 'bus' }); return true;
  };
}
