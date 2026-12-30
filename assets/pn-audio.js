/* 《零基础钢琴弹奏》 pn-audio: piano samples (lazy) + shared clock + metronome engine and widget.
 *   PN.audio.load()               lazy-load assets/pn-samples.js (Salamander, CC-BY 3.0) and decode it
 *   PN.audio.ready                true once every sample is decoded; until then MT's synth piano is used
 *   PN.audio.sustain(on, when)    damper pedal for book playback (held voices ring until pedal up)
 *   PN.Metro(opts)                lookahead-scheduled metronome on MT.audio.ctx (shared clock for the analyzers)
 *   .pn-metro                     metronome widget (see briefs/03_components.md §13)
 */
(function () {
  'use strict';
  var PN = window.PN = window.PN || {};
  var A = PN.audio = PN.audio || {};
  A.buffers = {}; A.ready = false; A.loading = false; A.listeners = [];
  A.base = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[^/]*$/, '') : 'assets/';
  })();
  A.onReady = function (fn) { if (A.ready) fn(); else A.listeners.push(fn); };
  A.load = function () {
    if (A.loading || A.ready) return;
    A.loading = true;
    if (window.PN_SAMPLES) { A._onSamples(); return; }
    var s = document.createElement('script');
    s.src = A.base + 'pn-samples.js';
    s.onerror = function () { A.loading = false; PN.errors && PN.errors.push('pn-samples.js failed to load'); };
    document.head.appendChild(s);
  };
  A._onSamples = function () {
    var c = window.MT && MT.audio.ensure();
    var data = window.PN_SAMPLES;
    if (!c || !data) return;
    var keys = Object.keys(data), left = keys.length;
    function done() {
      if (--left > 0) return;
      A.ready = true; window.PN_SAMPLES = null;
      A.listeners.splice(0).forEach(function (fn) { try { fn(); } catch (e) { } });
    }
    keys.forEach(function (k) {
      var bin = atob(data[k]), u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      try {
        var pr = c.decodeAudioData(u.buffer, function (ab) { A.buffers[k] = ab; done(); }, function () { done(); });
        if (pr && pr.catch) pr.catch(function () { });
      } catch (e) { done(); }
    });
  };
  // ---------------------------------------------------------------- sampled piano voice
  var held = [];
  A._sus = false;
  A.sustain = function (on, when) {
    var c = MT.audio.ctx; if (!c) return;
    A._sus = !!on;
    if (!on) {
      var t = Math.max(c.currentTime, when || c.currentTime);
      held.splice(0).forEach(function (v) { v.damp(t); });
    }
  };
  function nearest(m) {
    var best = null, bd = 1e9;
    for (var k in A.buffers) { var d = Math.abs(k - m); if (d < bd) { bd = d; best = +k; } }
    return best;
  }
  function sampleTone(f, t0, dur, opts) {
    var c = MT.audio.ctx;
    var m = 69 + 12 * Math.log(f / 440) / Math.LN2;
    var k = nearest(m);
    if (k === null) return null;
    var vel = opts.vel === undefined ? 0.7 : Math.max(0.02, Math.min(1, opts.vel));
    var src = c.createBufferSource();
    src.buffer = A.buffers[k];
    src.playbackRate.value = Math.pow(2, (m - k) / 12);
    var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.3;
    lp.frequency.value = Math.min(18000, 900 + 16000 * Math.pow(vel, 1.4));
    var g = c.createGain();
    var amp = 1.15 * Math.pow(vel, 1.55);
    g.gain.setValueAtTime(amp, t0);
    src.connect(lp); lp.connect(g); g.connect(opts.dest || MT.audio.bus);
    src.start(t0);
    var stopped = false;
    var voice = {
      end: t0 + dur + 0.5, gain: g,
      damp: function (t) {
        if (stopped) return; stopped = true;
        try { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value || amp, t); g.gain.setTargetAtTime(0, t, 0.07); src.stop(t + 0.7); } catch (e) { }
      },
      stop: function (when) { voice.damp(Math.max(c.currentTime, when || c.currentTime)); }
    };
    var end = t0 + dur;
    if (opts.sustain || A._sus) {
      held.push(voice);
      src.stop(t0 + Math.min(src.buffer.duration / src.playbackRate.value, 12));
    } else {
      g.gain.setValueAtTime(amp, Math.max(t0 + 0.005, end));
      g.gain.setTargetAtTime(0, Math.max(t0 + 0.005, end), 0.07);
      src.stop(end + 0.6);
    }
    src.onended = function () { try { g.disconnect(); } catch (e) { } };
    return voice;
  }
  function hook() {
    if (!window.MT || !MT.audio || MT.audio._pnHooked) return;
    var orig = MT.audio.tone;
    MT.audio.tone = function (f, t0, dur, opts) {
      opts = opts || {};
      var tb = opts.timbre || 'piano';
      // whatever the book itself sounds must not be heard by a running microphone quiz as the learner's answer
      if (window.PN && PN.input && PN.input.mute && !opts.noMute && MT.audio.ctx) {
        var tt = (typeof t0 === 'number') ? t0 : MT.audio.ctx.currentTime;
        PN.input.mute(tt + Math.min(dur || 1, 4) + 0.25);
      }
      if (tb === 'piano') {
        if (A.ready) { var v = sampleTone(f, t0, dur, opts); if (v) return v; }
        else A.load();
      }
      return orig.apply(this, arguments);
    };
    MT.audio._pnHooked = true;
  }
  hook();
  // the first touch anywhere unlocks audio on iOS and starts loading the samples
  function unlock() {
    document.removeEventListener('pointerdown', unlock, true);
    document.removeEventListener('keydown', unlock, true);
    // WebKit Audio Session API (Safari 16.4+): "playback" is not silenced by the iPad's silent mode (the mic switches it to play-and-record)
    try { if (navigator.audioSession && !(PN.mic && PN.mic.stream)) navigator.audioSession.type = 'playback'; } catch (e) { }
    try {
      var c = MT.audio.ensure();
      if (c) { var b = c.createBuffer(1, 1, c.sampleRate), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); }
    } catch (e) { }
    A.load();
  }
  document.addEventListener('pointerdown', unlock, true);
  document.addEventListener('keydown', unlock, true);

  /* high, very short tick (≈3.5 kHz) used while the microphone is measuring: easy to tell apart from piano sound */
  A.hiClick = function (t0, accent, vol) {
    var c = MT.audio.ensure(); if (!c) return;
    var o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = accent ? 4200 : 3500;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime((vol || 0.8) * 0.5, t0 + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.018);
    o.connect(g); g.connect(MT.audio.dry || MT.audio.master); o.start(t0); o.stop(t0 + 0.03);
  };
  // ---------------------------------------------------------------- metronome engine (shared clock)
  /* opts: bpm (beat = quarter, or dotted quarter for x/8 compound), meter "4/4", sub (1|2|3|4), accent (bool),
   *       silent [on, off] bars, countIn bars, onTick(info), sound (bool, default true), clickVol,
   *       rit {at, bars, to} (阶段 6 E10): steady up to bar `at` (0-based, after the count-in), then over `bars` bars the tempo falls
   *       linearly to `to` × the starting tempo; one more tick on the next downbeat, then the metronome stops (onEnd) */
  function meterInfo(meter) {
    var m = /^(\d+)\/(\d+)$/.exec(meter || '4/4') || [0, 4, 4];
    var num = +m[1], den = +m[2];
    var compound = den === 8 && num % 3 === 0 && num > 3;
    var beats = compound ? num / 3 : (den === 8 ? num : num);       // 3/8 → 3 eighth beats
    var beatNote = compound ? 3 / 8 : (den === 8 ? 1 / 8 : 1 / den); // in whole notes
    return { num: num, den: den, beats: beats, beatNote: beatNote, compound: compound };
  }
  PN.meterInfo = meterInfo;
  /* the note that carries the beat, for tempo marks: ♩ (2/4 3/4 4/4), ♪ (3/8: the eighth is the beat), ♩. (6/8 9/8 12/8) */
  PN.beatSym = function (meter) { var mi = meterInfo(meter); return mi.compound ? '♩.' : (mi.den === 8 ? '♪' : '♩'); };
  PN.Metro = function (opts) {
    this.o = Object.assign({ bpm: 72, meter: '4/4', sub: 1, accent: true, silent: null, countIn: 0, sound: true, clickVol: 0.8 }, opts || {});
    this.running = false;
  };
  PN.Metro.prototype.start = function () {
    var c = MT.audio.ensure(); if (!c) return false;
    var o = this.o, mi = meterInfo(o.meter);
    this.mi = mi;
    this.beatDur = 60 / o.bpm;
    this.t0 = c.currentTime + (o.lead > 0 ? o.lead : 0.15);           // time of the first beat (count-in included); o.lead: 7q E202 (a band intro)
    this.next = 0;                              // next tick index (sub-beat)
    this._rt = null; if (o.rit) this._ritTimes();
    this.running = true;
    var self = this;
    // 7q E206: o.box — the component that owns it; taken off the page, the metronome stops by itself
    this._timer = setInterval(function () { if (o.box && !o.box.isConnected) { self.stop(); return; } self._schedule(); }, 25);
    this._schedule();
    return true;
  };
  PN.Metro.prototype.setBpm = function (bpm) {
    if (!this.running || this._rt) { this.o.bpm = bpm; return; }      // a ritardando keeps its curve (the new tempo next time)
    var c = MT.audio.ctx, now = c.currentTime;
    var ticks = this.o.sub;
    var curTick = this.next;                    // re-anchor so the next tick keeps its time
    var tNext = this.tickTime(curTick);
    this.o.bpm = bpm; this.beatDur = 60 / bpm;
    this.t0 = tNext - curTick * this.beatDur / ticks;
    if (this.t0 > now + 1) this.t0 = now + 0.1;
  };
  PN.Metro.prototype.tickTime = function (i) {
    if (this._rt) return this.t0 + (i < this._rt.length ? this._rt[i] : this._rt[this._rt.length - 1] + 1e6);
    return this.t0 + i * this.beatDur / this.o.sub;
  };
  /* the ritardando's tick times (from t0): the interval of the k-th tick of the ritardando is the steady one divided by
     1 − (1 − to)·(k + ½)/n — the tempo falls in a straight line to `to` at its end */
  PN.Metro.prototype._ritTimes = function () {
    var o = this.o, r = o.rit, perBar = this.mi.beats * o.sub, base = this.beatDur / o.sub;
    var start = ((o.countIn || 0) + (r.at || 0)) * perBar, n = Math.max(1, Math.round((r.bars || 2) * perBar)), to = r.to > 0 && r.to < 1 ? r.to : 0.7, T = [], t = 0;
    for (var i = 0; i <= start + n; i++) { T.push(t); var k = i - start; t += k < 0 ? base : base / (1 - (1 - to) * (k + 0.5) / n); }
    this._rt = T; this._ritEnd = start + n;      // the last tick: the downbeat after the ritardando
  };
  /* time of beat b (0-based, counted from the first beat after the count-in) */
  PN.Metro.prototype.beatTime = function (b) {
    if (this._rt) return this.tickTime((b + (this.o.countIn || 0) * this.mi.beats) * this.o.sub);
    return this.t0 + (b + (this.o.countIn || 0) * this.mi.beats) * this.beatDur;
  };
  PN.Metro.prototype.barOfTick = function (i) {
    var perBar = this.mi.beats * this.o.sub;
    return Math.floor(i / perBar) - (this.o.countIn || 0);
  };
  PN.Metro.prototype.isSilentBar = function (bar) {
    if (this.o.silentFn) return bar >= 0 && !!this.o.silentFn(bar);
    var s = this.o.silent;
    if (!s || bar < 0) return false;
    var cyc = s[0] + s[1];
    return (bar % cyc) >= s[0];
  };
  PN.Metro.prototype._schedule = function () {
    var c = MT.audio.ctx; if (!c || !this.running) return;
    var horizon = c.currentTime + 0.12, o = this.o, mi = this.mi, perBar = mi.beats * o.sub;
    while (this.tickTime(this.next) < horizon) {
      var i = this.next, t = this.tickTime(i), inBar = i % perBar, bar = this.barOfTick(i);
      var isBeat = inBar % o.sub === 0, isDown = inBar === 0;
      var silent = this.isSilentBar(bar);
      if (o.sound && !silent) {
        if (o.hi) { if (isBeat) A.hiClick(t, isDown && o.accent, o.clickVol); }
        else {
          var kind = isDown && o.accent ? 'accent' : (isBeat ? 'click' : 'sub');
          MT.audio.perc(kind, t, o.clickVol * (bar < 0 ? 0.9 : 1));
        }
        if (isBeat) (this.clicks = this.clicks || []).push(t);
      }
      if (o.onTick) {
        var info = { i: i, t: t, bar: bar, beat: Math.floor(inBar / o.sub), sub: inBar % o.sub, down: isDown, silent: silent, countIn: bar < 0 };
        var delay = Math.max(0, (t - c.currentTime) * 1000);
        (function (inf) { setTimeout(function () { if (o.onTick) o.onTick(inf); }, delay); })(info);
      }
      this.next++;
      if (this._rt && i >= this._ritEnd) {      // the ritardando is over: stop after its last tick
        var self = this, dl = Math.max(0, (t - c.currentTime) * 1000) + 400;
        this.running = false; if (this._timer) clearInterval(this._timer); this._timer = null;
        if (o.onEnd) setTimeout(function () { o.onEnd(self); }, dl);
        break;
      }
    }
  };
  PN.Metro.prototype.stop = function () {
    this.running = false;
    if (this._timer) clearInterval(this._timer);
    this._timer = null;
  };
  PN.metros = [];
  PN.stopMetros = function () { PN.metros.forEach(function (m) { try { m.stop(); } catch (e) { } }); };
  /* 7w E228 (RB3 存疑 2): a measurement interrupted — the page hidden (another app, the lock screen) or the book's sound stopped by the
     system (the AudioContext turning 'interrupted': Safari during a call; or 'suspended'). PN.breakWatch(fn) at the start of a take:
     fn(why) once, at the first of them ('hidden' | 'interrupted' | 'suspended'); w.hit = that why (null: none); w.stop() when the take
     is over. Only a change during the take counts: a context still suspended at the start (MT.audio.ensure() has just asked it to
     resume, or the page was never clicked) is not one; a page already hidden at the start is. The sound counts as stopped when it
     stays stopped for BREAK_MS (a call, an alarm, Siri): a blink of the audio session (the microphone being switched on) is not one */
  var BREAK_MS = 500;
  PN.breakWatch = function (fn) {
    var c = window.MT && MT.audio ? MT.audio.ctx : null, w = { hit: null, off: false }, pend = 0;
    function stopped() { var s = c && c.state; return s === 'interrupted' || s === 'suspended' ? s : ''; }
    function fire(why) { clearTimeout(pend); if (w.hit || w.off) return; w.hit = why; if (fn) { try { fn(why); } catch (e) { if (PN.errors) PN.errors.push('breakWatch: ' + e); } } }
    function vis() { if (document.hidden) fire('hidden'); }
    function sc() { clearTimeout(pend); if (stopped()) pend = setTimeout(function () { var s = stopped(); if (s) fire(s); }, BREAK_MS); }
    document.addEventListener('visibilitychange', vis);
    if (c && c.addEventListener) c.addEventListener('statechange', sc);
    w.stop = function () { w.off = true; clearTimeout(pend); document.removeEventListener('visibilitychange', vis); if (c && c.removeEventListener) c.removeEventListener('statechange', sc); };
    if (document.hidden) setTimeout(vis, 0);
    return w;
  };
  PN.BREAK_TXT = '中途被打断了（切到别的 App、锁屏或来电），不记合格或没合格。';      // E228: what an interrupted take, question or set says
  PN.BREAK_TIP = '再测以前，先打开勿扰模式，把自动锁定改得比这一遍长。';

  // ---------------------------------------------------------------- .pn-metro widget
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
  PN.el = el;
  function initMetro(box) {
    var bpm = +(box.getAttribute('data-bpm') || 72), meter = box.getAttribute('data-meter') || '4/4';
    var sub = +(box.getAttribute('data-sub') || 1), accent = box.getAttribute('data-accent') !== '0';
    var silentAttr = box.getAttribute('data-silent') || '', ladder = (box.getAttribute('data-ladder') || '').split(':').map(Number);
    var silent = /^\d+:\d+$/.test(silentAttr) && silentAttr !== '0' ? silentAttr.split(':').map(Number) : null;
    /* 第 5 批 E89 (W22, R1 第 14 条: 第 61–63 课、毕业 A): data-countin-only="2" — only the first 2 bars sound (the count-in), then the
       metronome is silent to the end; data-silent-dots="0" — in a silent bar the beat dots do not light either (before, the dots
       went on beating with the sound off: looking up at them the learner was not keeping time alone). countin-only implies it. */
    var cOnly = Math.round(+(box.getAttribute('data-countin-only') || 0)) || 0;
    if (cOnly > 0) silent = [cOnly, 1000000];
    var darkSil = box.getAttribute('data-silent-dots') === '0' || (cOnly > 0 && box.getAttribute('data-silent-dots') !== '1');
    // data-rit (第 55 课): "1" = 2:2:0.7 — 2 bars in tempo, then 2 bars slowing down to 70 %, the next downbeat, stop
    var ritA = box.getAttribute('data-rit'), rit = null;
    if (ritA && ritA !== '0') { var rp = ritA === '1' ? [2, 2, 0.7] : ritA.split(':').map(Number); if (rp.length === 3 && rp[0] >= 0 && rp[1] > 0 && rp[2] > 0 && rp[2] < 1) rit = { at: rp[0], bars: rp[1], to: rp[2] }; }
    box.classList.add('pn-w');
    box.innerHTML = '';
    var head = el('div', 'pn-head', '▶ 节拍器');
    var row = el('div', 'pn-row');
    var bPlay = el('button', 'pn-btn big', '▶ 开始');
    var bMinus4 = el('button', 'pn-btn', '−4'), bMinus = el('button', 'pn-btn', '−1');
    var disp = el('span', 'pn-bpm', ''), bPlus = el('button', 'pn-btn', '+1'), bPlus4 = el('button', 'pn-btn', '+4');
    var meterSel = el('select', 'pn-sel');
    ['2/4', '3/4', '4/4', '3/8', '6/8', '12/8'].forEach(function (m) { var op = el('option', '', m); op.value = m; if (m === meter) op.selected = true; meterSel.appendChild(op); });
    var subSel = el('select', 'pn-sel');
    [[1, '不细分'], [2, '八分细分'], [3, '三连音细分'], [4, '十六分细分']].forEach(function (x) { var op = el('option', '', x[1]); op.value = x[0]; if (x[0] === sub) op.selected = true; subSel.appendChild(op); });
    var silChk = el('label', 'pn-chk', '<input type="checkbox"> 静音小节（响 2 静 2）');
    // click sound: wood (default) or the high "tick" the measuring analyzers use (so practice sounds like the test)
    var sndSel = el('select', 'pn-sel'), sndPref = 'wood';
    try { sndPref = localStorage.getItem('pn-metro-sound') || 'wood'; } catch (e) { }
    [['wood', '木鱼声'], ['hi', '高音“嗒”（和测量时一样）']].forEach(function (x) { var op = el('option', '', x[1]); op.value = x[0]; if (x[0] === sndPref) op.selected = true; sndSel.appendChild(op); });
    if (silent) { silChk.firstChild.checked = true; silChk.lastChild.textContent = cOnly > 0 ? ' 只响前 ' + cOnly + ' 小节（预备拍），之后静音' + (darkSil ? '、拍点不亮' : '') : ' 静音小节（响 ' + silent[0] + ' 静 ' + silent[1] + '）' + (darkSil ? '，静音时拍点不亮' : ''); }
    [bPlay, bMinus4, bMinus, disp, bPlus, bPlus4, meterSel, subSel, sndSel, silChk].forEach(function (x) { row.appendChild(x); });
    var ritChk = null;
    if (rit) { ritChk = el('label', 'pn-chk', '<input type="checkbox" checked> 渐慢（照原速 ' + rit.at + ' 小节，后 ' + rit.bars + ' 小节慢到 ' + Math.round(rit.to * 100) + '%，落在下一小节第 1 拍，然后停）'); row.appendChild(ritChk); }
    var dots = el('div', 'pn-dots'), darkNote = el('div', 'pn-note pn-dark-note', '');
    var lad = null;
    if (ladder.length === 3 && ladder[0]) {
      lad = el('div', 'pn-row pn-ladder');
      var bNext = el('button', 'pn-btn', '下一级 ▲'), bPrev = el('button', 'pn-btn', '退一级 ▼'), lab = el('span', 'pn-note', '');
      lad.appendChild(el('span', 'pn-note', '逐级提速：' + ladder[0] + ' → ' + ladder[2] + '，每级 +' + ladder[1] + '。'));
      lad.appendChild(bPrev); lad.appendChild(bNext); lad.appendChild(lab);
      bNext.onclick = function () { setBpm(Math.min(ladder[2], bpm + ladder[1])); };
      bPrev.onclick = function () { setBpm(Math.max(ladder[0], bpm - ladder[1])); };
    }
    box.appendChild(head); box.appendChild(row); if (lad) box.appendChild(lad); box.appendChild(dots); if (darkSil) box.appendChild(darkNote);
    var met = null;
    function drawDots() {
      var mi = meterInfo(meterSel.value); dots.innerHTML = '';
      for (var i = 0; i < mi.beats; i++) dots.appendChild(el('span', 'pn-dot' + (i === 0 ? ' down' : ''), String(i + 1)));
    }
    function setBpm(v) { bpm = Math.max(20, Math.min(300, Math.round(v))); disp.textContent = PN.beatSym(meterSel.value) + '=' + bpm; if (met) met.setBpm(bpm); }
    function start() {
      var sil = silChk.firstChild.checked ? (silent || [2, 2]) : null;
      if (!sil) { dots.classList.remove('dark'); darkNote.textContent = ''; }
      met = new PN.Metro({ box: box, bpm: bpm, meter: meterSel.value, sub: +subSel.value, accent: accent, silent: sil, hi: sndSel.value === 'hi',
        rit: ritChk && ritChk.firstChild.checked ? rit : null, onEnd: function (m) { if (met === m) stop(); },
        onTick: function (inf) {
          if (inf.sub !== 0) return;
          var ds = dots.children, dark = darkSil && inf.silent;      // E89: a silent bar keeps the dots dark
          for (var i = 0; i < ds.length; i++) ds[i].classList.toggle('on', !dark && i === inf.beat);
          dots.classList.toggle('silent', inf.silent && !dark); dots.classList.toggle('dark', dark);
          if (darkSil) darkNote.textContent = dark ? (cOnly > 0 ? '预备拍完了：节拍器和拍点都停了，接着自己守住拍子。' : '静音小节：拍点也不亮，自己守住拍子。') : '';
        } });
      if (!met.start()) return;
      PN.metros.push(met);
      PN.clock = met; PN.clock.box = box;
      bPlay.textContent = '■ 停止'; bPlay.classList.add('playing');
    }
    function stop() { if (met) met.stop(); met = null; bPlay.textContent = '▶ 开始'; bPlay.classList.remove('playing'); var ds = dots.children; for (var i = 0; i < ds.length; i++) ds[i].classList.remove('on'); dots.classList.remove('dark'); dots.classList.remove('silent'); darkNote.textContent = ''; }
    bPlay.onclick = function () { if (met) stop(); else start(); };
    bMinus.onclick = function () { setBpm(bpm - 1); }; bPlus.onclick = function () { setBpm(bpm + 1); };
    bMinus4.onclick = function () { setBpm(bpm - 4); }; bPlus4.onclick = function () { setBpm(bpm + 4); };
    meterSel.onchange = function () { drawDots(); setBpm(bpm); if (met) { stop(); start(); } };
    subSel.onchange = silChk.firstChild.onchange = function () { if (met) { stop(); start(); } };
    if (ritChk) ritChk.firstChild.onchange = function () { if (met) { stop(); start(); } };
    sndSel.onchange = function () { try { localStorage.setItem('pn-metro-sound', sndSel.value); } catch (e) { } if (met) { stop(); start(); } };
    drawDots(); setBpm(bpm);
    box._pnStop = stop;
  }
  PN.register('.pn-metro', initMetro);
  // stop button in the top bar also stops metronomes
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('stopAll');
    if (b) b.addEventListener('click', function () {
      document.querySelectorAll('.pn-metro').forEach(function (x) { if (x._pnStop) x._pnStop(); });
      if (PN.band && PN.band.stopAll) PN.band.stopAll();
    });
  });
})();
