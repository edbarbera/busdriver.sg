# Duty mode

One realistic day of a bus captain on service 121, from sign-on to the last bus. Epic: issue #12. Read `docs/CONTRACT.md` and `docs/GAME.md` first; where they ask for something funny every 15 seconds, duty mode does not.

## How it fits together
| File | Job |
|---|---|
| `src/game/duty/api.ts` | The contract: stages, plan, totals, report, yard. Change it only together with everybody who reads it |
| `src/game/duty.ts`, `src/game/duty/` | The state machine and the duty clock, a layer above `shift.ts` |
| `src/game/duty/check.ts` | Before the bus may leave: seven things round it, six in the cab, and what may be broken |
| `src/game/duty/loops.ts` | The short loops that the trips drive, cut out of 121 |
| `src/game/duty/tasks.ts` | The small jobs beside the driving: radio, announcements, aircon, wipers, lamps, warning lights, cards, doors |
| `src/game/duty/orders.ts` | What control wants when it calls. Every call ends in something to do |
| `src/game/duty/terminal.ts`, `tap.ts` | The captain's terminal: its pages and keys, messages from control, reports, the sign, tickets. `tap.ts` turns a click on the glass into a key |
| `src/actors/cockpit/console.ts` | How a `TermView` is painted, for the screen on the dash and the panel on the picture |
| `src/game/foot/climb.ts` | Getting in and out through the captain's eyes (also outside a duty) |
| `src/game/duty/chair.ts` | The passenger in a wheelchair and the ramp |
| `src/game/duty/saloon.ts` | The walk through the empty bus: lost property, litter, somebody asleep |
| `src/game/duty/yard.ts` | The places of the yard at Shenton Way (sign-on desk, bay, rest corner, gate, stand) |
| `src/world/yard/` | The yard itself. `plan.ts` holds every number once; ground, walls, model and duty read them from there |
| `src/game/shift.ts` | Still in charge of exactly one trip |
| `src/ui/` | Reads `HudState.duty` and `DutyReport`; decides nothing |

`g.duty.on` is the one switch. Free roam and the other services must behave exactly as before when it is false.

## Decisions
- Times are seconds since midnight and run past 86400, so the last bus (2330) can come back after midnight.
- A duty is short to play and long on the clock. The clock runs `PACE` = 5 times as fast as real time; the sky, the peak hours and the traffic follow it through `g.env.hour`. A wait between two trips is over in `FLY` = 40 s, however long it is. Before the first departure the clock slows down instead of running past it, so nobody misses the bus while looking for a key.
- Everything called late, early, clock, plan or timetable is in seconds of that clock. Everything that hurries the player (jobs, holding, dwell) is in real seconds.
- A trip is a short working of 121, not the whole line: 17.6 km take 55 minutes. `loops.ts` cuts three loops out of it (2.7, 3.7 and 5.1 km; 5, 7 and 10 stops), out of the terminal and home on the other side of the same streets. The whole line is still an ordinary shift.
- One captain does not work 0550 to 2330: `short` (one trip, the last bus, about 15 min to play), `early` (two trips, 20 min) and `late` (two trips with the meal between them, 25 min).
- On a trip of a duty the traffic lights see the bus coming (`flow.ts`), as bus priority signals do. Waiting at red was a third of a trip.
- The yard is invented, with BAS LAH branding only. The real depot is probably outside the map.
- The yard is one way round: in by the mouth about 90 m after the first stop, past the gate into the bay, on round past the same gate, and out by the mouth before the stop. So `gate` lies on the way in and on the way out, and nobody reverses. `way()` in `plan.ts` is the line to drive.
- The yard is always in the world, also in free roam. `mayStand()` tells the coach and the angry uncle that a bus may be left there.
- The map is not rebuilt from OpenStreetMap: a script adds a route to the existing `city.bin`, so nothing else in the city moves.

## How a duty runs
| Stage | What the captain does | Ends when |
|---|---|---|
| `signon` | on foot to the desk: breathalyser, then sign on | signed on |
| `check` | on foot round the bus, one press each; then the cab: seat, engine, captain number and sign on the terminal, wipers (V), parking brake (Space). Up to two things are broken: call the workshop (3 min on the clock) or leave it | all done. Pressing the pedal in the cab without the walk starts the engine at once, and is a complaint |
| `runout` | bay, gate, stand, off service | the bus stands at the stand or at the first stop |
| `layover` | looks through the saloon, cleans the windscreen, buys a drink, waits; the skip button (N) leaves the wait out | 4 min (48 real seconds) before the departure, with the captain in the bus |
| `trip` | `shift.ts`, and the small jobs of `tasks.ts` | `shift:end` |
| `break` | gets off, eats at the rest corner; can be skipped (N) | 10 min before the next departure |
| `runin`, `park` | gate, then bay | the bus stands in the bay with shut doors |
| `signoff` | parking brake, log off at the terminal, engine off, saloon, new damage, charger or fuel, lost property, key | `duty:end` |

