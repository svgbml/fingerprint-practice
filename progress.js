'use strict';
// The progress page: two charts with the same rounds, how much was right and how long it took.
const Progress = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, props = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); e.append(...kids); return e; };
  const percent = (v) => `${Math.round(v * 100)}%`;
  const time = (ms) => { // 8.4 s, 34 s or 2:05 min
    const s = Math.round(ms / 1000);
    return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min` : `${num(ms / 1000, ms < 20000 ? 1 : 0)} s`;
  };
  const day = (at, long) => new Date(at).toLocaleString(lang === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'short', ...(long && { year: 'numeric', hour: '2-digit', minute: '2-digit' }) });

  function chart(name, rounds, value, ticks, label, width, onPick) {
    const height = 190, left = 58, right = 18, top = 12, bottom = 28, most = ticks.at(-1);
    const x = (i) => (rounds.length === 1 ? (left + width - right) / 2 : left + ((width - left - right) * i) / (rounds.length - 1));
    const y = (v) => height - bottom - ((height - top - bottom) * v) / most;
    const s = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': name });
    for (const t of ticks) s.append(svg('line', { class: 'grid', x1: left, x2: width - right, y1: y(t), y2: y(t) }), svg('text', { x: left - 8, y: y(t) + 4, 'text-anchor': 'end' }, label(t)));
    s.append(svg('text', { x: x(0), y: height - 8, 'text-anchor': rounds.length === 1 ? 'middle' : 'start' }, day(rounds[0].at)));
    if (rounds.length > 1 && day(rounds[0].at) !== day(rounds.at(-1).at)) s.append(svg('text', { x: x(rounds.length - 1), y: height - 8, 'text-anchor': 'end' }, day(rounds.at(-1).at)));
    const guide = svg('line', { class: 'guide', y1: top, y2: height - bottom });
    s.append(guide, svg('polyline', { class: 'curve', points: rounds.map((r, i) => `${x(i)},${y(value(r))}`).join(' ') }));
    if (rounds.length <= 40) rounds.forEach((r, i) => s.append(svg('circle', { class: 'dot', cx: x(i), cy: y(value(r)), r: 4 })));
    const here = svg('circle', { class: 'here', r: 6.5 });
    s.append(here);
    const nearest = (e) => onPick(rounds.length === 1 ? 0 : Math.max(0, Math.min(rounds.length - 1, Math.round(((e.offsetX - left) / (width - left - right)) * (rounds.length - 1)))));
    s.addEventListener('pointermove', nearest);
    s.addEventListener('pointerdown', nearest);
    return { s, mark(i) { guide.setAttribute('x1', x(i)); guide.setAttribute('x2', x(i)); here.setAttribute('cx', x(i)); here.setAttribute('cy', y(value(rounds[i]))); } };
  }

  // Fills `box` with the charts and `table` with the same numbers, newest first.
  function draw(box, table, rounds) {
    const width = Math.max(260, box.clientWidth), text = el('p', { className: 'point' });
    text.setAttribute('aria-live', 'polite');
    let at = rounds.length - 1;
    const pick = (i) => {
      at = i;
      charts.forEach((c) => c.mark(i));
      text.textContent = t('roundPoint', { i: num(i + 1), date: day(rounds[i].at, true), score: percent(rounds[i].score), time: time(rounds[i].ms) });
    };
    const charts = [
      chart(t('chartScore'), rounds, (r) => r.score, [0, 0.25, 0.5, 0.75, 1], percent, width, pick),
      chart(t('chartTime'), rounds, (r) => r.ms / 1000, Round.axis(Math.max(...rounds.map((r) => r.ms)) / 1000), (s) => (s ? time(s * 1000) : '0'), width, pick),
    ];
    box.replaceChildren(text, el('h3', {}, t('chartScore')), charts[0].s, el('h3', {}, t('chartTime')), charts[1].s);
    box.onkeydown = (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (step && rounds[at + step]) { pick(at + step); e.preventDefault(); }
    };
    pick(at);
    table.replaceChildren(el('thead', {}, el('tr', {}, ...['tRound', 'tDate', 'tScore', 'tTime'].map((k) => el('th', { scope: 'col' }, t(k))))),
      el('tbody', {}, ...rounds.map((r, i) => el('tr', {}, ...[num(i + 1), day(r.at, true), percent(r.score), time(r.ms)].map((v) => el('td', {}, v)))).reverse()));
  }
  return { draw, percent, time };
})();
globalThis.Progress = Progress;
