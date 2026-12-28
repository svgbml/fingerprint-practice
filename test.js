// node --test    (only invented data; the prints are tested in test-key.js and test-exercise.js)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'print', 'exercise', 'round', 'text']) require(`./${f}.js`);
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');

// ---------- rounds against the clock ----------

test('the clock runs only while an exercise is open', () => {
  let now = 1000;
  const c = Round.clock(() => now);
  assert.equal(c.read(), 0);
  c.start(); now += 400; c.pause(); now += 9000; assert.equal(c.read(), 400);
  c.resume(); now += 100; c.resume(); now += 100; assert.equal(c.read(), 600);
  c.start(); now += 50; assert.equal(c.read(), 50);
});

test('a round: score, mean time, and only rounds of the same kind and level are compared', () => {
  const r = Round.total('P', 2, [{ score: 1, ms: 3000 }, { score: 0, ms: 5000 }], 7);
  assert.deepEqual(r, { at: 7, mode: 'P', level: 2, score: 0.5, ms: 4000 });
  const other = [{ ...r, at: 9 }, r, { ...r, level: 1 }, { ...r, mode: 'V' }];
  assert.deepEqual(Round.pick(other, 'P', 2).map((x) => x.at), [7, 9]);
  assert.equal(Round.share.P({ pattern: 'arch' }, { pattern: 'arch' }), 1);
  assert.equal(Round.share.M(null, { score: { found: 6, total: 8, extra: 4 } }), 0.5);
  assert.equal(Round.share.V(null, { score: { verdict: 'careful' } }), 0);
  for (const s of [0.4, 3, 8.4, 59, 61, 700, 50000]) { const a = Round.axis(s); assert.ok(a.at(-1) >= s && a.length >= 2 && a.length <= 5, `${s}: ${a}`); }
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('progress.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html') + ['files', 'hint'].map((id) => ` id="${id}"`).join(''); // this tool opens no files, so it leaves those two out
  for (const [, id] of (read('app.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
