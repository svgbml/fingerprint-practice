// node --test    (three test files, so that they run at the same time)
const test = require('node:test');
const assert = require('node:assert');
require('./print.js');

// ---------- the fingerprints and their answer key ----------

const { W, H, PATTERNS, run } = Print;
const fingers = PATTERNS.flatMap((p) => ['a', 'b'].map((n) => run(Print.finger(p, `test ${p} ${n}`))));
const inner = (m, by = 25) => m.x > by && m.y > by && m.x < W - by && m.y < H - by;

test('a finger is fully covered with ridges and has a realistic number of minutiae', () => {
  for (const f of fingers) {
    let weak = 0;
    for (let y = 20; y < H - 20; y += 3) for (let x = 20; x < W - 20; x += 3) {
      let most = 0;
      for (let k = 0; k < 12; k++) most = Math.max(most, Math.abs(f.img[(y + (k % 4) * 2 - 3) * W + x + ((k / 4) | 0) * 3 - 3]));
      if (most < 0.3) weak++;
    }
    const n = f.minutiae.filter((m) => inner(m)).length;
    assert.ok(weak < 40, `${f.seed}: ${weak} empty places`);
    assert.ok(n >= 25 && n <= 110, `${f.seed}: ${n} minutiae`);
  }
});

test('answer key: where a ridge splits a groove ends, and the other way round', () => {
  // The grooves are read separately from the ridges. Ridge points without a counterpart are left out of the score; there should be few,
  // and nearly every groove point must have its ridge point, or minutiae are missing from the key.
  let all = 0, agree = 0;
  for (const f of fingers) {
    const grooves = Print.minutiae(f.img.map((v) => -v)).list;
    for (const m of grooves) if (!m.close && inner(m)) { all++; if (f.minutiae.some((o) => o.type !== m.type && Math.hypot(o.x - m.x, o.y - m.y) < 9)) agree++; }
    const doubtful = f.minutiae.filter((m) => m.close && inner(m)).length;
    assert.ok(doubtful <= 14, `${f.seed}: ${doubtful} doubtful points`);
  }
  console.log(`ridges and grooves agree on ${agree} of ${all}`);
  assert.ok(agree / all > 0.98, `${agree} of ${all}`);
});

test('answer key: a small circle around a minutia crosses one ridge (ending) or three (split)', () => {
  let all = 0, agree = 0;
  for (const f of fingers) for (const m of f.minutiae.filter((o) => !o.close && inner(o))) {
    const arcs = (r, dx, dy) => { const on = Array.from({ length: 72 }, (_, k) => Print.sample(f.img, m.x + dx + r * Math.cos((k * Math.PI) / 36), m.y + dy + r * Math.sin((k * Math.PI) / 36)) > 0); return on.filter((v, k) => v && !on[(k + 71) % 72]).length; };
    all++;
    const fits = (dx, dy) => [3, 3.5, 4, 4.5, 5, 6].some((r) => arcs(r, dx, dy) === (m.type === 'end' ? 1 : 3));
    if ([-1.5, 0, 1.5].some((dx) => [-1.5, 0, 1.5].some((dy) => fits(dx, dy)))) agree++; // the thinned line can lie a pixel off
  }
  console.log(`circles agree on ${agree} of ${all}`);
  assert.ok(agree / all > 0.99, `${agree} of ${all}`);
});

test('pattern: number of cores and deltas, and the side of the delta', () => {
  const by = (p) => fingers.filter((f) => f.pattern === p);
  for (const [p, c, d] of [['arch', 0, 0], ['tented', 1, 1], ['left', 1, 1], ['right', 1, 1], ['whorl', 2, 2], ['double', 2, 2]]) for (const f of by(p)) assert.deepEqual([f.cores.length, f.deltas.length], [c, d]);
  for (const f of by('left')) assert.ok(f.deltas[0][0] > f.cores[0][0]);
  for (const f of by('right')) assert.ok(f.deltas[0][0] < f.cores[0][0]);
  for (const f of [...by('left'), ...by('right')]) assert.ok(Print.ridgeCount(f) >= 4, `${f.seed}: ${Print.ridgeCount(f)}`);
});

test('an impression: positions go to the print and back, and the ink is where the ridges are', () => {
  for (const [f, options] of [[fingers[4], { level: 2 }], [fingers[8], { kind: 'mark', level: 3, turn: 0.5, size: [80, 90] }]]) {
    const p = run(Print.impression(f, 'x', options));
    for (let x = 60; x < 260; x += 40) for (let y = 80; y < 340; y += 40) { const [a, b] = p.toFinger(...p.toPrint(x, y)); assert.ok(Math.hypot(a - x, b - y) < 0.1); }
    let dark = 0, light = 0, nd = 0, nl = 0;
    for (let y = 2; y < H - 2; y += 2) for (let x = 2; x < W - 2; x += 2) if (p.visible(x, y)) {
      const v = Print.sample(f.img, ...p.toFinger(x, y)), g = p.gray[Math.round(y * Print.SCALE) * p.w + Math.round(x * Print.SCALE)];
      if (v > 0.6) { dark += g; nd++; } else if (v < -0.6) { light += g; nl++; }
    }
    assert.ok(light / nl - dark / nd > 60, `contrast ${light / nl - dark / nd}`);
  }
});
