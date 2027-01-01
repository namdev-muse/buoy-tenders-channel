// The Buoy Tender's Channel v0.5.1 — pure simulation.
// No DOM, no rendering, no randomness: the channel grid, buoy
// pushing, moorings, ranks and the exact solver live here so the
// smoke and bot harnesses can certify every channel headlessly.
//
// One readable verb: SAIL the tender one cell. Sailing into a
// channel buoy pushes it one cell if the water beyond is open;
// rock, shoal, the channel edge and other buoys block, and every
// denial is named and free (it spends no move). Moor every buoy
// on its colour-matched ring inside the move budget. Space holds
// station and does spend a move. Par is the solver-optimal number
// of moves; rank S at par, A at par+2, B inside the budget
// (par+4). There is no oracle: nothing here suggests where to sail.

export const VERSION = '0.5.1';

export const DIRS = {
  N: { dx: 0, dy: -1, name: 'north' },
  E: { dx: 1, dy: 0, name: 'east' },
  S: { dx: 0, dy: 1, name: 'south' },
  W: { dx: -1, dy: 0, name: 'west' },
};
export const DIR_ORDER = ['N', 'E', 'S', 'W'];

// Depth systems, unsealed at M4: ebb tide wakes VII, the anchor
// VIII, the winch IX, combined X-XII. Each channel carries its own
// `systems` flags + `tideDir`; I-VI stay still water (IV-VI signs
// remain inert labels). Binding rules from the sprint GOAL.md,
// with one recorded adjustment: A/W are WASD sail keys, so the
// anchor is Q and the winch is E (solver codes 'a' / 'f').
export const SYSTEMS = { tide: true, anchor: true, winch: true };
export const SYSTEM_WAKES = { tide: 'VII', anchor: 'VIII', winch: 'IX' };

// --- Ebb tide (VII): every 4th move, after the tender's move,
// each unanchored buoy drifts one cell down-tide (the channel's
// tide direction) if that water is open. Rock, shoal, edge, the
// tender and other buoys block the drift; a blocked drift is
// named. Buoys drift in chart order, one at a time, so a buoy
// that has just drifted can block the next. No tide fires on the
// move that moors the last buoy. Solver state then includes the
// move count modulo 4.
export const TIDE_EVERY = 4;
export function tideTurn(moves) {
  return moves > 0 && moves % TIDE_EVERY === 0;
}
export function tideDrift(level, state, anchored, dir) {
  const d = DIRS[dir];
  const buoys = state.buoys.map((b) => ({ ...b }));
  const events = [];
  buoys.forEach((b, i) => {
    if (anchored && anchored[i]) return;
    const nx = b.x + d.dx, ny = b.y + d.dy;
    const blocker = cellBlocker(level, { tender: state.tender, buoys }, nx, ny, i);
    if (blocker) {
      events.push({ type: 'drift-blocked', buoy: i, blocker });
    } else {
      events.push({ type: 'drift', buoy: i, from: { ...b }, to: { x: nx, y: ny } });
      b.x = nx; b.y = ny;
    }
  });
  return { buoys, events };
}

// --- The anchor (VIII): press A beside a buoy to drop or pick up
// the anchor on it; either way it costs the move and the tender
// holds station. An anchored buoy ignores the ebb tide. Two
// anchors ride on the tender each flight: at most two buoys can
// be anchored at once, and picking one up frees it for another.
export const ANCHORS_PER_FLIGHT = 2;
export function toggleAnchor(state, anchored, buoyIndex) {
  const b = state.buoys[buoyIndex];
  if (!b) return null;
  const beside = Math.abs(state.tender.x - b.x) + Math.abs(state.tender.y - b.y) === 1;
  if (!beside) return null;
  const next = anchored.slice();
  if (next[buoyIndex]) {
    next[buoyIndex] = false;
    return { anchored: next, dropped: false };
  }
  if (next.filter(Boolean).length >= ANCHORS_PER_FLIGHT) return null;
  next[buoyIndex] = true;
  return { anchored: next, dropped: true };
}

