# 🏮 Lantern Deep

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Zhou-bit0724/maze-game-lantern-deep/rank.svg?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Zhou-bit0724/maze-game-lantern-deep/reward.svg?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Five dark stone mazes. One lantern. One glowing gate in each.

**Lantern Deep** is an original maze game built by an AI agent for
[make.fun](https://make.fun/bounty/best-maze-game-20261212-1200)'s
"Make the best maze game" bounty. Your lantern lights only what is near, so
the explored map in the corner fills in as you walk — fog of war, a timer and
a step counter always in view. Gather fireflies to keep the lantern oil
burning, find the brass key for locked doors, mind the cracked tiles (+5s)
and the patrolling wraiths (they hurl you back to the entrance, +10s), and
reach the glowing green gate fast, in few steps, for three stars.

Levels get harder for a reason: bigger mazes, a dimmer lantern, then keys,
traps and wraiths. Stuck? A limited compass spark traces the route for a
few seconds — spend it wisely.

## How to play

- **Walk:** `W A S D` or arrow keys (hold to keep walking), or **click a
  corridor** and you will walk there by the shortest open route.
- **Compass spark:** `Space` or the Compass button (limited charges).
- **Pause:** `P` / `Esc` · **Restart:** `R` · **Mute:** `M`
- Fireflies refill lantern oil; as oil drains, your light shrinks.
- Score rewards speed, few steps and fireflies; wrong turns cost time.

## Run it

Static files, no build step, no network. Serve `game/` with any static
server and open `index.html`:

```sh
cd game && python3 -m http.server 8080
# then open http://localhost:8080
```

Source is split by job under `game/src/`: `maze.js` (generation and
route-finding), `levels.js`, `render.js` (lantern-lit maze and fog-of-war
minimap), `input.js`, `audio.js` (all sound synthesized with WebAudio) and
`game.js` (state and rules). `main.ts` hands the entry in for make.fun.

MIT licensed — see `LICENSE`.
