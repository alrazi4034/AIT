/* ==========================================================================
   studio.js  ·  one live board: the teacher explains, then the students draw
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var toast = function (m, ms) {
    var t = $('#toast'); t.textContent = m; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, ms || 2600);
  };
  function show(id) {
    $$('.view').forEach(function (v) { v.classList.remove('show'); });
    var v = $('#' + id); if (v) v.classList.add('show');
    if (id === 'v-room') setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 60);
  }

  /* ---------------- relay ---------------- */
  var RELAY = 'wss://td-live-relay.bara2-relay-5e285c.workers.dev';
  var MAX = 10;

  function randCode() {
    var n = new Uint16Array(1);
    do { crypto.getRandomValues(n); } while (n[0] >= 60000);
    return String(n[0] % 10000).padStart(4, '0');
  }

  function HostRoom(code, on) {
    var self = this;
    this.code = code; this.guests = {}; this.open = false; this.dead = false;
    var ws = this.ws = new WebSocket(RELAY + '/v1/room/' + code + '/host');
    ws.onmessage = function (e) {
      var d; try { d = JSON.parse(e.data); } catch (err) { return; }
      if (d.op === 'fail') { self.dead = true; on.fail(d.reason || ''); return; }
      if (d.op === 'ready') { self.open = true; on.ready(); return; }
      if (d.op === 'join') { self.guests[d.id] = self.mk(d.id, ws); on.join(self.guests[d.id]); return; }
      if (d.op === 'gone') {
        var g = self.guests[d.id]; delete self.guests[d.id]; on.gone(g);
        return;
      }
      if (d.op === 'data') {
        var gg = self.guests[d.id];
        if (!gg) { gg = self.guests[d.id] = self.mk(d.id, ws); on.join(gg); }
        on.data(gg, d.body);
      }
    };
    ws.onclose = function () { if (!self.dead) { self.dead = true; on.close && on.close(); } };
    ws.onerror = function () { };
  }
  HostRoom.prototype.mk = function (id, ws) {
    return {
      id: id,
      send: function (m) { if (ws.readyState === 1) ws.send(JSON.stringify({ op: 'data', id: id, body: m })); }
    };
  };
  HostRoom.prototype.sendAll = function (m) { for (var k in this.guests) this.guests[k].send(m); };
  HostRoom.prototype.count = function () { return Object.keys(this.guests).length; };
  HostRoom.prototype.end = function () { try { this.ws.send(JSON.stringify({ op: 'end' })); } catch (e) { } };

  function GuestRoom(code, on) {
    var self = this;
    this.dead = false; this.open = false;
    var ws = this.ws = new WebSocket(RELAY + '/v1/room/' + code + '/guest');
    ws.onmessage = function (e) {
      var d; try { d = JSON.parse(e.data); } catch (err) { return; }
      if (d.op === 'fail') { self.dead = true; on.fail(d.reason || ''); return; }
      if (d.op === 'ready') { self.open = true; on.ready(); return; }
      if (d.op === 'data') on.data(d.body);
    };
    ws.onclose = function () { if (!self.dead) { self.dead = true; on.close && on.close(); } };
    ws.onerror = function () { };
  }
  GuestRoom.prototype.send = function (m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ op: 'data', body: m })); };
  GuestRoom.prototype.close = function () { try { this.ws.close(); } catch (e) { } };

  /* ---------------- shared board setup ---------------- */
  var role = '', board = null, viewBoard = null, paper = 'grid';

  function makeBoard(canvas, readonly) {
    var b = new TD.Board(canvas, { readonly: readonly, paper: paper, sheet: { border: true, title: true } });
    b.onHud = function (t) { $('#hud').textContent = t; };
    return b;
  }

  function wireToolbar(b) {
    $$('#tools [data-tool]').forEach(function (el) {
      el.onclick = function () {
        $$('#tools [data-tool]').forEach(function (x) { x.classList.remove('on'); });
        el.classList.add('on');
        b.setTool(el.getAttribute('data-tool'));
      };
    });
    $$('#colors .swatch').forEach(function (sw) {
      sw.onclick = function () {
        $$('#colors .swatch').forEach(function (x) { x.classList.remove('on'); });
        sw.classList.add('on'); b.setColor(sw.getAttribute('data-c'));
      };
    });
    $$('#sizes button').forEach(function (sb) {
      sb.onclick = function () {
        $$('#sizes button').forEach(function (x) { x.classList.remove('on'); });
        sb.classList.add('on'); b.setWidth(parseFloat(sb.getAttribute('data-w')));
      };
    });
    $('#undo').onclick = function () { b.undo(); onUndo(); };
    $('#redo').onclick = function () { b.redo(); };
    $('#clear').onclick = function () { if (confirm('Clear the board?')) { b.clear(); onClear(); } };
    $('#zoomIn').onclick = function () { b.zoomBy(1.2); };
    $('#zoomOut').onclick = function () { b.zoomBy(1 / 1.2); };
    $('#zoomFit').onclick = function () { b.fit(); };
  }

  /* stroke events → messages */
  function localToMsg(ev) {
    if (ev.type === 'begin') return { t: 'b', id: ev.id, tool: ev.tool, c: ev.c, w: ev.w, p: ev.p };
    if (ev.type === 'pts') return { t: 'p', id: ev.id, p: ev.p };
    if (ev.type === 'line') return { t: 'l', id: ev.id, a: ev.a, b: ev.b };
    if (ev.type === 'text') return { t: 't', id: ev.id, text: ev.text, at: ev.at, c: ev.c, size: ev.size };
    return null;
  }
  function applyMsg(b, m) {
    if (m.t === 'b') b.remoteBegin(m.id, m.tool, m.c, m.w, m.p);
    else if (m.t === 'p') b.remotePts(m.id, m.p);
    else if (m.t === 'l') b.remoteLine(m.id, m.a, m.b);
    else if (m.t === 't') b.remoteText(m.id, m.text, m.at, m.c, m.size);
    else if (m.t === 'u') b.remoteUndo();
    else if (m.t === 'c') b.remoteClear();
  }
  /* the same messages applied to a plain stroke array (for thumbnails) */
  function applyToStrokes(list, m) {
    var i, st;
    function find(id) { for (i = list.length - 1; i >= 0; i--) if (list[i].id === id) return list[i]; return null; }
    if (m.t === 'b') { if (!find(m.id)) list.push({ id: m.id, tool: m.tool, c: m.c, w: m.w, pts: [m.p] }); }
    else if (m.t === 'p') { st = find(m.id); if (st) for (i = 0; i < m.p.length; i++) st.pts.push(m.p[i]); }
    else if (m.t === 'l') { st = find(m.id); if (st) st.pts = [m.a, m.b]; else list.push({ id: m.id, tool: 'line', c: '#2f6fde', w: 0.5, pts: [m.a, m.b] }); }
    else if (m.t === 't') { if (!find(m.id)) list.push({ id: m.id, tool: 'text', text: m.text, at: m.at, c: m.c, size: m.size }); }
    else if (m.t === 'u') { if (list.length) list.pop(); }
    else if (m.t === 'c') { list.length = 0; }
  }

  /* ======================================================================
     TEACHER
     ====================================================================== */
  var T = { rooms: [], students: {}, mode: 'explain', sel: null, tick: null };

  function startTeacher() {
    role = 'teacher';
    show('v-room');
    $('#wall').style.display = '';
    $('#modes').style.display = '';
    $('#papers').style.display = '';
    $('#codes').style.display = '';
    $('#who').textContent = 'Teacher';
    if (!board) {
      board = makeBoard($('#cv'), false);
      board.onLocal = function (ev) {
        var m = localToMsg(ev);
        if (m && T.mode === 'explain') broadcast(m);
      };
      wireToolbar(board);
      $('#cvView').classList.add('hidden');
    }
    if (!T.rooms.length) { for (var i = 0; i < 3; i++) addRoom(); }
    setMode('explain');
    renderCodes(); renderWall();
  }

  function addRoom() {
    var code = randCode();
    while (T.rooms.some(function (r) { return r.code === code; })) code = randCode();
    var room = new HostRoom(code, {
      ready: renderCodes,
      join: function () { renderCodes(); },
      gone: function (g) {
        for (var k in T.students) if (T.students[k].conn === g) { T.students[k].online = false; T.students[k].conn = null; }
        renderCodes(); renderWall();
      },
      data: function (g, m) { teacherMsg(g, m); },
      fail: function (r) { if (r === 'busy') { /* code clash, open another */ addRoom(); } },
      close: function () { }
    });
    T.rooms.push(room);
    renderCodes();
  }

  function renderCodes() {
    var box = $('#codes');
    if (role !== 'teacher') { box.innerHTML = ''; return; }
    box.innerHTML = T.rooms.map(function (r, i) {
      var n = r.count(), full = n >= MAX;
      return '<div class="codechip" style="' + (full ? 'background:linear-gradient(135deg,#ef4d68,#ff7d94)' : '') + '">' + r.code +
        '<small>room ' + (i + 1) + ' · ' + n + '/' + MAX + (full ? ' full' : '') + '</small></div>';
    }).join('');
  }

  function broadcast(m) { T.rooms.forEach(function (r) { r.sendAll(m); }); }

  function teacherMsg(g, m) {
    if (!m || !m.t) return;
    if (m.t === 'hello') {
      var s = T.students[m.sid];
      if (!s) {
        s = T.students[m.sid] = { sid: m.sid, name: m.name || 'Student', cls: m.cls || '', strokes: [], online: true, conn: null, cells: null };
      }
      s.conn = g; s.online = true; s.name = m.name || s.name; s.cls = m.cls || s.cls;
      g.sid = m.sid;
      var snap = function () {
        g.send({ t: 'sync', mode: T.mode, paper: paper, strokes: T.mode === 'explain' ? board.getStrokes() : [] });
      };
      snap();
      setTimeout(snap, 700);
      setTimeout(snap, 2000);
      renderWall(); renderCodes();
      return;
    }
    var st = T.students[g.sid];
    if (!st) return;
    applyToStrokes(st.strokes, m);
    scheduleWall(st);
    if (T.sel === st.sid && viewBoard) viewBoard.setStrokes(st.strokes);
  }

  var wallTimer = {};
  function scheduleWall(st) {
    if (wallTimer[st.sid]) return;
    wallTimer[st.sid] = setTimeout(function () { wallTimer[st.sid] = null; paintCell(st); }, 450);
  }

  function renderWall() {
    var list = Object.keys(T.students).map(function (k) { return T.students[k]; })
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
    $('#wallCount').textContent = list.length;
    var grid = $('#wallGrid');
    if (!list.length) { grid.innerHTML = '<div class="empty">Waiting for students…</div>'; return; }
    grid.innerHTML = list.map(function (s) {
      return '<div class="cell' + (T.sel === s.sid ? ' on' : '') + '" data-sid="' + s.sid + '">' +
        '<canvas width="150" height="106"></canvas><div class="nm">' + esc(s.name) + '</div></div>';
    }).join('');
    $$('#wallGrid .cell').forEach(function (el) {
      el.onclick = function () { selectStudent(el.getAttribute('data-sid')); };
    });
    list.forEach(paintCell);
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function paintCell(st) {
    var el = document.querySelector('#wallGrid .cell[data-sid="' + st.sid + '"]');
    if (!el) return;
    var cv = el.querySelector('canvas');
    TD.Board.prototype.renderStrokesInto.call(null, cv, st.strokes, 150, 106);
  }

  function selectStudent(sid) {
    T.sel = sid;
    $$('#wallGrid .cell').forEach(function (el) { el.classList.toggle('on', el.getAttribute('data-sid') === sid); });
    var s = T.students[sid];
    if (!s) return;
    if (!viewBoard) {
      viewBoard = makeBoard($('#cvView'), true);
    }
    viewBoard.setPaper(paper, { border: true, title: true });
    viewBoard.setStrokes(s.strokes);
    $('#cv').classList.add('hidden');
    $('#cvView').classList.remove('hidden');
    var tag = $('#viewTag');
    tag.classList.remove('hidden');
    tag.innerHTML = esc(s.name) + ' · ' + esc(s.cls) + ' <button class="btn lt sm" id="backMine" style="margin-left:8px">My board</button>';
    $('#backMine').onclick = backToMine;
    viewBoard.resize();
  }
  function backToMine() {
    T.sel = null;
    $$('#wallGrid .cell').forEach(function (el) { el.classList.remove('on'); });
    $('#cvView').classList.add('hidden');
    $('#cv').classList.remove('hidden');
    $('#viewTag').classList.add('hidden');
    if (board) board.resize();
  }

  function setMode(m) {
    T.mode = m;
    $$('#modes button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-m') === m); });
    var st = $('#status');
    if (m === 'explain') { st.textContent = '✏️ You'; st.className = 'status live'; }
    else { st.textContent = '👀 Them'; st.className = 'status draw'; }
    if (board) board.setLocked(false);
    if (m === 'apply') { if (!T.sel) backToMine(); }
    else backToMine();
    broadcast({ t: 'mode', m: m });
  }

  function setPaper(p) {
    paper = p;
    $$('#papers button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-p') === p); });
    if (board) { board.setPaper(p, { border: true, title: true }); board.fit(); }
    if (viewBoard) viewBoard.setPaper(p, { border: true, title: true });
    broadcast({ t: 'paper', p: p });
  }

  /* ======================================================================
     STUDENT
     ====================================================================== */
  var S = { sid: null, name: '', cls: '', code: '', room: null, locked: true, retry: 0 };

  function sid() {
    var s = null;
    try { s = localStorage.getItem('td-live-sid2'); } catch (e) { }
    if (!s) { s = 's' + Math.random().toString(36).slice(2, 10); try { localStorage.setItem('td-live-sid2', s); } catch (e) { } }
    return s;
  }

  function fillClasses() {
    var sel = $('#jClass'), data = window.PQ_CLASSES || {};
    if (sel.options.length > 1) return;
    Object.keys(data).sort().forEach(function (k) {
      var o = document.createElement('option'); o.value = k; o.textContent = 'Class ' + k; sel.appendChild(o);
    });
  }
  $('#jClass').onchange = function () {
    var list = (window.PQ_CLASSES || {})[this.value] || [];
    var sel = $('#jName');
    sel.innerHTML = '';
    var o0 = document.createElement('option');
    o0.value = ''; o0.textContent = list.length ? 'Choose your name' : 'No names in this class';
    sel.appendChild(o0);
    list.forEach(function (n) { var o = document.createElement('option'); o.value = n; o.textContent = n; sel.appendChild(o); });
  };

  function joinRoom() {
    var code = ($('#jCode').value || '').replace(/\D/g, '').slice(0, 4);
    var cls = $('#jClass').value, name = $('#jName').value;
    if (code.length !== 4) { $('#jMsg').textContent = 'Enter the 4-digit code.'; return; }
    if (!cls || !name) { $('#jMsg').textContent = 'Choose your class and name.'; return; }
    S.code = code; S.cls = cls; S.name = name; S.sid = sid();
    $('#jMsg').textContent = 'Connecting…';
    $('#jGo').disabled = true;
    role = 'student';
    connect();
  }

  function connect() {
    if (S.room) { try { S.room.close(); } catch (e) { } }
    S.room = new GuestRoom(S.code, {
      ready: function () {
        $('#jGo').disabled = false; $('#jMsg').textContent = '';
        show('v-room');
        $('#wall').style.display = 'none';
        $('#modes').style.display = 'none';
        $('#papers').style.display = 'none';
        $('#codes').style.display = 'none';
        $('#who').textContent = S.name + ' · ' + S.cls;
        if (!board) {
          board = makeBoard($('#cv'), false);
          board.onLocal = function (ev) { if (!S.locked) { var m = localToMsg(ev); if (m) S.room.send(m); } };
          wireToolbar(board);
        }
        S.gotSync = false;
        S.room.send({ t: 'hello', sid: S.sid, name: S.name, cls: S.cls });
        var tries = 0;
        (function ask() {
          if (S.gotSync || tries++ > 6 || !S.room || !S.room.open) return;
          S.room.send({ t: 'hello', sid: S.sid, name: S.name, cls: S.cls });
          setTimeout(ask, 1500);
        })();
        S.retry = 0;
      },
      data: function (m) { studentMsg(m); },
      fail: function (reason) {
        $('#jGo').disabled = false;
        var map = { full: 'This room is full. Use another code from the board.', missing: 'No room with this code.', expired: 'The room expired. Ask for a new code.', ended: 'The teacher ended the session.' };
        $('#jMsg').textContent = map[reason] || 'Could not connect.';
        if (reason !== 'ended') show('v-join'); else show('v-home');
        S.room = null;
      },
      close: function () {
        $('#status').textContent = 'Reconnecting…';
        if (S.retry++ > 40) return;
        setTimeout(function () { if (S.code) connect(); }, 2500);
      }
    });
  }

  function studentMsg(m) {
    if (!m || !m.t) return;
    if (m.t === 'sync') {
      S.gotSync = true;
      paper = m.paper || 'grid';
      if (!board) return;
      board.setPaper(paper, { border: true, title: true });
      board.setStrokes(m.strokes || []);
      board.fit();
      setLocked(m.mode === 'explain');
      return;
    }
    if (m.t === 'mode') { setLocked(m === 'explain'); return; }
    if (m.t === 'paper') { paper = m.p; if (board) board.setPaper(paper, { border: true, title: true }); return; }
    if (board) applyMsg(board, m);
  }

  function setLocked(watch) {
    S.locked = !!watch;
    if (board) board.setLocked(S.locked);
    var st = $('#status');
    if (S.locked) { st.textContent = '👀 Watch'; st.className = 'status live'; }
    else { st.textContent = '✏️ Draw'; st.className = 'status draw'; }
  }

  /* ---------------- navigation ---------------- */
  $$('[data-go]').forEach(function (b) {
    b.onclick = function () {
      var to = b.getAttribute('data-go');
      if (to === 'teach') startTeacher();
      else if (to === 'join') { show('v-join'); fillClasses(); }
      else show('v-home');
    };
  });
  $('#jGo').onclick = joinRoom;
  $('#jCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') joinRoom(); });
  $$('#modes button').forEach(function (b) { b.onclick = function () { setMode(b.getAttribute('data-m')); }; });
  $$('#papers button').forEach(function (b) { b.onclick = function () { setPaper(b.getAttribute('data-p')); }; });
  $('#leave').onclick = function () {
    if (!confirm(role === 'teacher' ? 'End the session for everyone?' : 'Leave the room?')) return;
    if (role === 'teacher') { broadcast({ t: 'kicked' }); T.rooms.forEach(function (r) { r.end(); }); T.rooms = []; T.students = {}; }
    else if (S.room) { S.room.close(); S.room = null; S.code = ''; }
    show('v-home');
  };
  $('#mclose').onclick = function () { $('#modal').classList.remove('show'); };

  window.addEventListener('resize', function () {
    if (board) board.resize();
    if (viewBoard) viewBoard.resize();
  });

  /* undo / clear mirroring */
  function onUndo() { if (role === 'teacher') broadcast({ t: 'u' }); else if (role === 'student' && !S.locked && S.room) S.room.send({ t: 'u' }); }
  function onClear() { if (role === 'teacher') broadcast({ t: 'c' }); else if (role === 'student' && !S.locked && S.room) S.room.send({ t: 'c' }); }

  if (location.hash === '#teacher') startTeacher();
  else if (location.hash === '#join') { show('v-join'); fillClasses(); }

  window.STUDIO = { T: T, S: S, get board() { return board; } };
})();
