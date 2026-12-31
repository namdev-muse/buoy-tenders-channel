// The Buoy Tender's Channel v0.3.0 — tail check: shipped files,
// version strings, identity hygiene.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { passed++; console.log('  PASS ' + name); }
  else { failed++; console.error('  FAIL ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

for (const f of ['index.html', 'style.css', 'game.js', 'physics.js', 'README.md',
  'docs/DEVLOG.md', 'favicon.svg', 'LICENSE', 'package.json']) {
  check('ships ' + f, fs.existsSync(path.join(ROOT, f)));
}
const pkg = JSON.parse(read('package.json'));
check('package version 0.3.0', pkg.version === '0.3.0', pkg.version);
check('package name buoy-tenders-channel', pkg.name === 'buoy-tenders-channel');
const index = read('index.html');
check('style cache-bust 0.3.0', index.includes('style.css?v=0.3.0'));
check('game cache-bust 0.3.0', index.includes('game.js?v=0.3.0'));
check('title present', index.includes("The Buoy Tender's Channel"));
check('unpkg three 0.160.0 import map',
  index.includes('https://unpkg.com/three@0.160.0/build/three.module.js'));
check('settings wired in markup',
  index.includes('set-shake') && index.includes('set-flash') &&
  index.includes('set-volume'));
check('harbour-chart UI shipped',
  index.includes('id="harbour-chart"') && index.includes('id="channel-list"') &&
  index.includes('id="chart-card"'));
const game = read('game.js');
check('game.js header version 0.3.0', game.includes("Buoy Tender's Channel v0.3.0"));
check('physics import cache-bust 0.3.0', game.includes('physics.js?v=0.3.0'));
check('inert depth signs shipped (ebb ribbons, anchor, winch)',
  game.includes('ebbChevrons') && game.includes("signKind === 'anchor'") &&
  game.includes("signKind === 'winch'") && game.includes('rule-chip sign'));
check('test hook window.__tender', game.includes('window.__tender'));
check('DPR capped at 1.75', game.includes('Math.min(window.devicePixelRatio || 1, 1.75)'));
check('deep links supported', game.includes("params.get('level')") &&
  game.includes("params.get('unlock')"));
check('ACES tone mapping', game.includes('ACESFilmicToneMapping'));
check('authored tender/buoy shipped',
  game.includes('buildTender') && game.includes('buildBuoy') &&
  game.includes('buildMooring'));
check('sealed signs on the tender (anchor + winch props)',
  game.includes('anchor') && game.includes('winch'));
check('no neon identity', !/neon/i.test(game) && !/neon/i.test(index));
check('no bonsai/falcon leftovers',
  !/bonsai|falcon/i.test(game) && !/bonsai|falcon/i.test(index));
const physics = read('physics.js');
check('physics header version 0.3.0', physics.includes("Buoy Tender's Channel v0.3.0"));
check('physics VERSION 0.3.0', physics.includes("VERSION = '0.3.0'"));
check('channels IV-XII in sim',
  /The Shoal Gate/.test(physics) && /Gullwater Bend/.test(physics) &&
  /The Harbour Mouth/.test(physics) && /Ebbwater/.test(physics) &&
  /Anchor Watch/.test(physics) && /Cross-Tide/.test(physics) &&
  /The Narrow Gut/.test(physics) && /The Tender's Channel/.test(physics));
check('sim has no DOM', !physics.includes('document.') && !physics.includes('window.'));
check('sim has no Math.random', !physics.includes('Math.random'));
check('depth systems sealed in sim',
  physics.includes('tide: false, anchor: false, winch: false'));
check('sealed helpers bound',
  physics.includes('tideDrift') && physics.includes('toggleAnchor') &&
  physics.includes('winchPull'));
const readme = read('README.md');
check('README play link', readme.includes('https://namdev-muse.github.io/buoy-tenders-channel/'));
check('README lists channels',
  /First Moorings/.test(readme) && /The Long Reach/.test(readme) &&
  /Three Marks at Dawn/.test(readme) && /The Shoal Gate/.test(readme) &&
  /Gullwater Bend/.test(readme) && /The Harbour Mouth/.test(readme) &&
  /Ebbwater/.test(readme) && /The Tender's Channel/.test(readme));
check('README controls', /Shift\+R/.test(readme) && /arrow keys/.test(readme));

console.log('tail-check: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