// --- The winch (IX): press W beside a buoy to haul it one cell
// toward the tender. The buoy takes the tender's water and the
// tender backwaters one cell directly away from the buoy, so the
// retreat cell must be open water; a blocked retreat is a named,
// free denial. A haul costs the move. Three hauls per flight.
// (A buoy cannot share the tender's cell, so "tender holds
// station" is realised as this one-cell backwater; see GOAL.md.)
export const HAULS_PER_FLIGHT = 3;
export function winchPull(level, state, buoyIndex) {
  const b = state.buoys[buoyIndex];
  if (!b) return null;
  const dx = state.tender.x - b.x, dy = state.tender.y - b.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return null;
  const rx = state.tender.x + dx, ry = state.tender.y + dy;
  const blocker = cellBlocker(level, state, rx, ry, buoyIndex);
  if (blocker) return { ok: false, blocker };
  const buoys = state.buoys.map((p) => ({ ...p }));
  buoys[buoyIndex] = { x: state.tender.x, y: state.tender.y };
  return { ok: true, tender: { x: rx, y: ry }, buoys };
}

// What blocks a cell, or null if it is open water. `ignoreBuoy`
// lets a buoy's own cell count as open for drift/winch checks.
export function cellBlocker(level, state, x, y, ignoreBuoy = -1) {
  if (x < 0 || y < 0 || x >= level.w || y >= level.h) return 'edge';
  const wall = level.walls.find((w) => w.x === x && w.y === y);
  if (wall) return wall.kind; // 'rock' | 'shoal'
  if (state.tender && state.tender.x === x && state.tender.y === y) return 'tender';
  const bi = state.buoys.findIndex((b, i) => i !== ignoreBuoy && b.x === x && b.y === y);
  if (bi >= 0) return 'buoy';
  return null;
}

export const BUOY_KINDS = {
  crimson: { label: 'crimson cone', shape: 'cone' },
  emerald: { label: 'emerald can', shape: 'can' },
  amber: { label: 'amber sphere', shape: 'sphere' },
};

