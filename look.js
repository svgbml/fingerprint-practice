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

    // A complete timed round, on one computer screen and one phone screen; the charts get invented rounds.
    if (name === 'nl-light-1280' || name === 'en-light-390') {
      const [m, n] = name === 'nl-light-1280' ? ['P', 10] : ['M', 3];
      await page.click(`#modes [data-mode=${m}]`);
      await page.waitForFunction((k) => ex?.mode === k && answer, m, { timeout: 60000 });
      await page.click('#startRound');
      for (let i = 0; i < n; i++) {
        await page.waitForFunction((k) => round?.open && round.done.length === k, i, { timeout: 60000 });
        check(await page.evaluate(() => $('next').disabled && round.clock.read() < 1500), 'round: the clock should start at 0 and Next should wait');
        if (i === 1) await shot('round');
        if (m === 'P') await pick(`p_${await page.evaluate((k) => (k ? ex.pattern : Print.PATTERNS.find((q) => q !== ex.pattern)), i)}`); // the first one wrong
        else {
          for (const q of await page.evaluate(() => ex.print.key.filter((o) => o.sure && Exercise.within(ex.box, o)).map(({ x, y, type }) => ({ x, y, type })))) { await page.locator(`#types input[value=${q.type}]`).check(); await click('print', q); }
          await page.locator('#task .act').click();
        }
        if (i === 1) await shot('round-answer');
        await page.click('#next');
      }
      const r = await page.evaluate(() => ({ list: recall('rounds', []), page, open: !!round }));
      check(r.list.length === 1 && r.page === 'history' && !r.open && r.list[0].ms > 0 && Math.abs(r.list[0].score - (m === 'P' ? 0.9 : 1)) < 1e-9, `round: ${JSON.stringify(r)}`);
      await shot('round-done');
      await page.click('#histStart');
      await page.waitForFunction(() => round?.open, null, { timeout: 60000 });
      await page.click('#stopRound');
      check(await page.evaluate(() => !round && recall('rounds', []).length === 1), 'round: stopping should save nothing');
    }
    await page.evaluate(() => {
      const score = [0.5, 0.6, 0.6, 0.7, 0.6, 0.8, 0.8, 0.7, 0.9, 0.9, 0.8, 1], ms = [14200, 13100, 11800, 12500, 9900, 9400, 8300, 8800, 7600, 6900, 7100, 6200];
      remember('rounds', score.map((s, i) => ({ at: Date.UTC(2027, 0, 4 + i * 2, 15, 7 * i), mode: 'P', level: 1, score: s, ms: ms[i] })));
      mode = 'P'; level = 1; showHistory();
    });
    check(await page.locator('#charts .dot').count() === 24 && await page.locator('#rounds tbody tr').count() === 12, 'progress: every round should be in the charts and the table');
    await page.focus('#charts');
    await page.keyboard.press('ArrowLeft');
    check(/80%/.test(await page.textContent('.point')), 'progress: the arrow key should show the round before');
    await shot('progress');
    await page.click('#clear');
    check(await page.evaluate(() => recall('rounds', []).length === 12), 'progress: one click should not erase');
    await page.click('#clear');
    check(await page.evaluate(() => recall('rounds', []).length === 0) && await page.isVisible('#noRounds'), 'progress: not erased');
    await page.click('#help');
    await shot('help');
    await context.close();
  }));
  await browser.close();
  console.log(problems.length ? problems.join('\n') : 'No problems. Now look at the pictures in shots/.');
  process.exitCode = problems.length ? 1 : 0;
})();
