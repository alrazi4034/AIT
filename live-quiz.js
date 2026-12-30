/* ==========================================================================
   live-quiz.js  ·  Technical Drawing question bank + SVG figures
   Grades 5-8. Every question has 4 options and one correct index.
   ========================================================================== */
(function () {
  'use strict';
  var C = 0.8660254, K = 0.5;

  /* ---------------- tiny svg helpers ---------------- */
  function svg(w, h, body) {
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" ' +
      'xmlns="http://www.w3.org/2000/svg" font-family="Fredoka,system-ui,sans-serif">' + body + '</svg>';
  }
  function txt(x, y, s, size, color, anchor) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + (size || 11) + '" fill="' + (color || '#5a6683') +
      '" text-anchor="' + (anchor || 'middle') + '">' + s + '</text>';
  }
  function line(a, b, w, color, dash) {
    return '<line x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '" stroke="' + (color || '#22304f') +
      '" stroke-width="' + (w || 1.4) + '" stroke-linecap="round"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
  }

  /* ---------------- isometric wire ---------------- */
  function isoWire(hm, s, ox, oy) {
    var n = hm.length, out = [], seen = {};
    function P(x, y, z) { return [+(ox + (x - y) * C * s).toFixed(1), +(oy + (x + y) * K * s - z * s).toFixed(1)]; }
    function add(a, b) {
      var k1 = a.join(','), k2 = b.join(','), key = k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1;
      if (seen[key]) return; seen[key] = 1; out.push([a, b]);
    }
    function h(x, y) { return (x < 0 || y < 0 || x >= n || y >= n) ? 0 : hm[x][y]; }
    for (var x = 0; x < n; x++) for (var y = 0; y < n; y++) for (var z = 0; z < hm[x][y]; z++) {
      if (z === hm[x][y] - 1) {
        add(P(x, y, z + 1), P(x + 1, y, z + 1)); add(P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1));
        add(P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)); add(P(x, y + 1, z + 1), P(x, y, z + 1));
      }
      if (h(x + 1, y) <= z) {
        add(P(x + 1, y, z), P(x + 1, y + 1, z)); add(P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1));
        add(P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1)); add(P(x + 1, y, z + 1), P(x + 1, y, z));
      }
      if (h(x, y + 1) <= z) {
        add(P(x, y + 1, z), P(x + 1, y + 1, z)); add(P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1));
        add(P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)); add(P(x, y + 1, z + 1), P(x, y + 1, z));
      }
    }
    return out;
  }
  function figIso(hm, s, pad) {
    s = s || 24; pad = pad || 10;
    var n = hm.length, maxH = 1;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) maxH = Math.max(maxH, hm[i][j]);
    var w = Math.round((n + n) * C * s + pad * 2), h = Math.round((n + n) * K * s + maxH * s + pad * 2);
    var segs = isoWire(hm, s, pad + n * C * s, pad + maxH * s);
    var body = segs.map(function (e) { return line(e[0], e[1], 1.5); }).join('');
    return svg(w, h, body);
  }

  /* ---------------- orthographic views ---------------- */
  function cellsOf(hm) {
    var n = hm.length, maxH = 0;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) maxH = Math.max(maxH, hm[i][j]);
    var front = [], top = [], side = [];
    for (var hh = maxH - 1; hh >= 0; hh--) {
      var row = [];
      for (var x = 0; x < n; x++) { var m = 0; for (var y = 0; y < n; y++) m = Math.max(m, hm[x][y]); row.push(m > hh ? 1 : 0); }
      front.push(row);
    }
    for (var y2 = 0; y2 < n; y2++) { var r2 = []; for (var x2 = 0; x2 < n; x2++) r2.push(hm[x2][y2] > 0 ? 1 : 0); top.push(r2); }
    for (var h2 = maxH - 1; h2 >= 0; h2--) {
      var r3 = [];
      for (var y3 = n - 1; y3 >= 0; y3--) { var m3 = 0; for (var x3 = 0; x3 < n; x3++) m3 = Math.max(m3, hm[x3][y3]); r3.push(m3 > h2 ? 1 : 0); }
      side.push(r3);
    }
    return { front: trimv(front), top: trimv(top), side: trimv(side) };
  }
  function trimv(v) {
    var rows = v.length, cols = v[0].length;
    var r0 = 0, r1 = rows - 1, c0 = 0, c1 = cols - 1;
    function rowEmpty(r) { for (var c = 0; c < cols; c++) if (v[r][c]) return false; return true; }
    function colEmpty(c) { for (var r = 0; r < rows; r++) if (v[r][c]) return false; return true; }
    while (r0 < r1 && rowEmpty(r0)) r0++;
    while (r1 > r0 && rowEmpty(r1)) r1--;
    while (c0 < c1 && colEmpty(c0)) c0++;
    while (c1 > c0 && colEmpty(c1)) c1--;
    var out = [];
    for (var r = r0; r <= r1; r++) out.push(v[r].slice(c0, c1 + 1));
    return out;
  }
  function gridSvg(v, x, y, cell) {
    var s = '';
    for (var r = 0; r < v.length; r++) for (var c = 0; c < v[0].length; c++) {
      if (!v[r][c]) continue;
      s += '<rect x="' + (x + c * cell) + '" y="' + (y + r * cell) + '" width="' + cell + '" height="' + cell +
        '" fill="#eaf1ff" stroke="#22304f" stroke-width="1.4"/>';
    }
    return s;
  }
  function figViews(hm, cell, labels) {
    cell = cell || 20;
    var v = cellsOf(hm);
    var fw = v.front[0].length * cell, fh = v.front.length * cell;
    var tw = v.top[0].length * cell, th = v.top.length * cell;
    var sw = v.side[0].length * cell, sh = v.side.length * cell;
    var W = fw + tw + sw + 40, H = Math.max(fh + 34, th + 34, sh + 34) + 14;
    var body = '';
    body += gridSvg(v.front, 6, 14, cell) + txt(6 + fw / 2, 10, 'FRONT', 10);
    body += gridSvg(v.top, 6 + fw + 14, 14, cell) + txt(6 + fw + 14 + tw / 2, 10, 'TOP', 10);
    body += gridSvg(v.side, 6 + fw + tw + 28, 14, cell) + txt(6 + fw + tw + 28 + sw / 2, 10, 'SIDE', 10);
    return svg(W, H, body);
  }

  /* ---------------- other figures ---------------- */
  function figAngle(deg) {
    var w = 210, h = 130, cx = 105, cy = 108, R = 84;
    var body = '';
    body += '<path d="M' + (cx - R) + ' ' + cy + ' A' + R + ' ' + R + ' 0 0 1 ' + (cx + R) + ' ' + cy + ' Z" fill="#eef4ff" stroke="#8fb2ff" stroke-width="1.4"/>';
    for (var d = 0; d <= 180; d += 5) {
      var a = Math.PI + d * Math.PI / 180, long = d % 10 === 0;
      var len = long ? 13 : 7;
      body += line([cx + Math.cos(a) * R, cy + Math.sin(a) * R], [cx + Math.cos(a) * (R - len), cy + Math.sin(a) * (R - len)], long ? 1.2 : .7, '#5a7bb5');
      if (d % 30 === 0) body += txt(cx + Math.cos(a) * (R - 24), cy + Math.sin(a) * (R - 24) + 3, String(d), 10, '#3d5a8a');
    }
    var ra = Math.PI + deg * Math.PI / 180;
    body += line([cx, cy], [cx + Math.cos(ra) * R, cy + Math.sin(ra) * R], 2.2, '#ef4d68');
    body += '<circle cx="' + cx + '" cy="' + cy + '" r="3" fill="#22304f"/>';
    body += line([cx, cy], [cx + R, cy], 1.4, '#22304f');
    return svg(w, h, body);
  }
  function figTool(kind) {
    var w = 150, h = 110, b = '';
    if (kind === 'ruler') {
      b += '<rect x="15" y="35" width="120" height="34" fill="#ffe9b8" stroke="#c99a2e" stroke-width="1.6"/>';
      for (var i = 0; i <= 12; i++) b += line([15 + i * 10, 35], [15 + i * 10, 35 + (i % 5 === 0 ? 16 : 9)], 1, '#8a6a1c');
    } else if (kind === 'setsquare') {
      b += '<path d="M20 90 L20 30 L120 90 Z" fill="#d6ecff" stroke="#2b6f9e" stroke-width="1.8"/>';
      b += '<path d="M20 78 L32 78 L32 90" fill="none" stroke="#2b6f9e" stroke-width="1.2"/>';
    } else if (kind === 'protractor') {
      b += '<path d="M20 85 A55 55 0 0 1 130 85 Z" fill="#e2f1ff" stroke="#2b6f9e" stroke-width="1.8"/>';
      for (var d = 0; d <= 180; d += 15) {
        var a = Math.PI + d * Math.PI / 180;
        b += line([75 + Math.cos(a) * 55, 85 + Math.sin(a) * 55], [75 + Math.cos(a) * 45, 85 + Math.sin(a) * 45], 1, '#5a7bb5');
      }
      b += '<circle cx="75" cy="85" r="3" fill="#22304f"/>';
    } else if (kind === 'compass') {
      b += line([75, 18], [45, 88], 3, '#8b5cf6') + line([75, 18], [105, 88], 3, '#8b5cf6');
      b += '<circle cx="75" cy="18" r="6" fill="#8b5cf6"/>';
      b += '<circle cx="75" cy="60" r="34" fill="none" stroke="#8b5cf6" stroke-width="1.4" stroke-dasharray="4 3"/>';
    }
    return svg(w, h, b);
  }
  function figLines() {
    var w = 220, h = 120, b = '';
    var rows = [
      { y: 24, dash: '', w: 3, lab: 'A' },
      { y: 52, dash: '9 5', w: 1.4, lab: 'B' },
      { y: 80, dash: '12 4 2 4', w: 1.4, lab: 'C' },
      { y: 104, dash: '', w: 1, lab: 'D' }
    ];
    rows.forEach(function (r) {
      b += line([34, r.y], [176, r.y], r.w, '#22304f', r.dash);
      b += txt(20, r.y + 4, r.lab, 12, '#2f6fde');
    });
    return svg(w, h, b);
  }
  function figPoly(n, r) {
    r = r || 46;
    var w = 130, h = 130, cx = 65, cy = 65, pts = [];
    for (var i = 0; i < n; i++) {
      var a = -Math.PI / 2 + i * 2 * Math.PI / n;
      pts.push([+(cx + Math.cos(a) * r).toFixed(1), +(cy + Math.sin(a) * r).toFixed(1)]);
    }
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0] + ' ' + p[1]; }).join(' ') + ' Z';
    var b = '<path d="' + d + '" fill="#eef4ff" stroke="#22304f" stroke-width="1.8"/>';
    pts.forEach(function (p) { b += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.6" fill="#ef4d68"/>'; });
    return svg(w, h, b);
  }
  function figEllipse() {
    var s = 30, ox = 70, oy = 100, b = '';
    function P(x, y, z) { return [ox + (x - y) * C * s, oy + (x + y) * K * s - z * s]; }
    var p1 = P(0, 0, 0), p2 = P(1, 0, 0), p3 = P(1, 1, 0), p4 = P(0, 1, 0);
    b += '<path d="M' + p1.join(' ') + ' L' + p2.join(' ') + ' L' + p3.join(' ') + ' L' + p4.join(' ') + ' Z" fill="#f4f8ff" stroke="#8fb2ff" stroke-width="1.4"/>';
    var cx = (p1[0] + p3[0]) / 2, cy = (p1[1] + p3[1]) / 2;
    var rx = 26, ry = 15;
    b += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" transform="rotate(-30 ' + cx + ' ' + cy + ')" fill="none" stroke="#ef4d68" stroke-width="2"/>';
    return svg(140, 120, b);
  }
  function figAxes() {
    var b = '', ox = 80, oy = 100, L = 56;
    b += line([ox, oy], [ox, oy - L], 2, '#22304f');
    b += line([ox, oy], [ox + L * C, oy + L * K], 2, '#22304f');
    b += line([ox, oy], [ox - L * C, oy + L * K], 2, '#22304f');
    b += txt(ox, oy - L - 6, 'HEIGHT', 10);
    b += txt(ox + L * C + 18, oy + L * K + 6, 'X', 11);
    b += txt(ox - L * C - 14, oy + L * K + 6, 'Y', 11);
    return svg(160, 130, b);
  }
  function figGrid(which) {
    var b = '', s = 12, n = 6, ox = 20, oy = 14;
    if (which === 'grid') {
      for (var i = 0; i <= n; i++) {
        b += line([ox, oy + i * s], [ox + n * s, oy + i * s], .8, '#9fb6dd');
        b += line([ox + i * s, oy], [ox + i * s, oy + n * s], .8, '#9fb6dd');
      }
    } else if (which === 'iso') {
      for (var k = -8; k <= 8; k++) {
        b += line([ox - 20, oy + 36 + k * 10], [ox + 92, oy + 36 + k * 10 - 52], .8, '#9fb6dd');
        b += line([ox - 20, oy + 36 + k * 10], [ox + 92, oy + 36 + k * 10 + 52], .8, '#9fb6dd');
      }
    } else {
      b += '<rect x="' + ox + '" y="' + oy + '" width="' + (n * s) + '" height="' + (n * s) + '" fill="#fff" stroke="#c9d6ee"/>';
    }
    return svg(120, 100, b);
  }
  function figDim() {
    var b = '';
    b += '<rect x="30" y="22" width="100" height="52" fill="none" stroke="#22304f" stroke-width="2"/>';
    b += line([30, 80], [30, 94], .9, '#5a7bb5') + line([130, 80], [130, 94], .9, '#5a7bb5');
    b += line([30, 88], [130, 88], 1.1, '#ef4d68');
    b += line([30, 88], [40, 84], 1.1, '#ef4d68') + line([30, 88], [40, 92], 1.1, '#ef4d68');
    b += line([130, 88], [120, 84], 1.1, '#ef4d68') + line([130, 88], [120, 92], 1.1, '#ef4d68');
    b += txt(80, 84, '90', 12, '#c0304a');
    return svg(170, 104, b);
  }
  function figHatch() {
    var b = '<path d="M20 90 L20 30 L120 90 Z" fill="#fff" stroke="#22304f" stroke-width="1.8"/>';
    for (var i = 1; i < 9; i++) b += line([20, 30 + i * 7], [20 + i * 7, 90], .9, '#5a7bb5');
    return svg(150, 105, b);
  }

  /* ---------------- the bank ---------------- */
  var Q = [];
  function q(g, t, text, opts, a, fig) { Q.push({ g: g, t: t, q: text, o: opts, a: a, f: fig || null }); }

  /* ---- grade 5 ---- */
  q(5, 'tools', 'Which tool do you use to draw a straight line of an exact length?', ['The ruler', 'The compass', 'The protractor', 'Your finger'], 0, figTool('ruler'));
  q(5, 'tools', 'Which tool draws a circle of an exact radius?', ['The set square', 'The compass', 'The ruler', 'The eraser'], 1, figTool('compass'));
  q(5, 'tools', 'Which tool is used to measure and mark angles?', ['The compass', 'The ruler', 'The protractor', 'The set square'], 2, figTool('protractor'));
  q(5, 'tools', 'Which tool gives you a perfect 90° corner?', ['The set square', 'The compass', 'The protractor', 'The ruler'], 0, figTool('setsquare'));
  q(5, 'angles', 'What angle does the red ray show?', ['30°', '45°', '60°', '90°'], 1, figAngle(45));
  q(5, 'angles', 'What angle does the red ray show?', ['45°', '60°', '90°', '120°'], 2, figAngle(90));
  q(5, 'angles', 'What angle does the red ray show?', ['30°', '60°', '120°', '150°'], 2, figAngle(120));
  q(5, 'angles', 'A right angle is exactly…', ['30°', '45°', '60°', '90°'], 3, null);
  q(5, 'lines', 'Which line is drawn thick and continuous?', ['A', 'B', 'C', 'D'], 0, figLines());
  q(5, 'lines', 'Which line is a hidden edge line?', ['A', 'B', 'C', 'D'], 1, figLines());
  q(5, 'lines', 'Which line is the centre line (chain line)?', ['A', 'B', 'C', 'D'], 2, figLines());
  q(5, 'sheet', 'On an A4 drawing sheet, the frame is usually drawn…', ['On the edge of the paper', '10 mm inside the paper edge', 'In the middle', 'Only on the right'], 1, null);
  q(5, 'sheet', 'Which paper is best for an isometric drawing?', ['Plain paper', 'Isometric paper with 30° lines', 'Squared paper with 90° lines only', 'Lined writing paper'], 1, figGrid('iso'));
  q(5, 'iso', 'How many cubes make this shape?', ['2', '3', '4', '5'], 0, figIso([[1, 1, 0], [0, 0, 0], [0, 0, 0]]));
  q(5, 'iso', 'How many cubes make this shape?', ['2', '3', '4', '6'], 2, figIso([[1, 1, 0], [1, 0, 0], [0, 0, 0]]));
  q(5, 'iso', 'In an isometric drawing, vertical edges stay…', ['Vertical', 'At 30°', 'At 45°', 'Horizontal'], 0, figAxes());
  q(5, 'iso', 'The two other isometric axes are drawn at…', ['15°', '30° to the horizontal', '45°', '90°'], 1, figAxes());
  q(5, 'iso', 'Which line type do you use for the outline of a shape?', ['Thin continuous', 'Thick continuous', 'Dashed', 'Chain'], 1, null);
  q(5, 'sheet', 'The title block on a drawing sheet holds…', ['The drawing itself', 'Name, class, title and scale', 'Only the date', 'The teacher signature only'], 1, null);
  q(5, 'measure', 'A line is 45 mm long. In centimetres it is…', ['0.45 cm', '4.5 cm', '45 cm', '450 cm'], 1, null);

  /* ---- grade 6 ---- */
  q(6, 'iso', 'How many cubes make this shape?', ['3', '4', '5', '6'], 1, figIso([[2, 1, 0], [1, 0, 0], [0, 0, 0]]));
  q(6, 'iso', 'How many cubes make this shape?', ['4', '5', '6', '7'], 1, figIso([[2, 1, 0], [1, 1, 0], [0, 0, 0]]));
  q(6, 'views', 'Which view shows the object seen from above?', ['Front view', 'Top view', 'Side view', 'Isometric view'], 1, figViews([[1, 1, 0], [2, 0, 0], [0, 0, 0]]));
  q(6, 'views', 'How many squares does the FRONT view show?', ['1', '2', '3', '4'], 2, figViews([[1, 1, 0], [2, 0, 0], [0, 0, 0]]));
  q(6, 'views', 'How many squares does the TOP view show?', ['1', '2', '3', '4'], 2, figViews([[1, 1, 0], [2, 0, 0], [0, 0, 0]]));
  q(6, 'views', 'In third angle projection the top view is placed…', ['Below the front view', 'Above the front view', 'To the right', 'On another sheet'], 1, null);
  q(6, 'views', 'In first angle projection the top view is placed…', ['Above the front view', 'Below the front view', 'To the left', 'In the title block'], 1, null);
  q(6, 'views', 'Which view is placed to the right of the front view?', ['Top view', 'Side view', 'Bottom view', 'Title block'], 1, null);
  q(6, 'iso', 'On isometric paper, a cube face looks like…', ['A square', 'A rhombus (diamond)', 'A circle', 'A triangle'], 1, figIso([[1, 0, 0], [0, 0, 0], [0, 0, 0]]));
  q(6, 'iso', 'How many visible faces does a single isometric cube have?', ['1', '2', '3', '6'], 2, figIso([[1, 0, 0], [0, 0, 0], [0, 0, 0]]));
  q(6, 'iso', 'How many corners of a cube can you see in an isometric drawing?', ['5', '6', '7', '8'], 2, null);
  q(6, 'lines', 'Hidden edges are drawn with…', ['Thick continuous lines', 'Dashed lines', 'Chain lines', 'No line at all'], 1, figLines());
  q(6, 'lines', 'Centre lines are drawn with…', ['A chain line (long-short-long)', 'A thick continuous line', 'A dotted line only', 'A dashed line'], 0, figLines());
  q(6, 'angles', 'An equilateral triangle has angles of…', ['30°', '45°', '60°', '90°'], 2, figPoly(3));
  q(6, 'angles', 'A square has angles of…', ['45°', '60°', '90°', '120°'], 2, figPoly(4));
  q(6, 'poly', 'How many sides does this polygon have?', ['5', '6', '7', '8'], 1, figPoly(6));
  q(6, 'poly', 'How many sides does this polygon have?', ['5', '6', '7', '8'], 3, figPoly(8));
  q(6, 'poly', 'How many sides does this polygon have?', ['3', '4', '5', '6'], 2, figPoly(5));
  q(6, 'tools', 'Which tool would you use to draw a 45° line?', ['The compass', 'The set square', 'The protractor only', 'The eraser'], 1, figTool('setsquare'));
  q(6, 'measure', 'The compass is set to 25 mm. The circle diameter is…', ['12.5 mm', '25 mm', '50 mm', '100 mm'], 2, null);
  q(6, 'iso', 'A stack is 2 cubes high and 1 cube wide. Its front view is…', ['1 square', '2 squares on top of each other', '2 squares side by side', '3 squares'], 1, figIso([[2, 0, 0], [0, 0, 0], [0, 0, 0]]));
  q(6, 'sheet', 'Which line weight do you use for the drawing outline?', ['0.25 mm', '0.5 mm', '0.7 mm or thicker', 'Any weight'], 2, null);

  /* ---- grade 7 ---- */
  q(7, 'views', 'Look at the three views. How many cubes is the solid made of?', ['2', '3', '4', '5'], 2, figViews([[1, 1, 0], [2, 0, 0], [0, 0, 0]]));
  q(7, 'views', 'The front view is 2 squares wide and 2 high. Which solid fits?', ['A flat 2x2 plate', 'An L-shape of 4 cubes', 'A single cube', 'A tower of 4'], 1, figViews([[1, 1, 0], [2, 0, 0], [0, 0, 0]]));
  q(7, 'iso', 'In isometric drawing, a circle becomes…', ['A smaller circle', 'An ellipse', 'A square', 'A triangle'], 1, figEllipse());
  q(7, 'iso', 'The isometric view of a cylinder shows…', ['Two circles', 'A rectangle only', 'An ellipse on top and two vertical sides', 'Three ellipses'], 2, figEllipse());
  q(7, 'poly', 'A regular hexagon is built with the compass using a radius equal to…', ['Half the side', 'The side length', 'Twice the side', 'The diagonal'], 1, figPoly(6));
  q(7, 'poly', 'To step around a circle and mark 6 equal points, the compass radius must be…', ['The circle radius', 'The diameter', 'Half the radius', 'Any radius'], 0, figPoly(6));
  q(7, 'angles', 'The interior angle of a regular hexagon is…', ['60°', '90°', '108°', '120°'], 3, figPoly(6));
  q(7, 'angles', 'The interior angle of a regular octagon is…', ['120°', '135°', '140°', '150°'], 1, figPoly(8));
  q(7, 'angles', 'To mark the corners of an octagon on a circle you mark every…', ['30°', '45°', '60°', '90°'], 1, figPoly(8));
  q(7, 'angles', 'The interior angle of a regular pentagon is…', ['90°', '100°', '108°', '120°'], 2, figPoly(5));
  q(7, 'tools', 'Which tool sets the exact radius when you construct a hexagon?', ['The ruler only', 'The compass', 'The protractor', 'The set square'], 1, figTool('compass'));
  q(7, 'tools', 'You need a 30° line. Which tool is the right one?', ['The 30-60-90 set square', 'The compass', 'The protractor only', 'The ruler only'], 0, figTool('setsquare'));
  q(7, 'construction', 'To construct an equilateral triangle of side 50 mm you swing arcs from…', ['One point only', 'Both ends of the base', 'The middle of the base', 'The top of the sheet'], 1, null);
  q(7, 'views', 'Which view would show the height and the depth of an object?', ['Front view', 'Top view', 'Side view', 'Isometric view'], 2, null);
  q(7, 'views', 'The top view shows…', ['Width and height', 'Width and depth', 'Height and depth', 'Only height'], 1, null);
  q(7, 'views', 'The front view shows…', ['Width and height', 'Width and depth', 'Height and depth', 'Only width'], 0, null);
  q(7, 'iso', 'Hatch lines on a face must be…', ['Random', 'Parallel and evenly spaced', 'Crossing each other', 'Curved'], 1, figHatch());
  q(7, 'iso', 'Hatch lines are usually drawn at…', ['0°', '45°', '90°', '30°'], 1, figHatch());
  q(7, 'lines', 'A centre line is used to…', ['Show a hidden edge', 'Mark the middle of a circle or a symmetric part', 'Dimension the object', 'Show the frame'], 1, null);
  q(7, 'measure', 'A drawing is made at scale 1:2. A real length of 100 mm is drawn as…', ['200 mm', '100 mm', '50 mm', '25 mm'], 2, null);
  q(7, 'measure', 'Scale 2:1 means the drawing is…', ['Twice the real size', 'Half the real size', 'The same size', 'Ten times bigger'], 0, null);
  q(7, 'construction', 'A perpendicular bisector is drawn with…', ['A ruler only', 'The compass (two equal arcs) and a ruler', 'The protractor only', 'The eraser'], 1, null);

  /* ---- grade 8 ---- */
  q(8, 'dimension', 'Where do the numbers go on a dimension line?', ['Under the line, upside down', 'Above the dimension line, reading from the bottom', 'Inside the object', 'In the title block'], 1, figDim());
  q(8, 'dimension', 'Extension lines should…', ['Touch the outline', 'Stop just before the outline', 'Cross the whole drawing', 'Be thick'], 1, figDim());
  q(8, 'dimension', 'Dimensions on a technical drawing are written in…', ['Centimetres', 'Metres', 'Millimetres without the unit', 'Inches'], 2, figDim());
  q(8, 'dimension', 'Which line is drawn thin?', ['The outline', 'The dimension line', 'The frame', 'The title block border'], 1, figDim());
  q(8, 'dimension', 'An arrowhead on a dimension line points…', ['Away from the extension lines', 'Towards the extension lines', 'Upwards always', 'At the title block'], 1, figDim());
  q(8, 'projection', 'In third angle projection the side view is placed…', ['Left of the front view', 'Right of the front view', 'Below the top view', 'Above the top view'], 1, null);
  q(8, 'projection', 'In first angle projection the view on the right of the front view is…', ['The right side view', 'The left side view', 'The top view', 'The bottom view'], 1, null);
  q(8, 'views', 'A hidden edge in a view is drawn…', ['Thick and continuous', 'Thin dashed', 'As a chain line', 'Not at all'], 1, figLines());
  q(8, 'views', 'Two views are enough to describe a solid when…', ['Never', 'The solid has no hidden features and the shape is simple', 'Always', 'Only for cubes'], 1, null);
  q(8, 'iso', 'The isometric axes are at…', ['30° and vertical', '45° and vertical', '60° and horizontal', '15° and vertical'], 0, figAxes());
  q(8, 'iso', 'An isometric drawing is not a true perspective because…', ['It is smaller', 'Parallel edges stay parallel', 'It uses circles', 'It has no height'], 1, null);
  q(8, 'poly', 'A regular pentagon has interior angles of…', ['90°', '108°', '120°', '135°'], 1, figPoly(5));
  q(8, 'construction', 'To draw a regular polygon inside a circle, the protractor is used to…', ['Draw the circle', 'Divide 360° into equal angles', 'Measure the radius', 'Draw the hatching'], 1, figPoly(8));
  q(8, 'construction', 'To construct a square you need…', ['A compass only', 'Two perpendicular diameters of a circle', 'Three arcs', 'The protractor only'], 1, null);
  q(8, 'measure', 'A line measures 62 mm on a 1:1 drawing. On a 1:2 drawing it is…', ['124 mm', '62 mm', '31 mm', '12.4 mm'], 2, null);
  q(8, 'measure', 'The scale 1:5 on a drawing means…', ['5 mm = 1 m', 'The drawing is 5 times bigger', 'The drawing is 5 times smaller', 'The drawing has 5 views'], 2, null);
  q(8, 'sheet', 'Which is NOT part of a standard drawing sheet?', ['Frame', 'Title block', 'Shopping list', 'Drawing area'], 2, null);
  q(8, 'lines', 'Which line weight is used for construction and projection lines?', ['0.7 mm', '0.5 mm', '0.25 mm', '1.4 mm'], 2, null);
  q(8, 'iso', 'In an isometric drawing, the three visible faces of a cube are…', ['All the same shade', 'Top light, one side medium, other side dark', 'All dark', 'Only the top is drawn'], 1, figIso([[1, 0, 0], [0, 0, 0], [0, 0, 0]]));
  q(8, 'views', 'The three standard views are…', ['Front, top, side', 'Front, back, top', 'Top, bottom, side', 'Front, inside, outside'], 0, figViews([[1, 1, 0], [2, 0, 0], [0, 0, 0]]));

  window.LIVE_QUIZ = Q;
  window.LIVE_FIGS = {
    iso: figIso, views: figViews, angle: figAngle, tool: figTool, lines: figLines,
    poly: figPoly, ellipse: figEllipse, axes: figAxes, grid: figGrid, dim: figDim, hatch: figHatch
  };
})();