// All twelve channels open; depth systems unsealed at M4
// (ebb VII, anchor VIII, winch IX, combined X-XII), VII-XII
// re-searched and re-certified under the binding rules with
// ablation evidence in tests/bot.js. Sawtooth pars after VI's
// 21: 17/27/20/24/22/31.
// IV-VI each carry one inert depth sign where it will stand:
// ebb-stream ribbons (IV), the bow anchor (V), the winch drum
// aft (VI) — labelled in the chart, still sealed as systems.
// Pars are solver-optimal moves (certified in tests/bot.js);
// budget is par+4. Walls: rock (grey, hard) and shoal (sand).
export const CHANNELS = [
  {
    roman: 'I', name: 'First Moorings', sub: 'A short reach below the harbour wall',
    w: 7, h: 5, tender: { x: 2, y: 0 },
    walls: [
      { x: 5, y: 2, kind: 'rock' },
      { x: 0, y: 4, kind: 'shoal' },
    ],
    buoys: [
      { x: 2, y: 1, color: 'crimson' },
      { x: 4, y: 4, color: 'emerald' },
    ],
    moorings: [
      { x: 5, y: 3, color: 'crimson' },
      { x: 5, y: 4, color: 'emerald' },
    ],
    par: 10, budget: 14,
    hint: 'Sail into a buoy to push it. A buoy hard against rock cannot be hauled back.',
  },
  {
    roman: 'II', name: 'The Long Reach', sub: 'Two marks, one tender, order matters',
    w: 8, h: 6, tender: { x: 2, y: 0 },
    walls: [
      { x: 6, y: 2, kind: 'rock' },
      { x: 0, y: 5, kind: 'shoal' },
      { x: 7, y: 0, kind: 'shoal' },
    ],
    buoys: [
      { x: 2, y: 1, color: 'crimson' },
      { x: 2, y: 4, color: 'emerald' },
    ],
    moorings: [
      { x: 6, y: 3, color: 'crimson' },
      { x: 5, y: 4, color: 'emerald' },
    ],
    par: 16, budget: 20,
    hint: 'The order you moor them is half the chart. East first is not always east best.',
  },
  {
    roman: 'III', name: 'Three Marks at Dawn', sub: 'Crimson, emerald and amber on one tide',
    w: 9, h: 7, tender: { x: 2, y: 0 },
    walls: [
      { x: 7, y: 2, kind: 'rock' },
      { x: 1, y: 4, kind: 'rock' },
      { x: 0, y: 6, kind: 'shoal' },
      { x: 8, y: 6, kind: 'shoal' },
    ],
    buoys: [
      { x: 2, y: 1, color: 'crimson' },
      { x: 5, y: 4, color: 'emerald' },
      { x: 2, y: 5, color: 'amber' },
    ],
    moorings: [
      { x: 7, y: 3, color: 'crimson' },
      { x: 7, y: 4, color: 'emerald' },
      { x: 5, y: 5, color: 'amber' },
    ],
    par: 24, budget: 28,
    hint: 'A moored buoy is still a wall to sail around. Mind where you leave each mark.',
  },
  {
    roman: 'IV', name: 'The Shoal Gate', sub: 'Ebb-stream ribbons on still water',
    w: 9, h: 6, tender: { x: 2, y: 0 },
    walls: [
      { x: 7, y: 2, kind: 'rock' },
      { x: 4, y: 0, kind: 'shoal' },
      { x: 0, y: 5, kind: 'shoal' },
      { x: 8, y: 5, kind: 'shoal' },
    ],
    buoys: [
      { x: 2, y: 1, color: 'crimson' },
      { x: 3, y: 4, color: 'emerald' },
    ],
    moorings: [
      { x: 7, y: 3, color: 'crimson' },
      { x: 6, y: 4, color: 'emerald' },
    ],
    par: 17, budget: 21,
    sign: { kind: 'ebb', label: 'ebb-stream ribbons · the tide wakes VII' },
    hint: 'Pale ribbons show where the ebb will run when it wakes in VII. For now the water is still — mind the rock.',
  },
  {
    roman: 'V', name: 'Gullwater Bend', sub: 'The anchor rides at her bow',
    w: 10, h: 7, tender: { x: 2, y: 0 },
    walls: [
      { x: 8, y: 2, kind: 'rock' },
      { x: 1, y: 4, kind: 'rock' },
      { x: 9, y: 0, kind: 'shoal' },
      { x: 4, y: 6, kind: 'shoal' },
      { x: 0, y: 6, kind: 'shoal' },
      { x: 9, y: 6, kind: 'shoal' },
    ],
    buoys: [
      { x: 2, y: 1, color: 'crimson' },
      { x: 5, y: 4, color: 'emerald' },
      { x: 2, y: 5, color: 'amber' },
    ],
    moorings: [
      { x: 8, y: 3, color: 'crimson' },
      { x: 7, y: 4, color: 'emerald' },
      { x: 5, y: 5, color: 'amber' },
    ],
    par: 26, budget: 30,
    sign: { kind: 'anchor', label: 'the bow anchor · wakes VIII' },
    hint: 'Her bow anchor is shipped and waiting for VIII. Today your only anchor is the order you moor them in.',
  },
  {
    roman: 'VI', name: 'The Harbour Mouth', sub: 'The winch drum waits aft',
    w: 8, h: 7, tender: { x: 2, y: 0 },
    walls: [
      { x: 6, y: 2, kind: 'rock' },
      { x: 0, y: 6, kind: 'shoal' },
      { x: 7, y: 6, kind: 'shoal' },
    ],
    buoys: [
      { x: 2, y: 1, color: 'crimson' },
      { x: 4, y: 4, color: 'emerald' },
      { x: 2, y: 5, color: 'amber' },
    ],
    moorings: [
      { x: 6, y: 3, color: 'crimson' },
      { x: 6, y: 4, color: 'emerald' },
      { x: 5, y: 5, color: 'amber' },
    ],
    par: 21, budget: 25,
    sign: { kind: 'winch', label: 'the winch drum aft · wakes IX' },
    hint: 'The winch drum aft wakes in IX. Until then, a buoy shouldered against rock stays there.',
  },
  {
    roman: 'VII', name: 'Ebbwater', sub: 'The ebb runs north, and it is awake',
    w: 9, h: 7, tender: { x: 1, y: 1 },
    walls: [
      { x: 3, y: 2, kind: 'rock' },
      { x: 7, y: 3, kind: 'shoal' },
      { x: 2, y: 0, kind: 'shoal' },
    ],
    buoys: [
      { x: 6, y: 2, color: 'crimson' },
      { x: 6, y: 6, color: 'emerald' },
    ],
    moorings: [
      { x: 3, y: 3, color: 'crimson' },
      { x: 6, y: 2, color: 'emerald' },
    ],
    par: 17, budget: 21,
    systems: { tide: true }, tideDir: 'N',
    hint: 'The ebb runs north every fourth move. Let it carry her — but count, or it carries her past her ring.',
  },
  {
    roman: 'VIII', name: 'Anchor Watch', sub: 'Pin what the ebb would steal',
    w: 9, h: 6, tender: { x: 2, y: 0 },
    walls: [
      { x: 8, y: 2, kind: 'rock' },
      { x: 3, y: 0, kind: 'shoal' },
      { x: 1, y: 4, kind: 'rock' },
      { x: 8, y: 5, kind: 'shoal' },
    ],
    buoys: [
      { x: 0, y: 2, color: 'crimson' },
      { x: 0, y: 3, color: 'emerald' },
      { x: 2, y: 5, color: 'amber' },
    ],
    moorings: [
      { x: 7, y: 5, color: 'crimson' },
      { x: 7, y: 4, color: 'emerald' },
      { x: 4, y: 5, color: 'amber' },
    ],
    par: 27, budget: 31,
    systems: { tide: true, anchor: true }, tideDir: 'E',
    hint: 'Q beside a buoy drops the anchor; she will not drift while it holds. Two anchors ride with her.',
  },
  {
    roman: 'IX', name: 'The Winch', sub: 'Haul her back from where pushing cannot go',
    w: 9, h: 7, tender: { x: 6, y: 0 },
    walls: [
      { x: 2, y: 2, kind: 'rock' },
      { x: 5, y: 0, kind: 'shoal' },
      { x: 7, y: 4, kind: 'rock' },
      { x: 0, y: 6, kind: 'shoal' },
    ],
    buoys: [
      { x: 6, y: 1, color: 'crimson' },
      { x: 5, y: 4, color: 'emerald' },
      { x: 7, y: 5, color: 'amber' },
    ],
    moorings: [
      { x: 2, y: 3, color: 'crimson' },
      { x: 8, y: 5, color: 'emerald' },
      { x: 7, y: 6, color: 'amber' },
    ],
    par: 20, budget: 24,
    systems: { tide: true, anchor: true, winch: true }, tideDir: 'W',
    hint: 'E beside a buoy hauls her into your water as you backwater. Three hauls — spend them where pushing cannot go.',
  },
  {
    roman: 'X', name: 'Cross-Tide', sub: 'Westward ebb, three marks, no mercy',
    w: 10, h: 6, tender: { x: 7, y: 0 },
    walls: [
      { x: 2, y: 2, kind: 'rock' },
      { x: 8, y: 3, kind: 'shoal' },
      { x: 0, y: 5, kind: 'shoal' },
    ],
    buoys: [
      { x: 6, y: 1, color: 'crimson' },
      { x: 3, y: 3, color: 'emerald' },
      { x: 8, y: 5, color: 'amber' },
    ],
    moorings: [
      { x: 2, y: 4, color: 'crimson' },
      { x: 7, y: 4, color: 'emerald' },
      { x: 6, y: 5, color: 'amber' },
    ],
    par: 24, budget: 28,
    systems: { tide: true, anchor: true, winch: true }, tideDir: 'W',
    hint: 'Ebb, anchor and winch together now. Settle the far marks before the near ones wall you in.',
  },
  {
    roman: 'XI', name: 'The Narrow Gut', sub: 'A southward ebb in a tight gut',
    w: 8, h: 7, tender: { x: 2, y: 0 },
    walls: [
      { x: 6, y: 2, kind: 'rock' },
      { x: 0, y: 4, kind: 'shoal' },
      { x: 7, y: 6, kind: 'shoal' },
    ],
    buoys: [
      { x: 2, y: 1, color: 'crimson' },
      { x: 5, y: 4, color: 'emerald' },
      { x: 2, y: 3, color: 'amber' },
    ],
    moorings: [
      { x: 2, y: 6, color: 'crimson' },
      { x: 4, y: 1, color: 'emerald' },
      { x: 5, y: 5, color: 'amber' },
    ],
    par: 22, budget: 26,
    systems: { tide: true, anchor: true, winch: true }, tideDir: 'S',
    hint: 'The gut is narrow and the ebb runs south. Plan the return before the push.',
  },
  {
    roman: 'XII', name: "The Tender's Channel", sub: 'The whole estuary, end to end',
    w: 9, h: 6, tender: { x: 2, y: 5 },
    walls: [
      { x: 7, y: 4, kind: 'rock' },
    ],
    buoys: [
      { x: 7, y: 2, color: 'crimson' },
      { x: 7, y: 5, color: 'emerald' },
      { x: 1, y: 0, color: 'amber' },
    ],
    moorings: [
      { x: 3, y: 3, color: 'crimson' },
      { x: 8, y: 4, color: 'emerald' },
      { x: 7, y: 5, color: 'amber' },
    ],
    par: 31, budget: 35,
    systems: { tide: true, anchor: true, winch: true }, tideDir: 'E',
    hint: 'Every lesson at once: the ebb, the anchor, the winch, the rock. Moor her like you mean it.',
  },
];


