/* ==========================================================================
   live-draw.js  ·  Technical drawing engine for Technical Drawing Live
   Sheet space is millimetres: A4 landscape, 297 x 210.
   Tools: pencil, straight line, eraser, ruler, set square, protractor, compass.
   ========================================================================== */
(function (global) {
  'use strict';

  var SHEET = { W: 297, H: 210 };
  var PAD = 16;                      // mm margin drawn outside the sheet
  var SNAP_PX = 9;                   // screen pixels for point snapping
  var GRID = 5;                      // mm minor grid
  var GRID_MAJOR = 25;               // mm major grid

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist2(a, b) { var dx = a[0] - b[0], dy = a[1] - b[1]; return dx * dx + dy * dy; }
  function dist(a, b) { return Math.sqrt(dist2(a, b)); }
  function round(v, n) { var m = Math.pow(10, n || 1); return Math.round(v * m) / m; }
  function uid() { return Math.random().toString(36).slice(2, 9); }

  /* ---------- segment helpers ---------- */
  function segPointDist(p, a, b) {
    var vx = b[0] - a[0], vy = b[1] - a[1];
    var wx = p[0] - a[0], wy = p[1] - a[1];
    var L2 = vx * vx + vy * vy;
    if (L2 < 1e-9) return dist(p, a);
    var t = clamp((wx * vx + wy * vy) / L2, 0, 1);
    return Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy));
  }
  function segIntersect(a1, a2, b1, b2) {
    var d1x = a2[0] - a1[0], d1y = a2[1] - a1[1];
    var d2x = b2[0] - b1[0], d2y = b2[1] - b1[1];
    var den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-9) return null;
    var t = ((b1[0] - a1[0]) * d2y - (b1[1] - a1[1]) * d2x) / den;
    var u = ((b1[0] - a1[0]) * d1y - (b1[1] - a1[1]) * d1x) / den;
    if (t < -0.001 || t > 1.001 || u < -0.001 || u > 1.001) return null;
    return [a1[0] + t * d1x, a1[1] + t * d1y];
  }

  /* ======================================================================
     Board
     ====================================================================== */
  function Board(canvas, opts) {
    opts = opts || {};
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.readonly = !!opts.readonly;
    this.paper = opts.paper || 'grid';
    this.sheet = opts.sheet || { border: true, title: true };
    this.strokes = [];
    this.undoStack = [];
    this.redoStack = [];
    this.solution = [];        // [{note, lines:[{pts,w,c,dash}]}]
    this.revealStep = -1;
    this.revealLine = -1;
    this.highlight = null;     // last revealed line
    this.tool = 'pen';
    this.color = '#22304f';
    this.width = 0.5;
    this.locked = false;
    this.onChange = null;
    this.onHud = null;
    this.view = { s: 3, ox: 0, oy: 0 };
    this._active = null;
    this._pan = null;
    this._raf = 0;
    this.geo = {
      ruler: { on: false, x: 70, y: 60, len: 140, ang: 0 },
      set: { on: false, x: 150, y: 90, size: 62, ang: 0, kind: '30-60-90' },
      prot: { on: false, x: 150, y: 120, r: 52, ang: 0 },
      compass: { center: null, radius: 0, pending: false }
    };
    this._bind();
    var self = this;
    this._ro = new ResizeObserver(function () { self.resize(); });
    this._ro.observe(canvas.parentElement || canvas);
    this.resize();
  }

  Board.prototype.resize = function () {
    var box = this.cv.parentElement.getBoundingClientRect();
    var w = Math.max(120, box.width), h = Math.max(120, box.height);
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    this.cv.width = Math.round(w * dpr);
    this.cv.height = Math.round(h * dpr);
    this.cv.style.width = w + 'px';
    this.cv.style.height = h + 'px';
    this.cw = w; this.ch = h; this.dpr = dpr;
    if (!this._fitted || !this._userZoom) { this.fit(); this._fitted = true; }
    this.draw();
  };

  Board.prototype.fit = function () {
    this._userZoom = false;
    var s = Math.min((this.cw - 28) / (SHEET.W + PAD), (this.ch - 28) / (SHEET.H + PAD));
    this.view.s = Math.max(0.6, s);
    this.view.ox = (this.cw - SHEET.W * this.view.s) / 2;
    this.view.oy = (this.ch - SHEET.H * this.view.s) / 2;
    this.draw();
  };
  Board.prototype.zoomBy = function (f) {
    var cx = this.cw / 2, cy = this.ch / 2;
    this.zoomAt(cx, cy, f);
  };
  Board.prototype.zoomAt = function (px, py, f) {
    this._userZoom = true;
    var mm = this.toMm(px, py);
    this.view.s = clamp(this.view.s * f, 0.5, 14);
    this.view.ox = px - mm[0] * this.view.s;
    this.view.oy = py - mm[1] * this.view.s;
    this.draw();
  };
  Board.prototype.toPx = function (p) {
    return [p[0] * this.view.s + this.view.ox, p[1] * this.view.s + this.view.oy];
  };
  Board.prototype.toMm = function (px, py) {
    return [(px - this.view.ox) / this.view.s, (py - this.view.oy) / this.view.s];
  };

  /* ---------------- drawing ---------------- */
  Board.prototype.draw = function () {
    var self = this;
    if (this._raf) return;
    this._raf = requestAnimationFrame(function () { self._raf = 0; self._paint(); });
  };

  Board.prototype._paint = function () {
    var c = this.ctx, s = this.view.s, W = this.cw, H = this.ch;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    // backdrop
    c.fillStyle = '#cfd8ea';
    c.fillRect(0, 0, W, H);

    var o = this.toPx([0, 0]);
    var sw = SHEET.W * s, sh = SHEET.H * s;
    // sheet shadow
    c.save();
    c.shadowColor = 'rgba(24,40,90,.28)';
    c.shadowBlur = 18; c.shadowOffsetY = 6;
    c.fillStyle = '#fff';
    c.fillRect(o[0], o[1], sw, sh);
    c.restore();

    c.save();
    c.beginPath(); c.rect(o[0], o[1], sw, sh); c.clip();
    this._paper(c);
    c.restore();

    if (this.sheet.border) this._frame(c);
    this._solution(c);
    this._strokes(c);
    if (!this.readonly) this._overlays(c);
    this._preview(c);
  };

  Board.prototype._paper = function (c) {
    var s = this.view.s, o = this.toPx([0, 0]);
    if (this.paper === 'plain') return;
    if (this.paper === 'grid') {
      c.lineWidth = 1;
      c.strokeStyle = '#e7edf9';
      for (var x = 0; x <= SHEET.W; x += GRID) {
        var px = Math.round(o[0] + x * s) + .5;
        c.beginPath(); c.moveTo(px, o[1]); c.lineTo(px, o[1] + SHEET.H * s); c.stroke();
      }
      for (var y = 0; y <= SHEET.H; y += GRID) {
        var py = Math.round(o[1] + y * s) + .5;
        c.beginPath(); c.moveTo(o[0], py); c.lineTo(o[0] + SHEET.W * s, py); c.stroke();
      }
      c.strokeStyle = '#d5e0f2';
      for (var x2 = 0; x2 <= SHEET.W; x2 += GRID_MAJOR) {
        var px2 = Math.round(o[0] + x2 * s) + .5;
        c.beginPath(); c.moveTo(px2, o[1]); c.lineTo(px2, o[1] + SHEET.H * s); c.stroke();
      }
      for (var y2 = 0; y2 <= SHEET.H; y2 += GRID_MAJOR) {
        var py2 = Math.round(o[1] + y2 * s) + .5;
        c.beginPath(); c.moveTo(o[0], py2); c.lineTo(o[0] + SHEET.W * s, py2); c.stroke();
      }
    } else if (this.paper === 'dot') {
      c.fillStyle = '#c9d6ee';
      for (var dx = 0; dx <= SHEET.W; dx += 10) for (var dy = 0; dy <= SHEET.H; dy += 10) {
        var p = this.toPx([dx, dy]);
        c.beginPath(); c.arc(p[0], p[1], 1.1, 0, 7); c.fill();
      }
    } else if (this.paper === 'iso') {
      this._linesAt(c, 30, 10, '#dfe8f7');
      this._linesAt(c, -30, 10, '#dfe8f7');
      this._linesAt(c, 90, 10, '#e9eff9');
    }
  };

  Board.prototype._linesAt = function (c, deg, spacing, color) {
    var a = deg * Math.PI / 180, s = this.view.s, o = this.toPx([0, 0]);
    var cx = o[0] + SHEET.W * s / 2, cy = o[1] + SHEET.H * s / 2;
    var R = Math.hypot(SHEET.W, SHEET.H) * s;
    var nx = Math.cos(a + Math.PI / 2), ny = Math.sin(a + Math.PI / 2);
    var dx = Math.cos(a), dy = Math.sin(a);
    var step = spacing * s;
    c.strokeStyle = color; c.lineWidth = 1;
    for (var k = -Math.ceil(R / step); k <= Math.ceil(R / step); k++) {
      var bx = cx + nx * k * step, by = cy + ny * k * step;
      c.beginPath();
      c.moveTo(bx - dx * R, by - dy * R);
      c.lineTo(bx + dx * R, by + dy * R);
      c.stroke();
    }
  };

  Board.prototype._frame = function (c) {
    var s = this.view.s, o = this.toPx([10, 10]);
    var w = (SHEET.W - 20) * s, h = (SHEET.H - 20) * s;
    c.strokeStyle = '#22304f'; c.lineWidth = Math.max(1.4, 0.7 * s);
    c.strokeRect(o[0], o[1], w, h);
    if (!this.sheet.title) return;
    var tbW = 110, tbH = 32;
    var tx = o[0] + w - tbW * s, ty = o[1] + h - tbH * s;
    c.lineWidth = Math.max(1, 0.5 * s);
    c.strokeRect(tx, ty, tbW * s, tbH * s);
    c.beginPath();
    c.moveTo(tx, ty + 10 * s); c.lineTo(tx + tbW * s, ty + 10 * s);
    c.moveTo(tx, ty + 21 * s); c.lineTo(tx + tbW * s, ty + 21 * s);
    c.moveTo(tx + 55 * s, ty + 21 * s); c.lineTo(tx + 55 * s, ty + tbH * s);
    c.stroke();
    if (s > 1.5) {
      c.fillStyle = '#7d87a8';
      c.font = (3.4 * s) + 'px Fredoka, sans-serif';
      c.fillText('TECHNICAL DRAWING', tx + 2 * s, ty + 6.5 * s);
      c.fillText('NAME / CLASS', tx + 2 * s, ty + 17.5 * s);
      c.fillText('TITLE', tx + 57 * s, ty + 17.5 * s);
      c.fillText('SCALE', tx + 2 * s, ty + 28.5 * s);
      c.fillText('DATE', tx + 57 * s, ty + 28.5 * s);
    }
  };

  Board.prototype._solution = function (c) {
    if (!this.solution.length) return;
    var s = this.view.s;
    for (var i = 0; i < this.solution.length; i++) {
      var st = this.solution[i];
      var lineMax = (i < this.revealStep) ? st.lines.length : (i === this.revealStep ? this.revealLine + 1 : 0);
      for (var j = 0; j < Math.min(lineMax, st.lines.length); j++) {
        var ln = st.lines[j];
        this._poly(c, ln.pts, ln.c || '#5b8def', Math.max(1.1, (ln.w || 0.45) * s), ln.dash);
      }
    }
    if (this.highlight) {
      this._poly(c, this.highlight.pts, '#ff8a3d', Math.max(2, 0.9 * s));
    }
  };

  Board.prototype._poly = function (c, pts, color, lw, dash) {
    if (!pts || pts.length < 2) return;
    var p0 = this.toPx(pts[0]);
    c.save();
    c.strokeStyle = color; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
    if (dash) c.setLineDash(dash);
    c.beginPath(); c.moveTo(p0[0], p0[1]);
    for (var i = 1; i < pts.length; i++) { var p = this.toPx(pts[i]); c.lineTo(p[0], p[1]); }
    c.stroke();
    c.restore();
  };

  Board.prototype._strokes = function (c) {
    var s = this.view.s;
    for (var i = 0; i < this.strokes.length; i++) {
      var st = this.strokes[i];
      if (st.tool === 'text') {
        var tp = this.toPx(st.at);
        c.save();
        c.fillStyle = st.c || '#22304f';
        c.font = '600 ' + Math.max(9, (st.size || 5) * s) + 'px Fredoka, system-ui, sans-serif';
        c.textBaseline = 'alphabetic';
        c.fillText(st.text, tp[0], tp[1]);
        c.restore();
        continue;
      }
      var pts = st.pts;
      if (!pts || pts.length < 2) {
        if (pts && pts.length === 1) {
          var q = this.toPx(pts[0]);
          c.save(); c.fillStyle = st.c; c.beginPath();
          c.arc(q[0], q[1], Math.max(0.8, (st.w || 0.5) * s / 2), 0, 7); c.fill(); c.restore();
        }
        continue;
      }
      var p0 = this.toPx(pts[0]);
      c.save();
      c.strokeStyle = st.c || '#22304f';
      c.lineWidth = Math.max(1, (st.w || 0.5) * s);
      c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(p0[0], p0[1]);
      if (st.tool === 'pen' && pts.length > 2) {
        for (var k = 1; k < pts.length - 1; k++) {
          var a = this.toPx(pts[k]), b = this.toPx(pts[k + 1]);
          c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        }
        var last = this.toPx(pts[pts.length - 1]);
        c.lineTo(last[0], last[1]);
      } else {
        for (var j = 1; j < pts.length; j++) { var pp = this.toPx(pts[j]); c.lineTo(pp[0], pp[1]); }
      }
      c.stroke();
      c.restore();
    }
  };

  /* ---------------- overlays: ruler / set square / protractor / compass --------- */
  Board.prototype._overlays = function (c) {
    var g = this.geo;
    if (g.ruler.on) this._drawRuler(c);
    if (g.set.on) this._drawSet(c);
    if (g.prot.on) this._drawProt(c);
    if (g.compass.pending && g.compass.center) this._drawCompassGhost(c);
  };

  Board.prototype._drawRuler = function (c) {
    var r = this.geo.ruler, s = this.view.s;
    var a = r.ang * Math.PI / 180;
    var dx = Math.cos(a), dy = Math.sin(a);
    var o = this.toPx([r.x, r.y]);
    var L = r.len * s, Hh = 13 * s;
    c.save();
    c.translate(o[0], o[1]); c.rotate(a);
    c.fillStyle = 'rgba(255,224,150,.82)';
    c.strokeStyle = '#c99a2e'; c.lineWidth = 1.4;
    c.beginPath(); c.rect(0, -Hh, L, Hh); c.fill(); c.stroke();
    // ticks: 1 mm small, 5 mm medium, 10 mm numbered
    c.strokeStyle = '#8a6a1c';
    for (var mm = 0; mm <= r.len; mm++) {
      var x = mm * s;
      var h = mm % 10 === 0 ? Hh * .72 : mm % 5 === 0 ? Hh * .48 : Hh * .26;
      c.lineWidth = mm % 10 === 0 ? 1.3 : 1;
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke();
      if (mm % 10 === 0 && s > 1.6) {
        c.save(); c.translate(x + 1.5, Hh * .95); c.rotate(-a);
        c.fillStyle = '#6b5210'; c.font = (7.5) + 'px Fredoka, sans-serif';
        c.fillText(String(mm / 10), 0, 0); c.restore();
      }
    }
    // rotate handle
    c.fillStyle = '#2f6fde';
    c.beginPath(); c.arc(L, -Hh / 2, 6, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.font = 'bold 9px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('⟳', L, -Hh / 2 + .5);
    c.restore();
  };

  Board.prototype.setVerts = function () {
    var g = this.geo.set, a = g.ang * Math.PI / 180;
    var ca = Math.cos(a), sa = Math.sin(a);
    var A = [0, 0];
    var b = g.kind === '45-45-90' ? [g.size, 0] : [g.size, 0];
    var cc = g.kind === '45-45-90' ? [0, g.size] : [0, g.size * Math.sqrt(3)];
    function rot(p) { return [g.x + p[0] * ca - p[1] * sa, g.y + p[0] * sa + p[1] * ca]; }
    return [rot(A), rot(b), rot(cc)];
  };

  Board.prototype._drawSet = function (c) {
    var v = this.setVerts(), s = this.view.s;
    var p = v.map(function (q) { return this.toPx(q); }, this);
    c.save();
    c.beginPath(); c.moveTo(p[0][0], p[0][1]); c.lineTo(p[1][0], p[1][1]); c.lineTo(p[2][0], p[2][1]); c.closePath();
    c.fillStyle = 'rgba(150,215,255,.62)';
    c.strokeStyle = '#2b6f9e'; c.lineWidth = 1.6;
    c.fill(); c.stroke();
    // right-angle mark
    var g = this.geo.set, a = g.ang * Math.PI / 180;
    var m = 6 * s;
    var p1 = this.toPx([g.x + Math.cos(a) * m, g.y + Math.sin(a) * m]);
    var p2 = this.toPx([g.x + Math.cos(a) * m - Math.sin(a) * m, g.y + Math.sin(a) * m + Math.cos(a) * m]);
    var p3 = this.toPx([g.x - Math.sin(a) * m, g.y + Math.cos(a) * m]);
    c.beginPath(); c.moveTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]); c.lineTo(p3[0], p3[1]);
    c.strokeStyle = '#2b6f9e'; c.lineWidth = 1.2; c.stroke();
    // rotate handle at centroid
    var cxm = (p[0][0] + p[1][0] + p[2][0]) / 3, cym = (p[0][1] + p[1][1] + p[2][1]) / 3;
    c.fillStyle = '#2f6fde'; c.beginPath(); c.arc(cxm, cym, 6, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.font = 'bold 9px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('⟳', cxm, cym + .5);
    c.restore();
  };

  Board.prototype._drawProt = function (c) {
    var p = this.geo.prot, s = this.view.s;
    var o = this.toPx([p.x, p.y]);
    var R = p.r * s;
    c.save();
    c.translate(o[0], o[1]); c.rotate(p.ang * Math.PI / 180);
    c.beginPath(); c.arc(0, 0, R, Math.PI, 0); c.closePath();
    c.fillStyle = 'rgba(210,235,255,.55)';
    c.strokeStyle = '#2b6f9e'; c.lineWidth = 1.5;
    c.fill(); c.stroke();
    c.strokeStyle = '#3d7ba8';
    for (var d = 0; d <= 180; d++) {
      var a = Math.PI + d * Math.PI / 180;
      var long = d % 10 === 0;
      var len = long ? R * .16 : R * .08;
      c.lineWidth = long ? 1.2 : .8;
      c.beginPath();
      c.moveTo(Math.cos(a) * R, Math.sin(a) * R);
      c.lineTo(Math.cos(a) * (R - len), Math.sin(a) * (R - len));
      c.stroke();
      if (d % 30 === 0 && s > 1.3) {
        c.save();
        c.fillStyle = '#2b5d80'; c.font = (3.6 * s) + 'px Fredoka, sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(String(d), Math.cos(a) * (R - R * .27), Math.sin(a) * (R - R * .27));
        c.restore();
      }
    }
    // centre cross + handle
    c.strokeStyle = '#2f6fde'; c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(-6, 0); c.lineTo(6, 0); c.moveTo(0, -6); c.lineTo(0, 6); c.stroke();
    c.fillStyle = '#2f6fde'; c.beginPath(); c.arc(0, -R * .5, 6, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.font = 'bold 9px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('⟳', 0, -R * .5 + .5);
    c.restore();
  };

  Board.prototype._drawCompassGhost = function (c) {
    var g = this.geo.compass;
    var o = this.toPx(g.center);
    c.save();
    c.strokeStyle = 'rgba(139,92,246,.85)'; c.lineWidth = 1.6; c.setLineDash([5, 4]);
    c.beginPath(); c.arc(o[0], o[1], g.radius * this.view.s, 0, 7); c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#8b5cf6'; c.beginPath(); c.arc(o[0], o[1], 3.2, 0, 7); c.fill();
    c.restore();
  };

  Board.prototype._preview = function (c) {
    var a = this._active;
    if (!a) return;
    if (a.tool === 'line' && a.anchor && a.cur) {
      this._poly(c, [a.anchor, a.cur], a.color, Math.max(1.2, a.width * this.view.s));
      this._dots(c, [a.anchor, a.cur]);
    } else if (a.tool === 'pen' && a.pts && a.pts.length > 1) {
      this._poly(c, a.pts, a.color, Math.max(1.2, a.width * this.view.s));
    } else if (a.tool === 'compass' && a.center && a.cur) {
      var o = this.toPx(a.center);
      c.save(); c.strokeStyle = '#8b5cf6'; c.lineWidth = 1.4; c.setLineDash([4, 4]);
      c.beginPath(); c.arc(o[0], o[1], dist(a.center, a.cur) * this.view.s, 0, 7); c.stroke();
      c.restore();
      this._dots(c, [a.center, a.cur]);
    }
  };

  Board.prototype._dots = function (c, pts) {
    c.save(); c.fillStyle = '#ff8a3d';
    for (var i = 0; i < pts.length; i++) {
      var p = this.toPx(pts[i]);
      c.beginPath(); c.arc(p[0], p[1], 3, 0, 7); c.fill();
    }
    c.restore();
  };

  /* ---------------- snapping ---------------- */
  Board.prototype._segments = function (includeSolution) {
    var segs = [], i, j, st;
    for (i = 0; i < this.strokes.length; i++) {
      st = this.strokes[i];
      for (j = 1; j < st.pts.length; j++) segs.push([st.pts[j - 1], st.pts[j]]);
    }
    if (includeSolution !== false) {
      for (i = 0; i < this.solution.length; i++) {
        var stp = this.solution[i];
        var max = i < this.revealStep ? stp.lines.length : (i === this.revealStep ? this.revealLine + 1 : 0);
        for (j = 0; j < Math.min(max, stp.lines.length); j++) {
          var pts = stp.lines[j].pts;
          for (var k = 1; k < pts.length; k++) segs.push([pts[k - 1], pts[k]]);
        }
      }
    }
    return segs;
  };

  Board.prototype.snap = function (p, opt) {
    opt = opt || {};
    var tol = SNAP_PX / this.view.s;
    var best = null, bestD = tol * tol, tag = 'free';
    var segs = this._segments();

    function consider(q, t) {
      var d = dist2(p, q);
      if (d <= bestD) { bestD = d; best = q; tag = t; }
    }
    // endpoints and intersections
    for (var i = 0; i < segs.length; i++) {
      consider(segs[i][0], 'point'); consider(segs[i][1], 'point');
    }
    if (segs.length < 90) {
      for (var a = 0; a < segs.length; a++) for (var b = a + 1; b < segs.length; b++) {
        var ip = segIntersect(segs[a][0], segs[a][1], segs[b][0], segs[b][1]);
        if (ip && dist2(p, ip) <= tol * tol) consider(ip, 'cross');
      }
    }
    // circle rims of compass arcs already drawn are handled as polyline vertices
    if (!best) {
      var g = this.paper === 'grid' ? GRID : this.paper === 'iso' ? 10 : 5;
      var gx = Math.round(p[0] / g) * g, gy = Math.round(p[1] / g) * g;
      if (dist2(p, [gx, gy]) <= tol * tol) { best = [gx, gy]; tag = 'grid'; }
    }
    var out = best || [round(p[0], 1), round(p[1], 1)];
    if (opt.angleFrom && opt.angle) {
      var dx = out[0] - opt.angleFrom[0], dy = out[1] - opt.angleFrom[1];
      var len = Math.hypot(dx, dy);
      if (len > 0.2) {
        var step = (opt.angle * Math.PI) / 180;
        var ang = Math.round(Math.atan2(dy, dx) / step) * step;
        out = [round(opt.angleFrom[0] + Math.cos(ang) * len, 1), round(opt.angleFrom[1] + Math.sin(ang) * len, 1)];
        tag = 'angle';
      }
    }
    return { p: out, tag: tag };
  };

  /* project a point onto a line (infinite) */
  function project(p, a, b) {
    var vx = b[0] - a[0], vy = b[1] - a[1];
    var L2 = vx * vx + vy * vy;
    if (L2 < 1e-9) return a.slice();
    var t = ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L2;
    return [a[0] + t * vx, a[1] + t * vy];
  }

  Board.prototype._snapToGeo = function (p) {
    var g = this.geo, tol = 20 / this.view.s;
    if (g.ruler.on) {
      var a = g.ruler.ang * Math.PI / 180;
      var A = [g.ruler.x, g.ruler.y];
      var B = [A[0] + Math.cos(a) * g.ruler.len, A[1] + Math.sin(a) * g.ruler.len];
      if (segPointDist(p, A, B) < tol) return project(p, A, B);
    }
    if (g.set.on) {
      var v = this.setVerts();
      var best = null, bd = tol;
      for (var i = 0; i < 3; i++) {
        var P = v[i], Q = v[(i + 1) % 3];
        var d = segPointDist(p, P, Q);
        if (d < bd) { bd = d; best = project(p, P, Q); }
      }
      if (best) return best;
    }
    if (g.prot.on) {
      var c = [g.prot.x, g.prot.y];
      var ang = Math.atan2(p[1] - c[1], p[0] - c[0]);
      var deg = Math.round((ang * 180 / Math.PI - g.prot.ang) / 1) * 1 + g.prot.ang;
      if (dist(p, c) > g.prot.r * 0.35) {
        var rr = Math.min(dist(p, c), g.prot.r);
        return [c[0] + Math.cos(deg * Math.PI / 180) * rr, c[1] + Math.sin(deg * Math.PI / 180) * rr];
      }
      return c;
    }
    return null;
  };

  /* ---------------- interaction ---------------- */
  Board.prototype._pos = function (ev) {
    var r = this.cv.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top];
  };

  Board.prototype._bind = function () {
    var self = this, cv = this.cv;
    cv.addEventListener('pointerdown', function (e) { self._down(e); });
    cv.addEventListener('pointermove', function (e) { self._move(e); });
    cv.addEventListener('pointerup', function (e) { self._up(e); });
    cv.addEventListener('pointercancel', function (e) { self._up(e); });
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    cv.addEventListener('wheel', function (e) {
      if (self.readonly) return;
      e.preventDefault();
      var p = self._pos(e);
      self.zoomAt(p[0], p[1], e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });
  };

  Board.prototype._hitGeo = function (mm) {
    var g = this.geo, tol = 12 / this.view.s;
    if (g.ruler.on) {
      var a = g.ruler.ang * Math.PI / 180;
      var A = [g.ruler.x, g.ruler.y];
      var B = [A[0] + Math.cos(a) * g.ruler.len, A[1] + Math.sin(a) * g.ruler.len];
      var o = this.toPx(B);
      var pp = this.toPx(mm);
      if (Math.hypot(pp[0] - o[0], pp[1] - o[1]) < 12) return 'ruler-rot';
      // the edge itself is for drawing; the body away from the edge moves the ruler
      var dEdge = segPointDist(mm, A, B);
      var inside = segPointDist(mm, [A[0] - Math.sin(a) * 11, A[1] + Math.cos(a) * 11],
        [B[0] - Math.sin(a) * 11, B[1] + Math.cos(a) * 11]) < 9;
      if (dEdge > 3.5 && dEdge < 14 && inside) return 'ruler-body';
    }
    if (g.set.on) {
      var v = this.setVerts();
      var c = [(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3];
      var pc = this.toPx(c), pm = this.toPx(mm);
      if (Math.hypot(pc[0] - pm[0], pc[1] - pm[1]) < 12) return 'set-rot';
      var near = 99;
      for (var i = 0; i < 3; i++) near = Math.min(near, segPointDist(mm, v[i], v[(i + 1) % 3]));
      if (near > 4 && pointInTri(mm, v)) return 'set-body';
    }
    if (g.prot.on) {
      var pcx = this.toPx([g.prot.x, g.prot.y]), pmx = this.toPx(mm);
      var a2 = g.prot.ang * Math.PI / 180;
      var hx = g.prot.x + Math.cos(a2 + Math.PI / 2) * g.prot.r * .5;
      var hy = g.prot.y + Math.sin(a2 + Math.PI / 2) * g.prot.r * .5;
      var hp = this.toPx([hx, hy]);
      if (Math.hypot(hp[0] - pmx[0], hp[1] - pmx[1]) < 14) return 'prot-rot';
      if (Math.hypot(pcx[0] - pmx[0], pcx[1] - pmx[1]) < 7) return 'prot-body';
    }
    return null;
  };

  function pointInTri(p, v) {
    function sign(a, b, c) { return (a[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (a[1] - c[1]); }
    var d1 = sign(p, v[0], v[1]), d2 = sign(p, v[1], v[2]), d3 = sign(p, v[2], v[0]);
    var neg = (d1 < 0) || (d2 < 0) || (d3 < 0);
    var pos = (d1 > 0) || (d2 > 0) || (d3 > 0);
    return !(neg && pos);
  }

  Board.prototype._down = function (e) {
    if (this.readonly) return;
    this.cv.setPointerCapture && this.cv.setPointerCapture(e.pointerId);
    var px = this._pos(e), mm = this.toMm(px[0], px[1]);

    if (e.button === 1 || (e.button === 0 && e.shiftKey && e.altKey)) {
      this._pan = { px: px, ox: this.view.ox, oy: this.view.oy };
      return;
    }
    if (this.locked) { this._hud('Drawing is paused by the teacher'); return; }

    // geometry handle dragging first
    var hit = this._hitGeo(mm);
    if (hit) {
      var g = this.geo;
      if (hit === 'ruler-body') this._drag = { what: 'ruler', start: mm, ox: g.ruler.x, oy: g.ruler.y };
      else if (hit === 'ruler-rot') this._drag = { what: 'ruler-rot', start: mm };
      else if (hit === 'set-body') this._drag = { what: 'set', start: mm, ox: g.set.x, oy: g.set.y };
      else if (hit === 'set-rot') this._drag = { what: 'set-rot', start: mm };
      else if (hit === 'prot-body') this._drag = { what: 'prot', start: mm, ox: g.prot.x, oy: g.prot.y };
      else if (hit === 'prot-rot') this._drag = { what: 'prot-rot', start: mm };
      return;
    }

    if (this.tool === 'erase') {
      this._active = { tool: 'erase' };
      this._eraseAt(mm);
      return;
    }

    if (this.tool === 'text') {
      var label = window.prompt('Text to add (for example FRONT, TOP, 90, 55):', '');
      if (label && label.trim()) {
        var sp0 = this.snap(mm);
        var tx = { id: uid(), tool: 'text', text: label.trim().slice(0, 24), at: sp0.p, size: 5, c: this.color };
        this._commit(tx);
        if (this.onLocal) this.onLocal({ type: 'text', id: tx.id, text: tx.text, at: tx.at, c: tx.c, size: tx.size });
      }
      this.draw();
      return;
    }

    if (this.tool === 'compass') {
      var g2 = this.geo.compass;
      if (!g2.pending) {
        var s0 = this.snap(mm);
        g2.center = s0.p; g2.radius = 0; g2.pending = true;
        this._active = { tool: 'compass', center: s0.p, cur: s0.p };
      } else {
        var r = dist(g2.center, mm);
        if (r < 1.5) { g2.pending = false; this._active = null; this.draw(); return; }
        this._commit({ tool: 'compass', c: this.color, w: this.width, pts: circlePts(g2.center, r) });
        g2.pending = false; g2.radius = 0; this._active = null;
      }
      this.draw();
      return;
    }

    var anchor = this.snap(mm);
    var geoPt = this._snapToGeo(mm);
    if (geoPt && this._geoActive()) anchor = { p: geoPt, tag: 'geo' };
    this._active = {
      tool: this.tool === 'pen' ? 'pen' : 'line',
      anchor: anchor.p, cur: anchor.p,
      pts: this.tool === 'pen' ? [anchor.p] : null,
      color: this.color, width: this.width, shift: e.shiftKey,
      id: uid(), sent: 0
    };
    if (this.onLocal) this.onLocal({ type: 'begin', id: this._active.id, tool: this._active.tool, c: this.color, w: this.width, p: anchor.p });
    this.draw();
  };

  Board.prototype._geoActive = function () {
    var g = this.geo;
    return g.ruler.on || g.set.on || g.prot.on;
  };

  Board.prototype._move = function (e) {
    if (this.readonly) return;
    var px = this._pos(e), mm = this.toMm(px[0], px[1]);

    if (this._pan) {
      this.view.ox = this._pan.ox + (px[0] - this._pan.px[0]);
      this.view.oy = this._pan.oy + (px[1] - this._pan.px[1]);
      this.draw(); return;
    }
    if (this._drag) {
      var d = this._drag, g = this.geo;
      if (d.what === 'ruler') { g.ruler.x = round(d.ox + mm[0] - d.start[0], 1); g.ruler.y = round(d.oy + mm[1] - d.start[1], 1); }
      if (d.what === 'set') { g.set.x = round(d.ox + mm[0] - d.start[0], 1); g.set.y = round(d.oy + mm[1] - d.start[1], 1); }
      if (d.what === 'prot') { g.prot.x = round(d.ox + mm[0] - d.start[0], 1); g.prot.y = round(d.oy + mm[1] - d.start[1], 1); }
      if (d.what === 'ruler-rot') {
        var a = Math.atan2(mm[1] - g.ruler.y, mm[0] - g.ruler.x) * 180 / Math.PI;
        g.ruler.ang = e.shiftKey ? Math.round(a / 15) * 15 : Math.round(a);
      }
      if (d.what === 'set-rot') {
        var a2 = Math.atan2(mm[1] - g.set.y, mm[0] - g.set.x) * 180 / Math.PI;
        g.set.ang = e.shiftKey ? Math.round(a2 / 15) * 15 : Math.round(a2);
      }
      if (d.what === 'prot-rot') {
        var a3 = Math.atan2(mm[1] - g.prot.y, mm[0] - g.prot.x) * 180 / Math.PI + 90;
        g.prot.ang = e.shiftKey ? Math.round(a3 / 15) * 15 : Math.round(a3);
      }
      this.draw(); return;
    }
    if (this._active && this._active.tool === 'erase') { this._eraseAt(mm); return; }

    var a = this._active;
    if (!a) return;

    if (a.tool === 'pen') {
      var last = a.pts[a.pts.length - 1];
      if (dist(last, mm) > 0.35) {
        var sp = this.snap(mm);
        a.pts.push(sp.p);
        this._hud('Free hand');
        if (this.onLocal && a.pts.length - 1 > a.sent) {
          this.onLocal({ type: 'pts', id: a.id, p: a.pts.slice(a.sent + 1) });
          a.sent = a.pts.length - 1;
        }
      }
      this.draw(); return;
    }
    if (a.tool === 'line') {
      var pt;
      var geo = this._snapToGeo(mm);
      if (geo) pt = geo;
      else {
        var sn = this.snap(mm, { angleFrom: a.anchor, angle: e.shiftKey ? 15 : 0 });
        pt = sn.p;
        // angle snap even without shift when close to 15 degree steps? no, keep free
      }
      a.cur = pt;
      if (this.onLocal) this.onLocal({ type: 'line', id: a.id, a: a.anchor, b: pt });
      var len = dist(a.anchor, pt);
      var ang = Math.atan2(pt[1] - a.anchor[1], pt[0] - a.anchor[0]) * 180 / Math.PI;
      if (ang < 0) ang += 360;
      this._hud(len.toFixed(1) + ' mm  ·  ' + ang.toFixed(1) + '°');
      this.draw(); return;
    }
    if (a.tool === 'compass') {
      a.cur = mm;
      var r = dist(a.center, mm);
      var snapped = this.snap(mm);
      if (snapped.tag !== 'free') r = dist(a.center, snapped.p);
      this.geo.compass.radius = r;
      this._hud('Radius ' + r.toFixed(1) + ' mm');
      this.draw(); return;
    }
  };

  Board.prototype._up = function (e) {
    if (this.readonly) return;
    if (this._pan) { this._pan = null; return; }
    if (this._drag) { this._drag = null; return; }
    var a = this._active;
    this._active = null;
    if (!a) { this.draw(); return; }
    if (a.tool === 'erase') { this.draw(); return; }
    if (a.tool === 'pen') {
      if (a.pts.length > 1) this._commit({ id: a.id, tool: 'pen', c: a.color, w: a.width, pts: a.pts });
    } else if (a.tool === 'line') {
      if (dist(a.anchor, a.cur) > 0.8) this._commit({ id: a.id, tool: 'line', c: a.color, w: a.width, pts: [a.anchor, a.cur] });
    } else if (a.tool === 'compass') {
      if (a.center) { this.geo.compass.center = a.center; this.geo.compass.pending = true; }
    }
    this.draw();
  };

  function circlePts(c, r, n) {
    n = n || Math.max(48, Math.round(r * 3));
    var out = [];
    for (var i = 0; i <= n; i++) {
      var t = (i / n) * Math.PI * 2;
      out.push([round(c[0] + Math.cos(t) * r, 2), round(c[1] + Math.sin(t) * r, 2)]);
    }
    return out;
  }

  Board.prototype._commit = function (stroke) {
    stroke.id = stroke.id || uid();
    this.undoStack.push(this.strokes.slice());
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack.length = 0;
    this.strokes.push(stroke);
    this.draw();
    if (this.onChange) this.onChange(stroke);
    if (this.onCommit) this.onCommit(stroke);
  };

  Board.prototype._eraseAt = function (mm) {
    var tol = 6 / this.view.s;
    for (var i = this.strokes.length - 1; i >= 0; i--) {
      var st = this.strokes[i];
      var hit = false;
      if (st.tool === 'text') {
        hit = Math.abs(st.at[1] - mm[1]) < 6 && mm[0] > st.at[0] - 4 && mm[0] < st.at[0] + st.text.length * (st.size || 5) * 0.7;
      } else if (st.pts.length === 1) hit = dist(st.pts[0], mm) < tol;
      else for (var j = 1; j < st.pts.length; j++) {
        if (segPointDist(mm, st.pts[j - 1], st.pts[j]) < tol) { hit = true; break; }
      }
      if (hit) {
        this.undoStack.push(this.strokes.slice());
        this.strokes.splice(i, 1);
        this.redoStack.length = 0;
        this.draw();
        if (this.onChange) this.onChange(null);
        return;
      }
    }
  };

  Board.prototype._hud = function (txt) {
    if (this.onHud) this.onHud(txt);
  };

  /* ---------------- public API ---------------- */
  Board.prototype.setTool = function (t) {
    this.tool = t;
    var g = this.geo;
    g.ruler.on = (t === 'ruler');
    g.set.on = (t === 'setsquare');
    g.prot.on = (t === 'protractor');
    if (t !== 'compass') { g.compass.pending = false; }
    this.draw();
  };
  Board.prototype.setColor = function (c) { this.color = c; };
  Board.prototype.setWidth = function (w) { this.width = w; };
  Board.prototype.setPaper = function (p, sheet) {
    this.paper = p || 'grid';
    if (sheet) this.sheet = sheet;
    this.draw();
  };
  Board.prototype.setLocked = function (v) { this.locked = !!v; };
  Board.prototype.undo = function () {
    if (!this.undoStack.length) return;
    this.redoStack.push(this.strokes.slice());
    this.strokes = this.undoStack.pop();
    this.draw(); if (this.onChange) this.onChange(null);
  };
  Board.prototype.redo = function () {
    if (!this.redoStack.length) return;
    this.undoStack.push(this.strokes.slice());
    this.strokes = this.redoStack.pop();
    this.draw(); if (this.onChange) this.onChange(null);
  };
  Board.prototype.clear = function () {
    if (!this.strokes.length) return;
    this.undoStack.push(this.strokes.slice());
    this.strokes = [];
    this.draw(); if (this.onChange) this.onChange(null);
  };
  Board.prototype.getStrokes = function () { return this.strokes; };
  Board.prototype._find = function (id) {
    for (var i = this.strokes.length - 1; i >= 0; i--) if (this.strokes[i].id === id) return this.strokes[i];
    return null;
  };
  Board.prototype.remoteBegin = function (id, tool, c, w, p) {
    if (this._find(id)) return;
    this.strokes.push({ id: id, tool: tool, c: c, w: w, pts: [p], remote: true });
    this.draw();
  };
  Board.prototype.remotePts = function (id, pts) {
    var st = this._find(id);
    if (!st || !pts || !pts.length) return;
    for (var i = 0; i < pts.length; i++) st.pts.push(pts[i]);
    this.draw();
  };
  Board.prototype.remoteLine = function (id, a, b) {
    var st = this._find(id);
    if (!st) { this.strokes.push({ id: id, tool: 'line', c: '#2f6fde', w: 0.5, pts: [a, b], remote: true }); }
    else { st.pts = [a, b]; }
    this.draw();
  };
  Board.prototype.remoteText = function (id, text, at, c, size) {
    if (this._find(id)) return;
    this.strokes.push({ id: id, tool: 'text', text: text, at: at, c: c, size: size || 5, remote: true });
    this.draw();
  };
  Board.prototype.remoteEnd = function () { this.draw(); };
  Board.prototype.remoteUndo = function () {
    for (var i = this.strokes.length - 1; i >= 0; i--) {
      if (this.strokes[i].remote) { this.strokes.splice(i, 1); break; }
    }
    this.draw();
  };
  Board.prototype.remoteClear = function () {
    this.strokes = this.strokes.filter(function (s) { return !s.remote; });
    this.draw();
  };
  Board.prototype.setStrokes = function (s) { this.strokes = s || []; this.draw(); };
  Board.prototype.setSolution = function (steps) {
    this.solution = steps || [];
    this.revealStep = -1; this.revealLine = -1; this.highlight = null;
    this.draw();
  };
  Board.prototype.setReveal = function (step, line, highlight) {
    this.revealStep = step; this.revealLine = line;
    this.highlight = highlight || null;
    this.draw();
  };
  Board.prototype.setGeoOption = function (k, v) {
    if (k === 'setKind') this.geo.set.kind = v;
    if (k === 'rulerLen') this.geo.ruler.len = v;
    if (k === 'protR') this.geo.prot.r = v;
    this.draw();
  };
  Board.prototype.thumbnail = function (w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    var pad = 4;
    var s = Math.min((w - pad * 2) / SHEET.W, (h - pad * 2) / SHEET.H);
    var ox = (w - SHEET.W * s) / 2, oy = (h - SHEET.H * s) / 2;
    function P(p) { return [p[0] * s + ox, p[1] * s + oy]; }
    // faint grid
    if (this.paper === 'grid' || this.paper === 'iso') {
      g.strokeStyle = '#eef2fa'; g.lineWidth = .5;
      for (var x = 0; x < SHEET.W; x += 10) { var a = P([x, 0]), b = P([x, SHEET.H]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      for (var y = 0; y < SHEET.H; y += 10) { var a2 = P([0, y]), b2 = P([SHEET.W, y]); g.beginPath(); g.moveTo(a2[0], a2[1]); g.lineTo(b2[0], b2[1]); g.stroke(); }
    }
    g.strokeStyle = '#c9d4ea'; g.lineWidth = 1; g.strokeRect(ox, oy, SHEET.W * s, SHEET.H * s);
    // solution ghost
    for (var i = 0; i < this.solution.length; i++) {
      var st = this.solution[i];
      var max = i < this.revealStep ? st.lines.length : (i === this.revealStep ? this.revealLine + 1 : 0);
      for (var j = 0; j < Math.min(max, st.lines.length); j++) {
        var pts = st.lines[j].pts; if (pts.length < 2) continue;
        g.strokeStyle = 'rgba(91,141,239,.45)'; g.lineWidth = 1;
        g.beginPath(); var q = P(pts[0]); g.moveTo(q[0], q[1]);
        for (var k = 1; k < pts.length; k++) { var q2 = P(pts[k]); g.lineTo(q2[0], q2[1]); }
        g.stroke();
      }
    }
    for (var si = 0; si < this.strokes.length; si++) {
      var s2 = this.strokes[si];
      if (s2.tool === 'text') {
        var tp2 = P(s2.at);
        g.fillStyle = s2.c || '#22304f';
        g.font = '600 ' + Math.max(6, (s2.size || 5) * s) + 'px Fredoka, sans-serif';
        g.fillText(s2.text, tp2[0], tp2[1]);
        continue;
      }
      if (!s2.pts || s2.pts.length < 2) continue;
      g.strokeStyle = s2.c || '#22304f';
      g.lineWidth = Math.max(1, (s2.w || .5) * s * 1.6);
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); var r0 = P(s2.pts[0]); g.moveTo(r0[0], r0[1]);
      for (var m = 1; m < s2.pts.length; m++) { var r1 = P(s2.pts[m]); g.lineTo(r1[0], r1[1]); }
      g.stroke();
    }
    return c.toDataURL('image/jpeg', 0.62);
  };
  Board.prototype.renderStrokesInto = function (canvas, strokes, w, h) {
    var g = canvas.getContext('2d');
    canvas.width = w; canvas.height = h;
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    var pad = 6, s = Math.min((w - pad * 2) / SHEET.W, (h - pad * 2) / SHEET.H);
    var ox = (w - SHEET.W * s) / 2, oy = (h - SHEET.H * s) / 2;
    function P(p) { return [p[0] * s + ox, p[1] * s + oy]; }
    g.strokeStyle = '#dfe6f3'; g.lineWidth = 1; g.strokeRect(ox, oy, SHEET.W * s, SHEET.H * s);
    (strokes || []).forEach(function (st) {
      if (!st.pts || st.pts.length < 2) return;
      g.strokeStyle = st.c || '#22304f';
      g.lineWidth = Math.max(1, (st.w || .5) * s * 1.6);
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); var r0 = P(st.pts[0]); g.moveTo(r0[0], r0[1]);
      for (var m = 1; m < st.pts.length; m++) { var r1 = P(st.pts[m]); g.lineTo(r1[0], r1[1]); }
      g.stroke();
    });
  };

  global.TD = { Board: Board, SHEET: SHEET, circlePts: circlePts, project: project };
})(window);