- Timetable and pay: `src/game/duty/timetable.ts`, with sources and dates. Pay = hours of the plan x $18, less fines, never below zero. A trip pays nothing by itself in a duty, and fines off service come from the same pay. Whoever signs off early (pause menu) is paid up to that minute.
- Small jobs: `DutyHud.jobs`, at most three at once, each with a key (G radio, T announcement, V wipers, L lights, B aircon) and 22 to 60 s. Passengers and the bus come up with something 35 to 60 s of driving after the last one; the aircon, the glass and the lamps follow the weather, the hour and the number of people. Left undone they cost a small complaint and a line on the sheet, never the trip.
- The terminal never opens by itself and the camera never leans over to it by itself: only a key or a click of the player does that, also in the checks. A call shows as a job on the left and as a yellow light on the Terminal button.
- Control wants something two or three times in a trip (`CONTROL`, 180 to 270 s of driving apart), not within 25 s of anything else it said. It does not comment on what was done, only on what went wrong.
- A call from control: G or a click on the job answers. Control says what it wants, the captain accepts or refuses on the terminal, and then does it: drive below 40, hold at a stop, pass a closed stop, collect the passengers of a broken bus, one horn, restart the sign, set the aircon, print a list for the inspector, ask for lost property, show where the bus is, switch the headlights. `orders.ts` has them all; `__tasks.come('closed')` in the console raises one.
- The terminal is made for the mouse. A click on one of the small jobs on the left does it or opens the page for it. `TermKey.at` puts something to click anywhere on the screen (large answers, seats on the plan of the bus, stops of the line, coins for the change); keys without it sit at the bottom and also listen to the number keys.
- Tab takes the terminal and puts it away, as does the button over the speed; Backspace goes back. `DutyTerm.at` says how it is shown: `cab` (the camera leans over to the real one: driver's view, bus standing) or `pad` (a panel over the speed). It is opened on the page the most urgent job is about, and `DutyJob.path` holds the keys for it; the next one has a yellow frame. It puts itself away after 14 s.
- In a duty the sign outside is the captain's: only the terminal calls `setBlind`, `shift.ts` does not. "Last bus" before the last trip, "Off service" on the way home; forgotten, somebody complains.
- What comes up on the terminal is part of the same list as the other small jobs (`Happening`), so there is never more than one new thing at a time. A promise to hold at the next stop counts 20 s with the doors open.
- Kept with a duty that is put away: captain number, signed on or not, sign, tickets sold. Messages are not.
- `bus.auto` is false in a duty: lamps and wipers do nothing by themselves. `duty.engine` false: no engine sound, and `duty.pedals()` takes the pedals. In the saloon the same pedals walk.
- What is counted: `totals.work` (done, left undone, by name), `totals.notes`, `totals.extra` ($0.20 for each job done, part of the pay).
- A fault that was left alone comes back on the first trip: a warning light, and an inspector at the third stop ($10).
- The jobs that are open and a wheelchair on board are not kept with a duty that is put away; faults, lost property, the saloon's temperature and the totals are.
- Lateness: `duty.late` compares the clock with the timetable at the place where the bus is; `shift.late` takes it over in a duty, so the screen, the hint to hold and `stop:depart` all say the same.
- The arrow and the line on the maps off service come from `src/game/duty/way.ts`: the round of `world/yard/plan.ts` when the bus is on it, the streets anywhere else.
- Between trips the bus is moved behind a black screen only if the last stop is more than 400 m from the first. That happens on 106, never on the loop 121.
- Save: `save.going.duty` holds `duty.keep()`; written every 20 s, at every stage and when the page goes away. It has no age and stays until another shift, a duty or the end of this one replaces it. The riders on board are kept too (`shift.keep()`).
- `/?duty=short|early|late` starts at once. `node tools/duty.mjs short`, `short resume`, `early resume from=meal trips=2`, `late from=last` play it with the robot.

## Testing in more than one checkout
`npm ci --ignore-scripts`, then `npx vite --port 52xx` with a port of your own and `BASE=http://localhost:52xx` for the tools in `tools/`. The tools find Playwright's Chromium by themselves on macOS and Linux (`CHROME` overrides) and share two browser slots per machine.
