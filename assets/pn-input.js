/* 《零基础钢琴弹奏》 pn-input: one stream of "a key was played" events from MIDI, the microphone (real-time pitch)
 * or an on-screen keyboard; plus small helpers used by the quizzes (keyboard SVG, one-note abcjs render, quiz shell).
 *   PN.input.listen(fn, {mic: true, kbd: kbdObj}) -> unsubscribe ; fn({midi, src: 'midi'|'mic'|'kbd', t})
 *   PN.kbd(container, loMidi, hiMidi, onPress) -> {flash(midi, cls), el}
 *   PN.renderAbc(container, abc, scale)
 *   PN.Quiz(box, cfg)  — standard start / progress / timer / feedback / result / record shell */
(function () {
  'use strict';
  var PN = window.PN = window.PN || {};
  var el = function (t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
  var I = PN.input = { muteUntil: 0 };
  /* call when the book itself makes sound: the microphone detector ignores input until the sound is over (+0.3 s) */
  I.mute = function (untilCtxTime) { I.muteUntil = Math.max(I.muteUntil || 0, untilCtxTime + 0.3); };
  // ---------------------------------------------------------------- microphone note detector (monophonic)
  var micRun = null;
  /* 第 7 批 E154 (R2-甲 必改 1: 弹一个 C3，听写记成“C3 ×7”): one frame of the detector (pure: the tests feed it rendered audio).
     A note is emitted after 3 frames of the same pitch; it is armed again by silence (below −55 dB) or by a new attack: after an emit,
     the level's peak is followed, then the lowest level once it has fallen (2 dB under the peak); rising 7 dB above that is a new
     attack (the same key again). It was the lowest of the last 12 frames — the quiet frames from before the attack were still in it,
     so for about 200 ms every frame re-armed it and the same note was emitted again, 7–8 times. A different note is still emitted
     without a new attack (legato). */
  I._micDetector = function (sr) {
    var cand = null, cnt = 0, armed = true, lastNote = null, post = null;
    return function (buf, t, muted) {
      if (muted) { cand = null; cnt = 0; armed = true; post = null; return null; }
      var lv = PN.dsp.rmsDb(buf, 0, buf.length);
      if (lv < -55) { armed = true; cand = null; cnt = 0; post = null; return null; }
      if (post) {
        if (lv > post.peak) post.peak = lv;
        if (lv < post.peak - 2) post.min = post.min === null ? lv : Math.min(post.min, lv);
        if (post.min !== null && lv - post.min > 7) { armed = true; post = null; }
      }
      var r = PN.dsp.yin(buf, sr, 0, buf.length, 60, 2400);
      if (r.f0 && r.conf > 0.82) {
        var m = Math.round(PN.dsp.midiOf(r.f0));
        if (m === cand) cnt++; else { cand = m; cnt = 1; }
        if (cnt >= 3 && (armed || m !== lastNote)) { armed = false; lastNote = m; post = { peak: lv, min: null }; return { midi: m, src: 'mic', t: t }; }
      }
      return null;
    };
  };
  function startMic(emit) {
    return PN.mic.open().then(function () {
      var c = MT.audio.ensure(), src = c.createMediaStreamSource(PN.mic.stream), an = c.createAnalyser();
      an.fftSize = 2048; src.connect(an);
      var buf = new Float32Array(an.fftSize), step = I._micDetector(c.sampleRate), raf = 0;
      function loop() {
        an.getFloatTimeDomainData(buf);
        var ev = step(buf, c.currentTime, c.currentTime < (I.muteUntil || 0));
        if (ev) emit(ev);
        raf = requestAnimationFrame(loop);
      }
      loop();
      return { stop: function () { cancelAnimationFrame(raf); try { src.disconnect(); } catch (e) { } } };
    });
  }
  I.listen = function (fn, opt) {
    opt = opt || {};
    var offs = [];
    if (PN.midi && PN.midi.connected) offs.push(PN.midi.on(function (ev) { if (ev.type === 'on') fn({ midi: ev.note, vel: ev.vel, src: 'midi', t: ev.t }); }));
    if (opt.kbd) { opt.kbd._fn = fn; offs.push(function () { opt.kbd._fn = null; }); }
    var mic = null, dead = false;
    if (opt.mic && !(PN.midi && PN.midi.connected)) {
      startMic(fn).then(function (h) { if (dead) h.stop(); else mic = h; }).catch(function (err) { if (opt.onMicError) opt.onMicError(err); });
    }
    return function () { dead = true; offs.forEach(function (f) { f(); }); if (mic) mic.stop(); };
  };
  // ---------------------------------------------------------------- on-screen keyboard
  var BLACK = [1, 3, 6, 8, 10];
  PN.kbd = function (container, lo, hi, onPress) {
    while (BLACK.indexOf(((lo % 12) + 12) % 12) >= 0) lo--;
    while (BLACK.indexOf(((hi % 12) + 12) % 12) >= 0) hi++;
    var whites = []; for (var m = lo; m <= hi; m++) if (BLACK.indexOf(m % 12) < 0) whites.push(m);
    var W = 34, H = 120, svgW = whites.length * W;
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + svgW + ' ' + H); svg.setAttribute('class', 'pn-kbd'); svg.style.maxWidth = Math.min(900, svgW * 1.2) + 'px';
    var keys = {};
    function mk(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
    whites.forEach(function (mm, i) { var r = mk('rect', { x: i * W, y: 0, width: W - 1, height: H, rx: 3, class: 'wk' }); r.dataset.m = mm; svg.appendChild(r); keys[mm] = r; });
    whites.forEach(function (mm, i) {
      if (mm + 1 <= hi && BLACK.indexOf((mm + 1) % 12) >= 0) { var r = mk('rect', { x: i * W + W * 0.65, y: 0, width: W * 0.7, height: H * 0.62, rx: 2, class: 'bk' }); r.dataset.m = mm + 1; svg.appendChild(r); keys[mm + 1] = r; }
    });
    var cIdx = whites.indexOf(60);
    var lab = null;
    if (cIdx >= 0) { lab = mk('text', { x: cIdx * W + W / 2, y: H - 8, 'text-anchor': 'middle', class: 'kl' }); lab.textContent = 'C4'; svg.appendChild(lab); }
    // a wide keyboard is scaled down to fit: keep the C4 label at least 11 px on screen
    function fitLabel() {
      if (!lab) return;
      var w = svg.getBoundingClientRect().width, sc = w > 0 ? w / svgW : Math.min(1, 700 / svgW);
      lab.style.fontSize = Math.min(22, Math.max(11, 11 / sc)).toFixed(1) + 'px';
    }
    var obj = { el: svg, _fn: null };
    svg.addEventListener('pointerdown', function (e) {
      var m = e.target && e.target.dataset && e.target.dataset.m; if (!m) return;
      m = +m; obj.flash(m, 'hit');
      MT.playNotes([MT.fromMidi(m)], { dur: 0.6 });
      if (MT.audio.ctx) I.mute(MT.audio.ctx.currentTime + 0.9);
      if (obj._fn) obj._fn({ midi: m, src: 'kbd', t: MT.audio.ctx ? MT.audio.ctx.currentTime : 0 });
      if (onPress) onPress(m);
    });
    obj.flash = function (m, cls) { var k = keys[m]; if (!k) return; k.classList.add(cls || 'hit'); setTimeout(function () { k.classList.remove(cls || 'hit'); }, 350); };
    container.appendChild(svg);
    fitLabel();
    if (window.ResizeObserver) { try { new ResizeObserver(fitLabel).observe(svg); } catch (e) { } }
    return obj;
  };
  /* full 88-key keyboard in two rows (A0–B3 above, C4–C8 below), for tests that cover the whole keyboard */
  PN.kbd88 = function (container, onPress) {
    var top = document.createElement('div'), bot = document.createElement('div');
    container.appendChild(top); container.appendChild(bot);
    var k1 = PN.kbd(top, 21, 59, onPress), k2 = PN.kbd(bot, 60, 108, onPress);
    var obj = { el: container, _fn: null };
    k1._fwd = k2._fwd = function (ev) { if (obj._fn) obj._fn(ev); };
    [k1, k2].forEach(function (k) { Object.defineProperty(k, '_fn', { get: function () { return obj._fn; }, set: function () { } }); });
    obj.flash = function (m, cls) { (m < 60 ? k1 : k2).flash(m, cls); };
    return obj;
  };
  /* 阶段 7 第 2e 批 E64 (阶段 6 R3B 建议 5): 𝄋 and 𝄌 in text the engine puts on the page (its own words, a data-intro, which cannot hold
     a span) drawn large: <span class="musign">𝄋</span>, <span class="musign coda">𝄌</span> — the ones already in such a span stay */
  PN.musignHtml = function (h) {
    return String(h).replace(/(<span class="(?:musign[^"]*|dacc)">)?(\uD834\uDD0B|\uD834\uDD0C)/g, function (m, pre, g) { return pre ? m : '<span class="musign' + (g === '\uD834\uDD0C' ? ' coda' : '') + '">' + g + '</span>'; });
  };
  PN.renderAbc = function (container, abc, scale, width) {
    container.innerHTML = '';
    try { ABCJS.renderAbc(container, abc, { scale: scale || 1.6, add_classes: true, paddingtop: 0, paddingbottom: 0, staffwidth: width || 180 }); }
    catch (e) { container.textContent = abc; return; }
    // the dot of a lone dotted eighth clear of its flag (阶段 7 第 2e 批 E63), measured once the card is drawn (E70)
    var svg = container.querySelector('svg');
    if (svg && window.MT && MT.whenShown && MT.fixDots) MT.whenShown(container, function () { try { MT.fixDots(svg); } catch (e) { } });
  };
  /* note helpers */
  PN.midiToAbc = function (m, pref) {
    var n = MT.fromMidi(m, pref), L = n.L, a = n.a, o = n.o;
    var acc = a === 1 ? '^' : (a === -1 ? '_' : (a === 2 ? '^^' : (a === -2 ? '__' : '')));
    if (o >= 5) return acc + L.toLowerCase() + new Array(o - 5 + 1).join("'");
    return acc + L + new Array(4 - o + 1).join(',');
  };
  PN.midiName = function (m) { return MT.name(MT.fromMidi(m), 'zh'); };
  PN.rnd = function (a) { return a[Math.floor(Math.random() * a.length)]; };
  PN.shuffle = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  // ---------------------------------------------------------------- quiz shell
  /* cfg: title, intro, n (items) | time (seconds total), limit (seconds per item), acc (0..1), goal (count),
   *      next(state) -> item {prompt(el), answer?, options?: [labels], correct: idx | midi | fn(resp)}, inputMode: 'options'|'keys',
   *      kbd: [lo, hi], mic: true, passId */
  PN.Quiz = function (box, cfg) {
    box.classList.add('pn-w'); box.innerHTML = '';
    box.appendChild(el('div', 'pn-head', '▶ ' + cfg.title));
    if (cfg.intro) box.appendChild(el('div', 'pn-note', PN.musignHtml(cfg.intro)));      // 𝄋 𝄌 in a data-intro too (E64)
    var bar = el('div', 'pn-row'), bGo = el('button', 'pn-btn big', '▶ 开始'), prog = el('span', 'pn-note', ''), timer = el('span', 'pn-bpm', '');
    var official = cfg.limit || 0, chosen = official;
    if (cfg.limits && cfg.limits.length) {
      var lrow = el('div', 'pn-row pn-limits'); lrow.appendChild(el('span', 'pn-note', '每题时限：'));
      // the official limit (data-limit) is selected at first when it is in the list: a cold start / review / exam day cannot
      // slip into a practice limit by accident; practice limits are chosen on purpose
      chosen = official && cfg.limits.indexOf(official) >= 0 ? official : cfg.limits[0];
      cfg.limits.forEach(function (v, i) {
        var b = el('button', 'pn-btn' + (v === chosen ? ' on' : ''), (v ? v + ' 秒' : '不限时') + (official ? (v === official ? (cfg.passId ? '（过关标准）' : '（' + (cfg.limitLabel || '这一级的目标') + '）') : (!v || v > official ? '（练习）' : '')) : ''));
        b.onclick = function () { if (st) return; chosen = v; [].forEach.call(lrow.querySelectorAll('button'), function (x) { x.classList.remove('on'); }); b.classList.add('on'); };
        lrow.appendChild(b);
      });
      box.appendChild(lrow);
    }
    bar.appendChild(bGo); bar.appendChild(prog); bar.appendChild(timer); box.appendChild(bar);
    /* 7z (NP-5: 两头的键): data-need="midi" — a quiz only MIDI can judge (the microphone does not hear A0–B1, D7–C8 well enough). Without
       MIDI the box says so, “▶ 开始” cannot be pressed, nothing is recorded (no fail: it does not hold the learner back); with MIDI it runs
       as usual, answered on the keys only (not the microphone, not the screen keyboard). Its pass row: pn-records */
    /* 7z2 (FX1): data-need-quiet="1" with it — the page says it itself (第 2 课、x0 的两头的键): no note, only “▶ 开始” held back */
    var needMidi = box.getAttribute('data-need') === 'midi', needQuiet = needMidi && box.getAttribute('data-need-quiet') === '1', needN = null;
    function needOn() { return !!(PN.midi && PN.midi.connected); }
    function needPaint() {
      if (!needMidi || !box.isConnected) return;
      if (!needN && !needQuiet) { needN = el('div', 'pn-note pn-needmidi', ''); box.insertBefore(needN, bar.nextSibling); }
      var on = needOn(); if (needN) needN.textContent = on ? '这一项只在连 MIDI 时测：已经连上 MIDI，可以测了。' : (PN.NEED_MIDI_TXT || '这一项要连 MIDI 才能测；没连 MIDI 的，这一项不做，不挡着往下学。');
      if (!st) bGo.disabled = !on;
    }
    if (needMidi) { document.addEventListener('pn-midi-state', needPaint); needPaint(); }
    // exams: a pain stop records no result (the item is retaken another day, not failed); 第 7 批 E155: a lesson item played on the
    // keys (findkey, 指法, 识谱, 听写 …) too — 不算没过 (a quiz answered by clicking has nothing to hurt: none)
    var bPainQ = null, examQ = /^exam-/.test(cfg.passId || '');
    // 7l E170: cfg.painVoid (扒和弦 第 67 课起, a long question stored for the day) — “疼痛，停下（这一道作废）”: no result, and the next
    // start is a new question (E123); cfg.onEnd: called when the quiz ends (finished, ■ 结束, the pain stop)
    if (cfg.passId && (examQ || cfg.inputMode === 'keys' || cfg.painVoid)) {
      bPainQ = el('button', 'pn-btn', cfg.painVoid ? '疼痛，停下（这一道作废）' : examQ ? '疼痛，停下（不记成绩）' : '疼痛，停下（不算没过）'); bPainQ.style.display = 'none'; bar.appendChild(bPainQ);
      bPainQ.onclick = function () {
        if (!st) return;
        if (cfg.painVoid && !window.confirm('疼痛，停下？这一道作废，不记成绩；下一次点“开始”是一道新题。')) return;
        clearInterval(tick); if (unlisten) unlisten(); unlisten = null; st = null; brkQOff(); midiWOff();      // E228; 7z3
        if (MT.stopAll) MT.stopAll();
        bGo.textContent = '▶ 开始'; stage.innerHTML = ''; opts.innerHTML = ''; bPainQ.style.display = 'none';
        if (PN.records) PN.records.attempt(cfg.passId, false, null, { pain: true, part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only') });
        if (cfg.onEnd) cfg.onEnd('pain');
        res.style.display = ''; res.innerHTML = '<div class="pn-verdict">已停下：' + (cfg.painVoid ? '这一道作废，不记成绩（今天这一项不算冷启动、也不算复习，不算没过）；下一次点“开始”是一道新题。' : examQ ? '这一项今天不再记录成绩，改天再考，不算没过。' : '今天这一项不算冷启动、也不算复习，不算没过；改天再测。') + '</div><div class="pn-note">按第 1 课的疼痛规则处理（表 1.1）：疼的地方第二天还疼，先停 2–3 天。</div>';
      };
    }
    /* 7z (NP-5): “按固定节奏报题（录像核对）” — the prompts at a fixed pace, checked against a phone video — is not shown any more: the
       book takes the iPad's microphone as given and keeps no video (the pages no longer speak of it). The code stays, off (PACED_ON);
       7z2: its words still speak of a phone video — change them before turning it on.
       The chord quiz's own route without MIDI (pn-assess) stays: it records with the microphone and plays the take back */
    var bPaced = null, PACED_ON = false;
    if (cfg.paced && PACED_ON) {
      var prow = el('div', 'pn-row');
      bPaced = el('button', 'pn-btn', '没有麦克风：按固定节奏报题（录像核对）');
      prow.appendChild(bPaced); box.appendChild(prow);
    }
    var stage = el('div', 'pn-qstage'), opts = el('div', 'pn-row pn-opts'), fb = el('div', 'pn-note pn-fb', '');
    box.appendChild(stage); box.appendChild(opts); box.appendChild(fb);
    var kbdWrap = el('div', 'pn-kbdwrap'); box.appendChild(kbdWrap);
    var res = el('div', 'pn-res'); res.style.display = 'none'; box.appendChild(res);
    var kbd = cfg.kbd88 ? PN.kbd88(kbdWrap) : (cfg.kbd ? PN.kbd(kbdWrap, cfg.kbd[0], cfg.kbd[1]) : null);
    var st = null, unlisten = null, tick = 0;
    /* 7q E206: a quiz taken off the page (a page script replacing its stage) stops — its clock, the listening, the paced prompts — and
       records nothing, marks nothing (it went on listening and its clock could finish it and record it) */
    function gone() {
      if (box.isConnected) return false;
      clearInterval(tick); tick = 0; if (unlisten) unlisten(); unlisten = null; st = null; brkQOff(); midiWOff();      // E228; 7z3
      if (paced) { clearInterval(paced.tick); paced = null; }
      return true;
    }
    /* 7w E228 (RB3 存疑 2): a timed quiz interrupted (the page hidden: another app, the lock screen; the book's sound stopped by the
       system, PN.breakWatch) — the time went on meanwhile. A time limit per question: that question counts neither way (st.voided), and
       the quiz waits for “▶ 继续（换一题）” (a new question, its clock from then); one time limit for the whole quiz (data-time, 识谱 60 秒):
       the quiz stops and counts neither way, as an analyzer's take that did not count (E211's sv mark; practice when it would not have
       been recorded anyway). Untimed quizzes are not watched (nothing is lost: the answer is still given on the page) */
    var brkQ = null;
    function brkQOff() { if (brkQ) { brkQ.stop(); brkQ = null; } }
    function brkQOn() { brkQOff(); if (PN.breakWatch && (cfg.time || chosen)) brkQ = PN.breakWatch(onBreakQ); }
    function quizRecordable() { var looser = official && (!chosen || chosen > official); return !!(cfg.passId && PN.records && !(cfg.kbdPractice && st && st.kbdUsed) && !looser); }
    function onBreakQ(why) {
      brkQOff();
      if (!st || gone()) return;
      if (cfg.time) {      // the whole quiz
        var rcd = quizRecordable();
        clearInterval(tick); if (unlisten) unlisten(); unlisten = null; st = null; midiWOff();      // 7z3
        if (MT.stopAll) MT.stopAll();
        bGo.textContent = '▶ 再来一次'; stage.innerHTML = ''; opts.innerHTML = ''; timer.textContent = ''; prog.textContent = ''; fb.textContent = ''; if (bPainQ) bPainQ.style.display = 'none';
        res.style.display = '';
        res.innerHTML = '<div class="pn-verdict">这一遍不算数</div><div class="pn-note">这一遍' + PN.BREAK_TXT +
          (rcd ? '冷启动、复习那天：决定点不点“✗ 自评没合格”，再测。' : '') + '要测，再点“▶ 再来一次”。' + PN.BREAK_TIP + '</div>';
        if (cfg.passId && PN.records && PN.records.markPractice) PN.records.markPractice(cfg.passId, box.getAttribute('data-part') || null, box.hasAttribute('data-retest-only'), false, rcd);
        var mkB = box.getAttribute('data-mark'); if (mkB && PN.records && PN.records.markList) PN.records.markList(mkB);
        if (cfg.onEnd) cfg.onEnd('broke');
        box._broke = why;      // tests
        return;
      }
      if (!st.locked) st.voided = (st.voided || 0) + 1;      // the question on the page: neither way (an answered one stays as it was)
      st.locked = true; st.paused = true; if (MT.stopAll) MT.stopAll();
      fb.className = 'pn-note pn-fb'; fb.textContent = '这一题中途被打断了（切到别的 App、锁屏或来电）：不算对，也不算错。回来以后点“继续”，换一题接着做。';
      var bc = el('button', 'pn-btn', '▶ 继续（换一题）'); bc.onclick = function () { if (!st || !st.paused) return; st.paused = false; fb.textContent = ''; brkQOn(); nextItem(); }; fb.appendChild(bc);
      box._broke = why;      // tests
    }
    /* 7z3 (协调人 12-30, as E228's “中途被打断”): a quiz answered on the keys with MIDI connected at its start (PN.input.listen takes
       MIDI then, not the microphone) whose MIDI input goes away on the way (PN.midi.watch) stops at once and counts neither way: no
       attempt, no mark (today's cold start is still there), nothing for data-mark — the questions left would only have run out of time
       or been answered late. MIDI coming back does not resume it (“▶ 再来一次”); without MIDI it does not go on with the microphone */
    var midiW = null;
    function midiWOff() { if (midiW) { midiW.stop(); midiW = null; } }
    function onMidiGone() {
      midiWOff();
      if (!st || gone()) return;
      clearInterval(tick); tick = 0; if (unlisten) unlisten(); unlisten = null; st = null; brkQOff();
      if (MT.stopAll) MT.stopAll();
      bGo.textContent = '▶ 再来一次'; stage.innerHTML = ''; opts.innerHTML = ''; timer.textContent = ''; prog.textContent = ''; fb.textContent = ''; if (bPainQ) bPainQ.style.display = 'none';
      res.style.display = ''; res.innerHTML = '<div class="pn-verdict">这一遍不算数：MIDI 断开了</div><div class="pn-note">' + PN.MIDI_GONE_TXT + '</div>';
      needPaint();
      if (cfg.onEnd) cfg.onEnd('midi');
      box._broke = 'midi';      // tests
    }
    function finish() {
      if (!st) return;
      if (gone()) return;      // E206
      brkQOff(); midiWOff();      // E228; 7z3
      clearInterval(tick); if (unlisten) unlisten(); unlisten = null;
      var answered = st.right + st.wrong, accv = answered ? st.right / answered : 0;
      // cfg.noteScore (旋律听写): the accuracy is the share of right NOTES over all the questions, not of whole questions
      if (cfg.noteScore) accv = st.nt ? st.nr / st.nt : 0;
      // cfg.acc2 (阶段 7 第 4 批 E28, 旋律听写的节奏): a second score the items return as r2 {right, total}, with its own standard
      var acc2v = cfg.acc2 ? (st.r2t ? st.r2r / st.r2t : 1) : null;
      var ok = (cfg.goal ? st.right >= cfg.goal : true) && accv >= (cfg.acc || 0) && (!cfg.n || answered >= cfg.n) && (acc2v === null || acc2v >= cfg.acc2 - 1e-9);
      if (cfg.streak) ok = st.best >= cfg.streak;
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict ' + (ok ? 'pass' : 'fail') + '">' + (ok ? '合格' : '没有合格') + '</div>' +
        '<div class="pn-note">' + (cfg.noteScore ? (cfg.scoreUnit ? '一共 ' + answered + ' 题，对了 ' + (st.nr || 0) + ' / ' + (st.nt || 0) + ' 个' + cfg.scoreUnit : '一共 ' + answered + ' 题，音对了 ' + (st.nr || 0) + ' / ' + (st.nt || 0) + ' 个') : '答对 ' + st.right + ' 题，答错 ' + st.wrong + ' 题') + (st.slow ? '，超时 ' + st.slow + ' 题' : '') + '；正确率 ' + Math.round(accv * 100) + '%' +
        (cfg.goal ? '（标准：≥ ' + cfg.goal + ' 题且正确率 ≥ ' + Math.round((cfg.acc || 0) * 100) + '%）' : (cfg.acc ? '（标准：≥ ' + Math.round(cfg.acc * 100) + '%）' : '')) +
        (cfg.streak ? '；最长连对 ' + st.best + ' 题（标准 ' + cfg.streak + '）' : '') + (st.voided ? '；中途被打断、不算的 ' + st.voided + ' 题' : '') +      // E228
        (acc2v !== null ? '；' + (cfg.label2 || '另一项') + '对了 ' + (st.r2r || 0) + ' / ' + (st.r2t || 0) + ' ' + (cfg.unit2 || '') + '（' + Math.round(acc2v * 100) + '%，标准 ≥ ' + Math.round(cfg.acc2 * 100) + '%）' : '') + '</div>';
      var looser = official && (!chosen || chosen > official);
      var recordIt = cfg.passId && PN.records && !(cfg.kbdPractice && st.kbdUsed) && !looser;
      var metr = cfg.noteScore ? { right: st.nr || 0, wrong: (st.nt || 0) - (st.nr || 0), acc: Math.round(accv * 100) / 100, items: answered } : null;
      if (metr && acc2v !== null) { metr.acc2 = Math.round(acc2v * 100) / 100; metr.r2 = st.r2r || 0; metr.n2 = st.r2t || 0; }
      if (cfg.passId && looser) res.appendChild(el('div', 'pn-note', '这一次选的时限比过关标准（' + official + ' 秒）宽：只算练习，不记进过关记录。'));
      if (cfg.passId && !recordIt && PN.records && PN.records.markPractice) PN.records.markPractice(cfg.passId, box.getAttribute('data-part') || null, box.hasAttribute('data-retest-only'));
      var mkQ = box.getAttribute('data-mark');            // practice copy of an item: warms that item up for today
      if (mkQ && PN.records && PN.records.markPractice) PN.records.markList(mkQ);
      if (recordIt) { PN.records.attempt(cfg.passId, ok, metr || { right: st.right, wrong: st.wrong, acc: Math.round(accv * 100) / 100 }, { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only') }); PN.records.resultBar(res, cfg.passId, ok, (cfg.noFlip !== undefined ? cfg.noFlip : cfg.inputMode !== 'keys') ? { noFlip: true } : null); }      // E133: answered by clicking on the screen (not played on the keys): no “改判”
      else if (cfg.passId && cfg.kbdPractice && st.kbdUsed) res.appendChild(el('div', 'pn-note', '这一次用了屏幕键盘作答：只算练习，不记进过关记录（这一项练的是真琴上的手）。'));
      bGo.textContent = '▶ 再来一次'; st = null; stage.innerHTML = ''; opts.innerHTML = ''; if (bPainQ) bPainQ.style.display = 'none'; needPaint();      // 7z
      if (cfg.onEnd) cfg.onEnd('finish');      // E170
    }
    function nextItem() {
      if (!st || gone() || st.paused) return;      // E228: interrupted — “继续” starts the next one
      if (cfg.n && st.right + st.wrong >= cfg.n) return finish();
      st.item = cfg.next(st); st.t0 = performance.now(); st.locked = false;
      stage.innerHTML = ''; opts.innerHTML = '';
      st.item.prompt(stage);
      (st.item.options || []).forEach(function (lab, i) {
        var b = el('button', 'pn-btn', lab); b.onclick = function () { answer(i); }; opts.appendChild(b);
      });
      prog.textContent = cfg.n ? '第 ' + (st.right + st.wrong + 1) + ' / ' + cfg.n + ' 题' : '答对 ' + st.right;
    }
    function answer(resp) {
      if (!st || st.locked || gone()) return;
      var it = st.item, good = typeof it.correct === 'function' ? it.correct(resp) : resp === it.correct, ns = null;
      if (good === 'pending') return;
      if (good && typeof good === 'object' && good.total !== undefined) {      // a per-note score {right, total} (cfg.noteScore)
        ns = good; good = ns.right === ns.total; st.nr = (st.nr || 0) + ns.right; st.nt = (st.nt || 0) + ns.total;
        if (ns.r2) { st.r2r = (st.r2r || 0) + ns.r2.right; st.r2t = (st.r2t || 0) + ns.r2.total; if (ns.r2.right !== ns.r2.total) good = false; }      // E28
      }
      var dt = (performance.now() - st.t0) / 1000;
      if (good && chosen && dt > chosen) { good = false; st.slow++; fb.textContent = '对了，但用了 ' + dt.toFixed(1) + ' 秒（要求 ' + chosen + ' 秒内）'; }
      else if (ns) fb.textContent = (good ? '✓ 全对' : '这一题对了 ' + ns.right + ' / ' + ns.total + ' 个' + (cfg.scoreUnit || '音') + (ns.r2 ? '，' + (cfg.label2 || '另一项') + '对了 ' + ns.r2.right + ' / ' + ns.r2.total + ' ' + (cfg.unit2 || '') : '')) + (it.explain ? '。' + it.explain() : '');
      else fb.textContent = good ? '✓ 对' : '✗ ' + (it.explain ? it.explain() : '不对');
      fb.className = 'pn-note pn-fb ' + (good ? 'pass' : 'fail');
      if (good) { st.right++; st.run++; st.best = Math.max(st.best, st.run); } else { st.wrong++; st.run = 0; }
      if (cfg.streak && st.best >= cfg.streak) { return finish(); }
      st.locked = true;
      if (it.answerAbc) {      // show the answer on a staff; the learner goes on when ready
        var ans = el('div', 'pn-staff'); fb.appendChild(ans); if (PN.renderAbc) PN.renderAbc(ans, it.answerAbc, 1.1, 460);
        var bn = el('button', 'pn-btn', cfg.n && st.right + st.wrong >= cfg.n ? '看结果' : '下一题'); bn.onclick = function () { nextItem(); }; fb.appendChild(bn);
        return;
      }
      setTimeout(nextItem, good ? 350 : 1100);
    }
    var paced = null;
    function pacedStop(done) {
      if (!paced) return;
      clearInterval(paced.tick); var list = paced.list; paced = null; bPaced.textContent = '没有麦克风：按固定节奏报题（录像核对）'; brkQOff();      // E228
      stage.innerHTML = ''; prog.textContent = ''; timer.textContent = '';
      if (!done) { fb.textContent = '已停止。'; return; }
      res.style.display = '';
      res.innerHTML = '<div class="pn-head">刚才报的 ' + list.length + ' 个指令（对照录像逐条核对）</div>';
      var ol = el('ol', 'pn-pacedlist'); list.forEach(function (t) { ol.appendChild(el('li', '', t)); }); res.appendChild(ol);
      res.appendChild(el('div', 'pn-note', '回放录像：每响一声“嘀”就出一个新的指令（数着“嘀”就知道是第几个），每个指令出现后 ' + (official || 2) + ' 秒内，弹的键对不对。全部做对，在过关表这一行点“✓ 自评合格”；有一个不对，点“✗ 自评没合格”。这条录像留着，自评的冷启动那一遍必须有录像。'));
    }
    if (bPaced) bPaced.onclick = function () {
      if (st) return;
      if (paced) return pacedStop(false);
      var n = cfg.n || cfg.streak || 20, step = (official || 2) * 1000, k = 0, holder = el('div');
      res.style.display = 'none'; fb.textContent = '先把手机架好，开始录像（画面里要有手、琴键和屏幕，声音也录进去）。3 秒后开始报题，每报一个指令响一声“嘀”；报完会列出全部题目，回放时按顺序逐题核对。';      // 7y E245 (RR1)
      paced = { list: [], tick: 0 }; bPaced.textContent = '■ 停止';
      if (PN.breakWatch) { brkQOff(); brkQ = PN.breakWatch(function () { brkQOff(); if (!paced) return; pacedStop(false); fb.textContent = '中途被打断了（切到别的 App、锁屏或来电）：这一遍不算，要测就重新开始。' + PN.BREAK_TIP; }); }      // E228
      function show() {
        if (!paced || gone()) return;
        if (k >= n) return pacedStop(true);
        var it = cfg.next({}); stage.innerHTML = ''; it.prompt(holder); stage.appendChild(holder);
        // 7y E245 (RR1): a short high tick with each instruction — the same “嘀” as the chord prompts without MIDI (pn-assess): in the
        // video you hear which instruction it is, even where the screen is not in the picture
        try { if (MT.audio.ensure) MT.audio.ensure(); MT.audio.tone(MT.freq(96), MT.audio.ctx.currentTime + 0.01, 0.05, { vel: 0.3 }); } catch (e) { }
        var cl = holder.cloneNode(true); [].forEach.call(cl.querySelectorAll('button'), function (b) { b.remove(); });   // the instruction only, not the buttons
        paced.list.push((cl.textContent || '').replace(/\s+/g, ' ').trim()); k++; prog.textContent = '第 ' + k + ' / ' + n + ' 个';
      }
      setTimeout(function () { if (!paced || gone()) return; fb.textContent = ''; show(); paced.tick = setInterval(show, step); }, 3000);
    };
    bGo.onclick = function () {
      if (paced) return;
      if (st) return finish();
      if (needMidi && !needOn()) { needPaint(); return; }      // 7z: data-need="midi"
      st = { right: 0, wrong: 0, slow: 0, run: 0, best: 0 }; res.style.display = 'none'; fb.textContent = '';
      if (cfg.passId && PN.records) { var cn = PN.records.coldNote(cfg.passId, box.getAttribute('data-part')); if (cn) fb.textContent = cn; }
      bGo.textContent = '■ 结束'; if (bPainQ) bPainQ.style.display = '';
      brkQOn();      // E228
      if (cfg.inputMode === 'keys') {
        unlisten = PN.input.listen(function (ev) { if (ev.src === 'kbd') st.kbdUsed = true; if (kbd && ev.src !== 'kbd') kbd.flash(ev.midi, 'hit'); answer(ev.midi); },
          { mic: cfg.mic !== false && !needMidi, kbd: needMidi ? null : kbd, onMicError: function () { fb.textContent = kbd ? (cfg.kbdPractice ? '麦克风用不了：可以用屏幕上的键盘练习（这一项练的是真琴上的手，屏幕键盘作答不记录），或者连接 MIDI。' : '麦克风用不了：可以点屏幕上的键盘作答（照常记录），或者连接 MIDI。') : (bPaced ? '麦克风用不了：点上面的“按固定节奏报题（录像核对）”，或者连接 MIDI。' : '麦克风用不了：连接 MIDI，或者检查开课准备里的麦克风设置。'); } });
      }
      midiWOff(); if (cfg.inputMode === 'keys' && PN.midi && PN.midi.connected && PN.midi.watch) midiW = PN.midi.watch(onMidiGone);      // 7z3
      if (cfg.time) {
        var tEnd = performance.now() + cfg.time * 1000;
        tick = setInterval(function () { if (gone()) return; var left = Math.max(0, (tEnd - performance.now()) / 1000); timer.textContent = Math.ceil(left) + ' 秒'; if (left <= 0) finish(); }, 200);
      } else timer.textContent = '';
      nextItem();
    };
    return { answer: answer };
  };
})();
