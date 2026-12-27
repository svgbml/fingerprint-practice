// node look.js    (needs Playwright, which is not part of the tool)
// Does one exercise of each kind in a real browser, with mouse and keyboard, and saves pictures in shots/.
// Fails on an error in the program, a refused connection, a wrong score or a page that is wider than the screen.
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
const views = [['nl-NL', 'light', 1280, 800], ['en-GB', 'dark', 1280, 800], ['nl-NL', 'dark', 390, 844], ['en-GB', 'light', 390, 844]];
(async () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const browser = await chromium.launch(), problems = [];
  await Promise.all(views.map(async ([locale, colorScheme, width, height]) => {
    const name = `${locale.slice(0, 2)}-${colorScheme}-${width}`;
    const context = await browser.newContext({ locale, colorScheme, viewport: { width, height }, deviceScaleFactor: 2 });
    await context.route(/^https?:/, (r) => r.abort()); // no real requests during a test
    const page = await context.newPage();
    const check = (ok, what) => { if (!ok) problems.push(`${name}: ${what}`); };
    page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) problems.push(`${name}: ${m.text()}`); });
    await page.goto(`file://${__dirname}/dist/${TOOL.file}`);
    const shot = async (part) => {
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(over <= 0, `${part}: ${over} px too wide`);
      await page.waitForTimeout(80);
      await page.screenshot({ path: `${__dirname}/shots/${name}-${part}.png`, fullPage: width < 900 });
    };
    const load = async (code) => {
      await page.fill('#code', code);
      await page.press('#code', 'Enter');
      await page.waitForFunction((c) => ex?.code === c && answer && document.querySelector('#task').children.length, code, { timeout: 60000 });
      await page.waitForTimeout(80);
    };
    const click = async (view, p) => { // p in units of the print
      const at = await page.evaluate(([v, q]) => { const o = views[v]; o.canvas.scrollIntoView({ block: 'center' }); const r = o.canvas.getBoundingClientRect(); return [r.x + (q.x - o.x) * o.zoom, r.y + (q.y - o.y) * o.zoom]; }, [view, p]);
      await page.mouse.click(...at);
    };
    const pick = (key) => page.evaluate((k) => t(k), key).then((text) => page.locator('#task').getByRole('button', { name: text, exact: true }).click());

    await load('P1-0000');
    await shot('pattern');
    const p = await page.evaluate(() => ({ pattern: ex.pattern, side: ex.side, count: ex.count }));
    check(p.side, 'P1-0000 should be a loop');
    await pick(`p_${p.pattern}`);
    await pick(`s_${p.side}`);
    await page.fill('#count', String(p.count));
    await page.press('#count', 'Enter');
    check(await page.locator('#task .good').count() === 3, 'pattern: not everything was correct');
    await shot('pattern-done');

    await load('M2-0002');
    const key = await page.evaluate(() => ex.print.key.filter((m) => m.sure && Exercise.within(ex.box, m)).map(({ x, y, type }) => ({ x, y, type })));
    for (const [i, m] of key.entries()) {
      if (i === 0) continue; // one missed
      const type = i === 1 ? (m.type === 'end' ? 'split' : 'end') : m.type; // one of the other type
      await page.locator(`#types input[value=${type}]`).check();
      await click('print', m);
    }
    await shot('minutiae');
    await page.locator('#task .act').click();
    const s = await page.evaluate(() => ({ found: answer.score.found, type: answer.score.type, missed: answer.score.missed.length, extra: answer.score.extra }));
    check(s.found + s.type === key.length - 1 && s.missed === 1 && s.extra === 0, `minutiae: ${JSON.stringify(s)} of ${key.length}`);
    await shot('minutiae-done');

    await load('V1-0010');
    const v = await page.evaluate(() => ({ same: ex.same, shared: ex.shared.map((q) => ({ a: { x: q.mark.x, y: q.mark.y }, b: { x: q.print.x, y: q.print.y } })) }));
    check(v.same && v.shared.length > 7, 'V1-0010 should be the same finger with enough points');
    for (const q of v.shared.slice(0, 5)) { await click('mark', q.a); await click('print', q.b); }
    await shot('compare');
    await pick('c_same');
    check(await page.evaluate(() => answer.score.verdict === 'right' && answer.score.pairs.length === 5 && answer.score.pairs.every((q) => q.right)), 'compare: wrong score');
    await shot('compare-done');

    // The keyboard alone also places a point.
    await load('M1-0001');
    await page.focus('#printView');
    for (const k of ['ArrowRight', 'Shift+ArrowDown', '+', 'Enter']) await page.keyboard.press(k);
    check(await page.evaluate(() => answer.marks.length === 1), 'keyboard: no point placed');
    await page.click('#help');
    await shot('help');
    await context.close();
  }));
  await browser.close();
  console.log(problems.length ? problems.join('\n') : 'No problems. Now look at the pictures in shots/.');
  process.exitCode = problems.length ? 1 : 0;
})();