export function createState(level) {
  return {
    tender: { ...level.tender },
    buoys: level.buoys.map((b) => ({ x: b.x, y: b.y })),
    moves: 0,
    anchored: level.buoys.map(() => false),
    haulsLeft: HAULS_PER_FLIGHT,
    status: 'sailing', // 'sailing' | 'moored' | 'spent'
    rank: null,
  };
}

export function mooredFlags(level, state) {
  return state.buoys.map((b, i) =>
    b.x === level.moorings[i].x && b.y === level.moorings[i].y);
}
export function allMoored(level, state) {
  return mooredFlags(level, state).every(Boolean);
}
export function rankFor(level, moves) {
  if (moves <= level.par) return 'S';
  if (moves <= level.par + 2) return 'A';
  if (moves <= level.budget) return 'B';
  return null;
}

const DENIALS = {
  edge: 'the channel edge — no water beyond the posts',
  rock: 'bare rock',
  shoal: 'a sand shoal, too shallow for the tender',
  buoy: 'another buoy',
  tender: 'the tender herself',
};

// Apply one move: 'N'|'E'|'S'|'W' sail (pushing a buoy if one is
// in the way), 'hold' (Space), 'a' anchor toggle (Q), 'f' winch
// haul (E). Denials are free: ok=false, state unchanged, denial
// named. Resolution order: move/push -> mooring check -> ebb
// drift (every 4th move, tide channels only; never on the move
// that moors the last buoy) -> spent check. Anchor/winch act on
// the first buoy beside the tender in chart order (anchor prefers
// an unanchored neighbour, else picks up the first anchored one);
// the readout names the buoy, so ownership is unambiguous.
export function adjacentBuoys(state) {
  const out = [];
  state.buoys.forEach((b, i) => {
    if (Math.abs(state.tender.x - b.x) + Math.abs(state.tender.y - b.y) === 1) out.push(i);
  });
  return out;
}
export function applyMove(level, state, move) {
  if (state.status !== 'sailing') {
    return { ok: false, state, denial: 'the channel is settled', events: [] };
  }
  const sys = level.systems || {};
  const before = mooredFlags(level, state);
  let tender = { ...state.tender };
  let buoys = state.buoys.map((b) => ({ ...b }));
  let anchored = (state.anchored || level.buoys.map(() => false)).slice();
  let haulsLeft = state.haulsLeft === undefined ? HAULS_PER_FLIGHT : state.haulsLeft;
  const events = [];
  if (move === 'hold') {
    events.push({ type: 'hold' });
  } else if (move === 'a') {
    if (!sys.anchor) return { ok: false, state, events: [], denial: 'the anchor is still shipped — it wakes in VIII' };
    const adj = adjacentBuoys(state);
    if (!adj.length) return { ok: false, state, events: [], denial: 'no buoy alongside to anchor — sail beside one first' };
    const unanchored = adj.filter((i) => !anchored[i]);
    if (unanchored.length && anchored.filter(Boolean).length >= ANCHORS_PER_FLIGHT) {
      return { ok: false, state, events: [], denial: 'both anchors are already down — pick one up first' };
    }
    const bi = unanchored.length ? unanchored[0] : adj[0];
    const r = toggleAnchor(state, anchored, bi);
    if (!r) return { ok: false, state, events: [], denial: 'the anchor will not hold there' };
    anchored = r.anchored;
    events.push({ type: r.dropped ? 'anchor-drop' : 'anchor-up', buoy: bi });
  } else if (move === 'f') {
    if (!sys.winch) return { ok: false, state, events: [], denial: 'the winch drum is still lashed — it wakes in IX' };
    const adj = adjacentBuoys(state);
    if (!adj.length) return { ok: false, state, events: [], denial: 'no buoy alongside to haul — sail beside one first' };
    if (haulsLeft <= 0) return { ok: false, state, events: [], denial: 'the winch drum is spent — no hauls left this flight' };
    let done = false, firstBlocker = null, firstBuoy = adj[0];
    for (const bi of adj) {
      const r = winchPull(level, state, bi);
      if (r && r.ok) {
        events.push({ type: 'winch', buoy: bi, from: { ...state.buoys[bi] }, to: { ...state.tender } });
        tender = r.tender; buoys = r.buoys; haulsLeft -= 1; done = true;
        break;
      }
      if (r && !r.ok && !firstBlocker) { firstBlocker = r.blocker; firstBuoy = bi; }
    }
    if (!done) {
      return { ok: false, state, events: [], buoy: firstBuoy, blocker: firstBlocker,
        denial: `she cannot backwater to haul the ${BUOY_KINDS[level.buoys[firstBuoy].color].label} — ${DENIALS[firstBlocker]} astern` };
    }
  } else {
    const d = DIRS[move];
    if (!d) return { ok: false, state, denial: 'no such bearing', events: [] };
    const tx = tender.x + d.dx, ty = tender.y + d.dy;
    const bi = buoys.findIndex((b) => b.x === tx && b.y === ty);
    if (bi >= 0) {
      const bx = tx + d.dx, by = ty + d.dy;
      const blocker = cellBlocker(level, { tender, buoys }, bx, by, bi);
      if (blocker) {
        return {
          ok: false, state, events: [],
          denial: `the ${BUOY_KINDS[level.buoys[bi].color].label} will not budge — ${DENIALS[blocker]} beyond it`,
          buoy: bi, blocker,
        };
      }
      events.push({ type: 'push', buoy: bi, dir: move, from: { x: tx, y: ty }, to: { x: bx, y: by } });
      buoys[bi] = { x: bx, y: by };
    } else {
      const blocker = cellBlocker(level, { tender, buoys }, tx, ty);
      if (blocker) {
        return {
          ok: false, state, events: [], blocker,
          denial: blocker === 'edge'
            ? 'the tender will not sail past the channel posts'
            : `no water there — ${DENIALS[blocker]}`,
        };
      }
      events.push({ type: 'sail', dir: move });
    }
    tender = { x: tx, y: ty };
  }
  const next = { tender, buoys, anchored, haulsLeft, moves: state.moves + 1, status: 'sailing', rank: null };
  const noteMoorings = (prev) => {
    const now = mooredFlags(level, next);
    now.forEach((m, i) => {
      if (m && !prev[i]) events.push({ type: 'moored', buoy: i });
      if (!m && prev[i]) events.push({ type: 'unmoored', buoy: i });
    });
    return now;
  };
  let flags = noteMoorings(before);
  if (!flags.every(Boolean) && sys.tide && tideTurn(next.moves)) {
    const drift = tideDrift(level, next, anchored, level.tideDir);
    next.buoys = drift.buoys;
    for (const e of drift.events) events.push({ ...e, dir: level.tideDir });
    flags = noteMoorings(flags);
  }
  if (flags.every(Boolean)) {
    next.status = 'moored';
    next.rank = rankFor(level, next.moves);
    events.push({ type: 'win', rank: next.rank });
  } else if (next.moves >= level.budget) {
    next.status = 'spent';
    events.push({ type: 'spent' });
  }
  return { ok: true, state: next, events };
}

