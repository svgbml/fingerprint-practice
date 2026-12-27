'use strict';
// Shows one print on a canvas: drag to move, wheel, pinch or + and - to zoom, click or Enter to point at something.
// draw(pen) adds the marks; positions in there are the units of print.js.
class Viewer {
  constructor(canvas, { onPoint, draw, label }) {
    Object.assign(this, { canvas, onPoint, draw, label, print: null, zoom: 1, x: 0, y: 0, cursor: null });
    this.fingers = new Map();
    new ResizeObserver(() => { const f = this.frame; if (this.print && f) this.show(this.print, f); else this.paint(); }).observe(canvas);
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
      this.moved = this.fingers.size > 1 ? 99 : 0;
    });
    canvas.addEventListener('pointermove', (e) => {
      const was = this.fingers.get(e.pointerId);
      if (!was) return;
      const now = [e.offsetX, e.offsetY], other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
      this.moved += Math.hypot(now[0] - was[0], now[1] - was[1]);
      this.fingers.set(e.pointerId, now);
      if (other) this.zoomBy(Math.hypot(now[0] - other[0], now[1] - other[1]) / Math.max(1, Math.hypot(was[0] - other[0], was[1] - other[1])), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
      else if (this.moved > 5) { this.x -= (now[0] - was[0]) / this.zoom; this.y -= (now[1] - was[1]) / this.zoom; this.frame = null; this.paint(); }
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!this.fingers.delete(e.pointerId) || this.fingers.size || this.moved > 5 || !this.print) return;
      this.cursor = null;
      this.point([this.x + e.offsetX / this.zoom, this.y + e.offsetY / this.zoom], (e.pointerType === 'mouse' ? 9 : 18) / this.zoom);
    });
    canvas.addEventListener('pointercancel', (e) => this.fingers.delete(e.pointerId));
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); }, { passive: false });
    canvas.addEventListener('blur', () => { this.cursor = null; this.paint(); });
    canvas.addEventListener('keydown', (e) => {
      if (!this.print || e.ctrlKey || e.metaKey || e.altKey) return;
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      const w = canvas.clientWidth / this.zoom, h = canvas.clientHeight / this.zoom;
      if (step) {
        const far = e.shiftKey ? 12 : 2, c = this.cursor ?? [this.x + w / 2, this.y + h / 2];
        this.cursor = [c[0] + step[0] * far, c[1] + step[1] * far];
        if (this.cursor[0] < this.x || this.cursor[0] > this.x + w) this.x = this.cursor[0] - w / 2;
        if (this.cursor[1] < this.y || this.cursor[1] > this.y + h) this.y = this.cursor[1] - h / 2;
        this.paint();
      } else if (e.key === 'Enter' && this.cursor) this.point(this.cursor, 9 / this.zoom);
      else if (e.key === '+' || e.key === '=') this.zoomBy(1.3);
      else if (e.key === '-') this.zoomBy(1 / 1.3);
      else return;
      e.preventDefault();
    });
  }
  point([x, y], reach) { if (x >= 0 && y >= 0 && x <= Print.W && y <= Print.H) this.onPoint({ x, y }, reach); }
  show(print, frame = { x: 0, y: 0, w: Print.W, h: Print.H }) { // frame: the part to fill the canvas with
    if (print !== this.print) {
      this.print = print;
      this.image = Object.assign(document.createElement('canvas'), { width: print.w, height: print.h });
      const c = this.image.getContext('2d'), data = c.createImageData(print.w, print.h);
      const [dark, light] = print.kind === 'mark' ? [[24, 26, 31], [236, 238, 239]] : [[24, 27, 58], [255, 255, 255]]; // powder on film, or ink on a card
      for (let i = 0; i < print.gray.length; i++) {
        const v = print.gray[i] / 255;
        for (let k = 0; k < 3; k++) data.data[i * 4 + k] = dark[k] + (light[k] - dark[k]) * v;
        data.data[i * 4 + 3] = 255;
      }
      c.putImageData(data, 0, 0);
    }
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (w && h) {
      this.zoom = Math.min(w / frame.w, h / frame.h) * 0.96;
      this.x = frame.x + frame.w / 2 - w / this.zoom / 2;
      this.y = frame.y + frame.h / 2 - h / this.zoom / 2;
    }
    this.frame = frame;
    this.paint();
  }
  zoomBy(by, px = this.canvas.clientWidth / 2, py = this.canvas.clientHeight / 2) {
    const zoom = Math.max(0.6, Math.min(14, this.zoom * by));
    this.x += px / this.zoom - px / zoom;
    this.y += py / this.zoom - py / zoom;
    this.zoom = zoom;
    this.frame = null;
    this.paint();
  }
  paint() {
    if (this.waiting) return;
    this.waiting = requestAnimationFrame(() => { this.waiting = 0; this.paintNow(); });
  }
  paintNow() {
    const { canvas, zoom } = this, dpr = devicePixelRatio || 1, w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    const c = canvas.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
    if (!this.print) return;
    c.setTransform(dpr * zoom, 0, 0, dpr * zoom, -this.x * zoom * dpr, -this.y * zoom * dpr);
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.image, 0, 0, Print.W, Print.H);
    // Marks keep the same thickness at every zoom.
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const at = (p) => [(p.x - this.x) * zoom, (p.y - this.y) * zoom];
    const pen = {
      c, at, zoom,
      line(points, colour, { wide = 2.5, dash = [] } = {}) { // white below, so that it shows on dark ridges
        for (const [s, width] of [['#fff', wide + 3], [colour, wide]]) {
          c.beginPath(); c.setLineDash(dash); c.strokeStyle = s; c.lineWidth = width;
          points.forEach((p, i) => { const [x, y] = at(p); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
          c.stroke();
        }
      },
      sign(p, shape, colour, { r = 9, dash = [], text } = {}) {
        const [x, y] = at(p);
        for (const [s, width] of [['#fff', 5.5], [colour, 2.5]]) { c.beginPath(); c.setLineDash(dash); c.strokeStyle = s; c.lineWidth = width; Viewer.shape(c, shape, x, y, r); c.stroke(); }
        if (text !== undefined) {
          c.font = '600 14px "Segoe UI",system-ui,sans-serif'; c.setLineDash([]); c.lineWidth = 4; c.strokeStyle = '#fff'; c.lineJoin = 'round';
          c.strokeText(text, x + r + 3, y - r + 4); c.fillStyle = colour; c.fillText(text, x + r + 3, y - r + 4);
        }
      },
    };
    this.draw(pen);
    const [sx, sy] = [16, canvas.clientHeight - 16], mm = Print.MM * zoom * 5; // scale of 5 mm
    c.setLineDash([]); c.fillStyle = 'rgba(255,255,255,.88)'; c.fillRect(sx - 8, sy - 24, mm + 16, 32);
    c.strokeStyle = c.fillStyle = '#1b2143'; c.lineWidth = 1.5; c.beginPath();
    for (let k = 0; k <= 5; k++) { c.moveTo(sx + (mm * k) / 5, sy); c.lineTo(sx + (mm * k) / 5, sy - (k % 5 ? 5 : 9)); }
    c.moveTo(sx, sy); c.lineTo(sx + mm, sy); c.stroke();
    c.font = '12px "Segoe UI",system-ui,sans-serif'; c.textAlign = 'center'; c.fillText('5 mm', sx + mm / 2, sy - 9); c.textAlign = 'left';
    if (this.cursor) {
      const [x, y] = at({ x: this.cursor[0], y: this.cursor[1] });
      for (const [s, width] of [['#fff', 5], ['#b0236b', 2]]) { c.strokeStyle = s; c.lineWidth = width; c.beginPath(); c.moveTo(x - 16, y); c.lineTo(x - 4, y); c.moveTo(x + 4, y); c.lineTo(x + 16, y); c.moveTo(x, y - 16); c.lineTo(x, y - 4); c.moveTo(x, y + 4); c.lineTo(x, y + 16); c.stroke(); }
    }
  }
  // Circle for a ridge ending, square for a split, cross for a mistake, triangle for a delta.
  static shape(c, shape, x, y, r) {
    if (shape === 'end') c.arc(x, y, r, 0, 2 * Math.PI);
    else if (shape === 'split') c.rect(x - r * 0.88, y - r * 0.88, r * 1.76, r * 1.76);
    else if (shape === 'cross') { c.moveTo(x - r * 0.7, y - r * 0.7); c.lineTo(x + r * 0.7, y + r * 0.7); c.moveTo(x + r * 0.7, y - r * 0.7); c.lineTo(x - r * 0.7, y + r * 0.7); }
    else if (shape === 'delta') { c.moveTo(x, y - r); c.lineTo(x + r, y + r * 0.7); c.lineTo(x - r, y + r * 0.7); c.closePath(); }
  }
}
globalThis.Viewer = Viewer;
