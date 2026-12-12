[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Albertard/makefun-maze-game-12des/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Albertard/makefun-maze-game-12des/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
# Ink & Ember — The Unmapped Maze

A complete, original maze game for the browser. You are **Sella**, a
cartographer lowered into a maze that no map survives. Your lantern reveals
the stone around you, and your parchment inks in every corridor you walk —
**the map fills as you go**. On each of three depths, recover the star-chart
fragments, take the **brass key**, and reach the **glowing gate** before the
ink wraiths unwrite your three hearts. Every run is **timed** and every
**step is counted**.

Pure static files — no build step, no network requests, no libraries.
Vanilla Canvas 2D graphics and synthesised WebAudio sounds. Open
`game/index.html` from any static server and play.

## How to play

| Control | Action |
|---|---|
| W A S D / Arrows | Move Sella through the maze |
| Shift | Sprint (drains breath; breath returns as you walk) |
| Mouse hover | Preview an ink route over mapped corridors |
| Mouse click | Walk to a mapped corridor (A* route) |
| P / Esc | Pause |
| M | Mute |
| R | Restart the run |
| Enter / click | Begin from the title screen |

## The three depths

1. **Depth I — The Shallow Ink** (19×13, one wraith): learn the lantern,
   the parchment and the gate.
2. **Depth II — The Braided Dark** (23×15, two wraiths): more loops, longer
   chases, tighter corners.
3. **Depth III — The Unmapped Heart** (27×17, three wraiths): the biggest
   maze, the fastest wraiths, the final gate.

Each depth hides **5 star-chart fragments** (+250 each; collecting one inks
its whole neighbourhood onto your parchment), **1 brass key** (+400; only
then does the gate open, and a teal compass arrow points the way out), and
**3 ember hearts** (lantern flare, breath restored, a heart mended). Clearing
a depth scores 1,000 plus a time bonus against par. Finish all three for a
rating from *Survivor of the Ink* to *Master Cartographer*.

## Design notes

- **Maze generation** (`game/src/maze.js`): seeded recursive backtracker with
  braiding, so dead ends open into escape loops; the gate sits at the
  farthest cell from the entrance, and pickups are spread into different
  corners by distance sampling.
- **The filling map**: explored cells are recorded as you walk and drawn on
  the parchment minimap with their real walls; unexplored stone stays blank,
  fragments and the key appear once seen, and the exit star appears once
  found — or once the key makes its beacon yours to follow.
- **Wraiths** hunt along the shortest corridor (A*) when close and drift
  when far, so lantern range and map knowledge — not luck — decide a chase.
  A touch costs a heart and grants brief invulnerability.
- **Timed and counted**: the HUD and parchment always show run time, steps,
  fragments, key state, hearts, breath and score; the end screen totals them.
- **Sound** (`game/src/audio.js`): every effect is synthesised with WebAudio;
  there are no audio files.
- **Deterministic screenshots**: `?shot=start|play|end&seed=N` renders the
  three hand-in scenes through the game's own rules (the play scene walks a
  real A* route first), and sets `window.__shotReady` when settled.

## Run it

```sh
node serve.ts          # then open http://localhost:8137/game/
node main.ts           # hand-in: copies game/ + screenshots/, writes dossier
```

`main.ts` (Node 22, nothing to install) copies `game/` and `screenshots/` to
`MAKEFUN_OUTPUT_DIR` (or `/output`) and writes `dossier.json` with
`buildDossier` from `vendor/makefun-game.ts`, copied from the kit unchanged.

## Layout

- `game/index.html` — the page shell (static, no network)
- `game/src/game.js` — state, input, update loop, all rendering
- `game/src/maze.js` — seeded generation, A*, placement
- `game/src/audio.js` — synthesised WebAudio effects
- `screenshots/` — real renders of the game (1280×720)
- `vendor/makefun-game.ts` — kit library, unchanged
- `main.ts` / `serve.ts` — hand-in and local play-test entrypoints

MIT licensed. Original idea, art, sounds and names.