export function legalMoves(level, state) {
  if (state.status !== 'sailing') return [];
  const out = [];
  for (const d of DIR_ORDER) {
    if (applyMove(level, state, d).ok) out.push(d);
  }
  out.push('hold');
  if (level.systems && level.systems.anchor && applyMove(level, state, 'a').ok) out.push('a');
  if (level.systems && level.systems.winch && applyMove(level, state, 'f').ok) out.push('f');
  return out;
}

// Exact solver: A* over (tender, buoys, anchored, hauls left,
// moves mod 4) with heuristic "sum of buoy-to-ring Manhattan
// distances". On tide channels drift can lower that sum by more
// than one per move, so the heuristic is inadmissible there: the
// search keeps an incumbent goal and only stops when every open
// node has g + admissibleBound >= incumbent, which proves par.
// The inner transition mirrors applyMove exactly (bot.js replays
// every solver line through applyMove to prove it). opts.disable
// ('tide'|'anchor'|'winch') runs the ablation; opts.maxExpansions
// caps the search (returns { capped: true }); opts.maxPar prunes
// any node that cannot finish within maxPar (ablation proof:
// no line at or under par with the system off).
export function solve(level, opts = {}) {
  const lvl = opts.disable
    ? { ...level, systems: { ...(level.systems || {}), [opts.disable]: false } }
    : level;
  const sys = lvl.systems || {};
  const W = lvl.w, H = lvl.h, n = lvl.buoys.length;
  const walls = new Set(lvl.walls.map((w) => w.y * W + w.x));
  const rings = lvl.moorings.map((m) => [m.x, m.y]);
  const tide = sys.tide ? DIRS[lvl.tideDir] : null;
  // Compact state: [tx, ty, b0x, b0y, ...], mask, hauls, moves.
  const startPos = [lvl.tender.x, lvl.tender.y];
  for (const b of lvl.buoys) startPos.push(b.x, b.y);
  const hOf = (pos) => {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += Math.abs(pos[2 + 2 * i] - rings[i][0]) + Math.abs(pos[3 + 2 * i] - rings[i][1]);
    }
    return sum;
  };
  const boundOf = (pos) => {
    const sum = hOf(pos);
    if (!tide) return sum;
    let k = 0;
    while (k + n * Math.ceil(k / TIDE_EVERY) < sum) k++;
    return k;
  };
  const keyOf = (pos, mask, hauls, moves) => {
    let k = moves % TIDE_EVERY;
    k = k * 4 + hauls;
    k = k * 8 + mask;
    for (let i = pos.length - 1; i >= 0; i -= 2) k = k * 128 + (pos[i] * W + pos[i - 1]);
    return k;
  };
  const blocked = (pos, x, y, ignore) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return true;
    if (walls.has(y * W + x)) return true;
    if (pos[0] === x && pos[1] === y) return true;
    for (let i = 0; i < n; i++) {
      if (i !== ignore && pos[2 + 2 * i] === x && pos[3 + 2 * i] === y) return true;
    }
    return false;
  };
  const allMooredPos = (pos) => {
    for (let i = 0; i < n; i++) {
      if (pos[2 + 2 * i] !== rings[i][0] || pos[3 + 2 * i] !== rings[i][1]) return false;
    }
    return true;
  };
  // One transition; returns [pos, mask, hauls] or null if denied.
  const step = (pos, mask, hauls, moves, move) => {
    let p = pos.slice(), m = mask, hl = hauls;
    if (move === 'hold') {
      // holds station
    } else if (move === 'a') {
      const adj = [];
      for (let i = 0; i < n; i++) {
        if (Math.abs(p[0] - p[2 + 2 * i]) + Math.abs(p[1] - p[3 + 2 * i]) === 1) adj.push(i);
      }
      if (!adj.length) return null;
      const unanchored = adj.filter((i) => !(m & (1 << i)));
      const down = [0, 1, 2].filter((i) => m & (1 << i)).length;
      if (unanchored.length && down >= ANCHORS_PER_FLIGHT) return null;
      const bi = unanchored.length ? unanchored[0] : adj[0];
      m ^= (1 << bi);
    } else if (move === 'f') {
      if (hl <= 0) return null;
      let done = false;
      for (let i = 0; i < n && !done; i++) {
        const dx = p[0] - p[2 + 2 * i], dy = p[1] - p[3 + 2 * i];
        if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
        const rx = p[0] + dx, ry = p[1] + dy;
        if (blocked(p, rx, ry, i)) continue;
        p[2 + 2 * i] = p[0]; p[3 + 2 * i] = p[1];
        p[0] = rx; p[1] = ry; hl -= 1; done = true;
      }
      if (!done) return null;
    } else {
      const d = DIRS[move];
      const tx = p[0] + d.dx, ty = p[1] + d.dy;
      let bi = -1;
      for (let i = 0; i < n; i++) if (p[2 + 2 * i] === tx && p[3 + 2 * i] === ty) bi = i;
      if (bi >= 0) {
        const bx = tx + d.dx, by = ty + d.dy;
        if (blocked(p, bx, by, bi)) return null;
        p[2 + 2 * bi] = bx; p[3 + 2 * bi] = by;
      } else if (blocked(p, tx, ty, -1)) return null;
      p[0] = tx; p[1] = ty;
    }
    const nextMoves = moves + 1;
    if (!allMooredPos(p) && tide && tideTurn(nextMoves)) {
      for (let i = 0; i < n; i++) {
        if (m & (1 << i)) continue;
        const nx = p[2 + 2 * i] + tide.dx, ny = p[3 + 2 * i] + tide.dy;
        if (!blocked(p, nx, ny, i)) { p[2 + 2 * i] = nx; p[3 + 2 * i] = ny; }
      }
    }
    return [p, m, hl];
  };
  const moveSet = [...DIR_ORDER];
  if (tide) moveSet.push('hold');
  if (sys.anchor) moveSet.push('a');
  if (sys.winch) moveSet.push('f');
  const heap = [];
  const push = (node) => {
    heap.push(node);
    let i = heap.length - 1;
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (heap[par].f < heap[i].f || (heap[par].f === heap[i].f && heap[par].h <= heap[i].h)) break;
      [heap[par], heap[i]] = [heap[i], heap[par]]; i = par;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && (heap[l].f < heap[m].f ||
          (heap[l].f === heap[m].f && heap[l].h < heap[m].h))) m = l;
        if (r < heap.length && (heap[r].f < heap[m].f ||
          (heap[r].f === heap[m].f && heap[r].h < heap[m].h))) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  const root = { pos: startPos, mask: 0, hauls: HAULS_PER_FLIGHT, g: 0,
    h: hOf(startPos), parent: null, move: null };
  root.f = root.h;
  push(root);
  const best = new Map([[keyOf(startPos, 0, HAULS_PER_FLIGHT, 0), 0]]);
  let incumbent = null, expansions = 0;
  const cap = opts.maxExpansions || Infinity;
  while (heap.length) {
    const cur = pop();
    if (incumbent && cur.g + boundOf(cur.pos) >= incumbent.g) break;
    if (allMooredPos(cur.pos)) {
      if (!incumbent || cur.g < incumbent.g) incumbent = cur;
      continue;
    }
    if (best.get(keyOf(cur.pos, cur.mask, cur.hauls, cur.g)) < cur.g) continue;
    if (++expansions > cap) return { capped: true, expansions };
    for (const move of moveSet) {
      const r = step(cur.pos, cur.mask, cur.hauls, cur.g, move);
      if (!r) continue;
      const [pos, mask, hauls] = r;
      const g = cur.g + 1;
      const k = keyOf(pos, mask, hauls, g);
      if (best.has(k) && best.get(k) <= g) continue;
      if (incumbent && g >= incumbent.g && !allMooredPos(pos)) continue;
      if (opts.maxPar !== undefined && g + boundOf(pos) > opts.maxPar) continue;
      best.set(k, g);
      const h = hOf(pos);
      push({ pos, mask, hauls, g, h, f: g + h, parent: cur, move });
    }
  }
  if (!incumbent) return null;
  const line = [];
  for (let node = incumbent; node.parent; node = node.parent) line.unshift(node.move);
  return { par: incumbent.g, line, expansions };
}
