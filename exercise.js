'use strict';
// Turns a code such as M2-4821 into an exercise, and scores the answers. No screen in here.
// P = pattern, M = minutiae, V = comparison; then the level (1 to 3) and a number of four digits.
const Exercise = (() => {
  const { W, H } = Print;
  const NEAR = 8;  // a mark counts when it is within one ridge distance (0.46 mm) of the minutia
  const PAIR = 10; // a pair counts within a little more, because both clicks can be off
  const FEW = 8;   // our own choice: below this number of points a mark is called poor. It is not a legal or police limit.

  function parse(text) {
    const m = /^\s*([PMV])\s*([1-3])\s*-?\s*(\d{4})\s*$/i.exec(text);
    return m && { mode: m[1].toUpperCase(), level: Number(m[2]), code: `${m[1].toUpperCase()}${m[2]}-${m[3]}` };
  }
  const newCode = (mode, level) => `${mode}${level}-${String(Math.floor(Math.random() * 10000)).padStart(4, '0')}`;

  function* build(code) {
    const { mode, level } = parse(code), rnd = Print.random(`exercise ${code}`);
    if (mode === 'P') {
      const pattern = rnd.pick(Print.PATTERNS), hand = rnd.pick(['left', 'right']);
      const f = yield* Print.finger(pattern, code);
      const print = yield* Print.impression(f, code, { level, turn: rnd.between(-0.09, 0.09) * level, keep: [...f.cores, ...f.deltas, ...f.cores.flatMap((c) => f.deltas.map((d) => [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2]))] });
      const at = (p) => print.toPrint(...p);
      const loop = pattern === 'left' || pattern === 'right';
      return { code, mode, level, print, pattern, hand, cores: f.cores.map(at), deltas: f.deltas.map(at),
        side: loop ? (pattern === hand ? 'ulnar' : 'radial') : null, count: loop ? Print.ridgeCount(f) : null,
        line: loop ? Array.from({ length: 21 }, (_, k) => at(f.cores[0].map((c, n) => c + ((f.deltas[0][n] - c) * k) / 20))) : null };
    }
    if (mode === 'M') {
      const f = yield* Print.finger(rnd.pick(Print.PATTERNS), code);
      const centre = [rnd.between(125, 195), rnd.between(150, 270)];
      const print = yield* Print.impression(f, code, level === 3 ? { kind: 'mark', level: 2, centre, size: [95, 120], turn: rnd.between(-0.3, 0.3) } : { level, turn: rnd.between(-0.1, 0.1) });
      // The frame to search: the place with a good number of clear minutiae and few doubtful ones.
      const side = [105, 125, 125][level - 1];
      let box = null, best = -Infinity;
      for (let n = 0; n < 60; n++) {
        const x = rnd.between(30, W - 30 - side), y = rnd.between(40, H - 60 - side), b = { x, y, side };
        const inside = print.key.filter((m) => within(b, m)), sure = inside.filter((m) => m.sure).length;
        const corners = [[0, 0], [side, 0], [0, side], [side, side], [side / 2, side / 2]].filter(([u, v]) => print.visible(x + u, y + v)).length;
        const value = -Math.abs(sure - (level === 1 ? 8 : 11)) - 1.2 * (inside.length - sure) + 2 * corners;
        if (value > best) { best = value; box = b; }
      }
      return { code, mode, level, print, box };
    }
    // Comparison: a mark and a reference print, from the same finger or from another finger with the same pattern and build.
    const pattern = rnd.pick(Print.PATTERNS), same = rnd() < 0.5;
    const finger = yield* part(Print.finger(pattern, code), 0, same ? 0.8 : 0.42);
    const other = same ? finger : yield* part(Print.finger(pattern, `${code} other`, code), 0.42, 0.84);
    const [cx, cy] = finger.cores[0] ?? [160, 200], wide = [rnd.between(82, 95), rnd.between(66, 84), rnd.between(40, 74)][level - 1];
    const mark = yield* Print.impression(finger, `${code} mark`, { kind: 'mark', level, centre: [cx + rnd.between(-35, 35), cy + rnd.between(0, 60)], size: [wide, wide * rnd.between(1.1, 1.35)], turn: rnd.between(-0.18, 0.18) * level });
    const print = yield* Print.impression(other, `${code} print`, { level: Math.min(level, 2), turn: rnd.between(-0.06, 0.06) });
    const usable = mark.key.filter((m) => m.sure);
    // The points that can be seen in both.
    const shared = same ? usable.map((m) => { const r = print.key.find((o) => o.sure && o.fx === m.fx && o.fy === m.fy); return r && { mark: m, print: r }; }).filter(Boolean) : [];
    return { code, mode, level, print, mark, same, shared, usable: usable.length };
  }
  function* part(gen, from, to) { let r; while (!(r = gen.next()).done) yield from + (to - from) * r.value; return r.value; }
  const within = (b, m) => m.x >= b.x && m.y >= b.y && m.x <= b.x + b.side && m.y <= b.y + b.side;

  // Pairs every mark with at most one minutia, nearest first.
  function scoreMinutiae(ex, marks) {
    const pairs = [];
    marks.forEach((a, i) => ex.print.key.forEach((m, j) => { const d = Math.hypot(a.x - m.x, a.y - m.y); if (d <= NEAR) pairs.push([m.sure ? d : d + NEAR, i, j]); }));
    pairs.sort((a, b) => a[0] - b[0]);
    const byMark = new Map(), byKey = new Map();
    for (const [, i, j] of pairs) if (!byMark.has(i) && !byKey.has(j)) { byMark.set(i, j); byKey.set(j, i); }
    const judged = marks.map((a, i) => {
      const m = ex.print.key[byMark.get(i)];
      return { ...a, m, verdict: !m ? 'extra' : !m.sure ? 'unscored' : m.either || m.type === a.type ? 'found' : 'type' };
    });
    const missed = ex.print.key.filter((m, j) => m.sure && within(ex.box, m) && !byKey.has(j));
    const n = (v) => judged.filter((a) => a.verdict === v).length;
    return { judged, missed, found: n('found'), type: n('type'), extra: n('extra'), unscored: n('unscored'), total: n('found') + n('type') + missed.length };
  }
  function scorePairs(ex, pairs) {
    return pairs.map((p) => {
      if (!ex.same) return { ...p, right: false, target: null };
      const target = ex.print.toPrint(...ex.mark.toFinger(p.a.x, p.a.y));
      const minutia = ex.mark.key.some((m) => Math.hypot(m.x - p.a.x, m.y - p.a.y) <= PAIR);
      return { ...p, target, minutia, right: Math.hypot(target[0] - p.b.x, target[1] - p.b.y) <= PAIR };
    });
  }
  // 'right', 'careful' (not wrong, but the mark allowed more), 'thin' (true, but on few points) or 'wrong'.
  function scoreConclusion(ex, answer) {
    if (answer === 'same') return !ex.same ? 'wrong' : ex.shared.length < FEW ? 'thin' : 'right';
    if (answer === 'different') return ex.same ? 'wrong' : ex.usable < FEW ? 'thin' : 'right';
    return (ex.same ? ex.shared.length : ex.usable) < FEW ? 'right' : 'careful';
  }
  return { NEAR, PAIR, FEW, parse, newCode, build, within, scoreMinutiae, scorePairs, scoreConclusion };
})();
globalThis.Exercise = Exercise;
