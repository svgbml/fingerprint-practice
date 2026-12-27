'use strict';
// Makes invented fingerprints and reads the answer key from the clean print, before any wear is added.
// Positions are in units: 320 by 416 for a whole print, 17.4 units per millimetre (ridges are about 0.46 mm apart).
//  1. A core and delta position give the ridge direction everywhere (Sherlock and Monro, 1993).
//  2. Repeated filtering along that direction grows ridges out of noise (as in SFinGe, Cappelli, Maio and Maltoni).
//  3. The clean ridges are thinned to lines of one pixel; line ends and splits are the minutiae.
//  4. An impression of that finger gets its own stretch, pressure, wear and background.
const Print = (() => {
  const W = 320, H = 416, MM = 17.4, N = W * H, R = 7;

  // ---------- numbers that look random but follow from a code ----------
  function random(seed) {
    let a = 2166136261;
    for (const c of String(seed)) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
    const next = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    next(); next();
    return Object.assign(next, { between: (lo, hi) => lo + (hi - lo) * next(), pick: (list) => list[Math.floor(next() * list.length)], sign: () => (next() < 0.5 ? -1 : 1) });
  }
  // Smooth noise between about -1 and 1; `size` is the distance between the bumps. The grid is turned, so that it does not show.
  function noise(rnd, size) {
    const g = Float32Array.from({ length: 65536 }, () => rnd() * 2 - 1), turn = rnd() * Math.PI, c = Math.cos(turn) / size, s = Math.sin(turn) / size;
    return (x, y) => {
      const u = x * c + y * s + 512, v = y * c - x * s + 512, i = Math.floor(u), j = Math.floor(v);
      let a = u - i, b = v - j;
      a *= a * (3 - 2 * a); b *= b * (3 - 2 * b);
      const top = (j & 255) << 8, low = ((j + 1) & 255) << 8, l = i & 255, r = (i + 1) & 255;
      return (g[top + l] * (1 - a) + g[top + r] * a) * (1 - b) + (g[low + l] * (1 - a) + g[low + r] * a) * b;
    };
  }

  // ---------- 1. ridge direction ----------
  const PATTERNS = ['arch', 'tented', 'left', 'right', 'whorl', 'double'];
  // Core and delta positions. left/right: the side to which the loop opens, seen on the print.
  function shape(pattern, rnd) {
    const x = W / 2 + rnd.between(-10, 10), y = rnd.between(165, 190), b = rnd.between;
    if (pattern === 'arch') return { cores: [], deltas: [], rise: b(0.5, 0.95), x, y: b(235, 270) };
    if (pattern === 'tented') return { cores: [[x, y + 20]], deltas: [[x + b(-3, 3), y + b(75, 95)]], x };
    if (pattern === 'left' || pattern === 'right') {
      const side = pattern === 'right' ? -1 : 1; // the delta lies opposite to the opening
      return { cores: [[x, y]], deltas: [[x + side * b(68, 100), y + b(85, 120)]], x };
    }
    if (pattern === 'whorl') {
      const gap = b(14, 34), lean = b(-6, 6);
      return { cores: [[x - lean, y], [x + lean, y + gap]], deltas: [[x - b(88, 112), y + b(85, 115)], [x + b(88, 112), y + b(85, 115)]], x };
    }
    const s = rnd.sign(), off = b(4, 12) * s; // double loop: the ridges between the two cores form an S
    return { twist: s * b(1.1, 1.4), cores: [[x - off, y - 6], [x + off, y + b(46, 60)]], deltas: [[x - b(92, 112), y + b(95, 125)], [x + b(92, 112), y + b(95, 125)]], x };
  }
  function direction(s) {
    const field = new Float32Array(N), middle = s.y ?? s.cores[0][1];
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      let a = 0;
      const u = (x - s.x) / (W / 2);
      if (!s.cores.length) {
        const v = (y - s.y) / 130; // the hill is highest in the middle and flattens out downwards
        a = -Math.atan(s.rise * 1.5 * Math.sin(Math.max(-1, Math.min(1, u * 1.05)) * Math.PI) * Math.exp(-v * v * (v > 0 ? 1.6 : 0.5)));
      }
      for (const [cx, cy] of s.cores) a += Math.atan2(cy - y, x - cx) / 2;
      for (const [dx, dy] of s.deltas) a -= Math.atan2(dy - y, x - dx) / 2;
      if (s.twist) {
        const [[ax, ay], [bx, by]] = s.cores, far = Math.hypot(ax - bx, ay - by);
        a += s.twist * Math.exp(-((x - (ax + bx) / 2) ** 2 + (y - (ay + by) / 2) ** 2) / (0.9 * far * far));
      }
      const up = Math.max(0, Math.min(1, (middle + 40 - y) / 150));
      a -= 0.75 * u * up; // the ridges at the tip follow the round fingertip
      field[i] = a; // anticlockwise from the horizontal, in radians; a and a + pi are the same direction
    }
    return field;
  }

  // ---------- 2. ridges ----------
  const SPOTS = 45, DIRS = 36, PERIODS = [7.2, 7.7, 8.2, 8.7, 9.2];
  let bank = null;
  function filters() {
    if (bank) return bank;
    bank = [];
    for (const period of PERIODS) for (let d = 0; d < DIRS; d++) {
      const a = (d * Math.PI) / DIRS, k = new Float32Array((2 * R + 1) ** 2), sigma = 3.3;
      let sum = 0, weight = 0, i = 0;
      const g = new Float32Array(k.length);
      for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++, i++) {
        const across = x * Math.sin(a) + y * Math.cos(a);
        g[i] = Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
        k[i] = g[i] * Math.cos((2 * Math.PI * across) / period);
        sum += k[i]; weight += g[i];
      }
      let size = 0;
      for (i = 0; i < k.length; i++) { k[i] -= (g[i] * sum) / weight; size += Math.abs(k[i]); }
      for (i = 0; i < k.length; i++) k[i] /= size;
      bank.push(k);
    }
    return bank;
  }
  function* grow(field, rnd, rounds) {
    const F = filters(), wide = noise(rnd, 90), which = new Uint8Array(N);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const d = ((Math.round((field[i] * DIRS) / Math.PI) % DIRS) + DIRS) % DIRS;
      const p = Math.max(0, Math.min(4, Math.round(1.7 + wide(x, y) * 1.6 + (y > 270 ? (y - 270) / 80 : 0))));
      which[i] = p * DIRS + d;
    }
    // Ridges spread from a few spots. The more spots, the more places where two fronts do not fit: those become minutiae.
    let img = new Float32Array(N), out = new Float32Array(N);
    for (let n = 0; n < SPOTS; n++) {
      const x = Math.floor(rnd.between(10, W - 14)), y = Math.floor(rnd.between(10, H - 14));
      for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) img[(y + b) * W + x + a] = rnd() * 2 - 1;
    }
    const side = 2 * R + 1, B = 16, cols = W / B, rows = H / B;
    let moved = new Uint8Array(cols * rows).fill(1);
    for (let round = 0; round < rounds; round++) {
      const next = new Uint8Array(cols * rows); // blocks where something still changes; the rest is skipped
      let busy = 0;
      for (let by = 0; by < rows; by++) {
        if (by % 7 === 6) yield (round + by / rows) / rounds; // short steps, so that the page stays responsive
        for (let bx = 0; bx < cols; bx++) {
        let near = 0;
        for (let v = Math.max(0, by - 1); v <= Math.min(rows - 1, by + 1); v++) for (let u = Math.max(0, bx - 1); u <= Math.min(cols - 1, bx + 1); u++) near |= moved[v * cols + u];
        let most = 0;
        for (let y = by * B; y < by * B + B; y++) for (let x = bx * B, i = y * W + x; x < bx * B + B; x++, i++) {
          if (!near) { out[i] = img[i]; continue; }
          const k = F[which[i]];
          let v = 0;
          if (x >= R && y >= R && x < W - R && y < H - R) {
            for (let b = 0, q = 0, o = i - R * W - R; b < side; b++, o += W) for (let a = 0; a < side; a++, q++) v += k[q] * img[o + a];
          } else {
            for (let b = -R, q = 0; b <= R; b++) for (let a = -R; a <= R; a++, q++) {
              const xx = x + a, yy = y + b;
              if (xx >= 0 && yy >= 0 && xx < W && yy < H) v += k[q] * img[yy * W + xx];
            }
          }
          out[i] = Math.tanh(v * 6);
          most = Math.max(most, Math.abs(out[i] - img[i]));
        }
        if (most > 0.03) { next[by * cols + bx] = 1; busy++; }
        }
      }
      [img, out] = [out, img];
      moved = next;
      if (!busy) break;
      yield (round + 1) / rounds;
    }
    return img;
  }

  // ---------- 3. answer key ----------
  // Zhang and Suen (1984): peel the ridges until lines of one pixel remain.
  const AROUND = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
  function thin(img) {
    const b = new Uint8Array(N);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) b[y * W + x] = img[y * W + x] > 0 ? 1 : 0;
    for (let changed = true; changed;) {
      changed = false;
      for (const step of [0, 1]) {
        const drop = [];
        for (let i = W + 1; i < N - W - 1; i++) {
          if (!b[i]) continue;
          const p = AROUND.map((o) => b[i + o]), n = p.reduce((s, v) => s + v, 0);
          if (n < 2 || n > 6) continue;
          let turns = 0;
          for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) turns++;
          if (turns !== 1) continue;
          if (step ? p[0] * p[2] * p[6] || p[0] * p[4] * p[6] : p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) continue;
          drop.push(i);
        }
        for (const i of drop) b[i] = 0;
        if (drop.length) changed = true;
      }
    }
    // Remove the inner pixel of a corner: its two neighbours already touch.
    for (let i = W + 1; i < N - W - 1; i++) {
      if (!b[i]) continue;
      for (let k = 0; k < 8; k += 2) {
        const at = (n) => b[i + AROUND[(k + n) % 8]];
        if (at(0) && at(2) && !at(4) && !at(5) && !at(6)) { b[i] = 0; break; }
      }
    }
    return b;
  }
  const crossings = (p) => { let n = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) n++; return n; };
  function minutiae(img) {
    const line = thin(img), list = [];
    // Thinning can leave a short hair on the side of a ridge: a branch of a few pixels with a free end.
    for (let i = W + 1; i < N - W - 1; i++) {
      if (!line[i] || crossings(AROUND.map((o) => line[i + o])) !== 1) continue;
      const path = [i];
      let at = i, from = -1, hit = false;
      while (path.length < 6) {
        const next = AROUND.map((o) => at + o).filter((j) => line[j] && j !== from && !path.includes(j));
        if (next.length !== 1) { hit = next.length > 1; break; }
        from = at; at = next[0];
        if (crossings(AROUND.map((o) => line[at + o])) > 2) { hit = true; break; }
        path.push(at);
      }
      if (hit) { for (const j of path) line[j] = 0; list.push({ x: i % W, y: (i / W) | 0, type: 'end', close: true }); }
    }
    for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
      const i = y * W + x;
      if (!line[i]) continue;
      const c = crossings(AROUND.map((o) => line[i + o]));
      if (c !== 1 && c < 3) continue;
      const type = c === 1 ? 'end' : 'split';
      if (!list.some((m) => m.type === type && Math.hypot(m.x - x, m.y - y) < 3)) list.push({ x, y, type });
    }
    // Two points within one ridge distance form a dot, a short bridge or a tiny gap. Those are not scored.
    for (const m of list) m.close ||= list.some((o) => o !== m && Math.hypot(m.x - o.x, m.y - o.y) < 8);
    return { list, line };
  }

  // ---------- a finger ----------
  function sample(img, x, y) { // smooth value between the pixels (Catmull-Rom)
    x = Math.max(1, Math.min(W - 3, x)); y = Math.max(1, Math.min(H - 3, y));
    const i = x | 0, j = y | 0, a = x - i, b = y - j;
    const w = (t) => [((2 - t) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((4 - 3 * t) * t + 1) * t / 2, (t - 1) * t * t / 2];
    const p = w(a), q = w(b);
    let v = 0;
    for (let n = 0, o = (j - 1) * W + i - 1; n < 4; n++, o += W) v += q[n] * (p[0] * img[o] + p[1] * img[o + 1] + p[2] * img[o + 2] + p[3] * img[o + 3]);
    return v;
  }
  // Generator: yields the progress (0 to 1), returns the finger.
  function* finger(pattern, seed, likeSeed = seed) {
    const s = shape(pattern, random(`shape ${likeSeed}`)); // likeSeed: the same build as another finger, with other details
    const img = yield* grow(direction(s), random(`ridges ${seed}`), 45);
    const { list, line } = minutiae(img);
    // Where a ridge splits, a groove ends, and the other way round. A point without its counterpart is doubtful and is not scored.
    const grooves = minutiae(img.map((v) => -v)).list;
    for (const m of list) m.close ||= !grooves.some((g) => g.type !== m.type && Math.hypot(g.x - m.x, g.y - m.y) < 9);
    const rnd = random(`pores ${seed}`), pores = [];
    for (let i = 0; i < N; i++) if (line[i] && rnd() < 0.11) pores.push([(i % W) + rnd() - 0.5, ((i / W) | 0) + rnd() - 0.5, rnd()]);
    return { pattern, seed, img, minutiae: list, pores, cores: s.cores, deltas: s.deltas };
  }
  // Ridges between the core and the delta on the straight line between them; a ridge at either end does not count.
  function ridgeCount(f, [ax, ay] = f.cores[0], [bx, by] = f.deltas[0]) {
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 4);
    const on = Array.from({ length: steps + 1 }, (_, k) => sample(f.img, ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps) > 0);
    let n = 0;
    for (let k = 1; k <= steps; k++) if (on[k] && !on[k - 1]) n++;
    return on[steps] ? n - 1 : n;
  }
  // ---------- 4. an impression ----------
  // kind 'ink': a whole print from a card. kind 'mark': the part of a print that was found somewhere, with powder and background.
  // level 1 to 3: more stretch, wear and background. centre and size: which part of the finger a mark shows. keep: places that never wear away.
  const SCALE = 2.5; // image pixels per unit
  function* impression(f, seed, { kind = 'ink', level = 1, centre = [160, 205], size = [140, 196], turn = 0, keep = [] }) {
    const rnd = random(`impression ${seed}`), mark = kind === 'mark', hard = level - 1;
    const stretch = [2.5, 4.5, 6.5][hard] * (mark ? 1.3 : 1), sx = noise(rnd, 120), sy = noise(rnd, 120);
    const cos = Math.cos(turn), sin = Math.sin(turn), [cx, cy] = centre;
    const toFinger = (x, y) => {
      const u = x - W / 2, v = y - H / 2;
      return [cx + u * cos - v * sin + stretch * sx(x, y), cy + u * sin + v * cos + stretch * sy(x, y)];
    };
    const toPrint = (x, y) => { // the reverse of toFinger, in a few rounds of correction
      let px = W / 2 + (x - cx) * cos + (y - cy) * sin, py = H / 2 - (x - cx) * sin + (y - cy) * cos;
      for (let k = 0; k < 8; k++) { const [a, b] = toFinger(px, py), dx = x - a, dy = y - b; px += dx * cos + dy * sin; py += dy * cos - dx * sin; }
      return [px, py];
    };
    // Everything that belongs to the skin contact is given in finger positions.
    const p1 = noise(rnd, 75), p2 = noise(rnd, 28), rim = noise(rnd, 34), g1 = noise(rnd, 46), g2 = noise(rnd, 17);
    const gone = (x, y) => g1(x, y) + 0.35 * g2(x, y) - 1.5 * Math.max(0, ...keep.map(([a, b]) => 1 - Math.hypot(x - a, y - b) / 60));
    const base = rnd.between(-0.12, 0.18), uneven = [0.24, 0.38, 0.46][hard];
    const pressure = (x, y) => base + uneven * (p1(x, y) + 0.6 * p2(x, y));
    const edge = (x, y) => { // 1 inside the contact area, 0 outside
      const whole = Math.pow(Math.abs((x - W / 2) / 146), 2.5) + Math.pow(Math.abs((y - 206) / 202), 2.5);
      const u = x - cx, v = y - cy, part = mark ? Math.hypot(u / size[0], v / size[1]) : 0;
      return Math.max(0, Math.min(1, (1 - Math.max(whole, part) + (mark ? 0.2 : 0.06) * rim(x, y)) * (mark ? 6 : 14)));
    };
    const loss = [0, 0.1, 0.24][hard] + (mark ? 0.06 : 0);
    const contact = (x, y) => edge(x, y) * (loss ? Math.max(0, Math.min(1, 1 - (gone(x, y) - (0.92 - 2 * loss)) * 4)) : 1);
    const creases = Array.from({ length: hard ? Math.floor(rnd.between(0, 2 + hard)) : 0 }, () => {
      const a = rnd.between(-0.6, 0.6) + (rnd() < 0.3 ? 1.2 : 0), x = rnd.between(80, 240), y = rnd.between(110, 340);
      return { x, y, c: Math.cos(a), s: Math.sin(a), half: rnd.between(28, 70), wide: rnd.between(1.1, 2), bend: rnd.between(-0.004, 0.004) };
    });
    const crease = (x, y) => { // distance to the nearest crease, in widths of that crease
      let d = 9;
      for (const c of creases) {
        const u = (x - c.x) * c.c + (y - c.y) * c.s, v = (y - c.y) * c.c - (x - c.x) * c.s + c.bend * u * u;
        const t = Math.abs(u) / c.half;
        if (t < 1) d = Math.min(d, Math.abs(v) / (c.wide * Math.sqrt(1 - t * t) + 0.01));
      }
      return d;
    };

    // Pixels.
    const w = W * SCALE, h = H * SCALE, gray = new Uint8ClampedArray(w * h);
    const fine = noise(rnd, 1.6), coarse = noise(rnd, 5), cloud = noise(rnd, 60), grainy = [0.4, 0.8, 1.1][hard] + (mark ? 0.3 : 0);
    const back = mark ? rnd.pick(['none', 'lines', 'grain', 'dots']) : 'none', ba = rnd.between(0, Math.PI), bc = Math.cos(ba), bs = Math.sin(ba);
    const strong = mark ? [0.1, 0.18, 0.28][hard] : 0;
    for (let j = 0, i = 0; j < h; j++) {
      if (j % 40 === 0) yield j / h;
      for (let k = 0; k < w; k++, i++) {
        const x = k / SCALE, y = j / SCALE, [fx, fy] = toFinger(x, y);
        const grain = fine(x, y), rough = coarse(x, y);
        let ink = 0;
        if (fx > 1 && fy > 1 && fx < W - 2 && fy < H - 2) {
          const c = contact(fx, fy);
          if (c > 0) {
            const v = sample(f.img, fx, fy) + pressure(fx, fy) + grainy * (0.55 * grain + 0.45 * rough);
            ink = c / (1 + Math.exp(-5 * v));
            if (creases.length) { const d = crease(fx, fy); if (d < 1.4) ink *= d < 1 ? 0.06 : (d - 1) * 2.5; }
          }
        }
        let behind = 0;
        if (mark) {
          const u = x * bc + y * bs, v = y * bc - x * bs;
          if (back === 'lines') behind = Math.max(0, Math.sin(u * 0.42)) ** 3;
          else if (back === 'grain') behind = Math.max(0, Math.sin(u * 0.5 + 3 * cloud(x, y) + Math.sin(v * 0.02))) ** 2 * (0.5 + 0.5 * rough);
          else if (back === 'dots') behind = Math.max(0, Math.sin(u * 0.7) * Math.sin(v * 0.7)) ** 2;
          behind = strong * (behind + 0.7 * Math.max(0, grain + 0.3) + 0.5 * (cloud(x, y) + 0.6));
        }
        gray[i] = 255 * (1 - Math.min(1, ink * (mark ? 0.86 : 0.94) + behind * (1 - 0.5 * ink) + 0.03 * rough));
      }
    }
    // Pores: small light holes in the ridges, in the same place in every impression of this finger.
    for (const [x, y, r] of f.pores) {
      if (contact(x, y) < 0.9 || (level > 1 && rnd() < 0.35 * level - 0.1)) continue;
      const [px, py] = toPrint(x, y), a = Math.round(px * SCALE), b = Math.round(py * SCALE), wide = 1.7 + r;
      for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) {
        const i = (b + v) * w + a + u, d = Math.hypot(u, v) / wide;
        if (d < 1 && a + u >= 0 && a + u < w && b + v >= 0 && b + v < h) gray[i] += (225 - gray[i]) * (1 - d) * (mark ? 0.5 : 0.85);
      }
    }

    // The key for this impression. Pressure can close a gap or open a split, so read the minutiae once more with the pressure included.
    const pressed = new Float32Array(N);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) pressed[i] = f.img[i] + pressure(x, y);
    const seen = minutiae(pressed).list;
    const readable = (x, y) => x > 12 && y > 12 && x < W - 12 && y < H - 12 && contact(x, y) > 0.85 && crease(x, y) > 3.5 && Math.abs(pressure(x, y)) < 0.6
      && [[9, 0], [-9, 0], [0, 9], [0, -9]].every(([a, b]) => contact(x + a, y + b) > 0.6);
    const near = (m, list) => list.filter((o) => Math.hypot(o.x - m.x, o.y - m.y) < 7);
    const place = (m, more) => { const [x, y] = toPrint(m.x, m.y); return { x, y, type: m.type, fx: m.x, fy: m.y, ...more }; };
    const key = f.minutiae.map((m) => {
      const same = near(m, seen);
      // sure: scored. either: scored, but both types are right. Not sure: neither missed nor wrong.
      return place(m, { sure: !m.close && readable(m.x, m.y) && same.length > 0, either: !same.some((o) => o.type === m.type) });
    });
    for (const m of seen) if (!near(m, f.minutiae).length) key.push(place(m, { sure: false, either: true }));
    return { gray, w, h, key, toFinger, toPrint, kind, visible: (x, y) => contact(...toFinger(x, y)) > 0.5 };
  }

  const run = (gen) => { let r; do r = gen.next(); while (!r.done); return r.value; };
  return { W, H, MM, SCALE, PATTERNS, impression, random, noise, sample, finger, ridgeCount, minutiae, run };
})();
globalThis.Print = Print;
