# Duty mode

One realistic day of a bus captain on service 121, from sign-on to the last bus. Epic: issue #12. Read `docs/CONTRACT.md` and `docs/GAME.md` first; where they ask for something funny every 15 seconds, duty mode does not.

## How it fits together
| File | Job |
|---|---|
| `src/game/duty/api.ts` | The contract: stages, plan, totals, report, yard. Change it only together with everybody who reads it |
| `src/game/duty.ts`, `src/game/duty/` | The state machine and the duty clock, a layer above `shift.ts` |
| `src/game/duty/yard.ts` | The places of the yard at Shenton Way (sign-on desk, bay, rest corner, gate, stand) |
| `src/world/yard/` | The yard itself. `plan.ts` holds every number once; ground, walls, model and duty read them from there |
| `src/game/shift.ts` | Still in charge of exactly one trip |
| `src/ui/` | Reads `HudState.duty` and `DutyReport`; decides nothing |

`g.duty.on` is the one switch. Free roam and the other services must behave exactly as before when it is false.

## Decisions
- Times are seconds since midnight and run past 86400, so the last bus (2330) can come back after midnight.
- The clock runs 1:1 in a duty; the sky, the peak hours and the traffic follow it through `g.env.hour`.
- One captain does not work 0550 to 2330: `early`, `late`, and `short` (two trips, the second one is the last bus).
- The yard is invented, with BAS LAH branding only. The real depot is probably outside the map.
- The yard is one way round: in by the mouth about 90 m after the first stop, past the gate into the bay, on round past the same gate, and out by the mouth before the stop. So `gate` lies on the way in and on the way out, and nobody reverses. `way()` in `plan.ts` is the line to drive.
- The yard is always in the world, also in free roam. `mayStand()` tells the coach and the angry uncle that a bus may be left there.
- The map is not rebuilt from OpenStreetMap: a script adds a route to the existing `city.bin`, so nothing else in the city moves.

## How a duty runs
| Stage | What the captain does | Ends when |
|---|---|---|
| `signon` | on foot to the desk, use key | signed on |
| `check` | on foot round the bus: doors, lights, mirrors, indicators, one press each | all four done and back in the bus (driving off without it is a complaint) |
| `runout` | bay, gate, stand, off service | the bus stands at the stand or at the first stop |
| `layover` | waits; the skip button (N) leaves the wait out | 90 s before the departure, with the captain in the bus |
| `trip` | `shift.ts` | `shift:end` |
| `break` | gets off, eats at the rest corner; can be skipped (N) | 5 min before the next departure |
| `runin`, `park` | gate, then bay | the bus stands in the bay with shut doors |
| `signoff` | on foot to the desk | `duty:end` |

- Timetable and pay: `src/game/duty/timetable.ts`, with sources and dates. Pay = hours of the plan x $18, less fines, never below zero. A trip pays nothing by itself in a duty, and fines off service come from the same pay. Whoever signs off early (pause menu) is paid up to that minute.
- Lateness: `duty.late` compares the clock with the timetable at the place where the bus is; `shift.late` takes it over in a duty, so the screen, the hint to hold and `stop:depart` all say the same.
- The arrow and the line on the maps off service come from `src/game/duty/way.ts`: the round of `world/yard/plan.ts` when the bus is on it, the streets anywhere else.
- Between trips the bus is moved behind a black screen only if the last stop is more than 400 m from the first. That happens on 106, never on the loop 121.
- Save: `save.going.duty` holds `duty.keep()`; written every 20 s, at every stage and when the page goes away. It has no age and stays until another shift, a duty or the end of this one replaces it. The riders on board are kept too (`shift.keep()`).
- `/?duty=short|early|late` starts at once. `node tools/duty.mjs short`, `short resume`, `early resume from=meal trips=2`, `late from=last` play it with the robot.

## Testing in more than one checkout
`npm ci --ignore-scripts`, then `npx vite --port 52xx` with a port of your own and `BASE=http://localhost:52xx` for the tools in `tools/`. The tools find Playwright's Chromium by themselves on macOS and Linux (`CHROME` overrides) and share two browser slots per machine.
