// The Buoy Tender's Channel v0.5.1 — headless render check.
// Serves the game locally, drives it through the public keyboard
// input and the __tender hook, and captures menu / channel /
// mid-push / win / fail / portrait / wide screenshots for the
// eye-check. Asserts no console errors and real state changes.
import path from 'node:path';
import { launchGame, makeChecker, GAME_DIR } from './browser-harness.js';

const SHOTS = path.join(GAME_DIR, 'docs', 'screenshots');
const { check, summary } = makeChecker('render-check');
const KEY = { N: 'ArrowUp', E: 'ArrowRight', S: 'ArrowDown', W: 'ArrowLeft' };

async function settle(page) {
  await page.waitForFunction(() => !window.__tender.state().animating,
    null, { timeout: 15000 });
  await page.waitForTimeout(60);
}
async function pressLine(page, line) {
  for (const d of line) {
    await page.keyboard.press(KEY[d]);
    await settle(page);
  }
}

let failed = 0;
{
  const { page, errors, goto, shot, close } = await launchGame({ width: 1600, height: 900 });
  await goto();
  let st = await page.evaluate(() => window.__tender.state());
  check('menu over live estuary', st.screen === 'menu', st.screen);
  check('version hook 0.5.1', await page.evaluate(() => window.__tender.version) === '0.5.1');
  check('chart lists 12 channels',
    await page.evaluate(() => document.querySelectorAll('.channel-entry').length) === 12);
  check('no sealed entries at M4', await page.evaluate(() =>
    document.querySelectorAll('.channel-entry.sealed').length) === 0);
  check('chart names the IV-VI signs', await page.evaluate(() => {
    const t = document.getElementById('channel-list').textContent;
    return t.includes('ebb-stream ribbons') && t.includes('bow anchor') &&
      t.includes('winch drum');
  }));
  check('settings wired', await page.evaluate(() =>
    !!document.getElementById('set-shake') && !!document.getElementById('set-flash') &&
    !!document.getElementById('set-volume')));
  await page.waitForTimeout(700);
  await shot(path.join(SHOTS, 'menu.png'));

  // Channel I by keyboard: solver line SSWSEEEWSE, par 10, rank S.
  await page.evaluate(() => window.__tender.start(1));
  await page.waitForTimeout(500);
  st = await page.evaluate(() => window.__tender.state());
  check('channel I starts sailing', st.screen === 'play' && st.status === 'sailing' && st.moves === 0);
  check('HUD shows par 10', await page.evaluate(() =>
    document.getElementById('move-sub').textContent.includes('par 10')));
  check('sealed chips shown', await page.evaluate(() =>
    document.getElementById('rule-chips').textContent.includes('ebb tide')));
  await shot(path.join(SHOTS, 'channel1.png'));

  await pressLine(page, 'SSW');
  st = await page.evaluate(() => window.__tender.state());
  check('three moves sailed, crimson pushed south twice',
    st.moves === 3 && st.buoys[0].x === 2 && st.buoys[0].y === 3, JSON.stringify(st.buoys));
  await shot(path.join(SHOTS, 'mid.png'));

  // Denial is named and free: sail west twice is fine, third hits
  // the edge... tender is at (1,3); W to (0,3), W again denied.
  await pressLine(page, 'W');
  const before = await page.evaluate(() => window.__tender.state());
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(300);
  st = await page.evaluate(() => window.__tender.state());
  check('edge denial free', st.moves === before.moves, st.moves + ' vs ' + before.moves);
  check('denial named in readout', await page.evaluate(() =>
    /channel posts/.test(document.getElementById('readout').textContent)));

  // Restart via Shift+R twice, then the full solver line wins.
  await page.keyboard.press('Shift+R');
  await page.waitForTimeout(200);
  await page.keyboard.press('Shift+R');
  await page.waitForTimeout(400);
  st = await page.evaluate(() => window.__tender.state());
  check('Shift+R twice restarts', st.moves === 0 && st.status === 'sailing');
  await pressLine(page, 'SSWSEEEWSE');
  await page.waitForTimeout(1400);
  st = await page.evaluate(() => window.__tender.state());
  check('channel I moored at par, rank S',
    st.status === 'moored' && st.rank === 'S' && st.moves === 10, JSON.stringify(st));
  check('endcard with wax seal shown', await page.evaluate(() =>
    !document.getElementById('endcard').classList.contains('hidden') &&
    document.getElementById('rank-letter').textContent === 'S'));
  await shot(path.join(SHOTS, 'win.png'));

  // Fail state: hold station until the budget is spent.
  await page.evaluate(() => window.__tender.start(1));
  await page.waitForTimeout(400);
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Space');
    await settle(page);
  }
  await page.waitForTimeout(1400);
  st = await page.evaluate(() => window.__tender.state());
  check('holding station spends the budget', st.status === 'spent' && st.moves === 14);
  await shot(path.join(SHOTS, 'fail.png'));

  // Channel III (the late view at M1) via deep-link start.
  await page.evaluate(() => window.__tender.start(3));
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__tender.state());
  check('channel III three buoys', st.buoys.length === 3 && st.roman === 'III');
  await shot(path.join(SHOTS, 'channel3.png'));

  // M2 sign channels: IV ebb ribbons, V anchor, VI winch.
  for (const [n, roman, sign, shotName] of [
    [4, 'IV', 'ebb', 'channel4.png'],
    [5, 'V', 'anchor', 'channel5.png'],
    [6, 'VI', 'winch', 'channel6.png'],
  ]) {
    await page.evaluate((k) => window.__tender.start(k), n);
    await page.waitForTimeout(600);
    st = await page.evaluate(() => window.__tender.state());
    check('channel ' + roman + ' sign ' + sign,
      st.roman === roman && st.sign === sign && st.status === 'sailing',
      JSON.stringify(st));
    check('channel ' + roman + ' HUD sign chip', await page.evaluate(() =>
      !!document.querySelector('.rule-chip.sign')));
    await shot(path.join(SHOTS, shotName));
  }

  // M4 systems live: VII ebb countdown chip, VIII anchor chip,
  // IX winch chip; Q/E denials named where sealed.
  await page.evaluate(() => window.__tender.start(7));
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__tender.state());
  check('channel VII ebb live with countdown', st.systems.tide === true &&
    st.nextEbb === 4 && await page.evaluate(() =>
      /next ebb in 4/.test(document.getElementById('rule-chips').textContent)),
    JSON.stringify(st));
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(300);
  check('Q on VII denied by name (anchor wakes VIII)', await page.evaluate(() =>
    /wakes in VIII/.test(document.getElementById('readout').textContent)));
  await shot(path.join(SHOTS, 'channel7.png'));
  await page.evaluate(() => window.__tender.start(9));
  await page.waitForTimeout(600);
  st = await page.evaluate(() => window.__tender.state());
  check('channel IX all systems live, 3 hauls', st.systems.tide && st.systems.anchor &&
    st.systems.winch && st.haulsLeft === 3, JSON.stringify(st));
  await shot(path.join(SHOTS, 'channel9.png'));

  check('no console errors (1600x900)', errors.length === 0, errors.join(' | '));
  await close();
}
{
  const { page, errors, goto, shot, close } = await launchGame({ width: 1280, height: 720 });
  await goto('?level=2');
  await page.waitForTimeout(600);
  let st = await page.evaluate(() => window.__tender.state());
  check('deep link ?level=2 opens channel II', st.roman === 'II' && st.screen === 'play');
  await shot(path.join(SHOTS, 'channel2-1280.png'));
  // Channel XII (hardest) active play at 1280 for the scorecard.
  await page.evaluate(() => window.__tender.start(12));
  await page.waitForTimeout(600);
  await pressLine(page, 'NNNN');
  st = await page.evaluate(() => window.__tender.state());
  check('channel XII active play', st.roman === 'XII' && st.moves === 4 && st.status === 'sailing',
    JSON.stringify(st));
  await shot(path.join(SHOTS, 'channel12-1280.png'));
  check('no console errors (1280x720)', errors.length === 0, errors.join(' | '));
  await close();
}
{
  const { page, errors, goto, shot, close } = await launchGame({ width: 2560, height: 1080 });
  await goto('?level=3');
  await page.waitForTimeout(600);
  await shot(path.join(SHOTS, 'wide.png'));
  check('no console errors (2560x1080)', errors.length === 0, errors.join(' | '));
  await close();
}
{
  const { page, errors, goto, shot, close } = await launchGame({ width: 1080, height: 2340 });
  await goto();
  await page.waitForTimeout(600);
  await shot(path.join(SHOTS, 'portrait-menu.png'));
  await page.evaluate(() => window.__tender.start(12));
  await page.waitForTimeout(600);
  await shot(path.join(SHOTS, 'portrait.png'));
  check('no console errors (portrait)', errors.length === 0, errors.join(' | '));
  await close();
}
failed = summary();
process.exit(failed ? 1 : 0);
