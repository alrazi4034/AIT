/* ==========================================================================
   live-app.js  ·  Technical Drawing Live: rooms, lessons, quiz race
   ========================================================================== */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var toast = function (m, ms) {
    var t = $('#toast'); t.textContent = m; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, ms || 2800);
  };

  /* ---------------- relay ---------------- */
  var RELAY = 'wss://td-live-relay.bara2-relay-5e285c.workers.dev';
  var PROTO = 'bara2-v1';
  var MAX = 10;

  function randCode() {
    var n = new Uint16Array(1);
    do { crypto.getRandomValues(n); } while (n[0] >= 60000);
    return String(n[0] % 10000).padStart(4, '0');
  }
  function randKey() {
    var a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }

  function HostRoom(code, key, on) {
    var self = this;
    this.code = code; this.key = key; this.guests = {}; this.open = false; this.dead = false;
    var ws = this.ws = new WebSocket(RELAY + '/v1/room/' + code + '/host');
    ws.onmessage = function (e) {
      var d; try { d = JSON.parse(e.data); } catch (err) { return; }
      if (d.op === 'fail') { self.dead = true; on.fail(d.reason || ''); return; }
      if (d.op === 'ready') { self.open = true; on.ready(); return; }
      if (d.op === 'join') {
        self.guests[d.id] = self.makeGuest(d.id, ws, on);
        on.join(self.guests[d.id]);
        return;
      }
      if (d.op === 'gone') {
        var gg = self.guests[d.id];
        delete self.guests[d.id];
        on.gone(d.id, gg);
        return;
      }
      if (d.op === 'data') {
        var g2 = self.guests[d.id];
        if (!g2) {                       // the relay can deliver the first packet before the join event
          g2 = self.guests[d.id] = self.makeGuest(d.id, ws, on);
          on.join(g2);
        }
        on.data(g2, d.body);
      }
    };
    ws.onclose = function () { if (!self.dead) { self.dead = true; on.close && on.close(); } };
    ws.onerror = function () { };
  }
  HostRoom.prototype.makeGuest = function (id, ws, on) {
    return {
      id: id,
      send: function (m) {
        if (ws.readyState === 1) ws.send(JSON.stringify({ op: 'data', id: id, body: m }));
      },
      drop: function () { try { ws.send(JSON.stringify({ op: 'drop', id: id })); } catch (err) { } }
    };
  };
  HostRoom.prototype.sendAll = function (m) {
    for (var k in this.guests) this.guests[k].send(m);
  };
  HostRoom.prototype.count = function () { return Object.keys(this.guests).length; };
  HostRoom.prototype.end = function () { try { this.ws.send(JSON.stringify({ op: 'end' })); } catch (e) { } };

  function GuestRoom(code, on) {
    var self = this;
    this.code = code; this.dead = false; this.open = false;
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
  GuestRoom.prototype.send = function (m) {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify({ op: 'data', body: m }));
  };
  GuestRoom.prototype.close = function () { try { this.ws.close(); } catch (e) { } };

  /* ---------------- shared bits ---------------- */
  var CARS = ['🚗', '🏎️', '🚙', '🚕', '🚌', '🛻', '🚓', '🚑', '🚒', '🏍️'];

  function show(id) {
    $$('.view').forEach(function (v) { v.classList.remove('show'); });
    var v = $('#' + id);
    if (v) v.classList.add('show');
    if (id === 'v-student' || id === 'v-teacher') { setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 60); }
  }
  function openModal(html) {
    $('#mbody').innerHTML = html;
    $('#modal').classList.add('show');
  }
  function closeModal() { $('#modal').classList.remove('show'); }
  $('#mclose').onclick = closeModal;
  $('#modal').onclick = function (e) { if (e.target === $('#modal')) closeModal(); };

  $$('[data-go]').forEach(function (b) {
    b.onclick = function () {
      var to = b.getAttribute('data-go');
      if (to === 'teacher') startTeacher();
      else if (to === 'join') { show('v-join'); fillClasses(); }
      else show('v-home');
    };
  });

  /* ======================================================================
     ROSTER
     ====================================================================== */
  function fillClasses() {
    var sel = $('#jClass'), data = window.PQ_CLASSES || {};
    if (sel.options.length > 1) return;
    Object.keys(data).sort().forEach(function (k) {
      var o = document.createElement('option');
      o.value = k; o.textContent = 'Class ' + k;
      sel.appendChild(o);
    });
  }
  $('#jClass').onchange = function () {
    var data = window.PQ_CLASSES || {};
    var list = data[this.value] || [];
    var sel = $('#jName');
    sel.innerHTML = '';
    var o0 = document.createElement('option');
    o0.value = ''; o0.textContent = list.length ? 'Choose your name' : 'No names in this class';
    sel.appendChild(o0);
    list.forEach(function (n) {
      var o = document.createElement('option');
      o.value = n; o.textContent = n;
      sel.appendChild(o);
    });
  };

  /* ======================================================================
     STUDENT
     ====================================================================== */
  var St = {
    sid: null, name: '', cls: '', code: '', room: null, board: null,
    lesson: null, phase: 'idle', timerEnd: 0, quiz: null, answered: -1,
    score: 0, tries: 0, lastSend: 0, dirty: false, retry: 0
  };

  function sid() {
    var s = null;
    try { s = localStorage.getItem('td-live-sid'); } catch (e) { }
    if (!s) {
      s = 's' + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem('td-live-sid', s); } catch (e) { }
    }
    return s;
  }

  function initStudentBoard() {
    if (St.board) return;
    var b = new TD.Board($('#sCanvas'), { readonly: false, paper: 'grid', sheet: { border: true, title: true } });
    b.onHud = function (t) { $('#sHud').textContent = t; };
    b.onChange = function () { scheduleSend(); };
    St.board = b;
    // geometry options
    var side = $('.sside');
    var geo = document.createElement('div');
    geo.className = 'hintbox';
    geo.style.background = '#f4f8ff';
    geo.style.borderColor = '#c9dcff';
    geo.style.color = '#33507f';
    geo.innerHTML = '<b>Set square</b><br><select id="sSetKind" style="margin-top:5px;font-size:14px;padding:7px">' +
      '<option value="30-60-90">30-60-90</option><option value="45-45-90">45-45-90</option></select>' +
      '';
    side.insertBefore(geo, $('#sHint'));
    $('#sSetKind').onchange = function () { St.board.setGeoOption('setKind', this.value); };

    $$('.stools [data-tool]').forEach(function (b2) {
      b2.onclick = function () {
        $$('.stools [data-tool]').forEach(function (x) { x.classList.remove('on'); });
        b2.classList.add('on');
        St.board.setTool(b2.getAttribute('data-tool'));
      };
    });
    $$('#sColors .swatch').forEach(function (sw) {
      sw.onclick = function () {
        $$('#sColors .swatch').forEach(function (x) { x.classList.remove('on'); });
        sw.classList.add('on');
        St.board.setColor(sw.getAttribute('data-color'));
      };
    });
    $$('#sSizes button').forEach(function (sb) {
      sb.onclick = function () {
        $$('#sSizes button').forEach(function (x) { x.classList.remove('on'); });
        sb.classList.add('on');
        St.board.setWidth(parseFloat(sb.getAttribute('data-w')));
      };
    });
    $('#sUndo').onclick = function () { St.board.undo(); };
    $('#sRedo').onclick = function () { St.board.redo(); };
    $('#sClear').onclick = function () {
      if (confirm('Clear your whole sheet?')) St.board.clear();
    };
    $('#sZoomIn').onclick = function () { St.board.zoomBy(1.2); };
    $('#sZoomOut').onclick = function () { St.board.zoomBy(1 / 1.2); };
    $('#sZoomFit').onclick = function () { St.board.fit(); };
    $('#sLeave').onclick = function () {
      if (!confirm('Leave the room?')) return;
      St.room && St.room.close();
      St.room = null; show('v-home');
    };
  }

  function scheduleSend() {
    St.dirty = true;
    if (St.phase === 'quiz') return;
    var now = Date.now();
    if (now - St.lastSend < 4000) {
      if (!St._t) St._t = setTimeout(function () { St._t = null; flushSend(); }, 4000 - (now - St.lastSend));
      return;
    }
    flushSend();
  }
  function flushSend() {
    if (!St.dirty || !St.room || !St.board) return;
    St.dirty = false; St.lastSend = Date.now();
    try {
      var img = St.board.thumbnail(660, 466);
      St.room.send({ t: 'draw', img: img });
      $('#sNet').textContent = 'synced';
      $('#sDot').className = 'dot live';
    } catch (e) { }
  }

  function joinRoom() {
    var code = ($('#jCode').value || '').replace(/\D/g, '').slice(0, 4);
    var cls = $('#jClass').value, name = $('#jName').value;
    if (code.length !== 4) { $('#jMsg').textContent = 'Enter the 4-digit code from the board.'; return; }
    if (!cls || !name) { $('#jMsg').textContent = 'Choose your class and your name.'; return; }
    St.code = code; St.cls = cls; St.name = name; St.sid = sid();
    $('#jMsg').textContent = 'Connecting…';
    $('#jGo').disabled = true;
    initStudentBoard();
    connectStudent();
  }

  function connectStudent() {
    if (St.room) { try { St.room.close(); } catch (e) { } }
    St.room = new GuestRoom(St.code, {
      ready: function () {
        $('#jGo').disabled = false;
        $('#jMsg').textContent = '';
        show('v-student');
        $('#sWho').textContent = St.name + ' · ' + St.cls;
        $('#sNet').textContent = 'connected';
        $('#sDot').className = 'dot live';
        St.room.send({ t: 'hello', sid: St.sid, name: St.name, cls: St.cls });
        setTimeout(function () {
          if (St.room && St.room.open) St.room.send({ t: 'hello', sid: St.sid, name: St.name, cls: St.cls });
        }, 1400);
        St.retry = 0;
      },
      data: function (m) { studentMsg(m); },
      fail: function (reason) {
        $('#jGo').disabled = false;
        var map = {
          full: 'This room is full (10 devices). Use another code from the board.',
          missing: 'No room with this code. Check the code on the board.',
          expired: 'This room has expired. Ask your teacher for a new code.',
          ended: 'The teacher ended this session.',
          busy: 'This code is not available. Check the board.'
        };
        var txt = map[reason] || 'Could not connect. Check the internet and try again.';
        if (reason === 'missing' || reason === 'busy' || reason === 'expired') {
          show('v-join');
          $('#jMsg').textContent = txt;
          St.room = null;
          return;
        }
        if (reason === 'ended') {
          show('v-home');
          toast('The teacher ended the session.', 5000);
          St.room = null; St.code = '';
          return;
        }
        if (reason === 'full') {
          show('v-join');
          $('#jMsg').textContent = txt;
          St.room = null;
          return;
        }
        toast(txt);
        if (St.phase !== 'idle') retrySoon();
      },
      close: function () {
        $('#sDot').className = 'dot off';
        $('#sNet').textContent = 'reconnecting…';
        retrySoon();
      }
    });
  }

  function retrySoon() {
    if (St.retry > 40) { toast('Connection lost. Reload the page and join again.', 6000); return; }
    St.retry++;
    clearTimeout(St._r);
    St._r = setTimeout(function () {
      if (!St.code) return;
      connectStudent();
    }, 2500);
  }

  function studentMsg(m) {
    if (!m || !m.t) return;
    if (m.t === 'state') {
      St.lastState = m;
      St.phase = m.phase;
      St.timerEnd = m.end || 0;
      $('#sStep').textContent = m.note || '';
      if (m.lessonTitle) $('#sLesson').textContent = m.lessonTitle;
      if (m.phase === 'idle') {
        $('#sLesson').textContent = 'Waiting for the teacher…';
        $('#sStep').textContent = 'You are connected';
      }
      St.mode = m.mode || 'practice';
      var hb = $('#sHint'); if (hb) hb.classList.toggle('hidden', St.mode === 'practice');
      if (St.board) {
        St.board.setLocked(!!m.locked);
        if (St.lesson && St.mode === 'teach' && m.rs != null && m.rs >= 0) St.board.setReveal(m.rs, m.rl, null);
        if (St.mode === 'practice') St.board.setReveal(-1, -1, null);
      }
      renderStudentSteps(St.mode === 'teach' ? (m.step || 0) : -2);
      tickStudent();
      return;
    }
    if (m.t === 'lesson') {
      St.lesson = m.lesson;
      if (St.board) {
        St.board.setPaper(m.lesson.paper || 'grid', m.lesson.sheet || { border: true, title: true });
        St.board.setSolution(m.lesson.steps || []);
        St.board.fit();
      }
      $('#sLesson').textContent = m.lesson.title;
      $('#sHint').innerHTML = esc(m.lesson.hint || '') || 'Draw with the mouse.';
      var ls = St.lastState;
      if (St.board && ls && ls.rs != null && ls.rs >= 0) St.board.setReveal(ls.rs, ls.rl, null);
      renderStudentSteps(ls ? (ls.step || 0) : 0);
      return;
    }
    if (m.t === 'reveal') {
      if (St.board) St.board.setReveal(m.step, m.line, m.hl || null);
      renderStudentSteps(m.step);
      return;
    }
    if (m.t === 'showcase') {
      var box = $('#sShowcase');
      box.classList.remove('hidden');
      box.innerHTML = '<b>Look at ' + esc(m.name) + '</b><img src="' + m.img +
        '" style="width:100%;border-radius:10px;margin-top:6px;border:1px solid #e2e8f5">';
      return;
    }
    if (m.t === 'hideshow') { $('#sShowcase').classList.add('hidden'); return; }
    if (m.t === 'quiz') {
      St.phase = 'quiz';
      St.quiz = m;
      St.answered = -1;
      renderStudentQuiz(m);
      return;
    }
    if (m.t === 'quizres') {
      if (St.board) St.board.setLocked(false);
      var fb = $('#qFeedback');
      if (fb) {
        fb.textContent = m.correct ? 'Correct! +' + m.pts + ' points' : 'Not correct. The answer was ' + 'ABCD'[m.ans];
        fb.style.color = m.correct ? '#0e8064' : '#c0304a';
      }
      St.score = m.score;
      return;
    }
    if (m.t === 'quizend') {
      if (St.board) St.board.setLocked(false);
      St.quiz = null;
      openModal('<h2>Quiz finished</h2><p class="mu">Your score: <b style="font-size:24px;color:#2f6fde">' +
        St.score + '</b> points</p><p class="mu small">Well done. Wait for your teacher.</p>');
      St.phase = 'idle';
      return;
    }
    if (m.t === 'kicked') {
      St.room && St.room.close();
      show('v-home');
      toast('Your teacher removed you from the room.');
    }
  }

  function renderStudentSteps(now) {
    var box = $('#sSteps');
    if (!St.lesson) { box.innerHTML = '<li>Wait for your teacher.</li>'; return; }
    if (now === -2) {
      box.innerHTML = '<li class="now" style="font-size:15px">' + esc(St.lesson.task || 'Draw on the sheet.') + '</li>';
      return;
    }
    box.innerHTML = St.lesson.steps.map(function (s, i) {
      var cls = i < now ? 'done' : i === now ? 'now' : '';
      return '<li class="' + cls + '">' + esc(s.note) + '</li>';
    }).join('');
  }

  function renderStudentQuiz(m) {
    var q = m.q;
    var html = '<div style="text-align:center;font-weight:700;color:#2f6fde;font-size:15px">Question ' + (m.idx + 1) + ' of ' + m.total + '</div>' +
      '<div class="qfig" style="margin-top:8px">' + (q.f || '') + '</div>' +
      '<div class="qtext">' + esc(q.q) + '</div>' +
      '<div class="optrow">' + q.o.map(function (o, i) {
        return '<button class="opt ' + 'abcd'[i] + '" data-i="' + i + '" style="border:0;text-align:left;cursor:pointer">' +
          '<span class="k">' + 'ABCD'[i] + '</span><span>' + esc(o) + '</span></button>';
      }).join('') + '</div>' +
      '<div id="qFeedback" style="margin-top:10px;font-weight:600;min-height:22px"></div>' +
      '<div class="qbar" style="margin-top:6px"><i id="sQBar" style="width:100%"></i></div>';
    openModal(html);
    $$('#mbody .opt').forEach(function (b) {
      b.onclick = function () {
        if (St.answered >= 0) return;
        St.answered = parseInt(b.getAttribute('data-i'), 10);
        $$('#mbody .opt').forEach(function (x) { x.style.opacity = .45; });
        b.style.opacity = 1; b.style.outline = '4px solid #fff';
        St.room.send({ t: 'ans', i: St.answered, ms: Date.now() });
        $('#qFeedback').textContent = 'Answer sent. Wait for the others…';
        $('#qFeedback').style.color = '#5a6683';
      };
    });
    if (St.board) St.board.setLocked(true);
    St.quizStart = Date.now();
    St.quizEnd = m.end;
  }

  function tickStudent() {
    var el = $('#sTimer');
    if (St.phase === 'draw' && St.timerEnd) {
      el.classList.remove('hidden');
      var left = Math.max(0, Math.round((St.timerEnd - Date.now()) / 1000));
      el.textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
      el.classList.toggle('warn', left <= 30);
    } else {
      el.classList.add('hidden');
    }
    if (St.quiz && St.quizEnd && $('#sQBar')) {
      var tot = (St.quizEnd - St.quizStart) || 1;
      var p = Math.max(0, (St.quizEnd - Date.now()) / tot);
      $('#sQBar').style.width = (p * 100) + '%';
      if (p <= 0 && St.answered < 0 && !St._autoClose) {
        St._autoClose = 1;
        $('#qFeedback').textContent = 'Time is up.';
      }
    }
  }
  setInterval(tickStudent, 500);

  $('#jGo').onclick = joinRoom;
  $('#jCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') joinRoom(); });

  /* ======================================================================
     TEACHER
     ====================================================================== */
  var H = {
    rooms: [], students: {}, lesson: null, step: 0, line: -1,
    phase: 'idle', timerEnd: 0, quiz: null, sel: null, tick: 0, board: null,
    mode: 'practice'
  };

  function startTeacher() {
    show('v-teacher');
    if (!H.board) {
      H.board = new TD.Board($('#tCanvas'), { readonly: true, paper: 'grid', sheet: { border: true, title: true } });
    }
    renderLessons();
    renderStudents();
    if (!H.rooms.length) openRooms(3);
    $('#qBankInfo').textContent = 'Question bank: ' + (window.LIVE_QUIZ || []).length + ' questions, grades 5-8.';
  }

  function openRooms(n) {
    var codes = [];
    for (var i = 0; i < n; i++) {
      var code = randCode();
      while (codes.indexOf(code) >= 0) code = randCode();
      codes.push(code);
      addRoom(code);
    }
  }

  function addRoom(code) {
    var room = new HostRoom(code, randKey(), {
      ready: function () { renderCodes(); },
      join: function (g) {
        renderCodes();
      },
      gone: function (id, g) {
        for (var k in H.students) if (H.students[k].conn === g) {
          H.students[k].online = false;
          H.students[k].conn = null;
        }
        renderCodes(); renderStudents();
      },
      data: function (g, m) { hostMsg(g, m); },
      fail: function (reason) {
        toast('Room ' + code + ': ' + (reason || 'closed'), 4000);
      },
      close: function () { }
    });
    H.rooms.push(room);
    renderCodes();
    return room;
  }

  function renderCodes() {
    var box = $('#tCodes');
    box.innerHTML = H.rooms.map(function (r, i) {
      var n = r.count();
      var full = n >= MAX;
      return '<div class="codechip" style="' + (full ? 'background:linear-gradient(135deg,#ef4d68,#ff7d94)' : '') + '">' +
        r.code + '<small>room ' + (i + 1) + ' · ' + n + '/' + MAX + ' devices' + (full ? ' · FULL' : '') + '</small></div>';
    }).join('');
  }

  function hostMsg(g, m) {
    if (!m || !m.t) return;
    if (m.t === 'hello') {
      var s = H.students[m.sid];
      if (!s) {
        s = H.students[m.sid] = {
          sid: m.sid, name: m.name || 'Student', cls: m.cls || '', thumb: null,
          score: 0, answers: 0, online: true, conn: null, joined: Date.now()
        };
      }
      s.name = m.name || s.name; s.cls = m.cls || s.cls;
      s.conn = g; s.online = true;
      g.sid = m.sid;
      if (H.lesson) g.send({ t: 'lesson', lesson: H.lesson });
      sendState(s);
      renderStudents(); renderCodes();
      return;
    }
    if (m.t === 'draw') {
      var st = H.students[g.sid];
      if (!st) return;
      st.thumb = m.img;
      st.drawAt = Date.now();
      if (!H._galT) H._galT = setTimeout(function () { H._galT = null; renderStudents(); renderGallery(); }, 900);
      return;
    }
    if (m.t === 'ans') {
      if (!H.quiz || !H.quiz.live) return;
      var su = H.students[g.sid];
      if (!su || H.quiz.answers[g.sid] != null) return;
      H.quiz.answers[g.sid] = { i: m.i, at: Date.now() };
      su.answers = (su.answers || 0) + 1;
      renderQuizCounts();
      var n = Object.keys(H.quiz.answers).length;
      var online = Object.keys(H.students).filter(function (k) { return H.students[k].online; }).length;
      if (n >= online) setTimeout(revealAnswer, 400);
      return;
    }
  }

  function forEachStudent(fn) {
    Object.keys(H.students).forEach(function (k) { fn(H.students[k], k); });
  }
  function broadcast(m) { H.rooms.forEach(function (r) { r.sendAll(m); }); }
  function sendState(s) {
    var note = '';
    if (H.lesson && H.mode === 'practice') note = H.lesson.task || 'Draw on the sheet.';
    else if (H.lesson && H.lesson.steps[H.step]) note = H.lesson.steps[H.step].note;
    var msg = {
      t: 'state', phase: H.phase, step: H.step, line: H.line, note: note,
      lessonTitle: H.lesson ? H.lesson.title : '',
      rs: (H.lesson && H.mode === 'teach') ? H.step : -1, rl: (H.lesson && H.mode === 'teach') ? H.line : -1,
      mode: H.mode, task: H.lesson ? (H.lesson.task || '') : '',
      end: H.timerEnd || 0, locked: H.phase === 'quiz'
    };
    if (s && s.conn) s.conn.send(msg); else broadcast(msg);
  }

  /* ---------------- teacher: students rail ---------------- */
  function renderStudents() {
    var list = Object.keys(H.students).map(function (k) { return H.students[k]; })
      .sort(function (a, b) { return (b.score || 0) - (a.score || 0) || a.name.localeCompare(b.name); });
    var n = list.length;
    $('#tCount').textContent = n + (n === 1 ? ' student' : ' students');
    $('#tCount2').textContent = n;
    var box = $('#tStudents');
    if (!n) { box.innerHTML = '<div class="empty">Waiting for students to join…</div>'; return; }
    box.innerHTML = list.map(function (s) {
      var badge = H.phase === 'quiz' ? (s.answers || 0) + ' ans' : (s.thumb ? 'drawing' : 'joined');
      var cls = s.online ? (s.thumb ? 'ok' : 'wait') : '';
      return '<div class="stu" data-sid="' + s.sid + '">' +
        (s.thumb ? '<img src="' + s.thumb + '">' : '<div style="width:58px;height:41px;border-radius:7px;background:#f0f4fd;display:grid;place-items:center;font-size:16px;border:1px solid #dde3f1">👤</div>') +
        '<div style="min-width:0"><div class="nm">' + esc(s.name) + '</div><div class="cl">' + esc(s.cls) +
        (s.online ? '' : ' · offline') + '</div></div>' +
        '<span class="badge ' + cls + '">' + badge + '</span></div>';
    }).join('');
    $$('#tStudents .stu').forEach(function (el) {
      el.onclick = function () { selectStudent(el.getAttribute('data-sid')); };
    });
    renderGallery();
  }

  function selectStudent(sid) {
    H.sel = sid;
    $$('#tStudents .stu').forEach(function (el) { el.classList.toggle('sel', el.getAttribute('data-sid') === sid); });
    var s = H.students[sid];
    if (!s) return;
    if (s.thumb) {
      openModal('<h2>' + esc(s.name) + ' <span class="mu small">' + esc(s.cls) + '</span></h2>' +
        '<img src="' + s.thumb + '" style="width:100%;border-radius:12px;border:1px solid #e1e5f2;margin-top:8px">' +
        '<div class="row" style="margin-top:10px"><button class="btn" id="mShow">Show to the class</button>' +
        '<button class="btn lt" id="mClose2">Close</button></div>');
      $('#mShow').onclick = function () {
        broadcast({ t: 'showcase', name: s.name, img: s.thumb });
        toast('Shown on every student screen');
      };
      $('#mClose2').onclick = closeModal;
    } else {
      toast(s.name + ' has not drawn yet.');
    }
  }

  function renderGallery() {
    var box = $('#tGallery');
    if (!box) return;
    var list = Object.keys(H.students).map(function (k) { return H.students[k]; })
      .filter(function (s) { return !!s.thumb; });
    $('#tGalCount').textContent = list.length ? '(' + list.length + ')' : '';
    if (!list.length) { box.innerHTML = '<div class="empty">No drawings yet.</div>'; return; }
    box.innerHTML = list.map(function (s) {
      return '<div class="gal" data-sid="' + s.sid + '"><img src="' + s.thumb + '">' +
        '<div class="cap"><b>' + esc(s.name) + '</b><span class="mu">' + esc(s.cls) + '</span></div></div>';
    }).join('');
    $$('#tGallery .gal').forEach(function (el) {
      el.onclick = function () { selectStudent(el.getAttribute('data-sid')); };
    });
  }

  /* ---------------- teacher: lessons ---------------- */
  function renderLessons() {
    var g = parseInt($('#tGrade').value, 10) || 0;
    var list = (window.LIVE_LESSONS || []).filter(function (l) { return !g || l.grade === g; });
    $('#tLessons').innerHTML = list.map(function (l) {
      return '<button class="lcard" data-id="' + l.id + '">' +
        '<span class="gchip g' + l.grade + '">G' + l.grade + '</span>' +
        '<b>' + esc(l.title) + '</b><span>' + esc(l.task || l.sub) + '</span></button>';
    }).join('');
    $$('#tLessons .lcard').forEach(function (el) {
      el.onclick = function () { openLesson(el.getAttribute('data-id')); };
    });
  }
  $('#tGrade').onchange = renderLessons;

  function openLesson(id) {
    var l = (window.LIVE_LESSONS || []).filter(function (x) { return x.id === id; })[0];
    if (!l) return;
    H.lesson = l; H.step = 0; H.line = -1; H.phase = 'practice'; H.timerEnd = 0; H.mode = 'practice';
    $('#tLessonTitle').textContent = l.title;
    $('#tLessonSub').textContent = l.goal;
    $('#tRun').style.display = '';
    $('#tab-lesson').classList.add('running');
    var bk = $('#tBack'); if (bk) bk.style.display = '';
    H.board.setPaper(l.paper || 'grid', l.sheet || { border: true, title: true });
    H.board.setSolution(l.steps);
    H.board.setReveal(-1, -1, null);
    H.board.fit();
    renderTeacherSteps();
    broadcast({ t: 'lesson', lesson: l });
    sendState();
    renderMode();
    toast('Activity open on every screen');
  }

  function renderMode() {
    var teach = H.mode === 'teach';
    var pr = $('#tPractice'), te = $('#tTeach'), row = $('#tRevealRow');
    if (pr) pr.classList.toggle('on', !teach);
    if (te) te.classList.toggle('on', teach);
    if (row) row.style.display = teach ? '' : 'none';
    if (H.board) H.board.setReveal(teach ? H.step : -1, teach ? H.line : -1, null);
  }

  function renderTeacherSteps() {
    var box = $('#tSteps');
    if (!H.lesson) { box.innerHTML = ''; return; }
    box.innerHTML = H.lesson.steps.map(function (s, i) {
      var cls = i < H.step ? 'done' : i === H.step ? 'now' : '';
      return '<div class="stp ' + cls + '" data-i="' + i + '"><span class="n">' + (i + 1) + '</span>' +
        '<span class="txt">' + esc(s.note) + '</span></div>';
    }).join('');
    $$('#tSteps .stp').forEach(function (el) {
      el.onclick = function () {
        var i = parseInt(el.getAttribute('data-i'), 10);
        H.step = i; H.line = -1;
        H.board.setReveal(H.step, H.line, null);
        broadcast({ t: 'reveal', step: H.step, line: H.line });
        sendState(); renderTeacherSteps();
      };
    });
  }

  function revealNext() {
    if (!H.lesson) { toast('Open a lesson first.'); return; }
    var st = H.lesson.steps[H.step];
    if (!st) { toast('This is the last step.'); return; }
    if (H.line + 1 < st.lines.length) {
      H.line++;
    } else if (H.step + 1 < H.lesson.steps.length) {
      H.step++; H.line = 0;
    } else { toast('The drawing is complete.'); return; }
    var hl = H.lesson.steps[H.step].lines[H.line] || null;
    H.board.setReveal(H.step, H.line, hl);
    broadcast({ t: 'reveal', step: H.step, line: H.line, hl: hl });
    sendState(); renderTeacherSteps();
  }

  $('#tPractice').onclick = function () {
    H.mode = 'practice'; H.step = 0; H.line = -1;
    renderMode(); renderTeacherSteps(); sendState();
    broadcast({ t: 'reveal', step: -1, line: -1 });
    toast('Free drawing: students draw with the tools');
  };
  $('#tTeach').onclick = function () {
    H.mode = 'teach'; H.step = 0; H.line = -1;
    renderMode(); renderTeacherSteps(); sendState();
    toast('Step by step: reveal your solution one line at a time');
  };
  $('#tReveal').onclick = revealNext;
  $('#tRevealStep').onclick = function () {
    if (!H.lesson) return;
    var st = H.lesson.steps[H.step];
    H.line = st.lines.length - 1;
    H.board.setReveal(H.step, H.line, null);
    broadcast({ t: 'reveal', step: H.step, line: H.line });
    sendState(); renderTeacherSteps();
  };
  $('#tRevealAll').onclick = function () {
    if (!H.lesson) return;
    H.step = H.lesson.steps.length - 1;
    H.line = H.lesson.steps[H.step].lines.length - 1;
    H.board.setReveal(H.step, H.line, null);
    broadcast({ t: 'reveal', step: H.step, line: H.line });
    sendState(); renderTeacherSteps();
  };
  $('#tBack').onclick = function () {
    $('#tab-lesson').classList.remove('running');
    $('#tBack').style.display = 'none';
    $('#tRun').style.display = 'none';
  };
  $('#tOpen').onclick = function () {
    var first = $$('#tLessons .lcard')[0];
    if (H.lesson) openLesson(H.lesson.id);
    else if (first) openLesson(first.getAttribute('data-id'));
    else toast('No lesson for this grade.');
  };

  $('#tDrawTime').onclick = function () {
    if (!H.lesson) { toast('Open a lesson first.'); return; }
    var min = parseInt($('#tMinutes').value, 10) || 5;
    H.phase = 'draw';
    H.timerEnd = Date.now() + min * 60000;
    sendState();
    toast('Drawing time started: ' + min + ' minutes');
  };
  $('#tStopDraw').onclick = function () {
    H.phase = 'review'; H.timerEnd = 0;
    sendState();
    toast('Drawing time stopped. Review the drawings.');
  };

  /* ---------------- teacher: quiz ---------------- */
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  $('#qStart').onclick = function () {
    var g = parseInt($('#qGrade').value, 10) || 0;
    var n = parseInt($('#qCount').value, 10) || 10;
    var secs = parseInt($('#qSecs').value, 10) || 30;
    var pool = (window.LIVE_QUIZ || []).filter(function (q) { return !g || q.g === g; });
    if (!pool.length) { toast('No questions for this grade.'); return; }
    shuffle(pool);
    var list = pool.slice(0, Math.min(n, pool.length));
    H.quiz = { list: list, idx: -1, secs: secs, answers: {}, live: false, reveal: false };
    forEachStudent(function (s) { s.score = 0; s.answers = 0; });
    $('#qSetup').classList.add('hidden');
    $('#qRun').classList.remove('hidden');
    switchTab('quiz');
    nextQuestion();
  };

  function nextQuestion() {
    var Q = H.quiz;
    if (!Q) return;
    Q.idx++;
    if (Q.idx >= Q.list.length) return finishQuiz();
    Q.answers = {};
    Q.reveal = false;
    Q.q = Q.list[Q.idx];
    Q.startAt = Date.now();
    Q.endAt = Date.now() + Q.secs * 1000;
    Q.live = true;
    $('#qProg').textContent = 'Question ' + (Q.idx + 1) + ' of ' + Q.list.length;
    $('#qFig').innerHTML = Q.q.f || '';
    $('#qText').textContent = Q.q.q;
    $('#qOpts').innerHTML = Q.q.o.map(function (o, i) {
      return '<div class="opt ' + 'abcd'[i] + '"><span class="k">' + 'ABCD'[i] + '</span><span>' + esc(o) +
        '</span><span class="cnt" id="c' + i + '">0</span></div>';
    }).join('');
    $('#qBar').style.width = '100%';
    $('#qAnswered').textContent = '0 answers';
    $('#qLeader').style.display = 'none';
    $('#qNext').disabled = true;
    broadcast({ t: 'quiz', idx: Q.idx, total: Q.list.length, q: { q: Q.q.q, o: Q.q.o, f: Q.q.f }, secs: Q.secs, end: Q.endAt });
  }

  function renderQuizCounts() {
    var Q = H.quiz; if (!Q) return;
    var counts = [0, 0, 0, 0];
    Object.keys(Q.answers).forEach(function (k) { var a = Q.answers[k]; if (a && a.i >= 0) counts[a.i]++; });
    for (var i = 0; i < 4; i++) { var el = $('#c' + i); if (el) el.textContent = counts[i]; }
    $('#qAnswered').textContent = Object.keys(Q.answers).length + ' answers';
  }

  function revealAnswer() {
    var Q = H.quiz;
    if (!Q || !Q.live) return;
    Q.live = false;
    var ans = Q.q.a;
    var box = $('#qOpts').children[ans];
    if (box) box.classList.add('correct');
    var secs = Q.secs * 1000;
    Object.keys(H.students).forEach(function (k) {
      var s = H.students[k], a = Q.answers[k];
      var correct = a && a.i === ans;
      var pts = 0;
      if (correct) {
        var left = Math.max(0, Q.endAt - a.at);
        pts = 100 + Math.round(100 * left / secs);
      }
      s.score = (s.score || 0) + pts;
      if (s.conn) s.conn.send({ t: 'quizres', correct: !!correct, pts: pts, ans: ans, score: s.score });
    });
    renderQuizCounts();
    showLeaderboard();
    $('#qNext').disabled = false;
    $('#qNext').textContent = (Q.idx + 1 >= Q.list.length) ? 'Show results' : 'Next question';
    renderStudents();
    renderBoard();
  }

  function showLeaderboard() {
    var list = Object.keys(H.students).map(function (k) { return H.students[k]; })
      .sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
    $('#qLeader').style.display = '';
    $('#qLeaderList').innerHTML = list.slice(0, 10).map(function (s, i) {
      return '<div class="r"><span class="pos">' + (i + 1) + '</span><span>' + esc(s.name) +
        '</span><b>' + (s.score || 0) + '</b></div>';
    }).join('') || '<div class="empty">No students yet.</div>';
  }

  $('#qNext').onclick = function () { nextQuestion(); };
  $('#qSkip').onclick = function () {
    if (!H.quiz) return;
    H.quiz.live = false;
    nextQuestion();
  };

  function finishQuiz() {
    var list = Object.keys(H.students).map(function (k) { return H.students[k]; })
      .sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
    broadcast({ t: 'quizend' });
    switchTab('board');
    renderBoard();
    var top = list.slice(0, 3);
    openModal('<h2>🏁 Race finished</h2>' + (top.length ? '<div class="podium">' +
      top.map(function (s, i) {
        return '<div class="pod g' + (i + 1) + '"><div class="em">' + ['🥇', '🥈', '🥉'][i] + '</div>' +
          '<b>' + esc(s.name) + '</b><div class="mu small">' + (s.score || 0) + ' points</div></div>';
      }).join('') + '</div>' : '<p class="mu">No students in the room.</p>') +
      '<div class="row" style="margin-top:14px;justify-content:center"><button class="btn lt" id="mClose3">Close</button></div>');
    $('#mClose3').onclick = function () { closeModal(); $('#qRun').classList.add('hidden'); $('#qSetup').classList.remove('hidden'); H.quiz = null; };
  }

  /* ---------------- teacher: race board ---------------- */
  function renderBoard() {
    var list = Object.keys(H.students).map(function (k) { return H.students[k]; })
      .sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
    var max = Math.max(1, list.length ? (list[0].score || 0) : 1);
    var box = $('#raceBox');
    if (!list.length) { box.innerHTML = '<div class="empty">Start a quiz to see the race.</div>'; }
    else {
      box.innerHTML = list.map(function (s, i) {
        var pct = Math.max(2, Math.round((s.score || 0) / max * 88));
        return '<div class="track"><span class="nm">' + esc(s.name) + '</span>' +
          '<span class="car" style="left:' + pct + '%">' + CARS[i % CARS.length] + '</span>' +
          '<span class="flag">🏁</span></div>';
      }).join('');
    }
    $('#podium').innerHTML = list.slice(0, 3).map(function (s, i) {
      return '<div class="pod g' + (i + 1) + '"><div class="em">' + ['🥇', '🥈', '🥉'][i] + '</div>' +
        '<b>' + esc(s.name) + '</b><div class="mu small">' + (s.score || 0) + ' points</div></div>';
    }).join('');
    $('#boardList').innerHTML = list.map(function (s, i) {
      return '<div class="r"><span class="pos">' + (i + 1) + '</span><span>' + esc(s.name) +
        ' <span class="mu small">' + esc(s.cls) + '</span></span><b>' + (s.score || 0) + '</b></div>';
    }).join('') || '<div class="empty">No students yet.</div>';
  }

  /* ---------------- teacher: tabs + timers ---------------- */
  function switchTab(name) {
    $$('#tTabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === name); });
    ['lesson', 'quiz', 'board'].forEach(function (k) {
      var el = $('#tab-' + k);
      if (el) el.classList.toggle('hidden', k !== name);
    });
    if (name === 'board') renderBoard();
  }
  $$('#tTabs button').forEach(function (b) {
    b.onclick = function () { switchTab(b.getAttribute('data-tab')); };
  });

  $('#tEnd').onclick = function () {
    if (!confirm('End the session for every student?')) return;
    broadcast({ t: 'kicked' });
    H.rooms.forEach(function (r) { r.end(); });
    H.rooms = []; H.students = {}; H.lesson = null; H.phase = 'idle';
    renderCodes(); renderStudents(); renderBoard();
    show('v-home');
    toast('Session ended.');
  };

  $('#tShowAll').onclick = function () {
    if (!H.sel) { toast('Pick a student from the list first.'); return; }
    selectStudent(H.sel);
  };

  setInterval(function () {
    if (H.phase === 'draw' && H.timerEnd) {
      var left = Math.max(0, Math.round((H.timerEnd - Date.now()) / 1000));
      $('#tDrawTime').textContent = '⏱ ' + String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
      if (left === 0) {
        H.phase = 'review'; H.timerEnd = 0;
        sendState();
        $('#tDrawTime').textContent = 'Start drawing time';
        toast('Time is up.');
      }
    }
    if (H.quiz && H.quiz.live) {
      var l2 = Math.max(0, Math.round((H.quiz.endAt - Date.now()) / 1000));
      $('#qClock').textContent = l2;
      var p = Math.max(0, (H.quiz.endAt - Date.now()) / (H.quiz.secs * 1000));
      $('#qBar').style.width = (p * 100) + '%';
      if (l2 <= 0) revealAnswer();
    }
    if (H.phase === 'draw' && $('#tGalCount')) renderGallery();
  }, 500);

  /* ---------------- keep the boards sized ---------------- */
  window.addEventListener('resize', function () {
    if (St.board) St.board.resize();
    if (H.board) H.board.resize();
  });

  /* deep links: #teacher opens the teacher screen, #join the student form */
  if (location.hash === '#teacher') startTeacher();
  else if (location.hash === '#join') { show('v-join'); fillClasses(); }

  /* expose for debugging */
  window.TDLIVE = { H: H, St: St };
})();
