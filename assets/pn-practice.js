/* 《零基础钢琴弹奏》 pn-practice: practice mode for the music rest (iPad Air 11"), print sheet, PWA registration.
 *   Every .mt-score[data-etude] gets a "练琴模式" button: full-screen score scaled to the screen, big buttons,
 *   screen wake lock, page turner keys (←/→, PageUp/PageDown, space), MIDI remote (A0 prev, B♭0 play/stop, B0 next),
 *   built-in metronome with ± tempo, 25-minute break reminder. */
(function () {
  'use strict';
  var PN = window.PN = window.PN || {};
  var el = function (t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
  var lock = null;
  function wake(on) {
    try {
      if (on && navigator.wakeLock && !lock) navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }).catch(function () { });
      if (!on && lock) { lock.release(); lock = null; }
    } catch (e) { }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && document.querySelector('.pn-pm')) wake(true); });
  var session = { start: Date.now() };
  /* one practice session spans pages (sessionStorage); a pause of 20+ minutes starts a new one */
  function sessionStart() {
    var now = Date.now(), st = 0, last = 0;
    try { st = +sessionStorage.getItem('pn-sess-start') || 0; last = +sessionStorage.getItem('pn-sess-last') || 0; } catch (e) { }
    if (!st || !last || now - last > 20 * 60000) st = now;
    try { sessionStorage.setItem('pn-sess-start', String(st)); sessionStorage.setItem('pn-sess-last', String(now)); } catch (e) { }
    return st;
  }
  function openPractice(score) {
    var fig = score.closest('figure'), cap = fig && fig.querySelector('figcaption');
    var abc = (score.querySelector('script[type="text/vnd.abc"]') || {}).textContent || '';
    var ov = el('div', 'pn-pm'), bar = el('div', 'pn-pm-bar'), body = el('div', 'pn-pm-body'), host = el('div', 'pn-pm-score');
    var capText = ''; if (cap) { var cc = cap.cloneNode(true); var fn = cc.querySelector('.fignum'); if (fn) fn.remove(); capText = cc.textContent.trim(); }
    var title = el('span', 'pn-pm-title', capText ? capText.split('。')[0] : '练琴模式');
    var bPrev = el('button', 'pn-btn big', '◀ 上一段'), bPlay = el('button', 'pn-btn big', '▶ 示范'), bNext = el('button', 'pn-btn big', '下一段 ▶');
    var bMet = el('button', 'pn-btn big', '节拍器'), bSlow = el('button', 'pn-btn', '−4'), tempo = el('span', 'pn-bpm', ''), bFast = el('button', 'pn-btn', '+4');
    var clock = el('span', 'pn-note pn-pm-clock', ''), bX = el('button', 'pn-btn big', '✕ 退出');
    [title, bPrev, bPlay, bNext, bMet, bSlow, tempo, bFast, clock, bX].forEach(function (x) { bar.appendChild(x); });
    body.appendChild(host); ov.appendChild(bar); ov.appendChild(body); document.body.appendChild(ov);
    document.documentElement.classList.add('pn-pm-open');
    // the metronome counts the meter's beat (3/8 → ♪, 6/8 → ♩., else ♩); Q: may be written in any note value (Q:1/8=96, Q:3/8=60)
    var mm = /M:\s*(\d+\/\d+)/.exec(abc), meter = mm ? mm[1] : '4/4', mp = meter.split('/'), mnum = +mp[0], mden = +mp[1];
    var beatW = PN.meterInfo ? PN.meterInfo(meter).beatNote : ((mden === 8 && mnum % 3 === 0 && mnum > 3) ? 3 / 8 : 1 / mden), bsym = PN.beatSym ? PN.beatSym(meter) : '♩';
    var qm = /Q:\s*(\d+)\s*\/\s*(\d+)\s*=\s*(\d+)/.exec(abc), bpm = qm ? Math.round(+qm[3] * (+qm[1] / +qm[2]) / beatW) : 72, met = null;
    tempo.textContent = bsym + '=' + bpm;
    var W = Math.min(window.innerWidth - 40, 1400);
    try { ABCJS.renderAbc(host, abc, { staffwidth: W - 60, scale: Math.max(1.4, Math.min(2.2, W / 620)), add_classes: true, paddingtop: 10 }); } catch (e) { host.textContent = abc; }
    var psvg = host.querySelector('svg');      // E63: the dot of a lone dotted eighth clear of its flag
    if (psvg && MT.whenShown && MT.fixDots) MT.whenShown(host, function () { try { MT.fixDots(psvg); } catch (e) { } });
    function systems() { var out = []; host.querySelectorAll('svg').forEach(function (svg) { var seen = {}; svg.querySelectorAll('[class*="abcjs-l"]').forEach(function (g) { var m = /abcjs-l(\d+)/.exec(g.getAttribute('class') || ''); if (m && !seen[m[1]]) { seen[m[1]] = 1; out.push(g); } }); }); return out; }
    var idx = 0;
    function go(d) {
      var sy = systems(); if (!sy.length) { body.scrollBy({ top: d * body.clientHeight * 0.8, behavior: 'smooth' }); return; }
      idx = Math.max(0, Math.min(sy.length - 1, idx + d));
      var r = sy[idx].getBoundingClientRect(), br = body.getBoundingClientRect();
      body.scrollBy({ top: r.top - br.top - 16, behavior: 'smooth' });
    }
    function togglePlay() { var b = score.querySelector('button.mt-score-play, button'); if (b) b.click(); }
    function toggleMet() {
      if (met) { met.stop(); met = null; bMet.classList.remove('playing'); return; }
      met = new PN.Metro({ bpm: bpm, meter: meter, accent: true }); met.start(); bMet.classList.add('playing');
    }
    bPrev.onclick = function () { go(-1); }; bNext.onclick = function () { go(1); }; bPlay.onclick = togglePlay; bMet.onclick = toggleMet;
    bSlow.onclick = function () { bpm = Math.max(30, bpm - 4); tempo.textContent = bsym + '=' + bpm; if (met) met.setBpm(bpm); };
    bFast.onclick = function () { bpm = Math.min(300, bpm + 4); tempo.textContent = bsym + '=' + bpm; if (met) met.setBpm(bpm); };
    function onKey(e) {
      if (['ArrowRight', 'PageDown', ' ', 'ArrowDown'].indexOf(e.key) >= 0) { e.preventDefault(); go(1); }
      else if (['ArrowLeft', 'PageUp', 'ArrowUp'].indexOf(e.key) >= 0) { e.preventDefault(); go(-1); }
      else if (e.key === 'Escape') close();
    }
    var unMidi = PN.midi && PN.midi.connected ? PN.midi.on(function (ev) { if (ev.type !== 'on') return; var a = PN.midi.REMOTE[ev.note]; if (a === 'prev') go(-1); else if (a === 'next') go(1); else if (a === 'toggle') togglePlay(); }) : null;
    session.start = sessionStart();
    function showClock() {
      try { sessionStorage.setItem('pn-sess-last', String(Date.now())); } catch (e) { }
      var mins = Math.floor((Date.now() - session.start) / 60000);
      // first reminder at 25 minutes, then every 30 minutes (25, 55, 85 …), shown for 5 minutes each time
      clock.textContent = '这次已练 ' + mins + ' 分钟' + (mins >= 25 && (mins - 25) % 30 < 5 ? ' · 该起身歇 5 分钟了' : '');
    }
    showClock();
    var tick = setInterval(showClock, 5000);
    function close() {
      document.removeEventListener('keydown', onKey); clearInterval(tick); if (met) met.stop(); if (unMidi) unMidi(); wake(false);
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () { });
      ov.remove(); document.documentElement.classList.remove('pn-pm-open');
    }
    bX.onclick = close;
    document.addEventListener('keydown', onKey);
    wake(true);
    if (ov.requestFullscreen) ov.requestFullscreen().catch(function () { });
  }
  PN.openPractice = openPractice;
  /* 阶段 7 第 4 批 E81: “打印本课练习单” prints the exercise figures and the pass table only (book-extra.css); the components that
     only work on screen (page quizzes, ear and dictation quizzes, analyzers, metronome, band, …) are left out, and a figure left
     with nothing to print (第 54 课基础 1：three roadmap quizzes and a caption) is left out as a whole. The scores print one system
     at a time (MT.printLines). */
  var SCREEN_ONLY = '.pn-test, .pn-ear, .pn-dict, .pn-rec, .pn-pitch, .pn-metro, .pn-band, .pn-timer, .pn-tap, .pn-player, .pn-stretch, .pn-replist, .pn-reprot, .pn-due, button';
  function sheetMode(on) {
    document.body.classList.toggle('print-sheet', !!on);
    [].forEach.call(document.querySelectorAll('section.chapter > figure'), function (f) {
      f.classList.remove('pn-noprint');
      if (!on) return;
      var any = [].some.call(f.querySelectorAll('svg, img, table, .mt-piano, .mt-jianpu, .pn-chart, .pn-sight, .pn-rcards, .pn-sheet, .pn-harm, pre, p, ul, ol, dl'), function (x) {
        return !(x.closest(SCREEN_ONLY) || x.closest('figcaption'));
      });
      if (!any) f.classList.add('pn-noprint');
    });
    if (MT.printLines) MT.printLines(!!on);
  }
  PN.printSheet = sheetMode;      // tests (WebDriver's print fires no beforeprint)
  function addButtons(root) {
    (root || document).querySelectorAll('.mt-score[data-etude]').forEach(function (s) {
      if (s.getAttribute('data-pm')) return; s.setAttribute('data-pm', '1');
      var b = el('button', 'pn-btn sm pn-pm-btn', '⛶ 练琴模式'); b.onclick = function () { if (navigator.webdriver && !window.__pnAllowPM) return; openPractice(s); };
      s.parentNode.insertBefore(b, s.nextSibling);
    });
    var pass = (root || document).querySelector('h3[id$="-pass"]');
    if (pass && !document.querySelector('.pn-print-btn')) {
      var p = el('button', 'pn-btn sm pn-print-btn', '打印本课练习单');
      p.onclick = function () {
        if (navigator.webdriver) return;
        sheetMode(true);
        var done = false, off = function () { if (done) return; done = true; window.removeEventListener('afterprint', off); sheetMode(false); };
        window.addEventListener('afterprint', off);      // (iPad: print() may return before the sheet is printed)
        window.print();
        if (!('onafterprint' in window)) setTimeout(off, 500);
      };
      pass.parentNode.insertBefore(p, pass.nextSibling);
    }
  }
  document.addEventListener('DOMContentLoaded', function () { setTimeout(function () { addButtons(document); }, 0); });

  // ---------------------------------------------------------------- score playback hook: pre-reading keys + pedal marks
  function walk(vo, fn) {   // fn(element, startInWholeNotes, voiceKey)
    var pos = {};
    (vo.lines || []).forEach(function (line) {
      (line.staff || []).forEach(function (st, si) {
        (st.voices || []).forEach(function (v, vi) {
          var k = si + ':' + vi, t = pos[k] || 0, trip = null;
          v.forEach(function (e) {
            if (e.el_type === 'bar') { fn(e, t, k); return; }
            if (e.el_type !== 'note') return;
            if (e.startTriplet) trip = e.tripletMultiplier || (2 / 3);
            fn(e, t, k);
            if (!(e.rest && e.rest.type === 'spacer')) t += (e.duration || 0) * (trip || 1);      // y takes no time, as in abcjs's playback (阶段 7 第 2e 批 E62)
            if (e.endTriplet) trip = null;
          });
          pos[k] = t;
        });
      });
    });
  }
  /* data-prekeys: "R:2:♯F4 3:♯G4 4:♯A4" or both hands "R:3:♯G4 L:3:♯G3" (finger:key; a bare key list is assigned to the used fingers in order) */
  function parseKeys(s) {
    var hand = null, first = null, H = {};
    s.trim().split(/\s+/).forEach(function (tok) {
      var m = /^([RL]):(.*)$/.exec(tok); if (m) { hand = m[1]; tok = m[2]; if (!first) first = hand; if (!tok) return; }
      if (!hand) { hand = 'R'; first = first || 'R'; }
      var h = H[hand] || (H[hand] = { map: {}, list: [] });
      var f = /^([1-5]):(.+)$/.exec(tok);
      var key = (f ? f[2] : tok).replace('♯', '#').replace('♭', 'b');
      var note = /^([#b]?)([A-G])(\d)$/.exec(key); if (note) key = note[2] + note[1] + note[3];
      var midi; try { midi = MT.midi(key); } catch (e) { return; }
      if (f) h.map[+f[1]] = midi; else h.list.push(midi);
    });
    return { first: first || 'R', hands: H };
  }
  /* pre-reading scores (one-line staff, data-prekeys): finger number -> key. Returns {map, fingers[], notes[]} in score order */
  function prekeyPlan(pre, vo) {
    var pk = parseKeys(pre), hand = pk.first, fingers = [], hands = [], notes = [];
    walk(vo, function (e) {
      (e.chord || []).forEach(function (c) {           // a "右手" / "左手" annotation switches the hand from here on
        if (c.position === 'default') return;
        if (/右手/.test(c.name || '')) hand = 'R'; else if (/左手/.test(c.name || '')) hand = 'L';
      });
      if (e.el_type === 'note' && e.pitches && e.pitches.length) {
        var f = 0; (e.decoration || []).forEach(function (d) { if (/^[1-5]$/.test(d)) f = +d; });
        fingers.push(f); hands.push(hand); notes.push(e);
      }
    });
    Object.keys(pk.hands).forEach(function (h) {      // bare key lists: assign to this hand's fingers in playing order
      var H = pk.hands[h], used = [];
      fingers.forEach(function (f, i) { if (f && hands[i] === h && used.indexOf(f) < 0) used.push(f); });
      used.sort(function (a, b) { return a - b; }); if (h === 'L') used.reverse();
      used.forEach(function (f, i) { if (H.map[f] === undefined && H.list[i] !== undefined) H.map[f] = H.list[i]; });
    });
    var keys = [], last = 0;
    fingers.forEach(function (f, i) {
      var ff = f || last; last = ff;
      var H = pk.hands[hands[i]] || pk.hands[pk.first];
      keys.push(H && H.map[ff] !== undefined ? H.map[ff] : undefined);
    });
    return { keys: keys, notes: notes };
  }
  /* 8va / 8vb (第 37 课起): abcjs does not play ottava marks. An annotation "^8va" (or "^8vb", "_8vb") on a note shifts that voice
     by an octave from that note on, to a note carrying "^loco" or the end of the line. -> {startChar: semitones} */
  function ottava(vo) {
    var sh = {};
    (vo && vo.lines || []).forEach(function (line) {
      (line.staff || []).forEach(function (st) {
        (st.voices || []).forEach(function (v) {
          var cur = 0;
          v.forEach(function (e) {
            (e.chord || []).forEach(function (c) {
              if (c.position === 'default') return;
              var tx = String(c.name || '').trim();
              if (/^8va/i.test(tx)) cur = 12; else if (/^8vb/i.test(tx)) cur = -12; else if (/^loco/i.test(tx)) cur = 0;
            });
            if (cur && e.el_type === 'note' && e.startChar !== undefined) sh[e.startChar] = cur;
          });
        });
      });
    });
    return sh;
  }
  PN._ottava = ottava;      // tests
  /* clicking a note of a pre-reading score sounds the key its finger number stands for (not the staff position) */
  MT.clickHook = function (host, abcelem, vo, mp) {
    var o8 = vo && abcelem ? ottava(vo)[abcelem.startChar] : 0;
    if (o8) mp = mp.map(function (p) { return { pitch: p.pitch + o8, duration: p.duration }; });
    var pre = host && host.getAttribute && host.getAttribute('data-prekeys');
    if (!pre || !vo) return mp;
    var pl = prekeyPlan(pre, vo), i = pl.notes.indexOf(abcelem);
    if (i < 0 || pl.keys[i] === undefined) return mp;
    return mp.map(function (p) { return { pitch: pl.keys[i], duration: p.duration }; });
  };
  MT.scoreHook = function (el, vo, evs, spw) {
    var pre = el.getAttribute('data-prekeys'), downs = [], fingers = [];
    var o8 = ottava(vo); if (Object.keys(o8).length) evs.forEach(function (ev) { if (ev.sc !== undefined && o8[ev.sc]) ev.midi += o8[ev.sc]; });
    walk(vo, function (e, t) {
      (e.chord || []).forEach(function (c) {
        if (c.position === 'default') return;
        (c.name || '').split('\n').forEach(function (tx) {
          tx = tx.trim();
          if (/^Ped\.?$/.test(tx)) downs.push({ t: t, d: 1 });
          if (/^[*✱]$/.test(tx)) downs.push({ t: t, d: 0 });
        });
      });
    });
    if (pre) {
      var pl = prekeyPlan(pre, vo);
      var sorted = evs.slice().sort(function (a, b) { return a.t - b.t; });
      sorted.forEach(function (ev, i) { if (pl.keys[i] !== undefined) ev.midi = pl.keys[i]; });
    }
    if (downs.length) {
      downs.sort(function (a, b) { return a.t - b.t || a.d - b.d; });
      var ints = [], open = null;
      downs.forEach(function (x) { if (x.d && open === null) open = x.t; else if (!x.d && open !== null) { ints.push([open, x.t]); open = null; } else if (x.d && open !== null) { ints.push([open, x.t]); open = x.t; } });
      if (open !== null) ints.push([open, 1e9]);
      // with repeats or D.C. / D.S. the notes are played more than once and later than written (阶段 6 E4; WS6 T11: the second time
      // through 《奇异恩典》 the pedal was missed): find each played note's written position by its startChar and hold it to the
      // pedal's release from there. Tunes without repeats: exactly as before
      var sbx = MT.scoreBars ? MT.scoreBars(vo) : null;
      if (sbx && (sbx.hasRepeat || sbx.hasJump)) {
        var at = {}; walk(vo, function (e, t) { if (e.startChar !== undefined && at[e.startChar] === undefined) at[e.startChar] = t; });
        evs.forEach(function (ev) {
          var L = ev.sc !== undefined ? at[ev.sc] : undefined; if (L === undefined) return;
          ints.forEach(function (iv) { if (L >= iv[0] - 1e-6 && L < iv[1] - 1e-6) ev.dur = Math.max(ev.dur, iv[1] < 1e8 ? (iv[1] - L) * spw : 4); });
        });
      } else evs.forEach(function (ev) {
        var tw = ev.t / spw;
        ints.forEach(function (iv) { if (tw >= iv[0] - 1e-6 && tw < iv[1] - 1e-6) ev.dur = Math.max(ev.dur, iv[1] < 1e8 ? iv[1] * spw - ev.t : 4); });
      });
    }
    return evs;
  };
  // ---------------------------------------------------------------- PWA (only on https or localhost; file:// works without it)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function () { });
      // tell the learner once that the whole book is now stored on this device
      navigator.serviceWorker.ready.then(function () {
        var seen = null; try { seen = localStorage.getItem('pn-offline-ok'); } catch (e) { }
        if (seen) return;
        try { localStorage.setItem('pn-offline-ok', '1'); } catch (e) { }
        var t = document.createElement('div'); t.className = 'pn-toast';
        t.textContent = '这本书已经存到这台设备上了：以后没有网络也能打开（从主屏幕的图标打开）。';
        t.onclick = function () { t.remove(); };
        document.body.appendChild(t); setTimeout(function () { if (t.parentNode) t.remove(); }, 9000);
      }).catch(function () { });
    });
  }
})();
