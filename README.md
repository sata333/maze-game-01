# The Lantern Cartographer

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/sata333/maze-game-01/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/sata333/maze-game-01/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

You are a small moth with a lantern, mapping a flooded paper labyrinth at
night. Chart three depths — the Indigo Flood, the Moss Archive, and the
Ember Deep — collecting the three ink-stars hidden in each maze to unlock
its Dawn Gate. Your lantern only lights the corridors around you, but every
step you take is inked onto the parchment map at your side. Beware the
shade that patrols each depth: if it catches you, it steals ten seconds
and throws you back to your last checkpoint.

Every maze is generated from a seed, your run is timed and your steps are
counted, and finishing all three depths earns you a cartographer's rating
from C to S.

## How to play

- **Move** — WASD or arrow keys (smooth movement, wall sliding)
- **Sprint** — hold Shift (drains stamina; it refills as you rest or walk)
- **Click a tile** — auto-walk there along corridors you have already mapped
- **Right-click / B** — drop or pick up a breadcrumb marker
- **H** — spend a hint thread: a glowing thread briefly traces the way to
  the nearest ink-star (or the Dawn Gate once it is unlocked)
- **R** — restart the current depth
- **P / Esc** — pause · **M** — mute

Collect all 3 ink-stars in a depth to unlock the Dawn Gate, then step
through it. The gate's marker appears on your map once you have seen the
gate or gathered every star.

## Run locally

No build step and no dependencies — the game is plain HTML, CSS, and
JavaScript with all art and sound generated in code.

```sh
node serve.ts        # then open http://localhost:8080
```

Or simply open `game/index.html` in a browser. Add `?seed=123` to the URL
for a deterministic set of mazes; the same seed always charts the same
labyrinth.

## Layout

- `game/` — the static game (`index.html`, `styles.css`, `src/*.js`)
- `screenshots/` — staged captures (`shots.json` lists how each is made)
- `main.ts` — make.fun entry point: copies the game out and writes the dossier
- `serve.ts` — tiny Node-stdlib static server for local play

## License

MIT — see [LICENSE](LICENSE).
