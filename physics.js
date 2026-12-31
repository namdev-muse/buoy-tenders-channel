// The Buoy Tender's Channel v0.3.0 — pure simulation.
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

export const VERSION = '0.3.0';

export const DIRS = {
  N: { dx: 0, dy: -1, name: 'north' },
  E: { dx: 1, dy: 0, name: 'east' },
  S: { dx: 0, dy: 1, name: 'south' },
  W: { dx: -1, dy: 0, name: 'west' },
};
export const DIR_ORDER = ['N', 'E', 'S', 'W'];

// Depth systems, sealed at M1. The pure helpers below are bound and
// smoke-tested now; the flags stay false until M4 unseals them
// (ebb tide VII, the anchor VIII, the winch IX, combined X-XII).
// Binding rules are recorded in the sprint GOAL.md.
export const SYSTEMS = { tide: false, anchor: false, winch: false };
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

// All twelve channels open at M3 (VII-XII surveyed, systems
// still sealed until M4); sawtooth pars 19/28/22/27/24/29.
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
    roman: 'VII', name: 'Ebbwater', sub: 'Westward water, the ebb still charted only',
    w: 9, h: 7, tender: { x: 6, y: 0 },
    walls: [
      { x: 3, y: 2, kind: 'rock' },
      { x: 7, y: 3, kind: 'shoal' },
      { x: 0, y: 6, kind: 'shoal' },
    ],
    buoys: [
      { x: 6, y: 1, color: 'crimson' },
      { x: 5, y: 4, color: 'emerald' },
    ],
    moorings: [
      { x: 3, y: 3, color: 'crimson' },
      { x: 0, y: 4, color: 'emerald' },
    ],
    par: 19, budget: 23,
    hint: 'This reach runs west. Shoulder the crimson south before you turn her toward her ring.',
  },
  {
    roman: 'VIII', name: 'Anchor Watch', sub: 'A long east reach, no anchor yet to help',
    w: 9, h: 6, tender: { x: 2, y: 0 },
    walls: [
      { x: 8, y: 2, kind: 'rock' },
      { x: 3, y: 0, kind: 'shoal' },
      { x: 1, y: 4, kind: 'rock' },
      { x: 8, y: 5, kind: 'shoal' },
    ],
    buoys: [
      { x: 2, y: 1, color: 'crimson' },
      { x: 3, y: 4, color: 'emerald' },
      { x: 2, y: 5, color: 'amber' },
    ],
    moorings: [
      { x: 8, y: 3, color: 'crimson' },
      { x: 7, y: 4, color: 'emerald' },
      { x: 4, y: 5, color: 'amber' },
    ],
    par: 28, budget: 32,
    hint: 'Three marks and no anchor to pin them with yet. The order you settle them is the anchor.',
  },
  {
    roman: 'IX', name: 'The Winch', sub: 'West again, and nothing to haul her back',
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
      { x: 1, y: 4, color: 'emerald' },
      { x: 5, y: 5, color: 'amber' },
    ],
    par: 22, budget: 26,
    hint: 'The winch is still sealed. West of the rock is a long way back — push from the right side.',
  },
  {
    roman: 'X', name: 'Cross-Tide', sub: 'The widest water on the chart',
    w: 10, h: 6, tender: { x: 7, y: 0 },
    walls: [
      { x: 2, y: 2, kind: 'rock' },
      { x: 8, y: 3, kind: 'shoal' },
      { x: 0, y: 5, kind: 'shoal' },
    ],
    buoys: [
      { x: 7, y: 1, color: 'crimson' },
      { x: 4, y: 4, color: 'emerald' },
      { x: 8, y: 5, color: 'amber' },
    ],
    moorings: [
      { x: 2, y: 3, color: 'crimson' },
      { x: 1, y: 4, color: 'emerald' },
      { x: 6, y: 5, color: 'amber' },
    ],
    par: 27, budget: 31,
    hint: 'Wide water, long shoulders. Settle the far marks before the near ones wall you in.',
  },
  {
    roman: 'XI', name: 'The Narrow Gut', sub: 'A tight gut past the shoal',
    w: 8, h: 7, tender: { x: 2, y: 0 },
    walls: [
      { x: 6, y: 2, kind: 'rock' },
      { x: 1, y: 3, kind: 'shoal' },
      { x: 7, y: 6, kind: 'shoal' },
    ],
    buoys: [
      { x: 2, y: 1, color: 'crimson' },
      { x: 5, y: 4, color: 'emerald' },
      { x: 2, y: 5, color: 'amber' },
    ],
    moorings: [
      { x: 6, y: 3, color: 'crimson' },
      { x: 7, y: 4, color: 'emerald' },
      { x: 5, y: 5, color: 'amber' },
    ],
    par: 24, budget: 28,
    hint: 'The gut is narrow and the shoal cuts the short way home. Plan the return before the push.',
  },
  {
    roman: 'XII', name: "The Tender's Channel", sub: 'The whole estuary, end to end',
    w: 9, h: 6, tender: { x: 2, y: 0 },
    walls: [
      { x: 5, y: 2, kind: 'rock' },
    ],
    buoys: [
      { x: 2, y: 1, color: 'crimson' },
      { x: 3, y: 4, color: 'emerald' },
      { x: 1, y: 5, color: 'amber' },
    ],
    moorings: [
      { x: 5, y: 3, color: 'crimson' },
      { x: 8, y: 4, color: 'emerald' },
      { x: 7, y: 5, color: 'amber' },
    ],
    par: 29, budget: 33,
    hint: 'Every lesson at once: the rock, the order, the long way back. Moor her like you mean it.',
  },
];


