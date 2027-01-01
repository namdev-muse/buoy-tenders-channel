# The Buoy Tender's Channel

A 3D dawn-estuary channel-marking puzzle built with Three.js.
Sail the tender one cell at a time; sailing into a channel buoy
pushes it one cell if the water beyond is open. Moor every buoy
on its colour-matched ring inside the move budget — and mind
which side you push from, because a buoy hard against rock
cannot be hauled back.

**Play:** https://namdev-muse.github.io/buoy-tenders-channel/

![The harbour chart over the dawn estuary](docs/screenshots/menu.png)

## How to play

- **arrow keys / WASD**, or click a neighbouring cell, to sail
  the tender one cell. Sailing into a buoy pushes it; rock,
  sand shoals, the channel edge and other buoys block the push.
  Every denial is named in the readout and costs no move.
- **Space** holds station (spends a move). **Shift+R** twice
  sails the channel anew. **P** rests at anchor, **M** toggles
  sound, **Esc** returns to the harbour chart.
- From channel VII the estuary wakes up. The **ebb tide**
  (VII) drifts every unanchored buoy one cell down-tide every
  fourth move — the HUD chip counts down to the next ebb. The
  **anchor** (VIII): **Q** beside a buoy drops or picks up an
  anchor (two ride with her); anchored buoys ignore the ebb.
  The **winch** (IX): **E** beside a buoy hauls it into the
  tender's water as she backwaters (three hauls per flight).
  X–XII combine all three.
- Buoys are told apart by colour *and* topmark: the crimson
  cone, the emerald can, the amber sphere. Each ring carries a
  ghost of the topmark that belongs on it.
- Par is the solver-optimal number of moves. Rank **S** at par,
  **A** at par+2, **B** inside the budget (par+4). Best ranks
  are stamped in wax on the harbour chart.
- Legal sail cells light around the tender — where she *can*
  sail, never where she should. There is no oracle.

![Channel I, First Moorings](docs/screenshots/channel1.png)

## Channels (v0.5.1)

| Channel | Name | Buoys | Par | Moves |
|---|---|---|---|---|
| I | First Moorings | 2 | 10 | 14 |
| II | The Long Reach | 2 | 16 | 20 |
| III | Three Marks at Dawn | 3 | 24 | 28 |
| IV | The Shoal Gate | 2 | 17 | 21 |
| V | Gullwater Bend | 3 | 26 | 30 |
| VI | The Harbour Mouth | 3 | 21 | 25 |
| VII | Ebbwater | 2 | 17 | 21 |
| VIII | Anchor Watch | 3 | 27 | 31 |
| IX | The Winch | 3 | 20 | 24 |
| X | Cross-Tide | 3 | 24 | 28 |
| XI | The Narrow Gut | 3 | 22 | 26 |
| XII | The Tender's Channel | 3 | 31 | 35 |

Pars sawtooth — rest beats at IV, VII, IX and XI, spikes at
V, VIII, X and the XII climax. Channels IV–VI each carry one
inert depth sign where it will stand, labelled in the chart:
ebb-stream ribbons drifting on the water (IV), the bow anchor
with its chain (V), and the winch drum with crank and rope
coil aft (VI). From VII the signs become rules: the ebb runs
north in VII, east in VIII, west in IX and X, south in XI and
east again in XII, and every drift, blocked drift, anchor and
haul is named in the readout.

Every channel is solver-certified: an exact A* solver moors at
par rank S, a greedy nearest-buoy push strategy fails every
channel (it shoulders a buoy into the rock's
shadow and stalls), and random legal sailing wins 0.00% of 2000
seeded trials on each of the twelve channels. On VII–XII the
solver line uses the woken systems, and ablation proves each
one load-bearing: switching the ebb, anchor or winch off makes
its channel dearer or unsolvable (tests/bot.js).

## Tech

- Three.js 0.160.0 via unpkg import map, no build step, static
  files on GitHub Pages. ACES tone mapping, soft shadows,
  RoomEnvironment IBL, DPR capped at 1.75, desktop-first with a
  playable portrait layout. The dawn estuary is layered —
  harbour quay and crane, pine-crested headlands, lighthouse,
  mist banks, gulls, moored boats and a far channel-marker row
  behind the timber-framed reach; the tender trails funnel
  smoke and wake foam, and every push, drift and mooring
  answers with splash rings and a named readout.
- `physics.js` is the pure deterministic sim (no DOM, no
  randomness): pushing, named denials, moorings, ranks, the
  exact solver, and the binding tide/anchor/winch rules.
- WebAudio-synthesized harbour sounds: water lap, engine chug,
  buoy bell, mooring clunk. Settings (camera sway, reduce
  flashing, volume) persist in `localStorage`.
- Tests: `npm test` (smoke + bot certification + tail check),
  `npm run render-check` (headless Chromium screenshots +
  state assertions). `npm run serve` for local play.

## License

MIT — see [LICENSE](LICENSE).
