// The Buoy Tender's Channel v1.0.0 — smoke tests for the pure sim.
import {
  VERSION, CHANNELS, SYSTEMS, SYSTEM_WAKES, createState, applyMove,
  legalMoves, mooredFlags, allMoored, rankFor, solve, cellBlocker,
  tideTurn, tideDrift, toggleAnchor, winchPull,
  ANCHORS_PER_FLIGHT, HAULS_PER_FLIGHT, TIDE_EVERY,
} from '../physics.js';

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

check('version 1.0.0', VERSION === '1.0.0');
check('twelve channels open at M4', CHANNELS.length === 12);
check('romans I-XII', CHANNELS.map((c) => c.roman).join(' ') === 'I II III IV V VI VII VIII IX X XI XII');
check('sawtooth pars 10/16/24/17/26/21/17/27/20/24/22/31',
  CHANNELS.map((c) => c.par).join('/') === '10/16/24/17/26/21/17/27/20/24/22/31');
check('inert signs IV ebb, V anchor, VI winch, none on I-III',
  CHANNELS.slice(0, 3).every((c) => !c.sign) &&
  CHANNELS[3].sign.kind === 'ebb' && CHANNELS[4].sign.kind === 'anchor' &&
  CHANNELS[5].sign.kind === 'winch' &&
  CHANNELS.slice(3, 6).every((c) => c.sign.label.length > 10) &&
  CHANNELS.slice(6).every((c) => !c.sign));
for (const c of CHANNELS) {
  check('channel ' + c.roman + ' budget is par+4', c.budget === c.par + 4);
  check('channel ' + c.roman + ' buoys match moorings by colour',
    c.buoys.length === c.moorings.length &&
    c.buoys.every((b, i) => b.color === c.moorings[i].color));
  check('channel ' + c.roman + ' starts unmoored', !allMoored(c, createState(c)));
  check('channel ' + c.roman + ' hint teaches one line',
    typeof c.hint === 'string' && c.hint.length > 20 && !c.hint.includes('\n'));
}

// Sailing, pushing, denials.
const I = CHANNELS[0];
let s = createState(I);
let r = applyMove(I, s, 'N'); // tender at (2,0), north is edge
check('edge denial is named and free', !r.ok && /channel posts/.test(r.denial) && r.state.moves === 0);
r = applyMove(I, s, 'S'); // pushes crimson south
check('sailing into a buoy pushes it', r.ok && r.state.buoys[0].y === 2 &&
  r.events.some((e) => e.type === 'push'));
check('push spends one move', r.state.moves === 1);
r = applyMove(I, s, 'hold');
check('hold spends a move, nothing moves', r.ok && r.state.moves === 1 &&
  r.state.tender.x === s.tender.x && r.state.buoys[0].y === 1);
check('legal moves exclude the edge denial',
  legalMoves(I, s).join('') === 'ESWhold'.replace('hold', '') + 'hold' ||
  legalMoves(I, s).includes('hold') && !legalMoves(I, s).includes('N'));

// Blocked push: crimson hard against the rock at (5,2).
const trapped = { tender: { x: 3, y: 2 }, buoys: [{ x: 4, y: 2 }, { x: 4, y: 4 }],
  moves: 3, status: 'sailing', rank: null };
r = applyMove(I, trapped, 'E');
check('push into rock denied by name, free', !r.ok && /bare rock/.test(r.denial) &&
  r.state.moves === 3);
const shoalState = { tender: { x: 1, y: 4 }, buoys: [{ x: 2, y: 1 }, { x: 4, y: 4 }],
  moves: 0, status: 'sailing', rank: null };
r = applyMove(I, shoalState, 'W');
check('sailing onto a shoal denied by name', !r.ok && /shoal/.test(r.denial));
check('cellBlocker names kinds', cellBlocker(I, s, 5, 2) === 'rock' &&
  cellBlocker(I, s, 0, 4) === 'shoal' && cellBlocker(I, s, -1, 0) === 'edge' &&
  cellBlocker(I, s, 3, 3) === null);

// Mooring events, ranks, spent.
const nearWin = { tender: { x: 4, y: 3 }, buoys: [{ x: 5, y: 3 }, { x: 4, y: 4 }],
  moves: I.par - 1, status: 'sailing', rank: null };
// emerald at (4,4) must go east; tender steps south then east is
// two moves — instead set up the final push directly:
const finalPush = { tender: { x: 3, y: 4 }, buoys: [{ x: 5, y: 3 }, { x: 4, y: 4 }],
  moves: I.par - 1, status: 'sailing', rank: null };
r = applyMove(I, finalPush, 'E');
check('final push moors all, rank S at par', r.ok && r.state.status === 'moored' &&
  r.state.rank === 'S' && r.events.some((e) => e.type === 'win'));
check('moored event fired for the emerald', r.events.some((e) => e.type === 'moored' && e.buoy === 1));
check('ranks S/A/B/null at par, par+2, budget, over',
  rankFor(I, I.par) === 'S' && rankFor(I, I.par + 2) === 'A' &&
  rankFor(I, I.budget) === 'B' && rankFor(I, I.budget + 1) === null);
const lastMove = { ...createState(I), moves: I.budget - 1 };
r = applyMove(I, lastMove, 'hold');
check('budget spent ends the channel', r.ok && r.state.status === 'spent');
r = applyMove(I, r.state, 'S');
check('settled channel refuses moves', !r.ok);
check('mooredFlags reads rings', mooredFlags(I, finalPush).join() === 'true,false');

