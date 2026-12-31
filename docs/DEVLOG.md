# Devlog — The Buoy Tender's Channel

## v0.3.0 — M3, the full chart surveyed (2027-01-01)

Channels VII–XII searched and solver-certified, systems still
sealed: VII Ebbwater (9×7, 2 buoys, par 19, westward rest
beat), VIII Anchor Watch (9×6, par 28), IX The Winch (9×7,
par 22, westward), X Cross-Tide (10×6, par 27, westward),
XI The Narrow Gut (8×7, par 24), XII The Tender's Channel
(9×6, par 29 climax). Sawtooth pars across the chart:
10/16/24/17/26/21/19/28/22/27/24/29. Bot certification on all
twelve: solver moors at par rank S, greedy nearest-buoy push
fails every channel, random sailing wins 0/2000 seeded trials
each, holding station never wins.

VII–IX are named for the system that will wake there at M4;
their hints and the HUD "?" chips say plainly that the ebb
tide, anchor and winch are still sealed, so no channel
promises a rule it does not yet run. Baseline visual
scorecard logged in the sprint milestone log; weakest
categories queued for the M5 PEAK pass.

## v0.2.0 — M2, six channels and the depth signs (2027-01-01)

Channels IV–VI searched and solver-certified with sawtooth
pars after III's 24: IV The Shoal Gate (9×6, par 17, a rest
beat), V Gullwater Bend (10×7, par 26, the spike), VI The
Harbour Mouth (8×7, par 21). Bot certification on all six:
solver moors at par rank S, greedy nearest-buoy push fails
every channel, random sailing wins 0/2000 seeded trials each,
holding station never wins.

Each new channel carries one inert depth sign where the system
will stand, named on its chart entry and HUD chip: pale
ebb-stream chevron ribbons drifting east on the water (IV,
the tide wakes VII), the bow anchor shipped large with its
chain (V, wakes VIII), and the winch drum aft with rope wraps,
crank and spare coil (VI, wakes IX). The systems themselves
stay sealed until M4; the signs teach where to look.

## v0.1.0 — M1 core (2026-12-31)

Game #79 of the rolling sprint, chained from The Falconer's
Moor finale; first 3D game of the next loop (#79–#81 3D, #82
2D). Built locally by the chain; deploy + live playtest belong
to the first milestone run.

One readable verb: sail the tender one cell (arrows/WASD or
click a neighbouring cell; Space holds station). Sailing into a
buoy pushes it if the water beyond is open; rock, shoal, edge
and other buoys block, every denial named and free. Moor every
buoy on its colour-matched ring inside the budget; par is
solver-optimal, rank S at par, A par+2, B inside par+4.

- Three solver-certified channels: I First Moorings (7×5, par
  10), II The Long Reach (8×6, par 16), III Three Marks at Dawn
  (9×7, par 24). Channels IV–XII sealed in the harbour chart.
- Bot certification: solver moors at par rank S on I–III; the
  greedy nearest-buoy push strategy fails every channel (it
  pushes the crimson buoy east toward its ring, into the rock's
  shadow, and stalls with no feasible push); random legal
  sailing wins 0/2000 seeded trials on each channel; holding
  station never wins.
- Depth systems sealed as "?" chips with pure helpers bound and
  smoke-tested in `physics.js`, flags false: ebb tide (VII,
  every 4th move unanchored buoys drift down-tide), the anchor
  (VIII, two per flight, anchored buoys ignore the ebb), the
  winch (IX, three hauls; the buoy takes the tender's water and
  the tender backwaters one cell — a buoy cannot share the
  tender's cell, so the retreat cell must be open). Binding
  rules in the sprint GOAL.md; M4 unseals with ablation proof.
- Dawn estuary identity, custom-authored: slate-teal water, wet
  sand shoals with reeds, tarred tender with cream wheelhouse,
  red/white channel buoys told apart by topmark (crimson cone,
  emerald can, amber sphere), ghost topmarks over mooring
  rings, headland + lighthouse silhouette, mist banks, gulls.
  Harbour-chart UI: aged chart paper, ink navy, brass, small-
  caps serif, wax-seal rank stamps.
- Showpiece menu: the live animated estuary behind the harbour
  chart, styled title, channel entries I–XII with best-rank wax
  seals, settings persisted (camera sway / reduce flashing /
  volume), WebAudio water/engine/bell/clunk, `?level=N` /
  `?unlock=1` deep links, `window.__tender` test hook.
