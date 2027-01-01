// The Buoy Tender's Channel v0.5.1 — bot certification.
// Solver moors at par rank S on I-XII; the greedy nearest-buoy
// push strategy FAILS every channel; random legal sailing wins at
// most 5% (2000 seeded trials); holding station forever never
// wins. Deterministic seeded RNG.
//
// Greedy, defined exactly: target the unmoored buoy nearest the
// tender (Manhattan, ties in chart order); consider push
// directions by the buoy's resulting distance to its ring (ties
// N,E,S,W); take the first whose beyond-cell is open and whose
// push cell the tender can reach by BFS (rock/shoal/buoys block);
// sail the shortest path there and push. Repeat to the budget.
import {
  CHANNELS, DIRS, DIR_ORDER, createState, applyMove, legalMoves,
  mooredFlags, solve, cellBlocker,
} from '../physics.js';

let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function greedy(level) {
  let state = createState(level);
  const line = [];
  function pathTo(tx, ty) {
    const q = [{ x: state.tender.x, y: state.tender.y, p: [] }];
    const seen = new Set([state.tender.x + ',' + state.tender.y]);
    let head = 0;
    while (head < q.length) {
      const cur = q[head++];
      if (cur.x === tx && cur.y === ty) return cur.p;
      for (const d of DIR_ORDER) {
        const nx = cur.x + DIRS[d].dx, ny = cur.y + DIRS[d].dy;
        if (seen.has(nx + ',' + ny)) continue;
        if (cellBlocker(level, state, nx, ny)) continue;
        seen.add(nx + ',' + ny);
        q.push({ x: nx, y: ny, p: [...cur.p, d] });
      }
    }
    return null;
  }
  while (state.status === 'sailing') {
    const flags = mooredFlags(level, state);
    const cands = state.buoys
      .map((b, i) => ({ b, i, moored: flags[i],
        d: Math.abs(state.tender.x - b.x) + Math.abs(state.tender.y - b.y) }))
      .filter((c) => !c.moored)
      .sort((a, b) => a.d - b.d || a.i - b.i);
    if (!cands.length) break;
    const { b, i } = cands[0];
    const dirs = DIR_ORDER.map((d) => ({
      d,
      dist: Math.abs(b.x + DIRS[d].dx - level.moorings[i].x) +
            Math.abs(b.y + DIRS[d].dy - level.moorings[i].y),
      beyond: { x: b.x + DIRS[d].dx, y: b.y + DIRS[d].dy },
      pushCell: { x: b.x - DIRS[d].dx, y: b.y - DIRS[d].dy },
    })).sort((a, c) => a.dist - c.dist ||
      DIR_ORDER.indexOf(a.d) - DIR_ORDER.indexOf(c.d));
    let acted = false;
    for (const cand of dirs) {
      if (cellBlocker(level, state, cand.beyond.x, cand.beyond.y, i)) continue;
      const atPush = cand.pushCell.x === state.tender.x &&
        cand.pushCell.y === state.tender.y;
      if (!atPush && cellBlocker(level, state, cand.pushCell.x, cand.pushCell.y, i)) continue;
      const path = atPush ? [] : pathTo(cand.pushCell.x, cand.pushCell.y);
      if (!path) continue;
      for (const d of [...path, cand.d]) {
        if (state.status !== 'sailing') break;
        const r = applyMove(level, state, d);
        if (!r.ok) break;
        state = r.state; line.push(d);
      }
      acted = true;
      break;
    }
    if (!acted) break;
  }
  return { state, line };
}

const TRIALS = 2000;
for (const level of CHANNELS) {
  const sol = solve(level);
  let end = createState(level);
  for (const d of sol.line) end = applyMove(level, end, d).state;
  check('channel ' + level.roman + ' solver moors at par ' + level.par + ' rank S',
    end.status === 'moored' && end.rank === 'S' && end.moves === level.par);
  console.log('    channel ' + level.roman + ' ' + level.name + ': buoys ' +
    level.buoys.length + ', par ' + level.par + ', budget ' + level.budget +
    ', solver line ' + sol.line.join(''));

  const g = greedy(level);
  check('channel ' + level.roman + ' greedy nearest-buoy push fails',
    g.state.status !== 'moored', g.state.status);
  console.log('    channel ' + level.roman + ' greedy line ' +
    (g.line.join('') || '(no move)') + ' -> ' + g.state.status +
    ' at move ' + g.state.moves);

  const rand = rng(0xB001 + level.par * 7919);
  let wins = 0;
  for (let t = 0; t < TRIALS; t++) {
    let st = createState(level);
    while (st.status === 'sailing') {
      const opts = legalMoves(level, st).filter((m) => m !== 'hold');
      if (!opts.length) break;
      st = applyMove(level, st, opts[Math.floor(rand() * opts.length)]).state;
    }
    if (st.status === 'moored') wins++;
  }
  const rate = wins / TRIALS;
  check('channel ' + level.roman + ' random sailing wins <=5%',
    rate <= 0.05, (rate * 100).toFixed(2) + '%');
  console.log('    channel ' + level.roman + ' random wins ' + wins + '/' +
    TRIALS + ' (' + (rate * 100).toFixed(2) + '%)');

  let hold = createState(level);
  while (hold.status === 'sailing') hold = applyMove(level, hold, 'hold').state;
  check('channel ' + level.roman + ' holding station never wins',
    hold.status === 'spent');
}

// M4 ablation: every live system is load-bearing — switching it
// off makes the channel dearer or unsolvable, and the solver line
// actually uses anchor/winch where they wake.
for (const level of CHANNELS.slice(6)) {
  const sol = solve(level);
  if (level.systems.anchor) check('channel ' + level.roman + ' solver line drops an anchor',
    sol.line.includes('a'), sol.line.join(''));
  if (level.systems.winch) check('channel ' + level.roman + ' solver line hauls the winch',
    sol.line.includes('f'), sol.line.join(''));
  check('channel ' + level.roman + ' solver line holds at most once',
    sol.line.filter((d) => d === 'hold').length <= 1, sol.line.join(''));
  for (const sys of Object.keys(level.systems)) {
    const abl = solve(level, { disable: sys, maxPar: level.par, maxExpansions: 3000000 });
    const verdict = !abl ? 'no line at/under par (dearer or none)' : abl.capped ? 'capped' : 'par ' + abl.par;
    check('channel ' + level.roman + ' ablation: ' + sys + ' off is dearer/none',
      !abl, verdict);
    console.log('    channel ' + level.roman + ' ablation ' + sys + ' off -> ' + verdict +
      ' (par ' + level.par + ')');
  }
}

console.log('bot: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
