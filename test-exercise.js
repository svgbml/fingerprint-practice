// node --test    (three test files, so that they run at the same time)
const test = require('node:test');
const assert = require('node:assert');
require('./print.js');
require('./exercise.js');
const { run } = Print;

test('exercises: the same code gives the same exercise, and scoring follows the key', () => {
  assert.deepEqual(Exercise.parse(' m2 4821 '), { mode: 'M', level: 2, code: 'M2-4821' });
  assert.equal(Exercise.parse('X1-0001'), null);
  const ex = run(Exercise.build('M2-0002')), again = run(Exercise.build('M2-0002'));
  assert.deepEqual(ex.print.key, again.print.key);
  const key = ex.print.key.filter((m) => m.sure && Exercise.within(ex.box, m));
  assert.ok(key.length >= 6);
  const perfect = Exercise.scoreMinutiae(ex, key);
  assert.deepEqual([perfect.found, perfect.missed.length, perfect.extra, perfect.total], [key.length, 0, 0, key.length]);
  const swapped = Exercise.scoreMinutiae(ex, key.map((m) => ({ ...m, type: m.type === 'end' ? 'split' : 'end' })));
  assert.equal(swapped.type, key.filter((m) => !m.either).length);
  assert.equal(Exercise.scoreMinutiae(ex, [key[0], key[0]]).extra + Exercise.scoreMinutiae(ex, [key[0], key[0]]).found >= 1, true);
  assert.equal(Exercise.scoreMinutiae(ex, []).missed.length, key.length);
});

test('pattern: core and delta stay visible, also on a hard print', () => {
  for (const code of ['P3-0012', 'P3-0003']) {
    const ex = run(Exercise.build(code));
    for (const [x, y] of [...ex.cores, ...ex.deltas]) assert.ok(ex.print.visible(x, y), code);
  }
});

test('comparison: the shared points match, and each conclusion gets the right verdict', () => {
  const same = run(Exercise.build('V1-0010')), other = run(Exercise.build('V1-0007'));
  assert.ok(same.same && !other.same);
  const pairs = same.shared.map((s) => ({ a: s.mark, b: s.print }));
  assert.ok(pairs.length >= Exercise.FEW);
  assert.ok(Exercise.scorePairs(same, pairs).every((p) => p.right));
  assert.ok(Exercise.scorePairs(same, [{ a: pairs[0].a, b: { x: pairs[0].b.x + 25, y: pairs[0].b.y } }]).every((p) => !p.right));
  assert.ok(Exercise.scorePairs(other, pairs).every((p) => !p.right));
  // Another finger has the same pattern but not the same minutiae: chance agreement stays low.
  const chance = other.mark.key.filter((m) => m.sure).filter((m) => { const [x, y] = other.print.toPrint(...other.mark.toFinger(m.x, m.y)); return other.print.key.some((o) => o.sure && o.type === m.type && Math.hypot(o.x - x, o.y - y) < Exercise.PAIR); });
  assert.ok(chance.length < other.usable * 0.6, `${chance.length} of ${other.usable} agree by chance`);
  const verdict = (isSame, points, answer) => Exercise.scoreConclusion({ same: isSame, shared: { length: points }, usable: points }, answer);
  assert.deepEqual(['same', 'possible', 'none', 'different'].map((a) => [verdict(true, 12, a), verdict(true, 4, a), verdict(false, 12, a), verdict(false, 4, a)]),
    [['right', 'thin', 'wrong', 'wrong'], ['careful', 'right', 'careful', 'right'], ['careful', 'right', 'careful', 'right'], ['wrong', 'wrong', 'right', 'thin']]);
});
