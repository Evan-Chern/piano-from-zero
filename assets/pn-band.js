/* 《零基础钢琴弹奏》 pn-band: backing band (.pn-band), chord charts (.pn-chart), transcription player (.pn-player).
 * Parameters: briefs/03_components.md §18, §20, §25. */
(function () {
  'use strict';
  var PN = window.PN = window.PN || {};
  var el = function (t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
  var PCN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'], FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  var FLATKEYS = { 5: 1, 10: 1, 3: 1, 8: 1, 1: 1 };
  function keyPc(k) { k = (k || 'C').replace('♯', '#').replace('♭', 'b'); var m = /^([A-G])([#b]?)/.exec(k); return m ? (PCN[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12 : 0; }
  var QI = { '': [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus2: [0, 2, 7], sus4: [0, 5, 7], dim: [0, 3, 6], add9: [0, 4, 7, 14], '9': [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], '6': [0, 4, 7, 9], m7b5: [0, 3, 6, 10], dim7: [0, 3, 6, 9], '5': [0, 7],
    // 第 7 批 E36e (第 72 课：C+ 原来放成 C): aug m6 7sus4 mmaj7 13 6/9
    aug: [0, 4, 8], m6: [0, 3, 7, 9], '7sus4': [0, 5, 7, 10], mmaj7: [0, 3, 7, 11], '13': [0, 4, 7, 10, 14, 21], '69': [0, 4, 7, 9, 14] };
  /* parse a chord symbol "F#m7/E" -> {root, q, bass} (pcs) */
  function parseSym(s) {
    s = s.replace('♯', '#').replace('♭', 'b').replace('°7', 'dim7').replace('°', 'dim').replace(/ø7?/, 'm7b5').replace(/^([A-G][#b]?)6\/9/, '$169');      // E36e: 6/9; 7l: Cø7 too (it was read as Cm)
    var sl = s.split('/'), m = /^([A-G])([#b]?)(.*)$/.exec(sl[0]); if (!m) return null;
    var root = (PCN[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12, q = (m[3] || '').replace(/^(M7|Δ7?)/, 'maj7').replace(/^\+$/, 'aug').replace(/^(mM7|m\(maj7\))$/, 'mmaj7');
    if (!QI[q]) q = /^m/.test(q) && !/^maj/.test(q) ? 'm' : '';
    var bass = sl[1] ? keyPc(sl[1]) : root;
    return { root: root, q: q, bass: bass };
  }
  var ROM = { i: 0, ii: 2, iii: 4, iv: 5, v: 7, vi: 9, vii: 11 };
  var ROMm = { i: 0, ii: 2, iii: 3, iv: 5, v: 7, vi: 8, vii: 10 };      // a minor key (data-key="Am"): degrees of the natural minor
  function isMinorKey(k) { return /^[A-G][#b♯♭]?m$/.test(k || ''); }
  function keyLabel(kpc, flat, minor) { var n = (flat ? FLAT : SHARP)[kpc]; return minor ? n.charAt(0).toLowerCase() + n.slice(1) + ' 小调' : n + ' 大调'; }
  function parseRoman(tok, kpc, minor) {
    var m = /^(b|♭|#|♯)?(vii|iii|ii|iv|vi|v|i)(°|dim)?(maj7|m7|7|sus2|sus4|add9)?(\/([ivIV]+))?$/i.exec(tok); if (!m) return null;
    var base = (minor ? ROMm : ROM)[m[2].toLowerCase()], up = m[2] === m[2].toUpperCase(), shift = m[1] ? (/[b♭]/.test(m[1]) ? -1 : 1) : 0;
    var q = m[3] ? 'dim' : (up ? '' : 'm');
    if (m[4]) q = m[4] === '7' ? (up ? '7' : 'm7') : (m[4] === 'm7' ? 'm7' : m[4]);
    var root = (kpc + base + shift + 12) % 12;
    if (m[6]) { root = (kpc + ROM[m[6].toLowerCase()] + 7) % 12; q = q === '' ? '7' : q; }  // V/x
    return { root: root, q: q, bass: root };
  }
  /* "I*2 V vi IV" or "C G Am F" -> [{root,q,bass,beats}] */
  function parseProg(s, kpc, beatsPerBar, minor) {
    return (s || 'I V vi IV').split(/\s+/).filter(Boolean).map(function (tok) {
      var b = beatsPerBar, mm = /\*(\d+(\.\d+)?)$/.exec(tok); if (mm) { b = +mm[1]; tok = tok.replace(/\*.*$/, ''); }
      var c = /^[A-G]/.test(tok) ? parseSym(tok) : parseRoman(tok, kpc, minor);
      if (!c) c = { root: kpc, q: '', bass: kpc };
      c.beats = b; c.name = /^[A-G]/.test(tok) ? tok : tok;
      return c;
    });
  }
  PN.parseSym = parseSym; PN.parseProg = parseProg;
  function symName(c, flat) { var N = flat ? FLAT : SHARP; return N[c.root] + (c.q === '' ? '' : c.q) + (c.bass !== c.root ? '/' + N[c.bass] : ''); }
  // ---------------------------------------------------------------- styles: one bar of events on a grid of 'steps'
  /* each style: meter beats, steps per beat, drums {kick:[steps], snare:[], hat:[]}, bass [[step, toneIdx, lenSteps]], comp [[step, lenSteps, vel]] */
  var ST = {
    drums: { beats: 4, spb: 4, kick: [0, 8], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], bass: [], comp: [] },
    pop8: { beats: 4, spb: 4, kick: [0, 8, 10], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], bass: [[0, 0, 4], [6, 0, 2], [8, 0, 4], [14, 2, 2]], comp: [[0, 8, 0.45], [8, 8, 0.4]] },
    pop16: { beats: 4, spb: 4, kick: [0, 6, 8, 11], snare: [4, 12], hat: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], bass: [[0, 0, 3], [3, 0, 2], [6, 0, 2], [8, 0, 3], [11, 2, 2], [14, 0, 2]], comp: [[0, 2, 0.45], [3, 2, 0.4], [6, 2, 0.4], [10, 2, 0.4], [12, 2, 0.4]] },
    ballad: { beats: 4, spb: 4, kick: [0, 10], snare: [], wood: [4, 12], hat: [0, 4, 8, 12], soft: true, bass: [[0, 0, 8], [8, 0, 8]], comp: [[0, 16, 0.38]] },
    rock8: { beats: 4, spb: 4, kick: [0, 6, 8], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], bass: [[0, 0, 2], [2, 0, 2], [4, 0, 2], [6, 0, 2], [8, 0, 2], [10, 0, 2], [12, 0, 2], [14, 0, 2]], comp: [[0, 4, 0.5], [6, 2, 0.45], [8, 4, 0.5], [14, 2, 0.45]] },
    waltz: { beats: 3, spb: 4, kick: [0], snare: [], hat: [4, 8], bass: [[0, 0, 4]], comp: [[4, 3, 0.4], [8, 3, 0.4]] },
    six8: { beats: 2, spb: 6, kick: [0], snare: [6], hat: [0, 2, 4, 6, 8, 10], bass: [[0, 0, 6], [6, 2, 6]], comp: [[0, 6, 0.4], [6, 6, 0.38]] },
    twelve8: { beats: 4, spb: 6, kick: [0, 12], snare: [6, 18], hat: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22], soft: true, bass: [[0, 0, 12], [12, 0, 12]], comp: [[0, 2, 0.32], [2, 2, 0.28], [4, 2, 0.28], [6, 2, 0.3], [8, 2, 0.28], [10, 2, 0.28], [12, 2, 0.32], [14, 2, 0.28], [16, 2, 0.28], [18, 2, 0.3], [20, 2, 0.28], [22, 2, 0.28]] },
    rnb: { beats: 4, spb: 4, kick: [0, 7, 10], snare: [8], hat: [0, 2, 4, 6, 8, 10, 12, 14], soft: true, bass: [[0, 0, 6], [7, 0, 3], [10, 2, 4]], comp: [[0, 6, 0.36], [8, 8, 0.34]], swing: 0.55 },
    swing: { beats: 4, spb: 2, kick: [0], snare: [], ride: [0, 2, 3, 4, 6, 7], hat: [2, 6], bass: [[0, 0, 2], [2, 1, 2], [4, 2, 2], [6, 3, 2]], comp: [[2, 1, 0.35], [6, 1, 0.35]], swing: 0.667 },
    blues12: { beats: 4, spb: 2, kick: [0, 4], snare: [2, 6], hat: [0, 1, 2, 3, 4, 5, 6, 7], bass: [[0, 0, 1], [1, 1, 1], [2, 2, 1], [3, 1, 1], [4, 0, 1], [5, 1, 1], [6, 2, 1], [7, 1, 1]], comp: [[0, 2, 0.35], [4, 2, 0.35]], swing: 0.667, boogie: true },
    jazzwaltz: { beats: 3, spb: 2, kick: [0], snare: [], ride: [0, 2, 3, 4], hat: [2], bass: [[0, 0, 2], [2, 1, 2], [4, 2, 2]], comp: [[2, 2, 0.32], [5, 1, 0.3]], swing: 0.667 }
  };
  PN.BAND_STYLES = ST;
  /* 7l E164 (R2-乙必改 2): the comp notes struck at step i → [[lenSteps, vel]]. A comp note is cut where the chord changes under it, and
     a chord that comes in while one is held is struck again for the rest of it (抒情: one chord a bar held from beat 1 — the second
     chord of a bar of two sounded only in the bass); before, the note was held over the change */
  function compAt(st, seq, i, total, barSteps) {      // seq: the chord a step (PN.Band: {ch, first} a step)
    var C = function (k) { var x = seq[k % total]; return x && x.ch !== undefined ? x.ch : x; }, inBar = i % barSteps, ch = C(i), out = [];
    function until(len) { for (var j = 1; j < len; j++) if (C(i + j) !== ch) return j; return len; }
    st.comp.forEach(function (cp) { if (cp[0] === inBar) out.push([until(cp[1]), cp[2]]); });
    if (!out.length && i > 0 && C(i - 1) !== ch) st.comp.forEach(function (cp) { if (cp[0] < inBar && inBar < cp[0] + cp[1]) out.push([until(cp[0] + cp[1] - inBar), cp[2]]); });
    return out;
  }
  function voicing(c, center) {   // close voicing around 'center' (midi) for the comp
    var iv = QI[c.q] || QI[''], ns = iv.map(function (i) { return c.root + i; });
    var out = ns.map(function (pc) { var m = pc % 12 + 12 * Math.floor(center / 12); while (m < center - 5) m += 12; while (m > center + 7) m -= 12; return m; });
    return out.sort(function (a, b) { return a - b; });
  }
  /* 第 6 批之后 E108 (W23): the bass "near" — each chord's bass (a slash chord's: its bass note) in the octave nearest the one before
     (C → G down a fourth, C → G/B → Am a step down each; a tritone goes down); every 4 bars moved by whole octaves into G1–G3, so
     that it leaps as little as can be (an octave jump where 4 bars start, if the line would leave G1–G3: PN.fitLine); the style's
     other bass notes of the chord above it (the fifth over G/B's B is D). Without it (default) every bass note in C2–B2, as before. */
  /* PN.fitLine(ms, chunk, lo, hi): a line made by nearest moves (MIDI, any octave), chunk[i] = the group of note i (4 bars a group):
     each group moved by whole octaves (the notes still outside lo–hi folded in) so that its moves — and the one from the group
     before — leap as little beyond a tritone as can be, then nearest the middle of lo–hi */
  PN.fitLine = function (ms, chunk, lo, hi) {
    var out = ms.slice(), mid = (lo + hi) / 2, i = 0;
    function fold(m) { while (m < lo) m += 12; while (m > hi) m -= 12; return m; }
    while (i < out.length) {
      var j = i; while (j < out.length && chunk[j] === chunk[i]) j++;
      var best = null, bestS = 1e9;
      for (var s = -72; s <= 72; s += 12) {
        var g = [], sc = 0;
        for (var k = i; k < j; k++) g.push(fold(ms[k] + s));
        for (var q = 0; q < g.length; q++) { var pv = q ? g[q - 1] : (i ? out[i - 1] : null); if (pv !== null) sc += 10 * Math.max(0, Math.abs(g[q] - pv) - 6); }
        sc += Math.abs((Math.min.apply(null, g) + Math.max.apply(null, g)) / 2 - mid) / 12;
        if (sc < bestS - 1e-9) { bestS = sc; best = g; }
      }
      for (var k2 = i; k2 < j; k2++) out[k2] = best[k2 - i];
      i = j;
    }
    return out;
  };
  PN.nearLine = function (pcs, lo, hi, chunk) {      // pitch classes → MIDI notes, each in the octave nearest the one before, fitted into lo–hi
    var out = [], prev = null;
    pcs.forEach(function (pc) { var m = 48 + pc; if (prev !== null) { while (m - prev >= 6) m -= 12; while (prev - m > 6) m += 12; } out.push(m); prev = m; });
    return out.length ? PN.fitLine(out, chunk || out.map(function () { return 0; }), lo, hi) : out;
  };
  function nearRegs(prog) {      // the groups: 4 bars each (by the chords' beats)
    var bb = 0, ch4 = prog.map(function (ch) { var g = Math.floor(bb / 16 + 1e-9); bb += ch.beats; return g; });
    var ms = PN.nearLine(prog.map(function (ch) { return ch.bass; }), 31, 55, ch4); prog.forEach(function (ch, i) { ch._nb = ms[i]; });
  }
  function bassMidi(ch, tone, near) { if (near && ch._nb !== undefined) return ch._nb + (((tone - ch._nb) % 12) + 12) % 12; var m = 36 + tone; if (m > 47) m -= 12; return m; }
  PN.Band = function (o) { this.o = o; this.running = false; };
  PN.Band.prototype.start = function (onBar) {
    var c = MT.audio.ensure(); if (!c) return;
    var o = this.o, st = ST[o.style] || ST.pop8;
    var spbSec = 60 / o.bpm, stepSec = spbSec / st.spb, barSec = spbSec * st.beats;
    var chords = o.prog, seq = [];
    if (o.bassNear) nearRegs(chords);      // E108
    chords.forEach(function (ch) { var steps = Math.round(ch.beats * st.spb); for (var k = 0; k < steps; k++) seq.push({ ch: ch, first: k === 0 }); });
    var barSteps = st.beats * st.spb, total = seq.length;
    var self = this; this.running = true; this.t0 = c.currentTime + 0.15 + (o.countIn ? barSec : 0); this.next = 0;
    if (o.countIn) for (var b = 0; b < st.beats; b++) MT.audio.perc(b ? 'click' : 'accent', c.currentTime + 0.15 + b * spbSec, 0.7);
    function sw(i) { if (!st.swing) return 0; var inBeatSteps = st.spb === 2 ? 2 : 4, pos = i % inBeatSteps; if (st.spb === 2 && pos === 1) return (st.swing - 0.5) * 2 * stepSec; if (st.spb === 4 && pos === 2) return (st.swing - 0.5) * 2 * stepSec * 2; return 0; }
    this.timer = setInterval(function () {
      if (o.box && !o.box.isConnected) { self.stop(); return; }      // 7q E206: its component taken off the page
      var horizon = c.currentTime + 0.15;
      while (self.running && self.t0 + self.next * stepSec < horizon) {
        var i = self.next, t = self.t0 + i * stepSec + sw(i), inBar = i % barSteps, barIdx = Math.floor(i / barSteps);
        if (o.bars && barIdx >= o.bars && !o.loop) { self.stop(); if (o.onEnd) setTimeout(function () { o.onEnd(self); }, Math.max(0, (t - c.currentTime) * 1000)); return; }
        var cell = seq[i % total], ch = cell.ch;
        var silent = o.silent && barIdx % (o.silent[0] + o.silent[1]) >= o.silent[0];
        if (inBar === 0 && onBar) (function (ci, bi) { setTimeout(function () { onBar(ci, bi); }, Math.max(0, (t - c.currentTime) * 1000)); })(ch, barIdx);
        if (!silent) {
          if (!o.mute.drums) {
            var v = st.soft ? 0.55 : 0.8;
            if (!o.mute.kick && st.kick.indexOf(inBar) >= 0) MT.audio.perc('kick', t, v);
            if (!o.mute.snare && st.snare && st.snare.indexOf(inBar) >= 0) MT.audio.perc('snare', t, v * 0.85);
            if (!o.mute.snare && st.wood && st.wood.indexOf(inBar) >= 0) MT.audio.perc('wood', t, 0.35);      // the rim click of 抒情 counts as the snare
            if (!o.mute.hat && st.hat && st.hat.indexOf(inBar) >= 0) MT.audio.perc('hat', t, (inBar % st.spb === 0 ? 0.55 : 0.38) * (st.soft ? 0.7 : 1));
            if (!o.mute.hat && st.ride && st.ride.indexOf(inBar) >= 0) MT.audio.perc('hat', t, 0.45);      // the ride of 摇摆 counts as the cymbal
          }
          if (!o.mute.bass) st.bass.forEach(function (bn) {
            if (bn[0] !== inBar) return;
            var iv = QI[ch.q] || QI[''], tone = bn[1] === 0 ? ch.bass : (ch.root + iv[Math.min(iv.length - 1, bn[1])]) % 12;
            if (st.boogie) tone = (ch.root + [0, 4, 7, 9, 10, 9, 7, 4][inBar % 8]) % 12;
            var m = bassMidi(ch, tone, o.bassNear);
            MT.audio.tone(MT.freq(m), t, bn[2] * stepSec * 0.92, { vel: 0.62, timbre: 'piano' });
          });
          if (!o.mute.chords) compAt(st, seq, i, total, barSteps).forEach(function (cp) {      // E164
            voicing(ch, 62).forEach(function (m) { MT.audio.tone(MT.freq(m), t, cp[0] * stepSec * 0.95, { vel: cp[1], timbre: 'piano' }); });
          });
        }
        self.next++;
      }
    }, 25);
  };
  PN.Band.prototype.stop = function () { this.running = false; clearInterval(this.timer); };
  /* PN.bandEvents({style, prog: "I V vi IV" | "C G Am F", keyPc | key, minor, bpm, bars, mute: {drums, kick, snare, hat, bass, chords},
     bass: 'near' (E108)})
     → [{t, perc, vel} | {t, m, d, vel}] from t = 0, exactly the notes PN.Band.start would play in those bars (no count-in, no silent
     bars); played with PN.playEvents. Used by listening questions (8 beat 还是 16 beat), which need the band's sound as one clip */
  PN.bandEvents = function (o) {
    var st = ST[o.style] || ST.pop8, kpc = o.keyPc !== undefined ? o.keyPc : keyPc(o.key || 'C'), mute = o.mute || {};
    var prog = typeof o.prog === 'string' ? parseProg(o.prog, kpc, st.beats, !!o.minor) : o.prog, near = o.bass === 'near';
    if (near) nearRegs(prog);      // E108
    var spbSec = 60 / o.bpm, stepSec = spbSec / st.spb, seq = [], ev = [];
    prog.forEach(function (ch) { var steps = Math.round(ch.beats * st.spb); for (var k = 0; k < steps; k++) seq.push(ch); });
    var barSteps = st.beats * st.spb, total = seq.length, n = (o.bars || 1) * barSteps;
    function sw(i) { if (!st.swing) return 0; var inBeatSteps = st.spb === 2 ? 2 : 4, pos = i % inBeatSteps; if (st.spb === 2 && pos === 1) return (st.swing - 0.5) * 2 * stepSec; if (st.spb === 4 && pos === 2) return (st.swing - 0.5) * 2 * stepSec * 2; return 0; }
    for (var i = 0; i < n; i++) {
      var t = i * stepSec + sw(i), inBar = i % barSteps, ch = seq[i % total];
      if (!mute.drums) {
        var v = st.soft ? 0.55 : 0.8;
        if (!mute.kick && st.kick.indexOf(inBar) >= 0) ev.push({ t: t, perc: 'kick', vel: v });
        if (!mute.snare && st.snare && st.snare.indexOf(inBar) >= 0) ev.push({ t: t, perc: 'snare', vel: v * 0.85 });
        if (!mute.snare && st.wood && st.wood.indexOf(inBar) >= 0) ev.push({ t: t, perc: 'wood', vel: 0.35 });
        if (!mute.hat && st.hat && st.hat.indexOf(inBar) >= 0) ev.push({ t: t, perc: 'hat', vel: (inBar % st.spb === 0 ? 0.55 : 0.38) * (st.soft ? 0.7 : 1) });
        if (!mute.hat && st.ride && st.ride.indexOf(inBar) >= 0) ev.push({ t: t, perc: 'hat', vel: 0.45 });
      }
      if (!mute.bass) st.bass.forEach(function (bn) {
        if (bn[0] !== inBar) return;
        var iv = QI[ch.q] || QI[''], tone = bn[1] === 0 ? ch.bass : (ch.root + iv[Math.min(iv.length - 1, bn[1])]) % 12;
        if (st.boogie) tone = (ch.root + [0, 4, 7, 9, 10, 9, 7, 4][inBar % 8]) % 12;
        var m = bassMidi(ch, tone, near);
        ev.push({ t: t, m: m, d: bn[2] * stepSec * 0.92, vel: 0.62 });
      });
      if (!mute.chords) compAt(st, seq, i, total, barSteps).forEach(function (cp) {      // E164
        voicing(ch, 62).forEach(function (m) { ev.push({ t: t, m: m, d: cp[0] * stepSec * 0.95, vel: cp[1] }); });
      });
    }
    return ev;
  };
  /* the meter a style is played in (for the tempo mark: ♩= or ♩.=) */
  PN.bandMeter = function (style) { var st = ST[style] || ST.pop8; return st.spb === 6 ? (st.beats === 2 ? '6/8' : '12/8') : (st.beats === 3 ? '3/4' : '4/4'); };
  PN.band = { all: [], stopAll: function () { PN.band.all.forEach(function (b) { try { b._stop(); } catch (e) { } }); } };
  PN.register('.pn-band', function (box) {
    var style = box.getAttribute('data-style') || 'pop8', st = ST[style] || ST.pop8;
    var black = box.getAttribute('data-scale') === 'black';
    var key = black ? 'F#' : (box.getAttribute('data-key') || 'C'), kpc = keyPc(key);
    var progS = black ? 'F#*4 D#m*4 C#sus4*4 F#*4' : (box.getAttribute('data-prog') || 'I V vi IV');
    var bpm = +(box.getAttribute('data-bpm') || 80), bars = +(box.getAttribute('data-bars') || 0), loop = box.getAttribute('data-loop') !== '0';
    var countIn = box.getAttribute('data-countin') !== '0';
    var sil = (box.getAttribute('data-silent') || '').split(':').map(Number);
    var mute = {}; (box.getAttribute('data-mute') || '').split(',').forEach(function (m) { if (m) mute[m.trim()] = true; });
    // data-drum-parts="1" (第 50 课 听鼓的律动): the drum kit as three switches — 底鼓 / 军鼓（抒情的边击也算）/ 踩镲（摇摆的叮叮镲也算）
    var parts = box.getAttribute('data-drum-parts') === '1';
    if (parts && mute.drums) { mute.kick = mute.snare = mute.hat = true; delete mute.drums; }
    var minorK = !black && isMinorKey(box.getAttribute('data-key'));
    var prog = parseProg(progS, kpc, st.beats, minorK), flat = !!FLATKEYS[minorK ? (kpc + 3) % 12 : kpc] && !black;
    box.classList.add('pn-w'); box.innerHTML = '';
    var NAMES = { drums: '只有鼓', pop8: '流行 8 beat', pop16: '流行 16 beat', ballad: '抒情', rock8: '摇滚八分', waltz: '华尔兹', six8: '6/8', twelve8: '12/8 抒情', rnb: 'R&B', swing: '摇摆', blues12: '12 小节布鲁斯', jazzwaltz: '爵士华尔兹' };
    var drumsOnly = style === 'drums';    // only a drum kit: no key, no chords, no bass/chord switches
    // 7s E222 (R3 建议 14: 第 73 课图 73.9 只有 C7，标题却是“12 小节布鲁斯”): the blues style named by its chords — the 12-bar form only
    // when the progression is 12 bars long, else the groove
    var nmS = NAMES[style] || style;
    if (style === 'blues12' && Math.abs(prog.reduce(function (s0, c) { return s0 + c.beats; }, 0) / st.beats - 12) > 1e-6) nmS = '布鲁斯律动';
    box.appendChild(el('div', 'pn-head', '▶ 陪练乐队 · ' + nmS + (drumsOnly ? '' : black ? ' · 黑键即兴背景（只用黑键也不会错）' : ' · ' + keyLabel(kpc, flat, minorK))));
    // 第 6 批之后（第 7 项）: a chord written by its name is shown as written (♯ ♭ for an ASCII # b); numerals are spelled in the key
    if (!drumsOnly) box.appendChild(el('div', 'pn-note', '和弦：' + prog.map(function (c) { return /^[A-G]/.test(c.name || '') ? String(c.name).replace(/([A-G])#/g, '$1♯').replace(/([A-G])b/g, '$1♭').replace(/(\d)b(\d)/g, '$1♭$2').replace(/#(\d)/g, '♯$1').replace(/\//g, '\u2060/\u2060') : symName(c, flat).replace(/\//g, '\u2060/\u2060'); }).join(' → ')));      // E106: a slash chord in one piece
    if (drumsOnly) { mute.bass = true; mute.chords = true; }
    var bsym = PN.beatSym ? PN.beatSym(PN.bandMeter(style)) : '♩';      // 6/8, 12/8: data-bpm is the dotted quarter (♩.=)
    var row = el('div', 'pn-row'), bGo = el('button', 'pn-btn big', '▶ 开始'), bm = el('button', 'pn-btn', '−4'), disp = el('span', 'pn-bpm', bsym + '=' + bpm), bp = el('button', 'pn-btn', '+4');
    var big = el('span', 'pn-big sm', '—'), barLab = el('span', 'pn-note', '');
    [bGo, bm, disp, bp, big, barLab].forEach(function (x) { row.appendChild(x); }); box.appendChild(row);
    var row2 = el('div', 'pn-row');
    var DRUMP = [['kick', '底鼓'], ['snare', '军鼓'], ['hat', '踩镲']];
    (parts ? (drumsOnly ? DRUMP : DRUMP.concat([['bass', '贝斯'], ['chords', '和弦']])) : (drumsOnly ? [] : [['drums', '鼓'], ['bass', '贝斯'], ['chords', '和弦']])).forEach(function (p) {
      var l = el('label', 'pn-chk', '<input type="checkbox"' + (mute[p[0]] ? '' : ' checked') + '> ' + p[1]);
      l.firstChild.onchange = function () { mute[p[0]] = !l.firstChild.checked; };
      row2.appendChild(l);
    });
    box.appendChild(row2);
    var band = null;
    function stop() { if (band) band.stop(); band = null; bGo.textContent = '▶ 开始'; bGo.classList.remove('playing'); big.textContent = '—'; }
    box._stop = stop; PN.band.all.push(box);
    bGo.onclick = function () {
      if (band) return stop();
      band = new PN.Band({ box: box, style: style, prog: prog, bpm: bpm, bars: bars, loop: loop && !bars, countIn: countIn, mute: mute, silent: sil.length === 2 && sil[0] ? sil : null, bassNear: box.getAttribute('data-bass') === 'near',      // E108
        onEnd: function (b) { if (band === b) stop(); } });      // data-bars: played through, the button back to ▶ 开始
      band.start(function (ch, bi) { big.textContent = drumsOnly ? '♩' : symName(ch, flat); barLab.textContent = '第 ' + (bi + 1) + ' 小节'; });
      bGo.textContent = '■ 停止'; bGo.classList.add('playing');
    };
    bm.onclick = function () { bpm = Math.max(40, bpm - 4); disp.textContent = bsym + '=' + bpm; if (band) { stop(); bGo.onclick(); } };
    bp.onclick = function () { bpm = Math.min(200, bpm + 4); disp.textContent = bsym + '=' + bpm; if (band) { stop(); bGo.onclick(); } };
  });

  // ================================================================ .pn-chart
  function transposeSym(s, n, flat) {
    return s.replace(/([A-G])([#b♯♭]?)/g, function (all, L, a) { var pc = (PCN[L] + (/[#♯]/.test(a) ? 1 : /[b♭]/.test(a) ? -1 : 0) + n + 24) % 12; return (flat ? FLAT : SHARP)[pc]; });
  }
  PN.transposeSym = transposeSym;
  /* 数字和弦 (阶段 6 E13，第 57 课): a chord as its number in the major key — 1 2m 3m 4 5 6m, the numbers of pn-test number and
     pn-dict chords; the quality stays after the number (G7 → 5⁷, Dm7 → 2m⁷, Gsus4 → 5ˢᵘˢ⁴: the part with a digit raised), a slash
     bass is a number too (C/E → 1/3), a note outside the key gets ♭ / ♯ (B♭ in C → ♭7); a minor key's chart counts from its relative
     major (Am F C G → 6m 4 1 5, as 4536251 / 6415 are said). Anything that is not a chord symbol is left as it is. */
  var DEGN = ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7'];
  function pcOfName(L, a) { return (PCN[L] + (/[#♯]/.test(a) ? 1 : /[b♭]/.test(a) ? -1 : 0) + 12) % 12; }
  function numberSym(s, tonic) {
    var m = /^([A-G])([#b♯♭]?)((?:m?6\/9)?[^\/]*)(?:\/([A-G])([#b♯♭]?))?$/.exec(s); if (!m) return s;      // E36: "C6/9" keeps its 6/9
    var q = m[3] || '', qs = /\d/.test(q) ? (/^m(?!aj)/.test(q) ? 'm<sup>' + q.slice(1) + '</sup>' : '<sup>' + q + '</sup>') : q;
    return DEGN[(pcOfName(m[1], m[2]) - tonic + 12) % 12] + qs + (m[4] ? '/' + DEGN[(pcOfName(m[4], m[5]) - tonic + 12) % 12] : '');
  }
  PN.numberSym = numberSym;
  /* the chart's letters moved by scale step (阶段 6 E13): each root / bass keeps its place in the key — B♭ in C is ♭7, so in G it is F,
     E♭ in C (♭3) is B♭ in G, F♯ major's 7 is E♯ (theory.py's spelling); unmoved, a chord keeps the letter it was written with (Bb stays
     B♭ in C — transposeSym spells by the key and would show A♯). fromL / toL: the major keys' letters, fromPc / toPc their pcs */
  var LET = 'CDEFGAB';
  function spellShift(s, fromL, fromPc, toL, toPc, flat) {
    var d = ((toPc - fromPc) % 12 + 12) % 12, st = (LET.indexOf(toL) - LET.indexOf(fromL) + 7) % 7;
    return s.replace(/([A-G])([#b♯♭]?)/g, function (all, L, a) {
      var pc = (pcOfName(L, a) + d) % 12, nl = LET.charAt((LET.indexOf(L) + st) % 7), off = ((pc - PCN[nl]) % 12 + 12) % 12;
      return off === 0 ? nl : off === 1 ? nl + '♯' : off === 11 ? nl + '♭' : (flat ? FLAT : SHARP)[pc];
    });
  }
  function majTonic(k) { return isMinorKey(k) ? (keyPc(k) + 3) % 12 : keyPc(k); }      // "Am" → C's pc: numbers count from the major
  function zhKey(maj, minor) {      // the key's name as the book writes it: G 大调, ♭B 大调, e 小调, ♯c 小调
    var pc = minor ? (maj + 9) % 12 : maj, n = (FLATKEYS[maj] ? FLAT : SHARP)[pc];
    n = n.length > 1 ? n.charAt(1) + n.charAt(0) : n;
    return minor ? n.replace(/[A-G]/, function (x) { return x.toLowerCase(); }) + ' 小调' : n + ' 大调';
  }
  /* 和弦的音名 (阶段 6 E12, pn-rec data-cexpect): the chord tones, the bass (a slash chord's note after the slash), and the tones that
     must be there — the third (a sus chord's 2nd / 4th) and a seventh chord's seventh; the fifth may be left out (s6 决定 D2) — but not
     the diminished or augmented triad's: its fifth is what it is (7p E191, 第 72 课审稿必改 3: the passing chords of 第 72 课 played
     without it passed); dim7, m7♭5 as before (dim7 may leave its fifth out, as the page says).
     Its own table (the band's QI voices fewer qualities and must not change). null = not a chord symbol / unknown quality. */
  var CQ = { '': [[0, 4, 7], [4]], m: [[0, 3, 7], [3]], '7': [[0, 4, 7, 10], [4, 10]], maj7: [[0, 4, 7, 11], [4, 11]], m7: [[0, 3, 7, 10], [3, 10]],
    sus2: [[0, 2, 7], [2]], sus4: [[0, 5, 7], [5]], sus: [[0, 5, 7], [5]], '7sus4': [[0, 5, 7, 10], [5, 10]], dim: [[0, 3, 6], [3, 6]], dim7: [[0, 3, 6, 9], [3, 9]],
    m7b5: [[0, 3, 6, 10], [3, 10]], aug: [[0, 4, 8], [4, 8]], add9: [[0, 2, 4, 7], [4]], add2: [[0, 2, 4, 7], [4]], madd9: [[0, 2, 3, 7], [3]],
    '6': [[0, 4, 7, 9], [4]], m6: [[0, 3, 7, 9], [3]], '9': [[0, 2, 4, 7, 10], [4, 10]], m9: [[0, 2, 3, 7, 10], [3, 10]], maj9: [[0, 2, 4, 7, 11], [4, 11]],
    mmaj7: [[0, 3, 7, 11], [3, 11]], '5': [[0, 7], []],
    /* 第 7 批 E36 (第 71 课色彩和弦、2-5-1 的右手四音排列): 6/9 (written "C6/9", not a slash chord), 13, 7♯9, 7♭9, 11, m11, 9sus4 — the third (sus: its 4th) and
       the seventh must be there (11: the seventh; its third is usually left out under the 11th), the other tones may be left out */
    '69': [[0, 2, 4, 7, 9], [4]], m69: [[0, 2, 3, 7, 9], [3]], '13': [[0, 2, 4, 7, 9, 10], [4, 10]], '7#9': [[0, 3, 4, 7, 10], [4, 10]],
    '7b9': [[0, 1, 4, 7, 10], [4, 10]], '11': [[0, 2, 4, 5, 7, 10], [10]], m11: [[0, 2, 3, 5, 7, 10], [3, 10]], '9sus4': [[0, 2, 5, 7, 10], [5, 10]] };
  function chordInfo(sym) {
    if (!sym) return null;
    var s = String(sym).replace(/♯/g, '#').replace(/♭/g, 'b').replace(/⁷/g, '7').replace('°7', 'dim7').replace('°', 'dim').replace(/ø7?/, 'm7b5').replace(/^([A-G][#b]?m?)6\/9/, '$169');      // E36: 6/9
    var sl = s.split('/'), m = /^([A-G])([#b]?)(.*)$/.exec(sl[0]); if (!m || sl.length > 2) return null;
    var q = m[3].replace(/^(M7|Δ7?|ma7)$/, 'maj7').replace(/^(min|mi)/, 'm').replace(/^\+$/, 'aug').replace(/^(mM7|m\(maj7\))$/, 'mmaj7'), d = CQ[q];
    if (!d) return null;
    var root = pcOfName(m[1], m[2]), bass = root;
    if (sl[1]) { var mb = /^([A-G])([#b]?)$/.exec(sl[1]); if (!mb) return null; bass = pcOfName(mb[1], mb[2]); }
    var pcs = d[0].map(function (x) { return (root + x) % 12; }); if (pcs.indexOf(bass) < 0) pcs.push(bass);
    return { root: root, bass: bass, q: q, pcs: pcs, need: d[1].map(function (x) { return (root + x) % 12; }), sus: /sus/.test(q) };
  }
  PN.chordInfo = chordInfo;
  // a number chord in a major key → its name: "6m" in G → Em, "5/7" → D/F♯, "♭7" → F in G; "57" is 5 with a seventh (D7 in G)
  var MAJ = [0, 2, 4, 5, 7, 9, 11];
  function numChord(tok, tonic, flat) {
    var m = /^([b♭#♯]?)([1-7])(.*?)(?:\/([b♭#♯]?)([1-7]))?$/.exec(String(tok).replace(/⁷/g, '7')); if (!m) return null;
    var a = function (x) { return /[#♯]/.test(x) ? 1 : /[b♭]/.test(x) ? -1 : 0; }, N = flat ? FLAT : SHARP;
    return N[(tonic + MAJ[+m[2] - 1] + a(m[1]) + 12) % 12] + m[3] + (m[5] ? '/' + N[(tonic + MAJ[+m[5] - 1] + a(m[4]) + 12) % 12] : '');
  }
  PN.numChord = numChord;
  PN.pcName = function (pc, flat) { return (flat ? FLAT : SHARP)[(pc % 12 + 12) % 12]; };
  PN.keyTonic = majTonic; PN.flatKey = function (maj) { return !!FLATKEYS[maj]; }; PN.zhKey = zhKey;
  // the key drawn in the page's chord chart (data-keys; pn-rec data-key="chart"): {tonic, orig (major pcs), minor, name}; null = no such chart
  // 阶段 7 第 2 批 E43: PN.chartKey(id) — the chart with that id (or the first .pn-chart inside the element with that id: a page with
  // several draw charts, pn-rec data-chart="id" / data-key="chart:id"); no id: the first draw chart, as before
  function chartEl(id) {
    if (!id) return document.querySelector('.pn-chart[data-keys], .pn-chart[data-gen]');      // E24: or the generated chart
    var e = document.getElementById(id); if (!e) return null;
    return e.classList.contains('pn-chart') ? e : e.querySelector('.pn-chart');
  }
  PN.chartEl = chartEl;
  PN.chartKey = function (id) { var b = chartEl(id); return b && b._chartKey ? b._chartKey() : null; };
  // the chart's chords as they are played on the piano now (drawn key, capo worked out, a generated chart's): {bars: [[sym]] | null
  // (a lyrics chart has no bars), list, tonic, name, flat, bpm (data-bpm / the generated chart's), nBars, meter, gen}
  PN.chartChords = function (id) { var b = chartEl(id); return b && b._chartChords ? b._chartChords() : null; };
  /* 阶段 7 第 2 批 E24: phrases for the chart generator, 4 bars in numbers ("2m+5": two chords in the bar, two beats each).
     Openings end open (5, 4, 6m), closings on 1 after 5 / 4 / 4/5, chorus openings start on 4 or 6m. With a slash: only when
     data-chords has "slash". */
  var GEN_OPEN = ['1 5 6m 4', '1 6m 4 5', '1 4 1 5', '1 3m 4 5', '6m 4 1 5', '1 6m 2m 5', '1 4 6m 5', '1 5/7 6m 5', '1 1/3 4 5', '1 5/7 6m 1/5'];
  var GEN_CHORUS = ['4 5 3m 6m', '4 5 1 6m', '6m 4 1 5', '4 1 5 6m', '4 1/3 2m 5', '6m 5 4 5', '4 5 6m 6m', '2m 5 1 6m'];
  var GEN_CLOSE = ['4 5 1 1', '2m 5 1 1', '6m 2m 5 1', '4 2m 5 1', '6m 4 5 1', '4 1/5 5 1', '2m 4/5 1 1', '4 4/5 1 1', '1 4 2m+5 1', '6m 4 2m+5 1', '3m 6m 2m+5 1'];
  var GEN7 = { '1': ['1maj7', 0.2], '2m': ['2m7', 0.45], '3m': ['3m7', 0.3], '4': ['4maj7', 0.3], '5': ['57', 0.5], '6m': ['6m7', 0.3] };
  var GEN_SHAPES = [0, 7, 2, 9, 4];      // guitar shapes: C G D A E (major)
  /* a small seeded generator (mulberry32): the same seed, the same chart (阶段 7 第 2e 批 E66: a measured take records its chart's seed) */
  function seedRand(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  PN._seedRand = seedRand;
  function genChart(o) {      // o = {keys: [pc], bars, max, allow: {7, sus, slash}, meter, tempos: [bpm], guitar, lyrics: [line], seed}
    var R = o.seed ? seedRand(o.seed) : Math.random, pick = function (a) { return a[Math.floor(R() * a.length)]; }, three = o.meter === '3/4';
    var nPh = Math.max(1, Math.round(o.bars / 4)), slashOK = function (t) { return o.allow.slash || t.indexOf('/') < 0; };
    var open = GEN_OPEN.filter(slashOK), cho = GEN_CHORUS.filter(slashOK), clo = GEN_CLOSE.filter(slashOK).filter(function (t) { return !three || t.indexOf('+') < 0; });
    var plan = [];
    for (var p0 = 0; p0 < nPh; p0++) plan.push(p0 === nPh - 1 ? clo : p0 === 0 ? open : (p0 % 2 ? clo : cho));
    if (nPh === 3) plan = [open, cho, clo];
    var best = null, k, j;
    for (var tries = 0; tries < 600; tries++) {
      var bars = [], cad = {}, ps = tries < 150 ? 1 : tries < 300 ? 0.5 : tries < 400 ? 0.25 : 0;      // fewer changes, then none, until ≤ data-max chords
      plan.forEach(function (pool) { var t4 = pick(pool).split(' '); t4.forEach(function (b) { bars.push(b.split('+')); }); if (pool === clo) cad[bars.length - 1] = 1; });
      for (k = 0; k < bars.length; k++) {
        var b = bars[k], next = k + 1 < bars.length ? bars[k + 1][0] : null, end = !!cad[k];      // end: a closing phrase's last bar stays 1 (or 1maj7)
        for (j = 0; j < b.length; j++) {
          var t = b[j], nx = j + 1 < b.length ? b[j + 1] : next;
          if (o.allow.slash && b.length === 1 && !end) {      // a few more slashes on the way: 5/7 → 6m, 1/3 → 4
            if (t === '5' && nx === '6m' && R() < 0.35 * ps) t = '5/7';
            else if (t === '1' && k > 0 && nx === '4' && R() < 0.25 * ps) t = '1/3';
          }
          if (o.allow['7'] && GEN7[t] && !(end && t !== '1') && R() < GEN7[t][1] * ps * (t === '5' && (nx === '1' || nx === '6m') ? 1.4 : 1)) t = GEN7[t][0];
          if (o.allow.sus && b.length === 1 && !three && !end) {
            if (t === '5' && R() < 0.3 * ps) { bars[k] = ['5sus4', '5']; b = bars[k]; break; }
            if (t === '1' && k > 0 && R() < 0.2 * ps) t = '1sus2';
            else if (t === '4' && R() < 0.15 * ps) t = '4sus2';
          }
          b[j] = t;
        }
      }
      var distinct = {}; bars.forEach(function (bb) { bb.forEach(function (x) { distinct[x] = 1; }); });
      var nd = Object.keys(distinct).length;
      if (!best || (best.nd > o.max && nd < best.nd)) best = { bars: bars, nd: nd };
      if (nd <= o.max) break;
    }
    // the key: the piano key from data-gen; a guitar chart: a shape (C G D A E) and a capo 1–7 that sound in it
    var piano = pick(o.keys), key = piano, capo = 0;
    if (o.guitar) {
      var opts = [];
      GEN_SHAPES.forEach(function (sh) { for (var cp = 1; cp <= 7; cp++) if ((sh + cp) % 12 === piano) { opts.push([sh, cp]); if (cp <= 5) opts.push([sh, cp]); } });
      if (!opts.length) GEN_SHAPES.forEach(function (sh) { for (var cp = 1; cp <= 7; cp++) if (o.keys.indexOf((sh + cp) % 12) >= 0) opts.push([sh, cp]); });
      var sc = opts.length ? pick(opts) : [7, 3]; key = sc[0]; capo = sc[1]; piano = (key + capo) % 12;
    }
    var fl = !!FLATKEYS[key], rows = [], lines = (o.lyrics || []).slice();
    for (k = lines.length - 1; k > 0; k--) { j = Math.floor(R() * (k + 1)); var tt = lines[k]; lines[k] = lines[j]; lines[j] = tt; }
    for (var ph = 0; ph < best.bars.length / 4; ph++) {
      var line = lines.length ? lines[ph % lines.length] : '', ch = Array.from ? Array.from(line) : line.split(''), wds = ['', '', '', ''];
      if (ch.length) {
        var rest = ch.slice(0, -1), per = Math.floor(rest.length / 3), rem = rest.length % 3, q = 0;
        for (var bi = 0; bi < 3; bi++) { var nn = per + (bi < rem ? 1 : 0); wds[bi] = rest.slice(q, q + nn).join(''); q += nn; }
        wds[3] = ch[ch.length - 1];
      }
      rows.push(best.bars.slice(ph * 4, ph * 4 + 4).map(function (bb, bi2) { return { s: bb.map(function (x) { return numChord(x, key, fl); }), w: wds[bi2] || '' }; }));
    }
    return { key: (fl ? FLAT : SHARP)[key].replace('♯', '#').replace('♭', 'b'), capo: capo, piano: piano, rows: rows, bpm: pick(o.tempos), meter: o.meter, n: best.bars.length, nd: best.nd,
      id: o.seed ? 's' + (o.seed >>> 0).toString(36) : Date.now().toString(36) + Math.floor(R() * 1e6).toString(36), seed: o.seed || null };
  }
  PN._genChart = genChart;      // tests
  PN.register('.pn-chart', function (box) {
    var raw = box.getAttribute('data-src-text') || box.textContent; box.setAttribute('data-src-text', raw);
    var fmt = box.getAttribute('data-format') || 'bars', key = box.getAttribute('data-key') || 'C', capo = +(box.getAttribute('data-capo') || 0);
    var guitar = box.getAttribute('data-guitar') === '1', ctl = box.hasAttribute('data-transpose-ctl'), shift = 0;
    /* 阶段 6 E13 (第 57 课). data-numbers="1": the chart in numbers, a button shows the chord names; "later": the names first, the
       numbers behind a button (write them yourself first). data-keys="C G D F" (+ data-draw="3": how many, default 1; data-other="1":
       not the chart's own key; data-time="5": minutes): "抽一个调" draws from the list — kept for the day, "重新抽" draws again —
       and the chart in the drawn key stays hidden until "看答案"; with data-time the time from the draw to the first "看答案" is shown
       against the limit. None of these: the chart shows as before. */
    var numAttr = box.getAttribute('data-numbers') || '', numOn = numAttr === '1' || numAttr === 'later', showNum = numAttr === '1';
    var dkeys = (box.getAttribute('data-keys') || '').split(/\s+/).filter(function (k) { return /^[A-G][#b♯♭]?m?$/.test(k); });
    var nDraw = Math.max(1, Math.min(dkeys.length, Math.round(+(box.getAttribute('data-draw') || 1)) || 1));
    var other = box.getAttribute('data-other') === '1', mins = +(box.getAttribute('data-time') || 0) || 0;
    var minor0 = isMinorKey(key), raw0 = majTonic(key), piano0 = (raw0 + (guitar ? capo : 0)) % 12, draw = null, timer = null;
    var L0 = (/^([A-G])/.exec(key) || [0, 'C'])[1], fromL = minor0 ? LET.charAt((LET.indexOf(L0) + 2) % 7) : L0;      // the major key's letter (a minor key: its relative major)
    var DKEY = 'pn-chart-draw-' + (String(location.pathname || '').split('/').pop() || 'page') + '-' + [].indexOf.call(document.querySelectorAll('.pn-chart'), box);
    /* 阶段 7 第 2 批 E24. data-gen="1" + data-keys="C G D F A B♭ E♭" (or data-gen="C G D …"; no keys = these seven): a new chord chart the book makes
       up each time — "▶ 出一份新谱" / "↻ 换一份新谱", the chart of the day kept on reload. data-bars (16; 8, 12), data-max (most
       different chords, 6), data-chords ("triad" — 1 2m 3m 4 5 6m — plus "7" "sus" "slash": what may come; default "triad 7 sus
       slash"), data-meter ("4/4" or "3/4"), data-tempo ("72-88": the ♩= written on it, in steps of 4; or one value). Under the bars
       one line of words a phrase, from the book's own lines (PN_LYRICS, built from lyrics_bank.txt). data-guitar="1": the shapes
       in C G D A E with a capo 1–7 so that the piano key is one of data-gen ("Capo 3"); with data-hide the key and the piano chords
       stay behind "看答案" (E25). A pn-rec with data-chart="this id" takes its chords (data-cexpect="chart"), tempo (data-bpm="chart")
       and bars (data-bars="chart"); a measured take (data-pass) makes a new chart when it starts, so each take is on a chart not
       seen before. */
    var genS = (box.getAttribute('data-gen') || '').trim(), genD = null;      // data-gen="1" + data-keys="…" (the keys to draw from) also
    /* 阶段 7 第 2e 批 E66 (x6 ⑫, the graduation tests): data-gen="C G D F" + data-keys="…" + data-other="1" (+ data-time): a generated
       chart in a key from data-gen, then a key to play it in drawn from data-keys (not the chart's own) — "现在弹" is that key (the
       analyzer of data-chart judges by it); its chords stay behind "看答案"; the clock (data-time) runs from the draw to the first
       "看答案" or to the measured take's "● 开始", and can pause (as 第 2c 批). With data-other, data-keys is that pool only (the
       chart's keys: data-gen's list; data-gen="1": C G D F A B♭ E♭). */
    var gOther = !!(genS && other && dkeys.length && !guitar), tkeys = gOther ? dkeys.filter(function (k) { return !isMinorKey(k); }) : [];
    if (gOther && !tkeys.length) gOther = false;
    var genKeys = genS ? (genS === '1' ? (gOther ? 'C G D F A B♭ E♭' : (box.getAttribute('data-keys') || 'C G D F A B♭ E♭')) : genS).split(/\s+/).map(function (k) { return /^[A-G][#b♯♭]?$/.test(k) ? keyPc(k) : null; }).filter(function (v) { return v !== null; }) : [];
    if (genS && !genKeys.length) genKeys = [0];
    if (genS) dkeys = [];      // a generated chart: data-keys is the pool of the generator (or, with data-other, of the key drawn), not E13's draw
    var GENKEY = DKEY.replace('pn-chart-draw-', 'pn-chart-gen-');
    function genSetKey() { key = genD.key; capo = genD.capo; minor0 = false; raw0 = majTonic(key); piano0 = (raw0 + (guitar ? capo : 0)) % 12; L0 = key.charAt(0); fromL = L0; }
    if (genKeys.length) {
      try { var gv0 = JSON.parse(localStorage.getItem(GENKEY) || 'null'); if (gv0 && gv0.d === (PN.records && PN.records.today ? PN.records.today(new Date()) : '') && gv0.g && gv0.g.rows) genD = gv0.g; } catch (e) { genD = null; }
      if (genD) genSetKey();
    }
    function genNew(opts) {
      var tm = (box.getAttribute('data-tempo') || '72-88').split(/[-–]/).map(Number).filter(function (v) { return v > 0; }), tempos = [];
      if (tm.length === 2) { for (var v = tm[0]; v <= tm[1] + 1e-9; v += 4) tempos.push(v); } else tempos = [tm[0] || 80];
      var al = {}; (box.getAttribute('data-chords') || 'triad 7 sus slash').split(/\s+/).forEach(function (w) { al[w] = 1; });
      var lyr = (window.PN_LYRICS || []).filter(function (x) { return typeof x === 'string' && x.trim(); });
      var seed = 1 + Math.floor(Math.random() * 2147483646);      // E66: the chart (and the key drawn for it) can be made again from this
      genD = genChart({ keys: genKeys, bars: Math.max(4, Math.round(+(box.getAttribute('data-bars') || 16)) || 16), max: Math.max(2, +(box.getAttribute('data-max') || 6) || 6), allow: al,
        meter: box.getAttribute('data-meter') === '3/4' ? '3/4' : '4/4', tempos: tempos, guitar: guitar, lyrics: box.getAttribute('data-lyrics') === '0' ? [] : lyr, seed: seed });
      if (gOther) genD.to = genTarget(genD, seed);
      genSetKey();
      if (opts && opts.measured) genD.measured = 1;
      genSaveD();
      // a new chart = data-time's clock starts; one made by a measured take's "● 开始" has no clock (the take's preparation is the time)
      if (gClock) { gst = opts && opts.measured ? { d: today(), acc: 0, run: null, used: null, shown: 0, noclock: 1 } : gMins ? { d: today(), acc: 0, run: Date.now(), used: null, shown: 0 } : null; gSave(); }
      render(); fire();
    }
    // E66: the key to play the chart in — from data-keys, not the chart's piano key; drawn from the chart's seed (the same seed, the same key)
    function genTarget(g, sd) { var pool = tkeys.filter(function (k) { return keyPc(k) !== g.piano; }); return pool.length ? pool[Math.floor(seedRand((sd ^ 0x5bd1e995) >>> 0)() * pool.length)] : null; }
    function genSaveD() { try { localStorage.setItem(GENKEY, JSON.stringify({ d: PN.records && PN.records.today ? PN.records.today(new Date()) : '', g: genD })); } catch (e) { } }
    box._genNew = genKeys.length ? genNew : null;
    box._genHas = function () { return !!genD; };
    /* 第 5 批 E102 (R3: 第 63 课吉他谱下面的分析器写着“和弦照上面那份和弦谱判（D 大调）”——正是要自己算的调): with data-guitar +
       data-hide the piano key is a secret until “看答案” has been clicked (once is enough) or a take on this chart has been judged
       (交卷); a new chart is a secret again. The analyzers ask _keySecret() before naming the key (and hear pn-chartkey when it ends). */
    var keyDone = false;
    box._keySecret = function () { return !!(gHide && !(gst && (gst.shown || gst.seen)) && !keyDone && !(genD && genD.done)); };
    box._keyDone = function () {
      if (genD && genD.measured && !genD.judged) { genD.judged = 1; genSaveD(); }      // 7p E197: the measured take on this chart has been judged
      if (!gHide || !box._keySecret()) return; if (genD) { genD.done = 1; genSaveD(); } else keyDone = true; fire();
    };
    // E66: what a measured take records about the chart (the seed makes it again: PN._genChart with the same data-* and seed)
    box._chartInfo = function () { return genD ? { gid: genD.id, gseed: genD.seed || null, gkey: genD.key, gcapo: genD.capo || 0, gto: genD.to || null } : null; };
    /* 阶段 7 第 2c 批 (第 63 课 ★): the hidden guitar chart the learner has been working out — today's, not measured yet, the answer
       still hidden — is the one a measured take plays: its "● 开始" stops the chart's clock (over data-time = that take fails) and
       marks the chart measured; the take after that gets a new chart again. */
    box._genReady = function () { return !!(gClock && genD && !genD.measured && !(gst && gst.shown)); };
    box._genMeasure = function () {
      if (!genD) return null;
      var out = null;
      if (gClock && gMins && gst && !gst.noclock) {
        if (gst.used === null || gst.used === undefined) { gst.used = gElapsed(); gst.run = null; }
        out = { used: gst.used, lim: gMins * 60000, over: gst.used > gMins * 60000 };
      }
      if (gClock && !gst) gst = { d: today(), acc: 0, run: null, used: null, shown: 0, noclock: 1 };
      genD.measured = 1; genSaveD(); gSave(); render();
      return out;
    };
    /* 第 5 批 E96 (阶段 6 第二轮抽查必改 2: x6 ⑫ 的模拟考): a practice analyzer (no data-pass) stops the clock too and shows the time;
       the chart is not marked measured (practice goes on with it) */
    box._genPracticeTime = function () {
      if (!genD || !gClock || !gMins || !gst || gst.noclock) return null;
      if (gst.used === null || gst.used === undefined) { gst.used = gElapsed(); gst.run = null; gSave(); render(); }
      return { used: gst.used, lim: gMins * 60000, over: gst.used > gMins * 60000, practice: true };
    };
    // a measured pn-rec (data-pass, data-prep) goes with this chart: its "● 开始" makes the new chart
    var genRec = genKeys.length && box.id ? [].filter.call(document.querySelectorAll('.pn-rec[data-pass]'), function (r) { return r.getAttribute('data-chart') === box.id || r.getAttribute('data-key') === 'chart:' + box.id; })[0] : null;
    /* data-guitar="1" data-hide="1" (阶段 7 第 1 批 E25, 第 63 课 ★): only the guitar shapes and the capo are shown — the piano key
       and chords stay behind "看答案"; data-time="10" (minutes): "▶ 开始" shows the shapes and starts the clock, the first "看答案"
       stops it ("用了 7:41，在 10 分钟以内 ✓"). Kept for the day, like the draw of data-keys. */
    var gHide = guitar && box.getAttribute('data-hide') === '1', gMins = +(box.getAttribute('data-time') || 0) || 0, gTimer = null, gst = null;
    var gClock = gHide || (gOther && genKeys.length > 0);      // E66: the same clock (and "看答案" state) for a generated chart with data-other
    var GKEY = DKEY.replace('pn-chart-draw-', 'pn-chart-gh-');
    if (gClock) { try { var gv = JSON.parse(localStorage.getItem(GKEY) || 'null'); gst = gv && gv.d === (PN.records && PN.records.today ? PN.records.today(new Date()) : '') ? gv : null; } catch (e) { gst = null; } }
    if (gst && gst.run === undefined && gst.t0) { gst.acc = 0; gst.run = gst.used === null || gst.used === undefined ? gst.t0 : null; }      // kept from before the clock could pause
    function gSave() { try { localStorage.setItem(GKEY, JSON.stringify(gst)); } catch (e) { } }
    function gElapsed() { return (gst.acc || 0) + (gst.run ? Date.now() - gst.run : 0); }
    function gStart() { gst = { d: today(), acc: 0, run: Date.now(), used: null, shown: 0 }; gSave(); render(); }
    function gPaused() { return !!(gMins && gst && !gst.noclock && !gst.run && (gst.used === null || gst.used === undefined)); }
    function gPanel(shown) {
      var r = el('div', 'pn-row'), b = el('button', 'pn-btn', shown ? '藏起答案' : gHide ? '看答案：钢琴上的调和和弦' : '看答案：' + (genD && genD.to ? zhKey(keyPc(genD.to), false) : '新调') + '的和弦');
      b.onclick = function () { if (!gst) gst = { d: today(), acc: 0, run: null, used: null, shown: 0, noclock: 1 };
        if (!shown && (gst.used === null || gst.used === undefined) && gMins && !gst.noclock) { gst.used = gElapsed(); gst.run = null; } gst.shown = shown ? 0 : 1;
        var tell = !shown && !gst.seen; if (!shown) gst.seen = 1; gSave(); render(); if (tell && gHide) fire(); };      // E102: the analyzers may name the key now
      r.appendChild(b);
      if (gMins && gst && !gst.noclock) {
        var tsp = el('span', 'pn-note pn-charttime'), lim = gMins * 60000, rest = el('div', 'pn-note');
        var upd = function () { var u = gst.used !== null && gst.used !== undefined, ms = u ? gst.used : gElapsed();
          tsp.textContent = u ? ' 用了 ' + mmss(ms) + (ms <= lim ? '，在 ' + gMins + ' 分钟以内 ✓' : '，超过了 ' + gMins + ' 分钟') : ' 计时 ' + mmss(ms) + ' / ' + gMins + ':00' + (ms > lim ? '（已经超时）' : '') + (gst.run ? '' : '（暂停中）');
          if (!u && gst.run && ms >= 25 * 60000) rest.textContent = '已经计了 25 分钟以上：歇 5 分钟（01 §5）——点“‖ 暂停”，歇完再点“▶ 继续”，歇的时间不算。'; };
        upd(); r.appendChild(tsp);
        if (gst.used === null || gst.used === undefined) {
          var bp = el('button', 'pn-btn sm', gst.run ? '‖ 暂停' : '▶ 继续');
          bp.onclick = function () { if (gst.run) { gst.acc = gElapsed(); gst.run = null; } else gst.run = Date.now(); gSave(); render(); };
          r.appendChild(bp);
          if (gst.run) gTimer = setInterval(function () { if (!document.body.contains(tsp)) { clearInterval(gTimer); gTimer = null; return; } upd(); }, 1000);
        }
        box.appendChild(r); box.appendChild(rest); return;
      }
      box.appendChild(r);
    }
    function tonicOf(k) { return majTonic(k); }
    function zhOf(k) { return zhKey(tonicOf(k), minor0); }
    function today() { return PN.records && PN.records.today ? PN.records.today(new Date()) : new Date().toISOString().slice(0, 10); }
    function dGet() {
      try { var v = JSON.parse(localStorage.getItem(DKEY) || 'null');
        return v && v.d === today() && v.keys && v.keys.length && v.keys.every(function (k) { return dkeys.indexOf(k) >= 0; }) ? v : null; } catch (e) { return null; }
    }
    function dSet() { try { localStorage.setItem(DKEY, JSON.stringify(draw)); } catch (e) { } }
    function fire() { try { document.dispatchEvent(new CustomEvent('pn-chartkey', { detail: box._chartKey() })); } catch (e) { } }
    box._chartKey = function () { var k = draw && draw.keys.length ? draw.keys[draw.cur] : gOther && genD && genD.to ? genD.to : null;
      return { tonic: k ? tonicOf(k) : piano0, orig: piano0, minor: minor0, name: k ? zhOf(k) : zhKey(piano0, minor0), drawn: !!k, id: box.id || '' }; };
    box._chartChords = function () {      // E43 / E24: the chords as played on the piano now (letters in the key of _chartKey)
      var ck = box._chartKey(), toPc = ck.tonic, fl = !!FLATKEYS[toPc], toL = (fl ? FLAT : SHARP)[toPc].charAt(0);
      var cv = function (sym) { return spellShift(sym, fromL, raw0, toL, toPc, fl); }, bars = null, list = [];
      if (genD) bars = [].concat.apply([], genD.rows.map(function (row) { return row.map(function (c) { return c.s.map(cv); }); }));
      else if (fmt === 'bars') { bars = []; raw.split('\n').forEach(function (l) { l.split('|').map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (cell) { bars.push(cell.split(/\s+/).map(cv)); }); }); }
      else { var re = /\[([^\]]+)\]/g, mm; while ((mm = re.exec(raw))) list.push(cv(mm[1])); }
      if (bars) bars.forEach(function (b) { list = list.concat(b); });
      return { bars: bars, list: list, tonic: toPc, name: ck.name, flat: fl, bpm: genD ? genD.bpm : (+(box.getAttribute('data-bpm') || 0) || null), nBars: bars ? bars.length : null,
        meter: genD ? genD.meter : (box.getAttribute('data-meter') || null), gen: !!genD, genId: genD ? genD.id : null };
    };
    /* 阶段 7 第 2e 批 E68: a draw for a measured take (an analyzer with data-pass bound to this chart) remembers on this device which keys
       it has drawn, and draws from the others; when they are not enough for one draw, it starts again from the whole list ("这一组题都
       做过一遍了，从头再抽"). A practice chart draws as before and records nothing. */
    var offRec = box.id ? [].filter.call(document.querySelectorAll('.pn-rec[data-pass]'), function (r) { return r.getAttribute('data-chart') === box.id || r.getAttribute('data-key') === 'chart:' + box.id; })[0] : null;
    var SEENKEY = DKEY.replace('pn-chart-draw-', 'pn-chart-seen-');
    /* 7l E169 (R2-乙必改 11): a draw measured for an exam or a retest (its analyzer: data-pass="exam-…", or data-retest-only) is fixed
       for the day once drawn — no “↻ 重新抽” (the retake, another day, draws again); “看答案” before the measured take makes that take
       practice (box._drawPeek, read by the analyzer when the take starts). Before, x7 ⑤ could be drawn again and again */
    var examDraw = !!(offRec && (/^exam-/.test(offRec.getAttribute('data-pass') || '') || offRec.hasAttribute('data-retest-only')));
    function peeked(i) { return !!(draw && ((draw.peek && draw.peek[i]) || (draw.shown && draw.shown[i]))); }      // 7m: shown once = seen (“藏起答案” does not undo it)
    box._drawPeek = function () { return !!(examDraw && draw && peeked(draw.cur)); };
    /* 7m E169b: a lesson's measured draw (its analyzer with data-pass="pass-…") — “↻ 重新抽” only once a take has been measured on this
       draw (the analyzer tells it when the take starts) or its answer has been looked at: no key skipped before it is tried */
    box._drawMeasured = function () { if (draw && !draw.measured) { draw.measured = 1; dSet(); render(); } };
    function newDraw() {
      var pool = dkeys.filter(function (k) { return !other || tonicOf(k) !== piano0; }).slice(), pick = [], reset = false, seen = {};
      if (offRec) {
        try { seen = JSON.parse(localStorage.getItem(SEENKEY) || '{}').s || {}; } catch (e) { seen = {}; }
        var fresh = pool.filter(function (k) { return !seen[tonicOf(k)]; }), nF = {};
        fresh.forEach(function (k) { nF[tonicOf(k)] = 1; });
        if (Object.keys(nF).length >= nDraw) pool = fresh; else { reset = Object.keys(seen).length > 0; seen = {}; }
      }
      for (var i = pool.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
      pool.forEach(function (k) { if (pick.length < nDraw && pick.every(function (p) { return tonicOf(p) !== tonicOf(k); })) pick.push(k); });
      if (offRec) { pick.forEach(function (k) { seen[tonicOf(k)] = 1; }); try { localStorage.setItem(SEENKEY, JSON.stringify({ s: seen })); } catch (e) { } }
      draw = pick.length ? { d: today(), keys: pick, cur: 0, t0: Date.now(), used: null, shown: [] } : null;
      if (draw && reset) draw.reset = 1;
      dSet(); render(); fire();
    }
    function mmss(ms) { var s0 = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s0 / 60) + ':' + ('0' + s0 % 60).slice(-2); }
    function body(host, n, flat, asNum, noG) {
      var toPc = ((raw0 + n) % 12 + 12) % 12, toL = (flat ? FLAT : SHARP)[toPc].charAt(0);
      var conv = function (sym) { return asNum ? numberSym(sym, raw0) : spellShift(sym, fromL, raw0, toL, toPc, flat); };
      if (genD) {      // E24: four bars a row, the words under each bar
        genD.rows.forEach(function (row) {
          var r = el('div', 'pn-chartrow');
          row.forEach(function (cell) {
            var c = el('div', 'pn-chartcell');
            cell.s.forEach(function (sym) { var sp = el('span', 'pn-csym', conv(sym)); if (guitar && !noG) sp.appendChild(el('small', 'pn-gsym', sym)); c.appendChild(sp); });
            if (cell.w) { var w = el('div', 'pn-clyr', cell.w); w.style.cssText = 'font-size:.85em;color:#556;margin-top:.2em;white-space:nowrap'; c.appendChild(w); }
            r.appendChild(c);
          });
          host.appendChild(r);
        });
        return;
      }
      if (fmt === 'bars') {
        raw.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).forEach(function (line) {
          var r = el('div', 'pn-chartrow');
          line.split('|').map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (cell) {
            var c = el('div', 'pn-chartcell');
            cell.split(/\s+/).forEach(function (sym) { var s = el('span', 'pn-csym', conv(sym)); if (guitar && !noG) s.appendChild(el('small', 'pn-gsym', sym)); c.appendChild(s); });
            r.appendChild(c);
          });
          host.appendChild(r);
        });
      } else {
        raw.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).forEach(function (line) {
          var r = el('div', 'pn-lyrline'), re = /\[([^\]]+)\]([^\[]*)/g, m, pre = line.split('[')[0];
          if (pre) r.appendChild(el('span', 'pn-seg', '<b class="pn-csym">&nbsp;</b>' + pre));
          while ((m = re.exec(line))) r.appendChild(el('span', 'pn-seg', '<b class="pn-csym">' + conv(m[1]) + (guitar && !noG ? '<small class="pn-gsym">' + m[1] + '</small>' : '') + '</b>' + (m[2] || '&nbsp;')));
          host.appendChild(r);
        });
      }
    }
    function drawPanel() {
      var wrap = el('div', 'pn-chartdraw'); box.appendChild(wrap);
      if (timer) { clearInterval(timer); timer = null; }
      if (!draw) {
        var r0 = el('div', 'pn-row'), b0 = el('button', 'pn-btn', nDraw > 1 ? '抽 ' + nDraw + ' 个调' : '抽一个调');
        b0.onclick = newDraw; r0.appendChild(b0);
        r0.appendChild(el('span', 'pn-note', '从' + dkeys.map(zhOf).join('、') + (other ? '里（原调除外）' : '里') + '随机抽' + (nDraw > 1 ? ' ' + nDraw + ' 个' : '一个') +
          '，抽到以前看不到新调的和弦' + (mins ? '；一抽就开始计时，' + mins + ' 分钟以内写好新调的和弦谱' : '') + '。'));
        wrap.appendChild(r0); return;
      }
      var names = draw.keys.map(zhOf), many = names.length > 1;
      wrap.appendChild(el('div', 'pn-note', '抽到了：' + names.join(' → ') + (many ? '（照这个顺序各弹一遍）' : '') + '。先在纸上写好' + (many ? '每个调' : '新调') + '的和弦谱，再点“看答案”对照。'));
      if (draw.reset) wrap.appendChild(el('div', 'pn-note', '这一组题都做过一遍了，从头再抽。'));      // E68
      if (many) {
        var rk = el('div', 'pn-row'); rk.appendChild(el('span', 'pn-note', '现在弹：'));
        names.forEach(function (nm, i) { var b = el('button', 'pn-btn sm' + (i === draw.cur ? ' on' : ''), (i + 1) + '. ' + nm); b.onclick = function () { draw.cur = i; dSet(); render(); fire(); }; rk.appendChild(b); });
        wrap.appendChild(rk);
      }
      var shown = !!(draw.shown && draw.shown[draw.cur]), ra = el('div', 'pn-row');
      var ba = el('button', 'pn-btn', shown ? '藏起答案' : '看答案：' + names[draw.cur] + '的和弦');
      ba.onclick = function () { draw.shown = draw.shown || []; draw.shown[draw.cur] = shown ? 0 : 1; if (!shown) { draw.peek = draw.peek || []; draw.peek[draw.cur] = 1; } if (draw.used === null || draw.used === undefined) draw.used = Date.now() - draw.t0; dSet(); render(); };
      var again = el('button', 'pn-btn sm', '↻ 重新抽'); again.onclick = newDraw;
      var againOk = !offRec || draw.measured || draw.keys.some(function (k, i) { return peeked(i); });      // E169b
      ra.appendChild(ba); if (!examDraw && againOk) ra.appendChild(again);      // E169
      if (!examDraw && !againOk) wrap.appendChild(el('div', 'pn-note', '这个调测过一遍（或者看过答案）以后，才能“↻ 重新抽”：先试一试，不跳过难的调。'));
      if (examDraw) wrap.appendChild(el('div', 'pn-note', '考核的调抽到就定下来，今天不能重抽（补考那天再抽）；测以前点了“看答案”，测的那一遍只算练习。'));
      var tsp = mins ? el('span', 'pn-note pn-charttime') : null; if (tsp) ra.appendChild(tsp);
      wrap.appendChild(ra);
      if (shown) {
        var tg = tonicOf(draw.keys[draw.cur]), ans = el('div', 'pn-chartans');
        ans.appendChild(el('div', 'pn-note', '答案：' + names[draw.cur] + '的和弦谱（原调 ' + zhKey(piano0, minor0) + '）'));
        body(ans, tg - raw0, !!FLATKEYS[tg], false, true);
        wrap.appendChild(ans);
      }
      if (tsp) {
        var lim = mins * 60000, upd = function () {
          var used = draw.used !== null && draw.used !== undefined, ms = used ? draw.used : Date.now() - draw.t0;
          tsp.textContent = used ? ' 用了 ' + mmss(ms) + (ms <= lim ? '，在 ' + mins + ' 分钟以内 ✓' : '，超过了 ' + mins + ' 分钟') : ' 计时 ' + mmss(ms) + ' / ' + mins + ':00' + (ms > lim ? '（已经超时）' : '');
        };
        upd();
        if (draw.used === null || draw.used === undefined) timer = setInterval(function () { if (!document.body.contains(tsp)) { clearInterval(timer); timer = null; return; } upd(); }, 1000);
      }
    }
    /* 7f E87 (W22): the chart a measured take is going to play (today's, not measured, the answer not looked at: _genReady) changed
       for another before it was measured — picking the chart: the take's item gets one fail (“看过题再换”), noted under the button */
    var swapMsg = '';
    /* 7p E197 (阶段 7 后一半修改核对: 第 62 课 ★ 视弹, data-prep): the chart a measured take's “● 开始” made (genD.measured) and not yet
       judged — in the preparation's countdown, or the take stopped — is the take's: changing it is E87 too (before, only a chart of
       _genReady, a guitar / other-key chart with its clock, was) */
    function genSwap() {
      var pid = genRec ? genRec.getAttribute('data-pass') || '' : '', open = !!(genD && genD.measured && !genD.judged);
      if (pid && PN.records && (box._genReady() || open)) {
        if (!window.confirm(open ? '这一份谱是测量开始时出的、还没测完：现在换，这一项记一次没合格（看过题再换，等于挑题）。换吗？' : '这一份谱已经出了、还没测：现在换，这一项记一次没合格（看过题再换，等于挑题）。换吗？')) return;
        PN.records.attempt(pid, false, { swap: 1 }, { part: genRec.getAttribute('data-part') || null, retest: genRec.hasAttribute('data-retest-only'), warms: genRec.getAttribute('data-mark') });
        swapMsg = '上一份谱出了没测就换了：记了一次没合格。';
        // 7q E197 (W22, 第 62 课 ★): the preparation's countdown (or a take recording) stops with it — back to not started; the chart it
        // gets is one to look at (practice), and a measured take starts again with “● 开始”: a new chart, the whole preparation
        if (open && genRec._cancelPrep) genRec._cancelPrep();
      }
      genNew();
    }
    box._genOpen = function () { return !!(genD && genD.measured && !genD.judged); };      // 7q E197: a measured take's chart not judged yet
    box._genJudged = function () { if (genD && genD.measured && !genD.judged) { genD.judged = 1; genSaveD(); render(); } };
    box._genSwap = genSwap;      // tests
    function genRow() {      // E24: the button(s) under a generated chart
      var r = el('div', 'pn-row'), b = el('button', 'pn-btn', genD ? '↻ 换一份新谱' : '▶ 出一份新谱'); b.onclick = genSwap; r.appendChild(b);
      if (swapMsg && genD && !genD.measured) r.appendChild(el('span', 'pn-note fail', swapMsg));
      if (genRec && gClock) r.appendChild(el('span', 'pn-note', !genD ? '先出一份新谱，自己换算（答案先别看）；换算好了点下面录音分析器的“● 开始”，测的就是这一份。' :
        genD.measured && !genD.judged ? '（这一份正在测：测完以前换谱，这一项记一次没合格）' : genD.measured ? '（这一份已经测过了；下一遍测的时候点“● 开始”，会另出一份没见过的新谱）' : gst && gst.shown ? '（看过答案了，这一份只算练习；测的时候点“● 开始”，会另出一份没见过的新谱）' :
        '（换算好了就点下面录音分析器的“● 开始”：测的就是这一份' + (gMins ? '，计时停在那一下' : '') + '）'));      // 阶段 7 第 2c 批
      else if (genRec) r.appendChild(el('span', 'pn-note', genD && genD.measured && !genD.judged ? '（这一份正在测：测完以前换谱，这一项记一次没合格）' : genD ? '（练习用；测的时候点下面录音分析器的“● 开始”，会另出一份没见过的新谱）' : '测的时候点下面录音分析器的“● 开始”：出一份新谱，看到以后开始准备。'));      // E197
      box.appendChild(r);
    }
    function render() {
      var minorC = isMinorKey(key), kpc = ((keyPc(key) + shift + (guitar ? capo : 0)) % 12 + 12) % 12, flat = !!FLATKEYS[minorC ? (kpc + 3) % 12 : kpc];
      box.innerHTML = '';
      if (gTimer) { clearInterval(gTimer); gTimer = null; }
      if (genKeys.length && !genD) {      // E24: nothing drawn yet today
        box.appendChild(el('div', 'pn-note', '和弦谱生成器：每次出一份本书原创的“歌词 + 和弦”谱（' + Math.max(4, Math.round(+(box.getAttribute('data-bars') || 16)) || 16) + ' 小节' + (guitar ? '，吉他谱，带变调夹' : '') + '），没见过的谱。'));
        genRow(); return;
      }
      var genHead = genD ? '　♩=' + genD.bpm + '　' + genD.meter + '，' + genD.n + ' 小节（本书原创，' + genD.nd + ' 个和弦）' : '';
      if (gHide && !(gst && gst.shown)) {      // E25: the guitar shapes only, until "看答案"
        box.appendChild(el('div', 'pn-note', '吉他谱：指法的调 ' + key.replace('#', '♯').replace(/^([A-G])b/, '$1♭') + '，变调夹第 ' + capo + ' 品（Capo ' + capo + '）' + genHead + '。先自己换算出钢琴上的调和和弦' + (gMins ? '（' + gMins + ' 分钟以内，接着弹）' : '') + '，再点“看答案”对照。'));
        if (gMins && !gst) {
          var r0 = el('div', 'pn-row'), b0 = el('button', 'pn-btn', '▶ 开始（计时 ' + gMins + ' 分钟，可以暂停）'); b0.onclick = gStart; r0.appendChild(b0); box.appendChild(r0); return;
        }
        if (gPaused()) { box.appendChild(el('div', 'pn-note', '计时暂停了：谱先收起来，点“▶ 继续”接着换算（暂停的时间不算）。')); gPanel(false); return; }
        body(box, 0, !!FLATKEYS[raw0], false, true);      // as written (raw0: the major key of the shapes)
        gPanel(false);
        if (genKeys.length) genRow();
        return;
      }
      if (gOther && genD && gPaused()) { box.appendChild(el('div', 'pn-note', '计时暂停了：谱先收起来，点“▶ 继续”接着写（暂停的时间不算）。')); gPanel(false); genRow(); return; }      // E66
      var head = el('div', 'pn-note', (guitar ? '吉他指法的调：' + key + '，变调夹第 ' + capo + ' 品 → 钢琴上实际是 ' + (flat ? FLAT : SHARP)[kpc] + ' 大调；下面的和弦已经换算好（灰色小字是吉他指法）。' : (gOther ? '原调：' : '调：') + (minorC ? keyLabel(kpc, flat, true) : (flat ? FLAT : SHARP)[kpc]) + (shift ? '（移了 ' + (shift > 0 ? '+' : '') + shift + ' 个半音）' : '')) +
        (showNum ? '　数字和弦：1 = ' + (flat ? FLAT : SHARP)[minorC ? (kpc + 3) % 12 : kpc] : '') + genHead);
      box.appendChild(head);
      var n = shift + (guitar ? capo : 0);
      body(box, n, flat, showNum);
      if (ctl) {
        var rw = el('div', 'pn-row'), a = el('button', 'pn-btn sm', '移调 −1'), b = el('button', 'pn-btn sm', '移调 +1'), z = el('button', 'pn-btn sm', '回到原调');
        a.onclick = function () { shift--; if (shift < -6) shift += 12; render(); };      // −6 … +6 half steps
        b.onclick = function () { shift++; if (shift > 6) shift -= 12; render(); };
        z.onclick = function () { shift = 0; render(); };
        rw.appendChild(a); rw.appendChild(b); rw.appendChild(z); box.appendChild(rw);
      }
      if (numOn) {
        var rn = el('div', 'pn-row'), bn = el('button', 'pn-btn sm', showNum ? '显示和弦名' : numAttr === 'later' ? '看数字（先在纸上自己写好）' : '显示数字');
        bn.onclick = function () { showNum = !showNum; render(); };
        rn.appendChild(bn); box.appendChild(rn);
      }
      if (dkeys.length) drawPanel();
      if (gHide) gPanel(true);      // E25: the answer is showing
      if (gOther && genD) otherPanel();      // E66
      if (genKeys.length) genRow();
    }
    function otherPanel() {      // E66: the key drawn for a generated chart, its clock, and its chords behind "看答案"
      var toPc = genD.to ? keyPc(genD.to) : piano0, toN = zhKey(toPc, false), shown = !!(gst && gst.shown);
      box.appendChild(el('div', 'pn-note', '现在弹：<b>' + toN + '</b>（从' + tkeys.map(function (k) { return zhKey(keyPc(k), false); }).join('、') + '里抽的，原调 ' + zhKey(piano0, false) + ' 除外）。先在纸上写好' + toN + '的和弦谱' + (gMins ? '（' + gMins + ' 分钟以内，接着弹）' : '') + '，再点“看答案”对照。'));
      gPanel(shown);
      if (shown) {
        var ans = el('div', 'pn-chartans');
        ans.appendChild(el('div', 'pn-note', '答案：' + toN + '的和弦谱（原调 ' + zhKey(piano0, false) + '）'));
        body(ans, toPc - raw0, !!FLATKEYS[toPc], false, true);
        box.appendChild(ans);
      }
    }
    if (dkeys.length) draw = dGet();
    render();
  });

  // ================================================================ .pn-player (user audio file)
  var WORKER_SRC = [
    'function fft(re,im){var n=re.length,i,j,k,m;for(i=1,j=0;i<n;i++){var bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){var t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t;}}',
    'for(m=2;m<=n;m<<=1){var a=-2*Math.PI/m,wr=Math.cos(a),wi=Math.sin(a);for(k=0;k<n;k+=m){var cr=1,ci=0;for(j=0;j<m/2;j++){var p=k+j,q=p+m/2,tr=re[q]*cr-im[q]*ci,ti=re[q]*ci+im[q]*cr;re[q]=re[p]-tr;im[q]=im[p]-ti;re[p]+=tr;im[p]+=ti;var nc=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=nc;}}}}',
    'function shift(x,semi){var r=Math.pow(2,semi/12),N=2048,Ha=512,Hs=Math.round(Ha*r),w=new Float32Array(N);for(var i=0;i<N;i++)w[i]=0.5-0.5*Math.cos(2*Math.PI*i/N);',
    'var nf=Math.floor((x.length-N)/Ha)+1,out=new Float32Array(nf*Hs+N),ph=new Float32Array(N/2+1),last=new Float32Array(N/2+1),re=new Float32Array(N),im=new Float32Array(N),norm=new Float32Array(out.length);',
    'for(var f=0;f<nf;f++){var o=f*Ha;for(i=0;i<N;i++){re[i]=x[o+i]*w[i];im[i]=0;}fft(re,im);',
    'for(var k=0;k<=N/2;k++){var mag=Math.hypot(re[k],im[k]),pha=Math.atan2(im[k],re[k]),exp=2*Math.PI*k*Ha/N,d=pha-last[k]-exp;d-=2*Math.PI*Math.round(d/(2*Math.PI));last[k]=pha;ph[k]+=(exp+d)*Hs/Ha;re[k]=mag*Math.cos(ph[k]);im[k]=mag*Math.sin(ph[k]);if(k>0&&k<N/2){re[N-k]=re[k];im[N-k]=-im[k];}}',
    'for(i=0;i<N;i++)im[i]=-im[i];fft(re,im);var oo=f*Hs;for(i=0;i<N;i++){out[oo+i]+=re[i]/N*w[i];norm[oo+i]+=w[i]*w[i];}if(f%200===0)postMessage({p:f/nf});}',
    'for(i=0;i<out.length;i++)if(norm[i]>1e-3)out[i]/=norm[i];',
    'var y=new Float32Array(Math.floor(out.length/r));for(i=0;i<y.length;i++){var s=i*r,a0=Math.floor(s),fr=s-a0;y[i]=(out[a0]||0)*(1-fr)+(out[a0+1]||0)*fr;}return y.subarray(0,Math.min(y.length,x.length));}',
    'onmessage=function(e){var d=e.data,chs=d.chs.map(function(c){return shift(c,d.semi);});postMessage({done:true,chs:chs},chs.map(function(c){return c.buffer;}));};'
  ].join('\n');
  function wav(chs, sr) {
    var n = chs[0].length, nc = chs.length, buf = new ArrayBuffer(44 + n * nc * 2), v = new DataView(buf);
    function s(o, t) { for (var i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); }
    s(0, 'RIFF'); v.setUint32(4, 36 + n * nc * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, nc, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * nc * 2, true); v.setUint16(32, nc * 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * nc * 2, true);
    var o = 44; for (var i = 0; i < n; i++) for (var c = 0; c < nc; c++) { var x = Math.max(-1, Math.min(1, chs[c][i])); v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true); o += 2; }
    return new Blob([buf], { type: 'audio/wav' });
  }

  /* book demo for transcription lessons, synthesized live: data-key data-bpm data-meter data-style data-prog data-bars
     data-melody (abc body, L:1/8, in the given key) data-answer (shown on request) data-mute
     data-bass="near" (E137: the bass by the nearest octave, as pn-band's E108) */
  function initDemo(box) {
    var key = box.getAttribute('data-key') || 'C', bpm0 = +(box.getAttribute('data-bpm') || 90), style = box.getAttribute('data-style') || 'pop8';
    var st = ST[style] || ST.pop8, kpc = keyPc(key), progS = box.getAttribute('data-prog') || 'I V vi IV', bars = +(box.getAttribute('data-bars') || 8);
    var mel = box.getAttribute('data-melody') || '', ans = box.getAttribute('data-answer') || '';
    var meter = box.getAttribute('data-meter') || (st.beats === 3 ? '3/4' : (st.spb === 6 ? (st.beats === 2 ? '6/8' : '12/8') : '4/4'));
    box.classList.add('pn-w'); box.innerHTML = '';
    box.appendChild(el('div', 'pn-head', '▶ 书内扒歌素材 · ' + box.getAttribute('data-demo') + '（' + bars + ' 小节，循环播放）'));
    var row = el('div', 'pn-row'), bGo = el('button', 'pn-btn big', '▶ 播放'), sp = el('select', 'pn-sel'), tr = el('select', 'pn-sel'), bAns = el('button', 'pn-btn', '显示答案');
    [100, 90, 80, 70, 60].forEach(function (v) { var o = el('option', '', '速度 ' + v + '%'); o.value = v; sp.appendChild(o); });
    for (var t = -6; t <= 6; t++) { var o = el('option', '', t ? '移调 ' + (t > 0 ? '+' : '') + t : '原调'); o.value = t; if (!t) o.selected = true; tr.appendChild(o); }
    var mutes = {}; var mrow = el('div', 'pn-row');
    [['melody', '旋律'], ['chords', '和弦'], ['bass', '贝斯'], ['drums', '鼓']].forEach(function (p) {
      var l = el('label', 'pn-chk', '<input type="checkbox" checked> ' + p[1]); l.firstChild.onchange = function () { mutes[p[0]] = !l.firstChild.checked; }; mrow.appendChild(l);
    });
    [bGo, sp, tr, bAns].forEach(function (x) { row.appendChild(x); });
    var ansBox = el('div', 'pn-res'); ansBox.style.display = 'none'; ansBox.innerHTML = '<div class="pn-note">' + ans + '</div>';
    box.appendChild(row); box.appendChild(mrow); box.appendChild(ansBox);
    var kw = el('div', 'pn-kbdwrap'); box.appendChild(kw); PN.kbd(kw, 48, 84);
    bAns.onclick = function () { ansBox.style.display = ansBox.style.display === 'none' ? '' : 'none'; };
    var band = null, timers = [];
    function melodyEvents(shift, spw) {
      if (!mel) return [];
      var abc = 'X:1\nM:' + meter + '\nL:1/8\nK:' + key + '\n' + mel;
      var tune = ABCJS.renderAbc(document.createElement('div'), abc)[0];
      var au = tune.setUpAudio({ qpm: 60 });
      var out = [];
      au.tracks.forEach(function (trk) { trk.forEach(function (e) { if (e.cmd === 'note') out.push({ t: e.start * spw, d: Math.max(0.05, e.duration * spw * 0.95), m: e.pitch + shift }); }); });
      return out;
    }
    function stop() { if (band) band.stop(); band = null; timers.forEach(clearTimeout); timers = []; bGo.textContent = '▶ 播放'; bGo.classList.remove('playing'); }
    function start() {
      var shift = +tr.value, bpm = bpm0 * (+sp.value) / 100, spw = 240 / bpm * (PN.meterInfo(meter).compound ? 2 / 3 : 1);      // 第 6 批 E115 (W24): 6/8, 12/8 — the band's beat is ♩. = bpm, so a whole note is 160 / bpm s (it was 240 / bpm: the melody 1.5 times too slow)
      var tk = (kpc + shift + 12) % 12, pr = parseProg(progS, tk, st.beats);
      if (/^[A-G]/.test(progS.trim())) pr = parseProg(progS.split(/\s+/).map(function (x) { return transposeSym(x.replace(/\*.*$/, ''), shift, !!FLATKEYS[tk]) + (/\*/.test(x) ? x.replace(/^[^*]*/, '') : ''); }).join(' '), tk, st.beats);
      band = new PN.Band({ box: box, style: style, prog: pr, bpm: bpm, bars: 0, loop: true, countIn: true, mute: mutes, bassNear: box.getAttribute('data-bass') === 'near' });      // E137: the book's own clips take data-bass="near" too (E108)
      var c = MT.audio.ensure();
      band.start();
      var t0 = band.t0, loopSec = bars * st.beats * 60 / bpm;
      var mev = melodyEvents(shift, spw);
      function sched(k) {
        if (!band) return;
        if (!box.isConnected) { try { band.stop(); } catch (e) { } return; }      // 7q E206
        var base = t0 + k * loopSec;
        if (!mutes.melody) mev.forEach(function (e) { MT.audio.tone(MT.freq(e.m), base + e.t, e.d, { vel: 0.7 }); });
        timers.push(setTimeout(function () { sched(k + 1); }, Math.max(0, (base + loopSec - 0.3 - c.currentTime) * 1000)));
      }
      sched(0);
      bGo.textContent = '■ 停止'; bGo.classList.add('playing');
    }
    bGo.onclick = function () { if (band) stop(); else start(); };
    sp.onchange = tr.onchange = function () { if (band) { stop(); start(); } };
    PN.band.all.push({ _stop: stop });
  }
  PN.register('.pn-player', function (box) {
    box.classList.add('pn-w'); box.innerHTML = '';
    if (box.getAttribute('data-demo')) return initDemo(box);
    box.appendChild(el('div', 'pn-head', '▶ 扒歌播放器（载入你自己的音频文件：A–B 段循环、减速不变调、移调）'));
    var row = el('div', 'pn-row'), file = el('label', 'pn-btn', '选择音频文件<input type="file" accept="audio/*" style="display:none">');
    var audio = document.createElement('audio'); audio.controls = true; audio.style.width = '100%';
    function keepPitch() { audio.preservesPitch = true; audio.mozPreservesPitch = true; audio.webkitPreservesPitch = true; }
    keepPitch();
    row.appendChild(file); box.appendChild(row); box.appendChild(audio);
    var row2 = el('div', 'pn-row'), sp = el('select', 'pn-sel');
    [100, 90, 80, 75, 70, 60, 50].forEach(function (v) { var o = el('option', '', '速度 ' + v + '%'); o.value = v; sp.appendChild(o); });
    var bA = el('button', 'pn-btn', 'A 点'), bB = el('button', 'pn-btn', 'B 点'), bL = el('label', 'pn-chk', '<input type="checkbox"> A–B 循环'), lab = el('span', 'pn-note', '');
    [sp, bA, bB, bL, lab].forEach(function (x) { row2.appendChild(x); }); box.appendChild(row2);
    var row3 = el('div', 'pn-row'), tm = el('button', 'pn-btn', '移调 −1'), tp = el('button', 'pn-btn', '移调 +1'), tz = el('button', 'pn-btn', '原调'), tl = el('span', 'pn-note', '移调：0');
    [tm, tp, tz, tl].forEach(function (x) { row3.appendChild(x); }); box.appendChild(row3);
    var note = el('div', 'pn-note', ''); box.appendChild(note);
    var kw = el('div', 'pn-kbdwrap'); box.appendChild(kw); PN.kbd(kw, 48, 84);
    /* 阶段 7 第 4 批 E41: A and B are times in the original recording; off = where the playing audio starts in it (a transposed A–B
       excerpt starts at A − 0.5 s). The A–B loop is checked every animation frame (timeupdate came about every 0.25 s on Safari: B
       played on for up to a quarter of a second); a new source keeps the speed (playbackRate is reset by a load), the pitch
       (preservesPitch) and the place. Transposing: only the A–B excerpt when the loop is on (a whole 4–5 minute song is decoded,
       stretched and written out as WAV in memory — on an iPad that may take long or fail); a whole song over 4 minutes gets a note. */
    var A = null, B = null, origFile = null, origBuf = null, semi = 0, worker = null, off = 0, pendSeek = null, raf = null, segR = null;      // segR: the A–B excerpt now loaded (transposed)
    function fmt(t) { return Math.floor(t / 60) + ':' + ('0' + Math.floor(t % 60)).slice(-2); }
    function upd() { lab.textContent = (A !== null ? 'A ' + fmt(A) : '') + (B !== null ? '　B ' + fmt(B) : ''); }
    function now() { return audio.currentTime + off; }
    function loopOn() { return bL.firstChild.checked && A !== null && B !== null && B > A; }
    function check() { if (loopOn() && now() >= B) audio.currentTime = Math.max(0, A - off); }
    function frame() { raf = null; check(); if (!audio.paused && !audio.ended) raf = requestAnimationFrame(frame); }
    audio.addEventListener('play', function () { if (!raf && window.requestAnimationFrame) raf = requestAnimationFrame(frame); });
    audio.addEventListener('timeupdate', check);      // the fallback (and when the page is in the background)
    audio.addEventListener('loadedmetadata', function () {
      keepPitch(); audio.playbackRate = audio.defaultPlaybackRate = +sp.value / 100;
      if (pendSeek !== null) { try { audio.currentTime = Math.max(0, pendSeek); } catch (e) { } pendSeek = null; }
    });
    function setSrc(url, offset, at) { off = offset; pendSeek = at - offset; audio.src = url; }
    file.querySelector('input').onchange = function (e) { var f = e.target.files[0]; if (!f) return; origFile = f; origBuf = null; semi = 0; segR = null; A = B = null; upd(); tl.textContent = '移调：0'; note.textContent = ''; setSrc(URL.createObjectURL(f), 0, 0); };
    sp.onchange = function () { audio.playbackRate = audio.defaultPlaybackRate = +sp.value / 100; keepPitch(); };
    function segOff() {      // the loop turned off while a transposed excerpt is loaded: it stops at the excerpt's end
      if (semi && segR && !loopOn()) note.textContent = '现在放的只是移过调的那一段（' + fmt(segR.A) + '–' + fmt(segR.B) + '），放到头就停：要往下听，再按一次移调（处理整首），或者点“原调”。';
    }
    bA.onclick = function () { A = now(); if (B !== null && B <= A) B = null; upd(); segOff(); };
    bB.onclick = function () { var t = now(); if (A !== null && t <= A) { B = A; A = t; } else B = t; upd(); segOff(); };
    bL.firstChild.onchange = segOff;
    function retune(n) {
      if (!origFile) return;
      semi = Math.max(-6, Math.min(6, n)); tl.textContent = '移调：' + (semi > 0 ? '+' : '') + semi + (semi ? '（处理中…）' : '');
      var pos = now(), wasPlaying = !audio.paused;
      if (!semi) { note.textContent = ''; segR = null; setSrc(URL.createObjectURL(origFile), 0, pos); if (wasPlaying) audio.play().catch(function () { }); return; }
      var go = function (buf) {
        var sr = buf.sampleRate, s0 = 0, s1 = buf.length, seg = loopOn();
        if (seg) { s0 = Math.max(0, Math.floor((A - 0.5) * sr)); s1 = Math.min(buf.length, Math.ceil((B + 0.5) * sr)); }
        note.textContent = seg ? '移调只处理了 A–B 这一段（' + fmt(A) + '–' + fmt(B) + '）。要换一段或者整首移调：点“原调”，重新设 A、B（整首就取消“A–B 循环”），再按移调。' :
          buf.duration > 240 ? '整首 ' + fmt(buf.duration) + ' 的歌移调要用不少内存和时间（iPad 上可能很慢或者失败）：可以先设好 A–B 段、勾上循环，只处理那一段。' : '';
        var chs = []; for (var c = 0; c < Math.min(2, buf.numberOfChannels); c++) chs.push(new Float32Array(buf.getChannelData(c).subarray(s0, s1)));
        if (worker) worker.terminate();
        worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })));
        var t0 = performance.now();
        worker.onmessage = function (ev) {
          if (ev.data.p !== undefined) { tl.textContent = '移调：' + (semi > 0 ? '+' : '') + semi + '（处理中 ' + Math.round(ev.data.p * 100) + '%）'; return; }
          box._retuneMs = performance.now() - t0;      // tests
          segR = seg ? { a: s0 / sr, b: s1 / sr, A: A, B: B } : null;
          setSrc(URL.createObjectURL(wav(ev.data.chs, sr)), s0 / sr, seg ? Math.max(A, Math.min(pos, B)) : pos);
          if (wasPlaying) audio.play().catch(function () { });
          tl.textContent = '移调：' + (semi > 0 ? '+' : '') + semi;
        };
        worker.postMessage({ chs: chs, semi: semi }, chs.map(function (x) { return x.buffer; }));
      };
      if (origBuf) go(origBuf);
      else origFile.arrayBuffer().then(function (ab) { return MT.audio.ensure().decodeAudioData(ab); }).then(function (b) { origBuf = b; go(b); })
        .catch(function () { tl.textContent = '这个文件解码不了（可能是加密的音乐 App 下载文件）'; });
    }
    tm.onclick = function () { retune(semi - 1); }; tp.onclick = function () { retune(semi + 1); }; tz.onclick = function () { retune(0); };
    box._player = { audio: audio, ab: function () { return { A: A, B: B, off: off, seg: segR }; }, load: function (f) { file.querySelector('input').onchange({ target: { files: [f] } }); }, retune: retune };      // tests
  });
})();