// Solver agrees with declared pars.
for (const c of CHANNELS) {
  const sol = solve(c);
  check('channel ' + c.roman + ' solver par ' + c.par, sol && sol.par === c.par,
    sol && sol.par);
}

// Depth systems unsealed at M4: tide VII, anchor VIII, winch IX,
// combined X-XII; I-VI still water (signs inert).
check('systems unsealed at M4',
  SYSTEMS.tide === true && SYSTEMS.anchor === true && SYSTEMS.winch === true);
check('per-channel systems wake VII/VIII/IX, combined X-XII',
  CHANNELS.slice(0, 6).every((c) => !c.systems || !c.systems.tide) &&
  CHANNELS[6].systems.tide && !CHANNELS[6].systems.anchor &&
  CHANNELS[7].systems.tide && CHANNELS[7].systems.anchor && !CHANNELS[7].systems.winch &&
  CHANNELS.slice(8).every((c) => c.systems.tide && c.systems.anchor && c.systems.winch) &&
  CHANNELS.slice(6).every((c) => ['N','E','S','W'].includes(c.tideDir)));
// Binding rules through applyMove.
const VII = CHANNELS[6];
let vs = createState(VII);
for (let i = 0; i < 3; i++) vs = applyMove(VII, vs, 'hold').state;
const ebb = applyMove(VII, vs, 'hold');
check('ebb fires on the 4th move and is named',
  ebb.ok && ebb.events.some((e) => e.type === 'drift' || e.type === 'drift-blocked'));
check('anchor sealed on VII (denied, free)',
  (() => { const r = applyMove(VII, createState(VII), 'a');
    return !r.ok && /wakes in VIII/.test(r.denial) && r.state.moves === 0; })());
check('winch sealed on VIII (denied, free)',
  (() => { const r = applyMove(CHANNELS[7], createState(CHANNELS[7]), 'f');
    return !r.ok && /wakes in IX/.test(r.denial) && r.state.moves === 0; })());
check('anchor with no buoy alongside denied by name',
  (() => { const VIII = CHANNELS[7];
    const far = { ...createState(VIII), tender: { x: 0, y: 0 },
      buoys: VIII.buoys.map((b) => ({ x: b.x, y: b.y })) };
    const r = applyMove(VIII, far, 'a');
    return !r.ok && /no buoy alongside/.test(r.denial); })());
check('system wakes VII/VIII/IX',
  SYSTEM_WAKES.tide === 'VII' && SYSTEM_WAKES.anchor === 'VIII' && SYSTEM_WAKES.winch === 'IX');
check('tide every 4th move', TIDE_EVERY === 4 && tideTurn(4) && tideTurn(8) &&
  !tideTurn(0) && !tideTurn(5));
const driftState = { tender: { x: 0, y: 0 }, buoys: [{ x: 2, y: 1 }, { x: 4, y: 4 }],
  moves: 4, status: 'sailing', rank: null };
let drift = tideDrift(I, driftState, [false, false], 'E');
check('ebb drift moves unanchored buoys down-tide',
  drift.buoys[0].x === 3 && drift.buoys[1].x === 5 &&
  drift.events.filter((e) => e.type === 'drift').length === 2);
drift = tideDrift(I, driftState, [true, false], 'E');
check('anchored buoy ignores the ebb', drift.buoys[0].x === 2 && drift.buoys[1].x === 5);
const blockedDrift = { tender: { x: 0, y: 0 }, buoys: [{ x: 4, y: 2 }, { x: 4, y: 4 }],
  moves: 4, status: 'sailing', rank: null };
drift = tideDrift(I, blockedDrift, [false, false], 'E');
check('drift into rock is named blocked',
  drift.buoys[0].x === 4 &&
  drift.events.some((e) => e.type === 'drift-blocked' && e.blocker === 'rock'));

check('two anchors per flight', ANCHORS_PER_FLIGHT === 2);
const beside = { tender: { x: 2, y: 0 }, buoys: [{ x: 2, y: 1 }, { x: 4, y: 4 }],
  moves: 0, status: 'sailing', rank: null };
let anch = toggleAnchor(beside, [false, false], 0);
check('anchor drops beside a buoy', anch && anch.dropped && anch.anchored[0]);
anch = toggleAnchor(beside, anch.anchored, 0);
check('anchor picks up again', anch && !anch.dropped && !anch.anchored[0]);
check('anchor refused from afar', toggleAnchor(beside, [false, false], 1) === null);
const bothDown = { tender: { x: 3, y: 4 }, buoys: [{ x: 2, y: 4 }, { x: 4, y: 4 }],
  moves: 0, status: 'sailing', rank: null };
check('third anchor refused when both are down',
  toggleAnchor({ ...bothDown, buoys: [...bothDown.buoys, { x: 3, y: 3 }] },
    [true, true, false], 2) === null);

check('three hauls per flight', HAULS_PER_FLIGHT === 3);
let haul = winchPull(I, beside, 0); // crimson south of tender, retreat north is edge
check('winch retreat into edge blocked by name', haul && !haul.ok && haul.blocker === 'edge');
const haulState = { tender: { x: 2, y: 2 }, buoys: [{ x: 2, y: 1 }, { x: 4, y: 4 }],
  moves: 0, status: 'sailing', rank: null };
haul = winchPull(I, haulState, 0);
check('winch hauls buoy into tender water, tender backwaters',
  haul.ok && haul.buoys[0].y === 2 && haul.tender.y === 3);
check('winch refused from afar', winchPull(I, haulState, 1) === null);

console.log('smoke: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
