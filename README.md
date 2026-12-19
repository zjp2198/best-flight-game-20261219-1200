# best-flight-game-20261219-1200

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/zjp2198/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/zjp2198/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Emberwind Courier** — a dawn mail flight over a lantern-lit
archipelago. Thread the glowing rings in order, mind the fuel and
the crosswind, then land the parcel gently on the lit strip at
Lantern Field. Three sorties: Dawn Post (5 rings, calm first light),
Crosswind Cargo (7 rings, a west wind with teeth) and Ember Run
(9 low rings at dusk, thin fuel).

A static browser game under `game/` — no library, no build step, no
network request, no asset files. Terrain, aircraft and instruments
are canvas; the engine hum, ring chimes and arrival thuds are
synthesized WebAudio. The flight model is honest about the trade:
throttle buys speed, climbing spends it, the wing stalls below
about 78 kt, gusts shove sideways, and the strip bounces a fast or
crooked arrival back into the air. Landings are graded on
centreline, gentleness and speed, with fuel and time bonuses.

## Play it

Serve `game/` with any static HTTP server and open it in desktop
Chrome:

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

Controls: **← → / A D** bank, **↑ ↓** climb and dive, **W / S**
throttle, **Shift** brake flap, mouse steers, **P** pause,
**M** mute, **R** restart, **1 / 2 / 3** choose a sortie.

## Hand it in

`main.ts` copies `game/` and `screenshots/` to the output directory
and writes `dossier.json` with the vendored make.fun library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Source is split by job: `game/src/world.js` (the archipelago, rings
and sorties), `game/src/engine.js` (flight model, mission rules,
landings), `game/src/render.js` (terrain, aircraft, instruments,
screens), `game/src/audio.js` (synthesized sound) and
`game/src/main.js` (input and screens).

---

<sub>Entered on [make.fun](https://make.fun/?ref=8dpfem9v&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
