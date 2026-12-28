'use strict';
// Rounds against the clock: a fixed number of exercises of one kind and level, so that rounds can be compared. No screen in here.
const Round = (() => {
  const SIZE = { P: 10, M: 3, V: 4 };
  const mean = (list) => list.reduce((s, v) => s + v, 0) / list.length;
  // Share of an exercise that was right, 0 to 1. A false point counts against the minutiae that were found.
  const share = { P: (ex, a) => Number(a.pattern === ex.pattern), M: (ex, a) => a.score.found / Math.max(1, a.score.total + a.score.extra), V: (ex, a) => Number(a.score.verdict === 'right') };
  // Runs only while an exercise is open and visible, not while a print is made or an answer is explained.
  function clock(now = () => performance.now()) {
    let sum = 0, since = null;
    const read = () => sum + (since === null ? 0 : now() - since);
    return { read, start() { sum = 0; since = now(); }, pause() { sum = read(); since = null; }, resume() { since ??= now(); } };
  }
  const total = (mode, level, done, at = Date.now()) => ({ at, mode, level, score: mean(done.map((d) => d.score)), ms: Math.round(mean(done.map((d) => d.ms))) });
  const pick = (rounds, mode, level) => rounds.filter((r) => r.mode === mode && r.level === level).sort((a, b) => a.at - b.at);
  // Axis from 0 to just above the highest value, in steps that read well as seconds or minutes.
  function axis(highest) {
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 3600].find((s) => highest / s <= 4) ?? Math.ceil(highest / 14400) * 3600;
    return Array.from({ length: Math.max(1, Math.ceil(highest / step)) + 1 }, (_, k) => k * step);
  }
  return { SIZE, share, clock, total, pick, axis };
})();
globalThis.Round = Round;