export function createState(level) {
  return {
    tender: { ...level.tender },
    buoys: level.buoys.map((b) => ({ x: b.x, y: b.y })),
    moves: 0,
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
// in the way) or 'hold' (Space, holds station, spends the move).
// Denials are free: ok=false, state unchanged, denial named.
export function applyMove(level, state, move) {
  if (state.status !== 'sailing') {
    return { ok: false, state, denial: 'the channel is settled', events: [] };
  }
  const before = mooredFlags(level, state);
  let tender = { ...state.tender };
  let buoys = state.buoys.map((b) => ({ ...b }));
  const events = [];
  if (move === 'hold') {
    events.push({ type: 'hold' });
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
  const next = { tender, buoys, moves: state.moves + 1, status: 'sailing', rank: null };
  const after = mooredFlags(level, next);
  after.forEach((m, i) => {
    if (m && !before[i]) events.push({ type: 'moored', buoy: i });
    if (!m && before[i]) events.push({ type: 'unmoored', buoy: i });
  });
  if (after.every(Boolean)) {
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
  return out;
}

// Exact solver: A* over (tender, buoys) with the admissible
// heuristic "sum of buoy-to-ring Manhattan distances" (one move
// lowers it by at most one). Returns { par, line } or null.
export function solve(level) {
  const start = createState(level);
  const key = (s) => s.tender.x + ',' + s.tender.y + ';' +
    s.buoys.map((b) => b.x + ',' + b.y).join(';');
  const h = (s) => s.buoys.reduce((sum, b, i) =>
    sum + Math.abs(b.x - level.moorings[i].x) + Math.abs(b.y - level.moorings[i].y), 0);
  const open = [{ s: start, g: 0, f: h(start), line: [] }];
  const best = new Map([[key(start), 0]]);
  while (open.length) {
    let mi = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[mi].f) mi = i;
    const cur = open.splice(mi, 1)[0];
    if (allMoored(level, cur.s)) return { par: cur.g, line: cur.line };
    if (best.get(key(cur.s)) < cur.g) continue;
    for (const d of DIR_ORDER) {
      const r = applyMove(level, { ...cur.s, status: 'sailing' }, d);
      if (!r.ok) continue;
      const g = cur.g + 1, k = key(r.state);
      if (best.has(k) && best.get(k) <= g) continue;
      best.set(k, g);
      open.push({ s: r.state, g, f: g + h(r.state), line: [...cur.line, d] });
    }
  }
  return null;
}
