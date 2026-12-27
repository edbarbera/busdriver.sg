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

## Testing in more than one checkout
`npm ci --ignore-scripts`, then `npx vite --port 52xx` with a port of your own and `BASE=http://localhost:52xx` for the tools in `tools/`. The tools find Playwright's Chromium by themselves on macOS and Linux (`CHROME` overrides) and share two browser slots per machine.
