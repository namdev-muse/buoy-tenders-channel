# Devlog — The Buoy Tender's Channel

## v1.0.0 — release (2027-01-01)

Release-only bump from the playtested v0.5.1 build: no
gameplay, feel or UI code changes. Twelve solver-certified
channels, the ebb/anchor/winch depth systems load-bearing on
VII–XII (ablation-proven), PEAK visual scorecard avg 2.6 with
no category below 2. The final live playthrough judges the
v0.5.1 adjacency outlines again before the tag is cut.

## v0.5.1 — M5 readability patch (2027-01-01)

The by-eye Channel XII playtest called the fun GO but flagged
exact grid adjacency in the angled view. Tender and buoys now
carry cell outlines in their own colour; a buoy alongside the
tender (anchor/winch range) burns brighter and pulses.

## v0.5.0 — M5, the PEAK pass (2027-01-01)

Graphics and menu max-out, clearing the M1–M4 defect queue.
The camera sits lower and closer with the board docked right
of the chart card, so the horizon finally enters the frame:
low pine-crested headlands in two depths, the striped
lighthouse with its lamp lit, a harbour quay with warehouses
and a crane to the north-west, mist banks behind the
headland, and the dawn sun low in the east. Midground: moored
boats with furled sails and masthead lamps, a far
channel-marker row carrying red cones and green cans, reed
islets with cattails. The charted reach is now a
timber-fendered frame with brass corner caps, rope swags
between the brass-capped posts, and richer water — seamless
wavelet texture with depth patches and dawn sparkle, no
repeat seam. The tender gains a cream sheer stripe, plank
deck, brass stern rail, life ring, barrel, window mullions,
lantern glow, funnel smoke and wake foam; buoys gain a
reflective band, bigger bell and mooring chain. Readability:
legal sail cells are brass diamonds with a centre dot (no
longer confusable with mooring rings), ghost topmarks are
translucent and tethered to their ring's brass centre, the
anchor marker is a large brass glyph on a dark backing with
a brass ring around its buoy, ebb chevrons are quieter, the
ebb chip turns wax-red on the move before the ebb, sealed
Anchor/Winch buttons name their waking channel, and the end
card docks right so the settled board stays visible. The
harbour chart gains a compass rose, double-ruled frame and
tighter entries so the whole chart — settings and keys
included — fits a 720p screen. Pushes, drifts and moorings
answer with expanding splash rings. No sim changes: pars,
solver lines and bot metrics are exactly as certified at M4.
## v0.4.0 — M4, the estuary wakes (2027-01-01)

The three depth systems are unsealed. The **ebb tide** wakes in
VII Ebbwater: every fourth move, after the tender's move, each
unanchored buoy drifts one cell down-tide (north in VII, east
in VIII, west in IX–X, south in XI, east in XII); blocked
drifts are named, a countdown chip shows moves to the next
ebb, and no tide fires on the move that moors the last buoy.
The **anchor** wakes in VIII Anchor Watch: Q beside a buoy
drops or picks up an anchor (two per flight, costs the move);
anchored buoys ignore the ebb, and a brass anchor glyph rides
beside its buoy. The **winch** wakes in IX The Winch: E beside
a buoy hauls it into the tender's water as she backwaters
(three hauls per flight; a blocked retreat is a named, free
denial). Q/E because A/W are WASD sail keys. X–XII combine
all three; IV–VI signs stay inert.

VII–XII were re-searched under the binding rules (the sealed
maps collapsed once the ebb did the pushing) and re-certified:
pars 17/27/20/24/22/31, solver lines use the woken systems
with at most one hold, greedy push-only play fails all six,
random sailing wins 0/2000 each. Ablation proves every system
load-bearing — with it switched off there is no line at or
under par (exact off-pars where tractable: VII tide-off
unsolvable, VIII tide-off unsolvable / anchor-off 28, IX
tide-off 26 / winch-off 24, X tide-off 25 / winch-off 27,
XI 23/28/32, XII tide-off 40 / anchor-off 48 / winch-off
unsolvable). Tests: smoke 99, bot 78, tail-check 38.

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
