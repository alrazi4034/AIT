/* ==========================================================================
   live-content.js  ·  Technical Drawing lessons (English)
   Every solution line is in millimetres on the A4 landscape sheet (297 x 210).
   ========================================================================== */
(function () {
  'use strict';

  var C = 0.8660254, K = 0.5;

  /* ---------- primitives ---------- */
  function L(pts, w, c, dash) { return { pts: pts, w: w || 0.45, c: c || '#5b8def', dash: dash || null }; }
  function seg(a, b, w, c, dash) { return L([a, b], w, c, dash); }
  function rect(x, y, w, h, thick, c) {
    var lw = thick ? 0.7 : 0.45;
    return [
      seg([x, y], [x + w, y], lw, c),
      seg([x + w, y], [x + w, y + h], lw, c),
      seg([x + w, y + h], [x, y + h], lw, c),
      seg([x, y + h], [x, y], lw, c)
    ];
  }
  function circle(c, r, n) {
    n = n || Math.max(48, Math.round(r * 3));
    var out = [];
    for (var i = 0; i <= n; i++) {
      var t = (i / n) * Math.PI * 2;
      out.push([+(c[0] + Math.cos(t) * r).toFixed(2), +(c[1] + Math.sin(t) * r).toFixed(2)]);
    }
    return out;
  }
  function arcPts(c, r, a0, a1, n) {
    n = n || 40;
    var out = [];
    for (var i = 0; i <= n; i++) {
      var a = (a0 + (a1 - a0) * i / n) * Math.PI / 180;
      out.push([+(c[0] + Math.cos(a) * r).toFixed(2), +(c[1] + Math.sin(a) * r).toFixed(2)]);
    }
    return out;
  }
  function polyPts(c, r, n, rot) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var a = (rot || 0) + i * 2 * Math.PI / n;
      out.push([+(c[0] + Math.cos(a) * r).toFixed(2), +(c[1] + Math.sin(a) * r).toFixed(2)]);
    }
    return out;
  }
  function closePoly(pts) { return pts.concat([pts[0]]); }

  /* hatch a polygon with parallel lines */
  function hatch(poly, angleDeg, spacing) {
    var a = angleDeg * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
    var nx = -dy, ny = dx;
    var vals = poly.map(function (p) { return p[0] * nx + p[1] * ny; });
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
    var out = [];
    for (var d = mn + spacing * 0.5; d < mx; d += spacing) {
      var hits = [];
      for (var i = 0; i < poly.length; i++) {
        var p1 = poly[i], p2 = poly[(i + 1) % poly.length];
        var v1 = p1[0] * nx + p1[1] * ny - d, v2 = p2[0] * nx + p2[1] * ny - d;
        if ((v1 > 0) !== (v2 > 0)) {
          var t = v1 / (v1 - v2);
          var ip = [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
          hits.push(ip[0] * dx + ip[1] * dy);
        }
      }
      hits.sort(function (x, y) { return x - y; });
      for (var k = 0; k + 1 < hits.length; k += 2) {
        out.push([
          [+(d * nx + hits[k] * dx).toFixed(2), +(d * ny + hits[k] * dy).toFixed(2)],
          [+(d * nx + hits[k + 1] * dx).toFixed(2), +(d * ny + hits[k + 1] * dy).toFixed(2)]
        ]);
      }
    }
    return out;
  }

  /* ---------- isometric helpers ---------- */
  function isoP(ox, oy, s) {
    return function (x, y, z) {
      return [+(ox + (x - y) * C * s).toFixed(2), +(oy + (x + y) * K * s - z * s).toFixed(2)];
    };
  }
  function isoWire(hm, s, ox, oy) {
    var n = hm.length, P = isoP(ox, oy, s);
    var seen = {}, all = [];
    function add(a, b) {
      var k1 = a.join(','), k2 = b.join(',');
      var key = k1 < k2 ? k1 + '|' + k2 : k2 + '|' + k1;
      if (seen[key]) return;
      seen[key] = 1;
      all.push({ a: a, b: b, z: null });
    }
    function h(x, y) { return (x < 0 || y < 0 || x >= n || y >= n) ? 0 : hm[x][y]; }
    for (var x = 0; x < n; x++) for (var y = 0; y < n; y++) for (var z = 0; z < hm[x][y]; z++) {
      var top = (z === hm[x][y] - 1);
      if (top) {
        add(P(x, y, z + 1), P(x + 1, y, z + 1));
        add(P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1));
        add(P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1));
        add(P(x, y + 1, z + 1), P(x, y, z + 1));
      }
      if (h(x + 1, y) <= z) {
        add(P(x + 1, y, z), P(x + 1, y + 1, z));
        add(P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1));
        add(P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1));
        add(P(x + 1, y, z + 1), P(x + 1, y, z));
      }
      if (h(x, y + 1) <= z) {
        add(P(x, y + 1, z), P(x + 1, y + 1, z));
        add(P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1));
        add(P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1));
        add(P(x, y + 1, z + 1), P(x, y + 1, z));
      }
    }
    var vertical = [], top = [], side = [];
    all.forEach(function (e) {
      var isV = Math.abs(e.a[0] - e.b[0]) < 0.6;
      if (isV) vertical.push(seg(e.a, e.b, 0.5));
      else if (Math.abs((e.a[1] - e.b[1]) / (e.a[0] - e.b[0])) < 0.75) top.push(seg(e.a, e.b, 0.5));
      else side.push(seg(e.a, e.b, 0.5));
    });
    return { vertical: vertical, top: top, side: side, all: all };
  }

  /* ---------- orthographic views of a heightmap ---------- */
  function viewCells(hm) {
    var n = hm.length, maxH = 0;
    for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) maxH = Math.max(maxH, hm[i][j]);
    // front view: looking along +y, columns = x, rows = height
    var front = [], top = [], side = [];
    for (var h = maxH - 1; h >= 0; h--) {
      var row = [];
      for (var x = 0; x < n; x++) {
        var m = 0;
        for (var y = 0; y < n; y++) m = Math.max(m, hm[x][y]);
        row.push(m > h ? 1 : 0);
      }
      front.push(row);
    }
    for (var y2 = 0; y2 < n; y2++) {
      var row2 = [];
      for (var x2 = 0; x2 < n; x2++) row2.push(hm[x2][y2] > 0 ? 1 : 0);
      top.push(row2);
    }
    for (var h2 = maxH - 1; h2 >= 0; h2--) {
      var row3 = [];
      for (var y3 = n - 1; y3 >= 0; y3--) {
        var m3 = 0;
        for (var x3 = 0; x3 < n; x3++) m3 = Math.max(m3, hm[x3][y3]);
        row3.push(m3 > h2 ? 1 : 0);
      }
      side.push(row3);
    }
    return { front: trim(front), top: trim(top), side: trim(side), maxH: maxH };
  }
  function trim(v) {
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
  /* draw a cell grid view; returns {lines, boxes} */
  function viewLines(v, x, y, cell) {
    var lines = [], rows = v.length, cols = v[0].length;
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) {
      if (!v[r][c]) continue;
      var x0 = x + c * cell, y0 = y + r * cell;
      var edges = [
        [x0, y0, x0 + cell, y0], [x0 + cell, y0, x0 + cell, y0 + cell],
        [x0 + cell, y0 + cell, x0, y0 + cell], [x0, y0 + cell, x0, y0]
      ];
      edges.forEach(function (e) { lines.push(seg([e[0], e[1]], [e[2], e[3]], 0.5)); });
    }
    return { lines: lines, w: cols * cell, h: rows * cell };
  }

  var LESSONS = [];
  function add(o) { o.id = o.id || ('l' + (LESSONS.length + 1)); LESSONS.push(o); }

  /* ======================================================================
     1 · Frame, title block and straight lines  (grade 5)
     ====================================================================== */
  (function () {
    var steps = [];
    steps.push({
      note: 'Draw the drawing frame: 10 mm from every edge of the sheet. Use the ruler, click at each corner.',
      lines: [
        seg([10, 10], [287, 10], 0.7), seg([287, 10], [287, 200], 0.7),
        seg([287, 200], [10, 200], 0.7), seg([10, 200], [10, 10], 0.7)
      ]
    });
    steps.push({
      note: 'Title block: a 110 × 32 mm box in the bottom right corner, inside the frame.',
      lines: rect(177, 168, 110, 32, true)
    });
    steps.push({
      note: 'Divide the title block into three rows: 10 mm, 11 mm and 11 mm.',
      lines: [seg([177, 178], [287, 178], 0.5), seg([177, 189], [287, 189], 0.5)]
    });
    steps.push({
      note: 'Horizontal practice: five thin lines 15 mm apart, from x = 20 to x = 170.',
      lines: [40, 55, 70, 85, 100].map(function (y) { return seg([20, y], [170, y], 0.35); })
    });
    steps.push({
      note: 'Vertical practice: five thin lines 15 mm apart.',
      lines: [30, 45, 60, 75, 90].map(function (x) { return seg([x, 25], [x, 145], 0.35); })
    });
    steps.push({
      note: 'Use the set square: three lines at 45°, all parallel to each other.',
      lines: [
        seg([205, 35], [245, 75], 0.45), seg([220, 30], [260, 70], 0.45), seg([235, 25], [275, 65], 0.45)
      ]
    });
    steps.push({
      note: 'Check your line weights: frame and title block thick (0.7 mm), practice lines thin (0.25 mm). A good drawing has a clear difference between them.',
      lines: []
    });
    add({
      grade: 5, title: 'Frame, title block and straight lines', task: 'Draw the frame, the title block and 10 straight lines.', paper: 'grid',
      sheet: { border: false, title: false }, minutes: 10,
      sub: 'Sheet layout, line weights, ruler practice',
      goal: 'Set up an A4 drawing sheet correctly and draw clean horizontal, vertical and 45° lines.',
      hint: 'Turn the ruler with its blue handle. Hold Shift to lock 15° steps. Thin lines for guides, thick lines for the frame.',
      steps: steps
    });
  })();

  /* ======================================================================
     2 · My first isometric cube  (grade 5)
     ====================================================================== */
  (function () {
    var A = [110, 150], d = 30;
    var Lv = [-C * d, -K * d], Rv = [C * d, -K * d], Uv = [0, -d];
    function P(a, b, c) { return [+(a[0] + b[0] + c[0]).toFixed(2), +(a[1] + b[1] + c[1]).toFixed(2)]; }
    var A0 = A;
    var B = P(A, Uv, [0, 0]);
    var Cv = P(A, Lv, [0, 0]);
    var D = P(A, Rv, [0, 0]);
    var E = P(A, Lv, Uv);
    var F = P(A, Rv, Uv);
    var H = P(P(A, Lv, [Rv[0], Rv[1]]), Uv, [0, 0]);
    var steps = [];
    steps.push({
      note: 'Mark the nearest bottom corner. Draw the vertical edge: 30 mm straight up.',
      lines: [seg(A0, B, 0.5)]
    });
    steps.push({
      note: 'From the bottom of that edge, draw two lines at 30°: one up-left, one up-right, 30 mm each. Use the isometric paper lines.',
      lines: [seg(A0, Cv, 0.5), seg(A0, D, 0.5)]
    });
    steps.push({
      note: 'From the top of the vertical edge, draw the same two 30° lines, 30 mm each.',
      lines: [seg(B, E, 0.5), seg(B, F, 0.5)]
    });
    steps.push({
      note: 'Close the two side faces with vertical lines 30 mm long.',
      lines: [seg(Cv, E, 0.5), seg(D, F, 0.5)]
    });
    steps.push({
      note: 'Close the top face with two 30° lines. Now you can see all 7 corners of the cube.',
      lines: [seg(E, H, 0.5), seg(F, H, 0.5)]
    });
    var face = [A0, B, F, D];
    steps.push({
      note: 'Shade the right face with 45° hatch lines, 5 mm apart. Use the set square to keep them parallel.',
      lines: hatch(face, 45, 5).map(function (s) { return seg(s[0], s[1], 0.3); })
    });
    steps.push({
      note: 'Remember: the three edges you cannot see (at the back corner) are not drawn. That back corner hides exactly behind the front top corner.',
      lines: []
    });
    add({
      grade: 5, title: 'My first isometric cube', task: 'Draw a 30 mm cube. Shade one face.', paper: 'iso',
      sheet: { border: true, title: true }, minutes: 12,
      sub: 'Three axes, 30° lines, hatching',
      goal: 'Draw a 30 mm cube on isometric paper and shade one face with parallel hatch lines.',
      hint: 'Isometric paper has lines at 30°. The compass, ruler and set square snap your lines exactly.',
      steps: steps
    });
  })();

  /* ======================================================================
     3 · Isometric stack of three cubes  (grade 6)
     ====================================================================== */
  (function () {
    var hm = [[1, 1, 0], [1, 0, 0], [0, 0, 0]];
    var w = isoWire(hm, 26, 120, 160);
    var steps = [];
    steps.push({
      note: 'Three cubes: two in a row and one in front. Draw every vertical edge first, 26 mm each.',
      lines: w.vertical
    });
    steps.push({
      note: 'Now the top faces: each top face is a rhombus of 26 mm edges, drawn with the 30° paper lines.',
      lines: w.top
    });
    steps.push({
      note: 'Draw the side edges that you can see. Where two cubes touch, the inside corner line must still be drawn.',
      lines: w.side
    });
    steps.push({
      note: 'Count the faces: every visible face has a neighbour. Shade the right faces with hatch lines if your teacher asks.',
      lines: []
    });
    add({
      grade: 6, title: 'Isometric stack: three cubes', task: 'Draw three cubes in an L shape.', paper: 'iso',
      sheet: { border: true, title: true }, minutes: 12,
      sub: 'L-shape from three cubes',
      goal: 'Draw a solid made of three cubes in isometric view, keeping the inside corner correct.',
      hint: 'Draw all verticals first, then all top faces, then the sides. That order avoids mistakes.',
      steps: steps
    });
  })();

  /* ======================================================================
     4 · Three views, third angle  (grade 6)
     ====================================================================== */
  function viewsLesson(firstAngle) {
    var hm = [[2, 0], [1, 0]];
    var v = viewCells(hm);
    var cell = 26;
    var fw = v.front[0].length * cell, fh = v.front.length * cell;
    var tw = v.top[0].length * cell, th = v.top.length * cell;
    var third = !firstAngle;
    var fx = 62;
    var ty = 62;                                  // top view sits at the top for third angle
    var fy = third ? ty + th + 20 : 62;            // front view
    if (third) { } else { ty = fy + fh + 20; }
    var sx = fx + fw + 24, sy = fy;               // side view to the right
    var F = viewLines(v.front, fx, fy, cell);
    var T = viewLines(v.top, fx, ty, cell);
    var S = viewLines(v.side, sx, sy, cell);
    var steps = [];
    steps.push({
      note: 'The solid: two cubes in a row, and one cube standing on the first one. Draw the FRONT view first: width ' + fw + ' mm, height ' + fh + ' mm.',
      lines: F.lines
    });
    steps.push({
      note: third
        ? 'The TOP view goes directly ABOVE the front view (third angle). Same width, depth ' + (v.top.length * cell) + ' mm.'
        : 'The TOP view goes directly BELOW the front view (first angle). Same width, depth ' + (v.top.length * cell) + ' mm.',
      lines: T.lines
    });
    steps.push({
      note: third
        ? 'The SIDE view goes to the RIGHT of the front view (third angle): what you see looking from the left side.'
        : 'The SIDE view goes to the RIGHT of the front view (first angle): what you see looking from the right side.',
      lines: S.lines
    });
    steps.push({
      note: 'Add thin projection lines between the views so they stay aligned. Never draw the projection lines thick.',
      lines: [
        seg([fx, fy], [fx + fw + 8, fy], 0.25, '#9db4e6', [4, 3]),
        seg([fx, fy + fh], [fx + fw + 8, fy + fh], 0.25, '#9db4e6', [4, 3]),
        seg([fx + fw + 10, Math.min(ty, fy)], [fx + fw + 10, Math.max(sy + fh, fy + fh)], 0.25, '#9db4e6', [4, 3])
      ]
    });
    steps.push({
      note: 'Write FRONT, TOP and SIDE under each view (use the text tool). Hidden edges are drawn as dashed lines.',
      lines: []
    });
    add({
      grade: 6, title: firstAngle ? 'Three views (first angle)' : 'Three views (third angle)', task: 'Draw the front, top and side views.', paper: 'grid',
      sheet: { border: true, title: true }, minutes: 15,
      sub: firstAngle ? 'Front, top below, side right · first angle' : 'Front, top above, side right · third angle',
      goal: 'Draw the front, top and side views of a small solid in the correct positions and alignment.',
      hint: 'Use the ruler and the set square: all views must line up with each other.',
      steps: steps
    });
  }
  viewsLesson(false);
  viewsLesson(true);

  /* ======================================================================
     5 · From three views to a solid  (grade 7)
     ====================================================================== */
  (function () {
    var hm = [[1, 2], [1, 0]];
    var v = viewCells(hm);
    var cell = 18, vx = 26, vy = 34;
    var F = viewLines(v.front, vx, vy, cell);
    var T = viewLines(v.top, vx + F.w + 14, vy, cell);
    var S = viewLines(v.side, vx + F.w + T.w + 28, vy, cell);
    var w = isoWire(hm, 26, 190, 160);
    var steps = [];
    steps.push({
      note: 'Read the three views at the top left: front, top and side. Build the solid in your head before you draw.',
      lines: F.lines.concat(T.lines, S.lines)
    });
    steps.push({
      note: 'Draw all vertical edges of the isometric solid, 26 mm each.',
      lines: w.vertical
    });
    steps.push({
      note: 'Add the top faces. Count how many cubes you need: the front view is 2 cubes high on the left.',
      lines: w.top
    });
    steps.push({
      note: 'Add the side edges. Check your drawing against the three views.',
      lines: w.side
    });
    add({
      grade: 7, title: 'From three views to a solid', task: 'Build the solid in 3D.', paper: 'iso',
      sheet: { border: true, title: true }, minutes: 15,
      sub: 'Read front, top and side, then build it in 3D',
      goal: 'Turn a set of three orthographic views into the correct isometric drawing.',
      hint: 'Count cubes in each view first. A view only shows the highest cube in that row.',
      steps: steps
    });
  })();

  /* ======================================================================
     6 · Isometric circle with the compass  (grade 7)
     ====================================================================== */
  (function () {
    var s = 26, ox = 120, oy = 165;
    var P = isoP(ox, oy, s);
    var d = 1.2;   // 1.2 cubes = ~31 mm square face
    // square face on the top plane
    var p1 = P(0, 0, 1), p2 = P(d, 0, 1), p3 = P(d, d, 1), p4 = P(0, d, 1);
    var steps = [];
    steps.push({
      note: 'Draw a square face of 31 mm in isometric: two 30° edges and two more parallel to them. This is the top of a cylinder.',
      lines: [seg(p1, p2, 0.5), seg(p2, p3, 0.5), seg(p3, p4, 0.5), seg(p4, p1, 0.5)]
    });
    steps.push({
      note: 'Mark the middle of each side of the square with a small cross.',
      lines: [
        seg([(p1[0] + p2[0]) / 2 - 2, (p1[1] + p2[1]) / 2], [(p1[0] + p2[0]) / 2 + 2, (p1[1] + p2[1]) / 2], 0.3, '#ef4d68'),
        seg([(p2[0] + p3[0]) / 2, (p2[1] + p3[1]) / 2 - 2], [(p2[0] + p3[0]) / 2, (p2[1] + p3[1]) / 2 + 2], 0.3, '#ef4d68'),
        seg([(p3[0] + p4[0]) / 2 - 2, (p3[1] + p4[1]) / 2], [(p3[0] + p4[0]) / 2 + 2, (p3[1] + p4[1]) / 2], 0.3, '#ef4d68'),
        seg([(p4[0] + p1[0]) / 2, (p4[1] + p1[1]) / 2 - 2], [(p4[0] + p1[0]) / 2, (p4[1] + p1[1]) / 2 + 2], 0.3, '#ef4d68')
      ]
    });
    // ellipse: project a circle lying in the top plane
    var ell = [];
    var cx = d / 2, cy = d / 2, r = d / 2;
    for (var i = 0; i <= 72; i++) {
      var t = i / 72 * Math.PI * 2;
      ell.push(P(cx + Math.cos(t) * r, cy + Math.sin(t) * r, 1));
    }
    steps.push({
      note: 'A circle seen in isometric becomes an ellipse. Draw it with the compass: set the radius to half the square and swing the four arcs from the middle of each side.',
      lines: [L(ell, 0.55)]
    });
    var Lx = ell[0], Rx = ell[0];
    ell.forEach(function (q) { if (q[0] < Lx[0]) Lx = q; if (q[0] > Rx[0]) Rx = q; });
    var midY = (P(d / 2, d / 2, 1))[1];
    var bottom = ell.map(function (q) { return [q[0], q[1] + s]; })
      .filter(function (q) { return q[1] >= midY + s - 2; })
      .sort(function (a, b) { return a[0] - b[0]; });
    steps.push({
      note: 'Draw the two vertical sides of the cylinder: 26 mm straight down from the widest points of the ellipse.',
      lines: [seg(Lx, [Lx[0], Lx[1] + s], 0.5), seg(Rx, [Rx[0], Rx[1] + s], 0.5)]
    });
    steps.push({
      note: 'Close the bottom with the lower half of the ellipse (the hidden back edge stays out).',
      lines: [L(bottom, 0.5)]
    });
    steps.push({
      note: 'Hatch the curved side with short 45° lines: closer together near the edges, wider apart in the middle.',
      lines: hatch([[p1[0], p1[1]], [p2[0], p2[1]], [p2[0], p2[1] + s], [p1[0], p1[1] + s]], 45, 6)
        .map(function (q) { return seg(q[0], q[1], 0.3); })
    });
    add({
      grade: 7, title: 'Isometric circle with the compass', task: 'Draw a cylinder with the compass.', paper: 'iso',
      sheet: { border: true, title: true }, minutes: 15,
      sub: 'Circle in isometric becomes an ellipse',
      goal: 'Draw the isometric view of a cylinder using a square face and compass arcs.',
      hint: 'The compass snaps to points and to the grid, so your arcs meet exactly.',
      steps: steps
    });
  })();

  /* ======================================================================
     7 · Polygons with compass, set square and protractor  (grade 7-8)
     ====================================================================== */
  (function () {
    var steps = [];
    // equilateral triangle, side 50
    var A = [40, 165], B = [90, 165], side = 50;
    var Cx = [(A[0] + B[0]) / 2, A[1] - Math.sqrt(3) / 2 * side];
    steps.push({
      note: 'EQUILATERAL TRIANGLE, side 50 mm. Draw the base AB. Then set the compass to 50 mm and swing an arc from A and another from B.',
      lines: [seg(A, B, 0.5), L(arcPts(A, side, -120, -60), 0.3, '#9db4e6', [5, 4]), L(arcPts(B, side, -120, -60), 0.3, '#9db4e6', [5, 4])]
    });
    steps.push({
      note: 'The two arcs meet at C. Join A to C and B to C: a perfect equilateral triangle, every angle 60°.',
      lines: [seg(A, Cx, 0.55), seg(B, Cx, 0.55)]
    });
    // square with set square
    var S0 = [30, 35], q = 40;
    steps.push({
      note: 'SQUARE, side 40 mm, with the set square: draw one side, then the 90° side, and finish with the 45° edge as a check.',
      lines: rect(S0[0], S0[1], q, q, true)
    });
    // regular hexagon, r=30
    var Hc = [150, 120], hr = 30;
    var hex = polyPts(Hc, hr, 6, 0);
    steps.push({
      note: 'REGULAR HEXAGON with the compass: draw a circle of radius 30 mm. Keep the same radius and step it around the circle six times: each step marks one corner.',
      lines: [L(circle(Hc, hr, 60), 0.3, '#9db4e6', [5, 4])].concat(
        hex.map(function (p) { return seg(p, Hc, 0.25, '#c9d6ee'); })
      )
    });
    steps.push({
      note: 'Join the six marks. Check: every side is equal to the radius (30 mm).',
      lines: [L(closePoly(hex), 0.55)]
    });
    // octagon with protractor
    var Oc = [238, 120], or = 32;
    var oct = polyPts(Oc, or, 8, Math.PI / 8);
    steps.push({
      note: 'REGULAR OCTAGON with the protractor: draw a circle of radius 32 mm, then mark points every 45° (0, 45, 90, 135 ...).',
      lines: [L(circle(Oc, or, 60), 0.3, '#9db4e6', [5, 4])].concat(
        oct.map(function (p) { return seg(Oc, p, 0.25, '#c9d6ee'); })
      )
    });
    steps.push({
      note: 'Join the eight marks to finish the octagon. Write the name of each polygon with the text tool.',
      lines: [L(closePoly(oct), 0.55)]
    });
    add({
      grade: 7, title: 'Polygons: compass, set square, protractor', task: 'Draw a triangle, a square, a hexagon and an octagon.', paper: 'grid',
      sheet: { border: true, title: true }, minutes: 20,
      sub: 'Triangle, square, hexagon, octagon',
      goal: 'Construct regular polygons accurately with the geometry tools, not by guessing.',
      hint: 'Compass = radius. Protractor = angles every 45°. Set square = 90° and 45°. Use the snappoints.',
      steps: steps
    });
  })();

  /* ======================================================================
     8 · Dimensioning  (grade 8)
     ====================================================================== */
  (function () {
    var x = 70, y = 60, w = 90, h = 55;
    var steps = [];
    steps.push({
      note: 'Draw the object: a rectangle 90 × 55 mm. Thick outline, thin dimension lines.',
      lines: rect(x, y, w, h, true)
    });
    steps.push({
      note: 'Extension lines: thin lines from the corners, 8 mm outside the object. They never touch the outline.',
      lines: [
        seg([x, y + h], [x, y + h + 18], 0.25), seg([x + w, y + h], [x + w, y + h + 18], 0.25),
        seg([x + w, y], [x + w + 18, y], 0.25), seg([x + w, y + h], [x + w + 18, y + h], 0.25)
      ]
    });
    steps.push({
      note: 'Dimension line for the width, 10 mm below the object, with an arrow at each end.',
      lines: [
        seg([x, y + h + 10], [x + w, y + h + 10], 0.3),
        seg([x, y + h + 10], [x + 6, y + h + 7], 0.3), seg([x, y + h + 10], [x + 6, y + h + 13], 0.3),
        seg([x + w, y + h + 10], [x + w - 6, y + h + 7], 0.3), seg([x + w, y + h + 10], [x + w - 6, y + h + 13], 0.3)
      ]
    });
    steps.push({
      note: 'Dimension line for the height, 10 mm to the right, with arrows.',
      lines: [
        seg([x + w + 10, y], [x + w + 10, y + h], 0.3),
        seg([x + w + 10, y], [x + w + 7, y + 6], 0.3), seg([x + w + 10, y], [x + w + 13, y + 6], 0.3),
        seg([x + w + 10, y + h], [x + w + 7, y + h - 6], 0.3), seg([x + w + 10, y + h], [x + w + 13, y + h - 6], 0.3)
      ]
    });
    steps.push({
      note: 'Write the numbers with the text tool: 90 above the width line, 55 beside the height line. Numbers are always written in millimetres, without the unit.',
      lines: []
    });
    add({
      grade: 8, title: 'Dimensioning a drawing', task: 'Draw a 90 x 55 rectangle and dimension it.', paper: 'grid',
      sheet: { border: true, title: true }, minutes: 15,
      sub: 'Extension lines, arrows, numbers',
      goal: 'Add correct dimensions to a technical drawing the way an engineer reads them.',
      hint: 'Thin extension lines, arrowheads touching the extension lines, numbers above the line.',
      steps: steps
    });
  })();

  /* ======================================================================
     9 · Free design project  (grade 8)
     ====================================================================== */
  (function () {
    var hm = [[2, 1, 0], [1, 1, 0], [0, 0, 0]];
    var w = isoWire(hm, 22, 200, 150);
    var steps = [];
    steps.push({
      note: 'Your project: design an object made of at least 6 cubes (a house, a robot, a chair). Sketch it here with light lines first.',
      lines: []
    });
    steps.push({
      note: 'Example start: a small tower. Draw the vertical edges first, then the top faces, then the sides.',
      lines: w.vertical
    });
    steps.push({
      note: 'Top faces of the example.',
      lines: w.top
    });
    steps.push({
      note: 'Side edges. Now do the same with your own design, then draw its three views on a second sheet.',
      lines: w.side
    });
    add({
      grade: 8, title: 'Free design project', task: 'Design your own object with 6 cubes.', paper: 'iso',
      sheet: { border: true, title: true }, minutes: 20,
      sub: 'Design your own object, then draw three views',
      goal: 'Plan, draw and dimension your own small object made of cubes.',
      hint: 'Light lines for planning, thick lines for the final edges. Ask your teacher to check before you start the views.',
      steps: steps
    });
  })();

  window.LIVE_LESSONS = LESSONS;
})();
