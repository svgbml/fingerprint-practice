'use strict';
// The screen. kit.js supplies $, el, t, num, recall, remember, download and start.
const INK = { mine: '#0b57c4', good: '#0b7a41', missed: '#c25e00', bad: '#c3202d', type: '#7a2fb5', form: '#b0236b' };
let mode = recall('mode', 'P'), level = recall('level', 1), ex = null, answer = null, job = 0, message = null;
let round = null;  // against the clock: { done: [{ score, ms }], clock, open }; open is true while an answer is awaited
let page = 'practice', shown = { mode, level }, last = null; // the progress page: what it shows, and the round that was just finished
const ready = new Map(); // exercises made in advance

// ---------- making exercises ----------
const pause = () => new Promise((done) => { const c = new MessageChannel(); c.port1.onmessage = done; c.port2.postMessage(0); });
async function make(code, wanted, onProgress) { // returns null when it is no longer wanted
  const steps = Exercise.build(code);
  let last = performance.now();
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
    onProgress?.(r.value);
    if (performance.now() - last > 14) { await pause(); last = performance.now(); if (!wanted()) return null; }
  }
}
async function open(code) {
  const mine = ++job, byButton = document.activeElement === $('next');
  ({ mode, level } = Exercise.parse(code));
  remember('mode', mode); remember('level', level);
  ex = ready.get(code) ?? null;
  ready.clear();
  message = null;
  render();
  if (!ex) {
    $('progress').value = 0;
    const made = await make(code, () => mine === job, (p) => { $('progress').value = p; });
    if (!made) return;
    ex = made;
  }
  answer = { P: () => ({ step: 0 }), M: () => ({ type: 'end', marks: [], score: null }), V: () => ({ pairs: [], half: null, choice: null, score: null }) }[mode]();
  if (round) round.open = true;
  render();
  if (mode === 'V') { views.mark.show(ex.mark, around(ex.mark)); views.print.show(ex.print); }
  else views.print.show(ex.print, mode === 'M' ? grown(ex.box) : undefined);
  if (round) {
    round.clock.start();
    if (document.hidden) round.clock.pause();
    tick();
    if (byButton) (mode === 'P' ? $('task').querySelector('button') : views[mode === 'V' ? 'mark' : 'print'].canvas).focus({ preventScroll: true });
  }
  // Prepare the next one while the person works on this one.
  const following = Exercise.newCode(mode, level), next = await make(following, () => mine === job);
  if (next) ready.set(following, next);
}
const fresh = () => { scrollTo(0, 0); return open([...ready.keys()].find((c) => c.startsWith(`${mode}${level}`)) ?? Exercise.newCode(mode, level)); };
const grown = (b, by = 22) => ({ x: b.x - by, y: b.y - by, w: b.side + 2 * by, h: b.side + 2 * by });
function around(print) { // the part of the image where the mark is
  let [x0, y0, x1, y1] = [Print.W, Print.H, 0, 0];
  for (let y = 0; y < Print.H; y += 4) for (let x = 0; x < Print.W; x += 4) if (print.visible(x, y)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return x1 > x0 ? { x: x0 - 15, y: y0 - 15, w: x1 - x0 + 30, h: y1 - y0 + 30 } : undefined;
}

// ---------- against the clock ----------
function startRound(m = mode, l = level) {
  mode = m; level = l; page = 'practice'; last = null;
  round = { done: [], clock: Round.clock(), open: false };
  fresh();
}
function answered() { // called when the timed question of an exercise is answered
  if (!round) return;
  round.done.push({ score: Round.share[mode](ex, answer), ms: round.clock.read() });
  round.clock.pause();
  round.open = false;
  if (round.done.length < Round.SIZE[mode]) return;
  const all = recall('rounds', []), before = Round.pick(all, mode, level).at(-1);
  last = { now: Round.total(mode, level, round.done), before };
  last.kept = remember('rounds', [...all, last.now]);
}
function tick() {
  if (!round) return;
  const s = Math.floor(round.clock.read() / 1000);
  $('roundClock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
setInterval(tick, 250);
document.addEventListener('visibilitychange', () => { if (round?.open) { if (document.hidden) round.clock.pause(); else round.clock.resume(); } });

// ---------- results on this device ----------
function record(what, right) {
  const all = recall('results', {}), r = (all[what] ??= [0, 0]);
  r[0]++; if (right) r[1]++;
  remember('results', all);
}

// ---------- pointing ----------
const shut = () => !ex || !answer;
function pointMark(p, reach) { // minutiae
  if (shut() || answer.score) return;
  const i = answer.marks.findIndex((m) => Math.hypot(m.x - p.x, m.y - p.y) < reach);
  if (i < 0) { if (Exercise.within(ex.box, p)) { answer.marks.push({ ...p, type: answer.type }); message = null; } else message = ['outside']; }
  else if (answer.marks[i].type === answer.type) answer.marks.splice(i, 1);
  else answer.marks[i].type = answer.type;
  render();
}
function pointPair(side, p, reach) { // comparison: first in one print, then in the other
  if (shut() || answer.score) return;
  const i = answer.pairs.findIndex((q) => Math.hypot(q[side].x - p.x, q[side].y - p.y) < reach);
  if (i >= 0 && !answer.half) answer.pairs.splice(i, 1);
  else if (answer.half && answer.half.side !== side) { answer.pairs.push({ [answer.half.side]: answer.half.p, [side]: p }); answer.half = null; }
  else if (answer.half && Math.hypot(answer.half.p.x - p.x, answer.half.p.y - p.y) < reach) answer.half = null;
  else answer.half = { side, p };
  render();
}

// ---------- drawing on the prints ----------
const xy = ([x, y]) => ({ x, y });
function drawPrint(pen) {
  if (shut()) return;
  if (mode === 'P' && answer.step > 0) {
    if (ex.line && answer.step > 1) pen.line(ex.line.map(xy), INK.form);
    ex.cores.forEach((p) => pen.sign(xy(p), 'end', INK.form, { r: 7, text: t('core') }));
    ex.deltas.forEach((p) => pen.sign(xy(p), 'delta', INK.form, { text: t('delta') }));
  }
  if (mode === 'M') {
    const { x, y, side } = ex.box;
    pen.line([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]].map(([a, b]) => ({ x: x + a * side, y: y + b * side })), INK.form, { wide: 2 });
    if (!answer.score) return answer.marks.forEach((m) => pen.sign(m, m.type, INK.mine));
    for (const m of answer.score.missed) pen.sign(m, m.type, INK.missed, { dash: [5, 4], r: 11 });
    for (const a of answer.score.judged) {
      if (a.verdict === 'extra') pen.sign(a, 'cross', INK.bad);
      else if (a.verdict === 'unscored') pen.sign(a, a.type, '#666');
      else pen.sign(a.m, a.m.either ? a.type : a.m.type, a.verdict === 'found' ? INK.good : INK.type);
    }
  }
  if (mode === 'V') drawPairs(pen, 'b');
}
function drawPairs(pen, side) {
  if (shut()) return;
  if (answer.score) for (const s of ex.shared) pen.sign(side === 'a' ? s.mark : s.print, s.mark.type, INK.missed, { dash: [5, 4], r: 11 });
  (answer.score?.pairs ?? answer.pairs).forEach((p, i) => pen.sign(p[side], 'end', !answer.score ? INK.mine : p.right ? INK.good : INK.bad, { r: 7, text: i + 1 }));
  if (answer.half?.side === side) pen.sign(answer.half.p, 'end', INK.mine, { r: 7, dash: [4, 3], text: answer.pairs.length + 1 });
}
const views = {
  mark: new Viewer($('markView'), { onPoint: (p, r) => pointPair('a', p, r), draw: (pen) => drawPairs(pen, 'a') }),
  print: new Viewer($('printView'), { onPoint: (p, r) => (mode === 'M' ? pointMark(p, r) : mode === 'V' && pointPair('b', p, r)), draw: drawPrint }),
};

// ---------- the form ----------
const cell = (...kids) => el('div', { className: 'cell' }, ...kids.filter(Boolean));
const title = (key) => el('h2', {}, t(key));
const say = (text, className = '') => el('p', { className }, text);
const button = (key, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, t(key));
const act = (key, onclick, props) => button(key, onclick, { className: 'act', ...props });
// Buttons of which one is the right answer; after answering they show which.
function choices(prefix, keys, given, right, pick, extra = '') {
  return el('div', { className: `answers ${extra}` }, ...keys.map((k) => button(prefix + k, () => pick(k), { disabled: given !== undefined, className: given === undefined ? '' : k === right ? 'right' : k === given ? 'wrong' : '' })));
}
function signLine(shape, colour, text, n, dash = '') {
  const paths = { end: '<circle cx="14" cy="14" r="8"/>', split: '<rect x="7" y="7" width="14" height="14"/>', cross: '<path d="M8 8 20 20M20 8 8 20"/>', both: '<circle cx="8" cy="14" r="5"/><rect x="16" y="9" width="10" height="10"/>' };
  const li = el('li');
  li.innerHTML = `<svg width="28" height="28" fill="none" stroke="${colour}" stroke-width="2.5" stroke-dasharray="${dash}" aria-hidden="true">${paths[shape]}</svg>`;
  li.append(el('span', {}, text), el('b', {}, n === undefined ? '' : num(n)));
  return li;
}

function formP() {
  const a = answer, right = a.pattern === ex.pattern, out = [];
  out.push(cell(title('askPattern'), choices('p_', Print.PATTERNS, a.pattern, ex.pattern, (k) => {
    a.pattern = k; a.step = 1; record('pattern', k === ex.pattern); record(`p_${ex.pattern}`, k === ex.pattern); answered(); render();
  }, 'patterns'), a.step > 0 && say(right ? t('right') : t('patternWas', { p: t('p_' + ex.pattern) }), right ? 'good' : 'bad'), a.step > 0 && say(t('why_' + ex.pattern))));
  if (a.step > 0 && ex.side && !round) { // a timed round only asks for the pattern, so that every exercise is the same amount of work
    out.push(cell(title('askSide'), say(t('hand_' + ex.hand)), choices('s_', ['ulnar', 'radial'], a.side, ex.side, (k) => { a.side = k; a.step = 2; record('side', k === ex.side); render(); }),
      a.side && say(t('sideWhy_' + ex.side), a.side === ex.side ? 'good' : 'bad')));
  }
  if (a.step > 1) {
    const input = el('input', { type: 'number', min: 0, max: 40, id: 'count', disabled: a.step > 2, value: a.count ?? '' });
    const form = el('form', { className: 'row', onsubmit: (e) => {
      e.preventDefault();
      if (input.value === '') return;
      a.count = Number(input.value); a.step = 3; record('count', Math.abs(a.count - ex.count) <= 1); render();
    } }, input, el('button', { className: 'act', disabled: a.step > 2 }, t('check')));
    const off = Math.abs(a.count - ex.count);
    out.push(cell(el('h2', {}, el('label', { htmlFor: 'count' }, t('askCount'))), say(t('countHow'), 'dim'), form, a.step > 2 && say(t(off === 0 ? 'countRight' : off === 1 ? 'countNear' : 'countWrong', { n: ex.count }), off <= 1 ? 'good' : 'bad')));
  }
  return out;
}
function formM() {
  const a = answer, s = a.score;
  if (!s) {
    const type = (k) => el('label', {}, el('input', { type: 'radio', name: 'type', value: k, checked: a.type === k, onchange: () => { a.type = k; } }), el('span', {}, t('m_' + k)));
    return [cell(title('askMinutiae'), say(t('minutiaeHow')), el('fieldset', { id: 'types' }, el('legend', {}, t('markAs')), type('end'), type('split')),
      el('ul', { className: 'legend' }, signLine('end', INK.mine, t('ends'), a.marks.filter((m) => m.type === 'end').length), signLine('split', INK.mine, t('splits'), a.marks.filter((m) => m.type === 'split').length)),
      act('check', () => { a.score = Exercise.scoreMinutiae(ex, a.marks); message = null; const { found, total, extra } = a.score; record('minutiae', found >= 0.8 * total && extra <= 0.2 * total); answered(); render(); }, { disabled: !a.marks.length }))];
  }
  return [cell(el('h2', {}, t('foundOf', { n: s.found, total: s.total })), el('ul', { className: 'legend' },
    signLine('both', INK.good, t('l_found'), s.found), signLine('both', INK.type, t('l_type'), s.type), signLine('both', INK.missed, t('l_missed'), s.missed.length, '3 2'), signLine('cross', INK.bad, t('l_extra'), s.extra),
    ...(s.unscored ? [signLine('both', '#666', t('l_unscored'), s.unscored)] : [])),
  s.type > 0 && say(t('typeTip')), s.extra > 0 && say(t('extraTip')), say(t('minutiaePass'), 'dim'))];
}
function formV() {
  const a = answer, s = a.score, out = [];
  if (!s) {
    out.push(cell(title('askPairs'), say(t('pairsHow')), say(a.half ? t(a.half.side === 'a' ? 'nowPrint' : 'nowMark') : t('pairCount', { n: a.pairs.length }), a.half ? 'warn' : ''),
      a.pairs.length > 0 && el('ul', { className: 'pairs', ariaLabel: t('removePair') }, ...a.pairs.map((_, i) => el('li', {}, el('button', { type: 'button', title: t('removePair'), ariaLabel: `${t('removePair')} ${i + 1}`, onclick: () => { a.pairs.splice(i, 1); render(); } }, `${i + 1} ×`))))));
    out.push(cell(title('askConclusion'), el('div', { className: 'answers' }, ...['same', 'possible', 'none', 'different'].map((k) => button('c_' + k, () => {
      a.choice = k; a.half = null;
      a.score = { verdict: Exercise.scoreConclusion(ex, k), pairs: Exercise.scorePairs(ex, a.pairs) };
      record('conclusion', a.score.verdict === 'right');
      if (a.score.verdict === 'wrong') record(k === 'same' ? 'falseMatch' : 'falseExclusion', false);
      answered();
      render();
    })))));
    return out;
  }
  const good = s.pairs.filter((p) => p.right).length;
  out.push(cell(el('h2', {}, t(ex.same ? 'truthSame' : 'truthDifferent')), say(t('youSaid', { c: t('c_' + a.choice) })),
    say(t(`v_${s.verdict}`, { n: ex.same ? ex.shared.length : ex.usable, few: Exercise.FEW }), { right: 'good', careful: 'warn', thin: 'warn', wrong: 'bad' }[s.verdict])));
  out.push(cell(s.pairs.length ? say(ex.same ? t('pairsRight', { n: good, total: s.pairs.length }) : t('pairsFalse', { n: s.pairs.length })) : null, say(t(ex.same ? 'seeShared' : 'seeDifferent', { n: ex.shared.length })),
    el('ul', { className: 'legend' }, ...(good ? [signLine('end', INK.good, t('l_pair'))] : []), ...(s.pairs.length > good ? [signLine('end', INK.bad, t('l_badPair'))] : []), ...(ex.same ? [signLine('both', INK.missed, t('l_shared'), undefined, '3 2')] : []))));
  return out;
}

function renderResults() {
  const all = recall('results', {}), rows = ['pattern', ...Print.PATTERNS.map((p) => 'p_' + p), 'side', 'count', 'minutiae', 'conclusion'].filter((k) => all[k]);
  $('results').replaceChildren(...(rows.length ? rows.map((k) => el('tr', {}, el('th', { scope: 'row' }, t(k.startsWith('p_') ? k : 'r_' + k)), el('td', {}, t('ofTotal', { n: all[k][1], total: all[k][0] })))) : [el('tr', {}, el('td', {}, t('noResults')))]),
    ...['falseMatch', 'falseExclusion'].filter((k) => all[k]).map((k) => el('tr', {}, el('th', { scope: 'row' }, t('r_' + k)), el('td', {}, num(all[k][0])))));
  $('clear').hidden = !rows.length && !recall('rounds', []).length;
  showProgress($('results'), rows.filter((k) => !k.startsWith('p_')).map((k) => [...bothNames('r_' + k), all[k][1], all[k][0]])); // the patterns are in the total already
}
function renderHistory() {
  const rounds = Round.pick(recall('rounds', []), shown.mode, shown.level);
  document.querySelectorAll('#histModes input').forEach((i) => { i.checked = i.value === shown.mode; });
  document.querySelectorAll('#histLevels input').forEach((i) => { i.checked = Number(i.value) === shown.level; });
  $('histStart').textContent = t('startRound', { n: Round.SIZE[shown.mode] });
  const show = (r) => ({ score: Progress.percent(r.score), time: Progress.time(r.ms) });
  $('roundDone').textContent = !last ? '' : [t('roundDone', show(last.now)), last.before && t('roundBefore', show(last.before)), !last.kept && t('notKept')].filter(Boolean).join(' ');
  $('noRounds').hidden = rounds.length > 0;
  $('charts').hidden = $('roundsPart').hidden = !rounds.length;
  if (rounds.length) Progress.draw($('charts'), $('rounds'), rounds);
  else { $('charts').replaceChildren(); $('rounds').replaceChildren(); }
}
function render() {
  const history = page === 'history', full = round && round.done.length === Round.SIZE[mode];
  $('practice').hidden = history; $('history').hidden = !history;
  document.body.classList.toggle('timed', !!round);
  document.querySelectorAll('#modes button').forEach((b) => { b.setAttribute('aria-current', history ? b.id === 'showHistory' : b.dataset.mode === mode); b.disabled = !!round; });
  $('setup').hidden = !!round; $('round').hidden = !round;
  $('startRound').textContent = t('startRound', { n: Round.SIZE[mode] });
  if (round) $('roundCount').textContent = t('roundCount', { i: Math.min(Round.SIZE[mode], round.done.length + (round.open || !answer || !ex ? 1 : 0)), n: Round.SIZE[mode] });
  $('next').textContent = t(full ? 'seeRound' : 'next');
  $('next').disabled = !!round && (round.open || !ex);
  document.querySelectorAll('#levels input').forEach((i) => { i.checked = Number(i.value) === level; });
  for (const k of ['controls', 'sources']) $(k).replaceChildren(...TEXT[lang][k].map((x) => el('li', {}, ...(Array.isArray(x) ? [el('a', { href: x[1], target: '_blank', rel: 'noreferrer' }, x[0])] : [x]))));
  document.querySelectorAll('.zoom').forEach((z) => {
    const v = views[z.dataset.view];
    z.replaceChildren(...[['−', 'zoomOut', () => v.zoomBy(1 / 1.4)], ['+', 'zoomIn', () => v.zoomBy(1.4)], [t('whole'), 'zoomAll', () => v.show(v.print)]].map(([text, label, onclick]) => el('button', { type: 'button', title: t(label), ariaLabel: t(label), onclick }, text)));
  });
  $('markPane').hidden = mode !== 'V';
  $('prints').classList.toggle('two', mode === 'V');
  $('printName').textContent = t(mode === 'V' ? 'reference' : ex?.print.kind === 'mark' ? 'mark' : 'print');
  $('markView').ariaLabel = t('mark'); $('printView').ariaLabel = $('printName').textContent;
  $('busy').hidden = !!ex;
  $('status').textContent = message ? t(...message) : '';
  if (ex) $('code').value = ex.code;
  const held = document.activeElement?.closest('#task') && [...$('task').querySelectorAll('button, input')].indexOf(document.activeElement);
  $('task').replaceChildren(...(shut() ? [] : { P: formP, M: formM, V: formV }[mode]()));
  if (typeof held === 'number' && held >= 0) { // the form is built again after every answer: keep the keyboard where it was
    const list = [...$('task').querySelectorAll('button, input')];
    (list.slice(held).find((b) => !b.disabled) ?? $('next')).focus();
  }
  renderResults();
  if (history) renderHistory();
  views.mark.paint(); views.print.paint();
}

document.querySelectorAll('#modes [data-mode]').forEach((b) => { b.onclick = () => { page = 'practice'; last = null; if (b.dataset.mode !== mode) open(Exercise.newCode(b.dataset.mode, level)); else render(); }; });
function showHistory() { page = 'history'; shown = { mode, level }; render(); }
$('showHistory').onclick = showHistory;
document.querySelectorAll('#histModes input').forEach((i) => { i.onchange = () => { shown.mode = i.value; last = null; render(); }; });
document.querySelectorAll('#histLevels input').forEach((i) => { i.onchange = () => { shown.level = Number(i.value); last = null; render(); }; });
$('startRound').onclick = () => startRound();
$('histStart').onclick = () => startRound(shown.mode, shown.level);
$('stopRound').onclick = () => { const full = round.done.length === Round.SIZE[mode]; round = null; message = full ? null : ['roundStopped']; render(); };
new ResizeObserver(() => { if (page === 'history') renderHistory(); }).observe($('history'));
document.querySelectorAll('#levels input').forEach((i) => { i.onchange = () => open(Exercise.newCode(mode, Number(i.value))); });
$('codeForm').onsubmit = (e) => {
  e.preventDefault();
  const c = Exercise.parse($('code').value);
  if (c) open(c.code); else { message = ['badCode']; $('status').textContent = t('badCode'); }
};
$('next').onclick = () => {
  if (round && round.done.length === Round.SIZE[mode]) { round = null; showHistory(); $('histStart').focus({ preventScroll: true }); scrollTo(0, 0); } else fresh();
};
start();
let sure = false; // erasing asks for a second click
$('clear').onclick = () => {
  if (sure) { remember('results', {}); remember('rounds', []); last = null; }
  sure = !sure;
  render();
  $('clear').textContent = t(sure ? 'clearSure' : 'clear');
};
$('clear').onblur = () => { sure = false; $('clear').textContent = t('clear'); };
fresh();
