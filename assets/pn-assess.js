/* 《零基础钢琴弹奏》 pn-assess: .pn-test (page quizzes), .pn-ear (ear training), .pn-dict (dictation),
 * .pn-sight (sight-reading generator) and .pn-rcards (rhythm cards). Parameters: briefs/03_components.md §15–17, §28. */
(function () {
  'use strict';
  var PN = window.PN = window.PN || {};
  var el = function (t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
  var rnd = function (a) { return a[Math.floor(Math.random() * a.length)]; };
  var ri = function (a, b) { return a + Math.floor(Math.random() * (b - a + 1)); };
  function num(box, k, d) { var v = box.getAttribute('data-' + k); return v === null || v === '' ? d : +v; }
  function str(box, k, d) { var v = box.getAttribute('data-' + k); return v === null || v === '' ? d : v; }
  function nm(s) { return MT.midi(String(s).replace('♯', '#').replace('♭', 'b')); }
  function range(s, d) { var m = /^([A-G][#b♯♭]?\d)\s*[-–]\s*([A-G][#b♯♭]?\d)$/.exec(s || d); return [nm(m[1]), nm(m[2])]; }
  var WHITE = [0, 2, 4, 5, 7, 9, 11];
  function isWhite(m) { return WHITE.indexOf(((m % 12) + 12) % 12) >= 0; }
  var KEYSIG = { C: {}, G: { F: 1 }, D: { F: 1, C: 1 }, A: { F: 1, C: 1, G: 1 }, E: { F: 1, C: 1, G: 1, D: 1 }, F: { B: -1 }, Bb: { B: -1, E: -1 }, Eb: { B: -1, E: -1, A: -1 }, Ab: { B: -1, E: -1, A: -1, D: -1 } };
  var MAJ = [0, 2, 4, 5, 7, 9, 11];
  var KEYPC = { C: 0, G: 7, D: 2, A: 9, E: 4, F: 5, Bb: 10, Eb: 3, Ab: 8 };
  var KEYZH = { C: 'C', G: 'G', D: 'D', A: 'A', E: 'E', F: 'F', Bb: '♭B', Eb: '♭E', Ab: '♭A' };
  // ---------------------------------------------------------------- playback helpers
  function playEvents(evs, opt) {
    var c = MT.audio.ensure(); if (!c) return;
    MT.stopAll && MT.stopAll();
    var t0 = c.currentTime + 0.08, end = 0;
    evs.forEach(function (e) { end = Math.max(end, e.t + (e.d || 0.3)); });
    if (PN.input && PN.input.mute) PN.input.mute(t0 + end);
    evs.forEach(function (e) {
      if (e.perc) MT.audio.perc(e.perc, t0 + e.t, e.vel || 0.8);
      else MT.audio.tone(MT.freq(e.m), t0 + e.t, e.d || 0.5, { vel: e.vel === undefined ? 0.6 : e.vel, sustain: e.sus });
    });
  }
  PN.playEvents = playEvents;
  function chordAt(t, notes, d, vel) { return notes.map(function (m) { return { t: t, m: m, d: d, vel: vel }; }); }
  var Q = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], '7': [0, 4, 7, 10],
            add9: [0, 2, 4, 7], madd9: [0, 2, 3, 7], '7sus4': [0, 5, 7, 10], m7b5: [0, 3, 6, 10],
            // 第 7 批 E36b (第 71 课九和弦、第 72 课减七的随机出题，即兴核对的 data-chords): 9 m9 maj9 6 m6 dim7 6/9 (m6/9)
            '9': [0, 4, 7, 10, 14], m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], '6': [0, 4, 7, 9], m6: [0, 3, 7, 9], dim7: [0, 3, 6, 9], '69': [0, 4, 7, 9, 14], m69: [0, 3, 7, 9, 14] };
  function chord(rootMidi, q, inv) {
    var ns = Q[q].map(function (i) { return rootMidi + i; });
    for (var k = 0; k < (inv || 0); k++) { var lo = ns.shift(); ns.push(lo + 12); }
    return ns;
  }
  var DEG = { 'I': [0, 'maj'], 'ii': [2, 'min'], 'iii': [4, 'min'], 'IV': [5, 'maj'], 'V': [7, 'maj'], 'vi': [9, 'min'], 'iv': [5, 'min'], 'bVII': [10, 'maj'], 'bVI': [8, 'maj'], 'V7': [7, '7'], 'V/ii': [9, '7'], 'V/vi': [4, '7'], 'V/V': [2, '7'],
    'V/ii3': [9, 'maj'], 'V/vi3': [4, 'maj'], 'V/V3': [2, 'maj'] };      // 阶段 7 第 3 批 E40: V/V; the triads for the yes / no form
  function prog(keyPc, list, bpm, beatsEach, topTonic) {      // topTonic (阶段 7 第 2b 批 E49): a last I with the tonic on top (E4 G4 C5)
    var spb = 60 / (bpm || 90), evs = [], t = 0, base = 48 + keyPc;
    list.forEach(function (rn, li) {
      var d = DEG[rn], root = base + d[0];
      if (root > 55) root -= 12;
      evs.push({ t: t, m: root - 12, d: spb * beatsEach * 0.95, vel: 0.55 });
      var rh = chord(root + 12, d[1]).map(function (m) { return m > 76 ? m - 12 : m; });
      if (topTonic && li === list.length - 1 && rn === 'I') { var top = 67 + ((keyPc - 7) % 12 + 12) % 12; rh = [top - 8, top - 5, top]; }      // the tonic in G4–F♯5, the 3rd and 5th under it
      evs = evs.concat(chordAt(t, rh, spb * beatsEach * 0.95, 0.45));
      t += spb * beatsEach;
    });
    return evs;
  }
  function cadenceIntro(keyPc) { return prog(keyPc, ['I', 'IV', 'V', 'I'], 100, 1); }

  // ================================================================ .pn-test
  function zhFinger(h, f) { return (h === 'L' ? '左 ' : '右 ') + f; }
  function staffAbc(clef, notes, key) { return 'X:1\nL:1/4\nK:' + (key || 'C') + ' clef=' + clef + '\n' + notes + '|'; }
  function applyKey(m, key) {   // convert a white-key midi to the key-signature pitch
    var sig = KEYSIG[key || 'C'] || {}, L = MT.fromMidi(m).L;
    return m + (sig[L] || 0);
  }
  var TESTS = {
    findkey: function (box) {
      var r = range(str(box, 'range', 'C2-C7')), white = str(box, 'keys', 'white') === 'white';
      var midi = PN.midi && PN.midi.connected, lo = r[0], hi = r[1], clamped = false;
      if (!midi && (lo < 36 || hi > 96)) { lo = Math.max(lo, 36); hi = Math.min(hi, 96); clamped = true; }   // microphone: C2–C7 only
      var letters = str(box, 'letters', '').trim(), pcs = null;
      if (letters) { pcs = {}; letters.split(/[\s,]+/).forEach(function (L) { if (L) pcs[((nm(L.replace(/\d+$/, '') + '4') % 12) + 12) % 12] = 1; }); }
      var pool = []; for (var m = lo; m <= hi; m++) if ((pcs ? pcs[m % 12] : (!white || isWhite(m)))) pool.push(m);
      var wide = r[1] - r[0] > 40;
      return { title: '找键：看到音名和八度，在琴上弹出来', inputMode: 'keys', kbdPractice: true, limit: num(box, 'limit', 2), n: num(box, 'n', 30), acc: num(box, 'acc', 0.95),
        kbd: wide ? null : [Math.max(r[0], 48), Math.min(r[1], 84)], kbd88: wide,
        intro: '用琴作答（麦克风或 MIDI 会听出你弹的是哪个键）。屏幕键盘只作备用。' + (clamped ? '没有连 MIDI 时，麦克风只能可靠地听出 C2–C7，所以这一次只在 C2–C7 里出题；两头的键请按书里的“两头的键”检查来练。' : ''),
        next: function () { var m = rnd(pool); return { prompt: function (s) { s.innerHTML = '<div class="pn-big">' + PN.midiName(m) + '</div>'; }, correct: m, explain: function () { return '应该是 ' + PN.midiName(m); } }; } };
    },
    // root: a chord symbol is shown, play its root (letter before any slash) with the left hand, anywhere in data-range (default F2–C4)
    root: function (box) {
      var set = str(box, 'set', 'C G Am F').split(/\s+/).filter(Boolean), r = range(str(box, 'range', 'F2-C4'));
      return { title: '看和弦字母弹根音：看到和弦，在左手的音区弹出它的根音', inputMode: 'keys', kbdPractice: box.getAttribute('data-kbd') !== 'record', limit: num(box, 'limit', 2), n: num(box, 'n', 20), acc: num(box, 'acc', 0.9),
        kbd: [r[0] - 1, r[1] + 1], intro: '根音就是和弦名的第一个字母（Am 的根音是 A，带斜杠的 C/E 根音仍是 C）；在 ' + PN.midiName(r[0]) + '–' + PN.midiName(r[1]) + ' 里哪个八度都算。用琴作答。',
        next: function () {
          var sym = rnd(set), ch = parseChord(sym), rootPc = ch ? ch.root : 0;
          return { prompt: function (s) { s.innerHTML = '<div class="pn-big">' + sym + '</div>'; },
            correct: function (m) { return ((m % 12) + 12) % 12 === rootPc && m >= r[0] && m <= r[1]; },
            explain: function () { return sym + ' 的根音是 ' + accFirst(CNAMES[rootPc]) + '（在 ' + PN.midiName(r[0]) + '–' + PN.midiName(r[1]) + ' 里弹）'; } };
        } };
    },
    finger: function (box) {
      var pos = str(box, 'pos', 'R:C4').split(/\s+/), map = [];
      pos.forEach(function (p) {
        var h = p.split(':')[0], start = nm(p.split(':')[1]);
        var wh = []; for (var m = start; wh.length < 5; m++) if (isWhite(m)) wh.push(m);
        for (var f = 1; f <= 5; f++) map.push({ h: h, f: f, m: h === 'R' ? wh[f - 1] : wh[5 - f] });
      });
      return { title: '指法编号：页面报出手和手指，你用那个手指弹', inputMode: 'keys', kbdPractice: true, limit: num(box, 'limit', 1), streak: num(box, 'n', 20),
        kbd: [Math.min.apply(null, map.map(function (x) { return x.m; })) - 2, Math.max.apply(null, map.map(function (x) { return x.m; })) + 2],
        intro: '先把手放好：' + pos.map(function (p) { var h = p.split(':'); return (h[0] === 'L' ? '左手 5 指' : '右手 1 指') + '放在 ' + h[1].replace('#', '♯'); }).join('；') + '。要求连续答对 ' + num(box, 'n', 20) + ' 次，每次 ' + num(box, 'limit', 1) + ' 秒以内。',
        next: function () { var x = rnd(map); return { prompt: function (s) { s.innerHTML = '<div class="pn-big">' + zhFinger(x.h, x.f) + '</div>'; }, correct: x.m, explain: function () { return zhFinger(x.h, x.f) + ' 是 ' + PN.midiName(x.m); } }; } };
    },
    read: function (box) {
      var clef = str(box, 'clef', 'treble'), r = range(str(box, 'range', clef === 'bass' ? 'C3-G3' : 'C4-G4')), key = str(box, 'keysig', 'C');
      var keysR = (box.getAttribute('data-keys') || '').split(/\s+/).filter(function (k) { return KEYSIG[k]; });   // data-keys="C G D F": a key signature per question
      var pool = []; for (var m = r[0]; m <= r[1]; m++) if (isWhite(m)) pool.push(m);
      // data-ledger="1" (第 37 课起): notes on ledger lines. On the grand staff B3–E4 may stand on either staff (B3 C4 below the
      // treble staff, C4 D4 E4 above the bass staff; A3 stays on the bass staff — two ledger lines below the treble staff are not
      // taught); notes beyond the staves get their ledger lines; about 1/3 of the questions need them.
      // Ledger lines: treble below D4 or above G5, bass below F2 or above B3.
      var ledger = box.getAttribute('data-ledger') === '1';
      function needsLedger(w, c) { return c === 'treble' ? (w < 62 || w > 79) : (w < 41 || w > 59); }
      var pairs = [];
      pool.forEach(function (w) {
        var cls = clef === 'grand' ? (ledger && w >= 59 && w <= 64 ? ['treble', 'bass'] : [w >= 60 ? 'treble' : 'bass']) : [clef];
        cls.forEach(function (c) { pairs.push({ w: w, c: c, led: needsLedger(w, c) }); });
      });
      var ledP = pairs.filter(function (q) { return q.led; }), plainP = pairs.filter(function (q) { return !q.led; });
      function pickPair() {
        if (!ledger) { var w0 = rnd(pool); return { w: w0, c: clef === 'grand' ? (w0 >= 60 ? 'treble' : 'bass') : clef }; }
        if (ledP.length && (Math.random() < 1 / 3 || !plainP.length)) return rnd(ledP);
        return rnd(plainP.length ? plainP : pairs);
      }
      return { title: '识谱：看谱上的音，在琴上弹出来', inputMode: 'keys', time: num(box, 'time', 60), goal: num(box, 'goal', 20), acc: num(box, 'acc', 0.95),
        kbd: [r[0] - 1, r[1] + 1], intro: '计时 ' + num(box, 'time', 60) + ' 秒，答得越多越好；' + (key !== 'C' || keysR.length ? '注意调号' + (keysR.length > 1 ? '（每题的调号可能不一样）' : '') + '。' : '') + '用琴作答，屏幕键盘备用。',
        next: function () {
          var kq = keysR.length ? rnd(keysR) : key, pq = pickPair(), w = pq.w, real = applyKey(w, kq), cl = pq.c;
          return { prompt: function (s) { var d = el('div', 'pn-staff'); s.appendChild(d); PN.renderAbc(d, staffAbc(cl, PN.midiToAbc(w).replace(/[\^_=]/g, '') + '2', kq), 1.8); }, correct: real, explain: function () { return '这个音是 ' + PN.midiName(real) + (kq !== 'C' ? '（' + KEYZH[kq] + ' 大调的调号）' : ''); } };
        } };
    },
    ishape: function (box) {
      var mx = num(box, 'max', 5), names = ['一度', '二度', '三度', '四度', '五度', '六度', '七度', '八度'];
      var clef = str(box, 'clef', 'treble'), base = clef === 'bass' ? 48 : 60;
      // data-range="C4-G4": both notes inside it (only what has been taught); data-harm="0": melodic (one after the other) only
      var rg = box.getAttribute('data-range') ? range(str(box, 'range', '')) : null, harmOK = box.getAttribute('data-harm') !== '0';
      var wh = []; if (rg) { for (var m0 = rg[0]; m0 <= rg[1]; m0++) if (isWhite(m0)) wh.push(m0); } else { for (var m1 = base; wh.length < 12; m1++) if (isWhite(m1)) wh.push(m1); }
      var maxSteps = Math.min(mx - 1, wh.length - 1);
      return { title: '音程形状：两个音隔几度？', limit: num(box, 'limit', 5), n: num(box, 'n', 20), acc: num(box, 'acc', 0.9), options: null,
        next: function () {
          var steps = ri(1, maxSteps), low = ri(0, wh.length - 1 - steps);
          var a = wh[low], b = wh[low + steps], harm = harmOK && Math.random() < 0.4;
          var down = !harm && Math.random() < 0.5;            // melodic intervals go down as often as up (as in the pieces)
          var abc = harm ? '[' + PN.midiToAbc(a) + PN.midiToAbc(b) + ']2' : (down ? PN.midiToAbc(b) + ' ' + PN.midiToAbc(a) : PN.midiToAbc(a) + ' ' + PN.midiToAbc(b));
          return { prompt: function (s) { var d = el('div', 'pn-staff'); s.appendChild(d); PN.renderAbc(d, staffAbc(clef, abc), 1.8); },
            options: names.slice(1, mx), correct: steps - 1, explain: function () { return '是' + names[steps]; } };
        } };
    },
    chord: function (box) {
      // data-set="C F G" (slash chords such as C/E, G/B ask for that bass note); data-inv="0" root position for plain symbols
      // (default) / "any" any voicing; data-hand="L"|"R" the hand's register; data-mode="prompt": no metronome, play each chord
      // within data-limit seconds (default 2), data-acc (default 0.95); metronome mode: every data-every beats, all must be right
      var setS = str(box, 'set', 'C F G'), every = num(box, 'every', 2), bpm = num(box, 'bpm', 60), mode = str(box, 'mode', 'metro');
      // 阶段 7 第 2 批: several keys in one set — data-set="diatonic3:A diatonic3:E" (第 59 课), the nine keys (第 61 课); a chord in two
      // of them comes once. One key: exactly as before
      var dtoks = setS.split(/\s+/).filter(Boolean), dAll = dtoks.length > 0 && dtoks.every(function (x) { return /^diatonic3?:/.test(x); });
      var syms = dAll && dtoks.length > 1 ? dtoks.reduce(function (acc, x) { (x.indexOf('diatonic3:') === 0 ? diatonic3(x.slice(10)) : diatonic(x.slice(9))).forEach(function (y) { if (acc.indexOf(y) < 0) acc.push(y); }); return acc; }, [])
        : setS.indexOf('diatonic:') === 0 ? diatonic(setS.slice(9)) : setS.indexOf('diatonic3:') === 0 ? diatonic3(setS.slice(10)) : setS.split(/\s+/);
      // E21b: the key of the quiz spells the notes played that are not in the asked chord: diatonic:K / diatonic3:K that key (several
      // keys: flats when they all are flat keys); a written list flats when its chord names use ♭ (B♭, Gm/B♭) and none ♯, sharps otherwise
      var dks = dAll ? dtoks.map(function (x) { return keyNorm(x.replace(/^diatonic3?:/, '')); }) : null;
      var kFlat = dks ? dks.every(function (k) { return /b|F/.test(k); }) : (syms.some(function (x) { return /^[A-G][♭b]|\/[A-G][♭b]/.test(x); }) && !syms.some(function (x) { return /^[A-G][♯#]|\/[A-G][♯#]/.test(x); }));
      return { custom: true, mode: mode, flat: kFlat, title: mode === 'prompt' ? '和弦随机出题：看到和弦，' + num(box, 'limit', 2) + ' 秒内弹出来' : '和弦随机出题：跟着节拍器，每 ' + every + ' 拍弹一个和弦',
        syms: syms, every: every, bpm: bpm, n: num(box, 'n', mode === 'prompt' ? 30 : 16), inv: str(box, 'inv', '0'), hand: str(box, 'hand', ''),
        limit: num(box, 'limit', 2), acc: num(box, 'acc', mode === 'prompt' ? 0.95 : 1), tol: num(box, 'tol', 0), split: box.getAttribute('data-split') ? nm(box.getAttribute('data-split')) : 60, omit5: box.getAttribute('data-omit5') === '1',
        // data-need-low="C4" (阶段 5 W14): the left hand's bass must be there — at least one key below C4, struck with the chord (the
        // chord's keys are the ones within 90 ms); a sus chord played by the right hand alone has all its pitch classes too
        needLow: box.getAttribute('data-need-low') ? nm(box.getAttribute('data-need-low')) : null };
    },
    acc: function (box) {
      // data-natural="1": also a lone ♮ on a natural note (it changes nothing); data-enh="1": also E♯ B♯ F♭ C♭ (white keys)
      var natOK = box.getAttribute('data-natural') === '1', enhOK = box.getAttribute('data-enh') === '1';
      return { title: '临时记号：这个音要弹哪个键？', n: num(box, 'n', 20), acc: num(box, 'acc', 0.95), inputMode: 'keys', kbd: [59, 74],
        next: function () {
          var w, a, real;
          do { w = rnd([60, 62, 64, 65, 67, 69, 71, 72]); a = rnd(natOK ? [1, -1, 0] : [1, -1]); real = w + a; }
          while (!enhOK && ((a === 1 && (w % 12 === 4 || w % 12 === 11)) || (a === -1 && (w % 12 === 5 || w % 12 === 0))));
          var abc = (a === 1 ? '^' : a === -1 ? '_' : '=') + PN.midiToAbc(w) + '2';
          return { prompt: function (s) { var d = el('div', 'pn-staff'); s.appendChild(d); PN.renderAbc(d, staffAbc('treble', abc), 1.8); }, correct: real, explain: function () { return '应该弹 ' + PN.midiName(real); } }; } };
    },
    jianpu: function (box) {
      var key = str(box, 'key', 'C'), doM = 60 + KEYPC[key];
      // the screen keyboard covers every digit that can be asked in this key: low-dot 1 … high-dot 7 (and one key on each side)
      // data-limit="3": seconds per digit (reading fluently, not working it out); data-octs="0" / "-1 0 1": which octaves are asked
      var octs = (box.getAttribute('data-octs') || '').split(/\s+/).filter(Boolean).map(Number), octPool = octs.length ? octs : [0, 0, 0, 1, -1];
      return { title: '简谱识读：这个音在 1=' + KEYZH[key] + ' 里是哪个键？', n: num(box, 'n', 20), acc: num(box, 'acc', 0.95), inputMode: 'keys', kbd: [doM - 13, doM + 24],
        limit: box.getAttribute('data-limit') ? num(box, 'limit', 3) : undefined,
        next: function () { var d = ri(1, 7), oct = rnd(octPool), real = doM + MAJ[d - 1] + 12 * oct;
          if (real > 96 || real < 36) { oct = 0; real = doM + MAJ[d - 1]; }   // outside what the microphone hears reliably (C2–C7): ask it without a dot
          var dots = oct === 1 ? '<span class="jp-dot up">·</span>' : '', low = oct === -1 ? '<span class="jp-dot dn">·</span>' : '';
          return { prompt: function (s) { s.innerHTML = '<div class="pn-big jp">' + dots + d + low + '</div>'; }, correct: real, explain: function () { return '是 ' + PN.midiName(real); } }; } };
    },
    capo: function (box) {
      var shapes = ['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm'], NAMES = ['C', '♯C/♭D', 'D', '♭E', 'E', 'F', '♯F/♭G', 'G', '♭A', 'A', '♭B', 'B'];
      var PC = { C: 0, D: 2, E: 4, G: 7, A: 9 };
      return { title: '变调夹换算：实际是什么调？', n: num(box, 'n', 20), acc: num(box, 'acc', 1), limit: num(box, 'limit', 0),      // 阶段 7 第 2c 批: data-limit / data-limits (第 63 课 ★)
        next: function () { var sh = rnd(shapes), fret = ri(1, 7), minor = /m$/.test(sh), sp = PC[sh.replace('m', '')], pc = (sp + fret) % 12;
          // 第 5 批 E90: a minor key as the book writes it (b 小调, ♯g 小调); E98 (R2 建议 5): the wrong answers are the slips commonest —
          // the shape's own key (the frets not added), a semitone off; 第 6 批之后 E132 (第二轮核对: with both semitones the answer was
          // always the middle of three neighbours, 84.8 % by that alone): the frets counted the other way (shape − frets), and a
          // semitone slip — of the answer or of that other way, half and half, either side (so a key with a neighbour is no clue) —
          // then two semitones off (either side) or another key if any coincide
          function kn(p) { p = ((p % 12) + 12) % 12; return minor ? (PN.zhKey ? PN.zhKey((p + 3) % 12, true) : NAMES[p].toLowerCase() + ' 小调') : NAMES[p] + ' 大调'; }
          var right = kn(pc), opts = [right], s1 = Math.random() < 0.5 ? 1 : -1, s2 = Math.random() < 0.5 ? 2 : -2, rev = sp - fret;
          [sp, rev, (Math.random() < 0.5 ? pc : rev) + s1, pc + s2, pc - s2].forEach(function (p) { var o = kn(p); if (opts.length < 4 && opts.indexOf(o) < 0) opts.push(o); });
          while (opts.length < 4) { var o = kn(ri(0, 11)); if (opts.indexOf(o) < 0) opts.push(o); }
          PN.shuffle(opts);
          return { prompt: function (s) { s.innerHTML = '<div class="pn-big sm">吉他按 ' + sh + ' 指法，变调夹夹在第 ' + fret + ' 品</div>'; }, options: opts, correct: opts.indexOf(right), explain: function () { return '实际是 ' + right; } }; } };
    },
    number: function (box) {
      var keys = str(box, 'keys', 'C G D F').split(/\s+/), nums = ['1', '2m', '3m', '4', '5', '6m'];
      return { title: '数字和弦换算', n: num(box, 'n', 20), acc: num(box, 'acc', 0.95), limit: num(box, 'limit', 0),      // E53: data-limit / data-limits
        next: function () { var k = rnd(keys), i = ri(0, 5), ans = diatonic(k)[i], opts = [ans];
          diatonic(k).forEach(function (x) { if (opts.length < 4 && opts.indexOf(x) < 0 && Math.random() < 0.6) opts.push(x); });
          while (opts.length < 4) { var x = rnd(diatonic(rnd(keys))); if (opts.indexOf(x) < 0) opts.push(x); }
          PN.shuffle(opts);
          return { prompt: function (s) { s.innerHTML = '<div class="pn-big sm">' + KEYZH[k] + ' 大调的 ' + nums[i] + '</div>'; }, options: opts, correct: opts.indexOf(ans), explain: function () { return '是 ' + ans; } }; } };
    }
  };
  /* 路线图测验 (阶段 6 E5，第 54 课 ★1): every question a new short tune — 8–12 bars of 4/4, every bar numbered — with real repeat
     signs, 1st / 2nd endings, D.C. al Fine or D.S. al Coda as abcjs draws them (written the way 03 §5 says: Fine, To Coda and
     D.C. / D.S. on the bar's last note, segno and the Coda on its first). The learner clicks the bar numbers in the order they are
     played, shown as "1–4、1–3、5–8"; the whole route right = right; a wrong one shows the right route. The answer is
     MT.scoreOrder — the order the score's own playback (E4) follows — and each template's own route is checked against it (tests).
     The bar numbers are written under each bar's first note (abcjs's own count gives 1st and 2nd endings one number).
     data-marks="repeat ending dc ds" (default all four kinds), data-n (8), data-acc (1), data-pass / data-mark as the other tests. */
  var RM_MOTIF = [['C', 'D', 'E', 'C'], ['E', 'F', 'G2'], ['G', 'A', 'G', 'F'], ['E', 'D', 'C2'], ['D', 'E', 'F', 'D'], ['C', 'E', 'G', 'E'], ['F2', 'A2'],
    ['G', 'F', 'E', 'D'], ['c', 'B', 'A', 'G'], ['A', 'G', 'F', 'E'], ['D', 'G', 'B', 'G'], ['E', 'G', 'c2']];
  function roadmapPiece(kinds, force) {      // force (E56): this kind
    var kind = force || rnd(kinds), B = [], ref = [], i;
    function add(n, f) { for (var k = 0; k < n; k++) { var b = { pre: [], post: [] }; if (f) f(b, k, n); B.push(b); } }
    function run(a, z) { for (var k = a; k <= z; k++) ref.push(k); }      // 1-based, inclusive
    if (kind === 'repeat') {
      var s0 = Math.random() < 0.4 ? ri(1, 2) : 0, a = ri(2, 4), two = Math.random() < 0.4, a2 = two ? ri(2, 3) : 0, c = Math.max(1, ri(6, 9) - s0 - a - a2);
      add(s0); add(a, function (b, k, n) { if (!k) b.repStart = 1; if (k === n - 1) b.repEnd = 1; });
      if (two) add(a2, function (b, k, n) { if (!k) b.repStart = 1; if (k === n - 1) b.repEnd = 1; });
      add(c);
      run(1, s0); run(s0 + 1, s0 + a); run(s0 + 1, s0 + a); if (two) { run(s0 + a + 1, s0 + a + a2); run(s0 + a + 1, s0 + a + a2); } run(s0 + a + a2 + 1, B.length);
    } else if (kind === 'ending') {
      var a3 = ri(2, 4), e1 = ri(1, 2), e2 = ri(1, 2), c3 = Math.max(1, ri(6, 9) - a3 - e1 - e2);
      add(a3, function (b, k) { if (!k) b.repStart = 1; });
      add(e1, function (b, k, n) { b.ending = 1; if (k === n - 1) b.repEnd = 1; });
      add(e2, function (b) { b.ending = 2; });
      add(c3);
      run(1, a3 + e1); run(1, a3); run(a3 + e1 + 1, B.length);
    } else if (kind === 'dc') {
      var r = Math.random() < 0.5 ? ri(1, 2) : 0, f = r + ri(3, 4), g = ri(3, 4);
      add(f, function (b, k, n) { if (r && !k) b.repStart = 1; if (r && k === r - 1) b.repEnd = 1; if (k === n - 1) b.post.push('fine'); });
      add(g, function (b, k, n) { if (k === n - 1) b.post.push('D.C.alfine'); });
      if (r) { run(1, r); run(1, r); run(r + 1, f + g); } else run(1, f + g);
      run(1, f);
    } else if (kind === 'back') {
      /* 阶段 7 第 2e 批 E60 (R2B 必改 3): D.C. or D.S. back into a section with a repeat and 1st / 2nd endings — after the jump no
         repeat, the last ending (房子走最后一个). D.C. al Fine: |: A :|[1 1st :|[2 2nd (Fine) || B (D.C. al Fine), 6–8 bars;
         D.S. al Coda: intro, 𝄋 |: A :|[1 1st :|[2 2nd (To Coda) || B (D.S. al Coda) || Coda, 7–10 bars */
      var canDc = kinds.indexOf('dc') >= 0, canDs = kinds.indexOf('ds') >= 0; if (!canDc && !canDs) canDc = canDs = true;
      var useDs = canDs && (!canDc || Math.random() < 0.5), aa = ri(2, 3);
      if (!useDs) {
        var gg = ri(2, 3);
        add(aa, function (b, k) { if (!k) b.repStart = 1; });
        add(1, function (b) { b.ending = 1; b.repEnd = 1; });
        add(1, function (b) { b.ending = 2; b.post.push('fine'); });
        add(gg, function (b, k, n) { if (k === n - 1) b.post.push('D.C.alfine'); });
        run(1, aa + 1); run(1, aa); run(aa + 2, aa + 2 + gg); run(1, aa); run(aa + 2, aa + 2);
      } else {
        var pp = ri(1, 2), jj = ri(1, 2), cc = ri(1, 2);
        while (pp + aa + 2 + jj + cc > 10) { if (cc > 1) cc--; else if (jj > 1) jj--; else pp--; }
        add(pp);
        add(aa, function (b, k) { if (!k) { b.pre.push('segno'); b.repStart = 1; } });
        add(1, function (b) { b.ending = 1; b.repEnd = 1; });
        add(1, function (b) { b.ending = 2; b.post.push('coda'); });
        add(jj, function (b, k, n) { if (k === n - 1) b.post.push('D.S.alcoda'); });
        add(cc, function (b, k) { if (!k) b.pre.push('coda'); b.codaBar = 1; });
        var s1 = pp + 1, e2b = pp + aa + 2;
        run(1, pp); run(s1, pp + aa + 1); run(s1, pp + aa); run(e2b, e2b + jj); run(s1, pp + aa); run(e2b, e2b); run(e2b + jj + 1, B.length);
      }
    } else {
      var p0 = ri(1, 2), q = ri(2, 3), j = ri(2, 3), cd = ri(1, 2);
      add(p0);
      add(q, function (b, k, n) { if (!k) b.pre.push('segno'); if (k === n - 1) b.post.push('coda'); });
      add(j, function (b, k, n) { if (k === n - 1) b.post.push('D.S.alcoda'); });
      add(cd, function (b, k) { if (!k) b.pre.push('coda'); b.codaBar = 1; });
      run(1, p0 + q + j); run(p0 + 1, p0 + q); run(p0 + q + j + 1, B.length);
    }
    var bars = B.map(function (b, k) {
      var m = rnd(RM_MOTIF).slice(), lead = '';
      if (b.pre.length) m[0] = b.pre.map(function (d) { return '!' + d + '!'; }).join('') + m[0];
      m[0] = '"_' + (k + 1) + '"' + m[0];      // the bar number under its first note (abcjs's own numbers give 1st and 2nd endings the same number)
      if (b.post.length) m[m.length - 1] = b.post.map(function (d) { return '!' + d + '!'; }).join('') + m[m.length - 1];
      var prev = B[k - 1];
      if (k === 0) lead = b.repStart ? '|: ' : '';
      else {
        lead = prev.repEnd ? (b.repStart ? ':: ' : ':| ') : (b.repStart ? '|: ' : '| ');
        if (b.ending && b.ending !== prev.ending) lead = lead.trim() + '[' + b.ending + ' ';
        if (prev.ending && !b.ending) lead = prev.repEnd ? ':| ' : '|| ';      // the last ending closes with a double bar
        if (b.codaBar && !prev.codaBar) lead = (prev.repEnd ? ':|' : '|') + ']\n';      // the Coda on a line of its own
      }
      return lead + m.join(' ') + ' ';
    }).join('');
    var lastB = B[B.length - 1];
    var abc = 'X:1\nM:4/4\nL:1/4\nK:C\n' + bars + (lastB.repEnd ? ':|' : '|]');
    var t = ABCJS.parseOnly(abc)[0], order = MT.scoreOrder(MT.scoreBars(t).bars).order.map(function (x) { return x + 1; });
    return { kind: kind, abc: abc, n: B.length, order: order, ref: ref };
  }
  PN._roadmapPiece = roadmapPiece;      // tests
  function routeText(seq) {      // [1,2,3,4,1,2,3,5] → 1–4、1–3、5
    var out = [], a = null, z = null;
    seq.forEach(function (x) { if (a !== null && x === z + 1) z = x; else { if (a !== null) out.push(a === z ? String(a) : a + '–' + z); a = z = x; } });
    if (a !== null) out.push(a === z ? String(a) : a + '–' + z);
    return out.join('、');
  }
  PN._routeText = routeText;      // tests
  function rmEven(kinds, n) {      // E56: n kinds as evenly as the count allows, the extra ones drawn, all in a random order
    // E60: "back" at least twice a round (n >= 2), the others share the rest evenly
    var out = [], nb = kinds.indexOf('back') >= 0 ? Math.min(n, Math.max(2, Math.round(n / kinds.length))) : 0, ks = PN.shuffle(kinds.filter(function (k) { return k !== 'back'; }));
    for (var b = 0; b < nb; b++) out.push('back');
    for (var i = 0; i < n - nb; i++) out.push(ks.length ? ks[i % ks.length] : 'back');
    return PN.shuffle(out);
  }
  TESTS.roadmap = function (box) {
    var kinds = str(box, 'marks', 'repeat ending dc ds').split(/\s+/).filter(function (k) { return ['repeat', 'ending', 'dc', 'ds', 'back'].indexOf(k) >= 0; });
    if (!kinds.length) kinds = ['repeat', 'ending', 'dc', 'ds'];
    // E60: the four kinds together (the ★ and its practice copy) also have "back" — D.C. / D.S. back into a section with endings
    if (['repeat', 'ending', 'dc', 'ds'].every(function (k) { return kinds.indexOf(k) >= 0; }) && kinds.indexOf('back') < 0) kinds.push('back');
    var nQ = num(box, 'n', 8), rmQueue = [];
    return { title: '路线图：按演奏的顺序点出小节号', n: num(box, 'n', 8), acc: num(box, 'acc', 1),
      intro: '每题是一份没见过的短谱，每小节下面有小节号。按演奏的顺序点小节号：反复记号弹两遍，第二遍跳过第一房子；D.C. 回到开头、D.S. 回到 <span class="musign">𝄋</span>，回去以后不再反复（房子走最后一个）；al Fine 弹到 Fine 停，al Coda 弹到 <span class="musign coda">𝄌</span> 跳到 Coda。点完按“提交”，整条路线对才算对。',
      next: function (st0) {
        // 阶段 7 第 2b 批 E56: each round has the kinds evenly (n=8, four kinds: two each, in a random order; 10: 3 3 2 2 …)
        var qi = st0 && typeof st0.right === 'number' ? st0.right + st0.wrong : null;
        if (qi === 0 || !rmQueue.length) rmQueue = rmEven(kinds, nQ);
        var pc = roadmapPiece(kinds, qi !== null && rmQueue[qi] ? rmQueue[qi] : null), seq = [], done = false, fbx = null, shown = null, nb = []; PN._roadmapCur = pc;      // tests
        function refresh() { shown.textContent = seq.length ? routeText(seq) : '（还没有点）'; }
        return {
          prompt: function (st) {
            var sc = el('div'); st.appendChild(sc);
            if (window.MT && MT.renderScore) MT.renderScore(sc, pc.abc, { width: 620, click: false });
            var rw = el('div', 'pn-note', '你点的路线：'); shown = el('b', '', ''); rw.appendChild(shown); st.appendChild(rw);
            var row = el('div', 'pn-row');
            for (var k = 1; k <= pc.n; k++) (function (k) { var b = el('button', 'pn-btn', String(k)); b.onclick = function () { if (done) return; seq.push(k); refresh(); }; nb.push(b); row.appendChild(b); })(k);
            st.appendChild(row);
            var row2 = el('div', 'pn-row'), bu = el('button', 'pn-btn sm', '← 退一个'), bc = el('button', 'pn-btn sm', '清空');
            bu.onclick = function () { if (done) return; seq.pop(); refresh(); }; bc.onclick = function () { if (done) return; seq = []; refresh(); };
            row2.appendChild(bu); row2.appendChild(bc); st.appendChild(row2);
            fbx = el('div', 'pn-note', ''); st.appendChild(fbx);
            refresh();
          },
          options: ['提交'],
          correct: function () {
            var ok = seq.length === pc.order.length && seq.every(function (x, k) { return x === pc.order[k]; });
            if (!done) {
              if (!seq.length) { fbx.textContent = '还没有点小节号。'; return 'pending'; }
              done = true; nb.forEach(function (b) { b.disabled = true; });
              fbx.innerHTML = ok ? '✓ 路线对了：' + routeText(pc.order) : '✗ 正确的路线：<b>' + routeText(pc.order) + '</b>；你点的是：' + routeText(seq);
              var ob = box.querySelector('.pn-opts button'); if (ob) ob.textContent = '下一题 →';
              return 'pending';
            }
            return ok;
          },
          explain: function () { return '正确的路线：' + routeText(pc.order); }
        };
      } };
  };
  var CNAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  // 第 5 批 E44: the borrowed chords and the four-chord lines they come in (the borrowed one second or third)
  var BORROW = { iv: { zh: 'iv（小四级，4m）', t: [['I', 'IV', 'iv', 'I'], ['I', 'vi', 'iv', 'I'], ['I', 'iv', 'V', 'I']] },
    bVI: { zh: '♭VI（♭6）', t: [['I', 'bVI', 'V', 'I'], ['I', 'IV', 'bVI', 'I'], ['I', 'bVI', 'IV', 'I']] },
    bVII: { zh: '♭VII（♭7）', t: [['I', 'bVII', 'IV', 'I'], ['I', 'IV', 'bVII', 'I'], ['I', 'vi', 'bVII', 'I']] } };
  function accFirst(s) { return /^[A-G][♭♯]$/.test(s) ? s.charAt(1) + s.charAt(0) : s; }      // 阶段 7 第 4 批 E75: a note named in a result: ♭E, not E♭ (chord names unchanged)
  // 阶段 7 第 1 批 E21: a sharp key is spelled with sharps throughout (E major's iii was "A♭m"; it is G♯m), a flat key with flats;
  // "E♭" is taken as "Eb"
  var SNAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'], FNAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  // 第 6 批之后（第 7 项，R3A 8）: a chord symbol as shown — the ASCII # b a page may write (D/F#, Bb, Cm7b5) as ♯ ♭; E106: a slash
  // chord is not broken at a line's end (“Am” | “/E”): word joiners (U+2060) round its slash — for display only, never parsed again
  function symZh(s) { return String(s || '').replace(/([A-G])#/g, '$1♯').replace(/([A-G])b/g, '$1♭').replace(/(\d)b(\d)/g, '$1♭$2').replace(/#(\d)/g, '♯$1').replace(/\//g, '\u2060/\u2060'); }
  PN.symZh = symZh;
  function keyNorm(key) { return String(key || 'C').replace('♭', 'b').replace('♯', '#'); }
  function diatonic(key) {
    key = keyNorm(key);
    var pc = KEYPC[key] === undefined ? 0 : KEYPC[key], flat = /b|F/.test(key);
    var nmz = flat ? FNAMES : SNAMES;
    return [0, 1, 2, 3, 4, 5].map(function (i) { return nmz[(pc + MAJ[i]) % 12] + ([1, 2, 5].indexOf(i) >= 0 ? 'm' : ''); });
  }
  PN.diatonic = diatonic;
  // data-set="diatonic3:E♭" (E21): the six chords in root position, first and second inversion, the inversions as slash chords
  // (E♭ E♭/G E♭/B♭ Fm Fm/A♭ Fm/C …): the bass is the note after the slash, as for every slash chord of the quiz
  function diatonic3(key) {
    key = keyNorm(key);
    var pc = KEYPC[key] === undefined ? 0 : KEYPC[key], nmz = /b|F/.test(key) ? FNAMES : SNAMES, out = [];
    diatonic(key).forEach(function (sym, i) { out.push(sym, sym + '/' + nmz[(pc + MAJ[(i + 2) % 7]) % 12], sym + '/' + nmz[(pc + MAJ[(i + 4) % 7]) % 12]); });
    return out;
  }
  PN.diatonic3 = diatonic3;
  /* chord symbol -> pitch classes: C Cm C7 Cm7 Cmaj7 (CM7, CΔ7) Csus2 Csus4 C7sus4 Cadd9 Cmadd9 Cdim (C°) Caug (C+) Cm7♭5 (Cø).
     "maj7" is matched BEFORE the minor flag (阶段 5 W15: "Cmaj7" used to come out as C minor, its "m" taken for minor) */
  function chordQuality(rest) {
    rest = String(rest || '').replace('°', 'dim').replace('ø', 'm7b5').replace('Δ', 'maj').replace('♭', 'b');
    if (/^(maj9|M9)/.test(rest)) return 'maj9';      // E36b: the ninths before the sevenths, 6/9 before 6
    if (/^(maj7|M7)/.test(rest)) return 'maj7';
    if (/^(m7b5|min7b5)/.test(rest)) return 'm7b5';
    if (/^m(in)?add9/.test(rest)) return 'madd9';
    if (/^m(in)?9/.test(rest)) return 'm9';
    if (/^m(in)?(6\/9|69)/.test(rest)) return 'm69';
    if (/^m(in)?6/.test(rest)) return 'm6';
    if (/^m(in)?7/.test(rest)) return 'm7';
    if (/^m(in)?(?!aj)/.test(rest)) return 'min';
    if (/^7sus4/.test(rest)) return '7sus4';
    if (/^7/.test(rest)) return '7';
    if (/^9/.test(rest)) return '9';
    if (/^(6\/9|69)/.test(rest)) return '69';
    if (/^6/.test(rest)) return '6';
    if (/^sus4/.test(rest)) return 'sus4';
    if (/^sus2/.test(rest)) return 'sus2';
    if (/^add9/.test(rest)) return 'add9';
    if (/^dim7/.test(rest)) return 'dim7';
    if (/^dim/.test(rest)) return 'dim';
    if (/^(aug|\+)/.test(rest)) return 'aug';
    return 'maj';
  }
  PN.chordQuality = chordQuality;
  function chordPcs(sym) {
    var m = /^([A-G])([♯#♭b]?)(.*)$/.exec(String(sym)); if (!m) return null;
    var pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (/[♯#]/.test(m[2]) ? 1 : (/[♭b]/.test(m[2]) ? -1 : 0));
    var q = chordQuality(m[3]);
    return Q[q].map(function (i) { return ((pc + i) % 12 + 12) % 12; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
  }
  function pcOf(L, acc) { return ((({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 })[L] + (/[♯#]/.test(acc || '') ? 1 : (/[♭b]/.test(acc || '') ? -1 : 0))) % 12 + 12) % 12; }
  function parseChord(sym) {   // "C", "Am", "G7", "C/E" (slash = that bass note)
    var sl = String(sym).trim().replace(/^([A-G][♯#♭b]?m?)6\/9/, '$169').split('/'), pcs = chordPcs(sl[0]); if (!pcs) return null;      // E36b: 6/9 is not a slash
    var m = /^([A-G])([♯#♭b]?)/.exec(sl[0]), root = pcOf(m[1], m[2]), bass = root, mb = sl[1] && /^([A-G])([♯#♭b]?)/.exec(sl[1]);
    if (mb) bass = pcOf(mb[1], mb[2]);
    var q = chordQuality(sl[0].replace(/^[A-G][♯#♭b]?/, ''));
    var zh = function (L, a) { return L + (/[♯#]/.test(a || '') ? '♯' : /[♭b]/.test(a || '') ? '♭' : ''); };      // E21: the names as the symbol spells them
    return { sym: String(sym).trim(), pcs: pcs, root: root, bass: bass, slash: !!mb, q: q, fifth: (root + (q === 'dim' || q === 'm7b5' || q === 'dim7' ? 6 : q === 'aug' ? 8 : 7)) % 12,
      rootName: zh(m[1], m[2]), bassName: mb ? zh(mb[1], mb[2]) : zh(m[1], m[2]) };
  }
  PN.parseChord = parseChord;
  /* one played chord (the MIDI notes struck together) against the asked one */
  function judgeChord(notes, tg, cfg) {
    if (!notes || !notes.length) return { ok: false, why: '没有弹' };
    var set = {}; notes.forEach(function (n) { set[n % 12] = 1; });
    var got = Object.keys(set).map(Number).sort(function (a, b) { return a - b; }).join(',');
    // data-omit5="1": a seventh chord played without its fifth (root + 3rd + 7th, the shell voicing) also counts (阶段 5 W15)
    // only for seventh chords (maj7, m7, 7, m7♭5, 7sus4 …): an add9 chord without its fifth (C D E) is not a shell (阶段 5 W15)
    // E36b: a ninth chord (9 m9 maj9, 6/9) without its fifth too (the four-note voicing: 3rd 7th 9th and the root, or 3 6 9)
    var shell = cfg.omit5 && ((tg.pcs.length === 4 && /7/.test(tg.q || '')) || (tg.pcs.length === 5 && /9/.test(tg.q || ''))) ? tg.pcs.filter(function (p) { return p !== tg.fifth; }).join(',') : null;
    if (got !== tg.pcs.join(',') && got !== shell) return { ok: false, why: '音不对' };
    var low = Math.min.apply(null, notes), hi = Math.max.apply(null, notes);
    if (cfg.needLow && low >= cfg.needLow) return { ok: false, why: '左手的低音没有弹（要有一个音在 ' + (PN.midiName ? PN.midiName(cfg.needLow) : cfg.needLow) + ' 以下，和和弦一起落下）' };
    var needBass = tg.slash ? tg.bass : (cfg.inv === 'any' ? null : tg.root);
    if (needBass !== null && low % 12 !== needBass) return { ok: false, why: tg.slash ? '最低的音应该是 ' + accFirst(tg.bassName || CNAMES[needBass]) : '不是原位（最低的音应该是根音 ' + accFirst(tg.rootName || CNAMES[tg.root]) + '）' };
    var sp = cfg.split || 60;
    if (cfg.hand === 'L' && hi > sp) return { ok: false, why: '不在左手的音区（' + (sp === 60 ? '中央 C' : PN.midiName(sp)) + ' 以下）' };
    if (cfg.hand === 'R' && low < sp) return { ok: false, why: '不在右手的音区（' + (sp === 60 ? '中央 C' : PN.midiName(sp)) + ' 以上）' };
    return { ok: true, why: '' };
  }
  // 阶段 7 第 2 批 E21b: “弹的音” as the asked chord spells them (B♭: ♭B D F, not ♯A D F; the bass of a slash chord as written after the
  // slash); a note that is not in the chord: with ♯ if the chord has a ♯ in it, ♭ if it has a ♭, else as the quiz's key (cfg.flat).
  // E♯ B♯ C♭ F♭ only where the chord's name asks for them.
  var STEPL = { 0: 0, 2: 1, 3: 2, 4: 2, 5: 3, 6: 4, 7: 4, 8: 4, 9: 5, 10: 6, 11: 6 }, LETS = 'CDEFGAB', NATL = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function spellAs(m, L) { var a = (((m % 12) + 12) % 12) - NATL[L]; if (a > 6) a -= 12; if (a < -6) a += 12; return { L: L, a: a, o: Math.round((m - NATL[L] - a) / 12) - 1 }; }
  function noteNames(notes, tg, flat) {
    var sp = {}, mr = tg && /^([A-G])/.exec(tg.sym), mb = tg && tg.slash && /\/\s*([A-G])/.exec(tg.sym);
    if (mr) (Q[tg.q] || []).forEach(function (i) { var i0 = i % 12; if (STEPL[i0] !== undefined) sp[(tg.root + i0) % 12] = LETS[(LETS.indexOf(mr[1]) + (i0 === 2 && i >= 12 ? 1 : STEPL[i0])) % 7]; });      // E36b: the 9th (14) as the 2nd letter
    if (mb) sp[tg.bass] = mb[1];
    var acc = Object.keys(sp).map(function (pc) { return spellAs(60 + +pc, sp[pc]).a; });
    if (acc.indexOf(1) >= 0) flat = false; else if (acc.indexOf(-1) >= 0) flat = true;
    return notes.slice().sort(function (a, b) { return a - b; }).map(function (n) {
      if (!PN.midiName) return n;
      var L = sp[((n % 12) + 12) % 12], s = L ? spellAs(n, L) : null;
      if (!s || Math.abs(s.a) > 1) s = MT.fromMidi(n, flat ? 'flat' : 'sharp');
      return MT.name(s, 'zh');
    }).join(' ');
  }
  /* metronome mode, pure: evs = [{t, note}] MIDI note-ons (null without MIDI), starts = beat time of every chord.
     A chord must start within ±tol of its beat (default ±max(90 ms, 1/4 beat)); the notes struck within 90 ms of its first note are the chord. */
  function scoreMetro(evs, starts, spb, cfg, seq) {
    var tol = cfg.tol ? cfg.tol / 1000 : Math.max(0.09, 0.25 * spb), rows = [], right = 0;
    seq.forEach(function (tg, k) {
      var S = starts[k], prev = k ? starts[k - 1] : S - cfg.every * spb, r = { tg: tg, ok: false, why: '', played: '' };
      if (evs) {
        var inWin = evs.filter(function (e) { return e.t >= S - tol && e.t <= S + tol; });
        if (!inWin.length) {
          var late = evs.some(function (e) { return e.t > S + tol && e.t < S + cfg.every * spb - tol; }), early = evs.some(function (e) { return e.t > prev + tol && e.t < S - tol; });
          r.why = late ? '晚了（没在这一拍落下）' : early ? '早了' : '没有弹';
        } else {
          var t0 = inWin[0].t, cl = evs.filter(function (e) { return e.t >= t0 && e.t <= t0 + 0.09; }).map(function (e) { return e.note; });
          var j = judgeChord(cl, tg, cfg); r.ok = j.ok; r.why = j.why; r.played = noteNames(cl, tg, cfg.flat);
        }
        if (r.ok) right++;
      }
      rows.push(r);
    });
    return { rows: rows, right: right };
  }
  PN._chordScore = scoreMetro; PN._judgeChord = judgeChord; PN._chordNoteNames = noteNames;
  function initChordQuiz(box, cfg) {
    box.classList.add('pn-w'); box.innerHTML = '';
    var hasMidi = function () { return !!(PN.midi && PN.midi.connected); };
    var targets = cfg.syms.map(parseChord).filter(Boolean), passId = cfg.passId, part = box.getAttribute('data-part') || null, rtOnly = box.hasAttribute('data-retest-only');
    box.appendChild(el('div', 'pn-head', '▶ ' + cfg.title));
    var splitName = !cfg.split || cfg.split === 60 ? '中央 C ' : ' ' + PN.midiName(cfg.split) + ' ';    // data-split="D4" (第 25 课)
    var rule = (cfg.inv === 'any' ? '原位、转位都可以' : '不带斜杠的和弦弹原位，带斜杠的（如 C/E）最低的音弹斜杠后面那个音') + (cfg.hand === 'L' ? '；用左手，在' + splitName + '以下' : cfg.hand === 'R' ? '；用右手，在' + splitName + '以上' : '');
    box.appendChild(el('div', 'pn-note', '和弦范围：' + cfg.syms.map(symZh).join('、') + '；' + (cfg.mode === 'prompt' ? '共 ' + cfg.n + ' 个，每个 ' + cfg.limit + ' 秒内，正确率 ≥ ' + Math.round(cfg.acc * 100) + '%' : '♩=' + cfg.bpm + '，共 ' + cfg.n + ' 个，提前一拍显示下一个') + '；' + rule + '。连 MIDI 时自动判对错；没有 MIDI 时，书用麦克风把这一遍录下来，测完列出全部和弦，回放这一遍听，对照着自评。'));      // 7z (NP-4, 6)
    // data-limits="8 3 2" (prompt mode): practice time limits; a limit looser than data-limit (0 = 不限时) is practice only
    var lim = cfg.limit, looser = false;
    if (cfg.mode === 'prompt' && cfg.limits && cfg.limits.length) {
      var lrow = el('div', 'pn-row pn-limits'); lrow.appendChild(el('span', 'pn-note', '每个和弦的时限：'));
      lim = cfg.limits.indexOf(cfg.limit) >= 0 ? cfg.limit : cfg.limits[0];      // the official limit first (as in PN.Quiz)
      cfg.limits.forEach(function (v, i) {
        var b = el('button', 'pn-btn' + (v === lim ? ' on' : ''), (v ? v + ' 秒' : '不限时') + (v === cfg.limit ? (passId ? '（过关标准）' : '（' + (box.getAttribute('data-limit-label') || '这一级的目标') + '）') : (!v || v > cfg.limit ? '（练习）' : '')));
        b.onclick = function () { if (running) return; lim = v; [].forEach.call(lrow.querySelectorAll('button'), function (x) { x.classList.remove('on'); }); b.classList.add('on'); };
        lrow.appendChild(b);
      });
      box.appendChild(lrow);
    }
    var row = el('div', 'pn-row'), bGo = el('button', 'pn-btn big', '▶ 开始'), big = el('div', 'pn-big', '—'), nextLab = el('span', 'pn-note', '');
    row.appendChild(bGo); row.appendChild(big); row.appendChild(nextLab); box.appendChild(row);
    // 7z: data-need="midi" (as PN.Quiz): only with MIDI — without it the box says so and “▶ 开始” cannot be pressed
    // 7z2 (FX1): data-need-quiet="1" with it — the page says it itself: no note, only “▶ 开始” held back
    var needMidi = box.getAttribute('data-need') === 'midi', needQuiet = needMidi && box.getAttribute('data-need-quiet') === '1', needN = null;
    function needPaint() {
      if (!needMidi || !box.isConnected) return;
      if (!needN && !needQuiet) { needN = el('div', 'pn-note pn-needmidi', ''); box.insertBefore(needN, row.nextSibling); }
      var on = hasMidi(); if (needN) needN.textContent = on ? '这一项只在连 MIDI 时测：已经连上 MIDI，可以测了。' : (PN.NEED_MIDI_TXT || '这一项要连 MIDI 才能测；没连 MIDI 的，这一项不做，不挡着往下学。');
      if (!running) bGo.disabled = !on;
    }
    if (needMidi) { document.addEventListener('pn-midi-state', needPaint); needPaint(); }
    var bPain = null;
    if (passId) { bPain = el('button', 'pn-btn', /^exam-/.test(passId) ? '疼痛，停下（不记成绩）' : '疼痛，停下（不算没过）'); bPain.style.display = 'none'; row.appendChild(bPain); }
    var fb = el('div', 'pn-note', ''); box.appendChild(fb);
    var res = el('div', 'pn-res'); res.style.display = 'none'; box.appendChild(res);
    var met = null, seq = [], timers = [], evs = [], un = null, running = false, useMidi = false, pq = null, watchG = null;
    /* 7z (第 6 条; NP-4): without MIDI the run is recorded with the iPad's microphone, from the start (before the first “嘀”) to the
       end of the last chord, and played back under the list of chords (“▶ 回放这一遍”, as an analyzer's take): the learner listens,
       checks each chord against the list and self-grades. With MIDI nothing is recorded (the book judges) */
    var qRec = null, qCap = null;
    function stop() { if (met) met.stop(); met = null; timers.forEach(clearTimeout); timers = []; if (un) un(); un = null; running = false; bGo.textContent = '▶ 开始'; if (bPain) bPain.style.display = 'none'; if (watchG) { clearInterval(watchG); watchG = null; }
      if (qRec) { try { qCap = qRec.stop(); } catch (e) { qCap = null; } qRec = null; } brkCOff(); midiWOff(); pz = null; }
    /* 7z3 (协调人 12-30, as E228's “中途被打断”): a run on MIDI whose MIDI input goes away on the way (PN.midi.watch) stops at once and
       counts neither way — no attempt, no mark (today's cold start is still there), nothing for data-mark: the chords left would only
       have run out of time. MIDI coming back does not resume it; without MIDI it does not go on with the microphone */
    var midiW = null;
    function midiWOff() { if (midiW) { midiW.stop(); midiW = null; } }
    function onMidiGoneC() {
      midiWOff();
      if (!running || !box.isConnected) return;
      stop(); big.textContent = '—'; nextLab.textContent = ''; fb.textContent = '';
      res.style.display = ''; res.innerHTML = '<div class="pn-verdict">这一遍不算数：MIDI 断开了</div><div class="pn-note">' + PN.MIDI_GONE_TXT + '</div>';
      needPaint();
      box._broke = 'midi';      // tests
    }
    /* 7w E228 (RB3 存疑 2): a run interrupted (the page hidden: another app, the lock screen; the book's sound stopped by the system,
       PN.breakWatch). The prompt mode on MIDI with a time limit: the chord on the screen counts neither way and the run waits for
       “▶ 继续（换一个和弦）” (another chord in its place, its clock from then). The metronome mode, and the prompt mode without MIDI (its
       fixed pace and the video): the run stops and counts neither way, as an analyzer's take that did not count (E211's sv mark).
       A practice run (a looser time limit) is not watched */
    var brkC = null, pz = null, voidedC = 0;
    function brkCOff() { if (brkC) { brkC.stop(); brkC = null; } }
    function brkCOn() { brkCOff(); if (PN.breakWatch && !looser) brkC = PN.breakWatch(onBreakC); }
    function onBreakC(why) {
      brkCOff();
      if (!running || !box.isConnected) return;
      box._broke = why;      // tests
      if (pz) { pz.pause(); return; }      // one chord (prompt mode, MIDI, timed)
      stop(); big.textContent = '—'; nextLab.textContent = '';
      var rcd = !!(passId && PN.records);
      fb.textContent = '这一遍' + PN.BREAK_TXT + (rcd ? '冷启动、复习那天：决定点不点“✗ 自评没合格”，再弹。' : '') + '要测，再点“▶ 开始”。' + PN.BREAK_TIP;
      if (PN.records && PN.records.markPractice) {
        if (passId) PN.records.markPractice(passId, part, rtOnly, false, true);      // E211's sv
        var mkB = box.getAttribute('data-mark'); if (mkB && PN.records.markList) PN.records.markList(mkB);
      }
    }
    /* 7q E206: a test taken off the page stops — the metronome, the timers, MIDI — and records nothing: every timer asks first (later),
       and a watch (0.4 s) runs while it runs */
    function later(fn, ms) { return setTimeout(function () { if (!box.isConnected) { stop(); return; } fn(); }, ms); }
    function watchGone() { if (!watchG) watchG = setInterval(function () { if (!box.isConnected) stop(); else if (!running) { clearInterval(watchG); watchG = null; } }, 400); }
    function pick(n) { var out = []; for (var i = 0; i < n; i++) { var t; do { t = rnd(targets); } while (out.length && t.sym === out[out.length - 1].sym && targets.length > 1); out.push(t); } return out; }
    if (bPain) bPain.onclick = function () {
      if (!running) return; stop(); big.textContent = '—'; nextLab.textContent = '';
      if (PN.records) PN.records.attempt(passId, false, null, { pain: true, part: part, retest: rtOnly, warms: box.getAttribute('data-mark') });
      fb.textContent = /^exam-/.test(passId) ? '已经停下，这一项今天不记成绩，改天再考（不算没过）。疼痛按第 1 课的规则处理。' : '已经停下：今天这一项不算冷启动、也不算复习，不算没过，改天再测。疼痛按第 1 课的规则处理。';
    };
    bGo.onclick = function () {
      if (running) {
        stop(); big.textContent = '—'; nextLab.textContent = '';
        var mkS = box.getAttribute('data-mark');
        if (passId && PN.records && !looser) {
          PN.records.attempt(passId, false, { stopped: 1 }, { part: part, retest: rtOnly, warms: box.getAttribute('data-mark') });
          fb.textContent = '已经停下：这一遍记一次没合格（开始以后就不能停下重来；手疼请用“疼痛，停下”）。';
        } else {
          if (PN.records && PN.records.markPractice) { if (passId) PN.records.markPractice(passId, part, rtOnly); else if (mkS) PN.records.markList(mkS); }
          fb.textContent = '已经停下：这一遍只算练习。';
        }
        return;
      }
      if (needMidi && !hasMidi()) { needPaint(); return; }      // 7z: data-need="midi"
      res.style.display = 'none'; fb.textContent = passId && PN.records ? (PN.records.coldNote(passId, part) || '') : '';
      seq = pick(cfg.n); evs = []; useMidi = hasMidi(); running = true; bGo.textContent = '■ 停止'; if (bPain) bPain.style.display = ''; watchGone();
      looser = cfg.mode === 'prompt' && (!lim || lim > cfg.limit);
      voidedC = 0; qCap = null;
      // t: the audio clock (the metronome mode's beats); tp: the system clock (the prompt mode, E67) — a MIDI note's own time stamp,
      // or the moment it came in where a source has none (or one far off)
      if (useMidi) un = PN.midi.on(function (ev) { if (ev.type === 'on') { var pn = performance.now(), ts = ev.ts && Math.abs(pn - ev.ts) < 5000 ? ev.ts : pn; evs.push({ t: ev.t, tp: ts / 1000, note: ev.note }); } });
      midiWOff(); if (useMidi && PN.midi.watch) midiW = PN.midi.watch(onMidiGoneC);      // 7z3
      if (useMidi || !(PN.mic && PN.mic.open && PN.mic.record)) { brkCOn(); return go(); }      // E228
      // 7z: no MIDI — the microphone first (its permission may take a moment), then the run: the recording has the first “嘀”
      if (MT.audio.ensure) MT.audio.ensure();      // the sound starts within the tap (iPad), before the microphone's answer
      var fb0 = fb.textContent; fb.textContent = '正在打开麦克风（这一遍要录下来，测完回放听）……';
      PN.mic.open().then(function () {
        if (!running || !box.isConnected) return;
        try { qRec = PN.mic.record(); } catch (e) { qRec = null; }
        fb.textContent = fb0; brkCOn(); go();
      }).catch(function (err) {
        if (!running) return;
        stop(); big.textContent = '—'; nextLab.textContent = '';
        fb.textContent = '麦克风用不了（' + String(err && err.message || err) + '）：没连 MIDI 时，这一项要用麦克风把这一遍录下来、测完回放听。连上 MIDI 就能测（机器判，不用麦克风）；没有 MIDI 的，先只练不测，修好麦克风再测（开课准备里有麦克风的设置）。';      // 7z4: the words as the analyzers'
      });
    };
    function go() {
      if (!running) return;
      if (cfg.mode === 'prompt') return startPrompt();
      met = new PN.Metro({ bpm: cfg.bpm, meter: '4/4', countIn: 1 }); met.start();
      var c = MT.audio.ctx, spb = 60 / cfg.bpm;
      // 阶段 7 第 2e 批 E67: this mode stands on the audio clock (the clicks, the beat times, the MIDI times); a context whose clock does
      // not move (suspended: no sound — headless, a page not clicked yet, an iPad back from the lock screen) would grade every chord
      // as missed: the take is called off after 0.7 s, nothing recorded
      var w0 = c ? c.currentTime : 0;
      timers.push(later(function () {
        if (!running || (MT.audio.ctx && MT.audio.ctx.currentTime - w0 > 0.3)) return;
        stop(); big.textContent = '—'; nextLab.textContent = '';
        fb.textContent = '声音没有开始走（浏览器还没让这一页出声，或者 iPad 刚从锁屏回来）：这一遍不算，再点一次“▶ 开始”。';
      }, 700));
      seq.forEach(function (tg, k) {
        var tShow = met.beatTime(k * cfg.every) - spb;           // shown one beat early (提前一拍看下一个和弦)
        timers.push(later(function () { big.textContent = symZh(tg.sym); nextLab.textContent = k + 1 < seq.length ? '下一个：' + symZh(seq[k + 1].sym) : '最后一个'; }, Math.max(0, (tShow - c.currentTime) * 1000)));
      });
      var starts = seq.map(function (tg, k) { return met.beatTime(k * cfg.every); }), tEnd = met.beatTime(seq.length * cfg.every) + 0.3;
      timers.push(later(function () { var st = starts; stop(); reportMetro(st, spb); }, (tEnd - c.currentTime) * 1000));
    };
    // ---- metronome mode: each chord must start within ±tol of its beat (default ±max(90 ms, 1/4 beat)), its notes within 90 ms
    function reportMetro(starts, spb) {
      res.style.display = ''; big.textContent = '—'; nextLab.textContent = '';
      var sc = scoreMetro(useMidi ? evs : null, starts, spb, cfg, seq);
      finish(sc.rows, sc.right);
    }
    // ---- prompt mode: a chord is shown; play it within cfg.limit seconds (MIDI); without MIDI the chords come at a fixed pace
    function startPrompt() {
      if (MT.audio.ensure) MT.audio.ensure();                  // the "嘀" ticks (no MIDI) are sounds on the audio clock
      var k = 0, rows = [], right = 0;
      // 阶段 7 第 2e 批 E67: the time limit runs on the system clock, and so do the MIDI notes (tp: their own time stamps). It used to be
      // the audio clock, which stands still in a suspended AudioContext (headless, a page not clicked yet, an iPad back from the lock
      // screen): the quiz stood on question 1. One clock all through, so nothing jumps when the sound starts or stops: no question
      // skipped, no time counted twice
      function now() { return performance.now() / 1000; }
      var open = false, paused = false;      // E228: a chord on the screen; the run interrupted
      if (useMidi && lim) pz = { pause: function () {
        paused = true; timers.forEach(clearTimeout); timers = [];
        var was = open; if (open) { voidedC++; open = false; }
        big.textContent = '—'; nextLab.textContent = '';
        fb.textContent = (was ? '这一个和弦中途被打断了（切到别的 App、锁屏或来电）：不算对，也不算错。' : '中途被打断了（切到别的 App、锁屏或来电）。') + '回来以后点“继续”，' + (was ? '换一个和弦' : '') + '接着弹。';
        var bc = el('button', 'pn-btn', was ? '▶ 继续（换一个和弦）' : '▶ 继续'); fb.appendChild(bc);
        bc.onclick = function () {
          if (!running || !paused) return; paused = false; fb.textContent = '';
          if (was && targets.length > 1) {      // another chord in its place: not the one seen, nor (when the set allows) its neighbours
            var old = seq[k], cands = targets.filter(function (t) { return t.sym !== old.sym; });
            var bet = cands.filter(function (t) { return (!k || t.sym !== seq[k - 1].sym) && (!seq[k + 1] || t.sym !== seq[k + 1].sym); });
            seq[k] = rnd(bet.length ? bet : cands);
          }
          brkCOn(); timers.push(later(ask, 800));
        };
      } };
      function ask() {
        if (!running || paused) return;
        if (k >= seq.length) { stop(); finish(rows, right); return; }
        open = true;
        var tg = seq[k], T0 = now(), L = lim || 1e9; big.textContent = symZh(tg.sym); nextLab.textContent = '第 ' + (k + 1) + ' 个 / 共 ' + seq.length + ' 个';
        if (!useMidi) {      // no MIDI: a short high tick when each chord appears, so the recording (7z) shows whether it came within the limit
          try {
            if (MT.audio.ensure) MT.audio.ensure();
            var c0 = MT.audio.ctx.currentTime;
            MT.audio.tone(MT.freq(96), c0 + 0.01, 0.05, { vel: 0.3 });                    // "嘀": the chord is shown
            if (lim) MT.audio.tone(MT.freq(84), c0 + 0.01 + lim, 0.04, { vel: 0.14 });   // a soft "嗒": the time limit is up
          } catch (e) { }
          timers.push(later(function () { rows.push({ tg: tg, ok: false, why: '', played: '' }); k++; ask(); }, ((lim || 7) + 1) * 1000)); return;
        }
        var from = evs.length, done = false;
        function check() {
          if (!running || done || paused) return;
          var mine = evs.slice(from).filter(function (e) { return e.tp >= T0 - 0.05; });
          if (mine.length && now() >= mine[0].tp + 0.1) {               // a chord has been struck (wait 100 ms to collect all its notes)
            done = true; var t0 = mine[0].tp, cl = mine.filter(function (e) { return e.tp <= t0 + 0.09; }).map(function (e) { return e.note; });
            var j = judgeChord(cl, tg, cfg), dt = t0 - T0, slow = dt > L;
            var r = { tg: tg, ok: j.ok && !slow, why: slow ? '超时（' + dt.toFixed(1) + ' 秒）' : j.why, played: noteNames(cl, tg, cfg.flat) };
            rows.push(r); if (r.ok) right++; open = false;
            big.textContent = r.ok ? '✓' : '✗'; k++; timers.push(later(ask, 600)); return;
          }
          if (now() - T0 > L + 0.15) { done = true; open = false; rows.push({ tg: tg, ok: false, why: '超时', played: '' }); big.textContent = '✗'; k++; timers.push(later(ask, 600)); return; }
          timers.push(later(check, 30));
        }
        check();
      }
      timers.push(later(ask, 800));
    }
    function finish(rows, right) {
      res.style.display = ''; var n = rows.length;
      // a practice copy (data-mark, no data-pass) warms its item up, with or without MIDI (the self-check list is shown below)
      var mkC = box.getAttribute('data-mark');
      if (!passId && mkC && PN.records && PN.records.markPractice) PN.records.markList(mkC);
      var list = '<table><tr><th>#</th><th>和弦</th>' + (useMidi ? '<th>弹的音</th><th></th>' : '') + '</tr>' + rows.map(function (r, i) {
        return '<tr><td>' + (i + 1) + '</td><td>' + symZh(r.tg.sym) + '</td>' + (useMidi ? '<td>' + (r.played || '—') + '</td><td class="' + (r.ok ? 'pass' : 'fail') + '">' + (r.ok ? '✓' : '✗ ' + r.why) + '</td>' : '') + '</tr>'; }).join('') + '</table>';
      if (useMidi) {
        var ok = cfg.mode === 'prompt' ? (n && right / n >= cfg.acc - 1e-9) : right === n;
        res.innerHTML = '<div class="pn-verdict ' + (ok ? 'pass' : 'fail') + '">' + right + ' / ' + n + ' 个和弦弹对' + (ok ? '：合格' : '：这一遍没有合格') + '</div>' + list +
          (voidedC ? '<div class="pn-note">中途被打断、不算的和弦 ' + voidedC + ' 个（已经换成别的和弦，上面的表里没有它）。</div>' : '');      // E228
        if (passId && PN.records && looser) {
          res.appendChild(el('div', 'pn-note', '这一次选的时限比过关标准（' + cfg.limit + ' 秒）宽：只算练习，不记进过关记录。'));
          if (PN.records.markPractice) PN.records.markPractice(passId, part, false);
        } else if (passId && PN.records) { PN.records.attempt(passId, ok, { right: right, n: n }, { part: part, retest: rtOnly, warms: box.getAttribute('data-mark') }); PN.records.resultBar(res, passId, ok); }
      } else {
        var capOk = !!(qCap && qCap.x && qCap.x.length);      // 7z: the microphone's recording of this run
        res.innerHTML = '<div class="pn-note">没有 MIDI：下面是这一遍出过的全部和弦。' + (capOk ? '点“▶ 回放这一遍”听（每响一声“嘀”就是下一个和弦），' : '这一遍没有录下来（麦克风没有声音），没法回放；连 MIDI 再测，或者检查麦克风以后再测一遍。') + (capOk ? '逐个核对：每个都弹对了（' + (cfg.mode === 'prompt' ? (lim ? '在“嘀”之后、轻轻的“嗒”之前，也就是 ' + lim + ' 秒内' : '不限时') : '在它自己的那一拍落下、三个音一起') + '）吗？' : '') + '</div>' + list;
        if (capOk && PN.player) {      // 7z3 ②: the player (pause, back 5 s, slower where the pitch stays)
          var prow = el('div', 'pn-pbs'); PN.player(prow, { cap: qCap }, { label: '▶ 回放这一遍' });
          res.insertBefore(prow, res.firstChild.nextSibling);
        } else if (capOk && PN.playCap) {
          var prow2 = el('div', 'pn-row'), bpb = el('button', 'pn-btn', '▶ 回放这一遍'); bpb.onclick = function () { PN.playCap(qCap); }; prow2.appendChild(bpb);
          res.insertBefore(prow2, res.firstChild.nextSibling);
        }
        if (!capOk) { if (passId && PN.records && PN.records.markPractice && !looser) PN.records.markPractice(passId, part, rtOnly, false, true); return; }      // nothing to check: counts neither way (as a take that did not count)
        if (looser && passId) {      // practice limit: list only, nothing to grade
          res.appendChild(el('div', 'pn-note', '这一次选的时限比过关标准（' + cfg.limit + ' 秒）宽：只算练习，不记进过关记录。'));
          if (PN.records && PN.records.markPractice) PN.records.markPractice(passId, part, false);
          return;
        }
        var r2 = el('div', 'pn-row'), y = el('button', 'pn-btn ok', '✓ 全部弹对'), n2 = el('button', 'pn-btn', '✗ 有错');
        if (cfg.mode === 'prompt') { var all1 = cfg.acc >= 1 - 1e-9; y.textContent = all1 ? '✓ 全对' : '✓ 弹对的 ≥ ' + Math.round(cfg.acc * 100) + '%'; n2.textContent = all1 ? '✗ 没有全对' : '✗ 不到 ' + Math.round(cfg.acc * 100) + '%'; }      // 第 5 批 E99 ①
        y.onclick = function () { if (passId && PN.records) PN.records.attempt(passId, true, { self: 1 }, { src: 'self', part: part, retest: rtOnly, warms: box.getAttribute('data-mark') }); res.innerHTML = '<div class="pn-verdict pass">已记一次合格（自评）</div>' + list; };
        n2.onclick = function () { if (passId && PN.records) PN.records.attempt(passId, false, { self: 1 }, { src: 'self', part: part, retest: rtOnly, warms: box.getAttribute('data-mark') }); res.innerHTML = '<div class="pn-verdict fail">已记一次没合格</div>' + list; };
        r2.appendChild(y); r2.appendChild(n2); res.appendChild(r2);
      }
    }
  }
  PN._tests = TESTS;      // tests: the question generators of .pn-test
  PN.register('.pn-test', function (box) {
    var kind = box.getAttribute('data-kind'), mk = TESTS[kind];
    if (!mk) throw new Error('unknown pn-test kind ' + kind);
    var cfg = mk(box); cfg.passId = box.getAttribute('data-pass') || '';
    if (box.getAttribute('data-title')) cfg.title = box.getAttribute('data-title');      // 7s E223 (R3 建议 9): the page's own title, as pn-ear (E77) and pn-rec's data-label
    if (box.getAttribute('data-intro')) cfg.intro = box.getAttribute('data-intro');
    if (box.getAttribute('data-kbd') === 'practice') cfg.kbdPractice = true;
    if (box.getAttribute('data-limits')) cfg.limits = box.getAttribute('data-limits').trim().split(/[\s,]+/).map(Number);
    if (box.getAttribute('data-limit-label')) cfg.limitLabel = box.getAttribute('data-limit-label');      // practice copies: what the data-limit step is
    if (box.getAttribute('data-paced') && cfg.inputMode === 'keys') cfg.paced = true;
    if (cfg.custom) return initChordQuiz(box, cfg);
    PN.Quiz(box, cfg);
  });

  // ================================================================ .pn-ear
  var IVN = { m2: ['小二度', 1], M2: ['大二度', 2], m3: ['小三度', 3], M3: ['大三度', 4], P4: ['纯四度', 5], TT: ['三全音', 6], P5: ['纯五度', 7], m6: ['小六度', 8], M6: ['大六度', 9], m7: ['小七度', 10], M7: ['大七度', 11], P8: ['纯八度', 12] };
  var LOOPS = [['I', 'V', 'vi', 'IV'], ['I', 'vi', 'IV', 'V'], ['vi', 'IV', 'I', 'V'], ['IV', 'V', 'iii', 'vi']];
  var PROG8 = '1-5-6-4 1-6-4-5 6-4-1-5 4-5-3-6 4-5-3-6-2-5-1 1-5-6-3-4-1-4-5 2-5-1 1-4-1-5';      // 第 61 课的进行库 (E45)
  function drums(kind, bars, bpm) {
    var spb = 60 / bpm, evs = [];
    for (var b = 0; b < bars; b++) for (var q = 0; q < 4; q++) {
      var t = (b * 4 + q) * spb;
      if (q === 0 || q === 2) evs.push({ t: t, perc: 'kick', vel: 0.9 });
      if (q === 1 || q === 3) evs.push({ t: t, perc: 'snare', vel: 0.75 });
      var sub = kind === 16 ? 4 : 2;
      for (var s = 0; s < sub; s++) evs.push({ t: t + s * spb / sub, perc: 'hat', vel: s === 0 ? 0.6 : 0.4 });
    }
    return evs;
  }
  function accentBeats(beatsPerBar, bars, bpm, eighthUnit) {
    var spb = 60 / bpm * (eighthUnit ? 0.5 : 1), evs = [];
    for (var i = 0; i < beatsPerBar * bars; i++) {
      var p = i % beatsPerBar, strong = p === 0 || (eighthUnit && beatsPerBar === 6 && p === 3);
      evs.push({ t: i * spb, m: strong ? 60 : 67, d: spb * 0.8, vel: strong ? 0.85 : 0.35 });
    }
    return evs;
  }
  var EAR = {
    highlow: function (box) {
      var mn = num(box, 'min', 1), mx = num(box, 'max', 12), ref = str(box, 'ref', '');
      var d = ri(mn, Math.max(mn, mx)) * (Math.random() < 0.5 ? 1 : -1);
      if (ref) { var r = nm(ref); return { play: [{ t: 0, m: r, d: 0.7 }, { t: 0.9, m: r + d, d: 0.8 }], options: ['在 ' + ref.replace('#', '♯') + ' 的左边（更低）', '在 ' + ref.replace('#', '♯') + ' 的右边（更高）'], correct: d > 0 ? 1 : 0, note: '先响的是 ' + ref.replace('#', '♯') + '。' }; }
      var a = ri(48, 79), b = a + d; return { play: [{ t: 0, m: a, d: 0.7 }, { t: 0.9, m: b, d: 0.7 }], options: ['第一个高', '第二个高'], correct: d > 0 ? 1 : 0 };
    },
    direction: function () { var up = Math.random() < 0.5, s = ri(55, 70), ev = [], m = s; for (var i = 0; i < 4; i++) { ev.push({ t: i * 0.5, m: m, d: 0.45 }); m += (up ? 1 : -1) * rnd([1, 2, 2, 3]); } return { play: ev, options: ['往上走', '往下走'], correct: up ? 0 : 1 }; },
    stepskip: function () { var skip = Math.random() < 0.5, a = ri(57, 70), d = (skip ? ri(3, 7) : ri(1, 2)) * (Math.random() < 0.5 ? 1 : -1); return { play: [{ t: 0, m: a, d: 0.6 }, { t: 0.7, m: a + d, d: 0.6 }], options: ['级进', '跳进'], correct: skip ? 1 : 0 }; },
    meter23: function () { var three = Math.random() < 0.5; return { play: accentBeats(three ? 3 : 2, 4, 110), options: ['二拍子', '三拍子'], correct: three ? 1 : 0 }; },
    bass15: function () { var k = rnd([0, 7, 5, 2]), five = Math.random() < 0.5, intro = chordAt(0, chord(60 + k, 'maj'), 1.2, 0.45); intro.push({ t: 0, m: 48 + k, d: 1.2, vel: 0.5 }); intro.push({ t: 1.5, m: 36 + k + (five ? 7 : 0), d: 1.2, vel: 0.7 }); return { play: intro, options: ['1（主音）', '5（属音）'], correct: five ? 1 : 0 }; },
    solfa: function (box) {
      var set = str(box, 'set', '1-5'), top = Math.min(8, +set.split('-')[1] || 5), k = rnd([0, 7, 5, 2]), d = ri(1, top);
      // one octave for the whole scale: do = the I chord's root of the cadence (C4 D4 F4 G4), so 1 … 高音 1 is C4–C5 … G4–G5
      // (folding single notes down an octave put G major's 8 on G4 = 1 and its 7 below do)
      var ev = cadenceIntro(k), m = 60 + k + (d === 8 ? 12 : MAJ[d - 1]);
      ev.push({ t: 4.6, m: m, d: 1 });
      var labs = []; for (var i = 1; i <= top; i++) labs.push(i === 8 ? '高音 1' : String(i));
      return { play: ev, options: labs, correct: d - 1 };
    },
    triad: function () { var mi = Math.random() < 0.5, r = ri(55, 67), ns = chord(r, mi ? 'min' : 'maj'); var ev = ns.map(function (m, i) { return { t: i * 0.45, m: m, d: 0.4 }; }).concat(chordAt(1.5, ns, 1.2, 0.5)); return { play: ev, options: ['大三和弦（明亮）', '小三和弦（暗淡）'], correct: mi ? 1 : 0 }; },
    change: function () { var k = rnd([0, 7, 5]), same = Math.random() < 0.4, a = rnd(['I', 'IV', 'V', 'vi']), b = same ? a : rnd(['I', 'IV', 'V', 'vi'].filter(function (x) { return x !== a; })); return { play: prog(k, [a, a, b, b], 100, 2), options: ['中间换了和弦', '一直没换'], correct: same ? 1 : 0 }; },
    // when does the chord change? one count-in bar, then 2 bars with a chord on every beat; the change (if any) is on beat 1 or 3
    changewhen: function () {
      var k = rnd([0, 7, 5]), pool = ['I', 'IV', 'V', 'vi'], a = rnd(pool), b = rnd(pool.filter(function (x) { return x !== a; })), at = rnd([2, 4, 6, -1]);
      var list = []; for (var i = 0; i < 8; i++) list.push(at >= 0 && i >= at ? b : a);
      var spb = 60 / 90, ev = []; for (var c = 0; c < 4; c++) ev.push({ t: c * spb, perc: c ? 'click' : 'accent', vel: 0.6 });
      prog(k, list, 90, 1).forEach(function (e) { var e2 = {}; for (var kk in e) e2[kk] = e[kk]; e2.t += 4 * spb; ev.push(e2); });
      return { play: ev, options: ['第 1 小节第 3 拍', '第 2 小节第 1 拍', '第 2 小节第 3 拍', '一直没换'], correct: at === 2 ? 0 : at === 4 ? 1 : at === 6 ? 2 : 3,
        note: '先响一小节预备拍（4 下），接着两小节、每拍弹一下和弦。跟着数“1 2 3 4 | 1 2 3 4”。' };
    },
    loops: function () { var i = ri(0, 3), k = rnd([0, 7, 5, 2]); return { play: prog(k, LOOPS[i].concat(LOOPS[i]), 110, 2), options: LOOPS.map(function (l) { return l.join('–'); }), correct: i }; },
    /* 阶段 7 第 2b 批 E45: 进行库听辨 — data-set: the progressions in numbers (default the 8 of 第 61 课), data-keys (default the nine
       keys). Every one is played as 8 chords, two beats each, so the length tells nothing: a four-chord one twice, 2-5-1 as
       2-5-1-1 twice, 4-5-3-6-2-5-1 with a last 1, the canon as it is; longer ones are cut to 8. The bass, then the chord */
    prog: function (box) {
      var set = str(box, 'set', PROG8).split(/\s+/).filter(function (x) { return /^[1-6](-[1-6])+$/.test(x); }); if (!set.length) set = PROG8.split(' ');
      var keys = str(box, 'keys', 'C G D A E F Bb Eb Ab').split(/\s+/).map(keyNorm).filter(function (x) { return KEYPC[x] !== undefined; }); if (!keys.length) keys = ['C'];
      var i = ri(0, set.length - 1), k = KEYPC[rnd(keys)], R = ['I', 'ii', 'iii', 'IV', 'V', 'vi'];
      var deg = set[i].split('-').map(function (x) { return R[+x - 1]; }), list = deg.slice();
      if (list.length <= 4) { while (list.length < 4) list.push(list[list.length - 1]); list = list.concat(list); }
      while (list.length < 8) list.push(list[list.length - 1]);
      return { play: prog(k, list.slice(0, 8), 100, 2), options: set.map(function (x) { return x === '1-5-6-3-4-1-4-5' ? '卡农进行（1–5–6–3–4–1–4–5）' : x.replace(/-/g, '–'); }), correct: i };
    },
    inv: function () { var invd = Math.random() < 0.5, r = ri(55, 62), ns = chord(r, rnd(['maj', 'min']), invd ? ri(1, 2) : 0); return { play: chordAt(0, ns.map(function (m) { return m - 12; }), 1.6, 0.55), options: ['原位（根音在最低）', '转位'], correct: invd ? 1 : 0 }; },
    interval: function (box) {
      var set = str(box, 'set', 'm2 M2 m3 M3').split(/\s+/), k = rnd(set), a = ri(55, 67), harm = str(box, 'harm', '0') === '1';
      var b = a + IVN[k][1]; return { play: harm ? [{ t: 0, m: a, d: 1.2 }, { t: 0, m: b, d: 1.2 }] : [{ t: 0, m: a, d: 0.7 }, { t: 0.8, m: b, d: 0.9 }], options: set.map(function (x) { return IVN[x][0]; }), correct: set.indexOf(k) };
    },
    // 大调还是小调: one of eight short melodies (each with the 3rd, most with the 6th, all ending on 1; minor = natural minor), and only
    // half of them followed by the tonic chord — not one fixed tune whose second note gives the answer away (阶段 4 R2A 存疑 2)
    mode: function () {
      var mi = Math.random() < 0.5, t = ri(57, 65), sc = mi ? [0, 2, 3, 5, 7, 8, 10, 12] : [0, 2, 4, 5, 7, 9, 11, 12];
      var SH = [[0, 2, 4, 3, 1, 2, 0], [4, 3, 2, 1, 0, 1, 2, 0], [0, 1, 2, 3, 4, 3, 2, 1, 0], [2, 1, 0, 1, 2, 2, 2, 1, 0], [4, 5, 4, 3, 2, 1, 0], [0, 4, 5, 4, 2, 1, 0], [7, 6, 5, 4, 3, 2, 1, 0], [0, 2, 1, 3, 2, 1, 0]];
      var shp = rnd(SH), dt = 0.34 + Math.random() * 0.08;
      var ev = shp.map(function (i, j) { return { t: j * dt, m: t + sc[i], d: dt * 0.95 }; });
      if (Math.random() < 0.5) ev = ev.concat(chordAt(shp.length * dt + 0.15, chord(t - 12, mi ? 'min' : 'maj'), 1.2, 0.5));
      return { play: ev, options: ['大调', '小调'], correct: mi ? 1 : 0 };
    },
    dyn: function () { var i = ri(0, 2), v = [0.22, 0.5, 0.92][i], phrase = function (t0, vel) { return [60, 62, 64, 65, 67].map(function (m, j) { return { t: t0 + j * 0.35, m: m, d: 0.33, vel: vel }; }); }; return { play: phrase(0, 0.5).concat(phrase(2.3, v)), options: ['p（弱）', 'mf（中强）', 'f（强）'], correct: i, note: '先放一遍 mf 作参照，再放题目。' }; },
    // data-variant="3" (第 34 课起): 连奏 / 非连奏 / 断奏 — each note sounds 105 % / 75–85 % / 25–40 % of the time to the next one,
    // at a random speed (eighths at ♩=60–96), so the length of the silence has to be heard (阶段 4 审稿); default: 连奏 or 断奏
    artic: function (box) {
      if (box && box.getAttribute('data-variant') === '3') {
        var k3 = ri(0, 2), step = 60 / ri(60, 96) / 2, fr = k3 === 0 ? 1.05 : k3 === 1 ? 0.75 + Math.random() * 0.1 : 0.25 + Math.random() * 0.15;
        return { play: [60, 62, 64, 65, 67, 65, 64, 62].map(function (m, j) { return { t: j * step, m: m, d: step * fr }; }), options: ['连奏', '非连奏（落—放）', '断奏'], correct: k3 };
      }
      var st = Math.random() < 0.5; return { play: [60, 62, 64, 65, 67, 65, 64, 62].map(function (m, j) { return { t: j * 0.4, m: m, d: st ? 0.12 : 0.42 }; }), options: ['连奏', '断奏'], correct: st ? 1 : 0 };
    },
    // data-variant="4": clean / lifted too early (a gap before each new chord) / changed too late (the old chord blurs into the
    // new one) / never changed; default: clean or never changed. The gap / overlap is 0.45 s; data-fine="1" (阶段 3 审稿):
    // 0.15–0.25 s, near the 30–200 ms the MIDI check allows — the level to pass before judging the pedal by ear
    pedal: function (box) {
      var four = !!(box && box.getAttribute('data-variant') === '4'), kind = four ? ri(0, 3) : (Math.random() < 0.5 ? 3 : 0), ev = [];
      var er = box && box.getAttribute('data-fine') === '1' ? 0.15 + Math.random() * 0.1 : 0.45;
      [['I', 0], ['IV', 1.6], ['V', 3.2], ['I', 4.8]].forEach(function (x, k) {
        var d = DEG[x[0]], dur = kind === 3 ? 6.4 - x[1] : kind === 1 ? 1.6 - er : kind === 2 ? 1.6 + er : 1.55;
        if (k === 3) dur = kind === 3 ? 1.6 : 1.55;
        chord(60 + d[0] > 67 ? 48 + d[0] : 60 + d[0], d[1]).concat([48 + d[0] - 12]).forEach(function (m) { ev.push({ t: x[1], m: m, d: dur, vel: 0.5 }); });
      });
      if (!four) return { play: ev, options: ['换得干净', '糊了（没换踏板）'], correct: kind === 3 ? 1 : 0 };
      return { play: ev, options: ['换得干净', '抬早了（换和弦前声音断了一下）', '换晚了（新和弦开头糊了一下）', '一直没换（越来越糊）'], correct: kind };
    },
    basstype: function () { var i = ri(0, 2), k = 48, ev = [], spb = 0.5; [0, 0, 5, 5, 7, 7, 0, 0].forEach(function (d, b) { var t = b * spb * 2, r = k - 12 + d; if (i === 0) ev.push({ t: t, m: r, d: spb * 1.9 }); else if (i === 1) { ev.push({ t: t, m: r, d: spb * 1.9 }); ev.push({ t: t, m: r + 12, d: spb * 1.9 }); } else { ev.push({ t: t, m: r, d: spb * 0.9 }); ev.push({ t: t + spb, m: r + 7, d: spb * 0.9 }); } ev = ev.concat(chordAt(t, chord(60 + d > 67 ? 48 + d : 60 + d, 'maj'), spb * 1.9, 0.35)); }); return { play: ev, options: ['单音根音', '八度', '根音与五音交替'], correct: i }; },
    sus: function () { var s = Math.random() < 0.5, r = ri(55, 64), q = s ? rnd(['sus4', 'sus2']) : 'maj'; return { play: chordAt(0, chord(r, q), 1.6, 0.5), options: ['挂留和弦', '大三和弦'], correct: s ? 0 : 1 }; },
    seventh: function () { var qs = ['maj7', 'm7', '7'], i = ri(0, 2), r = ri(53, 60); return { play: chordAt(0, chord(r, qs[i]), 1.8, 0.5), options: ['maj7（大七）', 'm7（小七）', '7（属七）'], correct: i }; },
    /* 阶段 7 第 2b 批 E49 (W19): four chords every time, in C, G or F; the first two drawn for every kind alike (so the second chord
       tells nothing: the half cadence was I–I–IV–V), the ending is the answer — auth … V I, half … (IV ii I) V, plagal … IV I, minoriv
       … IV iv I; a last I has the tonic on top (the page's 完满终止) */
    cadence: function (box) {
      var set = str(box, 'set', 'auth half plagal').split(/\s+/), k = rnd([0, 7, 5]), c = rnd(set);
      var L = { auth: '完满终止 V–I', half: '半终止（停在 V）', plagal: '变格终止 IV–I', minoriv: '小四级 IV–iv–I' };
      var a = rnd(['I', 'I', 'vi']), b = c === 'minoriv' ? 'IV' : rnd(['IV', 'ii', 'vi', 'IV'].filter(function (x) { return x !== a; }));
      var tail = c === 'auth' ? ['V', 'I'] : c === 'half' ? [rnd(['IV', 'ii', 'I'].filter(function (x) { return x !== b; })), 'V'] : c === 'plagal' ? ['IV', 'I'] : ['iv', 'I'];
      if (c === 'plagal' && b === 'IV') b = rnd(['ii', 'vi'].filter(function (x) { return x !== a; }));      // not IV twice
      return { play: prog(k, [a, b].concat(tail), 90, 2, true), options: set.map(function (x) { return L[x]; }), correct: set.indexOf(c) };
    },
    // 8 beat 还是 16 beat (第 51 课; 阶段 6 E7): two bars of the band's own grooves — 流行 8 beat / 摇滚八分 against 流行 16 beat — with
    // bass and chords, in a random key, progression and tempo (♩=76–100): the hi-hat's eighths or sixteenths and the sixteenth
    // syncopations of kick, bass and chords have to be heard (it used to be the drums alone at ♩=92, only the hi-hat differing)
    groove: function () {
      var s16 = Math.random() < 0.5, k = rnd([0, 7, 5, 2]), bpm = ri(76, 100);
      var P = rnd([['I', 'V'], ['vi', 'IV'], ['I', 'vi'], ['IV', 'V'], ['I', 'IV'], ['vi', 'V']]);
      var ev = PN.bandEvents ? PN.bandEvents({ style: s16 ? 'pop16' : rnd(['pop8', 'rock8']), prog: P.join(' '), keyPc: k, bpm: bpm, bars: 2 }) : drums(s16 ? 16 : 8, 2, 92);
      return { play: ev, options: ['8 beat', '16 beat'], correct: s16 ? 1 : 0 };
    },
    // 拍号 (第 52 课起; 阶段 6 E7): every question is 24 eighth notes at the same random pulse (♪ = 168–216), so neither its length
    // (2/4 used to be 8 clicks, 6/8 24) nor its speed (3/4 and 6/8 differed only in the click rate) gives the answer. The meter
    // shows only in how the music groups the eighths: a broken chord that repeats its shape every beat — two eighths in 2/4 3/4 4/4
    // (1-5, 8-5, 10-5 …), three in 6/8 12/8 (1-5-8, 10-8-5) — the bass on beat 1 of every bar (and the fifth on 4/4's beat 3,
    // 6/8's second beat, 12/8's third), one chord a bar, the beats louder than the eighths between them and beat 1 louder again.
    // data-set="3/4 4/4 6/8" (default "2/4 3/4 4/4 6/8"; "12/8" can be added)
    meter: function (box) {
      var MS = { '2/4': [2, 2], '3/4': [3, 2], '4/4': [4, 2], '6/8': [2, 3], '12/8': [4, 3] };      // beats a bar, eighths a beat
      var set = str(box, 'set', '2/4 3/4 4/4 6/8').split(/\s+/).filter(function (x) { return MS[x]; });
      if (set.length < 2) set = ['2/4', '3/4', '4/4', '6/8'];
      var i = ri(0, set.length - 1), M = MS[set[i]], beats = M[0], per = M[1], barE = beats * per, e8 = 60 / ri(168, 216), k = rnd([0, 7, 5, 2]);
      var PR = rnd([['I', 'IV', 'V', 'I'], ['I', 'vi', 'IV', 'V'], ['I', 'V', 'vi', 'IV'], ['vi', 'IV', 'I', 'V']]), ev = [];
      var VEL = [0.33, 0.47, 0.56, 0.68];      // an eighth between beats · a beat · the secondary strong beat · beat 1
      for (var n = 0; n < 24; n++) {
        var bar = Math.floor(n / barE), inBar = n % barE, beat = Math.floor(inBar / per), sub = inBar % per;
        var dg = DEG[PR[bar % PR.length]], root = 36 + k + dg[0]; if (root > 47) root -= 12;
        var q = Q[dg[1]], T = [root + 12, root + 12 + q[2], root + 24, root + 24 + q[1]];      // 1, 5, 8, 10 above the bass
        var lvl = sub ? 0 : (beat === 0 ? 3 : ((beats === 4 && beat === 2) || (beats === 2 && per === 3 && beat === 1) ? 2 : 1));
        var fig = per === 2 ? [[null, T[1]], [T[2], T[1]], [T[3], T[1]], [T[2], T[1]]][beat] : (beat % 2 ? [T[3], T[2], T[1]] : [beat ? T[0] : null, T[1], T[2]]);
        var m = fig[sub], t = n * e8;
        if (lvl === 3) ev.push({ t: t, m: root, d: e8 * barE * 0.95, vel: 0.62 });
        if (lvl === 2) { var f5 = root + q[2]; if (f5 > 47) f5 -= 12; ev.push({ t: t, m: f5, d: e8 * per * 0.95, vel: 0.5 }); }
        if (m !== null) ev.push({ t: t, m: m, d: e8 * 1.5, vel: VEL[lvl] });
      }
      return { play: ev, options: set.slice(), correct: i, note: '听这一段怎样把八分音符分组：两个一组还是三个一组，几组一小节（低音在每小节的第一下）。' };
    },
    // 三连音还是平均的八分音符: four beats at a random tempo (♩=60–96) in a random key (it used to be ♩=100 on C and G every time)
    triplet: function () {
      var tr = Math.random() < 0.5, ev = [], spb = 60 / ri(60, 96), r = 60 + rnd([0, 7, 5, 2]); if (r > 64) r -= 12;
      for (var b = 0; b < 4; b++) { var nn = tr ? 3 : 2; for (var j = 0; j < nn; j++) ev.push({ t: b * spb + j * spb / nn, m: j ? r + 7 : r, d: spb / nn * 0.8, vel: j ? 0.4 : 0.7 }); }
      return { play: ev, options: ['三连音', '平均的八分音符'], correct: tr ? 0 : 1 };
    },
    /* 阶段 7 第 3 批 E40 (第 65 课 ★): four chords, ♩ random (72–104), C G or F major; the 3rd is a secondary dominant (A7 E7 D7 in C)
       and the 4th its target — which degree does it resolve to (data-set "ii vi V")? The first two are I and one of IV vi ii, the same
       for every answer. data-mode="yesno" (the basic practice): a secondary dominant or not — the other 3rd chord is a major chord of
       the key (IV, V or I) and the secondary dominant a plain major triad, so "major or minor" and "has a seventh" tell nothing. */
    /* 7m E149 (N3 的 passing; 第 72 课三线“耳朵”): four chords in C, F or G major (data-keys), two beats each, the tempo every question
       60–92: is there a passing chord, and which — 减七经过 (I–♯I°7–ii, ii–♯ii°7–I/3, IV–♯IV°7–I/5; or the triad ♯I° …: the bass a semitone
       up), 半音经过 (增三: I–I+–vi, I–I+–IV, ii–V–V+–I: an inner voice a semitone up), or none (lines of the key's own chords, some of
       them with the same stepwise bass: I–ii–I/3–IV, IV–V–I/5 …). The bass where the chord has it (slash), the right hand four notes
       each time, nearest to the chord before: the register and the thickness tell nothing */
    /* 7n E149 (N3 的 swing; 第 73 课三线“耳朵”，第 74 课起轮进来): a 2-bar melody in 4/4 played swung (2:1, the off-beat note 2/3 of the
       way through the beat), in even eighths (1:1) or dotted (3:1) — which? A bar of count-in clicks, then soft clicks on every beat; the
       key (C G D F B♭ A) and the tempo (♩=76–120) at random each question, the same rhythm templates (three to five pairs of eighths), the
       same velocities and the notes sounding 90 % of the time to the next one, whatever the answer: only where the off-beat notes fall
       tells */
    swing: function (box) {
      var KS = ['C', 'G', 'D', 'F', 'Bb', 'A'], kn = rnd(KS), tonic = KEYPC[kn], bpm = ri(76, 120), spb = 60 / bpm;
      var BAR1 = [[1, 1, 1, 1, 1, 1, 2], [1, 1, 2, 1, 1, 2], [2, 1, 1, 1, 1, 2], [1, 1, 1, 1, 2, 2], [1, 1, 1, 1, 1, 1, 1, 1]], BAR2 = [[1, 1, 1, 1, 4], [1, 1, 2, 4], [1, 1, 1, 1, 2, 2], [2, 1, 1, 4]];
      var cat = rnd(['swing', 'even', 'dotted']), frac = { swing: 2 / 3, even: 1 / 2, dotted: 3 / 4 }[cat];
      var rhythm = rnd(BAR1).concat(rnd(BAR2)), base = 60 + tonic; if (base > 65) base -= 12;      // the tonic from F3 to F4: the line up to about a tenth above
      var deg = rnd([0, 2, 4]), pos = 0, ev = [], at = function (e8) { var b = Math.floor(e8 / 2 + 1e-9), off = e8 - 2 * b; return (b + (off > 0.5 ? frac : 0)) * spb; };
      for (var c = 0; c < 4; c++) ev.push({ t: c * spb, perc: c ? 'click' : 'accent', vel: 0.6 });
      var lead = 4 * spb, n = rhythm.length;
      rhythm.forEach(function (len, i) {
        if (i > 0) { var r = Math.random(), st = r < 0.65 ? 1 : r < 0.9 ? 2 : 3; deg += Math.random() < 0.5 ? st : -st; if (deg < -2) deg = -2 + (Math.random() < 0.5 ? 1 : 0); if (deg > 9) deg = 8; }
        if (i === n - 1) deg = rnd([0, 2, 4, 7]);
        var oct = Math.floor(deg / 7), m = base + 12 * oct + MAJ[((deg % 7) + 7) % 7];
        var t = at(pos), t2 = at(pos + len), vel = 0.5 + Math.random() * 0.1;
        ev.push({ t: lead + t, m: m, d: Math.max(0.06, (t2 - t) * 0.9), vel: vel });
        pos += len;
      });
      for (var b = 0; b < 8; b++) ev.push({ t: lead + b * spb, perc: 'click', vel: 0.3 });
      var opts = ['摇摆八分（长—短，约 2:1）', '平均八分（一样长）', '附点（长—很短，约 3:1）'], ci = { swing: 0, even: 1, dotted: 2 }[cat];
      return { play: ev, options: opts, correct: ci,
        why: KEYZH[kn] + ' 大调，♩=' + bpm + '：' + (cat === 'swing' ? '摇摆八分——每拍的两个音，前一个占三分之二拍，后一个占三分之一拍（长—短，像三连音的前两个连起来再加一个）' :
          cat === 'even' ? '平均八分——每拍的两个音一样长，后一个正好在半拍上' : '附点——前一个占四分之三拍，后一个只有四分之一拍，紧贴着下一拍（比摇摆更“跳”）') + '。' };
    },
    passing: function (box) {
      var KP = { C: 0, F: 5, G: 7 }, ks = str(box, 'keys', 'C F G').split(/\s+/).filter(function (x) { return KP[x] !== undefined; }); if (!ks.length) ks = ['C'];
      var kn = rnd(ks), tonic = KP[kn], kl = hKeyLetters(kn), bpm = ri(60, 92), spb = 60 / bpm;
      var T = { dim: [['I', '#I°7', 'ii', 'V'], ['ii', '#ii°7', 'I/3', 'IV'], ['IV', '#IV°7', 'I/5', 'V'], ['I', '#I°', 'ii', 'V'], ['ii', '#ii°', 'I/3', 'IV'], ['IV', '#IV°', 'I/5', 'V']],
        aug: [['I', 'I+', 'vi', 'IV'], ['I', 'I+', 'IV', 'V'], ['ii', 'V', 'V+', 'I']],
        none: [['I', 'vi', 'ii', 'V'], ['I', 'ii', 'I/3', 'IV'], ['IV', 'V', 'I/5', 'V'], ['ii', 'IV', 'I/3', 'IV'], ['I', 'iii', 'vi', 'IV'], ['ii', 'V', 'iii', 'I']] };
      var cat = rnd(['none', 'dim', 'aug']), line = rnd(T[cat]), ev = [], prevB = null, prevR = null;
      line.forEach(function (t, i) {
        var bp = hBassPc(t, tonic), b = 36 + bp; if (prevB !== null) { while (b - prevB > 6) b -= 12; while (prevB - b > 6) b += 12; } else if (b < 41) b += 12;
        var pcs = hPcs(t, tonic).filter(function (q, j, a) { return a.indexOf(q) === j; }), cands = [];
        if (pcs.length === 3) pcs = pcs.concat([(tonic + hx(t)[0]) % 12]);      // four notes every time (a triad: its root doubled)
        for (var lo = 55; lo <= 66; lo++) {      // every close voicing with its lowest note at lo
          if (pcs.indexOf(((lo % 12) + 12) % 12) < 0) continue;
          var v = [lo], m = lo, left = pcs.slice(); left.splice(left.indexOf(((lo % 12) + 12) % 12), 1);
          while (left.length) { m++; var q = ((m % 12) + 12) % 12, ix = left.indexOf(q); if (ix >= 0) { v.push(m); left.splice(ix, 1); } }
          if (v[v.length - 1] <= 79) cands.push(v);
        }
        var rh = cands[0];
        if (prevR) cands.forEach(function (v) { var dv = function (x) { return x.reduce(function (s0, n, j) { return s0 + Math.abs(n - prevR[j]); }, 0); }; if (dv(v) < dv(rh)) rh = v; });
        else rh = cands.filter(function (v) { return v[0] >= 57 && v[0] <= 62; })[0] || cands[0];
        ev.push({ t: i * 2 * spb, m: b, d: 2 * spb * 0.95, vel: 0.5 });
        rh.forEach(function (m2) { ev.push({ t: i * 2 * spb, m: m2, d: 2 * spb * 0.95, vel: 0.4 }); });
        prevB = b; prevR = rh;
      });
      var names = line.map(function (t) { return hName(t, kl); }).join(' – '), at = line.map(function (t) { return RHT[t] ? RHT[t][3] : ''; }).indexOf(cat === 'none' ? 'x' : cat), pass = at >= 0 ? hName(line[at], kl) : '';
      return { play: ev, options: ['没有经过和弦', '减七经过', '半音经过（增三）'], correct: cat === 'none' ? 0 : cat === 'dim' ? 1 : 2,
        why: KEYZH[kn] + ' 大调：' + names + (cat === 'none' ? '，都是调里的和弦' : cat === 'dim' ? '，第 ' + (at + 1) + ' 个 ' + pass + ' 是减七经过（低音一个半音一个半音往上走）' : '，第 ' + (at + 1) + ' 个 ' + pass + ' 是增三的半音经过（里面一个音往上走半音，低音不动）') };
    },
    secdom: function (box) {
      var k = rnd([0, 7, 5]), bpm = ri(72, 104), b = rnd(['IV', 'vi', 'ii']), kn = { 0: 'C', 7: 'G', 5: 'F' }[k], kl = hKeyLetters(kn);
      var nmT = function (t) { return hName(t, kl); };
      if (str(box, 'mode', '') === 'yesno') {
        var has = Math.random() < 0.5, x = rnd(['ii', 'vi', 'V']), sec = { ii: 'V/ii', vi: 'V/vi', V: 'V/V' }[x];
        var dia = rnd({ ii: ['IV', 'I'], vi: ['V', 'I', 'IV'], V: ['IV', 'I'] }[x].filter(function (c) { return c !== b; }));
        var triad = nmT(sec).replace('7', '');
        return { play: prog(k, ['I', b, has ? sec + '3' : dia, x], bpm, 2), options: ['有副属和弦', '没有副属和弦'], correct: has ? 0 : 1,
          why: KEYZH[kn] + ' 大调：' + (has ? '第 3 个和弦 ' + triad + ' 是 ' + nmT(x) + ' 的副属和弦' : '第 3 个和弦 ' + nmT(dia) + ' 是调内的和弦') + '（' + ['I', b, has ? triad : dia, x].map(function (c) { return c === triad ? triad : nmT(c); }).join(' – ') + '）' };
      }
      var set = str(box, 'set', 'ii vi V').split(/\s+/).filter(function (t) { return ['ii', 'vi', 'V'].indexOf(t) >= 0; }); if (set.length < 2) set = ['ii', 'vi', 'V'];
      var tg = rnd(set), sd = { ii: 'V/ii', vi: 'V/vi', V: 'V/V' }[tg], L = { ii: '解决到 ii（2m）', vi: '解决到 vi（6m）', V: '解决到 V（5）' };
      // 第 7 批 E157 (R2-甲 建议 1: “比开头低就是 vi” 能对 89%): the last chord an octave down, the same or an octave up at random (as the
      // range allows: the bass from G1, the top to E6), so its height says nothing about which one it is; the whole line sometimes an octave up
      var evS = prog(k, ['I', b, sd, tg], bpm, 2), t4 = 3 * 2 * 60 / bpm - 1e-6, shA = rnd([0, 12]);
      var lastM = evS.filter(function (e) { return e.m !== undefined && e.t >= t4; }).map(function (e) { return e.m; });
      var lo4 = Math.min.apply(null, lastM), hi4 = Math.max.apply(null, lastM);
      var c4 = [-12, 0, 12].filter(function (x) { return lo4 + shA + x >= 31 && hi4 + shA + x <= 88; }), sh4 = c4.length ? rnd(c4) : 0;      // the bass from G1, the top to E6
      evS.forEach(function (e) { if (e.m === undefined) return; e.m += shA + (e.t >= t4 ? sh4 : 0); });
      return { play: evS, options: set.map(function (t) { return L[t]; }), correct: set.indexOf(tg),
        why: KEYZH[kn] + ' 大调：' + ['I', b, sd, tg].map(nmT).join(' – ') + '，' + nmT(sd) + ' 是 ' + nmT(tg) + ' 的副属和弦' };
    },
    /* 阶段 7 第 3 批 E45 和弦性质混合 (毕业 H ②): data-set "maj min 7 maj7 m7 sus4 sus2" (default; dim aug also), a random root (F3–D4),
       the chord broken upwards, then held together. A triad gets its root on top too: four notes like a seventh chord, so the
       number of notes tells nothing. */
    /* 阶段 7 第 4 批 E27 (第 66 课 ★“书内 10 段录音找主音和调”，第 59、60 课三线耳朵): an original stretch of band + melody, 4 or 8 bars
       (data-bars), in a key drawn from data-keys (major keys and minor keys: "C G D F A E Bb Eb Ab Am Em Dm"); it starts and ends on
       the tonic chord, the last phrase closes V–I (minor: V–i, V a major triad with the raised 7th) and the melody ends on the tonic.
       Answer in two steps, in any order: the tonic on the piano (any octave; MIDI, microphone or the screen keyboard), and 大调 / 小调.
       Both right = this one right. */
    key: function (box) {
      var KP = { C: 0, 'C#': 1, Db: 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
      var keys = str(box, 'keys', 'C G D F A E Bb Eb Ab Am Em Dm').replace(/♭/g, 'b').replace(/♯/g, '#').split(/\s+/).filter(function (k) { return KP[k.replace(/m$/, '')] !== undefined; });
      if (!keys.length) keys = ['C'];
      var k = rnd(keys), minor = /m$/.test(k), pc = KP[k.replace(/m$/, '')], bars = num(box, 'bars', 4) >= 8 ? 8 : 4;
      var flat = minor ? [2, 7, 0, 5].indexOf(pc) >= 0 : [5, 10, 3, 8, 1, 6].indexOf(pc) >= 0;      // d g c f minor / F B♭ E♭ A♭ D♭ G♭ major
      var NM = flat ? ['C', '♭D', 'D', '♭E', 'E', 'F', '♭G', 'G', '♭A', 'A', '♭B', 'B'] : ['C', '♯C', 'D', '♯D', 'E', 'F', '♯F', 'G', '♯G', 'A', '♯A', 'B'];
      var rootT = k.replace(/m$/, ''), LET = 'CDEFGAB', NAT = [0, 2, 4, 5, 7, 9, 11];
      NM[pc] = (rootT[1] === '#' ? '♯' : rootT[1] === 'b' ? '♭' : '') + rootT[0];      // the tonic as the key is written (F♯, not G♭)
      var li = (LET.indexOf(rootT[0]) + 6) % 7, la = ((pc + 11 - NAT[li]) % 12 + 12) % 12, ltName = (la === 1 ? '♯' : la === 11 ? '♭' : la === 2 ? '𝄪' : '') + LET[li];      // the leading tone on the letter below (d 小调 ♯C, not ♭D)
      var kname = minor ? NM[pc].replace(/[A-G]/, function (x) { return x.toLowerCase(); }) + ' 小调' : NM[pc] + ' 大调';
      var P4 = minor ? [['i', 'iv', 'V', 'i'], ['i', 'VI', 'V', 'i'], ['i', 'iv', 'V7', 'i'], ['i', 'VI', 'V7', 'i']] : [['I', 'IV', 'V', 'I'], ['I', 'vi', 'V', 'I'], ['I', 'ii', 'V', 'I'], ['I', 'IV', 'V7', 'I']];
      var P8 = minor ? [['i', 'VI', 'iv', 'V', 'i', 'iv', 'V', 'i'], ['i', 'iv', 'VII', 'III', 'VI', 'iv', 'V', 'i'], ['i', 'III', 'iv', 'V', 'VI', 'iv', 'V7', 'i']]
        : [['I', 'vi', 'IV', 'V', 'I', 'IV', 'V', 'I'], ['I', 'V', 'vi', 'IV', 'I', 'ii', 'V', 'I'], ['I', 'IV', 'I', 'V', 'vi', 'IV', 'V7', 'I']];
      var prog = rnd(bars === 8 ? P8 : P4);
      var styles = minor ? ['ballad', 'pop8', 'waltz'] : ['pop8', 'ballad', 'rock8', 'waltz'], style = rnd(styles), meter = style === 'waltz' ? '3/4' : '4/4';
      var bpm = style === 'ballad' ? ri(68, 80) : ri(80, 100), spq = 60 / bpm, B = PN.barInfo(meter).bar;
      // the melody: chord tones on the strong beats, steps between; minor: the 7th raised in the bars of V
      var CH = minor ? { i: [0, 3, 7], iv: [5, 8, 0], V: [7, 11, 2], V7: [7, 11, 2, 5], VI: [8, 0, 3], III: [3, 7, 10], VII: [10, 2, 5] }
        : { I: [0, 4, 7], ii: [2, 5, 9], IV: [5, 9, 0], V: [7, 11, 2], V7: [7, 11, 2, 5], vi: [9, 0, 4] };
      var top = 67 + pc; while (top > 68) top -= 12;      // the 5th below the tonic (A3–G♯4; the tonic D4–C♯5)
      /* 第 7 批 E158 (R2-甲 建议 2): data-ends="mixed" (the practice copies first) — about a third of the stretches end with the melody on
         the 3rd or the 5th of the tonic chord, the bass still on the tonic: the last melody note alone does not give the tonic away */
      var endOff = box.getAttribute('data-ends') === 'mixed' && Math.random() < 1 / 3 ? rnd([minor ? 3 : 4, 7]) : 0;
      var mel = [], i = null, strong = B === 4 ? [0, 2] : [0];
      prog.forEach(function (deg, b) {
        var sc = minor ? [0, 2, 3, 5, 7, 8, /^V/.test(deg) ? 11 : 10] : MAJ, RP = [];
        for (var m0 = top; m0 <= top + 19; m0++) if (sc.indexOf(((m0 - pc) % 12 + 12) % 12) >= 0) RP.push(m0);      // the key's notes, 5 below the tonic to a step above the upper tonic
        var chord = CH[deg].map(function (x) { return (pc + x) % 12; }), last = b === prog.length - 1, t = 0, rp = last ? [B] : rnd(CD_RH[meter]);
        rp.forEach(function (d) {
          var stb = strong.some(function (s0) { return Math.abs(s0 - t) < 1e-9; }), cand = [];
          for (var j = 0; j < RP.length; j++) {
            var ct = chord.indexOf(RP[j] % 12) >= 0;
            if (last) { if (RP[j] % 12 === (pc + endOff) % 12) cand.push(j); continue; }      // E158: endOff 0 = the tonic
            if (i === null) { if (ct && j <= 7) cand.push(j); continue; }
            if (stb && !ct) continue;
            if (Math.abs(j - i) > (stb ? 3 : 1)) continue;
            cand.push(j);
          }
          if (last && i !== null) cand.sort(function (a, c) { return Math.abs(a - i) - Math.abs(c - i); }).splice(1);
          if (!cand.length) cand = [i === null ? 0 : i];
          i = rnd(cand); mel.push({ t: (b * B + t) * spq, m: RP[i], d: d * spq * 0.92, vel: 0.52 }); t += d;
        });
      });
      var ev = PN.bandEvents({ style: style, prog: prog.join(' '), keyPc: pc, minor: minor, bpm: bpm, bars: bars, bass: 'near' }).concat(mel);      // E108: the bass by the nearest octave
      var got = { pc: null, mode: null }, stEl = null;
      function say() { if (stEl) stEl.textContent = '你的答案：主音 ' + (got.pc === null ? '？（在琴上弹一下，哪个八度都行）' : NM[got.pc]) + '，' + (got.mode === null ? '大调还是小调？（点下面）' : ['大调', '小调'][got.mode]); }
      return { play: ev, options: ['大调', '小调'], keyMode: true, k: k, prog: prog,
        note: '在琴上弹出这一段的主音（哪个八度都行），再点大调或小调。',
        extra: function (s) { stEl = el('div', 'pn-note', ''); s.appendChild(stEl); say(); },
        correct: function (resp) {
          if (typeof resp === 'number' && resp >= 12) got.pc = ((resp % 12) + 12) % 12;
          else if (resp === 0 || resp === 1) got.mode = resp;
          say();
          if (got.pc === null || got.mode === null) return 'pending';
          return got.pc === pc && got.mode === (minor ? 1 : 0);
        },
        // 7p E196 (阶段 7 后一半修改核对): the melody's last note as it is — with data-ends="mixed" a third of the stretches end on the 3rd
        // or the 5th over the tonic in the bass (E158); the explanation said “停在主音上” for those too
        explainText: function () { return '这一段是 ' + kname + '：主音 ' + NM[pc] + '，从主和弦开始，' + (minor ? '最后 V–i（V 是大三和弦，有升高的导音 ' + ltName + '）' : '最后 V–I') + '，' +
          (endOff === 0 ? '旋律停在主音上。' : '旋律停在 ' + (endOff === 7 ? '5' : '3') + '（' + NM[(pc + endOff) % 12] + '）上，低音是主音 ' + NM[pc] + '：最后一个旋律音不一定是主音，要听低音和最后的和弦。'); } };
    },
    quality: function (box) {
      var LQ = { maj: '大三和弦', min: '小三和弦', '7': '属七（7）', maj7: '大七（maj7）', m7: '小七（m7）', sus4: '挂四（sus4）', sus2: '挂二（sus2）', dim: '减三和弦', aug: '增三和弦',
        m7b5: '半减七（m7♭5）', dim7: '减七（dim7）', '9': '属九（9）', m9: '小九（m9）', maj9: '大九（maj9）' };      // 第 7 批 E149 ①（E36c）
      var set = str(box, 'set', 'maj min 7 maj7 m7 sus4 sus2').split(/\s+/).filter(function (q) { return LQ[q]; }); if (set.length < 2) set = ['maj', 'min'];
      var q = rnd(set), r = ri(53, 62), ns = chord(r, q);
      /* 7o E186 (第 71 课审稿): with a ninth chord in the set every chord has five notes, and the top note is the third or the fifth an
         octave up for all of them — a seventh chord adds one of those, a ninth chord moves its third or fifth up there (the ninth under
         it), a triad adds the root and one of those: the number of notes and the span say nothing (before: 4 notes a seventh, 5 a ninth,
         600 of 600). Without a ninth chord in the set as before (a triad + its root an octave up) */
      var has9 = set.some(function (x) { return /9/.test(x); });
      if (has9) {
        var third = ns[1] - r, fifth = Q[q].indexOf(7) >= 0 ? 7 : Q[q].indexOf(6) >= 0 ? 6 : Q[q].indexOf(8) >= 0 ? 8 : Q[q][2], top = rnd([third, fifth]) + 12;
        if (ns.length === 5) ns = Q[q].filter(function (iv) { return iv !== top - 12; }).concat([top]).map(function (iv) { return r + iv; });
        else if (ns.length === 4) ns = ns.concat([r + top]);
        else ns = ns.concat([r + 12, r + top]);
        ns.sort(function (a, b) { return a - b; });
      }
      else if (ns.length === 3) ns = ns.concat([r + 12]);
      var ev = ns.map(function (m, i) { return { t: i * 0.42, m: m, d: 0.38 }; }).concat(chordAt(ns.length * 0.42 + 0.15, ns, 1.5, 0.5));
      return { play: ev, options: set.map(function (x) { return LQ[x]; }), correct: set.indexOf(q) };
    },
    /* 第 5 批 E33 (第 68 课三线耳朵“升调的听辨”，第 70 课): 副歌的第一小节, 副歌最后两小节 (IV V or ii V), 下一次副歌的第一小节 — the
       same first bar again, 0, 1 or 2 semitones up (没升 / 升半音 / 升全音). Four bars of chords (bass + right hand) with the chorus's
       motif on top; the key (C G D F B♭ E♭ A) and the tempo (♩=80–100) drawn; every question the same length. */
    keyup: function (box) {
      var up = rnd([0, 1, 2]), kp = KEYPC[rnd(['C', 'G', 'D', 'F', 'Bb', 'Eb', 'A'])], bpm = ri(80, 100), spb = 60 / bpm, B = 4 * spb;
      var pre = rnd([['IV', 'V'], ['ii', 'V'], ['IV', 'V7']]), motif = rnd([[0, 2, 4, 7], [4, 2, 0, 2], [7, 4, 2, 0], [0, 4, 7, 4]]);
      var first = prog(kp, ['I'], bpm, 4), ev = first.concat(prog(kp, pre, bpm, 4).map(function (e) { var c = {}; for (var k in e) c[k] = e[k]; c.t += B; return c; }));
      first.forEach(function (e) { var c = {}; for (var k in e) c[k] = e[k]; c.t += 3 * B; if (c.m !== undefined) c.m += up; ev.push(c); });      // the same bar, the same voicing, up
      var top = 72 + kp; if (top > 79) top -= 12;
      [0, 3].forEach(function (bar) { motif.forEach(function (x, i) { var m = top + x + (bar ? up : 0); ev.push({ t: bar * B + i * spb, m: m, d: spb * 0.9, vel: 0.5 }); }); });
      return { play: ev, options: ['没升', '升半音', '升全音'], correct: up, why: ['后面那一小节和第一小节一样高', '后面那一小节比第一小节高半音（小二度）', '后面那一小节比第一小节高一个全音（大二度）'][up] };
    },
    /* 第 5 批 E44 (第 68 课 借用和弦听辨): data-set="iv bVI bVII" (two or three of them) — four chords (C G F major, ♩=72–104, two beats
       each) with one borrowed chord among them, second or third; which one is it. Without data-set as before (有没有小四级). */
    borrowed: function (box) {
      var BS = box && str(box, 'set', '').split(/\s+/).filter(function (x) { return BORROW[x]; });
      if (!BS || BS.length < 2) { var has = Math.random() < 0.5, k = rnd([0, 7]); return { play: prog(k, has ? ['I', 'IV', 'iv', 'I'] : ['I', 'IV', 'V', 'I'], 90, 2), options: ['有借用和弦', '没有借用和弦'], correct: has ? 0 : 1 }; }
      var b = rnd(BS), kn = rnd(['C', 'G', 'F']), kp = KEYPC[kn], pr = rnd(BORROW[b].t), bpm = ri(72, 104), N = FNAMES;      // flats: C 大调的 ♭VI 是 A♭
      var nm = function (d) { var g = DEG[d]; return N[(kp + g[0]) % 12] + (g[1] === 'min' ? 'm' : ''); };
      return { play: prog(kp, pr, bpm, 2), options: BS.map(function (x) { return BORROW[x].zh; }), correct: BS.indexOf(b),
        why: kn + ' 大调：' + pr.map(nm).join(' – ') + '，' + nm(b) + ' 是借来的 ' + BORROW[b].zh };
    },
    /* 推进手法 (第 56 课耳朵; 阶段 6 E8): 主歌最后两小节 → 副歌第一小节, 4/4, ♩=72–96, C G F D. The right hand's chord on every beat
       and a fuller chorus bar (the bass doubled, louder) are the same in all three; only the bass line into the chorus differs:
       低音上行 — a line up by step to the chorus downbeat (1 | 1 2 3 → 4, 4 | 5 6 7 → 1, 1 | 1 4 5 → 6); 半音经过 — a half step on the
       way (4 ♯4 | 5 5 → 1 with ♯iv°, 1 | 5 ♯5 → 6 with III7, 1 ♯1 | 2 5 → 1 with ♯i°7); 没有推进 — the roots by leaps (6 | 4 → 1,
       2 | 5 → 1, 1 | 5 → 1, 1 | 6 → 4, 1 6 | 2 5 → 1). Spans: [root, quality, bass (semitones above the tonic), beats] */
    push: function () {
      var T = [
        [[[[0, 'maj', 0, 4], [0, 'maj', 0, 2], [2, 'min', 2, 1], [0, 'maj', 4, 1]], [5, 'maj', 5], '1 | 1 2 3 → 4（I | I ii I/3 → 副歌 IV）'],
         [[[5, 'maj', 5, 4], [7, 'maj', 7, 2], [9, 'min', 9, 1], [7, 'maj', 11, 1]], [0, 'maj', 0], '4 | 5 6 7 → 1（IV | V vi V/7 → 副歌 I）'],
         [[[0, 'maj', 0, 4], [0, 'maj', 0, 2], [5, 'maj', 5, 1], [7, 'maj', 7, 1]], [9, 'min', 9], '1 | 1 4 5 → 6（I | I IV V → 副歌 vi）']],
        [[[[5, 'maj', 5, 2], [6, 'dim', 6, 2], [0, 'maj', 7, 2], [7, 'maj', 7, 2]], [0, 'maj', 0], '4 ♯4 | 5 5 → 1（IV ♯iv° | I/5 V → 副歌 I）'],
         [[[0, 'maj', 0, 4], [7, 'maj', 7, 2], [4, '7', 8, 2]], [9, 'min', 9], '1 | 5 ♯5 → 6（I | V III7/♯5 → 副歌 vi）'],
         [[[0, 'maj', 0, 2], [1, 'dim7', 1, 2], [2, 'min', 2, 2], [7, 'maj', 7, 2]], [0, 'maj', 0], '1 ♯1 | 2 5 → 1（I ♯i°7 | ii V → 副歌 I）']],
        [[[[9, 'min', 9, 4], [5, 'maj', 5, 4]], [0, 'maj', 0], '6 | 4 → 1（vi | IV → 副歌 I）'],
         [[[2, 'min', 2, 4], [7, 'maj', 7, 4]], [0, 'maj', 0], '2 | 5 → 1（ii | V → 副歌 I）'],
         [[[0, 'maj', 0, 4], [7, 'maj', 7, 4]], [0, 'maj', 0], '1 | 5 → 1（I | V → 副歌 I）'],
         [[[0, 'maj', 0, 4], [9, 'min', 9, 4]], [5, 'maj', 5], '1 | 6 → 4（I | vi → 副歌 IV）'],
         [[[0, 'maj', 0, 2], [9, 'min', 9, 2], [2, 'min', 2, 2], [7, 'maj', 7, 2]], [0, 'maj', 0], '1 6 | 2 5 → 1（I vi | ii V → 副歌 I）']]
      ];
      var PQ = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], dim7: [0, 3, 6, 9], '7': [0, 4, 7, 10] };
      var ti = ri(0, 2), tpl = rnd(T[ti]), k = rnd([0, 7, 5, 2]), spb = 60 / ri(72, 96), ev = [], t = 0, prevB = null;
      tpl[0].concat([[tpl[1][0], tpl[1][1], tpl[1][2], 4, 1]]).forEach(function (sp) {
        var chorus = !!sp[4], beats = sp[3], b = 36 + (k + sp[2]) % 12;
        while (b < 38) b += 12; while (b > 49) b -= 12;
        if (prevB !== null) b = [b - 12, b, b + 12].filter(function (x) { return x >= 33 && x <= 57; }).reduce(function (a, x) { return Math.abs(x - prevB) < Math.abs(a - prevB) ? x : a; });
        prevB = b;
        ev.push({ t: t, m: b, d: beats * spb * 0.95, vel: chorus ? 0.62 : 0.5 });
        if (chorus) ev.push({ t: t, m: b + 12, d: beats * spb * 0.95, vel: 0.5 });
        var rh = PQ[sp[1]].map(function (x) { return 60 + (k + sp[0] + x) % 12; }).sort(function (a, c) { return a - c; });
        for (var bt = 0; bt < beats; bt++) rh.forEach(function (m) { ev.push({ t: t + bt * spb, m: m, d: spb * 0.9, vel: chorus ? 0.5 : (bt ? 0.3 : 0.36) }); });
        t += beats * spb;
      });
      return { play: ev, options: ['低音上行', '半音经过', '没有推进'], correct: ti, why: '低音 ' + tpl[2],
        note: '前两小节是主歌的最后两小节，第三小节是副歌的第一小节：听进副歌以前低音怎么走。' };
    }
  };
  PN._ear = EAR;      // tests: the question generators
  PN.register('.pn-ear', function (box) {
    var kind = box.getAttribute('data-kind'), gen = EAR[kind];
    if (!gen) throw new Error('unknown pn-ear kind ' + kind);
    var cur = null;
    // 阶段 7 第 2e 批 E77 (W18): data-title first (the maintenance blocks' interval sets are told apart by it); without it as before
    var keyQ = kind === 'key';      // 阶段 7 第 4 批 E27: the tonic on the piano, then 大调 / 小调
    PN.Quiz(box, { title: box.getAttribute('data-title') || ('听辨练习 · ' + (kind === 'artic' && box.getAttribute('data-variant') === '3' ? '连奏、非连奏还是断奏' : ({ key: '找主音和调', keyup: '升调了没有，升了多少', highlow: '两个音谁高', direction: '往上还是往下', stepskip: '级进还是跳进', meter23: '二拍子还是三拍子', bass15: '低音是 1 还是 5', solfa: '唱名', triad: '大三还是小三', change: '换没换和弦', changewhen: '什么时候换的和弦', loops: '四条循环', inv: '原位还是转位', interval: '音程', mode: '大调还是小调', dyn: '力度', artic: '连奏还是断奏', pedal: '踏板', basstype: '左手低音型', sus: '挂留还是大三', seventh: '七和弦', cadence: '终止', groove: '8 beat 还是 16 beat', meter: '拍号', triplet: '三连音', secdom: box.getAttribute('data-mode') === 'yesno' ? '有没有副属和弦' : '副属和弦解决到哪一级', borrowed: '借用和弦', passing: '有没有经过和弦、是哪一种', swing: '摇摆、平均八分还是附点', push: '推进手法', prog: '进行库里的哪一条', quality: '和弦性质' }[kind] || kind))),
      n: num(box, 'n', 20), acc: num(box, 'acc', 0.85), passId: box.getAttribute('data-pass') || '',
      inputMode: keyQ ? 'keys' : undefined, kbd: keyQ ? [48, 71] : undefined, noFlip: keyQ ? true : undefined,      // E156: 找调 shows “你的答案：主音 …” before 大调 / 小调: no “改判”
      intro: box.getAttribute('data-intro') || (keyQ ? '点“开始”后自动播放一段乐队和旋律（' + (num(box, 'bars', 4) >= 8 ? 8 : 4) + ' 小节，可以点“再听一遍”）。听出主音：在琴上弹一下（哪个八度都行；连 MIDI、开麦克风，或者点屏幕键盘），再点大调或小调。两样都对才算对。' : '点“开始”后自动播放；可以点“再听一遍”。'),
      next: function () {
        cur = gen(box);
        setTimeout(function () { playEvents(cur.play); }, 150);
        return { prompt: function (s) { var b = el('button', 'pn-btn', '♪ 再听一遍'); b.onclick = function () { playEvents(cur.play); }; s.appendChild(b); if (cur.note) s.appendChild(el('span', 'pn-note', ' ' + cur.note)); if (cur.extra) cur.extra(s); },
          options: cur.options, correct: cur.correct, explain: function () { return cur.explainText ? cur.explainText() : '答案是“' + cur.options[cur.correct] + '”' + (cur.why ? '：' + cur.why : ''); } };
      } });
  });

  // ================================================================ .pn-dict (melody / bass by keys; rhythm by options)
  /* 4 小节旋律听写 (pn-dict data-kind="melody" data-bars="4"; 第 29 课起): a melody in data-key (C G F D, or the minor keys
     Am Em Dm; several keys = one per question), rhythm from the lesson's vocabulary (data-lesson; no rests, no syncopation, about one
     note per beat, a long last note), starting on 1, 3 or 5 and ending on 1 (the step before it is 2 or 7), mostly steps (data-steps="1":
     at most one third every two bars, at least two — 4 bars two, 6 bars three (阶段 6 决定); "2": leaps up to a fifth). One bar of count-in, then the melody at data-bpm; the first note is told. The
     learner plays the pitches in order (piano or screen keyboard); every note counts (data-score="notes": right notes ÷ all notes).
     After each question the answer is shown on a staff. */
  var MINOR_REL = { Am: 'C', Em: 'G', Dm: 'F', Bm: 'D', Gm: 'Bb', Cm: 'Eb' };
  function melodyDictation(box) {
    /* 阶段 7 第 4 批 E82: data-meter="4/4 3/4" — a meter drawn for every question (as data-key); the answer score and the rhythm
       cards follow it. E83: data-no16="1" — no sixteenth notes (第 66 课 ★“附点、切分，不出十六分”: PN.rhythmPatterns opt.no16). */
    var meters = str(box, 'meter', '4/4').split(/\s+/).filter(Boolean), no16 = box.getAttribute('data-no16') === '1', tonicOn = box.getAttribute('data-tonic') !== '0';
    var bars = num(box, 'bars', 4), meter = meters[0] || '4/4', bpm = num(box, 'bpm', 72), lesN = num(box, 'lesson', 29);
    var steps = num(box, 'steps', 1), n = num(box, 'n', 5), keys = str(box, 'key', 'C').split(/\s+/).filter(Boolean);
    var maxThirds = Math.max(2, Math.floor(bars / 2));      // data-steps="1": 2 bars and 4 bars two thirds (as before), 6 bars three
    // data-runs="1" (第 38 课“含音阶片段”): bars of up to 4 notes, and a step tends to go on in the same direction (runs of 4–5 notes)
    var runs = box.getAttribute('data-runs') === '1';
    var LASTFIG = { '4/4': [[4], [2, 2], [1, 1, 2]], '3/4': [[3], [1, 2]], '2/4': [[2], [1, 1]], '3/8': [[1.5], [0.5, 1]] };
    var bi = PN.barInfo(meter), lastFig = LASTFIG[meter] || [[bi.bar]];
    function setMeter(m) { meter = m; bi = PN.barInfo(meter); lastFig = LASTFIG[meter] || [[bi.bar]]; }
    var given = 0, target = [], pos = 0, right = 0, curAbc = '';
    /* 第 6 批之后 E136 (第二轮核对: one key tried at the start made the question 0): as the bass dictation (E109) — “试音（不算）”,
       “↶ 撤销上一个”, and after the last note “交卷” (only then it is an answer); 7e from data-lesson 59 on, 7f every box (协调人: the
       whole book, 第 29、32 课 and the exams too) */
    var tryOn = true, mAns = [], mTrial = false, mRow = null, curKi = null;
    /* 7f E146: the notes named by the question's key (F 大调 ♭B, not ♯A): the scale's own letters, the raised 7th of a minor key
       as its letter with ♯ (d 小调 ♯C); a key outside the scale by the key's side (降号调 ♭, 升号调 ♯) */
    var SP_LET = 'CDEFGAB', SP_NAT = [0, 2, 4, 5, 7, 9, 11], SP_FL = ['C', '♭D', 'D', '♭E', 'E', 'F', '♭G', 'G', '♭A', 'A', '♭B', 'B'], SP_SH = ['C', '♯C', 'D', '♯D', 'E', 'F', '♯F', 'G', '♯G', 'A', '♯A', 'B'];
    function spellM(m) {
      var ki = curKi; if (!ki) return PN.midiName(m);
      var root = ki.minor ? ki.k.slice(0, -1) : ki.k, li = SP_LET.indexOf(root.charAt(0)), tpc = ki.tonic % 12, pc = ((m % 12) + 12) % 12, deg = -1;
      var sc = ki.minor ? [0, 2, 3, 5, 7, 8, 10] : MAJ;
      for (var i = 0; i < 7; i++) if ((tpc + sc[i]) % 12 === pc) deg = i;
      if (deg < 0 && ki.minor && (tpc + 11) % 12 === pc) deg = 6;      // the raised 7th
      if (deg < 0 || li < 0) return (ki.spell === 'flat' ? SP_FL : SP_SH)[pc] + (Math.floor(m / 12) - 1);
      var L = SP_LET.charAt((li + deg) % 7), acc = ((pc - SP_NAT[SP_LET.indexOf(L)]) % 12 + 18) % 12 - 6;
      return (acc === 1 ? '♯' : acc === -1 ? '♭' : acc === 2 ? '𝄪' : acc === -2 ? '𝄫' : '') + L + (Math.floor((m - acc) / 12) - 1);
    }
    PN._melSpell = function (m, k) { var o = curKi; curKi = keyInfo(k); var r = spellM(m); curKi = o; return r; };      // tests
    function paintM() {
      if (!mRow) return;
      var need = target.length - 1, done0 = mAns.length >= need;
      mRow.st.textContent = mTrial ? '试音中：按的键不算答案（点“■ 结束试音”回到作答）。' : '已答 ' + mAns.length + ' / ' + need + ' 个' + (mAns.length ? '：' + mAns.map(function (m) { return spellM(m); }).join(' ') : '') + (done0 ? '。都弹完了：可以撤销再改，也可以交卷。' : '');
      mRow.tb.textContent = mTrial ? '■ 结束试音' : '试音（不算）'; mRow.ub.disabled = !mAns.length; mRow.sb.style.display = done0 ? '' : 'none';
    }
    var TPC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, Bb: 10, Eb: 3, Ab: 8, 'F#': 6, 'C#': 1 }, FLATK = { F: 1, Bb: 1, Eb: 1, Ab: 1, Dm: 1, Gm: 1, Cm: 1 };
    function keyInfo(k) {
      var minor = /m$/.test(k), root = minor ? k.slice(0, -1) : k, pc = TPC[root] === undefined ? 0 : TPC[root];
      return { k: k, minor: minor, tonic: 60 + pc, sig: KEYSIG[minor ? MINOR_REL[k] : k] || {}, spell: FLATK[k] ? 'flat' : 'sharp' };   // the tonic from C4 up to B4
    }
    function midiOf(ki, d, lead) {     // scale degree d (0 = tonic; may be negative) -> midi; minor: 7th degree raised as leading tone
      var sc = ki.minor ? [0, 2, 3, 5, 7, 8, 10] : MAJ, o = Math.floor(d / 7), i = ((d % 7) + 7) % 7;
      var semi = sc[i] + (ki.minor && i === 6 && lead ? 1 : 0);
      return ki.tonic + 12 * o + semi;
    }
    function abcNote(ki, m, lead) {     // spelled in the key: accidentals only where the key signature does not supply them
      var s0 = PN.midiToAbc(m, lead ? 'sharp' : ki.spell), letter = s0.replace(/[\^_=,']/g, '').toUpperCase(), acc = /\^/.test(s0) ? 1 : (/_/.test(s0) ? -1 : 0);
      var want = ki.sig[letter] || 0, bare = s0.replace(/[\^_=]/g, '');
      return acc === want ? bare : (acc === 0 ? '=' + bare : s0);
    }
    function rhythm() {
      var maxN = meter === '2/4' ? 2 : (runs ? 4 : 3);         // a few notes a bar: 4 bars stay at 8–12 notes (with runs up to ~14)
      var pats = PN.rhythmPatterns(lesN, 80, meter, { noTrip: true, no16: no16 }).filter(function (p) { return p.every(function (x) { return x > 0; }) && p.length <= maxN && p.length >= 2; });
      var FB = { '4/4': [[2, 2], [1, 1, 2], [2, 1, 1], [3, 1]], '3/4': [[2, 1], [1, 2], [1, 1, 1]], '2/4': [[1, 1], [1.5, 0.5]], '3/8': [[1, 0.5], [0.5, 1], [0.5, 0.5, 0.5]] }[meter] || [[bi.bar]];
      if (pats.length < 3) pats = pats.concat(FB);
      var out = []; for (var b = 0; b < bars - 1; b++) out.push(rnd(pats));
      out.push(rnd(lastFig)); return out;
    }
    function melody(N) {     // built backwards from the final 2→1 or 7→1, so that every move is a step (or an allowed skip)
      var maxSkip = steps === 1 ? maxThirds : 99;
      for (var tries = 0; tries < 300; tries++) {
        var deg = new Array(N), skips = 0; deg[N - 1] = 0; deg[N - 2] = rnd([1, -1]);
        for (var i = N - 3; i >= 0; i--) {
          var p = deg[i + 1], c = [];
          [-1, 1].forEach(function (x) { c.push(p + x, p + x); });             // steps (twice the weight)
          if (runs && i + 2 < N && Math.abs(deg[i + 2] - p) === 1) { var dr = deg[i + 2] - p; c.push(p - dr, p - dr, p - dr, p - dr); }   // go on the same way
          if (skips < maxSkip) { c.push(p - 2, p + 2); if (steps > 1) c.push(p - 3, p + 3, p - 4, p + 4); }
          c = c.filter(function (d) { return d >= -3 && d <= 5 && !(d === p && deg[i + 2] === p); });
          var d1 = rnd(c); if (Math.abs(d1 - p) >= 2) skips++; deg[i] = d1;
        }
        if ([0, 2, 4].indexOf(deg[0]) >= 0) return deg;                         // starts on 1, 3 or 5
      }
      return deg;
    }
    /* 阶段 7 第 4 批 E28 (第 66 课 ★“音高 ≥ 90%、节奏 ≥ 80%”): data-rhythm="choose" — after the pitches, each bar's rhythm is chosen
       from 4 written ones (the right one and 3 that differ from it in one beat — PN.rhythmNear: the same number of notes where it
       can); a bar with no such other one is not asked. Rhythm = right bars ÷ asked bars, ≥ data-racc (default 0.8) over the set, besides the
       pitches' data-acc. Without data-rhythm as before (nothing more is drawn). */
    var rChoose = box.getAttribute('data-rhythm') === 'choose', quiz = null, barPools = {};
    function nearBars(bar, isLast) {      // E28: 3 wrong rhythms for a bar — PN.rhythmNear (one beat changed, the same number of notes where it can);
      // 第 5 批 E94: a wrong card has as many notes as a bar of this melody can have (the last bar: its figures; the others 2 to the
      // most rhythm() takes — 3/4 never 4) and at most one more or fewer than the right one, so the count gives nothing away
      var cnt = isLast ? lastFig.map(function (f) { return f.length; }) : [2, meter === '2/4' ? 2 : (runs ? 4 : 3)], lo = Math.min.apply(null, cnt), hi = Math.max.apply(null, cnt);
      function fits(v) { return v.length >= lo && v.length <= hi && Math.abs(v.length - bar.length) <= 1; }
      var out = PN.rhythmNear(bar, lesN, meter, 3, { noTrip: true, no16: no16 }).filter(function (v) { return v.every(function (x) { return x > 0; }) && fits(v); });      // no rests (the melody has none); a bar of long notes: the nearest
      if (out.length >= 3) return out;                                     // whole bars of the lesson (the same number of notes first, then
      var barPool = barPools[meter];                                       // the fewest onsets moved; one pool a meter)
      if (!barPool) {
        barPool = barPools[meter] = []; var seen = {};
        PN.rhythmPatterns(lesN, 200, meter, { noTrip: true, no16: no16 }).forEach(function (pt) { var key = pt.join(','); if (!seen[key] && pt.every(function (x) { return x > 0; })) { seen[key] = 1; barPool.push(pt); } });
      }
      function ons(pt) { var o = [], t = 0; pt.forEach(function (x) { o.push(Math.round(t * 48)); t += Math.abs(x); }); return o; }
      var A = ons(bar), have = {}; have[bar.join(',')] = 1; out.forEach(function (v) { have[v.join(',')] = 1; });
      barPool.filter(function (pt) { return !have[pt.join(',')] && fits(pt); }).map(function (pt) {
        var B2 = ons(pt), d = 0; A.forEach(function (x) { if (B2.indexOf(x) < 0) d++; }); B2.forEach(function (x) { if (A.indexOf(x) < 0) d++; });
        return { p: pt, d: d + Math.abs(pt.length - bar.length) * 10 + Math.random() * 0.01 };
      }).sort(function (a, b) { return a.d - b.d; }).forEach(function (c) { if (out.length < 3) out.push(c.p); });
      return out;
    }
    function keyZh(ki) { return ki.minor ? ki.k.slice(0, -1).replace(/^([A-G])(b|#)?/, function (m0, L, a) { return (a === 'b' ? '♭' : a === '#' ? '♯' : '') + L.toLowerCase(); }) + ' 小调' : (KEYZH[ki.k] || ki.k) + ' 大调'; }
    var mcfg = { title: '旋律听写：听 ' + bars + ' 小节的旋律，在琴上（或屏幕键盘上）按顺序弹出每个音' + (rChoose ? '，再选每小节的节奏' : ''), n: n, acc: num(box, 'acc', 0.8),
      noteScore: true, inputMode: 'keys', kbd: [52, 84], passId: box.getAttribute('data-pass') || '', noFlip: true,      // 第 7 批 E156: the answers are on the screen before 交卷 (E136): no “改判”
      acc2: rChoose ? num(box, 'racc', 0.8) : 0, label2: '节奏', unit2: '小节',
      intro: (tonicOn ? '先响主和弦定调，再响一小节预备拍，然后放旋律；' : '先响一小节预备拍，再放旋律；') + '第一个音会先告诉你。' + (tryOn ? '可以先点“试音（不算）”在琴上找（按的键不算），找好了点“■ 结束试音”，从第二个音起按顺序弹；弹错了点“↶ 撤销上一个”，弹够了点“交卷”才算。' : '') + (rChoose ? '先按顺序弹出音高（每个音单独算对错），再给每一小节选节奏（四个写法里只有一个对，按小节算对错）。' : '节奏不用答，按顺序弹出音高就行；每个音单独算对错。') + (steps === 1 ? (maxThirds > 2 ? '以级进为主，最多两三处三度。' : '以级进为主，最多一两处三度。') : '会有跳进。') + (runs ? '常有一口气走四五个音的音阶片段。' : ''),
      next: function () {
        if (meters.length > 1) setMeter(rnd(meters));      // E82 (one meter: no draw, the questions as before)
        var qMeter = meter;
        var ki = keyInfo(rnd(keys)), rh = rhythm(), N = 0; rh.forEach(function (b) { N += b.length; }); curKi = ki;      // E146
        var dg = melody(N), leads = dg.map(function (d, j) { return ki.minor && j === N - 2 && d === -1; });   // the raised 7th before the final tonic
        target = dg.map(function (d, j) { return midiOf(ki, d, leads[j]); });
        pos = 1; right = 0; given = target[0]; mAns = []; mTrial = false;
        var spbBeat = 60 / bpm, spq = spbBeat / bi.u, ev = [], t = 0, abcBars = [], j0 = 0;
        /* 阶段 7 第 4 批 E86: the key first — the tonic chord (I, minor i) struck together and held 2 beats (at least 1 s), root position
           from the tonic an octave below the melody's, with the tonic on top — then the bar of count-in, then the melody; “再听一遍” the
           same. data-tonic="0": as before (count-in only). The questions are not changed. */
        var tc = tonicOn ? Math.max(2 * spbBeat, 1) : 0;
        if (tonicOn) [0, ki.minor ? 3 : 4, 7, 12].forEach(function (x) { ev.push({ t: 0, m: ki.tonic - 12 + x, d: tc * 0.95, vel: 0.45 }); });
        for (var c = 0; c < bi.beats; c++) ev.push({ t: tc + c * spbBeat, perc: c ? 'click' : 'accent', vel: 0.6 });
        var t0 = tc + bi.beats * spbBeat;
        rh.forEach(function (bar) {
          var toks = [], tb = 0;
          bar.forEach(function (d) { var jj = j0++, m = target[jj]; ev.push({ t: t0 + t * spq, m: m, d: d * spq * 0.9 }); t += d; var L = d * 2; toks.push({ s: abcNote(ki, m, leads[jj]) + (L === 1 ? '' : (L % 1 ? (L * 2) + '/2' : String(L))), t: tb, d: d, rest: false }); tb += d; });
          abcBars.push(PN.beamBar(toks, bi.u < 1 - 1e-9 ? bi.bar : bi.u));      // the short notes of a beat beamed (阶段 7 第 4 批)
        });
        // four bars a line (8 bars: two lines)
        var lnA = []; for (var q8 = 0; q8 < abcBars.length; q8 += 4) lnA.push(abcBars.slice(q8, q8 + 4).join(' | '));
        curAbc = 'X:1\nM:' + meter + '\nL:1/8\nK:' + ki.k + '\n' + lnA.join(' |\n') + ' |]';
        setTimeout(function () { playEvents(ev); }, 150);
        // E28: each bar's four written rhythms (the right one + up to 3 with one beat different)
        var rq = null, rSel = [], phase = 'pitch', rHost = null;
        if (rChoose) rq = rh.map(function (bar, bI) {
          var near = nearBars(bar, bI === rh.length - 1);
          if (!near.length) return null;
          var all = PN.shuffle([bar].concat(near));
          return { opts: all, right: all.indexOf(bar) };
        });
        function showRhythm() {
          if (!rHost) return;
          rHost.innerHTML = '';
          rHost.appendChild(el('div', 'pn-note', '音高弹完了。现在给每一小节选节奏（点一张卡）；都选好了点“交卷”。'));
          rq.forEach(function (o, b) {
            var row = el('div', 'pn-row pn-rchoice'); row.appendChild(el('span', 'pn-note', '第 ' + (b + 1) + ' 小节：'));
            if (!o) { row.appendChild(el('span', 'pn-note', '（这一小节只有一种写法，不用选）')); rHost.appendChild(row); return; }
            o.opts.forEach(function (p, i) {
              var card = el('button', 'pn-btn pn-rcard' + (rSel[b] === i ? ' on' : ''), ''), lab = el('span', 'pn-note', String.fromCharCode(65 + i) + ' '), sv = el('span');
              card.style.cssText = 'padding:2px 6px;margin:2px'; sv.style.display = 'inline-block';
              card.appendChild(lab); card.appendChild(sv); row.appendChild(card);
              PN.renderAbc(sv, PN.rhythmAbc(p, qMeter), 0.85, Math.min(170, cardWidth(p) * 0.6));
              card.onclick = function () { rSel[b] = i; showRhythm(); };
            });
            rHost.appendChild(row);
          });
          var left = rq.filter(function (o, b) { return o && rSel[b] === undefined; }).length;
          var rowS = el('div', 'pn-row'), bS = el('button', 'pn-btn ok', left ? '交卷（还有 ' + left + ' 小节没选）' : '交卷');
          bS.onclick = function () { if (rq.some(function (o, b) { return o && rSel[b] === undefined; })) return; if (quiz) quiz.answer('rsubmit'); };
          rowS.appendChild(bS); rHost.appendChild(rowS);
        }
        return {
          prompt: function (st) { var b = el('button', 'pn-btn', '♪ 再听一遍'); b.onclick = function () { playEvents(ev); }; st.appendChild(b);
            st.appendChild(el('span', 'pn-note', ' ' + keyZh(ki) + '，' + qMeter + '。' + (tryOn ? '第一个音书已经给了（' + spellM(given) + '），从第二个音弹起，弹后面的 ' + (N - 1) + ' 个。' : '第一个音是 ' + PN.midiName(given) + '，接着弹后面的 ' + (N - 1) + ' 个。')));
            if (tryOn) {      // E136
              var r = el('div', 'pn-row'), tb = el('button', 'pn-btn sm', ''), ub = el('button', 'pn-btn sm', '↶ 撤销上一个'), sb = el('button', 'pn-btn ok', '交卷'), sx = el('span', 'pn-note', '');
              tb.onclick = function () { mTrial = !mTrial; paintM(); }; ub.onclick = function () { if (phase === 'pitch' && mAns.length) { mAns.pop(); paintM(); } };
              sb.onclick = function () { if (quiz && phase === 'pitch' && mAns.length >= target.length - 1) quiz.answer('msubmit'); };
              r.appendChild(tb); r.appendChild(ub); r.appendChild(sb); st.appendChild(r); st.appendChild(sx); mRow = { tb: tb, ub: ub, sb: sb, st: sx }; paintM();
            }
            if (rChoose) { rHost = el('div', 'pn-rhost'); st.appendChild(rHost); } },
          correct: function (midi) {
            if (phase === 'rhythm') {
              if (midi !== 'rsubmit') return 'pending';
              var rr = 0, rt = 0; rq.forEach(function (o, b) { if (!o) return; rt++; if (rSel[b] === o.right) rr++; });
              phase = 'done';
              return { right: right, total: target.length - 1, r2: { right: rr, total: rt } };
            }
            if (tryOn && phase === 'pitch') {      // E136: tried keys do not count; the answer is handed in
              if (midi === 'msubmit') {
                if (mAns.length < target.length - 1) return 'pending';
                right = 0; mAns.forEach(function (m, i) { if (m === target[i + 1]) right++; });
                if (mRow) { mRow.tb.style.display = 'none'; mRow.ub.style.display = 'none'; mRow.sb.style.display = 'none'; }
                if (rChoose) { phase = 'rhythm'; showRhythm(); return 'pending'; }
                return { right: right, total: target.length - 1 };
              }
              if (typeof midi !== 'number' || mTrial) return 'pending';
              if (mAns.length < target.length - 1) { mAns.push(midi); paintM(); }
              return 'pending';
            }
            if (phase !== 'pitch' || typeof midi !== 'number') return 'pending';
            if (midi === target[pos]) right++;
            pos++;
            if (pos < target.length) return 'pending';
            if (rChoose) { phase = 'rhythm'; showRhythm(); return 'pending'; }
            return { right: right, total: target.length - 1 };
          },
          explain: function () {
            if (!rChoose) return '正确答案见下面的谱';
            var wr = []; rq.forEach(function (o, b) { if (o && rSel[b] !== o.right) wr.push(b + 1); });
            return '节奏' + (wr.length ? '选错的：第 ' + wr.join('、') + ' 小节' : '都选对了') + '。正确答案见下面的谱';
          },
          answerAbc: curAbc, _target: target.slice(), _rq: rq, _rh: rh, _meter: qMeter
        };
      } };
    PN._melodyCfg = mcfg;      // tests
    quiz = PN.Quiz(box, mcfg);
    box._melQuiz = quiz; box._melTarget = function () { return target.slice(); };      // tests
    return quiz;
  }
  /* 扒和弦练习 (阶段 6 E6，决定 D8): pn-dict data-kind="chords". Every question is a new original "verse" — 8 bars, one chord a
     bar — played by the band (PN.bandEvents, data-style: one or several, the lesson's groove) with an original melody on top
     (data-melody="0": none); the key from data-keys ("C G F D"); ♩=80 (data-bpm; 6/8 ♩.=52, 12/8 ♩.=56). The chords: data-set
     (roman numerals), by default by data-lesson — 第 50 课 I IV V vi, 第 51 课 + ii, 第 52 课 + iii, 第 55 课 + iv; bar 1 and bar 8
     are I, bar 7 is V, IV or iv, no chord twice in a row, iv only as IV–iv–I, the chord the lesson adds (or data-focus) in every
     question, and every chord of the set (all but one with six, all but two with seven). The learner writes the 8 chords — letters,
     from 第 57 课 (or data-numbers="1") also numbers (1 2m 3m 4 5 6m 4m) — may replay all of it, one bar, or slower (× 0.8); a bar
     is right when root and quality are right. PN.Quiz: data-n questions (default 1), data-acc (0.7), data-pass / data-mark;
     data-time="20": minutes for a question (later = the question counts 0). */
  var CD_ADD = [[50, ['I', 'IV', 'V', 'vi']], [51, ['ii']], [52, ['iii']], [55, ['iv']]];
  var CD_NUM = { I: '1', ii: '2m', iii: '3m', IV: '4', iv: '4m', V: '5', vi: '6m' }, CD_ORDER = ['I', 'ii', 'iii', 'IV', 'iv', 'V', 'vi'];
  var CD_NEXT = { I: ['IV', 'V', 'vi', 'ii', 'iii'], ii: ['V', 'IV', 'vi'], iii: ['vi', 'IV', 'ii'], IV: ['I', 'V', 'vi', 'ii', 'iv'], iv: ['I'], V: ['I', 'vi', 'IV'], vi: ['IV', 'ii', 'V', 'iii', 'I'] };
  var CD_STYLE = { pop8: '流行 8 beat', pop16: '流行 16 beat', rock8: '摇滚八分', ballad: '抒情', waltz: '华尔兹', six8: '6/8', twelve8: '12/8', rnb: '节奏布鲁斯', swing: '摇摆', blues12: '布鲁斯', jazzwaltz: '爵士华尔兹' };
  function chordProg(set, bars, focus) {
    for (var tries = 0; tries < 800; tries++) {
      var p = ['I'], ok = true;
      for (var b = 1; b < bars - 1 && ok; b++) {
        var prev = p[b - 1], c = (CD_NEXT[prev] || []).filter(function (x) { return set.indexOf(x) >= 0 && x !== prev; });
        if (b === bars - 2) c = c.filter(function (x) { return x === 'V' || x === 'IV' || x === 'iv'; });     // bar 7 leads home
        if (!c.length) ok = false; else p.push(rnd(c));
      }
      if (!ok) continue;
      p.push('I');
      if (p.some(function (x, i) { return x === 'iv' && (p[i - 1] !== 'IV' || p[i + 1] !== 'I'); })) continue;     // iv: IV–iv–I
      if (focus && p.indexOf(focus) < 0) continue;
      if (set.filter(function (x) { return p.indexOf(x) < 0; }).length > Math.max(0, set.length - 5)) continue;
      return p;
    }
    return null;
  }
  PN._chordProg = chordProg;      // tests
  /* the melody on top: a chord tone on the strong beats (within a fourth of the note before), steps between, the tonic at the end;
     the key's 1–8 from F4–E5 up; simple rhythms (no syncopation, no sixteenths) — the chords are the question, not the tune */
  var CD_RH = { '4/4': [[2, 2], [1, 1, 2], [2, 1, 1], [1, 1, 1, 1], [1.5, 0.5, 2], [3, 1], [1, 0.5, 0.5, 2], [0.5, 0.5, 1, 2]],
    '3/4': [[2, 1], [1, 1, 1], [3], [1.5, 0.5, 1], [1, 2], [1, 0.5, 0.5, 1]], '6/8': [[1.5, 1.5], [1, 0.5, 1.5], [1.5, 1, 0.5], [0.5, 0.5, 0.5, 1.5], [3], [1, 0.5, 1, 0.5]] };
  function cdMelody(prog, pc, meter) {
    var B = PN.barInfo(meter).bar, mi = PN.meterInfo(meter), strong = mi.compound ? (B > 3 ? [0, 1.5, 3, 4.5] : [0, 1.5]) : (B === 4 ? [0, 2] : [0]);
    var tonic = 72 + pc; if (tonic > 76) tonic -= 12;
    var RP = MAJ.concat([12]).map(function (x) { return tonic + x; }), out = [], i = null;
    prog.forEach(function (deg, b) {
      var g = DEG[deg], r = (pc + g[0]) % 12, chord = Q[g[1]].map(function (q) { return (r + q) % 12; }), last = b === prog.length - 1, t = 0;
      var rp = last ? [B] : meter === '12/8' ? rnd(CD_RH['6/8']).concat(rnd(CD_RH['6/8'])) : rnd(CD_RH[meter] || CD_RH['4/4']);
      rp.forEach(function (d) {
        var st = strong.some(function (s0) { return Math.abs(s0 - t) < 1e-9; }), cand = [];
        for (var j = 0; j < RP.length; j++) {
          var ct = chord.indexOf(RP[j] % 12) >= 0;
          if (last) { if (j === 0 || j === 7) cand.push(j); continue; }
          if (i === null) { if (ct && j <= 4) cand.push(j); continue; }
          if (st && !ct) continue;
          if (Math.abs(j - i) > (st ? 3 : 1)) continue;
          cand.push(j);
        }
        if (last && i !== null) cand.sort(function (a, c) { return Math.abs(a - i) - Math.abs(c - i); }).splice(1);
        if (!cand.length) cand = [i === null ? 0 : i];
        i = rnd(cand); out.push({ t: b * B + t, d: d, m: RP[i] }); t += d;
      });
    });
    return out;
  }
  /* 第 5 批 E30 (第 67 课 ★ 扒和弦（一）、第 68 课 ★ 扒和弦（二）): data-lesson="67" / "68" (or data-split="1") — 8 bars, a bar may have
     two chords (two beats each): the learner marks such a bar (“两个和弦”) and writes both; scored by chord position (root and
     major / minor; a seventh counts as its triad, the bass of a slash chord is not looked at). 第 67 课: four-chord loops (twice), I ii
     iii IV V vi with I/3 V/7 sounding (answered as I, V); 第 68 课 adds V/ii V/vi V/V (secondary dominants, as A7 E7 D7 in C) and iv ♭VI
     ♭VII (borrowed): every question has at least one of each kind. A bar the learner writes as one chord where the answer has two: the
     first half is compared, the second is wrong; two where the answer has one: right when both are that chord. Nine major keys,
     ♩=80 (data-bpm), data-style, data-time (minutes), data-n, data-acc (default 0.8), data-pass / data-mark. */
  var CP_LOOPS = ['1-5-6-4', '1-6-4-5', '6-4-1-5', '4-5-3-6', '1-4-6-5', '1-3-4-5', '1-5-4-5', '6-5-4-5'];
  var CP_CLS = { 'I': [0, 'maj'], 'ii': [2, 'min'], 'iii': [4, 'min'], 'IV': [5, 'maj'], 'V': [7, 'maj'], 'vi': [9, 'min'], 'I/3': [0, 'maj'], 'V/7': [7, 'maj'],
    'V/ii': [9, 'maj'], 'V/vi': [4, 'maj'], 'V/V': [2, 'maj'], 'iv': [5, 'min'], 'bVI': [8, 'maj'], 'bVII': [10, 'maj'] };
  var CP_BTN67 = ['I', 'ii', 'iii', 'IV', 'V', 'vi'], CP_BTN68 = CP_BTN67.concat(['V/ii', 'V/vi', 'V/V', 'iv', 'bVI', 'bVII']);
  /* 第 6 批 E121 (第 68 课审稿 C): the melody is in the key; on a weak beat under a chord from outside it, the note the chord alters is
     not played in its unaltered form (E7 = V/vi: no G; Fm = iv: no A; B♭ = ♭VII: no B; A♭ = ♭VI: no A, no E) — 第 65 课: a secondary
     dominant goes only where the melody does not fight its tendency tone. → pitch classes (from the tonic) to leave out */
  function cpAvoid(t) {
    var g = CP_CLS[t]; if (!g) return [];
    var up = /^V\//.test(t) && t !== 'V/7', down = /^(iv|bVI|bVII)$/.test(t); if (!up && !down) return [];
    return Q[g[1]].map(function (x) { return (g[0] + x) % 12; }).filter(function (p) { return MAJ.indexOf(p) < 0; }).map(function (p) { return (p + (up ? 11 : 1)) % 12; });
  }
  /* 7k E159: a strong beat with no chord tone within a fourth of the note before (♭VII after the top tonic, …): the nearest chord tones
     (before: the note before, held over the change — 第 68 课 2.9 % of the questions ended so, 0.8 % of the strong beats) */
  function cpNearTone(RP, tones, i) {
    var out = [], best = 99, j;
    for (j = 0; j < RP.length; j++) if (tones.indexOf(RP[j] % 12) >= 0) best = Math.min(best, i === null ? 0 : Math.abs(j - i));
    for (j = 0; j < RP.length; j++) if (tones.indexOf(RP[j] % 12) >= 0 && (i === null ? 0 : Math.abs(j - i)) === best) out.push(j);
    return out;
  }
  var CP_NUM = { I: '1', ii: '2m', iii: '3m', IV: '4', V: '5', vi: '6m', 'V/ii': '6⁷', 'V/vi': '3⁷', 'V/V': '2⁷', iv: '4m', bVI: '♭6', bVII: '♭7', 'I/3': '1/3', 'V/7': '5/7' };
  /* 7k E159 (R3B 必改 1): endI (E31's chorus) — the last bar is I and the one before IV or V (V where the loop has I, iii or vi: an
     ending that points to the tonic, 第 68 课 ①); neither of the two is split, the I is not changed (slash, secondary dominant,
     borrowed: the bar before may still become V/7, ♭VII, iv or ♭VI). Before, no chorus ended on I (the eight loops end on 4, 5, 6) */
  function cpProg(L68, noSplit, endI) {      // [[tok] or [tok, tok] a bar]; noSplit (第 6 批 E116, E31's 3/4 and 6/8 songs): one chord every bar
    var nm = { 1: 'I', 2: 'ii', 3: 'iii', 4: 'IV', 5: 'V', 6: 'vi' };
    for (var tries = 0; tries < 400; tries++) {
      var lp = rnd(CP_LOOPS).split('-').map(function (d) { return nm[d]; }), bars = lp.concat(lp).map(function (x) { return [x]; });
      if (endI) { bars[7] = ['I']; if (bars[6][0] !== 'IV' && bars[6][0] !== 'V') bars[6] = ['V']; }
      var nSplit = noSplit ? 0 : rnd([1, 1, 2]), cand = endI ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 7];
      for (var k = 0; k < nSplit; k++) {      // a bar of two chords: its chord, then one that leads on
        var b = cand.splice(Math.floor(Math.random() * cand.length), 1)[0], X = bars[b][0], nx = bars[b + 1] ? bars[b + 1][0] : 'I';
        var Y = (CD_NEXT[X] || []).filter(function (y) { return y !== X && y !== nx && CP_BTN67.indexOf(y) >= 0; });
        if (Y.length) bars[b] = [X, rnd(Y)];
      }
      var flat = []; bars.forEach(function (bb, b) { bb.forEach(function (t, h) { flat.push({ b: b, h: h }); }); });
      var at = function (i) { var f = flat[i]; return f ? bars[f.b][f.h] : null; }, set = function (i, t) { bars[flat[i].b][flat[i].h] = t; };
      for (var i = 0; i < flat.length - 1; i++) {      // slash chords for a line in the bass: V/7 before vi or I, I/3 before IV or ii
        var c = at(i), d = at(i + 1);
        if (c === 'V' && (d === 'vi' || d === 'I') && Math.random() < 0.5) set(i, 'V/7');
        else if (c === 'I' && i > 0 && (d === 'IV' || d === 'ii') && Math.random() < 0.4) set(i, 'I/3');
      }
      if (L68) {
        var sec = [], bor = [];
        for (var j = 1; j < flat.length - 1; j++) { var nx2 = at(j + 1); if ((nx2 === 'vi' || nx2 === 'ii' || nx2 === 'V') && at(j) !== 'I') sec.push(j); }
        if (!sec.length) continue;
        var sj = rnd(sec); set(sj, { vi: 'V/vi', ii: 'V/ii', V: 'V/V' }[at(sj + 1)]);
        for (var j2 = 1; j2 < flat.length; j2++) { var cc = at(j2); if (j2 !== sj && j2 !== sj + 1 && (cc === 'IV' || cc === 'V' || cc === 'V/7' || cc === 'ii')) bor.push(j2); }
        if (!bor.length) continue;
        var bj = rnd(bor), was = at(bj); set(bj, was === 'IV' ? rnd(['iv', 'bVI']) : 'bVII');
      }
      return bars;
    }
    return [['I'], ['V'], ['vi'], ['IV'], ['I'], ['V'], ['IV'], ['I']];
  }
  PN._cpProg = cpProg;      // tests
  function chordPositions(box) {
    var lesson = num(box, 'lesson', 67), L68 = lesson >= 68, n = num(box, 'n', 1), minutes = num(box, 'time', 0), bpm = num(box, 'bpm', 80), bars = 8;
    // 第 5 批 E107 (W23 第 67 课审稿): data-need="split" — a question with bars of two chords counts only when at least one of those
    // bars is written right: two chords, both right (each two beats). Without it the first chord of such a bar was enough (one chord
    // a bar passed 40 questions out of 40: the ★ measured nothing about how long each chord is)
    var needT = str(box, 'need', '').split(/\s+/), needSplit = needT.indexOf('split') >= 0;
    // 第 6 批 E124 (第 68 课审稿 B): data-need="outkey" — the chords outside the key (副属、借用: V/ii V/vi V/V iv ♭VI ♭VII) at least
    // half right, else the question does not count (第 68 课 ★ passed with both of them wrong: 8/10)
    var needOut = needT.indexOf('outkey') >= 0, OUTK = { 'V/ii': 1, 'V/vi': 1, 'V/V': 1, iv: 1, bVI: 1, bVII: 1 };
    var keys = str(box, 'keys', 'C G D F A E Bb Eb Ab').replace(/♭/g, 'b').split(/\s+/).filter(function (k) { return KEYPC[k] !== undefined; }); if (!keys.length) keys = ['C'];
    var styles = str(box, 'style', 'pop8 ballad').split(/\s+/).filter(function (x) { return PN.BAND_STYLES && PN.BAND_STYLES[x] && PN.bandMeter(x) === '4/4' && x !== 'drums'; }); if (!styles.length) styles = ['pop8'];
    var BTN = L68 ? CP_BTN68 : CP_BTN67, useNum = false;
    /* 7l E170 (R2-乙建议 1): a measured box (data-pass) keeps today's question on this device from its start — its chords written so far
       and its clock (time away from the page counts, as pn-harm) — until it is handed in or ended: a reload brings the same question
       back (before: a new one, nothing recorded); “■ 结束” before 交卷 records a fail as before; “疼痛，停下（这一道作废）” voids it (E123):
       no result, the next start is a new question */
    var cpPass = box.getAttribute('data-pass') || '', cpPart = box.getAttribute('data-part') || '';
    var QKEY = 'pn-cpq-' + (cpPass || 'x') + (cpPart ? '-' + cpPart : '') + '-' + (location.pathname.split('/').pop() || 'p') + '-' + [].indexOf.call(document.querySelectorAll('.pn-dict'), box) + '-v1';
    function cpDay() { return PN.records && PN.records.today ? PN.records.today(new Date()) : new Date().toISOString().slice(0, 10); }
    function qLoad() { if (!cpPass) return null; try { var v = JSON.parse(localStorage.getItem(QKEY) || 'null'); return v && v.d === cpDay() && v.q ? v : null; } catch (e) { return null; } }
    function qSave(v) { if (!cpPass) return; try { localStorage.setItem(QKEY, JSON.stringify(v)); } catch (e) { } }
    function qClear() { try { localStorage.removeItem(QKEY); } catch (e) { } }
    function sym(t, pc, spell) { var g = CP_CLS[t], N0 = CH_NAMES[spell], r = (pc + g[0]) % 12;
      if (/^(iv|bVI|bVII)$/.test(t) && /#/.test(N0[r])) N0 = CH_NAMES.flat;      // borrowed from the minor: flats (D 大调的 ♭VI 是 B♭)
      var s0 = N0[r] + (g[1] === 'min' ? 'm' : '') + (/^V\//.test(t) && t !== 'V/7' ? '7' : '');
      N0 = CH_NAMES[spell];
      if (t === 'I/3') s0 += '/' + N0[(pc + 4) % 12]; if (t === 'V/7') s0 += '/' + N0[(pc + 11) % 12];
      return s0.replace(/([A-G])b/g, '$1♭').replace(/#/g, '♯'); }
    function same(a, t) { return a !== null && CP_CLS[a][0] === CP_CLS[t][0] && CP_CLS[a][1] === CP_CLS[t][1]; }
    function makeQ() {
      var key = rnd(keys), pc = KEYPC[key], spell = /b|F/.test(key) ? 'flat' : 'sharp', style = rnd(styles), pr = cpProg(L68), beatsAt = [];
      pr.forEach(function (bb) { bb.forEach(function (t) { beatsAt.push({ t: t, beats: 4 / bb.length }); }); });
      var progS = beatsAt.map(function (x) { return sym(x.t, pc, spell).replace(/♭/g, 'b').replace(/♯/g, '#') + '*' + x.beats; }).join(' ');
      // the melody: chord tones on beats 1 and 3, steps between (the chord sounding at that beat)
      var tonic = 72 + pc; if (tonic > 76) tonic -= 12;
      var RP = MAJ.concat([12]).map(function (x) { return tonic + x; }), mel = [], i = null;
      pr.forEach(function (bb, b) {
        var rp = b === bars - 1 ? (bb.length === 2 ? [2, 2] : [4]) : rnd(CD_RH['4/4']), t = 0;      // 7k E159: a last bar of two chords, a note each (before: one held over both)
        rp.forEach(function (d) {
          var ch = bb[bb.length === 2 && t >= 2 - 1e-9 ? 1 : 0], g = CP_CLS[ch], r = (pc + g[0]) % 12, tones = Q[g[1]].map(function (x) { return (r + x) % 12; });
          var st = Math.abs(t) < 1e-9 || Math.abs(t - 2) < 1e-9, cand = [], av = cpAvoid(ch).map(function (x) { return (pc + x) % 12; });      // E121
          for (var j = 0; j < RP.length; j++) { var ct = tones.indexOf(RP[j] % 12) >= 0; if (i === null) { if (ct) cand.push(j); continue; } if (st && !ct) continue; if (!st && av.indexOf(RP[j] % 12) >= 0) continue; if (Math.abs(j - i) > (st ? 3 : 1)) continue; cand.push(j); }
          if (!cand.length && st) cand = cpNearTone(RP, tones, i);      // E159
          if (!cand.length) cand = [i === null ? 0 : i];
          i = rnd(cand); mel.push({ t: b * 4 + t, d: d, m: RP[i] }); t += d;
        });
      });
      return { key: key, pc: pc, spell: spell, style: style, prog: pr, progS: progS, mel: mel, bpm: bpm };
    }
    PN._cpQ = makeQ;      // tests
    function events(q, factor, fromBar, nBars) {
      var b2 = q.bpm * factor, spb = 60 / b2, ev = PN.bandEvents({ style: q.style, prog: q.progS, keyPc: q.pc, bpm: b2, bars: bars, bass: 'near' });      // E108
      q.mel.forEach(function (x) { ev.push({ t: x.t * spb, m: x.m, d: x.d * spb * 0.9, vel: 0.5 }); });
      var t0 = fromBar * 4 * spb, t1 = (fromBar + nBars) * 4 * spb;
      ev = ev.filter(function (e) { return e.t >= t0 - 1e-6 && e.t < t1 - 1e-6; }).map(function (e) { var c = {}; for (var k in e) c[k] = e[k]; c.t = e.t - t0; return c; });
      if (fromBar === 0 && nBars === bars) { ev = ev.map(function (e) { e.t += 4 * spb; return e; }); for (var c = 0; c < 4; c++) ev.push({ t: c * spb, perc: c ? 'click' : 'accent', vel: 0.6 }); }
      return ev;
    }
    PN._cpEvents = events;      // tests
    function scoreQ(q, ans) {      // ans[b] = [tok] or [tok, tok] (null = not written) → {right, total, marks: [[bool…] a bar]}
      var right = 0, total = 0, marks = [];
      q.prog.forEach(function (bb, b) {
        var a = ans[b] || [null], mk = [];
        total += bb.length;
        if (bb.length === 1) { var ok = a.every(function (x) { return same(x, bb[0]); }); if (ok) right++; mk.push(ok); }
        else bb.forEach(function (t, h) { var ok2 = a.length === 2 ? same(a[h], t) : (h === 0 && same(a[0], t)); if (ok2) right++; mk.push(ok2); });
        marks.push(mk);
      });
      return { right: right, total: total, marks: marks };
    }
    PN._cpScore = scoreQ;      // tests
    var intro = '每题是一段没听过的原创录音（陪练乐队加一条旋律），8 小节，' + (L68 ? '有斜杠和弦、副属和弦（例如 C 大调的 A7、E7、D7）和借用和弦（iv、♭VI、♭VII）' : '四个和弦一循环为主，有斜杠和弦') + '；有的小节有两个和弦（各两拍）。' +
      '点一个小节，再点下面的和弦；一小节两个和弦的，先点那一小节的“两个和弦”，再分别写。按和弦位置计分：根音和大小都对才算对（七和弦按三和弦算，斜杠后面的低音不计）。' +
      (needSplit ? '一小节两个和弦的地方，至少要有一处两个和弦都写对（各两拍），不然这一题不算。' : '') + (needOut ? '副属、借用这些调外的和弦，至少要写对一半，不然这一题不算。' : '') + (minutes ? '每题要在 ' + minutes + ' 分钟以内交卷（可以暂停），超时这一题不算。' : '') +
      (cpPass ? '开始以后，这一道一直留到交卷：刷新、关掉页面都不换题；中途点“■ 结束”记一次没合格；手疼点“疼痛，停下（这一道作废）”，不记成绩，下一次是新题。' : '');      // E170
    /* 7q E198 (第 67、68 课 ★ 扒和弦): the question kept (E170) is today's only — one begun on an earlier day, neither handed in, ended
       nor voided (those clear it), was seen and left: as E87, one fail when it is found (the page opened again), and a new question.
       Kept over the days it would be one to think over at leisure (and its clock, which counts time away, long past) */
    var staleN = '';
    if (cpPass) try {
      var sv0 = JSON.parse(localStorage.getItem(QKEY) || 'null');
      if (sv0 && sv0.q && sv0.d && sv0.d < cpDay()) {
        qClear();
        if (PN.records) PN.records.attempt(cpPass, false, { swap: 1, stale: sv0.d }, { part: cpPart || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') });
        var dz = sv0.d.split('-'); staleN = (+dz[1]) + ' 月 ' + (+dz[2]) + ' 日开始的那一道没交卷：记了一次没合格（看过题不交，第二天换一道，等于挑题）。下一次点“开始”是一道新题。';
      }
    } catch (e) { }
    var qzCp = PN.Quiz(box, { title: '扒和弦：听 8 小节的录音，写出每个和弦（有的小节两个）', n: n, acc: num(box, 'acc', 0.8), noteScore: true, scoreUnit: '和弦', passId: box.getAttribute('data-pass') || '', intro: intro, noFlip: true,      // E133: answered on the screen      // E118: the quiz writes “个” itself
      painVoid: !!cpPass, onEnd: function () { qClear(); },      // E170
      next: function () {
        var sv = qLoad(), q = sv ? sv.q : makeQ(), ans = [], sel = { b: 0, h: 0 }, done = false, tk = 0, slots = [], warn = null; PN._cpCur = q;      // tests      // E170: today's question again
        // E107 ②: the clock can pause (as pn-harm, pn-sheet): paused, the recording stops and the bars and answer buttons are put away
        var acc = sv ? sv.acc || 0 : 0, runT = sv ? (sv.run === null || sv.run === undefined ? null : sv.run) : Date.now(), work = null, pauseB = null, pauseN = null;      // E170: Date.now (kept over a reload)
        function usedMs() { return acc + (runT !== null ? Date.now() - runT : 0); }
        function keep() { if (!done) qSave({ d: cpDay(), q: q, ans: ans, acc: acc, run: runT }); }      // E170
        function setPause(p) {
          if (p && runT !== null) { acc += Date.now() - runT; runT = null; if (MT.stopAll) MT.stopAll(); }
          else if (!p && runT === null) runT = Date.now();
          keep();
          var paused = runT === null, op = box.querySelector('.pn-opts');
          if (work) work.style.display = paused ? 'none' : ''; if (op) op.style.display = paused ? 'none' : '';
          if (pauseB) pauseB.textContent = paused ? '▶ 继续' : '‖ 暂停'; if (pauseN) pauseN.textContent = paused ? '暂停中：录音和作答先收起来，歇的时间不算。' : '';
        }
        q._pause = setPause; q._used = usedMs;      // tests
        for (var b = 0; b < bars; b++) ans.push(sv && sv.ans && sv.ans[b] ? sv.ans[b] : [null]);
        keep();
        var labels = BTN.map(function (t) { return sym(t, q.pc, q.spell); }).concat(['交卷']);
        function lab(t) { return t ? (useNum ? CP_NUM[t] + '（' + sym(t, q.pc, q.spell) + '）' : sym(t, q.pc, q.spell)) : '?'; }
        function refresh() {
          slots.forEach(function (sl, b) {
            sl.box.innerHTML = '';
            ans[b].forEach(function (a, h) {
              var bt = el('button', 'pn-btn' + (sel.b === b && sel.h === h && !done ? ' on' : ''), (b + 1) + (ans[b].length === 2 ? (h ? 'b' : 'a') : '') + ' · ' + lab(a));
              if (done && sl.marks) { bt.style.background = sl.marks[h] ? '#e3f3e6' : '#fbe3e3'; }
              bt.onclick = function () { if (done) return; sel = { b: b, h: h }; refresh(); };
              sl.box.appendChild(bt);
            });
            sl.two.textContent = ans[b].length === 2 ? '一个和弦' : '两个和弦';
          });
          var ob = box.querySelectorAll('.pn-opts button'); for (var k = 0; k < BTN.length && k < ob.length; k++) ob[k].textContent = useNum ? CP_NUM[BTN[k]] : labels[k];
        }
        function nextEmpty() { for (var b = 0; b < bars; b++) for (var h = 0; h < ans[b].length; h++) if (!ans[b][h]) return { b: b, h: h }; return sel; }
        return {
          prompt: function (st) {
            st.appendChild(el('div', 'pn-note', (KEYZH[q.key] || q.key) + ' 大调，4/4，♩=' + q.bpm + '（' + (CD_STYLE[q.style] || q.style) + '）'));
            var r1 = el('div', 'pn-row'), bAll = el('button', 'pn-btn', '▶ 播放（先数一小节）'), bSlow = el('button', 'pn-btn', '▶ 慢放（× 0.8）'), bStop = el('button', 'pn-btn', '■ 停'), clock = el('span', 'pn-note', '');
            bAll.onclick = function () { playEvents(events(q, 1, 0, bars)); }; bSlow.onclick = function () { playEvents(events(q, 0.8, 0, bars)); }; bStop.onclick = function () { if (MT.stopAll) MT.stopAll(); };
            work = el('div', '');
            [bAll, bSlow, bStop].forEach(function (x) { r1.appendChild(x); }); work.appendChild(r1);
            if (minutes) { var rc = el('div', 'pn-row'); rc.appendChild(clock); pauseB = el('button', 'pn-btn sm', '‖ 暂停'); pauseB.onclick = function () { if (!done) setPause(runT !== null); }; rc.appendChild(pauseB); pauseN = el('span', 'pn-note', ''); rc.appendChild(pauseN); st.appendChild(rc); }
            st.appendChild(work);
            var r2 = el('div', 'pn-row');
            for (var b = 0; b < bars; b++) (function (b) {
              var w = el('span', ''), bx = el('span', ''), two = el('button', 'pn-btn sm', '两个和弦'), pb = el('button', 'pn-btn sm', '▶');
              two.onclick = function () { if (done) return; ans[b] = ans[b].length === 2 ? [ans[b][0]] : [ans[b][0], null]; sel = { b: b, h: ans[b].length - 1 }; refresh(); keep(); };
              pb.title = '只放第 ' + (b + 1) + ' 小节'; pb.onclick = function () { playEvents(events(q, 1, b, 1)); };
              w.appendChild(bx); w.appendChild(two); w.appendChild(pb); r2.appendChild(w); slots.push({ box: bx, two: two });
            })(b);
            work.appendChild(r2);
            var r3 = el('div', 'pn-row'), bn = el('button', 'pn-btn sm', '改用数字作答（1 4 5 6m）');
            bn.onclick = function () { useNum = !useNum; bn.textContent = useNum ? '改用字母作答' : '改用数字作答（1 4 5 6m）'; refresh(); };
            r3.appendChild(bn); work.appendChild(r3);
            warn = el('div', 'pn-note', ''); work.appendChild(warn);
            if (minutes) tk = setInterval(function () {
              if (!document.body.contains(clock) || done) { clearInterval(tk); return; }
              var s0 = Math.floor(usedMs() / 1000); clock.textContent = '已用 ' + Math.floor(s0 / 60) + ':' + ('0' + s0 % 60).slice(-2) + '（' + minutes + ' 分钟以内' + (runT === null ? '，暂停中' : '') + '）';
            }, 1000);
            if (sv) st.appendChild(el('div', 'pn-note', '这一道今天已经开始了，接着做：刷新、关掉页面都不换题' + (minutes ? '，计时照算（离开的时间也算，要歇先点“‖ 暂停”）' : '') + '。'));      // E170
            if (runT === null) setPause(true);      // E170: it was paused
            refresh(); setTimeout(refresh, 0);
            setTimeout(function () { if (!done && runT !== null) playEvents(events(q, 1, 0, bars)); }, 150);
          },
          options: labels,
          correct: function (i) {
            if (done || runT === null) return 'pending';      // E107: nothing is answered while paused
            if (i < BTN.length) { ans[sel.b][sel.h] = BTN[i]; sel = nextEmpty(); warn.textContent = ''; refresh(); keep(); return 'pending'; }
            var empty = 0; ans.forEach(function (a) { a.forEach(function (x) { if (!x) empty++; }); });
            if (empty) { warn.textContent = '还有 ' + empty + ' 个和弦没写。'; return 'pending'; }
            done = true; clearInterval(tk); qClear();      // E170
            var sc = scoreQ(q, ans); slots.forEach(function (sl, b) { sl.marks = sc.marks[b].length === ans[b].length ? sc.marks[b] : ans[b].map(function (x, h) { return !!sc.marks[b][Math.min(h, sc.marks[b].length - 1)]; }); });
            q.usedMs = usedMs(); q.over = minutes ? q.usedMs / 1000 > minutes * 60 : false; q.right = sc.right; q.ans = ans.map(function (a) { return a.slice(); });
            q.splitMiss = needSplit && q.prog.some(function (bb) { return bb.length === 2; }) &&
              !q.prog.some(function (bb, b) { return bb.length === 2 && ans[b].length === 2 && sc.marks[b][0] && sc.marks[b][1]; });      // E107 ①
            var oPos = []; q.prog.forEach(function (bb, b) { bb.forEach(function (t, h) { if (OUTK[t]) oPos.push(sc.marks[b][h] ? 1 : 0); }); });
            q.outN = oPos.length; q.outRight = oPos.reduce(function (s, x) { return s + x; }, 0);
            q.outMiss = needOut && q.outN > 0 && q.outRight * 2 < q.outN;      // E124
            refresh();
            return { right: q.over || q.splitMiss || q.outMiss ? 0 : sc.right, total: sc.total };
          },
          explain: function () {
            var txt = q.prog.map(function (bb) { return bb.map(function (t) { return sym(t, q.pc, q.spell); }).join(' '); }).join(' | ');
            var sec = Math.round((q.usedMs !== undefined ? q.usedMs : usedMs()) / 1000);
            var why = [];
            if (q.splitMiss) why.push('一小节两个和弦的地方一处都没写对（两个和弦都要对，各两拍）');
            if (q.outMiss) why.push('调外的和弦（副属、借用）' + q.outN + ' 个只写对了 ' + q.outRight + ' 个（要至少对一半）');      // E124
            return '答案：| ' + txt + ' |' + (q.over ? '；超时：用了 ' + Math.floor(sec / 60) + ' 分 ' + (sec % 60) + ' 秒（要求 ' + minutes + ' 分钟以内），这一题不算（写对了 ' + q.right + ' 个）' :
              why.length ? '；' + why.join('；') + '，这一题不算（写对了 ' + q.right + ' 个）' : '');
          },
          answerAbc: (function () {
            var abcBars = [];
            for (var b = 0; b < bars; b++) {
              var inb = q.mel.filter(function (x) { return x.t >= b * 4 - 1e-9 && x.t < (b + 1) * 4 - 1e-9; }), s0 = '';
              inb.forEach(function (x, k) {
                var rel = x.t - b * 4, h = q.prog[b].length === 2 && Math.abs(rel - 2) < 1e-9 ? 1 : (Math.abs(rel) < 1e-9 ? 0 : -1);
                var L8 = x.d * 2, pv = inb[k - 1], join = pv && pv.d < 1 - 1e-9 && x.d < 1 - 1e-9 && Math.floor(pv.t - b * 4 + 1e-9) === Math.floor(rel + 1e-9);
                s0 += (k && !join ? ' ' : '') + (h >= 0 ? '"' + sym(q.prog[b][h], q.pc, q.spell) + '"' : '') + PN.midiToAbc(x.m, q.spell).replace(/[\^_=]/g, '') + (L8 === 1 ? '' : String(L8));
              });
              abcBars.push(s0);
            }
            return 'X:1\nM:4/4\nL:1/8\nK:' + q.key + '\n' + abcBars.slice(0, 4).join(' | ') + ' |\n' + abcBars.slice(4).join(' | ') + ' |]';
          })()
        };
      } });
    if (staleN) { var sw0 = el('div', 'pn-warn', staleN), hd0 = box.querySelector('.pn-head'); box.insertBefore(sw0, hd0 ? hd0.nextSibling : box.firstChild); }      // E198
    return qzCp;
  }
  function chordDictation(box) {
    var lesson = num(box, 'lesson', 50), n = num(box, 'n', 1), bars = 8, minutes = num(box, 'time', 0);
    var set = str(box, 'set', '').split(/\s+/).filter(function (x) { return CD_NUM[x]; }), focus = str(box, 'focus', '');
    if (!set.length) {
      CD_ADD.forEach(function (a) { if (lesson >= a[0]) { set = set.concat(a[1]); if (lesson === a[0] && a[0] > 50) focus = focus || a[1][0]; } });
      if (!set.length) set = CD_ADD[0][1].slice();
    }
    if (CD_NUM[focus] === undefined || set.indexOf(focus) < 0) focus = '';
    set = CD_ORDER.filter(function (x) { return set.indexOf(x) >= 0; });
    var keys = str(box, 'keys', 'C G F D').split(/\s+/).filter(function (k) { return KEYPC[k] !== undefined; }); if (!keys.length) keys = ['C'];
    var styles = str(box, 'style', 'pop8').split(/\s+/).filter(function (x) { return PN.BAND_STYLES && PN.BAND_STYLES[x] && x !== 'drums'; }); if (!styles.length) styles = ['pop8'];
    var numbersOK = box.getAttribute('data-numbers') === '1' || (box.getAttribute('data-numbers') !== '0' && lesson >= 57), useNum = false;
    var melodyOn = box.getAttribute('data-melody') !== '0';
    function chLetter(deg, pc, spell) { var g = DEG[deg]; return CH_NAMES[spell][(pc + g[0]) % 12] + (g[1] === 'min' ? 'm' : ''); }
    function shown(deg, q) { var l = chLetter(deg, q.pc, q.spell).replace('b', '♭').replace('#', '♯'); return useNum ? CD_NUM[deg] + '（' + l + '）' : l; }
    function makeQ() {
      var key = rnd(keys), pc = KEYPC[key], spell = /b|F/.test(key) ? 'flat' : 'sharp', style = rnd(styles), meter = PN.bandMeter(style), mi = PN.meterInfo(meter);
      var prog = chordProg(set, bars, focus) || ['I', 'IV', 'V', 'vi', 'IV', 'I', 'V', 'I'];
      var bpm = num(box, 'bpm', 0) || (style === 'six8' ? 52 : style === 'twelve8' ? 56 : 80);
      var mel = melodyOn ? cdMelody(prog, pc, meter) : [];
      // the answer on a staff: the melody with the chord symbols (or the symbols over whole-bar rests)
      var B = PN.barInfo(meter).bar, abcBars = [];
      for (var b = 0; b < bars; b++) {
        var inb = mel.filter(function (x) { return x.t >= b * B - 1e-9 && x.t < (b + 1) * B - 1e-9; }), sym = '"' + chLetter(prog[b], pc, spell) + '"';
        var grp = mi.compound ? 1.5 : 1, s0 = '';      // beam the eighths of one beat (a dotted quarter in 6/8, 12/8)
        inb.forEach(function (x, k) {
          var L8 = x.d * 2, pv = inb[k - 1], join = pv && pv.d < grp - 1e-9 && x.d < grp - 1e-9 && Math.floor((pv.t - b * B) / grp + 1e-9) === Math.floor((x.t - b * B) / grp + 1e-9);
          s0 += (k && !join ? ' ' : '') + (k ? '' : sym) + PN.midiToAbc(x.m, spell).replace(/[\^_=]/g, '') + (L8 === 1 ? '' : String(L8));
        });
        abcBars.push(inb.length ? s0 : sym + 'z' + (B * 2));
      }
      var abc = 'X:1\nM:' + meter + '\nL:1/8\nK:' + key + '\n' + abcBars.slice(0, 4).join(' | ') + ' |\n' + abcBars.slice(4).join(' | ') + ' |]';
      return { key: key, pc: pc, spell: spell, style: style, meter: meter, compound: !!mi.compound, bpm: bpm, prog: prog, mel: mel, abc: abc, B: B };
    }
    PN._chordQ = makeQ;      // tests
    function events(q, factor, fromBar, nBars) {
      var bpm = q.bpm * factor, spq = 60 / bpm / (q.compound ? 1.5 : 1), barSec = q.B * spq, beats = PN.meterInfo(q.meter).beats, beatSec = 60 / bpm;
      var ev = PN.bandEvents({ style: q.style, prog: q.prog.join(' '), keyPc: q.pc, bpm: bpm, bars: bars });
      q.mel.forEach(function (x) { ev.push({ t: x.t * spq, m: x.m, d: x.d * spq * 0.9, vel: 0.5 }); });
      var t0 = fromBar * barSec, t1 = (fromBar + nBars) * barSec;
      ev = ev.filter(function (e) { return e.t >= t0 - 1e-6 && e.t < t1 - 1e-6; }).map(function (e) { var c = {}; for (var k in e) c[k] = e[k]; c.t = e.t - t0; return c; });
      if (fromBar === 0 && nBars === bars) {      // the whole of it: one bar of clicks first
        ev = ev.map(function (e) { e.t += beats * beatSec; return e; });
        for (var c = 0; c < beats; c++) ev.push({ t: c * beatSec, perc: c ? 'click' : 'accent', vel: 0.6 });
      }
      return ev;
    }
    PN._chordEvents = events;      // tests
    /* 阶段 7 第 2e 批 E65 (R2B 建议 4): data-score="middle" — bars 1 and 8 are I (filled in, not scored): only the 6 bars between count
       (data-acc of those 6: "4 of 6" is data-acc="0.66"), and of the minor chords (ii iii vi) the question has there at least one must be
       right, else the question does not count */
    var middle = str(box, 'score', '') === 'middle';
    var intro = '每题是一段没听过的原创录音（陪练乐队加一条旋律），8 小节，每小节一个和弦；第 1 小节和第 8 小节是 I' + (middle ? '（已经填好）' : '') + '。这一组的和弦：' + set.join(' ') +
      '。点一个小节的格子，再点下面的和弦；' + (middle ? '中间 6 个' : '8 个') + '都写好，点“交卷”。根音和大小（大三、小三）都对才算对，' +
      (middle ? '只按中间 6 小节计分；题里有小三和弦（ii、iii、vi）的，至少要对一个，不然这一题不算。' : '按小节计分。') + (minutes ? '每题要在 ' + minutes + ' 分钟以内交卷，超时这一题不算。' : '');
    return PN.Quiz(box, { title: '扒和弦：听 8 小节的录音，写出每小节的和弦', n: n, acc: num(box, 'acc', 0.7), noteScore: true, scoreUnit: '小节',
      passId: box.getAttribute('data-pass') || '', intro: intro,
      next: function () {
        var q = makeQ(), ans = [], sel = 0, done = false, t0 = performance.now(), tk = 0; PN._chordCur = q;      // tests
        for (var b = 0; b < bars; b++) ans.push(middle && (b === 0 || b === bars - 1) ? 'I' : null);      // E65: given
        if (middle) sel = 1;
        var labels = set.map(function (d) { return shown(d, q); }).concat(['交卷']), slots = [], warn = null;
        function refresh() {
          slots.forEach(function (sl, b) { sl.btn.textContent = (b + 1) + ' · ' + (ans[b] ? shown(ans[b], q) : '?'); sl.btn.classList.toggle('on', b === sel && !done); });
          var ob = box.querySelectorAll('.pn-opts button'); for (var k = 0; k < set.length && k < ob.length; k++) ob[k].textContent = shown(set[k], q);
        }
        function nextEmpty(from) { for (var k = 1; k <= bars; k++) { var j = (from + k) % bars; if (!ans[j] && !(middle && (j === 0 || j === bars - 1))) return j; } return from; }
        return {
          prompt: function (st) {
            st.appendChild(el('div', 'pn-note', (q.key === 'Bb' ? '♭B' : q.key) + ' 大调，' + q.meter + '，' + (q.compound ? '♩.=' : '♩=') + q.bpm + '（' + (CD_STYLE[q.style] || q.style) + '）'));
            var r1 = el('div', 'pn-row'), bAll = el('button', 'pn-btn', '▶ 播放（先数一小节）'), bSlow = el('button', 'pn-btn', '▶ 慢放（× 0.8）'), bStop = el('button', 'pn-btn', '■ 停'), clock = el('span', 'pn-note', '');
            bAll.onclick = function () { playEvents(events(q, 1, 0, bars)); };
            bSlow.onclick = function () { playEvents(events(q, 0.8, 0, bars)); };
            bStop.onclick = function () { if (MT.stopAll) MT.stopAll(); };
            [bAll, bSlow, bStop, clock].forEach(function (x) { r1.appendChild(x); }); st.appendChild(r1);
            var r2 = el('div', 'pn-row');
            for (var b = 0; b < bars; b++) (function (b) {
              var w = el('span', ''), sb = el('button', 'pn-btn', ''), pb = el('button', 'pn-btn sm', '▶');
              sb.onclick = function () { if (done || (middle && (b === 0 || b === bars - 1))) return; sel = b; refresh(); };
              pb.title = '只放第 ' + (b + 1) + ' 小节'; pb.onclick = function () { playEvents(events(q, 1, b, 1)); };
              w.appendChild(sb); w.appendChild(pb); r2.appendChild(w); slots.push({ btn: sb });
            })(b);
            st.appendChild(r2);
            if (numbersOK) {
              var r3 = el('div', 'pn-row'), bn = el('button', 'pn-btn sm', '改用数字作答（1 4 5 6m）');
              bn.onclick = function () { useNum = !useNum; bn.textContent = useNum ? '改用字母作答' : '改用数字作答（1 4 5 6m）'; refresh(); };
              r3.appendChild(bn); st.appendChild(r3);
            }
            warn = el('div', 'pn-note', ''); st.appendChild(warn);
            if (minutes) tk = setInterval(function () {
              if (!document.body.contains(clock) || done) { clearInterval(tk); return; }
              var s0 = Math.floor((performance.now() - t0) / 1000); clock.textContent = '已用 ' + Math.floor(s0 / 60) + ':' + ('0' + s0 % 60).slice(-2) + '（' + minutes + ' 分钟以内）';
            }, 1000);
            refresh(); setTimeout(refresh, 0);      // the slots now, the option buttons (added by PN.Quiz after the prompt) next
            setTimeout(function () { if (!done) playEvents(events(q, 1, 0, bars)); }, 150);
          },
          options: labels,
          correct: function (i) {
            if (done) return 'pending';
            if (i < set.length) { ans[sel] = set[i]; sel = nextEmpty(sel); warn.textContent = ''; refresh(); return 'pending'; }
            var empty = ans.filter(function (x) { return !x; }).length;
            if (empty) { warn.textContent = '还有 ' + empty + ' 个小节没写。'; return 'pending'; }
            done = true; clearInterval(tk);
            var right = 0, scored = 0, minors = 0, minorsOK = 0;
            ans.forEach(function (a, b) {
              var given = middle && (b === 0 || b === bars - 1);
              if (!given) { scored++; if (/^(ii|iii|vi)$/.test(q.prog[b])) { minors++; if (a === q.prog[b]) minorsOK++; } }
              if (a === q.prog[b]) { if (!given) right++; slots[b].btn.classList.add('ok'); } else { slots[b].btn.style.background = '#fbe3e3'; slots[b].btn.style.borderColor = '#d26a6a'; }
            });
            if (!middle) { right = ans.filter(function (a, b) { return a === q.prog[b]; }).length; scored = bars; }
            q.over = minutes ? (performance.now() - t0) / 1000 > minutes * 60 : false; q.right = right; q.ans = ans.slice();
            q.noMinor = middle && minors > 0 && minorsOK === 0;      // E65
            refresh();
            return { right: q.over || q.noMinor ? 0 : right, total: scored };
          },
          explain: function () {
            var wrong = []; q.ans.forEach(function (a, b) { if (a !== q.prog[b]) wrong.push('第 ' + (b + 1) + ' 小节（你写的 ' + shown(a, q) + '）'); });
            var sec = Math.round((performance.now() - t0) / 1000);
            return '答案：| ' + q.prog.map(function (d) { return shown(d, q); }).join(' | ') + ' |' + (wrong.length ? '；写错的：' + wrong.join('、') : '') +
              (q.over ? '；超时：用了 ' + Math.floor(sec / 60) + ' 分 ' + (sec % 60) + ' 秒（要求 ' + minutes + ' 分钟以内），这一题不算（写对了 ' + q.right + ' 个小节）' : '') +
              (q.noMinor && !q.over ? '；题里的小三和弦一个都没对，这一题不算（中间 6 小节写对了 ' + q.right + ' 个）' : '');
          },
          answerAbc: q.abc
        };
      } });
  }
  /* 第 5 批 E29 (第 67 课 ★“低音听写 4 段 ≥ 85%”，维护块的低音听写): pn-dict data-kind="bass" data-bars="4" (or 8). Each question an
     original stretch of the band (drums, chords) with a bass line: a four-chord loop (data-prog, numbers like "1-5-6-4"; default the
     four of 第 61 课 1-5-6-4 1-6-4-5 6-4-1-5 4-5-3-6), 8 bars = a loop, then another (E109 ①; the intro says so: E138); in a key from data-keys (default the nine major keys).
     The bass: the chord's root on beat 1 (each in the octave nearest the one before, every 4 bars put by whole octaves into G1–G3:
     第 6 批之后 E108; it was C2–B2, so C → G went up a fifth), in about half the bars a second note on beat
     3 — the root an octave away, the fifth, or a step leading to the next root (a passing / approach tone of the key); the last bar
     the tonic alone. Played: a bar of clicks, the band with the bass, a bar's rest, then the bass alone; “再听一遍” both again,
     “只听低音” the bass. The first note is given; the learner plays the rest in order (any octave: the note name is what counts; the
     rhythm is not asked). Every note right or wrong (PN.Quiz noteScore); data-acc (default 0.85), data-n (default 4), data-bpm (80),
     data-style (pop8; any 4/4 or 3/4 band style), data-pass / data-mark. Without data-bars as before (white keys C2–C3). */
  var BD_LOOPS = ['1-5-6-4', '1-6-4-5', '6-4-1-5', '4-5-3-6'], BD_DEG = { 1: 'I', 2: 'ii', 3: 'iii', 4: 'IV', 5: 'V', 6: 'vi' };
  function bassDictation(box) {
    var bars = num(box, 'bars', 4) >= 8 ? 8 : 4, n = num(box, 'n', 4), passing = box.getAttribute('data-passing') === '1';
    var bpmS = str(box, 'bpm', '80'), bpmR = /^(\d+)-(\d+)$/.exec(bpmS), bpm = +bpmS || 80;      // "72-96": a tempo drawn for every question
    var keys = str(box, 'keys', str(box, 'key', 'C G D F A E Bb Eb Ab')).replace(/♭/g, 'b').replace(/♯/g, '#').split(/\s+/).filter(function (k) { return KEYPC[k] !== undefined; }); if (!keys.length) keys = ['C'];
    // a chord: 1–6, a slash chord "5/7" (the bass on the key's 7th: G/B in C)
    var loops = str(box, 'prog', BD_LOOPS.join(' ')).split(/\s+/).filter(function (x) { return /^[1-6](\/[1-7])?(-[1-6](\/[1-7])?){3}$/.test(x); }); if (!loops.length) loops = BD_LOOPS.slice();
    var styles = str(box, 'style', 'pop8').split(/\s+/).filter(function (x) { return PN.BAND_STYLES && PN.BAND_STYLES[x] && x !== 'drums' && /^(4|3)\/4$/.test(PN.bandMeter(x)); }); if (!styles.length) styles = ['pop8'];
    var cur = null, target = [], pos = 0, right = 0;
    function line(prog, pc, B, sl) {      // [{t (beats), d, m}]; sl[b] = the slash bass's degree (1–7) or null
      var out = [], prev = null, scale = MAJ.map(function (x) { return (pc + x) % 12; });
      // 第 6 批之后 E108: as the band's "near" bass — each note in the octave nearest the one before (a tritone down), made without
      // bounds, the whole line then moved by octaves into G1–G3 (C2–B2 could not go down: C → G went up a fifth)
      function near(tone, ref) { var m; if (ref === null) return 48 + tone; m = 36 + tone; while (m - ref >= 6) m -= 12; while (ref - m > 6) m += 12; return m; }
      function bassPc(b) { return sl[b] ? (pc + MAJ[sl[b] - 1]) % 12 : (pc + DEG[prog[b]][0]) % 12; }
      prog.forEach(function (deg, b) {
        var r = near(bassPc(b), prev), last = b === prog.length - 1, nx = prog[b + 1];
        if (last || !passing || sl[b] || Math.random() < 0.45) { out.push({ t: b * B, d: B, m: r }); prev = r; return; }      // one note a bar unless data-passing="1"
        var nr = near(bassPc(b + 1), r), kind = rnd(['oct', 'fifth', 'step', 'step']), m2 = null;
        if (kind === 'oct') m2 = rnd([r + 12, r - 12]);
        else if (kind === 'fifth') { m2 = rnd([r + 7, r - 5]); }
        else {      // a key's note a step from the next root, on the side the line comes from (a passing tone when the roots are a third apart)
          var cands = [];
          for (var x = nr - 2; x <= nr + 2; x++) if (x !== nr && x !== r && scale.indexOf(((x % 12) + 12) % 12) >= 0 && (nr > r ? x < nr : nr < r ? x > nr : true)) cands.push(x);
          m2 = cands.length ? rnd(cands) : null;
        }
        if (m2 === null) { out.push({ t: b * B, d: B, m: r }); prev = r; return; }
        var half = B === 4 ? 2 : 2;      // 4/4: beat 1 and beat 3; 3/4: beat 1 (2 beats) and beat 3
        out.push({ t: b * B, d: half, m: r }); out.push({ t: b * B + half, d: B - half, m: m2 }); prev = m2;
      });
      // E108: every 4 bars moved by whole octaves into G1–G3 (an octave jump only where 4 bars start, when the line would leave it)
      var fit = PN.fitLine ? PN.fitLine(out.map(function (x) { return x.m; }), out.map(function (x) { return Math.floor(x.t / B / 4 + 1e-9); }), 31, 55) : null;
      out.forEach(function (x, k) { if (fit) x.m = fit[k]; while (x.m < 31) x.m += 12; while (x.m > 55) x.m -= 12; });
      return out;
    }
    function makeQ() {
      var key = rnd(keys), pc = KEYPC[key], spell = /b|F/.test(key) ? 'flat' : 'sharp', style = rnd(styles), meter = PN.bandMeter(style), B = PN.barInfo(meter).bar;
      var lp = rnd(loops).split('-'), loop = lp.map(function (d) { return BD_DEG[d.charAt(0)]; }), lsl = lp.map(function (d) { return /\//.test(d) ? +d.split('/')[1] : null; });
      var prog = loop.slice(), sl = lsl.slice(), lpName = lp.join('-');
      if (bars === 8) {      // 第 6 批之后 E109 ①: the second four bars are not the first again — another loop, or (one loop only) one chord changed
        var others = loops.filter(function (x) { return x !== lpName; });
        if (others.length) { var lp2 = rnd(others).split('-'); prog = prog.concat(lp2.map(function (d) { return BD_DEG[d.charAt(0)]; })); sl = sl.concat(lp2.map(function (d) { return /\//.test(d) ? +d.split('/')[1] : null; })); lpName += ' ' + lp2.join('-'); }
        else {
          var p2 = loop.slice(), s2 = lsl.slice(), at = ri(0, 2), alt = ['I', 'ii', 'IV', 'V', 'vi'].filter(function (d) { return d !== p2[at] && d !== p2[at + 1] && (at === 0 || d !== p2[at - 1]) && d !== loop[3]; });
          if (alt.length) { p2[at] = rnd(alt); s2[at] = null; }
          prog = prog.concat(p2); sl = sl.concat(s2); lpName += ' ' + p2.map(function (d) { return CD_NUM[d] || d; }).join('-');
        }
      }
      var qb = bpmR ? ri(Math.min(+bpmR[1], +bpmR[2]), Math.max(+bpmR[1], +bpmR[2])) : bpm;
      var bl = line(prog, pc, B, sl), N0 = CH_NAMES[spell];
      var syms = prog.map(function (d, b) { var g = DEG[d]; return N0[(pc + g[0]) % 12] + (g[1] === 'min' ? 'm' : '') + (sl[b] ? '/' + N0[(pc + MAJ[sl[b] - 1]) % 12] : ''); });
      return { key: key, pc: pc, spell: spell, style: style, meter: meter, B: B, prog: prog, slash: sl, syms: syms, bass: bl, loop: lpName, bpm: qb };
    }
    PN._bassQ = makeQ;      // tests
    function events(q, which) {      // 'both': clicks, the band with the bass, a bar's rest, the bass alone; 'bass': the bass alone
      var bpm = q.bpm, spb = 60 / bpm, beats = PN.meterInfo(q.meter).beats, barSec = q.B * spb, ev = [], t0 = 0;
      var bassEv = q.bass.map(function (x) { return { t: x.t * spb, m: x.m, d: x.d * spb * 0.92, vel: 0.72 }; });
      if (which === 'both') {
        for (var c = 0; c < beats; c++) ev.push({ t: c * spb, perc: c ? 'click' : 'accent', vel: 0.6 });
        t0 = beats * spb;
        PN.bandEvents({ style: q.style, prog: q.syms.join(' '), keyPc: q.pc, bpm: bpm, bars: bars, mute: { bass: true } }).forEach(function (e) { var c2 = {}; for (var k in e) c2[k] = e[k]; c2.t = e.t + t0; ev.push(c2); });
        bassEv.forEach(function (e) { ev.push({ t: e.t + t0, m: e.m, d: e.d, vel: e.vel }); });
        t0 += (bars + 1) * barSec;
      }
      bassEv.forEach(function (e) { ev.push({ t: e.t + t0, m: e.m, d: e.d, vel: e.vel }); });
      return ev;
    }
    PN._bassEvents = events;      // tests
    function nm(m, spell) { var s0 = PN.midiToAbc(m, spell), L = s0.replace(/[\^_=,']/g, '').toUpperCase(), acc = /\^/.test(s0) ? '♯' : /_/.test(s0) ? '♭' : ''; return acc + L + (Math.floor(m / 12) - 1); }
    var KZ = { C: 'C', G: 'G', D: 'D', A: 'A', E: 'E', F: 'F', Bb: '♭B', Eb: '♭E', Ab: '♭A' };
    /* 第 6 批之后 E109 ①: a measured box (data-pass) remembers on this device the lines it has given (key, chords, the bass with its
       rhythm) and gives one not given yet (when none is left, the record starts again, as E68). ② the keys are an answer only when
       “试音” is off; “↶ 撤销” takes the last note back; after the last note “交卷” hands it in (until then it can be changed) */
    var bPass = box.getAttribute('data-pass') || '', SEENB = bPass ? 'pn-bass-seen-' + bPass + (box.getAttribute('data-part') ? '-' + box.getAttribute('data-part') : '') : null;
    function sigB(q) { return q.key + '|' + q.loop + '|' + q.bass.map(function (x) { return x.m + '@' + x.t; }).join(','); }
    function drawB() {
      var q = makeQ(); if (!SEENB) return q;
      var sn = []; try { sn = JSON.parse(localStorage.getItem(SEENB) || '[]'); } catch (e) { sn = []; }
      for (var k = 0; k < 60 && sn.indexOf(sigB(q)) >= 0; k++) q = makeQ();
      if (sn.indexOf(sigB(q)) >= 0) sn = [];      // all given: from the start again
      sn.push(sigB(q)); try { localStorage.setItem(SEENB, JSON.stringify(sn.slice(-400))); } catch (e) { }
      return q;
    }
    var quizB = null, answers = [], trial = false, aRow = null;
    function paintA() {
      if (!aRow) return;
      var need = target.length - 1, done = answers.length >= need;
      aRow.st.textContent = trial ? '试音中：按的键不算答案（点“■ 结束试音”回到作答）。' : '已答 ' + answers.length + ' / ' + need + ' 个' + (answers.length ? '：' + answers.map(function (m) { return nm(m, cur.spell); }).join(' ') : '') + (done ? '。都弹完了：可以撤销再改，也可以交卷。' : '');
      aRow.tb.textContent = trial ? '■ 结束试音' : '试音（不算）'; aRow.ub.disabled = !answers.length; aRow.sb.style.display = done ? '' : 'none';
    }
    quizB = PN.Quiz(box, { title: '低音听写：听 ' + bars + ' 小节的乐队，在琴上（或屏幕键盘上）按顺序弹出低音', n: n, acc: num(box, 'acc', 0.85), noteScore: true,
      inputMode: 'keys', kbd: [31, 57], passId: box.getAttribute('data-pass') || '', noFlip: true,      // E108: from G1; E156: no “改判”
      intro: '每题是一段没听过的原创乐队（鼓、和弦、贝斯），' + bars + ' 小节，' + (bars === 8 ? (loops.length > 1 ? '前 4 小节一条四个和弦的循环，后 4 小节换一条' : '前 4 小节一条四个和弦的循环，后 4 小节换掉其中一个和弦') : '四个和弦一循环') + '。先放一遍乐队，再只放低音。第一个音会先告诉你，接着按顺序弹出后面的低音（哪个八度都行，节奏不用答）；每个音单独算对错。可以先点“试音（不算）”在琴上找（按的键不算），找好了点“■ 结束试音”；弹错了点“↶ 撤销上一个”，弹够了点“交卷”才算。' +      // E109
        (passing ? '低音大多是和弦的根音，有的小节第 3 拍还有一个音：八度、五度，或者往下一个和弦走的一步。' : '每小节一个低音，是和弦的根音（斜杠和弦是斜杠后面的音）。'),
      next: function () {
        cur = drawB(); target = cur.bass.map(function (x) { return x.m; }); pos = 1; right = 0; answers = []; trial = false; PN._bassCur = cur;      // tests
        var evAll = events(cur, 'both'), evBass = events(cur, 'bass');
        setTimeout(function () { playEvents(evAll); }, 150);
        var abc = 'X:1\nM:' + cur.meter + '\nL:1/8\nK:' + cur.key + ' clef=bass\n', bb = [];
        for (var b = 0; b < bars; b++) {
          var sym = cur.syms[b].replace(/([A-G])b/g, '$1♭').replace(/#/g, '♯');
          var inb = cur.bass.filter(function (x) { return x.t >= b * cur.B - 1e-9 && x.t < (b + 1) * cur.B - 1e-9; });
          bb.push('"' + sym + '"' + inb.map(function (x) { var s0 = PN.midiToAbc(x.m, cur.spell), L8 = x.d * 2; return s0 + (L8 === 1 ? '' : String(L8)); }).join(' '));
        }
        var lnA = []; for (var q8 = 0; q8 < bb.length; q8 += 4) lnA.push(bb.slice(q8, q8 + 4).join(' | '));
        abc += lnA.join(' |\n') + ' |]';
        return {
          prompt: function (st) {
            var b1 = el('button', 'pn-btn', '♪ 再听一遍（乐队 + 低音）'), b2 = el('button', 'pn-btn', '♪ 只听低音');
            b1.onclick = function () { playEvents(evAll); }; b2.onclick = function () { playEvents(evBass); };
            st.appendChild(b1); st.appendChild(b2);
            st.appendChild(el('span', 'pn-note', ' ' + (KZ[cur.key] || cur.key) + ' 大调，' + cur.meter + '，♩=' + cur.bpm + '。第一个音是 ' + nm(target[0], cur.spell) + '，接着弹后面的 ' + (target.length - 1) + ' 个。'));
            var r = el('div', 'pn-row'), tb = el('button', 'pn-btn sm', ''), ub = el('button', 'pn-btn sm', '↶ 撤销上一个'), sb = el('button', 'pn-btn ok', '交卷'), sx = el('span', 'pn-note', '');      // E109 ②
            tb.onclick = function () { trial = !trial; paintA(); }; ub.onclick = function () { if (answers.length) { answers.pop(); paintA(); } };
            sb.onclick = function () { if (quizB && answers.length >= target.length - 1) quizB.answer('bsubmit'); };
            r.appendChild(tb); r.appendChild(ub); r.appendChild(sb); st.appendChild(r); st.appendChild(sx); aRow = { tb: tb, ub: ub, sb: sb, st: sx }; paintA();
          },
          correct: function (midi) {
            if (midi === 'bsubmit') {
              if (answers.length < target.length - 1) return 'pending';
              right = 0; answers.forEach(function (m, i) { if (((m - target[i + 1]) % 12 + 12) % 12 === 0) right++; });
              return { right: right, total: target.length - 1 };
            }
            if (typeof midi !== 'number' || trial) return 'pending';      // 试音: not an answer
            if (answers.length < target.length - 1) { answers.push(midi); paintA(); }
            return 'pending';
          },
          explain: function () { return '低音：' + target.map(function (m) { return nm(m, cur.spell); }).join(' ') + '（' + cur.prog.map(function (d, b) { return (CD_NUM[d] || d) + (cur.slash[b] ? '/' + cur.slash[b] : ''); }).join(' ') + '）。正确答案见下面的谱'; },
          answerAbc: abc, _target: target.slice()
        };
      } });
    box._bassQuiz = quizB;      // tests
    return quizB;
  }
  PN.register('.pn-dict', function (box) {
    var kind = box.getAttribute('data-kind'), n = num(box, 'n', 10), len = num(box, 'len', 3), steps = num(box, 'steps', 1);
    if (kind === 'chords') return (num(box, 'lesson', 50) >= 67 || box.getAttribute('data-split') === '1') ? chordPositions(box) : chordDictation(box);      // 第 5 批 E30
    var r = range(str(box, 'range', kind === 'bass' ? 'C2-C3' : 'C4-G4'));
    var pool = []; for (var m = r[0]; m <= r[1]; m++) if (isWhite(m)) pool.push(m);
    if (kind === 'rhythm') {
      var cur = null, rBars = num(box, 'len', 1), rMeter = str(box, 'meter', '4/4'), rBpm = num(box, 'bpm', 80);
      return PN.Quiz(box, { title: '节奏听写：听一遍，选出它的写法', n: n, acc: num(box, 'acc', 0.8), passId: box.getAttribute('data-pass') || '',
        next: function () {
          var lesN = +box.getAttribute('data-lesson') || 6, ans = 0, pats = [], fo = { focus: +box.getAttribute('data-focus') || 0 };
          if (box.getAttribute('data-no16') === '1') fo.no16 = true;      // E83
          if (box.getAttribute('data-near') === '1') {      // the wrong answers differ from the right one in one beat
            var seq0 = []; PN.rhythmPatterns(lesN, rBars, rMeter, fo).forEach(function (bar) { seq0 = seq0.concat(bar); });
            pats = [seq0].concat(PN.rhythmNear(seq0, lesN, rMeter, 3, fo));
          }
          for (var tries = 0; tries < 30 && pats.length < 4; tries++) {    // 4 different answers, each rBars bars long
            var seq = []; PN.rhythmPatterns(lesN, rBars, rMeter, fo).forEach(function (bar) { seq = seq.concat(bar); });
            var key = seq.join(','); if (!pats.some(function (x) { return x.join(',') === key; })) pats.push(seq);
          }
          while (pats.length < 4) pats.push(pats[pats.length - 1]);
          cur = pats;
          // one bar of count-in clicks first, so that a bar starting with a rest can be heard as such
          var biD = PN.barInfo(rMeter), spbBeat = 60 / rBpm, spb = spbBeat / biD.u, ev = [], t = biD.bar;    // spb: seconds per quarter note
          for (var ci = 0; ci < biD.beats; ci++) ev.push({ t: ci * spbBeat, perc: ci ? 'click' : 'accent', vel: 0.6 });
          pats[0].forEach(function (d) { if (d > 0) ev.push({ t: t * spb, m: 67, d: d * spb * 0.8 }); t += Math.abs(d); });
          var order = PN.shuffle([0, 1, 2, 3]);
          setTimeout(function () { playEvents(ev); }, 150);
          return { prompt: function (s) {
            var b = el('button', 'pn-btn', '♪ 再听一遍'); b.onclick = function () { playEvents(ev); }; s.appendChild(b);
            var g = el('div', 'pn-cards'); s.appendChild(g);
            order.forEach(function (oi, j) { var d = el('div', 'pn-card'); d.appendChild(el('div', 'pn-note', String.fromCharCode(65 + j))); var sv = el('div'); d.appendChild(sv); g.appendChild(d); PN.renderAbc(sv, PN.rhythmAbc(pats[oi], rMeter), CARD_SCALE, cardWidth(pats[oi])); });
          }, options: ['A', 'B', 'C', 'D'], correct: order.indexOf(ans), explain: function () { return '是 ' + String.fromCharCode(65 + order.indexOf(ans)); } };
        } });
    }
    if (kind === 'melody' && box.getAttribute('data-bars')) return melodyDictation(box);
    if (kind === 'bass' && box.getAttribute('data-bars')) return bassDictation(box);      // 第 5 批 E29
    var target = [], pos = 0, wrong = false;
    /* 7f E136 (the whole book): the short dictation (no data-bars: 第 10、28 课, 第 1、2 次考核) as the long one — tried keys do not
       count, “↶ 撤销上一个”, “交卷” when enough notes are in; still right or wrong as a whole */
    var dAns = [], dTrial = false, dRow = null, qD = null;
    function paintD() {
      if (!dRow) return;
      var need = target.length - 1, done0 = dAns.length >= need;
      dRow.st.textContent = dTrial ? '试音中：按的键不算答案（点“■ 结束试音”回到作答）。' : '已答 ' + dAns.length + ' / ' + need + ' 个' + (dAns.length ? '：' + dAns.map(function (m) { return PN.midiName(m); }).join(' ') : '') + (done0 ? '。都弹完了：可以撤销再改，也可以交卷。' : '');
      dRow.tb.textContent = dTrial ? '■ 结束试音' : '试音（不算）'; dRow.ub.disabled = !dAns.length; dRow.sb.style.display = done0 ? '' : 'none';
    }
    var q = PN.Quiz(box, { title: (kind === 'bass' ? '低音听写' : '旋律听写') + '：听 ' + len + ' 个音，在琴上（或屏幕键盘上）按顺序弹出来', n: n, acc: num(box, 'acc', 0.8),
      inputMode: 'keys', kbd: [r[0] - 1, r[1] + 1], passId: box.getAttribute('data-pass') || '', noFlip: true,      // E156
      intro: '第一个音会先告诉你。' + (steps === 1 ? '这一组只有级进。' : '会有跳进。') + '可以先点“试音（不算）”在琴上找（按的键不算），找好了点“■ 结束试音”，从第二个音起按顺序弹；弹错了点“↶ 撤销上一个”，弹够了点“交卷”才算。',
      next: function () {
        target = [rnd(pool)];
        while (target.length < len) { var i = pool.indexOf(target[target.length - 1]), j = i + (steps === 1 ? rnd([-1, 1]) : rnd([-3, -2, -1, 1, 2, 3])); if (j >= 0 && j < pool.length) target.push(pool[j]); }
        pos = 1; wrong = false; dAns = []; dTrial = false; dRow = null;
        var ev = target.map(function (m, k) { return { t: k * 0.6, m: m, d: 0.55 }; });
        setTimeout(function () { playEvents(ev); }, 150);
        return { prompt: function (s) {
            var b = el('button', 'pn-btn', '♪ 再听一遍'); b.onclick = function () { playEvents(ev); }; s.appendChild(b); s.appendChild(el('span', 'pn-note', ' 第一个音书已经给了（' + PN.midiName(target[0]) + '），从第二个音弹起，弹后面的 ' + (len - 1) + ' 个。'));
            var rw = el('div', 'pn-row'), tb = el('button', 'pn-btn sm', ''), ub = el('button', 'pn-btn sm', '↶ 撤销上一个'), sb = el('button', 'pn-btn ok', '交卷'), sx = el('span', 'pn-note', '');
            tb.onclick = function () { dTrial = !dTrial; paintD(); }; ub.onclick = function () { if (dAns.length) { dAns.pop(); paintD(); } };
            sb.onclick = function () { if (qD && dAns.length >= target.length - 1) qD.answer('dsubmit'); };
            rw.appendChild(tb); rw.appendChild(ub); rw.appendChild(sb); s.appendChild(rw); s.appendChild(sx); dRow = { tb: tb, ub: ub, sb: sb, st: sx }; paintD(); },
          correct: function (midi) {
            if (midi === 'dsubmit') {
              if (dAns.length < target.length - 1) return 'pending';
              if (dRow) { dRow.tb.style.display = 'none'; dRow.ub.style.display = 'none'; dRow.sb.style.display = 'none'; }
              return dAns.every(function (m, k) { return m === target[k + 1]; });
            }
            if (typeof midi !== 'number' || dTrial) return 'pending';
            if (dAns.length < target.length - 1) { dAns.push(midi); paintD(); }
            return 'pending';
          }, explain: function () { return '正确答案：' + target.map(PN.midiName).join(' '); } };
      } });
    qD = q; box._dictQuiz = q; box._dictTarget = function () { return target.slice(); };      // tests
    // allow multi-note answers: patch answer to ignore 'pending'
    var orig = q.answer;
    q.answer = function (resp) { orig(resp); };
  });

  // ================================================================ rhythm patterns from the vocabulary
  var DV = { w: 4, 'h.': 3, h: 2, 'q.': 1.5, q: 1, 'e.': 0.75, e: 0.5, s: 0.25, t8: 1 / 3 };
  PN.SYNC_LESSON = 39;     // 第 39 课《切分与推拍》
  PN.SYNC16_LESSON = 49;   // 第 49 课：十六分的切分 s e s、逆附点 s e.、拍子中间的十六分休止、3+3+2（e. e. e）；在这以前，一拍之内只出标准的几种写法
  PN.SYNC16X_LESSON = 51;  // 第 51 课（和 16 beat 的推拍一起教）：从十六分的位置起、越过下一拍的切分（阶段 6 决定 C5）
  PN.TRIP_LESSON = 53;     // 第 53 课：一拍三个八分三连音（词汇里的 t8）
  /* one beat in quarter notes: 4/4 → 1, 3/8 → 0.5 (the eighth is the beat), 6/8 → 1.5 (the dotted quarter) */
  function beatUnit(mi) { return mi.compound ? 1.5 : mi.beatNote * 4; }
  PN.rhythmPatterns = function (lesson, count, meter, opt) {
    var v = (window.PN_VOCAB || {})[String(lesson)] || { dur: ['q', 'h', 'w'], rests: [], meter: ['4/4'] };
    var mi = PN.meterInfo(meter || '4/4'), u = beatUnit(mi), beats = mi.beats;
    var qd = v.dur.filter(function (d) { return DV[d]; }).map(function (d) { return DV[d]; }), qr = (v.rests || []).map(function (r) { return DV[r.slice(1)]; }).filter(Boolean);
    if (opt && opt.no16) {      // 阶段 7 第 4 批 E83 (data-no16="1"): no value on the sixteenth grid (s, e., zs): the dotted quarter, eighths, syncopations stay
      var is16 = function (d) { return Math.abs(d * 4 - Math.round(d * 4)) < 1e-9 && Math.abs(d * 2 - Math.round(d * 2)) > 1e-9; };
      qd = qd.filter(function (d) { return !is16(d); }); qr = qr.filter(function (d) { return !is16(d); });
    }
    // every rule below works in BEATS of the meter (3/8: a sixteenth is half a beat); the result is turned back into quarter notes
    // the eighth-note triplet (t8, 第 53 课) is never picked as one value: it comes as the whole-beat figure "(3 e e e" (tripOK below)
    var T3 = 1 / 3;
    var durs = qd.filter(function (d) { return Math.abs(d - T3) > 1e-9; }).map(function (d) { return d / u; }), rests = qr.map(function (d) { return d / u; });
    var syncOK = +lesson >= PN.SYNC_LESSON, sync16 = +lesson >= PN.SYNC16_LESSON, sync16x = +lesson >= PN.SYNC16X_LESSON, halfIsSixteenth = u < 1 - 1e-9;
    // 第 53 课起 (the vocabulary has t8), in 2/4 3/4 4/4 only (a quarter-note beat), not where the caller asks for none (视奏、旋律听写:
    // opt.noTrip — their notation has no triplets)
    var tripOK = qd.some(function (d) { return Math.abs(d - T3) < 1e-9; }) && !(opt && opt.noTrip) && !mi.compound && u >= 1 - 1e-9;
    // 第 49 课起: 3+3+2 (e. e. e over two beats, from beat 1, or beat 3 of 4/4)
    var tresOK = sync16 && !mi.compound && u >= 1 - 1e-9 && qd.some(function (d) { return Math.abs(d - 0.75) < 1e-9; }) && qd.some(function (d) { return Math.abs(d - 0.5) < 1e-9; });
    function has(list, x) { return list.some(function (y) { return Math.abs(y - x) < 1e-9; }); }
    function onBeat(t) { return Math.abs(t - Math.round(t)) < 1e-9; }
    function lastCell(t) { var f = t - Math.floor(t + 1e-9); return Math.abs(f - (halfIsSixteenth ? 0.5 : 0.75)) < 1e-9; }
    /* 阶段 7 第 2c 批 E57 (阶段 6 R1A 必改 1): 第 49 课起 every beat of a quarter-note meter is one of the one-beat figures of 第 49 课's
       table (表 49.2, #sec-l49-grid) or of the lessons before it — in the four sixteenth cells (N a new note, H held on, R rest):
       q, quarter rest, e e, s s s s, e s s, s s e, e. s, zs s s s, ze e, e ze, and 第 49 课's s e s, zs e s, s e., s zs s s, e zs s, s zs e.
       A beat that starts with a held note (a syncopation, 3+3+2's second beat, 第 51 课's push from "a") reads as the same figure with
       that note struck on the beat. Not: a rest on "a" (s e zs …), s s zs s, zs e., ze s s, s s ze, s ze s, zs s e. Triplet beats are
       not looked at. */
    var GRID49 = { NHHH: 1, RRRR: 1, NHNH: 1, NNNN: 1, NHNN: 1, NNNH: 1, NHHN: 1, RNNN: 1, RRNH: 1, NHRR: 1, NNHN: 1, RNHN: 1, NNHH: 1, NRNN: 1, NHRN: 1, NRNH: 1 };
    function gridOK(p) {
      var F = 12, cells = [];
      p.forEach(function (x) { var n = Math.round(Math.abs(x) * F); for (var k = 0; k < n; k++) cells.push(x < 0 ? 'R' : k ? 'H' : 'N'); });
      for (var b = 0; b * F < cells.length; b++) {
        var seg = cells.slice(b * F, b * F + F);
        if (seg.some(function (c, k) { return k % 3 && c === 'N'; })) continue;      // a triplet beat
        var g = seg[0] + seg[3] + seg[6] + seg[9];
        if (!GRID49[g.charAt(0) === 'H' ? 'N' + g.slice(1) : g]) return false;
      }
      return true;
    }
    function okSync(t, d) {   // before the syncopation lesson: nothing that starts on a weak beat / weak half-beat may run over the next strong point
      var end = t + d;
      // 第 39–50 课: a syncopation starts on a beat or a half beat; one that starts on a sixteenth (x.25 / x.75; in 3/8 on the half
      // beat) and runs over the next beat comes with 16 beat's anticipations in 第 51 课 (阶段 5 W13: "s q" turned up from data-lesson="39"
      // on; 阶段 6 决定 C5: not in 第 49 课 — there only the 3+3+2 figure, added as a whole below)
      // 阶段 7 第 2c 批 E57 (阶段 6 R1A 必改 2): from 第 51 课 only from the last sixteenth of a beat ("a"; 3/8: its second sixteenth)
      // — the 16 beat push of 第 51 课 —, not from "e"
      if (syncOK) return (sync16x && lastCell(t)) || !(halfIsSixteenth ? !onBeat(t) : !onBeat(t * 2)) || end <= Math.ceil(t) + 1e-9;
      if (!onBeat(t) && end > Math.ceil(t) + 1e-9) return false;                              // off-beat note crossing the next beat
      if (beats === 4 && t > 1e-9 && t < 2 - 1e-9 && end > 2 + 1e-9) return false;           // 4/4: from beat 2 over beat 3 (q h q, q h.)
      if (beats === 3 && !halfIsSixteenth && Math.abs(d - 1.5) < 1e-9 && t > 1e-9) return false;   // 3/4: the dotted quarter only from beat 1 (as the book says, 第 14 课)
      return true;
    }
    function restOK(t, d) {   // where a rest may stand (traditional notation; also avoids an abcjs one-line-staff glitch)
      if (d >= beats - 1e-9) return beats === 4;                         // whole-bar rest: only in 4/4 (2/4, 3/4, 3/8 whole rests float above the one-line staff)
      if (Math.abs(d - 2) < 1e-9) return t < 1e-9 || (beats === 4 && Math.abs(t - 2) < 1e-9);   // a two-beat rest starts on beat 1 (or beat 3 in 4/4)
      if (!onBeat(d) && d > 1) return false;                             // no dotted rests
      if (!onBeat(t) && t + d > Math.ceil(t) + 1e-9) return false;      // a rest that starts inside a beat ends with that beat
      if (!sync16 && d < 1 - 1e-9 && (d < 0.5 - 1e-9 || halfIsSixteenth) && !onBeat(t)) return false;   // a sixteenth rest only on the beat
      return true;
    }
    function compoundBar() {   // 6/8, 12/8 (第 52 课起): each dotted-quarter beat is q. / q e / e e e; h. fills two beats
      var out = [], t = 0, figs = [];
      if (has(qd, 1.5)) figs.push([1.5]);
      if (has(qd, 1) && has(qd, 0.5)) figs.push([1, 0.5]);
      if (has(qd, 0.5)) figs.push([0.5, 0.5, 0.5]);
      if (!figs.length) figs.push([1.5]);
      while (t < beats) {
        if (has(qd, 3) && t + 2 <= beats && t % 2 === 0 && Math.random() < 0.2) { out.push(3); t += 2; continue; }
        out = out.concat(rnd(figs)); t++;
      }
      return out;
    }
    function one() {
      if (mi.compound) return compoundBar();
      for (var tries = 0; tries < 200; tries++) {
        var out = [], t = 0;
        while (t < beats - 1e-9) {
          // whole figures, only where the lesson has them (no extra random draw before that: the earlier lessons' bars stay the same):
          // a beat of "(3 e e e" (第 53 课起) or 3+3+2 = e. e. e over two beats (第 49 课起; from beat 1, or beat 3 of 4/4)
          if ((tripOK || tresOK) && onBeat(t)) {
            if (tripOK && Math.random() < 0.08) { out.push(T3, T3, T3); t += 1; continue; }
            if (tresOK && t + 2 <= beats + 1e-9 && (Math.abs(t) < 1e-9 || (beats === 4 && Math.abs(t - 2) < 1e-9)) && Math.random() < 0.06) { out.push(0.75, 0.75, 0.5); t += 2; continue; }
          }
          var useRest = rests.length && Math.random() < (out.length ? 0.18 : 0.12);   // a bar may also start with a rest (beat-1 rest, whole-bar rest)
          var last = out.length ? out[out.length - 1] : null;
          var c = (useRest ? rests : durs).filter(function (d) {
            if (t + d > beats + 1e-9) return false;
            var dot8 = Math.abs(d - 0.75) < 1e-9;
            // 第 49 课起 十六分的切分 s e s: an eighth note from the second sixteenth of a beat (2/4 3/4 4/4); the beat then ends with a
            // sixteenth (or a sixteenth rest) — an eighth from x.75 would end off the half beat, and a longer value from there crosses the beat
            var ses = sync16 && !useRest && !halfIsSixteenth && Math.abs(d - 0.5) < 1e-9 && Math.abs(t - Math.floor(t + 1e-9) - 0.25) < 1e-9;
            // inside a beat the values end on the half beat (s s e, e s s, s s s s); the dotted eighth only as "e. s" on the beat
            if (!(d >= 1 || onBeat((t + d) * 2) || Math.abs(d - 0.25) < 1e-9 || (dot8 && onBeat(t)) || ses)) return false;
            if (!sync16 && dot8 && !onBeat(t)) return false;                              // never "s e." (lombard) before L49
            if (!okSync(t, d)) return false;
            if (useRest && !restOK(t, d)) return false;
            // before L49, after a rest inside a beat the beat ends with one eighth ("ze e"), and an eighth rest on the half beat only
            // follows one eighth ("e ze", not "s s ze")
            if (!sync16 && !halfIsSixteenth && !onBeat(t)) {
              if (last !== null && last < 0 && d < 1 - 1e-9 && !(Math.abs(d - 0.5) < 1e-9 && !useRest)) return false;
              if (useRest && Math.abs(d - 0.5) < 1e-9 && !(last !== null && Math.abs(last - 0.5) < 1e-9)) return false;
            }
            return true;
          });
          if (!c.length) break;
          var d = rnd(c);
          if (useRest && !sync16 && d < 1 - 1e-9 && (d < 0.5 - 1e-9 || halfIsSixteenth)) {      // the sixteenth rest comes as one figure
            if (halfIsSixteenth) { if (!has(durs, 0.5)) break; out.push(-0.5, 0.5); t += 1; continue; }   // 3/8: "zs s"
            if (!has(durs, 0.25)) break; out.push(-0.25, 0.25, 0.25, 0.25); t += 1; continue;       // "zs s s s"
          }
          if (Math.abs(d - 0.75) < 1e-9 && has(durs, 0.25)) { out.push(0.75); out.push(0.25); t += 1; continue; }          // e. s
          if (Math.abs(d - 1.5) < 1e-9 && has(durs, 0.5) && t + 2 <= beats + 1e-9) { out.push(1.5); out.push(0.5); t += 2; continue; }   // q. e (3/8: e. s)
          out.push(useRest ? -d : d); t += d;
        }
        if (Math.abs(t - beats) < 1e-9) {
          for (var q = out.length - 1; q > 0; q--) {   // merge adjacent rests into one allowed rest value (never into a syncopated rest)
            var sum = out[q] + out[q - 1], t0 = 0;
            for (var z = 0; z < q - 1; z++) t0 += Math.abs(out[z]);
            if (out[q] < 0 && out[q - 1] < 0 && has(rests, -sum) && okSync(t0, -sum) && restOK(t0, -sum)) { out.splice(q - 1, 2, sum); }
          }
          if (out.filter(function (x) { return x < 0; }).length > 1) continue;      // at most one rest in a bar
          if (sync16 && !halfIsSixteenth && !gridOK(out)) continue;      // E57: only the figures the lessons have taught
          return out.map(function (x) { return x * u; });
        }
      }
      var fb = []; for (var b = 0; b < beats; b++) fb.push(u); return fb;
    }
    // opt.focus = N (data-focus="36" on 节奏卡 / 节奏听写): the note values and rests that lesson N added to the vocabulary (第 36 课:
    // e. s zs) come first — every bar carries at least one of them, and each of them turns up somewhere in the set (阶段 4 W11)
    var fAll = [];
    if (opt && +opt.focus) {
      var VC = window.PN_VOCAB || {}, vf = VC[String(+opt.focus)], vp = VC[String(+opt.focus - 1)];
      if (vf && vp) {
        // the triplet (第 53 课) only where it can be generated (tripOK); else data-focus="53" would ask for a value no bar can carry
        vf.dur.forEach(function (d) { if (DV[d] && vp.dur.indexOf(d) < 0 && has(qd, DV[d]) && (Math.abs(DV[d] - T3) > 1e-9 || tripOK)) fAll.push(DV[d]); });
        (vf.rests || []).forEach(function (r) { var q = DV[r.slice(1)]; if (q && (vp.rests || []).indexOf(r) < 0 && has(qr, q)) fAll.push(-q); });
      }
    }
    function carries(p, f) { return p.some(function (x) { return Math.abs(x - f) < 1e-9; }); }
    function focusOK(p) { return !fAll.length || fAll.some(function (f) { return carries(p, f); }); }
    // opt.focus = PN.SYNC_LESSON (data-focus="39"): 第 39 课 adds no note value, its new thing is the syncopation — every bar then
    // carries one, and each figure of the lesson that fits the meter turns up at least once in the set (阶段 5 W13, 第 39 课的八种切分,
    // 乐理书第 7 章的分类): ① e q e (the quarter from a half beat)  ② e q.  ③ e h e (e h. e its long form)  ④ 空半拍: ze + a note from
    // the half beat over the next beat  ⑤ q h q  ⑥ q q. e  ⑦ q h.; ①–④ from any half beat, ⑤–⑦ from beat 2 over beat 3 (⑥ also in
    // 3/4). ⑧ 跨小节的抢拍 (a tie over the bar line) is not generated: the cards are one bar each. PN.syncFigures(p, meter) → ids
    var syncFocus = !!(opt && (opt.sync || +opt.focus === PN.SYNC_LESSON)) && syncOK && !mi.compound && u >= 1 - 1e-9;
    function figs(p) { return PN.syncFigures(p, meter); }
    // opt.focus = PN.SYNC16_LESSON (data-focus="49"; 阶段 6 E2): 第 49 课 adds no note value either — every bar carries one of its four
    // figures (PN.figs49: ① s e s  ② s e.  ③ a sixteenth rest inside the beat  ④ 3+3+2), and each one that fits the meter turns up at
    // least once in the set (2/4 3/4 4/4: all four; 3/8: only ③)
    var f49 = !!(opt && +opt.focus === PN.SYNC16_LESSON) && sync16 && !mi.compound;
    function figsN(p) { return PN.figs49(p, meter); }
    var res = [], keys = {}, restBars = 0, maxRestBars = Math.max(1, Math.ceil(count * 0.4));
    if (syncFocus) {
      var kinds = (PN.shuffle || function (a) { return a; })(['1', '2', '3', '4', '5', '6', '7']), found = {};
      kinds.forEach(function (kd) {      // one bar for each figure the vocabulary and the meter allow (searched, positions random)
        if (res.length >= count) return;
        for (var g1 = 0; g1 < 1500; g1++) {
          var p1 = one(), k1 = p1.join(','), h1 = p1.some(function (x) { return x < 0; });
          if (keys[k1] || figs(p1).indexOf(kd) < 0 || (h1 && restBars >= maxRestBars && kd !== '4')) continue;
          keys[k1] = 1; res.push(p1); if (h1) restBars++; found[kd] = 1; return;
        }
      });
      res.syncKinds = Object.keys(found);
      if (!res.length) syncFocus = false;      // a vocabulary without any of them: the ordinary set
    }
    if (f49) {
      var kinds49 = (PN.shuffle || function (a) { return a; })(['1', '2', '3', '4']), found49 = {};
      kinds49.forEach(function (kd) {      // one bar for each figure the meter allows (searched, positions random)
        if (res.length >= count) return;
        for (var g4 = 0; g4 < 1500; g4++) {
          var p4 = one(), k4 = p4.join(','), h4 = p4.some(function (x) { return x < 0; });
          if (keys[k4] || figsN(p4).indexOf(kd) < 0 || (h4 && restBars >= maxRestBars && kd !== '3')) continue;
          keys[k4] = 1; res.push(p4); if (h4) restBars++; found49[kd] = 1; return;
        }
      });
      res.figs49 = Object.keys(found49);
      if (!res.length) f49 = false;
    }
    for (var g = 0; g < (fAll.length || syncFocus || f49 ? 1200 : 400) && res.length < count; g++) {
      var p = one(), k = p.join(','), hasRest = p.some(function (x) { return x < 0; });
      if (keys[k] || (hasRest && restBars >= maxRestBars) || !focusOK(p) || (syncFocus && !figs(p).length) || (f49 && !figsN(p).length)) continue;      // no more than ~40 % of the bars with a rest
      keys[k] = 1; res.push(p); if (hasRest) restBars++;
    }
    if (fAll.length > 1 && res.length >= fAll.length) fAll.forEach(function (f) {      // each new value at least once in the set
      if (res.some(function (p) { return carries(p, f); })) return;
      for (var g2 = 0; g2 < 1500; g2++) {
        var p2 = one(), k2 = p2.join(',');
        if (keys[k2] || !carries(p2, f)) continue;
        // in place of a bar whose own new values are all carried by other bars too
        var j = -1;
        for (var q2 = res.length - 1; q2 >= 0 && j < 0; q2--) {
          var others = res.filter(function (x, z) { return z !== q2; });
          if (fAll.every(function (f2) { return !carries(res[q2], f2) || others.some(function (o) { return carries(o, f2); }); })) j = q2;
        }
        if (j < 0) return;
        delete keys[res[j].join(',')]; keys[k2] = 1; res[j] = p2; return;
      }
    });
    var distinct = res.length, sk = res.syncKinds, k49 = res.figs49;
    if (!distinct) { var fbb = []; for (var b2 = 0; b2 < beats; b2++) fbb.push(u); res.push(fbb); distinct = 1; }      // never an empty set
    for (var f = 0; res.length < count; f++) res.push(res[f % distinct]);   // not enough different patterns: repeat each
    res = PN.shuffle ? PN.shuffle(res) : res;
    res.distinct = distinct; if (sk) res.syncKinds = sk; if (k49) res.figs49 = k49;
    return res;
  };
  /* 第 49 课的四种图形 in one bar (quarter-note units, rests negative) → ['1', …] (see rhythmPatterns, opt.focus = 49):
     ① 十六分的切分: an eighth note from the second sixteenth of a beat, followed by a sixteenth (or a sixteenth rest) — s e s, zs e s
     ② 逆附点: a sixteenth on the beat, then a dotted eighth (s e.)
     ③ 拍子中间的十六分休止: a sixteenth rest that does not stand on a beat (3/8: on the half beat)
     ④ 3+3+2: e. e. e from a beat (two beats long) */
  PN.figs49 = function (p, meter) {
    var mi = PN.meterInfo(meter || '4/4'), u = beatUnit(mi), out = [], t = 0, ev = [];
    if (mi.compound) return out;
    p.forEach(function (x) { ev.push({ t: t / u, d: Math.abs(x) / u, r: x < 0 }); t += Math.abs(x); });
    function fr(x) { return x - Math.floor(x + 1e-9); }
    function near(a, b) { return Math.abs(a - b) < 1e-9; }
    function add(id) { if (out.indexOf(id) < 0) out.push(id); }
    var q = u >= 1 - 1e-9;     // a quarter-note beat: 2/4 3/4 4/4
    for (var i = 0; i < ev.length; i++) {
      var e = ev[i], n1 = ev[i + 1], n2 = ev[i + 2];
      if (q && !e.r && near(e.d, 0.5) && near(fr(e.t), 0.25) && n1 && near(n1.d, 0.25)) add('1');
      if (q && !e.r && near(e.d, 0.25) && near(fr(e.t), 0) && n1 && !n1.r && near(n1.d, 0.75)) add('2');
      if (e.r && near(e.d * u, 0.25) && !near(fr(e.t), 0)) add('3');
      if (q && !e.r && near(e.d, 0.75) && near(fr(e.t), 0) && n1 && !n1.r && near(n1.d, 0.75) && n2 && !n2.r && near(n2.d, 0.5)) add('4');
    }
    return out;
  };
  /* the syncopation figures of 第 39 课 in one bar (quarter-note units, rests negative) → ['1', …] (see rhythmPatterns, opt.focus) */
  PN.syncFigures = function (p, meter) {
    var mi = PN.meterInfo(meter || '4/4'), u = beatUnit(mi), beats = mi.beats, out = [], t = 0;
    function ob(x) { return Math.abs(x - Math.round(x)) < 1e-9; }
    if (mi.compound || u < 1 - 1e-9) return out;
    p.forEach(function (x, k) {
      var a = Math.abs(x) / u, st = t; t += a;
      if (x < 0 || st + a <= Math.floor(st + 1e-9) + 1 + 1e-9) return;      // a note that runs over the next beat
      if (!ob(st) && ob(st * 2)) {                                           // from a half beat
        if (k && p[k - 1] < 0) out.push('4');
        else { var id = { 1: '1', 1.5: '2', 2: '3', 3: '3' }[a]; if (id) out.push(id); }
      } else if (ob(st) && Math.abs(st - 1) < 1e-9) {                        // from beat 2 over beat 3
        if (Math.abs(a - 1.5) < 1e-9) out.push('6');
        else if (beats === 4 && Math.abs(a - 2) < 1e-9) out.push('5');
        else if (beats === 4 && Math.abs(a - 3) < 1e-9) out.push('7');
      }
    });
    return out;
  };
  /* time signature helpers for the rhythm widgets: bar length and beat in quarter notes */
  PN.barInfo = function (meter) { var mi = PN.meterInfo(meter || '4/4'), u = beatUnit(mi); return { beats: mi.beats, u: u, bar: mi.beats * u, compound: mi.compound }; };
  /* 阶段 7 第 2e 批 E63 (阶段 6 R3A 建议 11): the beams of one generated bar. toks = [{s: the abc of the note or rest, t: its onset in
     the bar and d: its length (quarter notes), rest}], grp = the beat (1; 6/8 12/8: a dotted quarter 1.5; 3/8: the whole bar 1.5).
     Short notes (under a quarter) whose ONSETS fall in one beat share one beam, so a beam never runs past the next beat: a note that
     starts in a beat and runs over the next one (a push from "a", 第 51 课) belongs to the beat it starts in. 3+3+2 (e. e. e from a
     beat, 第 49 课) is one group over its two beats. A rest between two short notes of a group stays under the beam (s ze s, e zs s:
     the stems then point one way); a rest at either end of a group stands apart. Only the spaces of the abc change, never a note. */
  PN.beamBar = function (toks, grp) {
    var n = toks.length, gi = [], join = [], k;
    function near(a, b) { return Math.abs(a - b) < 1e-9; }
    for (k = 0; k < n; k++) gi.push(Math.floor(toks[k].t / grp + 1e-9));
    if (near(grp, 1)) for (k = 0; k + 2 < n; k++) {
      var a = toks[k], b = toks[k + 1], c = toks[k + 2];
      if (!a.rest && !b.rest && !c.rest && near(a.d, 0.75) && near(b.d, 0.75) && near(c.d, 0.5) && near(a.t, Math.round(a.t))) { gi[k + 1] = gi[k + 2] = gi[k]; k += 2; }
    }
    for (var k0 = 0; k0 < n;) {
      var k1 = k0;
      if (toks[k0].d < 1 - 1e-9) while (k1 + 1 < n && toks[k1 + 1].d < 1 - 1e-9 && gi[k1 + 1] === gi[k0]) k1++;
      var f = k0, l = k1;
      while (f <= l && toks[f].rest) f++;
      while (l >= f && toks[l].rest) l--;
      for (k = f + 1; k <= l; k++) join[k] = true;
      k0 = k1 + 1;
    }
    return toks.map(function (x, j) { return (j && !join[j] ? ' ' : '') + x.s; }).join('');
  };
  PN.rhythmAbc = function (pat, meter) {
    var map = { 4: 'B8', 3: 'B6', 2: 'B4', 1.5: 'B3', 1: 'B2', 0.75: 'B3/2', 0.5: 'B', 0.25: 'B/2' };
    var bi = PN.barInfo(meter), barQ = bi.bar, bars = [], cur = [], t = 0, tb = 0;
    // beams: one beat in 2/4 3/4 4/4, the whole bar in 3/8, a dotted quarter in 6/8 (PN.beamBar)
    var grp = bi.u < 1 - 1e-9 ? barQ : bi.u;
    var trip = 0;      // eighth-note triplets (第 53 课起): "(3" before the first of three, written as eighths (L:1/8)
    /* 第 6 批 E104、E122 (阶段 6 R3A 建议 11、阶段 7 R3A 建议 22): 4/4 is read in two halves (音值组合法, 第 39 课): a note that starts
       inside the first half and runs over beat 3 is written as two notes tied at beat 3 — but for 第 39 课's two exceptions, 八 四 八
       (the quarter from “2 和”) and 四 二 四 (the half note from beat 2). Only the notation: the pattern, the sound and the judging stay. */
    var half = Math.abs(barQ - 4) < 1e-9 && bi.u >= 1 - 1e-9 && !(meter && /\/8$/.test(meter)) ? 2 : null;
    function near(x, y) { return Math.abs(x - y) < 1e-9; }
    function fit(s0, d0) {      // [s0, s0 + d0) as values the map writes, cut again at a beat where one value cannot (1.75 = 1 + 0.75)
      if (map[d0]) return [d0];
      var b = Math.floor(s0 + 1e-9) + 1; if (b >= s0 + d0 - 1e-9 || !map[b - s0]) return null;
      var rest = fit(b, s0 + d0 - b); return rest ? [b - s0].concat(rest) : null;
    }
    pat.forEach(function (d) {
      var a = Math.abs(d), s, ts = t - tb;
      var cut = half && d > 0 && ts > 1e-9 && ts < half - 1e-9 && ts + a > half + 1e-9 && !(near(ts, 1.5) && near(a, 1)) && !(near(ts, 1) && near(a, 2)) ? fit(ts, half - ts) : null;
      var cut2 = cut ? fit(half, ts + a - half) : null;
      if (cut && cut2) {
        var p0 = ts; cut.concat(cut2).forEach(function (x, k, all) { cur.push({ s: map[x] + (k < all.length - 1 ? '-' : ''), t: p0, d: x, rest: false }); p0 += x; });
        trip = 0; t += a;
        if (Math.abs(t - tb - barQ) < 1e-9) { bars.push(cur); cur = []; tb = t; }
        return;
      }
      if (Math.abs(a - 1 / 3) < 1e-9) { s = (trip ? '' : '(3') + (d < 0 ? 'z' : 'B'); trip = trip ? trip - 1 : 2; }
      else { s = map[a] || 'B2'; if (d < 0) s = s.replace('B', 'z'); trip = 0; }
      cur.push({ s: s, t: t - tb, d: a, rest: d < 0 });
      t += a;
      if (Math.abs(t - tb - barQ) < 1e-9) { bars.push(cur); cur = []; tb = t; }      // bar lines inside multi-bar patterns
    });
    if (cur.length) bars.push(cur);
    return 'X:1\nM:' + (meter || '4/4') + '\nL:1/8\nK:C\nV:1 clef=perc stafflines=1 stem=up\n' + bars.map(function (b) { return PN.beamBar(b, grp); }).join(' | ') + ' |]';
  };
  /* data-near="1" (节奏听写): the three wrong answers each differ from the right one in ONE beat only — that beat replaced by the
     closest other one-beat figure of the vocabulary with the same number of notes (s s e ↔ e s s, e. s ↔ e e; zs s s s ↔ s s s s last), on
     different beats where possible, so that the whole bar has to be heard (阶段 4 W11) */
  PN.rhythmNear = function (seq, lesson, meter, k, opt) {
    var u = PN.barInfo(meter).u, barQ = PN.barInfo(meter).bar, figs = {};
    function segs(p) {      // the one-beat figures of a pattern, with where they stand
      var out = [], t = 0, i0 = 0, t0 = 0;
      for (var i = 0; i < p.length; i++) {
        t += Math.abs(p[i]);
        if (Math.abs(t / u - Math.round(t / u)) < 1e-9) { if (Math.abs(t - t0 - u) < 1e-9) out.push({ i0: i0, i1: i + 1, t0: t0, fig: p.slice(i0, i + 1) }); i0 = i + 1; t0 = t; }
        else if (Math.floor(t / u + 1e-9) > Math.floor(t0 / u + 1e-9) && t - t0 > u + 1e-9) { /* a note across a beat: no figure here */ }
      }
      return out;
    }
    // the beat figures: the lesson's bars with opt (data-focus) and without; no triplets / sixteenths where opt says so (旋律听写选节奏 E28, E83)
    var o2 = opt && (opt.no16 || opt.noTrip) ? { no16: !!opt.no16, noTrip: !!opt.noTrip } : undefined;
    PN.rhythmPatterns(lesson, 120, meter, opt).concat(PN.rhythmPatterns(lesson, 120, meter, o2)).forEach(function (p) { segs(p).forEach(function (sg) { figs[sg.fig.join(',')] = sg.fig; }); });
    var F = Object.keys(figs).map(function (key) { return figs[key]; });
    function onsets(f) { var o = [], t = 0; f.forEach(function (x) { if (x > 0) o.push(Math.round(t * 48)); t += Math.abs(x); }); return o; }
    function dist(a, b) {
      var A = onsets(a), B = onsets(b), d = 0;
      A.forEach(function (x) { if (B.indexOf(x) < 0) d++; }); B.forEach(function (x) { if (A.indexOf(x) < 0) d++; });
      return d || 2.5;      // same onsets, only a rest instead of a held note (q / e ze): heard by the note's length alone — last choice
    }
    function restsPerBarOK(p) {
      var t = 0, bar = -1, n = 0, ok = true;
      p.forEach(function (x) { var b = Math.floor(t / barQ + 1e-9); if (b !== bar) { bar = b; n = 0; } if (x < 0) { n++; if (n > 1) ok = false; } t += Math.abs(x); });
      return ok;
    }
    var cands = [];
    segs(seq).forEach(function (sg) {
      F.forEach(function (f) {
        if (f.join(',') === sg.fig.join(',')) return;
        var ns = seq.slice(0, sg.i0).concat(f, seq.slice(sg.i1));
        // the same number of notes first (e s s ↔ s s e, e. s ↔ e e): otherwise counting the notes would give the answer away
        // (阶段 4 R2B: 98 % of the questions); a different count (zs s s s ↔ s s s s) only when nothing else is left
        if (restsPerBarOK(ns)) cands.push({ seq: ns, beat: Math.round(sg.t0 / u), d: Math.abs(onsets(sg.fig).length - onsets(f).length) * 10 + dist(sg.fig, f) + Math.random() * 0.01 });
      });
    });
    cands.sort(function (a, b) { return a.d - b.d; });
    var out = [], seen = {}, used = {}; seen[seq.join(',')] = 1;
    [true, false].forEach(function (spread) {
      cands.forEach(function (c) {
        if (out.length >= k) return;
        var key = c.seq.join(','); if (seen[key] || (spread && used[c.beat])) return;
        seen[key] = 1; used[c.beat] = 1; out.push(c.seq);
      });
    });
    return out;
  };
  // ================================================================ .pn-rcards
  /* a practice copy (data-mark, no data-pass) of a generator that the learner plays from (节奏卡, 视奏): a "done" button, and
     "换一组 / 换一题" after a set, leave today's practice mark on the listed items (once per set) */
  function markRow(box, row, label) {
    var ids = box.getAttribute('data-pass') ? [] : (box.getAttribute('data-mark') || '').split(/\s+/).filter(Boolean), done = false;
    function mark() { if (done || !ids.length || !PN.records || !PN.records.markPractice) return; done = true; PN.records.markList(ids.join(' ')); }
    if (ids.length) { var b = el('button', 'pn-btn ok', label); b.onclick = function () { mark(); b.textContent = '✓ 已记一次练习'; }; row.appendChild(b); }
    return mark;
  }
  // rhythm cards drawn large enough to tell the dot, the sixteenth rest and the eighth rest apart (阶段 4 W11: 1.1 was too small)
  var CARD_SCALE = 1.5;
  // width by the number of symbols (阶段 4 R3B: with a fixed width a rest was drawn against the next note head in 26 of 200 cards)
  /* a card's width: a base per symbol plus more room for longer values (a half note gets more space than an eighth, so the long
     note of a syncopation shows; 阶段 4 R3B, 阶段 5 R3A 跨页 4). p = durations in beats (negative = rest) */
  function cardWidth(p) { var w = 90; p.forEach(function (d) { var a = Math.abs(d) || 0.5; w += 30 + 14 * Math.max(0, Math.log(a / 0.25) / Math.LN2); }); return Math.round(Math.max(200, Math.min(600, w))); }
  PN.register('.pn-rcards', function (box) {
    var lesson = num(box, 'lesson', 5), n = num(box, 'n', 8), focus = num(box, 'focus', 0), lbpm = num(box, 'bpm', 0);
    var v = (window.PN_VOCAB || {})[String(lesson)] || { meter: ['4/4'] };
    box.classList.add('pn-w');
    function render() {
      box.innerHTML = '';
      box.appendChild(el('div', 'pn-head', '▶ 节奏卡（第 ' + lesson + ' 课为止学过的节奏，每次随机' + (focus ? '；每张都有第 ' + focus + ' 课的新节奏' : '') + '）'));
      box.appendChild(el('div', 'pn-note', '每张卡：先开节拍器拍一遍（嘴里数拍），再在一个键上弹一遍；拿不准就点“听”。'));
      var meter = box.getAttribute('data-meter') || ((v.meter || ['4/4']).indexOf('4/4') >= 0 ? '4/4' : v.meter[0]);
      var bi = PN.barInfo(meter);
      var pats = PN.rhythmPatterns(lesson, n, meter, { focus: focus }), g = el('div', 'pn-cards');
      pats.forEach(function (p, i) {
        var d = el('div', 'pn-card'), sv = el('div'), b = el('button', 'pn-btn sm', '♪ 听');
        d.appendChild(el('div', 'pn-note', '第 ' + (i + 1) + ' 张')); d.appendChild(sv); d.appendChild(b); g.appendChild(d);
        PN.renderAbc(sv, PN.rhythmAbc(p, meter), CARD_SCALE, cardWidth(p));
        // "听" at data-bpm (the meter's beat: 3/8 ♪) — the lesson's tempo; without it ♩=72 (3/8: ♪=144)
        b.onclick = function () { var spb = lbpm ? 60 / lbpm / bi.u : 60 / 72, ev = [], t = 0; for (var k = 0; k < bi.beats; k++) ev.push({ t: k * bi.u * spb, perc: k ? 'click' : 'accent', vel: 0.6 }); t = bi.bar; p.forEach(function (x) { if (x > 0) ev.push({ t: t * spb, m: 67, d: x * spb * 0.8 }); t += Math.abs(x); }); playEvents(ev); };
      });
      box.appendChild(g);
      var rowB = el('div', 'pn-row'), again = el('button', 'pn-btn', '↻ 换一组'); rowB.appendChild(again);
      var markSet = markRow(box, rowB, '✓ 这一组练完了'); again.onclick = function () { markSet(); render(); };
      var pid = box.getAttribute('data-pass');
      if (pid) {
        var y = el('button', 'pn-btn ok', '✓ 这一组每张都拍对、弹对了'), n2 = el('button', 'pn-btn', '✗ 有拍错的');
        y.onclick = function () { if (PN.records) PN.records.attempt(pid, true, { cards: n }, { warms: box.getAttribute('data-mark') }); y.textContent = '✓ 已记一次合格'; };
        n2.onclick = function () { if (PN.records) PN.records.attempt(pid, false, { cards: n }, { warms: box.getAttribute('data-mark') }); n2.textContent = '✗ 已记一次没合格'; };
        rowB.appendChild(y); rowB.appendChild(n2);
      }
      box.appendChild(rowB);
    }
    render();
  });
  // ================================================================ .pn-sight : sight-reading generator
  /* ---------------------------------------------------------------- two-hand sight-reading pieces as data (第 37 课起)
     sightPiece({key, meter, bars, lesson, bpm, lhMode}) → {key, meter, abc, pattern, expect, lpattern, lexpect, ev}
     RH in its five-finger position (thumb C4 D4 F4 G4), LH in its own (finger 5 on C3 D3 F2 G2); rhythm q h h. e w only (no rests,
     no sixteenths); RH starts on 1 / 3 / 5 and ends on 1 or 3, LH ends on the tonic, both hands start on beat 1 of bar 1.
     lhMode "voice" (data-lh="voice", 两个声部): the LH is a second melody — quarter / half / dotted-half notes, steps or thirds; no new
     LH note in a beat where the RH has eighths; while the RH holds a long note the LH tends to move in quarters (question and answer);
     on beat 1 (and 3 in 4/4) the hands are a 3rd, 5th, 6th or octave apart (compound too), no consecutive parallel 5ths / octaves.
     lhMode "long": one long LH note a bar (or two halves in 4/4), with the same consonance rule.
     For the analyzer: pattern = the onsets of both hands together; expect = the highest note of each onset, "*" where both hands
     start together or where the LH starts alone under a held RH note (on the microphone the pitch is not judged there); lpattern /
     lexpect = the LH's own rhythm and notes (MIDI judges the LH with lhit / lhold). */
  function sightPiece(o) {
    var key = o.key, pc = KEYPC[key] || 0, spell = /b|F/.test(key) ? 'flat' : 'sharp';
    var tR = 60 + pc, tL = 48 + pc; while (tL > 50) tL -= 12;
    var POS = [0, 2, 4, 5, 7], RP = POS.map(function (x) { return tR + x; }), LP = POS.map(function (x) { return tL + x; });
    var B = PN.barInfo(o.meter).beats, strong = B === 4 ? [0, 2] : [0], CONS = [0, 3, 4, 7, 8, 9];
    function ic(a, b) { return (((a - b) % 12) + 12) % 12; }
    var pool = PN.rhythmPatterns(o.lesson, 60, o.meter).filter(function (p) { return p.every(function (d) { return [0.5, 1, 2, 3, 4].indexOf(d) >= 0; }) && p.length >= 2; });
    if (!pool.length) { var f0 = []; for (var q0 = 0; q0 < B; q0++) f0.push(1); pool = [f0]; }
    for (var tries = 0; tries < 500; tries++) {
      var rbars = []; for (var b = 0; b < o.bars - 1; b++) rbars.push(rnd(pool).slice()); rbars.push([B]);
      var rh = [], t = 0, i = rnd([0, 2, 4]);
      rbars.forEach(function (p, bi) { p.forEach(function (d) {
        if (rh.length) {
          if (bi === o.bars - 1) i = rnd([0, 2]);
          else { var st = rnd([-1, 1, -1, 1, -2, 2, 0, 1, -1]), j = i + st; if (j < 0 || j > 4) j = i - st; if (j < 0 || j > 4) j = i; i = j; }
        }
        rh.push({ t: t, d: d, i: i, m: RP[i] }); t += d; }); });
      var rhAt = function (x) { var r = null; rh.forEach(function (n) { if (n.t <= x + 1e-9 && x < n.t + n.d - 1e-9) r = n; }); return r; };
      var lh = [], ok = true, prevS = null, li = null;
      for (var bb = 0; bb < o.bars && ok; bb++) {
        var t0 = bb * B, ons = [0];
        if (bb < o.bars - 1) {
          if (o.lhMode === 'voice') {
            for (var k = 1; k < B; k++) {
              var x = t0 + k, rn = rhAt(x);
              var eighth = rh.some(function (n) { return (n.t > x + 1e-9 && n.t < x + 1 - 1e-9) || (Math.abs(n.t - x) < 1e-9 && n.d < 1 - 1e-9); });
              if (eighth) continue;
              var held = rn && rn.t < x - 1e-9;
              if (Math.random() < (held ? 0.75 : 0.25)) ons.push(k);
            }
            // 4/4 before 第 39 课: a LH note from beat 2 may not run over beat 3 (that would be a syncopation: q h q, q h.) — drop that
            // onset, the beat-1 note then lasts to beat 3 / 4 (h, h.); 3/4 q h does not cross a strong beat and stays
            if (B === 4 && +o.lesson < PN.SYNC_LESSON && ons.indexOf(1) >= 0 && ons.indexOf(2) < 0) ons.splice(ons.indexOf(1), 1);
          } else if (B === 4 && Math.random() < 0.4) ons.push(2);
        }
        for (var q = 0; q < ons.length && ok; q++) {
          var x0 = t0 + ons[q], end = q + 1 < ons.length ? t0 + ons[q + 1] : t0 + B;
          var cands = [0, 1, 2, 3, 4].filter(function (j) {
            // long notes (data-lh not "voice"): the tonic, the 2nd and the 5th only — the same left hand as the daily maintenance
            // sight-reading (阶段 3 第二轮核对 B19: the graded test had the LH walk through all five, harder than its practice)
            if (o.lhMode !== 'voice' && [0, 1, 4].indexOf(j) < 0) return false;
            if (o.lhMode === 'voice' && li !== null && Math.abs(j - li) > 2) return false;  // steps or thirds
            if (bb === o.bars - 1 && j !== 0) return false;                                // the last LH note is the tonic
            if (li === null && j !== 0) return false;                                      // so is the first (a clear key from the start)
            for (var s2 = 0; s2 < strong.length; s2++) {
              var sx = t0 + strong[s2]; if (sx < x0 - 1e-9 || sx >= end - 1e-9) continue;
              var r2 = rhAt(sx); if (!r2) continue;
              var iv = r2.m - LP[j], c = ic(r2.m, LP[j]);
              if (iv < 3 || CONS.indexOf(c) < 0) return false;                            // 3rd 5th 6th octave on the strong beats
              if (prevS && (c === 0 || c === 7) && prevS.c === c) {                        // no parallel 5ths / octaves
                var dr = r2.m - prevS.r, dl = LP[j] - prevS.l; if (dr && dl && (dr > 0) === (dl > 0)) return false;
              }
            }
            return true;
          });
          if (!cands.length) { ok = false; break; }
          var js = rnd(cands); li = js;
          lh.push({ t: x0, d: end - x0, i: js, m: LP[js] });
          for (var s3 = 0; s3 < strong.length; s3++) { var sx3 = t0 + strong[s3]; if (sx3 >= x0 - 1e-9 && sx3 < end - 1e-9) { var r3 = rhAt(sx3); if (r3) prevS = { r: r3.m, l: LP[js], c: ic(r3.m, LP[js]) }; } }
        }
      }
      if (!ok) continue;
      return buildSight(o, key, spell, B, rh, lh);
    }
    return null;
  }
  function buildSight(o, key, spell, B, rh, lh) {
    function ab(m) { return PN.midiToAbc(m, spell).replace(/[\^_=]/g, ''); }        // the key signature supplies the accidental
    function len(d) { var L8 = d * 2; return L8 === 1 ? '' : String(L8); }
    function nmA(m) { return MT.name(MT.fromMidi(m, spell), 'ascii'); }
    function barsAbc(notes, isL) {
      var out = [];
      for (var b = 0; b < o.bars; b++) {
        var inb = notes.filter(function (n) { return n.t >= b * B - 1e-9 && n.t < (b + 1) * B - 1e-9; }), toks = [];
        inb.forEach(function (n, k) {
          var first = b === 0 && k === 0, fing = isL ? (o.pedal ? [5, 2, 1, 2][n.i === 0 ? 0 : n.i === 3 ? 1 : 2] : 5 - n.i) : n.i + 1;
          var tok = (isL && o.pedal && n.ped ? '"_Ped."' : '') + (first ? '!' + fing + '!' : '') + ab(n.m) + len(n.d);
          toks.push({ s: tok, t: n.t - b * B, d: n.d, rest: false });
        });
        out.push(PN.beamBar(toks, 1));      // the short notes of one beat share a beam (E63)
      }
      return out;
    }
    var R = barsAbc(rh, false), Lb = barsAbc(lh, true), lines = [];
    for (var q = 0; q < o.bars; q += 4) {
      var endb = q + 4 >= o.bars ? ' |]' : ' |';
      lines.push('[V:RH] ' + R.slice(q, q + 4).join(' | ') + endb);
      lines.push('[V:LH] ' + Lb.slice(q, q + 4).join(' | ') + endb);
    }
    var abc = 'X:1\nM:' + o.meter + '\nL:1/8\nQ:1/4=' + (o.bpm || 60) + '\nK:' + key + '\n%%barnumbers 0\n%%score {RH | LH}\n%%sysstaffsep 70\nV:RH clef=treble\nV:LH clef=bass stem=up\n' + lines.join('\n');      // %%barnumbers 0: 7o E160
    var on = {};
    rh.forEach(function (n) { on[n.t] = { r: n }; });
    lh.forEach(function (n) { (on[n.t] = on[n.t] || {}).l = n; });
    var ts = Object.keys(on).map(Number).sort(function (a, b) { return a - b; }), pat = [], exp = [], lonly = [];
    ts.forEach(function (x, k) {
      var e = on[x], d = k + 1 < ts.length ? ts[k + 1] - x : Math.max(e.r ? e.r.d : 0, e.l ? e.l.d : 0);
      pat.push(String(Math.round(d * 4)));
      // a RH note that starts less than a beat after a LH note that is still sounding: on the microphone the fresh LH note is still
      // loud and the RH note is often heard an octave off — not judged by pitch there either (第 14 课 W4's rule; 阶段 2 第二轮审稿)
      var underL = e.r && !e.l && lh.some(function (l) { return l.t < x - 1e-9 && x - l.t < 1 - 1e-9 && x < l.t + l.d - 1e-9; });
      if (e.r && (e.l || underL)) exp.push('*' + nmA(e.r.m));
      else if (e.r) exp.push(nmA(e.r.m));
      else { exp.push('*' + nmA(e.l.m)); lonly.push(k + 1); }                       // the LH alone under a held RH note
    });
    return { key: key, meter: o.meter, abc: abc, pattern: pat.join(' '), expect: exp.join(' '), lonly: lonly.join(' '),
      lpattern: lh.map(function (n) { return String(Math.round(n.d * 4)); }).join(' '), lexpect: lh.map(function (n) { return nmA(n.m); }).join(' '),
      n: ts.length, ev: rh.map(function (n) { return { t: n.t, m: n.m, d: n.d }; }).concat(lh.map(function (n) { return { t: n.t, m: n.m, d: n.d }; })) };
  }
  PN._sightPiece = sightPiece;      // tests
  /* data-lh="pedal" (阶段 5 视奏门槛：带踏板记号的抒情曲 8 小节): two 4-bar phrases on a pop progression of the key (one chord a bar,
     the second phrase ends V–I), the left hand a broken chord in quarters — 1-5-8-5 (4/4) or 1-5-8 (3/4, 第 30 课的型), last bar
     the root held — with "Ped." at every bar (change after the new bass, 第 25 课); the right hand a melody in its five-finger
     position on the tonic (C4–B4 + a fifth), a chord tone of the bar's chord on beat 1 (and beat 3 in 4/4), steps or a third
     elsewhere, the last bar the tonic held; rhythm from the lesson's vocabulary without rests (q h h. e, q. e).
     The left hand stays in C2–C4 (the reading range from 第 37 课) and its top note (the octave) at least a whole step below the
     right thumb (the hands never meet on one key); where a root fits in two octaves the one nearer the previous root is taken. */
  function sightPedalPiece(o) {
    var key = o.key, pc = KEYPC[key] || 0, spell = /b|F/.test(key) ? 'flat' : 'sharp';
    var tR = 60 + pc, capTop = Math.min(tR - 2, 60);
    var POS = [0, 2, 4, 5, 7], RP = POS.map(function (x) { return tR + x; });
    var B = PN.barInfo(o.meter).beats, strong = B === 4 ? [0, 2] : [0];
    var DEGS = { I: [0, 'maj'], ii: [2, 'min'], iii: [4, 'min'], IV: [5, 'maj'], V: [7, 'maj'], vi: [9, 'min'] };
    // the first phrase starts on I (the key is clear from the first bar); the second may start anywhere and ends V–I
    var TPL1 = [['I', 'V', 'vi', 'IV'], ['I', 'vi', 'IV', 'V'], ['I', 'IV', 'vi', 'V'], ['I', 'V', 'IV', 'V'], ['I', 'IV', 'I', 'V']];
    var TPL2 = [['IV', 'I'], ['vi', 'IV'], ['I', 'vi'], ['ii', 'IV'], ['IV', 'vi'], ['I', 'IV']];
    function chordPcsOf(d) { var g = DEGS[d], r = (pc + g[0]) % 12; return (g[1] === 'maj' ? [0, 4, 7] : [0, 3, 7]).map(function (x) { return (r + x) % 12; }); }
    // the roots: every octave of the chord's root in C2 … (capTop − an octave); the octaves chosen for the smallest moves of the
    // hand's shape over the whole piece (finger 5 from root to root: the hand keeps its 1-5-8 shape, 第 30 课), at most a sixth
    // (9 semitones) — a progression that needs more is drawn again
    var prog, roots, maxJump = 99;
    for (var pt = 0; pt < 80 && maxJump > 9; pt++) {
      prog = rnd(TPL1).concat(rnd(TPL2), ['V', 'I']);
      if (o.bars > 8) {      // 阶段 7 第 2 批: 12 / 16 bars in 4-bar phrases (before, bar 6 on was all IV): 12 = A B + the close,
        var a0 = prog.slice(0, 4), tail = prog.slice(4);      // 16 = A + a phrase ending on I + a chorus phrase + the close
        var CLO = [['IV', 'V', 'I', 'I'], ['vi', 'IV', 'V', 'I'], ['ii', 'V', 'I', 'I']], CHO = [['IV', 'V', 'iii', 'vi'], ['IV', 'I', 'V', 'vi'], ['vi', 'IV', 'I', 'V']];
        var mid = o.bars >= 16 ? rnd(CLO).concat(rnd(CHO)) : rnd(TPL1.filter(function (t) { return t.join() !== a0.join(); }));
        while (mid.length + 8 < o.bars) mid = mid.concat(rnd(CHO));
        prog = a0.concat(mid, tail);
      }
      while (prog.length < o.bars) prog.splice(prog.length - 2, 0, 'IV');
      prog = prog.slice(prog.length - o.bars); prog[0] = 'I';
      var cand = prog.map(function (d) {
        var r = (pc + DEGS[d][0]) % 12, c = [];
        for (var m = 36 + r; m + 12 <= capTop; m += 12) c.push(m);
        return c.length ? c : [36 + r];      // not reached: capTop − 12 ≥ 46 (≥ 48 from D up) and C, D♭ major have no chord on B / C
      });
      var cost = cand[0].map(function () { return 0; }), from = [];
      for (var b1 = 1; b1 < prog.length; b1++) {
        var nc = [], fr = [];
        cand[b1].forEach(function (m) {
          var best = Infinity, arg = 0;
          cand[b1 - 1].forEach(function (pm, k) { var c2 = cost[k] + Math.abs(m - pm); if (c2 < best) { best = c2; arg = k; } });
          nc.push(best); fr.push(arg);
        });
        cost = nc; from.push(fr);
      }
      roots = []; var kk = cost.indexOf(Math.min.apply(null, cost));
      for (var b2 = prog.length - 1; b2 >= 0; b2--) { roots[b2] = cand[b2][kk]; if (b2) kk = from[b2 - 1][kk]; }
      maxJump = 0; for (var b3 = 1; b3 < roots.length; b3++) maxJump = Math.max(maxJump, Math.abs(roots[b3] - roots[b3 - 1]));
    }
    if (maxJump > 9) return null;
    // the right hand's rhythm: the lesson's values without rests, sixteenths or ties; no syncopation unless data-sync="1" (the
    // threshold reads a new piece with the pedal and a moving left hand — the syncopations are tested on their own, 节奏测验)
    function syncopated(p) {
      var t = 0;
      return p.some(function (d) {
        var st = t; t += d;
        if (Math.abs(st - Math.round(st)) > 1e-9 && st + d > Math.ceil(st) + 1e-9) return true;
        return Math.abs(st - 1) < 1e-9 && st + d > 2 + 1e-9;      // from beat 2 over beat 3 (q h q, q q. e, q h.)
      });
    }
    var pool = PN.rhythmPatterns(o.lesson, 60, o.meter).filter(function (p) { return p.every(function (d) { return [0.5, 1, 1.5, 2, 3].indexOf(d) >= 0; }) && p.length >= 2 && p.length <= B + 2 && (o.sync || !syncopated(p)); });
    if (!pool.length) { var f0 = []; for (var q0 = 0; q0 < B; q0++) f0.push(1); pool = [f0]; }
    for (var tries = 0; tries < 400; tries++) {
      var rh = [], lh = [], i = null, ok = true, prevNct = false;
      for (var bb = 0; bb < o.bars && ok; bb++) {
        var t0 = bb * B, chord = chordPcsOf(prog[bb]), last = bb === o.bars - 1;
        var rp = last ? [B] : rnd(pool).slice(), x = t0;
        rp.forEach(function (d, ni) {
          if (!ok) return;
          var onStrong = strong.some(function (sb) { return Math.abs(x - (t0 + sb)) < 1e-9; }), approach = bb === o.bars - 2 && ni === rp.length - 1;
          var cands = [0, 1, 2, 3, 4].filter(function (j) {
            if (last) return j === 0;                                                       // ends on the tonic …
            if (approach && j > 2) return false;                                            // … reached by a step or a third
            if (onStrong && chord.indexOf(RP[j] % 12) < 0) return false;                   // a chord tone on the strong beats
            if (i !== null && Math.abs(j - i) > 2) return false;                            // steps or thirds
            if (i === null && [0, 2, 4].indexOf(j) < 0) return false;                       // starts on 1, 3 or 5
            // under the pedal a note outside the chord is a passing / neighbour note as 第 40 课 teaches it: off the strong beats
            // (above), not longer than a quarter, reached and left by a step (阶段 5 R3A 存疑 30; a leap goes to a chord tone)
            var nct = chord.indexOf(RP[j] % 12) < 0;
            if (nct && (d > 1 || i === null || Math.abs(j - i) !== 1)) return false;
            if (prevNct && i !== null && Math.abs(j - i) !== 1) return false;
            if (approach && nct && j !== 1) return false;                                   // the last bar's tonic follows by a step
            return true;
          });
          if (!cands.length) { ok = false; return; }
          var jj = rnd(cands); i = jj; prevNct = chord.indexOf(RP[jj] % 12) < 0;
          rh.push({ t: x, d: d, i: jj, m: RP[jj] }); x += d;
        });
        var rt = roots[bb];
        if (last) lh.push({ t: t0, d: B, i: 0, m: rt, ped: true });
        else (B === 4 ? [0, 7, 12, 7] : [0, 7, 12]).forEach(function (iv, k) { lh.push({ t: t0 + k, d: 1, i: k === 0 ? 0 : (iv === 7 ? 3 : 4), m: rt + iv, ped: k === 0 }); });
      }
      if (!ok) continue;
      var piece = buildSight({ bars: o.bars, bpm: o.bpm, meter: o.meter, pedal: true }, key, spell, B, rh, lh);
      piece.prog = prog;
      return piece;
    }
    return null;
  }
  PN._sightPedalPiece = sightPedalPiece;      // tests
  /* data-lh="chords" (阶段 6 E11 流行钢琴简易谱视奏，决定 D7): the right hand a melody in ONE position — the tonic (C4–B4) up a sixth,
     1–6 (fingers on 1–5, the 6th by stretching finger 5; data-span="5" keeps it to 1–5, a fifth) — with a chord symbol over every
     bar; no left-hand staff: the learner accompanies from the symbols as chosen before the take — a long root ('root'), the root
     in octaves ('oct', from 第 50 课's content) or 1-5-8-5 ('1585'; 3/4: 1-5-8), the left hand below the right hand's lowest note.
     One chord a bar, the progressions of data-lh="pedal" (I first; the second phrase ends V–I); the demo's left-hand roots move as
     little as possible (C2 …, as there). Rhythm: the lesson's vocabulary (data-lesson / data-level; no triplets): 第 39 课's
     syncopations, from data-lesson 49 第 49 课's sixteenths (in the maintenance blocks data-level="-1": from 第 50 课); at most
     B + 2 values and one rest a bar, the piece opens with a note, no rest over a bar line, the last bar the tonic held.
     Pitches as the pedal pieces: the note sounding on beat 1 (and 3 in 4/4) is a chord tone, elsewhere steps or thirds; a note
     outside the chord is a passing / neighbour note (at most a quarter, reached and left by a step); a fourth or fifth only
     between two chord tones of one bar (at most two in the piece); starts on 1, 3 or 5, ends 2–1 or 3–1.
     → {key, meter, abc, prog, chords, split, lh: {root, oct, 1585: the analyzer's data for that left hand, see chordsRec}} */
  var CH_NAMES = { flat: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'], sharp: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] };
  function sightChordsPiece(o) {
    var key = o.key, pc = KEYPC[key] || 0, spell = /b|F/.test(key) ? 'flat' : 'sharp';
    var tR = 60 + pc, capTop = Math.min(tR - 2, 60), span = o.span === 5 ? 5 : 6;
    var RP = MAJ.slice(0, span).map(function (x) { return tR + x; });
    var B = PN.barInfo(o.meter).beats, strong = B === 4 ? [0, 2] : [0];
    var DEGS = { I: [0, 'maj'], ii: [2, 'min'], iii: [4, 'min'], IV: [5, 'maj'], V: [7, 'maj'], vi: [9, 'min'] };
    var TPL1 = [['I', 'V', 'vi', 'IV'], ['I', 'vi', 'IV', 'V'], ['I', 'IV', 'vi', 'V'], ['I', 'V', 'IV', 'V'], ['I', 'IV', 'I', 'V']];
    var TPL2 = [['IV', 'I'], ['vi', 'IV'], ['I', 'vi'], ['ii', 'IV'], ['IV', 'vi'], ['I', 'IV']];
    function pcsOf(d) { var g = DEGS[d], r = (pc + g[0]) % 12; return (g[1] === 'maj' ? [0, 4, 7] : [0, 3, 7]).map(function (x) { return (r + x) % 12; }); }
    function chName(d) { var g = DEGS[d]; return CH_NAMES[spell][(pc + g[0]) % 12] + (g[1] === 'min' ? 'm' : ''); }
    function nmA(m) { return MT.name(MT.fromMidi(m, spell), 'ascii'); }
    var prog, roots, maxJump = 99;
    for (var pt = 0; pt < 80 && maxJump > 9; pt++) {
      prog = rnd(TPL1).concat(rnd(TPL2), ['V', 'I']);
      if (o.bars > 8) {      // 阶段 7 第 2 批: 12 / 16 bars in 4-bar phrases (before, bar 6 on was all IV): 12 = A B + the close,
        var a0 = prog.slice(0, 4), tail = prog.slice(4);      // 16 = A + a phrase ending on I + a chorus phrase + the close
        var CLO = [['IV', 'V', 'I', 'I'], ['vi', 'IV', 'V', 'I'], ['ii', 'V', 'I', 'I']], CHO = [['IV', 'V', 'iii', 'vi'], ['IV', 'I', 'V', 'vi'], ['vi', 'IV', 'I', 'V']];
        var mid = o.bars >= 16 ? rnd(CLO).concat(rnd(CHO)) : rnd(TPL1.filter(function (t) { return t.join() !== a0.join(); }));
        while (mid.length + 8 < o.bars) mid = mid.concat(rnd(CHO));
        prog = a0.concat(mid, tail);
      }
      while (prog.length < o.bars) prog.splice(prog.length - 2, 0, 'IV');
      prog = prog.slice(prog.length - o.bars); prog[0] = 'I';
      var cand = prog.map(function (d) { var r = (pc + DEGS[d][0]) % 12, c = []; for (var m = 36 + r; m + 12 <= capTop; m += 12) c.push(m); return c.length ? c : [36 + r]; });
      var cost = cand[0].map(function () { return 0; }), from = [];
      for (var b1 = 1; b1 < prog.length; b1++) {
        var nc = [], fr = [];
        cand[b1].forEach(function (m) {
          var best = Infinity, arg = 0;
          cand[b1 - 1].forEach(function (pm, k) { var c2 = cost[k] + Math.abs(m - pm); if (c2 < best) { best = c2; arg = k; } });
          nc.push(best); fr.push(arg);
        });
        cost = nc; from.push(fr);
      }
      roots = []; var kk = cost.indexOf(Math.min.apply(null, cost));
      for (var b2 = prog.length - 1; b2 >= 0; b2--) { roots[b2] = cand[b2][kk]; if (b2) kk = from[b2 - 1][kk]; }
      maxJump = 0; for (var b3 = 1; b3 < roots.length; b3++) maxJump = Math.max(maxJump, Math.abs(roots[b3] - roots[b3 - 1]));
    }
    if (maxJump > 9) return null;
    // a bar: 2 … B + 2 values, at most one rest, sixteenths in one beat at most (a melody to read at ♩=60, not a rhythm card)
    var pool = PN.rhythmPatterns(o.lesson, 60, o.meter, { noTrip: true }).filter(function (p) {
      var nr = p.filter(function (d) { return d < 0; }).length, t = 0, b16 = {};
      p.forEach(function (d) { var f = t - Math.floor(t + 1e-9); if (Math.abs(f - 0.25) < 1e-9 || Math.abs(f - 0.75) < 1e-9) b16[Math.floor(t + 1e-9)] = 1; t += Math.abs(d); });
      return p.length - nr >= 2 && p.length <= B + 2 && nr <= 1 && Object.keys(b16).length <= 1;
    });
    var fq = []; for (var q0 = 0; q0 < B; q0++) fq.push(1);
    if (!pool.length) pool = [fq];
    for (var tries = 0; tries < 400; tries++) {
      var rbars = [];
      for (var b = 0; b < o.bars - 1; b++) {
        var pv = b ? rbars[b - 1] : null;
        var cnd = pool.filter(function (p) {
          if (b === 0 && p[0] < 0) return false;                                      // the piece opens with a note
          if (b === o.bars - 2 && p[p.length - 1] < 0) return false;                  // the note before the last bar is played
          return !(pv && pv[pv.length - 1] < 0 && p[0] < 0);                          // no rest over a bar line
        });
        rbars.push((cnd.length ? rnd(cnd) : fq).slice());
      }
      var rh = [], ok = true, i = null, prevNct = false, leaps = 0, rep = 0;
      for (var bb = 0; bb < o.bars && ok; bb++) {
        var t0 = bb * B, chord = pcsOf(prog[bb]), last = bb === o.bars - 1, rp = last ? [B] : rbars[bb], x = t0;
        for (var ni = 0; ni < rp.length && ok; ni++) {
          var d = rp[ni];
          if (d < 0) { x -= d; continue; }                                            // a rest: the melody goes on from its last note
          var approach = bb === o.bars - 2 && ni === rp.length - 1;
          var covers = strong.some(function (sb) { var s0 = t0 + sb; return s0 >= x - 1e-9 && s0 < x + d - 1e-9; });
          var lastN = rh.length ? rh[rh.length - 1] : null, cands = [];
          for (var j = 0; j < span; j++) {
            var ct = chord.indexOf(RP[j] % 12) >= 0;
            if (last) { if (j === 0) cands.push(j); continue; }                       // ends on the tonic …
            if (approach && (j > 2 || j === 0)) continue;                             // … from 2 or 3 (not the tonic twice)
            if (covers && !ct) continue;                                              // a chord tone sounds on the strong beats
            if (i === null) { if ([0, 2, 4].indexOf(j) >= 0) cands.push(j); continue; }   // starts on 1, 3 or 5
            var mv = Math.abs(j - i);
            if (mv > 2 && !(mv <= 4 && ct && lastN.ct && lastN.bar === bb && leaps < 2)) continue;   // a 4th / 5th: chord tone to chord tone
            if (!ct && (d > 1 || mv !== 1)) continue;                                // a passing / neighbour note: short, by a step …
            if (prevNct && mv !== 1) continue;                                        // … and left by a step
            if (approach && !ct && j !== 1) continue;
            if (mv === 0 && rep >= 1) continue;                                       // a note at most twice in a row
            cands.push(j); if (mv) cands.push(j);                                     // a repeated note half as likely as a move
          }
          if (!cands.length) { ok = false; break; }
          var jj = rnd(cands), ctj = chord.indexOf(RP[jj] % 12) >= 0;
          if (i !== null && Math.abs(jj - i) > 2) leaps++;
          rep = i === jj ? rep + 1 : 0; i = jj; prevNct = !ctj;
          rh.push({ t: x, d: d, i: jj, m: RP[jj], bar: bb, ct: ctj }); x += d;
        }
      }
      if (!ok) continue;
      // the score: one staff, the chord symbol on each bar's first note or rest, the finger on the first note
      var bars = [];
      for (var b4 = 0; b4 < o.bars; b4++) {
        var t4 = b4 * B, rp4 = b4 === o.bars - 1 ? [B] : rbars[b4], x4 = t4, toks = [];
        rp4.forEach(function (d4) {
          var a4 = Math.abs(d4), L8 = a4 * 2, len = L8 === 1 ? '' : (L8 % 1 ? (L8 * 2) + '/2' : String(L8)), n4 = null;
          if (d4 > 0) rh.forEach(function (n) { if (Math.abs(n.t - x4) < 1e-9) n4 = n; });
          var tok = d4 < 0 ? 'z' + len : ((b4 === 0 && !toks.length ? '!' + Math.min(5, n4.i + 1) + '!' : '') + PN.midiToAbc(n4.m, spell).replace(/[\^_=]/g, '') + len);
          toks.push({ s: (toks.length ? '' : '"' + chName(prog[b4]) + '"') + tok, t: x4 - t4, d: a4, rest: d4 < 0 }); x4 += a4;
        });
        bars.push(PN.beamBar(toks, 1));     // the short notes of one beat share a beam, over a rest between them too; 3+3+2 one group (E63)
      }
      var lines = []; for (var q = 0; q < bars.length; q += 4) lines.push(bars.slice(q, q + 4).join(' | ') + (q + 4 >= bars.length ? ' |]' : ' |'));
      // 7o E160 (R3B 必改 9): the bar numbers at the start of the lines (05), and room between the lines for the chord row — the line
      // above's beams hang below its staff (R3: 第 67 课第 12 小节的“Dm”贴在上一行的符杠下面): default spacing 2 px at the least over 115
      // pieces of 16 bars, with %%staffsep 70 13 px
      var abc = 'X:1\nM:' + o.meter + '\nL:1/8\nQ:1/4=' + (o.bpm || 60) + '\nK:' + key + '\n%%barnumbers 0\n%%staffsep 70\n' + lines.join('\n');
      var low = Math.min.apply(null, rh.map(function (n) { return n.m; })), LHV = {};
      ['root', 'oct', '1585'].forEach(function (kd) {
        var lh = [];
        for (var b5 = 0; b5 < o.bars; b5++) {
          var t5 = b5 * B, rt = roots[b5];
          if (kd === '1585' && b5 < o.bars - 1) (B === 4 ? [0, 7, 12, 7] : [0, 7, 12]).forEach(function (iv, k) { lh.push({ t: t5 + k, d: 1, ms: [rt + iv] }); });
          else lh.push({ t: t5, d: B, ms: kd === 'oct' ? [rt, rt + 12] : [kd === 'root' ? rt + 12 : rt] });   // root: an octave up (C3 in C)
        }
        LHV[kd] = chordsRec(rh, lh, nmA);
      });
      return { key: key, meter: o.meter, abc: abc, prog: prog, chords: prog.map(chName), split: nmA(low), lh: LHV };
    }
    return null;
  }
  /* the analyzer's data for one left hand (data-lh="chords"): pattern = both hands' onsets; expect = the right hand's note, "*" where
     the left hand strikes with it or struck less than a beat before (the microphone does not judge the pitch there, as in the other
     sight-reading tests, 第 14 课 W4), the left hand's top key where it strikes alone (lonly); lpattern / lexpect = the left hand
     ("C2+C3" = an octave) — judged on MIDI by pitch class (data-lpc="1"): the learner chooses the octave */
  function chordsRec(rh, lh, nmA) {
    var on = {};
    rh.forEach(function (n) { on[n.t] = { r: n }; });
    lh.forEach(function (n) { (on[n.t] = on[n.t] || {}).l = n; });
    var ts = Object.keys(on).map(Number).sort(function (a, b) { return a - b; }), pat = [], exp = [], lonly = [];
    ts.forEach(function (x, k) {
      var e = on[x], d = k + 1 < ts.length ? ts[k + 1] - x : Math.max(e.r ? e.r.d : 0, e.l ? e.l.d : 0);
      pat.push(String(Math.round(d * 4)));
      var underL = e.r && !e.l && lh.some(function (l) { return l.t < x - 1e-9 && x - l.t < 1 - 1e-9 && x < l.t + l.d - 1e-9; });
      if (e.r && (e.l || underL)) exp.push('*' + nmA(e.r.m));
      else if (e.r) exp.push(nmA(e.r.m));
      else { exp.push('*' + nmA(Math.max.apply(null, e.l.ms))); lonly.push(k + 1); }
    });
    var ev = rh.map(function (n) { return { t: n.t, m: n.m, d: n.d }; });
    lh.forEach(function (n) { n.ms.forEach(function (m) { ev.push({ t: n.t, m: m, d: n.d, vel: 0.5 }); }); });
    return { pattern: pat.join(' '), expect: exp.join(' '), lonly: lonly.join(' '), n: ts.length, ev: ev,
      lpattern: lh.map(function (n) { return String(Math.round(n.d * 4)); }).join(' '), lexpect: lh.map(function (n) { return n.ms.map(nmA).join('+'); }).join(' ') };
  }
  PN._sightChordsPiece = sightChordsPiece;      // tests
  /* pn-sight data-test="1": a graded sight-reading test (照阶段 3 考核的做法): the piece of the day is shown only on request, stays until it
     has been measured (a reload shows the same one), the demo plays only after the take; the analyzer is a two-hand pn-rec built from
     the piece (data-thresh, default "dev<=60 err<=3"; data-midi-thresh optional, e.g. "lhit>=0.9"); data-pass / data-mark go to it.
     Without data-test, data-lh="voice" pieces are shown like the other generated pieces (practice). */
  function initSightTest(box) {
    var lesson = num(box, 'lesson', 37), bars = num(box, 'bars', 8), bpm = num(box, 'bpm', 60), test = box.getAttribute('data-test') === '1';
    if (num(box, 'level', 0) < 0) lesson = Math.max(5, lesson - 1);      // data-level="-1": one lesson easier (as the other generators)
    var meters = str(box, 'meter', '4/4').split(/\s+/), keys = str(box, 'keys', box.getAttribute('data-lh') === 'chords' ? 'C G D F' : 'C G D').split(/\s+/).filter(function (k) { return KEYPC[k] !== undefined; });
    if (!keys.length) keys = ['C'];
    var lhMode = box.getAttribute('data-lh') === 'voice' ? 'voice' : box.getAttribute('data-lh') === 'pedal' ? 'pedal' : box.getAttribute('data-lh') === 'chords' ? 'chords' : 'long', passId = box.getAttribute('data-pass') || '', mark = box.getAttribute('data-mark') || '';
    var thresh = box.getAttribute('data-thresh') || 'dev<=60 err<=3', mth = box.getAttribute('data-midi-thresh') || '', exam = /^exam-/.test(passId);
    // data-lh="chords": the left hands the learner may choose (data-lhs; default: long root and 1-5-8-5, the octave from 第 50 课's content)
    var LHS = str(box, 'lhs', lesson >= 50 ? 'root oct 1585' : 'root 1585').split(/\s+/).filter(function (k) { return ['root', 'oct', '1585'].indexOf(k) >= 0; });
    if (!LHS.length) LHS = ['root'];
    function lhName(k, meter) { return k === 'root' ? '长音根音' : k === 'oct' ? '根音八度' : (meter === '3/4' ? '1-5-8' : '1-5-8-5'); }
    function lhRow(cur0, onPick) {      // 左手：[长音根音] [根音八度] [1-5-8-5]
      var r = el('div', 'pn-row'); r.appendChild(el('span', 'pn-note', '左手（自己选一种配法，左手的音都在右手最低的音下面；只有麦克风时，选“长音根音”机器才判右手的音）：'));
      LHS.forEach(function (k) {
        var b = el('button', 'pn-btn' + (cur0.sel === k ? ' ok' : ''), lhName(k, cur0.meter));
        b.onclick = function () { if (cur0.sel === k) return; cur0.sel = k; onPick(k); };
        r.appendChild(b);
      });
      return r;
    }
    // the exam's component (data-pass) and the mock exam's (data-mark, same id) keep today's piece apart (阶段 3 第二轮 W8)
    var SKEY = 'pn-sight-' + (passId || (mark ? 'mark-' + mark : 'practice')) + (lhMode === 'chords' ? '-chords-' + lesson + '-' + meters.join('_') : '') + '-v1', KN = { C: 'C 大调', G: 'G 大调', D: 'D 大调', F: 'F 大调', A: 'A 大调', Bb: '♭B 大调', Eb: '♭E 大调', E: 'E 大调' };
    function make1() { var oo = { key: rnd(keys), meter: rnd(meters), bars: bars, lesson: lesson, bpm: bpm, lhMode: lhMode, sync: box.getAttribute('data-sync') === '1' }; if (lhMode === 'chords') { oo.span = num(box, 'span', 6); var pz = sightChordsPiece(oo); if (pz) pz.sel = LHS[0]; return pz; } return lhMode === 'pedal' ? sightPedalPiece(oo) : sightPiece(oo); }
    function make() { for (var t = 0; t < 8; t++) { var pz = make1(); if (pz) return pz; } return null; }      // 阶段 7 第 2 批: a piece that could not be made (16 bars: 1 in 20) is drawn again, not left blank
    function today() { return PN.records && PN.records.today ? PN.records.today(new Date()) : new Date().toISOString().slice(0, 10); }
    function lsGet() { try { var v = JSON.parse(localStorage.getItem(SKEY) || 'null'); return v && v.d === today() ? v.cur : null; } catch (e) { return null; } }
    function lsSet(v) { try { if (v) localStorage.setItem(SKEY, JSON.stringify({ d: today(), cur: v })); else localStorage.removeItem(SKEY); } catch (e) { } }
    box.classList.add('pn-w'); box.innerHTML = '';
    box.appendChild(el('div', 'pn-head', '▶ ' + (box.getAttribute('data-title') || (lhMode === 'voice' ? '两个声部的视奏' : lhMode === 'pedal' ? '带踏板的视奏' : lhMode === 'chords' ? '流行钢琴简易谱视奏' : '双手视奏') + '：一首没见过的 ' + bars + ' 小节（♩=' + bpm + '）')));
    if (!test && lhMode === 'chords') {      // practice: a new piece each time; the demo plays the right hand with the chosen left hand
      var hostC = el('div'); box.appendChild(hostC);
      var rowC = el('div', 'pn-row'), againC = el('button', 'pn-btn', '↻ 换一题'), demoC = el('button', 'pn-btn', '♪ 示范（右手 + 选的左手）');
      rowC.appendChild(againC); rowC.appendChild(demoC); box.appendChild(rowC);
      var markC = markRow(box, rowC, '✓ 这一题弹完了'), pcC = null;
      var showC = function () {
        var keep = pcC ? pcC.sel : null; pcC = make(); hostC.innerHTML = ''; if (!pcC) return; if (keep && LHS.indexOf(keep) >= 0) pcC.sel = keep;
        var sc = el('div', 'mt-score'), sp = document.createElement('script'); sc.setAttribute('data-width', '620'); sc.setAttribute('data-preview', 'generated'); sc.setAttribute('data-chords', 'on');
        sp.type = 'text/vnd.abc'; sp.textContent = pcC.abc; sc.appendChild(sp); hostC.appendChild(sc);
        var pick = function () { var nr = lhRow(pcC, pick); hostC.replaceChild(nr, hostC.lastChild); };
        hostC.appendChild(lhRow(pcC, pick));
        if (window.MT && MT.initAll) MT.initAll(hostC);
      };
      demoC.onclick = function () { if (!pcC) return; var spb = 60 / bpm; playEvents(pcC.lh[pcC.sel].ev.map(function (e) { return { t: e.t * spb, m: e.m, d: e.d * spb * 0.9, vel: e.vel }; })); };
      againC.onclick = function () { markC(); showC(); }; showC(); return;
    }
    if (!test) {      // practice: a new piece each time, with its own playback
      var host0 = el('div'); box.appendChild(host0);
      var rowP = el('div', 'pn-row'), againP = el('button', 'pn-btn', '↻ 换一题'); rowP.appendChild(againP); box.appendChild(rowP);
      var markP = markRow(box, rowP, '✓ 这一题弹完了');
      var showP = function () { var pc = make(); host0.innerHTML = ''; if (!pc) return; var sc = el('div', 'mt-score'), sp = document.createElement('script'); sc.setAttribute('data-width', '620'); sc.setAttribute('data-preview', 'generated'); sp.type = 'text/vnd.abc'; sp.textContent = pc.abc; sc.appendChild(sp); host0.appendChild(sc); if (window.MT && MT.initAll) MT.initAll(host0); };
      againP.onclick = function () { markP(); showP(); }; showP(); return;
    }
    box.appendChild(el('div', 'pn-note', lhMode === 'chords' ? '视奏三步：① 看 20–30 秒：调号、右手的最高和最低的音、每小节上方的和弦记号；在下面选好左手怎么配（左手的音都在右手最低的音下面），把两只手放进位置；② 在腿上默数一遍右手的节奏；③ 点下面分析器的“开始”，先听一小节预备拍，然后跟着节拍器不停地弹完，错了也不回头。测的这一遍只在心里数拍，不出声。每首只测一遍。' : '视奏三步：① 看 20–30 秒：调号、两只手的最高和最低的音、' + (lhMode === 'voice' ? '左手那条旋律在哪几拍动' : lhMode === 'pedal' ? '每小节左手的根音（左手每小节都是同一个型：4/4 弹 1-5-8-5，3/4 弹 1-5-8）和踏板记号' : '左手在哪几拍换音') + '，把两只手放进位置；② 在腿上默数一遍两只手的节奏；③ 点下面分析器的“开始”，先听一小节预备拍，然后跟着节拍器不停地弹完，错了也不回头。测的这一遍只在心里数拍，不出声。每首只测一遍。'));
    var row = el('div', 'pn-row'), bShow = el('button', 'pn-btn big', '▶ 显示今天的视奏曲'), bNew = el('button', 'pn-btn', '↻ 换一首'), lab = el('span', 'pn-note', ''), bDemo = el('button', 'pn-btn', '♪ 示范（测完再听）');
    row.appendChild(bShow); row.appendChild(bNew); row.appendChild(lab); row.appendChild(bDemo); box.appendChild(row);
    var host = el('div'); box.appendChild(host);
    var cur = null, timer = 0, count = 0;
    function official() { return !!(passId && PN.records && PN.records.firstToday(passId)); }
    function render(fresh) {
      clearInterval(timer); host.innerHTML = ''; count++;
      var off = official(), keep = !fresh ? lsGet() : null;
      cur = keep || make(); if (!cur) { host.textContent = '（没能生成题目，请点“换一首”。）'; return; }
      lsSet(cur);      // shown = to be measured: the same piece until it has been measured, also after a reload
      bShow.style.display = 'none'; bNew.style.display = 'none'; bDemo.style.display = ''; bDemo.disabled = true;
      lab.textContent = (KN[cur.key] || cur.key) + '，' + cur.meter + (off ? ' · 今天的第一遍：就测这一首' : ' · 第 ' + count + ' 首') + '；测完才能换下一首';
      var sc = el('div', 'mt-score'), sp = document.createElement('script');
      sc.setAttribute('data-width', '620'); sc.setAttribute('data-noplay', ''); sc.setAttribute('data-preview', 'generated');
      sp.type = 'text/vnd.abc'; sp.textContent = cur.abc; sc.appendChild(sp); host.appendChild(sc);
      var rec = null, chooser = null;
      if (lhMode === 'chords') {
        if (!cur.sel || LHS.indexOf(cur.sel) < 0) cur.sel = LHS[0];
        var pickL = function () { lsSet(cur); var nr = lhRow(cur, pickL); host.replaceChild(nr, chooser); chooser = nr; buildRec(); };
        chooser = lhRow(cur, pickL); host.appendChild(chooser);
      }
      buildRec();
      function buildRec() {
      if (rec && rec.parentNode) rec.parentNode.removeChild(rec);
      var A0 = lhMode === 'chords' ? cur.lh[cur.sel] : cur;
      rec = el('div', 'pn-rec');
      [['label', lhMode === 'voice' ? '两个声部的视奏' : lhMode === 'pedal' ? '带踏板的视奏' : lhMode === 'chords' ? '流行钢琴简易谱视奏（左手：' + lhName(cur.sel, cur.meter) + '）' : '双手视奏'], ['mode', 'timing'], ['hands', '2'], ['bpm', bpm], ['meter', cur.meter], ['bars', bars], ['countin', '1'],
       ['pattern', A0.pattern], ['expect', A0.expect], ['lpattern', A0.lpattern], ['lexpect', A0.lexpect], ['thresh', thresh]].forEach(function (a) { rec.setAttribute('data-' + a[0], String(a[1])); });
      if (A0.lonly) rec.setAttribute('data-lonly', A0.lonly);      // a pending piece stored before this change has none: harmless
      // data-lh="chords": the left hand is not written — the keys below the right hand's lowest note are the left hand's, judged by
      // pitch class (any octave; an octave = two keys of the root)
      if (lhMode === 'chords') {
        rec.setAttribute('data-split', cur.split); rec.setAttribute('data-lpc', '1');
        // 1-5-8-5 on the microphone only: a left-hand key every beat under every right-hand note — no right-hand pitch can be judged
        // (第 14 课 W4) and the rough pitch-class check of the left hand's onsets gave up to 3 errors on a correct take (WS6 第二批,
        // real samples) — it measures the rhythm, the share of notes heard and stops, as the pedal pieces; the notes by ear and video
        // the root in octaves: the low octave under the right hand made the pitch detector hear right-hand notes as low notes
        // (C5 → F2, B4 → C♯2): correct takes with up to 4 errors in G 3/4 (WS6 第二批, real samples) — the same measure
        if (cur.sel === '1585' || cur.sel === 'oct') rec.setAttribute('data-mic-thresh', box.getAttribute('data-mic-thresh') || 'dev<=60 found>=0.9 extra<=2 missrun<=1 tail<=0');
      }
      else rec.setAttribute('data-lhand', 'low');
      // the left hand's errors count in err (data-err-both): an lhit threshold is not needed any more (a 4-bar piece has only
      // 4–6 LH notes, lhit>=0.9 would fail one slip, stricter than "合计 ≤ 3"; 阶段 2 第二轮 W4) — dropped here
      rec.setAttribute('data-err-both', '1');
      var mth2 = mth.split(/\s+/).filter(function (t) { return t && !/^lhit/.test(t); }).join(' ');
      // pedal pieces: the pedal is changed at every bar's first note (MIDI judges it: ped, 7 of 8 changes by default)
      if (lhMode === 'pedal') {
        rec.setAttribute('data-pedal', 'bar'); if (!/(^|\s)ped/.test(mth2)) mth2 = (mth2 + ' ped>=0.875').trim();
        // only a microphone: under the pedal the left hand's ringing notes make the pitch check wrong both ways (阶段 5 R2B: a correct
        // take failed 13 of 48 times, 4 wrong right-hand notes passed 6 of 24) — it measures the rhythm, the share of notes heard and
        // stops; the notes are counted against the demo by ear (see the note after the take)
        rec.setAttribute('data-mic-thresh', box.getAttribute('data-mic-thresh') || 'dev<=60 found>=0.9 extra<=2 missrun<=1 tail<=0');
      }
      if (mth2) rec.setAttribute('data-midi-thresh', mth2);
      if (!exam) rec.setAttribute('data-tempos', '48');
      // an official test's data-mark (the same-action items, 01 §5) goes to the analyzer too: before, only one of the two was set
      // and the official component's warms were lost (阶段 4 修改核对: x4 ⑩, pass-l37-3)
      if (passId) rec.setAttribute('data-pass', passId);
      if (mark) rec.setAttribute('data-mark', mark);
      if (box.getAttribute('data-part')) rec.setAttribute('data-part', box.getAttribute('data-part'));
      host.appendChild(rec);
      if (window.MT && MT.initAll) MT.initAll(host); PN.initAll(host);
      }
      timer = setInterval(function () {
        if (!box.isConnected) { clearInterval(timer); return; }      // 7q E206
        if (!rec._last) return;
        clearInterval(timer); lsSet(null);
        var bb = rec.querySelector('.pn-btn.big'); if (bb) { bb.disabled = true; bb.textContent = '这一首已经测过了'; }
        bDemo.disabled = false; bNew.style.display = '';
        if (chooser) chooser.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
        // 第 6 批 E114 (= E105, W18): the result bar's “改判” buttons come only with a recorded take (data-pass); a practice copy says what to do instead
        var flip = [].some.call(rec.querySelectorAll('button'), function (b) { return /^改判为/.test(b.textContent); });
        var NO = flip ? '就点“改判为没合格”' : '这一遍就当没做到', YES = flip ? '确认以后点“改判为合格”' : '确认以后这一遍就当做到了';
        // 7l E168 (R2-乙必改 8): the budget said is this test's own err (data-midi-thresh, else data-thresh; 3 when neither has one) — it said 3
        // where the standard was err<=5 (维护块, x7 ⑨) or 4 (第 64 课)
        var errOf = function (s0) { var m0 = /(?:^|\s)err<=(\d+)/.exec(s0 || ''); return m0 ? +m0[1] : null; }, eN = errOf(mth) !== null ? errOf(mth) : errOf(thresh) !== null ? errOf(thresh) : 3;
        host.appendChild(el('div', 'pn-note', lhMode === 'chords' ? '这一首测过了：现在点“回放这一遍”和“示范”对照着听。左手：连 MIDI 时机器按和弦记号核对你选的那种配法（根音、五音，哪个八度都行），和右手一起算进“合计 ≤ ' + eN + '”（1-5-8-5 弹错一个小节就是 4 个音）。只有麦克风时，' + (cur.sel !== 'root' ? '左手选了' + lhName(cur.sel, cur.meter) + '，低音一直很响，机器只判两只手的节奏、听到的音够不够、有没有停下，不判音对不对：回放和“示范”对照着逐小节听，先听右手，再听左手，' : '机器判右手的音和两只手的节奏（左手同时落下、刚落下的那一拍里，右手的音只粗查），左手的音回放和“示范”对照着听，') + '两只手的错音、漏音、多弹合计超过 ' + eN + ' 个，' + NO + '；它把弹对的音判错了，' + YES + '。再测请点“换一首”：同一首再弹就不算视奏了。' : '这一首测过了：现在点“回放这一遍”和“示范”对照着听。' + (lhMode === 'voice' ? '左手那条旋律的错音' : '左手的错音') + '也算进“合计 ≤ ' + eN + '”里（连 MIDI 时左手由机器核对），超过了' + (flip ? '就点“改判为没合格”' : '，这一遍就当没做到') + '；它把弹对的音判错了，' + YES + '。' + (lhMode === 'pedal' ? '踏板：连 MIDI 时机器判每小节换得对不对（8 次里至少 7 次）；只有麦克风时听回放自查——换的地方声音不断、前一个和弦也不糊进来，错了两处或更多' + (flip ? '就点“改判为没合格”' : '，这一遍就当没做到') + '。只有麦克风时，机器只测节奏、听到的音够不够多、有没有停下，不判音对不对：回放和“示范”对照着逐小节听两只手的音，错音、漏音合计超过 ' + eN + ' 个，' + (flip ? '也点“改判为没合格”' : '这一遍也当没做到') + '。' : '') + '再测请点“换一首”：同一首再弹就不算视奏了。'));
      }, 500);
    }
    bNew.onclick = function () { render(true); };
    bShow.onclick = function () { render(false); };
    bDemo.onclick = function () { if (!cur) return; var spb = 60 / bpm; playEvents((lhMode === 'chords' ? cur.lh[cur.sel].ev : cur.ev).map(function (e) { return { t: e.t * spb, m: e.m, d: e.d * spb * 0.9, vel: e.vel }; })); };
    if (lsGet()) render(false);      // a piece shown earlier today and not yet measured comes back
    else { bNew.style.display = 'none'; bDemo.style.display = 'none'; lab.textContent = '准备好了再点“显示”：显示以后看 20–30 秒就开始；显示了就要测，一直保留到测完。'; }
  }
  PN.register('.pn-sight', function (box) {
    if (box.getAttribute('data-test') === '1' || box.getAttribute('data-lh') === 'voice' || box.getAttribute('data-lh') === 'pedal' || box.getAttribute('data-lh') === 'chords') return initSightTest(box);
    var lesson = num(box, 'lesson', 10), level = num(box, 'level', 0), bars = num(box, 'bars', 8), bpm = num(box, 'bpm', 60);
    var L = Math.max(5, lesson + (level < 0 ? -1 : 0)), v = (window.PN_VOCAB || {})[String(L)];
    var hands = str(box, 'hands', 'R');
    box.classList.add('pn-w');
    function melody() {
      // every note stays inside the five-finger position of the key (RH: tonic C4–B4 upwards; LH: tonic = finger 5, C3 D3 F2 G2),
      // the key is any key taught so far, and eighth notes inside one beat are beamed together
      var both = hands === 'RL', keys = (v.key || ['C']).filter(function (k) { return KEYSIG[k]; }); if (!keys.length) keys = ['C'];
      var key = rnd(keys), pc = KEYPC[key] || 0, spell = /b|F/.test(key) ? 'flat' : 'sharp';   // spell like the key signature (F: B♭, not A♯)
      var tR = 60 + pc, tL = 48 + pc; while (tL > 50) tL -= 12;           // C3 D3 F2 G2 (the left-hand positions of the book)
      function fits(t, rg) { return rg && t >= nm(rg[0]) && t + 7 <= nm(rg[1]); }
      if (!fits(tL, v.bass) && fits(tL + 12, v.bass)) tL += 12;
      var POS = [0, 2, 4, 5, 7];                                           // degrees 1–5 of the major scale
      var hand1 = hands === 'L' ? 'L' : 'R', t0 = hand1 === 'L' ? tL : tR, pos = POS.map(function (x) { return t0 + x; });
      var meter = box.getAttribute('data-meter') || ((v.meter || ['4/4']).indexOf('4/4') >= 0 ? '4/4' : v.meter[0]), sb = PN.barInfo(meter), beats = sb.bar;   // beats: bar length in quarter notes (3/8 → 1.5)
      var pats = PN.rhythmPatterns(L, bars, meter, { noTrip: true }), i = rnd([0, 2]), abc = [], maxLeap = lesson < 10 ? 2 : 4;
      for (var a = 1; a < pats.length; a++) {   // no rest across a bar line (end of one bar + start of the next)
        var prev = pats[a - 1];
        if (prev[prev.length - 1] < 0 && pats[a][0] < 0) {
          for (var c2 = a + 1; c2 < pats.length; c2++) if (pats[c2][0] > 0) { var t2 = pats[a]; pats[a] = pats[c2]; pats[c2] = t2; break; }
        }
      }
      if (pats[0] && pats[0][0] < 0) {     // a sight-reading piece does not open with a rest
        for (var sw = 1; sw < pats.length; sw++) if (pats[sw][0] > 0) { var tmp = pats[0]; pats[0] = pats[sw]; pats[sw] = tmp; break; }
        if (pats[0][0] < 0) { pats[0] = []; for (var fb = 0; fb < sb.beats; fb++) pats[0].push(sb.u); }
      }
      var lastBar = pats[bars - 1]; if (lastBar && lastBar[lastBar.length - 1] < 0) lastBar[lastBar.length - 1] = -lastBar[lastBar.length - 1];
      // the piece ends on a long note held through the last bar (阶段 2 第二轮审稿: 42 % used to end on an eighth on "4 and")
      var ENDV = { '4/4': ['w', 4], '3/4': ['h.', 3], '2/4': ['h', 2], '3/8': ['q.', 1.5], '6/8': ['h.', 3] }[meter], vd = (v && v.dur) || [];
      if (ENDV && vd.indexOf(ENDV[0]) >= 0) pats[bars - 1] = [ENDV[1]];
      else if (meter === '4/4' && vd.indexOf('h') >= 0) pats[bars - 1] = [2, 2];
      function lenTok(len) { return len === 1 ? '' : (len % 1 ? (len * 2) + '/2' : String(len)); }
      pats.forEach(function (p, b) {
        var toks = [], t = 0;
        p.forEach(function (d, k) {
          var last = b === bars - 1 && k === p.length - 1, a2 = Math.abs(d), tok;
          if (d < 0) tok = 'z' + lenTok(a2 * 2);
          else {
            if (last) i = 0;
            else { var step = rnd([-1, 1, -1, 1, -2, 2, 0, maxLeap > 2 ? rnd([-3, 3, -4, 4]) : 1]); i = Math.max(0, Math.min(pos.length - 1, i + step)); }
            var fg = (b === 0 && k === 0) ? '!' + (hand1 === 'L' ? 5 - i : i + 1) + '!' : '';
            tok = fg + PN.midiToAbc(pos[i], spell).replace(/[\^_=]/g, '') + lenTok(a2 * 2);   // the key signature supplies the accidental
          }
          toks.push({ s: tok, t: t, d: a2, rest: d < 0 }); t += a2;
        });
        // beam per beat (3/8: the whole bar, 6/8: a dotted quarter); a rest between two short notes stays under the beam; 3+3+2 one group (E63)
        abc.push(PN.beamBar(toks, sb.u < 1 - 1e-9 ? sb.bar : sb.u));
      });
      var lines = []; for (var j = 0; j < abc.length; j += 4) lines.push(abc.slice(j, j + 4).join(' | '));
      if (!both) return 'X:1\nM:' + meter + '\nL:1/8\nQ:1/4=' + bpm + '\nK:' + key + (hands === 'L' ? ' clef=bass' : '') + '\n%%barnumbers 0\n' + lines.join(' |\n') + ' |]';      // %%barnumbers 0: E160
      // both hands (data-hands="RL"): the left hand follows the lesson's hands-together rule, inside its five-finger position.
      //   ht = 'lh_long': one long note per bar (tonic; the dominant = finger 1 in the 3rd bar of each four);
      //   ht = true: two half notes, root and fifth of the chord: I = tonic + dominant (5–1), V = dominant + supertonic (1–4).
      var tonicL = tL, domL = tL + 7, supL = tL + 2;
      function tk(m) { return PN.midiToAbc(m, spell).replace(/[\^_=]/g, ''); }
      var lh = [];
      for (var bb = 0; bb < bars; bb++) {
        var isV = bb % 4 === 2 && bb !== bars - 1, root = isV ? domL : tonicL;
        if (v.ht === true && beats === 4 && bb !== bars - 1) lh.push(tk(root) + '4 ' + tk(isV ? supL : domL) + '4');
        else lh.push(tk(root) + lenTok(beats * 2));      // one long note filling the bar (3/8: a dotted quarter)
      }
      if (lh.length) lh[0] = '!5!' + lh[0];      // left hand 5 on the tonic
      var linesL = []; for (var j2 = 0; j2 < lh.length; j2 += 4) linesL.push(lh.slice(j2, j2 + 4).join(' | '));
      var body = lines.map(function (ln, k) { var endBar = k === lines.length - 1 ? ' |]' : ' |'; return '[V:R] ' + ln + endBar + '\n[V:L] ' + linesL[k] + endBar; }).join('\n');
      return 'X:1\nM:' + meter + '\nL:1/8\nQ:1/4=' + bpm + '\n%%score {R L}\n%%sysstaffsep 70\nK:' + key + '\n%%barnumbers 0\nV:R clef=treble\nV:L clef=bass\n' + body;      // %%barnumbers 0: E160
    }
    PN._sightAbc = function () { return melody(); };   // tests
    function render() {
      box.innerHTML = '';
      box.appendChild(el('div', 'pn-head', '▶ 视奏：' + bars + ' 小节随机新题（用到第 ' + L + ' 课为止的内容）'));
      box.appendChild(el('div', 'pn-note', (lesson >= 10 ? '先按视奏三步：看拍号、调号和最高最低的音；默数一遍节奏；' : '弹之前先看一遍：拍号、最高和最低的音；再默数一遍节奏。然后') + '开节拍器 ♩=' + bpm + '，只往前走，错了也不停。弹完再点谱上的“播放”核对。'));
      var host = el('div', 'mt-score'), abc = melody(), sc = document.createElement('script');
      sc.type = 'text/vnd.abc'; sc.textContent = abc; host.appendChild(sc); host.setAttribute('data-preview', 'generated');
      box.appendChild(host);
      if (window.MT && MT.initAll) MT.initAll(box);
      var rowS = el('div', 'pn-row'), again = el('button', 'pn-btn', '↻ 换一题'); rowS.appendChild(again);
      var markOne = markRow(box, rowS, '✓ 这一题弹完了'); again.onclick = function () { markOne(); render(); };
      box.appendChild(rowS);
    }
    if (!v) { box.textContent = 'pn-sight: unknown lesson ' + L; return; }
    render();
  });
  /* .pn-stretch: today's stretch-time stopwatch (start / pause / quick adds / reset). It writes the same per-day store as
     the L24 / L41 / L44 page timers ('pn-l24-oct-YYYY-MM-DD', milliseconds), so every page adds to one daily total.
     data-label: what is timed (default 张手); data-stop: the message at 5 minutes;
     data-adds: quick-add buttons "44=前奏曲全曲一遍|17=1-5-8-5 一遍" (seconds=label; default "30=+30 秒|60=+1 分钟"). */
  PN.stretchKey = function (d) { d = d || new Date(); return 'pn-l24-oct-' + d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  PN.register('.pn-stretch', function (box) {
    function load(k) { try { return +(localStorage.getItem(k) || 0) || 0; } catch (e) { return 0; } }
    function save(k, v) { try { localStorage.setItem(k, String(Math.max(0, Math.round(v)))); } catch (e) { } }
    var label = box.getAttribute('data-label') || '张手';
    var stopMsg = box.getAttribute('data-stop') || '到 5 分钟了：今天不再做张手类的练习，剩下的改用不张手的弹法。';      // 7y E244 (RR4): 一天合计 5 分钟
    var key = PN.stretchKey(), t0 = 0, base = 0, iv = null, lastSave = 0;
    box.innerHTML = '';
    var row = el('div', 'pn-row'), go = el('button', 'pn-btn big', '▶ 开始'), show = el('span', 'pn-big sm'), msg = el('span', 'pn-note');
    show.style.marginLeft = '12px'; msg.style.marginLeft = '12px';
    row.appendChild(go); row.appendChild(show); row.appendChild(msg); box.appendChild(row);
    var row2 = el('div', 'pn-row');
    function total() { return iv ? base + (Date.now() - t0) : load(key); }
    function render() {
      var s = Math.floor(total() / 1000), m = Math.floor(s / 60), r = s % 60;
      show.textContent = '今天的' + label + '时间：' + m + ' 分 ' + (r < 10 ? '0' : '') + r + ' 秒';
      if (s >= 300) { show.style.color = 'var(--s8-ink)'; msg.textContent = stopMsg; }
      else if (s >= 270) { show.style.color = 'var(--s2-ink)'; msg.textContent = '快到 5 分钟了。'; }
      else { show.style.color = ''; msg.textContent = iv ? '正在计时（只在' + label + '的时候让它走）' : ''; }
      if (iv && Date.now() - lastSave > 5000) { save(key, total()); lastSave = Date.now(); }
    }
    go.addEventListener('click', function () {
      if (iv) { save(key, total()); clearInterval(iv); iv = null; go.textContent = '▶ 开始'; }
      else { key = PN.stretchKey(); base = load(key); t0 = Date.now(); lastSave = t0; iv = setInterval(function () { if (!box.isConnected) { save(key, total()); clearInterval(iv); iv = null; return; } render(); }, 500); go.textContent = '■ 暂停'; }      // 7q E206
      render();
    });
    (box.getAttribute('data-adds') || '30=+30 秒|60=+1 分钟').split('|').forEach(function (it) {
      var m = it.match(/^\s*(\d+)\s*=\s*(.+?)\s*$/); if (!m) return;
      var sec = +m[1], txt = m[2].charAt(0) === '+' ? m[2] : m[2] + '（+' + sec + ' 秒）', b = el('button', 'pn-btn sm', '');
      b.textContent = txt;
      b.addEventListener('click', function () {
        if (iv) { base += sec * 1000; save(key, total()); }
        else { key = PN.stretchKey(); save(key, load(key) + sec * 1000); }
        render();
      });
      row2.appendChild(b);
    });
    var zero = el('button', 'pn-btn sm', '今天清零');
    zero.addEventListener('click', function () {
      if (!window.confirm('把今天的' + label + '时间清零？')) return;
      if (iv) { clearInterval(iv); iv = null; go.textContent = '▶ 开始'; }
      key = PN.stretchKey(); save(key, 0); render();
    });
    row2.appendChild(zero); box.appendChild(row2);
    box.appendChild(el('div', 'pn-note', '和其他课的张手计时记在同一个地方：同一天里各页的时间加在一起，第二天自动从 0 开始。一天练两次的，两次合起来按 5 分钟算。'));      // 7z (NP-1): no phone
    render();
  });
  /* .pn-timer (阶段 7 第 1 批 E23): a countdown for the long timed tasks (第 63 课 10 分钟换算，第 64、65 课每首 15 分钟，第 66–68 课
     和毕业 C 每首 20 分钟，第 69、70 课和毕业 B 60 分钟). data-min (minutes); data-label (what is timed). ▶ 开始 / ■ 暂停 / ▶ 继续:
     a pause is not counted. At the limit one tone and "时间到"; it goes on counting (the time over is shown). After every 25 minutes
     of timing it says to rest 5 minutes (01 §5): pause, rest, go on. "✓ 完成" ends it — "用了 43 分 12 秒（在 60 分钟以内 ✓）".
     Kept for the day: a reload goes on where it was. data-pass (+ data-part): "完成" records one attempt, within the limit = 合格
     (the result bar can flip it, as on the analyzers); data-mark: the items it practises get today's practice mark when it is
     finished. */
  PN.register('.pn-timer', function (box) {
    var mins = +(box.getAttribute('data-min') || 0) || 0, label = box.getAttribute('data-label') || '这项任务', lim = mins * 60000;
    var passId = box.getAttribute('data-pass') || '', part = box.getAttribute('data-part') || null, mark = box.getAttribute('data-mark') || '';
    // 7p E199 (第 69 课: a half-song frame changing its question moved the ★ frame's place among the page's timers, and its time went
    // under another key): data-key="…" — the clock kept under that name; without it as before (pass id, first mark, else the place)
    var dKey = (box.getAttribute('data-key') || '').trim();
    var REST = 25 * 60000, SKEY = 'pn-timer-' + (dKey ? 'key-' + dKey : passId || (mark ? 'mark-' + mark.split(/\s+/)[0] : 'p' + [].indexOf.call(document.querySelectorAll('.pn-timer'), box))) + (part ? '-' + part : '') + (box.hasAttribute('data-review-only') ? '-rv' : '') + '-v1';      // E55: the short task's own clock
    function today() { return PN.records && PN.records.today ? PN.records.today(new Date()) : new Date().toISOString().slice(0, 10); }
    function load() { try { var v = JSON.parse(localStorage.getItem(SKEY) || 'null'); return v && v.d === today() ? v : null; } catch (e) { return null; } }
    function save() { try { localStorage.setItem(SKEY, JSON.stringify(st)); } catch (e) { } }
    function fresh() { return { d: today(), acc: 0, run: null, done: null, rests: 0, up: 0 }; }
    var st = load() || fresh(), iv = null;
    function used() { return st.acc + (st.run ? Date.now() - st.run : 0); }
    function mmss(ms) { var s0 = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s0 / 60) + ':' + ('0' + s0 % 60).slice(-2); }
    function fenmiao(ms) { var s0 = Math.max(0, Math.round(ms / 1000)); return Math.floor(s0 / 60) + ' 分 ' + ('0' + s0 % 60).slice(-2) + ' 秒'; }
    function beep(f) { try { var c = MT.audio.ensure(); if (c) MT.audio.tone(f || 880, c.currentTime + 0.05, 0.6, { vel: 0.8 }); } catch (e) { } }
    box.classList.add('pn-w'); box.innerHTML = '';
    box.appendChild(el('div', 'pn-head', '⏱ 计时 · ' + label + (mins ? '（' + mins + ' 分钟）' : '')));
    if (passId && PN.records && PN.records.reviewOnlyWhy && box.hasAttribute('data-review-only')) { var rw0 = PN.records.reviewOnlyWhy(passId); box.appendChild(el('div', 'pn-note', '复习短题：' + (rw0 ? rw0 + '，这一遍只算练习，不记进过关记录。' : '今天是这一项的复习日，这一遍记进过关记录，当作这一次复习。'))); }      // E55
    var row = el('div', 'pn-row'), show = el('span', 'pn-big sm'), sub = el('span', 'pn-note');
    var bGo = el('button', 'pn-btn big', '▶ 开始'), bDone = el('button', 'pn-btn', '✓ 完成'), bReset = el('button', 'pn-btn sm', '↺ 重来');
    row.appendChild(bGo); row.appendChild(bDone); row.appendChild(show); row.appendChild(sub); row.appendChild(bReset); box.appendChild(row);
    var msg = el('div', 'pn-note'), res = el('div', 'pn-res'); box.appendChild(msg); box.appendChild(res); res.style.display = 'none';
    function paint() {
      var u = used(), left = lim - u;
      if (st.done !== null) {
        show.textContent = fenmiao(st.done); sub.textContent = '';
        bGo.style.display = 'none'; bDone.style.display = 'none';
      } else {
        show.textContent = mins ? (left >= 0 ? mmss(left) : '+' + mmss(-left)) : mmss(u);
        sub.textContent = mins ? (left >= 0 ? '还剩（已用 ' + mmss(u) + '）' : '超时（已用 ' + mmss(u) + '）') : '已用';
        bGo.style.display = ''; bGo.textContent = st.run ? '■ 暂停' : (st.acc ? '▶ 继续' : '▶ 开始');
        bDone.style.display = st.acc || st.run ? '' : 'none';
      }
      show.style.color = mins && st.done === null && left < 0 ? 'var(--s8-ink)' : '';
    }
    function tick() {
      if (!box.isConnected) { if (iv) { clearInterval(iv); iv = null; } return; }      // 7q E206: no beeps from a timer off the page (its saved clock as it was)
      var u = used();
      if (st.run && Math.floor(u / REST) > st.rests) { st.rests = Math.floor(u / REST); save(); beep(660); msg.textContent = '已经计了 ' + st.rests * 25 + ' 分钟：歇 5 分钟（01 §5）。先点“■ 暂停”，歇完再点“▶ 继续”，歇的时间不算。'; }
      if (st.run && mins && !st.up && u >= lim) { st.up = 1; save(); beep(880); msg.textContent = '时间到（' + mins + ' 分钟）。还没做完的接着做，计时器接着走，结束时会写出超了多少。'; }
      paint();
    }
    function run(on) {
      if (on && !st.run) { st.run = Date.now(); if (!iv) iv = setInterval(tick, 500); }
      else if (!on && st.run) { st.acc += Date.now() - st.run; st.run = null; if (iv) { clearInterval(iv); iv = null; } }
      save(); paint();
    }
    bGo.onclick = function () { if (st.done !== null) return; if (!st.run && !st.acc) msg.textContent = ''; run(!st.run); };
    bDone.onclick = function () {
      if (st.done !== null) return;
      run(false); st.done = st.acc; save();
      var ok = !mins || st.done <= lim;
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict ' + (ok ? 'pass' : 'fail') + '">用了 ' + fenmiao(st.done) + (mins ? (ok ? '（在 ' + mins + ' 分钟以内 ✓）' : '（超过了 ' + fenmiao(st.done - lim) + '）') : '') + '</div>';
      msg.textContent = '';
      var rwT = passId && PN.records && box.hasAttribute('data-review-only') && PN.records.reviewOnlyWhy ? PN.records.reviewOnlyWhy(passId) : '';      // E55
      if (rwT) {
        res.appendChild(el('div', 'pn-note', '复习短题：' + rwT + '，这一遍只算练习，不记进过关记录。'));
        PN.records.markPractice(passId, part); if (mark) PN.records.markList(mark);
      } else if (passId && PN.records) {
        PN.records.attempt(passId, ok, { min: Math.round(st.done / 6000) / 10, limit: mins }, { part: part, warms: mark });
        PN.records.resultBar(res, passId, ok);
      } else if (mark && PN.records && PN.records.markList) PN.records.markList(mark);
      paint();
    };
    bReset.onclick = function () {
      if ((st.acc || st.run) && st.done === null && !window.confirm('把这次的计时清零，从头开始？')) return;
      if (iv) { clearInterval(iv); iv = null; }
      st = fresh(); save(); res.style.display = 'none'; res.innerHTML = ''; msg.textContent = ''; paint();
    };
    box._timer = { state: function () { return st; }, used: used, tick: tick };      // tests
    if (st.run) iv = setInterval(tick, 500);
    if (st.done !== null) {      // finished earlier today: show the result again (not recorded again)
      var ok0 = !mins || st.done <= lim; res.style.display = '';
      res.innerHTML = '<div class="pn-verdict ' + (ok0 ? 'pass' : 'fail') + '">今天已经做完：用了 ' + fenmiao(st.done) + (mins ? (ok0 ? '（在 ' + mins + ' 分钟以内 ✓）' : '（超过了 ' + fenmiao(st.done - lim) + '）') : '') + '</div>';
    }
    paint();
  });

  /* .pn-tap (阶段 7 第 2 批 E42): tap the beats by hand, two uses.
     data-mode="bars" (对拍, default; 第 62 课、毕业 A): record the take here — “● 录下这一遍” (the iPad's microphone, 7z) — or choose a
       recording made elsewhere (“选一个录音文件（备用）”), play it here and tap the first beat of every
       bar: the big button, the space bar or any MIDI key; the taps are taken on the recording's clock (pausing, slowing down are fine;
       going back and tapping again replaces the taps after that point). "↶ 撤销" takes the last tap back. "完成，算速度": the tempo of
       every 4 bars (data-group) from the bar lengths, data-meter's beats a bar; the first 4 bars against data-bpm, every later 4
       against the first 4, each within data-tol % (5). Bars that do not count (a ritardando, a fermata): data-skip="15 16", or tick
       them in the result and press again. A bar much longer or shorter than the others is pointed out (a tap missed or doubled).
       data-pass (+ data-part, data-mark, data-retest-only E128): "完成" records one attempt (the result bar can flip it). Without a recording: tap along with it
       played on another device (the taps on this device's clock). 第 6 批之后 E101: a last group shorter than data-group bars is shown,
       not judged (its last bar is as long as the last chord is held); one recording file is recorded once on this device (choosing it
       again or “↺ 重来” only lets it be measured again, by its name, size and date). E125: data-last="first" — the last tap is on
       beat 1 of the last bar (the page teaches it so): the note says so, the last bar is not measured (the bars are the taps' spans
       as always: 15 taps = bars 1–14) and the result says the last bar was not measured; without it the last tap ends the last bar.
     data-mode="bpm" (点拍测速; 第 68 课“大致速度”): tap along with a recording; from data-n taps (8) the tempo to a whole number,
       the last data-n taps after more. */
  /* 7q E201 (第 58 课起写“俯拍录像放慢到 50% 回放核对”，页面上却没有能放慢的东西): pn-tap data-mode="view" — choose a recording on this
     device, play it at 0.5× / 0.75× / 1×, back 5 s, pause; nothing tapped, nothing recorded. 7z2: no page uses it now; its words are
     a recording's (慢放回听, 选录音: the book keeps no video); a video file still plays (accept stays audio and video) */
  function tapView(box) {
    var label = box.getAttribute('data-label') || '';
    box.classList.add('pn-w'); box.innerHTML = '';
    box.appendChild(el('div', 'pn-head', '▶ 慢放回听' + (label ? ' · ' + label : '')));
    box.appendChild(el('div', 'pn-note', '选一段录音，可以放慢到 0.5×、0.75×，倒退 5 秒，暂停。只在这台设备上放，不上传，不记录。'));
    var mrow = el('div', 'pn-row'), file = el('input'); file.type = 'file'; file.accept = 'video/*,audio/*';
    var fLab = el('label', 'pn-btn', '选录音'); fLab.appendChild(file); file.style.display = 'none'; mrow.appendChild(fLab); box.appendChild(mrow);
    var vwrap = el('div', ''); box.appendChild(vwrap);
    var row = el('div', 'pn-row'), bPlay = el('button', 'pn-btn', '▶ 放'), bBack = el('button', 'pn-btn', '⟲ 倒退 5 秒'), sp = [0.5, 0.75, 1], spB = [], media = null, rate = 1;
    var tpos = el('span', 'pn-note', '');
    row.appendChild(bPlay); row.appendChild(bBack);
    sp.forEach(function (v) { var b = el('button', 'pn-btn sm' + (v === 1 ? ' on' : ''), v + '×'); b.onclick = function () { rate = v; if (media) { media.playbackRate = v; try { media.preservesPitch = true; } catch (e) { } } spB.forEach(function (x) { x.classList.toggle('on', x === b); }); }; spB.push(b); row.appendChild(b); });
    row.appendChild(tpos); box.appendChild(row);
    function mmss(t) { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }
    function paint() { bPlay.textContent = media && !media.paused ? '‖ 暂停' : '▶ 放'; tpos.textContent = media ? mmss(media.currentTime) + ' / ' + mmss(media.duration) + (rate !== 1 ? '（' + rate + '×）' : '') : '还没选录音'; }
    function open(src, audio) {
      if (media) { try { media.pause(); URL.revokeObjectURL(media.src); } catch (e) { } }
      vwrap.innerHTML = ''; media = el(audio ? 'audio' : 'video', ''); media.controls = true; media.setAttribute('playsinline', ''); media.style.cssText = 'max-width:100%;width:480px;display:block;margin:.4em 0';
      media.src = src; media.playbackRate = rate; try { media.preservesPitch = true; } catch (e) { }
      ['play', 'pause', 'timeupdate', 'loadedmetadata', 'ratechange'].forEach(function (k) { media.addEventListener(k, function () { if (k === 'ratechange' && media.playbackRate !== rate) { rate = media.playbackRate; spB.forEach(function (x, i) { x.classList.toggle('on', sp[i] === rate); }); } paint(); }); });
      vwrap.appendChild(media); paint();
    }
    file.onchange = function () { var f = file.files && file.files[0]; if (f) open(URL.createObjectURL(f), /^audio\//.test(f.type)); };
    bPlay.onclick = function () { if (!media) return; if (media.paused) { media.playbackRate = rate; var pr = media.play(); if (pr && pr.catch) pr.catch(function () { }); } else media.pause(); paint(); };
    bBack.onclick = function () { if (!media) return; media.currentTime = Math.max(0, media.currentTime - 5); paint(); };
    box._view = { rate: function () { return rate; }, media: function () { return media; }, open: open };      // tests
    paint();
  }
  PN.register('.pn-tap', function (box) {
    if (box.getAttribute('data-mode') === 'view') return tapView(box);      // 7q E201
    var mode = box.getAttribute('data-mode') === 'bpm' ? 'bpm' : 'bars', label = box.getAttribute('data-label') || '';
    var passId = box.getAttribute('data-pass') || '', part = box.getAttribute('data-part') || null, mark = box.getAttribute('data-mark') || '', rtOnly = box.hasAttribute('data-retest-only');      // E128
    var target = +(box.getAttribute('data-bpm') || 0) || 0, tolP = +(box.getAttribute('data-tol') || 5) || 5, group = Math.max(2, Math.round(+(box.getAttribute('data-group') || 4)) || 4);
    var mt0 = (box.getAttribute('data-meter') || '4/4').split('/'), num0 = +mt0[0] || 4, den0 = +mt0[1] || 4, beats = den0 === 8 && num0 % 3 === 0 ? num0 / 3 : num0;
    var nBpm = Math.max(2, Math.round(+(box.getAttribute('data-n') || 8)) || 8), nBars = +(box.getAttribute('data-bars') || 0) || 0;
    var skip0 = (box.getAttribute('data-skip') || '').split(/[\s,]+/).filter(Boolean).map(Number).filter(function (v) { return v > 0; }), skip = {};
    skip0.forEach(function (b) { skip[b] = 1; });
    var bs = PN.beatSym ? PN.beatSym(box.getAttribute('data-meter') || '4/4') : '♩';
    var taps = [], media = null, active = false, recorded = false, fileSig = null, lastFirst = box.getAttribute('data-last') === 'first';      // E125
    var RKEY = 'pn-tap-rec-' + passId + (part ? '-' + part : '');      // E101: the files already recorded (name|size|date)
    function recFiles() { try { return JSON.parse(localStorage.getItem(RKEY) || '[]'); } catch (e) { return []; } }
    box.classList.add('pn-w'); box.innerHTML = '';
    box.appendChild(el('div', 'pn-head', '▶ ' + (mode === 'bpm' ? '点拍测速' : '回放对拍') + (label ? ' · ' + label : '') + (mode === 'bars' && target ? '（目标 ' + bs + '=' + target + '，每 ' + group + ' 小节相差 ≤ ' + tolP + '%）' : '')));
    var bigBeat = den0 === 8 && num0 % 3 === 0 && num0 > 3;      // 7o E162 (第 68 课): 6/8, 9/8, 12/8 — tap the big beats (dotted quarters)
    box.appendChild(el('div', 'pn-note', mode === 'bpm' ? '跟着录音，' + (bigBeat ? '每一大拍（' + bs + '，' + num0 + '/8 一小节 ' + beats + ' 下）' : '每一拍') + '点一下（大按钮、空格键或 MIDI 键都行）；点满 ' + nBpm + ' 下就算出速度，多点几下用最后 ' + nBpm + ' 下。'
      : '先点“● 录下这一遍”（iPad 的麦克风录），弹完、唱完点“■ 停”。再放这一遍，每一小节的第 1 拍点一下（大按钮、空格键或 MIDI 键都行），从第 1 小节的第 1 拍点起，' + (lastFirst ? '最后一下点在最后一小节的第 1 拍（最后一小节不量）' : '最后一小节结束时再点一下') + '。点错了按“↶ 撤销”。可以暂停、调慢；倒回去重点，倒回去那一点以后的会换掉。'));
    var mrow = el('div', 'pn-row'), file = el('input'); file.type = 'file'; file.accept = 'video/*,audio/*';
    /* 7z (第 7 条; NP-1): the bars mode records the take itself — “● 录下这一遍” (the iPad's microphone), “■ 停”; then it is played here
       and tapped as a chosen file was (the taps on its clock). While it records the tap buttons are hidden (no tap by mistake). A file
       recorded elsewhere can still be chosen (“选一个录音文件”, kept as a spare) */
    var fLab = el('label', 'pn-btn' + (mode === 'bars' ? ' sm' : ''), mode === 'bpm' ? '选录音（可以不选）' : '选一个录音文件（备用）'); fLab.appendChild(file); file.style.display = 'none';
    var bRecT = null, recInfo = null, recT = null, recording = false;
    if (mode === 'bars') { bRecT = el('button', 'pn-btn', '● 录下这一遍'); recInfo = el('span', 'pn-note', ''); mrow.appendChild(bRecT); mrow.appendChild(recInfo); }
    mrow.appendChild(fLab); if (mode === 'bpm') mrow.appendChild(el('span', 'pn-note', '　不选：在别的设备上放，这里只点。')); box.appendChild(mrow);
    var vwrap = el('div', ''); box.appendChild(vwrap);
    var row = el('div', 'pn-row'), bTap = el('button', 'pn-btn big', mode === 'bpm' ? (bigBeat ? '点（每一大拍）' : '点（每一拍）') : '点（第 1 拍）'), bUndo = el('button', 'pn-btn', '↶ 撤销'), bReset = el('button', 'pn-btn sm', '↺ 重来');
    var big = el('span', 'pn-big sm', '—'), info = el('span', 'pn-note', '');
    row.appendChild(bTap); row.appendChild(bUndo); row.appendChild(big); row.appendChild(info); row.appendChild(bReset); box.appendChild(row);
    var bDone = el('button', 'pn-btn', '✓ 完成，算速度'), drow = el('div', 'pn-row'); if (mode === 'bars') { drow.appendChild(bDone); box.appendChild(drow); }
    var res = el('div', 'pn-res'); res.style.display = 'none'; box.appendChild(res);
    function wavBlob(x, sr) {      // 16-bit mono WAV, brought up to a hearing level (a room recording is quiet)
      var n = x.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), pk = 0, i;
      function str(o, t) { for (var k = 0; k < t.length; k++) v.setUint8(o + k, t.charCodeAt(k)); }
      str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
      for (i = 0; i < n; i++) { var a = Math.abs(x[i]); if (a > pk) pk = a; }
      var g = pk > 0 ? Math.min(8, 0.9 / pk) : 1;
      for (i = 0; i < n; i++) { var q = Math.max(-1, Math.min(1, x[i] * g)); v.setInt16(44 + i * 2, q < 0 ? q * 0x8000 : q * 0x7FFF, true); }
      return new Blob([buf], { type: 'audio/wav' });
    }
    function useMedia(src, kind, sig) {
      vwrap.innerHTML = ''; media = el(kind, ''); media.controls = true; media.setAttribute('playsinline', ''); media.style.cssText = 'max-width:100%;width:480px;display:block;margin:.4em 0';
      fileSig = sig; media.src = src; vwrap.appendChild(media); taps = []; recorded = !!passId && recFiles().indexOf(fileSig) >= 0; active = true;
      res.style.display = 'none'; res.innerHTML = ''; paint();
    }
    if (bRecT) bRecT.onclick = function () {
      if (recording) {      // ■ 停
        var cap = null; try { cap = recT.stop(); } catch (e) { cap = null; } recT = null; recording = false;
        bRecT.textContent = '● 重新录一遍'; row.style.display = ''; drow.style.display = '';
        if (!cap || !cap.x || !cap.x.length) { recInfo.textContent = '没有录到声音。'; paint(); return; }
        recInfo.textContent = '录好了（' + Math.round(cap.x.length / cap.sr) + ' 秒）：放这一遍，跟着点。';
        useMedia(URL.createObjectURL(wavBlob(cap.x, cap.sr)), 'audio', 'rec|' + Date.now());
        return;
      }
      if (!(PN.mic && PN.mic.open && PN.mic.record)) { recInfo.textContent = '这一页用不了麦克风。'; return; }
      if (MT.audio.ensure) MT.audio.ensure();
      recInfo.textContent = '正在打开麦克风……';
      PN.mic.open().then(function () {
        if (!box.isConnected) return;
        try { recT = PN.mic.record(); } catch (e) { recT = null; }
        if (!recT) { recInfo.textContent = '麦克风用不了。'; return; }
        recording = true; active = false; if (media) { try { media.pause(); } catch (e) { } }
        bRecT.textContent = '■ 停'; recInfo.textContent = '正在录：弹完、唱完点“■ 停”。'; row.style.display = 'none'; drow.style.display = 'none'; res.style.display = 'none';
      }).catch(function (err) { recInfo.textContent = '麦克风用不了：' + String(err && err.message || err) + '。连着 MIDI 的不用这个（自由演奏分析会量速度）；没有 MIDI 的，先只练不测，修好麦克风再测。'; });
    };
    file.onchange = function () {
      var f = file.files && file.files[0]; if (!f) return;
      vwrap.innerHTML = ''; media = el(/^audio\//.test(f.type) ? 'audio' : 'video', ''); media.controls = true; media.setAttribute('playsinline', ''); media.style.cssText = 'max-width:100%;width:480px;display:block;margin:.4em 0';
      fileSig = f.name + '|' + f.size + '|' + (f.lastModified || 0);
      media.src = URL.createObjectURL(f); vwrap.appendChild(media); taps = []; recorded = !!passId && recFiles().indexOf(fileSig) >= 0; active = true; paint();      // E101
    };
    function now() { return media ? media.currentTime : performance.now() / 1000; }
    function tap(t) {
      if (recording) return;      // 7z: no tap while it records
      if (t === undefined) t = now();
      active = true;
      if (media && taps.length && t < taps[taps.length - 1] - 0.05) taps = taps.filter(function (x) { return x < t - 0.05; });      // went back: tap again from here
      if (taps.length && t - taps[taps.length - 1] < 0.12) return;      // a bounce
      taps.push(t); paint();
    }
    bTap.onclick = function () { tap(); };
    bUndo.onclick = function () { if (taps.length) { taps.pop(); paint(); } };
    bReset.onclick = function () { taps = []; recorded = media && fileSig ? recFiles().indexOf(fileSig) >= 0 : false; res.style.display = 'none'; res.innerHTML = ''; paint(); };      // E101: the same file stays recorded
    document.addEventListener('keydown', function (e) {
      if (!active || !document.body.contains(box) || e.repeat) return;
      var tg = e.target && e.target.tagName; if (tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT') return;
      if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); tap(); }
    });
    box.addEventListener('pointerdown', function () { active = true; });
    if (PN.midi && PN.midi.on) PN.midi.on(function (ev) { if (ev.type === 'on' && active && document.body.contains(box)) tap(); });
    function bpmOf(list) { var k = list.length; return k >= 2 ? 60 * (k - 1) / (list[k - 1] - list[0]) : null; }
    function paint() {
      if (mode === 'bpm') {
        var last = taps.slice(-nBpm), v = last.length >= nBpm ? bpmOf(last) : null;
        big.textContent = v ? bs + '≈' + Math.round(v) : '—';
        info.textContent = taps.length ? (v ? '（最后 ' + nBpm + ' 下）' : '已点 ' + taps.length + ' / ' + nBpm + ' 下') : '';
        box._tap = { taps: taps.slice(), bpm: v ? Math.round(v) : null };
        return;
      }
      big.textContent = taps.length ? String(taps.length) : '—';
      info.textContent = taps.length ? '已点 ' + taps.length + ' 下' + (taps.length >= 2 ? '：' + (taps.length - 1) + ' 小节' + (nBars ? ' / ' + nBars : '') : '') : (media ? '放这一遍，第 1 小节的第 1 拍点第一下' : mode === 'bars' ? '先录下这一遍' : '');
      bDone.disabled = taps.length < group + 1;
    }
    /* the result (pure, for tests): taps (seconds) → bars, groups */
    function measure() {
      var bars = [], k;
      for (k = 1; k < taps.length; k++) bars.push({ n: k, d: taps[k] - taps[k - 1], skip: !!skip[k] });
      var ds = bars.filter(function (b) { return !b.skip; }).map(function (b) { return b.d; }).sort(function (a, b) { return a - b; }), med = ds.length ? ds[Math.floor(ds.length / 2)] : 0;
      bars.forEach(function (b) { b.odd = !b.skip && med > 0 && (b.d > 1.45 * med || b.d < 0.6 * med); });
      var groups = [];
      for (k = 0; k < bars.length; k += group) {
        var gb = bars.slice(k, k + group), use = gb.filter(function (b) { return !b.skip; }), dm = use.length ? use.reduce(function (a, b) { return a + b.d; }, 0) / use.length : 0;
        groups.push({ b0: gb[0].n, b1: gb[gb.length - 1].n, n: use.length, full: gb.length === group, bpm: use.length >= 2 && dm > 0 ? beats * 60 / dm : null });
      }
      var g1 = groups[0], ok = !!(g1 && g1.bpm), worst = 0;
      groups.forEach(function (g, i) {
        if (!g.bpm || (i > 0 && !g.full)) { g.judge = null; return; }      // E101: a last group of fewer bars is shown, not judged
        var ref = i === 0 ? target : g1.bpm;
        if (!ref) { g.judge = null; return; }
        g.dev = (g.bpm - ref) / ref * 100; g.judge = Math.abs(g.dev) <= tolP + 1e-9;
        if (i > 0) worst = Math.max(worst, Math.abs(g.dev));
        if (!g.judge) ok = false;
      });
      if (groups.filter(function (g) { return g.full; }).length < 2) ok = false;      // at least the first 4 bars and one more whole group
      // 7q E200 (x7 ② T: data-skip 把能量速度的小节都去掉以后，快 15%、停 3 拍都“守住了”): a whole group with fewer than 2 bars that count
      // cannot be measured — the take is “量不了速度” (not passed, nothing to record) instead of passing over it
      var nogo = groups.filter(function (g) { return g.full && !g.bpm; });
      if (nogo.length) ok = false;
      return { bars: bars, groups: groups, ok: ok, odd: bars.filter(function (b) { return b.odd; }).map(function (b) { return b.n; }), worst: worst, first: g1 && g1.bpm ? g1.bpm : null,
        nogo: nogo.map(function (g) { return g.b0 + '–' + g.b1; }) };
    }
    box._tapMeasure = function (list, skips) { if (list) taps = list.slice(); if (skips) { skip = {}; skips.forEach(function (b) { skip[b] = 1; }); } return measure(); };      // tests
    bDone.onclick = function () {
      var r = measure(), pc = function (v) { return (v > 0 ? '+' : '') + (Math.round(v * 10) / 10) + '%'; };
      res.style.display = '';
      var h = (r.nogo.length ? '<div class="pn-verdict">量不了速度</div><div class="pn-note">第 ' + r.nogo.join('、') + ' 小节里算速度的小节不到 2 个（勾掉的太多），这几组量不出，这一遍不判、不记。少勾几个，点“按勾好的再算一遍”。</div>' :
        '<div class="pn-verdict ' + (r.ok ? 'pass' : 'fail') + '">' + (r.ok ? '速度守住了' : '速度没有守住') + (r.first ? '：开头 ' + group + ' 小节 ' + bs + '=' + (Math.round(r.first * 10) / 10) : '') + '</div>') + '<table><tr><th>小节</th><th>速度</th><th>比</th><th></th></tr>';      // E200
      r.groups.forEach(function (g, i) {
        h += '<tr><td>第 ' + g.b0 + '–' + g.b1 + ' 小节' + (g.full ? '' : '（不满 ' + group + ' 小节' + (i > 0 ? '：只显示，不判' : '') + '）') + '</td><td>' + (g.bpm ? bs + '=' + (Math.round(g.bpm * 10) / 10) : '—（算的小节不到 2 个）') + '</td><td>' +
          (g.judge === null || g.judge === undefined ? '—' : (i === 0 ? '目标 ' + target + '：' : '开头：') + pc(g.dev)) + '</td><td class="' + (g.judge === true ? 'pass' : g.judge === false ? 'fail' : '') + '">' + (g.judge === true ? '✓' : g.judge === false ? '✗' : '') + '</td></tr>';
      });
      h += '</table>';
      if (lastFirst && taps.length >= 2) h += '<div class="pn-note">最后一下点在第 ' + taps.length + ' 小节的第 1 拍：第 ' + taps.length + ' 小节（最后一小节）不量。</div>';      // E125
      if (r.odd.length) h += '<div class="pn-warn">第 ' + r.odd.join('、') + ' 小节的长度和别的小节差得多：可能漏点了一下或者多点了一下（倒回去重点，或“↶ 撤销”）；是渐慢、延长的，勾掉不算。</div>';
      h += '<div class="pn-note">不算的小节（渐慢、延长）：</div>';
      res.innerHTML = h;
      var ck = el('div', 'pn-row');
      r.bars.forEach(function (b) {
        var l = el('label', 'pn-chk', '<input type="checkbox"' + (b.skip ? ' checked' : '') + '> ' + b.n); l.firstChild.onchange = function () { if (l.firstChild.checked) skip[b.n] = 1; else delete skip[b.n]; };
        ck.appendChild(l);
      });
      res.appendChild(ck);
      var rr = el('div', 'pn-row'), again = el('button', 'pn-btn sm', '按勾好的再算一遍'); again.onclick = function () { bDone.onclick(); }; rr.appendChild(again); res.appendChild(rr);
      if (passId && PN.records && !recorded && r.nogo.length) res.appendChild(el('div', 'pn-note', '量不了速度的一遍不记。'));      // E200
      else if (passId && PN.records && !recorded) {      // recorded on purpose, after the bars that do not count are ticked
        var bRec = el('button', 'pn-btn', '记下这一遍（' + (r.ok ? '合格' : '没合格') + '）');
        bRec.onclick = function () {
          if (recorded) return; recorded = true; bRec.remove(); again.remove();
          if (fileSig) { var rf = recFiles(); if (rf.indexOf(fileSig) < 0) rf.push(fileSig); try { localStorage.setItem(RKEY, JSON.stringify(rf.slice(-50))); } catch (e) { } }      // E101
          PN.records.attempt(passId, r.ok, { tempo: r.first ? Math.round(r.first * 10) / 10 : null, dmax: Math.round(r.worst * 10) / 10, bars: r.bars.length, skip: Object.keys(skip).length || undefined }, { part: part, retest: rtOnly, warms: mark });
          PN.records.resultBar(res, passId, r.ok);
        };
        rr.appendChild(bRec);
      } else if (passId && recorded) res.appendChild(el('div', 'pn-note', fileSig && recFiles().indexOf(fileSig) >= 0 ? '这一遍在这台设备上已经记过一次了（一遍只记一次）；再算只是看一看。' : '这一遍已经记过了；再算只是看一看。'));      // E101
      else if (mark && PN.records && PN.records.markList) PN.records.markList(mark);
      box._last = r;
    };
    paint();
  });
  // ================================================================ .pn-harm 配和弦练习器 (阶段 7 第 3 批 E26; 第 64、65 课)
  /* A melody (16, 12 or 8 bars; 4/4 or 3/4) with a chord position at beat 1 of every bar, and at beat 3 of the bars marked long; the
     learner picks one chord for every position from data-chords (第 64 课 "I ii IV V V7 vi"; 第 65 课 adds "V/ii V/vi V/V" — A7 E7 D7
     in C — and slash chords "I/3 I/5 V/7 V/2 vi/5 IV/6 ii/4"), can listen (the melody, the melody with the chords picked), and hands
     in. A position is reasonable when (决定 D4 = R0 L64-1):
       ① every melody note sounding on its strong beats (4/4: beats 1 and 3, 3/4: beat 1) is a tone of the chord (a slash chord: with
          its bass);
       ② the chord is on the position's list of acceptable chords (1–3, by function);
       ③ at a marked phrase end the last two positions make a cadence: V–I, V7–I, IV–I (V/7 and IV/6 count as V and IV; the I in root
          position); a half cadence stops on V (or V7).
     Rate = reasonable ÷ all positions ≥ data-rate (0.8), and ③ at every phrase end. Not on the list but ① and ③ hold: "书里没列，听一听"
     — the learner may listen and count it as reasonable (once; the attempt is then marked self). data-need="secdom bass" (第 65 课): at
     least one of — a secondary dominant used right (the next position is its target, ① at it), or a line of ≥ 3 bass notes by step
     (all in one direction) with a slash chord in it.
     The melody: generated (default; harmony first — phrase plans ending on a half / full cadence —, then strong-beat chord tones and
     stepwise weak notes; each one new, kept for the day; the lists come from the generation) or written on the page: data-melody (abc
     notes, L:1/8), data-meter, data-key, data-pickup (beats before bar 1), data-accept ("I,vi | IV | ii,IV V,V7 | I": the positions of
     a bar by spaces, alternatives by commas), data-ends ("4:half 8:auth …"), data-answer (the book's answer; default the first of each
     list). data-bars (16) / data-keys (C G D F) / data-meter for the generator; data-bpm (80); data-time (minutes, pausable; the take
     fails when over); data-pass / data-part / data-mark as elsewhere. */
  var HT = {      // [root (semitones above the tonic), quality, slash bass (semitones) or null, function]
    'I': [0, 'maj', null, 'T'], 'ii': [2, 'min', null, 'S'], 'iii': [4, 'min', null, 'T'], 'IV': [5, 'maj', null, 'S'], 'V': [7, 'maj', null, 'D'],
    'V7': [7, '7', null, 'D'], 'vi': [9, 'min', null, 'T'], 'V/ii': [9, '7', null, 'X'], 'V/vi': [4, '7', null, 'X'], 'V/V': [2, '7', null, 'X'],
    'I/3': [0, 'maj', 4, 'T'], 'I/5': [0, 'maj', 7, 'T'], 'V/7': [7, 'maj', 11, 'D'], 'V/2': [7, 'maj', 2, 'D'], 'vi/5': [9, 'min', 7, 'T'],
    'IV/6': [5, 'maj', 9, 'S'], 'ii/4': [2, 'min', 5, 'S']
  };
  var HTARGET = { 'V/ii': ['ii'], 'V/vi': ['vi'], 'V/V': ['V', 'V7'] };
  /* 阶段 7 第 4 批 E79 (W23 第 65 课): a secondary dominant resolves to its target by the target's root and quality, inversions too —
     V/ii → ii or ii/4, V/vi → vi or vi/5, V/V → V, V7, V/7 or V/2 (before: the root position only) */
  function hResolves(s, t) {
    var q = function (x) { return x === '7' ? 'maj' : x; };
    return !!(HTARGET[s] && t && HT[t] && HTARGET[s].some(function (x) { return HT[x][0] === HT[t][0] && q(HT[x][1]) === q(HT[t][1]); }));
  }
  var HFN = { T: ['I', 'vi', 'iii', 'I/3', 'I/5', 'vi/5'], S: ['IV', 'ii', 'IV/6', 'ii/4'], D: ['V', 'V7', 'V/7', 'V/2'] };
  var HSTAND = { 'V/ii': ['vi'], 'V/vi': ['iii', 'I'], 'V/V': ['ii', 'IV'] };      // a secondary dominant's diatonic stand-ins
  var HVF = ['V', 'V7', 'V/7', 'V/2'], HIVF = ['IV', 'IV/6'], HDEG = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 };
  var HNUM = { 'I': '1', 'ii': '2m', 'iii': '3m', 'IV': '4', 'V': '5', 'V7': '5⁷', 'vi': '6m', 'V/ii': '6⁷', 'V/vi': '3⁷', 'V/V': '2⁷', 'I/3': '1/3',
    'I/5': '1/5', 'V/7': '5/7', 'V/2': '5/2', 'vi/5': '6m/5', 'IV/6': '4/6', 'ii/4': '2m/4' };
  var LETS = 'CDEFGAB', LPC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function hKeyLetters(key) {      // the seven degrees of a major key: F → F G A B♭ C D E
    var k = keyNorm(key), sig = KEYSIG[k] || {}, i0 = LETS.indexOf(k.charAt(0)), out = [];
    for (var i = 0; i < 7; i++) { var L = LETS.charAt((i0 + i) % 7); out.push({ L: L, a: sig[L] || 0 }); }
    return out;
  }
  function hDegName(kl, i) { var x = kl[i]; return x.L + (x.a > 0 ? '♯' : x.a < 0 ? '♭' : ''); }
  // 7m E147: the reharm chords (RHT, below) beside HT — a chord off the scale names its root by degree and ±1 (♯I = C♯ in C, ♭VI = D♭ in F)
  function hx(t) { return HT[t] || RHT[t]; }
  var HQSUF = { maj: '', min: 'm', '7': '7', dim7: 'dim7', dim: 'dim', aug: '+' };
  function hDegAcc(kl, i, sh) {      // never a double accidental (A♭ major's ♭II is A, not B♭♭)
    var x = kl[i], a = x.a + sh, L = x.L;
    if (a > 1 || a < -1) {
      var pc = ((LPC[L] + a) % 12 + 12) % 12, nat = LETS.split('').filter(function (c) { return LPC[c] === pc; })[0];
      if (nat) { L = nat; a = 0; } else { L = LETS.split('').filter(function (c) { return (LPC[c] + (sh > 0 ? 1 : -1) + 12) % 12 === pc; })[0]; a = sh > 0 ? 1 : -1; }
    }
    return L + (a > 0 ? '♯' : a < 0 ? '♭' : '');
  }
  function hName(t, kl) { var x = hx(t); return (x[4] ? hDegAcc(kl, x[4][0], x[4][1]) : hDegName(kl, HDEG[x[0]])) + HQSUF[x[1]] + (x[2] !== null ? '/' + hDegName(kl, HDEG[x[2]]) : ''); }
  function hPcs(t, tonic) {
    var x = hx(t), ps = Q[x[1]].map(function (i) { return (tonic + x[0] + i) % 12; });
    if (x[2] !== null && ps.indexOf((tonic + x[2]) % 12) < 0) ps.push((tonic + x[2]) % 12);
    return ps;
  }
  function hBassPc(t, tonic) { var x = hx(t); return (tonic + (x[2] !== null ? x[2] : x[0])) % 12; }
  function hSpell(m, kl) {      // {L, a, o}: spelled in the key; a raised degree (C♯ in C, B♮ in F) as such
    var pc = ((m % 12) + 12) % 12, L = null, a = 0, i;
    for (i = 0; i < 7; i++) if ((LPC[kl[i].L] + kl[i].a + 12) % 12 === pc) { L = kl[i].L; a = kl[i].a; }
    if (L === null) for (i = 0; i < 7; i++) if ((LPC[kl[i].L] + kl[i].a + 13) % 12 === pc) { L = kl[i].L; a = kl[i].a + 1; }
    if (L === null) { L = 'C'; a = pc; }
    return { L: L, a: a, o: Math.floor((m - a) / 12) - 1 };
  }
  function hAbcPitch(m, key, kl, barAcc) {      // barAcc: the accidentals already written in this bar (they hold to the bar line)
    var s = hSpell(m, kl), sig = KEYSIG[keyNorm(key)] || {}, id = s.L + s.o, cur = barAcc && id in barAcc ? barAcc[id] : (sig[s.L] || 0);
    var ac = s.a === cur ? '' : s.a === 1 ? '^' : s.a === -1 ? '_' : '=';
    if (barAcc) barAcc[id] = s.a;
    return ac + (s.o >= 5 ? s.L.toLowerCase() + new Array(s.o - 4).join("'") : s.L + new Array(5 - s.o).join(','));
  }
  var HLENS = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25];
  function hLen(d) { var n = d * 2; if (Math.abs(n - Math.round(n)) < 1e-6) { n = Math.round(n); return n === 1 ? '' : String(n); } n = Math.round(n * 2); return n + '/2'; }
  function hSplit(d) { var out = []; HLENS.forEach(function (x) { while (d >= x - 1e-6) { out.push(x); d -= x; } }); return out; }      // 2.5 → 2 + 0.5 (tied)
  var HR4 = [[2, 2], [1, 1, 2], [2, 1, 1], [1, 1, 1, 1], [1.5, 0.5, 2], [2, 1.5, 0.5], [1, 0.5, 0.5, 2], [3, 1], [1, 1, 1.5, 0.5], [2, 1, 1]];
  var HR3 = [[1, 1, 1], [2, 1], [1, 2], [1.5, 0.5, 1], [1, 0.5, 0.5, 1], [2, 1]];
  var HPH = {      // four-bar plans: bars by |, a long bar's two positions by a space
    half: ['I | IV | I | V', 'I | vi | IV | V', 'I | ii | I | V', 'I | IV | ii | V', 'I | vi | ii | V', 'I | IV | I IV | V', 'I | vi | IV ii | V', 'I | I | IV | V'],
    auth: ['I | IV | V | I', 'I | vi | ii V | I', 'I | IV | I V | I', 'IV | I | V | I', 'vi | IV | V | I', 'I | ii | V | I', 'I | IV | ii V | I', 'I | vi | IV V | I',
      'I | V | IV | I', 'vi | ii | V | I'],
    mid: ['IV | I | IV | V', 'vi | IV | I | V', 'IV | V | vi | V', 'ii | V | I | V', 'vi | ii | IV | V', 'IV | I | ii | V', 'vi | IV | ii | V'],
    sec: ['I | V/vi | vi | V', 'I | IV | V/V | V', 'I | vi | V/V | V', 'I | V/vi | vi IV | V', 'IV | I | V/V | V', 'I | V/ii | ii V | I', 'I V/vi | vi | ii V | I',
      'I | V/ii | ii | V', 'vi | V/V | V | I'],
    bass: ['I | V/7 | vi | V', 'I | I/3 | IV | V', 'IV | I/3 | ii | V', 'I | IV/6 | V/7 | I', 'I | I/3 IV | V | I', 'I V/7 | vi vi/5 | IV I/3 | ii V', 'vi | vi/5 | IV | I']
  };
  function hEndKind(s) { return s.trim().split(/\s+/).pop() === 'I' ? 'auth' : 'half'; }
  function hBars(s) { return s.split('|').map(function (b) { return b.trim().split(/\s+/); }); }
  // ① at one position: the melody notes sounding on its strong beats are tones of chord t
  function hStrong(pc, P) { return P.strong.map(function (b) { var n = null; pc.notes.forEach(function (x) { if (x.b <= b + 1e-6 && x.b + x.d > b + 1e-6) n = x; }); return n; }).filter(Boolean); }
  function hR1(pc, P, t) { if (!HT[t]) return false; var ps = hPcs(t, pc.tonic); return hStrong(pc, P).every(function (n) { return ps.indexOf(((n.m % 12) + 12) % 12) >= 0; }); }
  function hPositions(bars, bpb, pickup) {      // bars: [[tok…]] → positions with their strong beats
    var out = [];
    bars.forEach(function (bt, bi) {
      bt.forEach(function (t, k) {
        var b0 = pickup + bi * bpb, beat = bt.length === 2 ? (k ? 2 : 0) : 0;
        var strong = bpb === 4 ? (bt.length === 2 ? [b0 + beat] : [b0, b0 + 2]) : [b0];
        out.push({ bar: bi, beat: beat, abs: b0 + beat, strong: strong, ref: t, end: null, accept: null });
      });
    });
    return out;
  }
  function hGen(o) {      // o = {key, meter, bars, pal, need}
    var bpb = o.meter === '3/4' ? 3 : 4, tonic = KEYPC[keyNorm(o.key)], has = function (t) { return o.pal.indexOf(t) >= 0; };
    var okT = function (s) { var bs = hBars(s); return bs.every(function (b) { return b.every(has) && (bpb === 4 || b.length === 1); }); };
    var nPh = o.bars >= 16 ? 4 : o.bars >= 12 ? 3 : 2, plan = nPh === 4 ? ['half', 'auth', 'mid', 'auth'] : nPh === 3 ? ['half', 'mid', 'auth'] : ['half', 'auth'];
    var spAll = HPH.sec.concat(HPH.bass).filter(okT);
    function pickPh(type, special, first) {      // first: the piece's first phrase starts on I
      var want = type === 'auth' ? 'auth' : 'half', fI = function (s) { return !first || /^I[ |]/.test(s); };
      var base = (type === 'mid' ? HPH.mid.concat(HPH.half) : HPH[want]).filter(okT).filter(fI);
      var sp = spAll.filter(function (s) { return hEndKind(s) === want && fI(s); });
      if (sp.length && (special || Math.random() < 0.45)) return rnd(sp);
      return base.length ? rnd(base) : (want === 'auth' ? 'I | IV | V | I' : 'I | IV | I | V');
    }
    for (var tries = 0; tries < 200; tries++) {
      var phs = plan.map(function (t, i) { return pickPh(t, false, i === 0); });
      if (spAll.length && !phs.some(function (s) { return spAll.indexOf(s) >= 0; })) {      // at least one phrase with a secondary dominant or a bass line
        var cand = []; plan.forEach(function (t, i) { if (spAll.some(function (s) { return hEndKind(s) === (t === 'auth' ? 'auth' : 'half'); })) cand.push(i); });
        if (cand.length) { var ci = rnd(cand); phs[ci] = pickPh(plan[ci], true, ci === 0); }
      }
      var bars = [], ends = [];
      phs.forEach(function (s, pi) {
        var bs = hBars(s);
        if (hEndKind(s) === 'auth' && has('V7')) { var pen = bs[2][bs[2].length - 1]; if (pen === 'V' && Math.random() < 0.5) bs[2][bs[2].length - 1] = 'V7'; }
        bs.forEach(function (b) { bars.push(b); });
        ends.push({ bar: bars.length, kind: hEndKind(s) });
      });
      var pc = hMelody({ key: o.key, tonic: tonic, bpb: bpb, bars: bars, ends: ends });
      if (pc) { hLists(pc, o.pal); return pc; }
    }
    return null;
  }
  function hMelody(g) {      // g = {key, tonic, bpb, bars: [[tok]], ends: [{bar (1-based), kind}]}
    var bpb = g.bpb, nb = g.bars.length, P = hPositions(g.bars, bpb, 0), lo = 59, hi = 77, tonic = g.tonic;
    g.ends.forEach(function (e) { var q = P.filter(function (x) { return x.bar === e.bar - 1; }); q[q.length - 1].end = e.kind; });
    var endBar = {}; g.ends.forEach(function (e) { endBar[e.bar - 1] = e.kind; });
    var on2 = function (r) { var s = 0; return r.some(function (d) { var hit = Math.abs(s - 2) < 1e-6; s += d; return hit; }); };
    var rhy = [];
    for (var b = 0; b < nb; b++) {
      var lg = g.bars[b].length === 2, pool = bpb === 3 ? HR3 : HR4;
      if (b === nb - 1) pool = bpb === 3 ? [[3]] : [[4]];
      else if (endBar[b]) pool = bpb === 3 ? [[3], [2, 1]] : (lg ? [[2, 2], [2, 1, 1]] : [[4], [2, 2], [3, 1]]);
      if (lg) pool = pool.filter(on2);
      var ph = Math.floor(b / 4), k = b % 4, src = null;      // the motif: the next phrase starts with the rhythm of the one before
      if (ph === 1 && k < 2) src = rhy[k]; else if (ph === 3 && k < 3) src = rhy[4 + k];
      rhy.push(src && pool.some(function (r) { return r.join() === src.join(); }) ? src : rnd(pool));
    }
    var slots = [];
    rhy.forEach(function (r, bi) { var s = 0; r.forEach(function (d) { var bb = bi * bpb + s, beat = s; slots.push({ b: bb, d: d, bar: bi, beat: beat, anchor: Math.abs(beat) < 1e-6 || (bpb === 4 && Math.abs(beat - 2) < 1e-6) }); s += d; }); });
    function posAt(t) { var r = null; P.forEach(function (x) { if (x.abs <= t + 1e-6) r = x; }); return r; }
    var scale = []; for (var m = lo - 3; m <= hi + 3; m++) if (MAJ.indexOf(((m - tonic) % 12 + 12) % 12) >= 0) scale.push(m);
    function weakSet(t) {      // the notes for a weak slot: the scale; under a secondary dominant its raised note replaces the natural one
      var x = posAt(t), tok = x ? x.ref : 'I';
      if (HT[tok][3] !== 'X') return scale;
      var lead = (tonic + HT[tok][0] + 4) % 12;
      return scale.map(function (mm) { return ((mm % 12) + 12) % 12 === (lead + 11) % 12 ? mm + 1 : mm; });
    }
    function wt(d) { d = Math.abs(d); return d === 0 ? 0.6 : d <= 2 ? 2.6 : d <= 4 ? 3 : d === 5 ? 1.5 : d === 6 ? 0 : d === 7 ? 0.7 : d <= 9 ? 0.15 : 0; }      // no tritone leap
    function choose(cands, prev, bias) {
      var ws = cands.map(function (c) { var w = prev === null ? (c >= 64 && c <= 72 ? 3 : 0.4) : wt(c - prev); if (c < 62 || c > 74) w *= 0.5; if (bias) w *= bias(c); return w; });
      var tot = ws.reduce(function (a, x) { return a + x; }, 0); if (tot <= 0) return null;
      var r = Math.random() * tot; for (var i = 0; i < cands.length; i++) { r -= ws[i]; if (r <= 0) return cands[i]; }
      return cands[cands.length - 1];
    }
    var prev = null, forced = null, anchors = slots.filter(function (s) { return s.anchor; });
    for (var ai = 0; ai < anchors.length; ai++) {
      var s = anchors[ai], x = posAt(s.b), tok = x.ref, ps = hPcs(tok, tonic), cands = [];
      for (var mm = lo; mm <= hi; mm++) if (ps.indexOf(((mm % 12) + 12) % 12) >= 0) cands.push(mm);
      var lastOfPos = !anchors[ai + 1] || posAt(anchors[ai + 1].b) !== x, firstOfPos = !anchors[ai - 1] || posAt(anchors[ai - 1].b) !== x, v = null;
      if (forced !== null && firstOfPos) { v = forced; forced = null; }
      else if (x.end === 'auth' && lastOfPos) v = choose(cands.filter(function (c) { return (c - tonic) % 12 === 0; }), prev);
      else if (x.end === 'half' && lastOfPos) v = choose(cands.filter(function (c) { var d = ((c - tonic) % 12 + 12) % 12; return d === 7 || d === 2 || d === 11; }), prev);
      else {
        var nx = P[P.indexOf(x) + 1];
        if (HT[tok][3] === 'X' && lastOfPos && nx && HTARGET[tok].indexOf(nx.ref) >= 0 && Math.random() < 0.35) {      // the raised note, resolving up to the target's root
          var lead = (tonic + HT[tok][0] + 4) % 12, lc = cands.filter(function (c) { return ((c % 12) + 12) % 12 === lead && c + 1 <= hi; });
          v = choose(lc, prev); if (v !== null) forced = v + 1;
        }
        if (v === null) v = choose(cands, prev);
        if (forced === null && HT[tok][3] === 'X' && lastOfPos && nx && HTARGET[tok].indexOf(nx.ref) >= 0 && ((v % 12) + 12) % 12 === (tonic + HT[tok][0] + 4) % 12 && v + 1 <= hi) forced = v + 1;
      }
      if (v === null) return null;
      s.m = v; prev = v;
    }
    // the weak slots between two anchors: the smoothest of all short stepwise paths (with a little chance)
    for (var i = 0; i < slots.length; i++) {
      if (slots[i].anchor) continue;
      var j = i; while (j < slots.length && !slots[j].anchor) j++;
      var seg = slots.slice(i, j), pA = slots[i - 1].m, pB = j < slots.length ? slots[j].m : null, best = null;
      (function dfs(k, last, acc, cost) {
        if (best && cost >= best.cost) return;
        if (k === seg.length) {
          var e = pB === null ? 0 : Math.abs(pB - last), xP = posAt(seg[seg.length - 1].b), ct = hPcs(xP.ref, tonic).indexOf(((last % 12) + 12) % 12) >= 0;
          var c2 = cost + (pB === null ? 0 : e === 0 ? 2.5 : e <= 2 ? 0 : e <= 4 ? (ct ? 0.8 : 1.6) : 5);
          if (!best || c2 < best.cost) best = { cost: c2, path: acc.slice() };
          return;
        }
        weakSet(seg[k].b).forEach(function (c) {
          var d = Math.abs(c - last); if (d > 4 || c < lo - 2 || c > hi + 2) return;
          acc.push(c); dfs(k + 1, c, acc, cost + (d === 0 ? 2 : d <= 2 ? 0 : 1.2) + Math.random() * 0.9); acc.pop();
        });
      })(0, pA, [], 0);
      if (!best) return null;
      seg.forEach(function (sg, k) { sg.m = best.path[k]; });
      i = j - 1;
    }
    for (var q = 1; q < slots.length; q++) { var lp = Math.abs(slots[q].m - slots[q - 1].m); if (lp > 9 || lp === 6) return null; }      // no leap over a major sixth, no tritone
    return { key: g.key, tonic: tonic, kl: hKeyLetters(g.key), meter: bpb === 3 ? '3/4' : '4/4', bpb: bpb, nb: nb, pickup: 0, gen: true,
      notes: slots.map(function (sl) { return { b: sl.b, d: sl.d, m: sl.m }; }), pos: P, ends: g.ends };
  }
  function hLists(pc, pal) {      // each position's acceptable chords (generated melodies): its own, then by function, ① only, at most 3
    var has = function (t) { return pal.indexOf(t) >= 0; };
    pc.pos.forEach(function (P, i) {
      var acc = [P.ref], nx = pc.pos[i + 1], add = function (t) { if (acc.length < 3 && has(t) && acc.indexOf(t) < 0 && hR1(pc, P, t)) acc.push(t); };
      var penAuth = nx && nx.end === 'auth';
      if (P.end === 'auth') acc = ['I'];
      else if (P.end === 'half') add('V7');
      else if (penAuth) HVF.concat(HIVF).forEach(add);
      else {
        if (nx) Object.keys(HTARGET).forEach(function (s) { if (hResolves(s, nx.ref)) add(s); });
        var f = HT[P.ref][3];
        (f === 'X' ? HSTAND[P.ref] : HFN[f]).forEach(add);
      }
      P.accept = acc;
    });
  }
  function hParseWritten(box) {      // the page's own melody → the same shape as a generated one; null + a reason when it does not fit
    var key = str(box, 'key', 'C'), meter = str(box, 'meter', '4/4'), bpb = meter === '3/4' ? 3 : 4, pickup = num(box, 'pickup', 0);
    var accS = str(box, 'accept', '') || (box.getAttribute('data-mode') === 'reharm' ? str(box, 'answer', '') : '');      // E147: 重配 — the harmony written as data-answer
    var groups = accS.split('|').map(function (g) { return g.trim().split(/\s+/).filter(Boolean).map(function (p) { return p.split(',').filter(Boolean); }); });
    if (!groups.length || groups.some(function (g) { return !g.length || g.length > (bpb === 4 ? 2 : 1); })) return { err: 'data-accept 写得不对' };
    var ans = str(box, 'answer', '').split('|').map(function (g) { return g.trim().split(/\s+/).filter(Boolean); });
    var bars = groups.map(function (g, bi) { return g.map(function (alts, k) { var a = ans[bi] && ans[bi][k]; return a && HT[a] ? a : alts[0]; }); });
    if (bars.some(function (b) { return b.some(function (t) { return !HT[t]; }); })) return { err: 'data-accept / data-answer 里有不认识的和弦' };
    var P = hPositions(bars, bpb, pickup);
    var k = 0; groups.forEach(function (g) { g.forEach(function (alts) { P[k].accept = alts.filter(function (t) { return HT[t]; }); if (P[k].accept.indexOf(P[k].ref) < 0) P[k].accept.unshift(P[k].ref); k++; }); });
    var ends = []; str(box, 'ends', '').split(/\s+/).forEach(function (t) { var m = /^(\d+):(half|auth)$/.exec(t); if (m) ends.push({ bar: +m[1], kind: m[2] }); });
    ends.forEach(function (e) { var q = P.filter(function (x) { return x.bar === e.bar - 1; }); if (q.length) q[q.length - 1].end = e.kind; });
    var notes = [];
    try {
      var tune = ABCJS.renderAbc(document.createElement('div'), 'X:1\nM:' + meter + '\nL:1/8\nK:' + keyNorm(key) + '\n' + str(box, 'melody', ''))[0];
      tune.setUpAudio({ qpm: 60 }).tracks.forEach(function (trk) { trk.forEach(function (e) { if (e.cmd === 'note') notes.push({ b: Math.round(e.start * 4 * 1000) / 1000, d: Math.round(e.duration * 4 * 1000) / 1000, m: e.pitch }); }); });
    } catch (er) { return { err: '旋律的 abc 读不出来' }; }
    notes.sort(function (a, b) { return a.b - b.b; });
    return { key: keyNorm(key), tonic: KEYPC[keyNorm(key)] || 0, kl: hKeyLetters(key), meter: bpb === 3 ? '3/4' : '4/4', bpb: bpb, nb: bars.length, pickup: pickup, gen: false,
      notes: notes, pos: P, ends: ends, abcRaw: str(box, 'melody', '') };
  }
  // the score: the melody with the chords picked written above (a "?" where nothing is picked yet), the phrase ends under the staff,
  // a line a phrase (4 bars); a note is cut (tied) where a chord position or a bar line falls inside it
  function hScoreAbc(pc, sel, showRef, rh) {      // 7m E147: rh — [{abs, above, below}] instead of the positions' chords and phrase ends (重配)
    var bpb = pc.bpb, cuts = {}, chordAt = {}, under = {}, end = pc.pickup + pc.nb * bpb, b;
    if (pc.pickup > 1e-6) {      // 阶段 7 第 4 批 E80: with a pickup the last bar is short by it, as the song is written (not filled up with rests)
      var lastEnd = 0, lastPos = 0, short = end - pc.pickup;
      pc.notes.forEach(function (x) { lastEnd = Math.max(lastEnd, x.b + x.d); }); pc.pos.forEach(function (P) { lastPos = Math.max(lastPos, P.abs); });
      if (lastEnd <= short + 1e-6 && lastPos < short - 1e-6) end = short;
    }
    if (pc.notes.some(function (n) { return Math.abs(n.d * 4 - Math.round(n.d * 4)) > 1e-6 || Math.abs(n.b * 4 - Math.round(n.b * 4)) > 1e-6; })) return null;      // a triplet: drawn as written, without the chords
    if (rh) rh.forEach(function (x) { var k = x.abs.toFixed(3); cuts[k] = 1; if (x.above !== undefined) chordAt[k] = x.above; if (x.below) under[k] = x.below; });
    else pc.pos.forEach(function (P, i) { var t = showRef ? P.ref : sel[i], k = P.abs.toFixed(3); chordAt[k] = t ? hName(t, pc.kl) : '?'; cuts[k] = 1; if (P.end) under[k] = P.end === 'auth' ? '终止' : '半终止'; });
    for (b = 0; b <= pc.nb; b++) cuts[(pc.pickup + b * bpb).toFixed(3)] = 1;
    cuts['0.000'] = 1; cuts[end.toFixed(3)] = 1;
    var bounds = Object.keys(cuts).map(Number).sort(function (x, y) { return x - y; }), tl = [], t = 0, guard = 0;
    while (t < end - 1e-6 && guard++ < 4000) {
      var nxt = bounds.filter(function (x) { return x > t + 1e-6; })[0]; if (nxt === undefined) nxt = end;
      var n = null; pc.notes.forEach(function (x) { if (x.b <= t + 1e-6 && x.b + x.d > t + 1e-6) n = x; });
      var nOn = pc.notes.filter(function (x) { return x.b > t + 1e-6 && x.b < nxt - 1e-6; })[0];
      var stop = Math.min(nxt, nOn ? nOn.b : nxt, n ? n.b + n.d : nxt);
      tl.push({ t: t, d: stop - t, m: n ? n.m : null, tie: !!n && n.b + n.d > stop + 1e-6 });
      t = stop;
    }
    var out = [], acc = {}, rel = function (x) { return x - pc.pickup; };
    /* E80 (01 §4): a rest is written by the beats — what is left of a beat (an eighth, a sixteenth), then quarter rests (a half rest
       from beat 1, or beat 3 of 4/4), then the rest of the last beat; a whole bar is one rest; never a dotted rest (before: the pieces
       between two chord positions were written greedily, z3 = a dotted quarter rest) */
    function restParts(t0, d) {
      var res = [], t = t0, e = t0 + d, q = function (x) { return Math.round(x * 4) / 4; };
      var a = q(((rel(t0) % bpb) + bpb) % bpb);
      if (a < 1e-6 && Math.abs(d - bpb) < 1e-6) return [bpb];
      while (e - t > 1e-6) {
        var inBar = q(((rel(t) % bpb) + bpb) % bpb), fr = inBar - Math.floor(inBar + 1e-6), left = e - t, p;
        if (fr > 1e-6) p = Math.min(left, Math.abs(fr - 0.5) < 1e-6 ? 0.5 : 0.25);      // inside a beat: to its half, then to its end
        else if (left >= 2 - 1e-6 && (Math.abs(inBar) < 1e-6 || (bpb === 4 && Math.abs(inBar - 2) < 1e-6))) p = 2;
        else if (left >= 1 - 1e-6) p = 1;
        else p = left >= 0.5 - 1e-6 ? 0.5 : 0.25;
        res.push(p); t += p;
      }
      return res;
    }
    tl.forEach(function (sg) {
      var k = sg.t.toFixed(3), pre = '', parts = sg.m === null ? restParts(sg.t, sg.d) : hSplit(sg.d), tt = sg.t;
      if (chordAt[k] !== undefined) pre += '"' + chordAt[k] + '"';
      if (under[k]) pre += '"_' + under[k] + '"';
      parts.forEach(function (d, pi) {
        var last = pi === parts.length - 1;
        out.push((pi ? '' : pre) + (sg.m === null ? 'z' : hAbcPitch(sg.m, pc.key, pc.kl, acc)) + hLen(d) + (sg.m !== null && (!last || sg.tie) ? '-' : ''));
        tt += d;
        var atBar = Math.abs(((rel(tt) % bpb) + bpb) % bpb) < 1e-6 || Math.abs(tt - pc.pickup) < 1e-6 || Math.abs(tt - end) < 1e-6;
        if (atBar) {
          acc = {};
          out.push(Math.abs(tt - end) < 1e-6 ? '|]' : '|');
          if (rel(tt) > 1e-6 && tt < end - 1e-6 && Math.abs((rel(tt) / bpb) % 4) < 1e-6) out.push('\n');
        } else if (Math.abs(tt - Math.round(tt)) < 1e-6 || d >= 1) out.push(' ');      // eighths and sixteenths inside one beat stay beamed
      });
    });
    // 7s E221 (第 72 课 R3 建议 8: 第 2 行的原和声贴在第 1 行谱下面约 15 像素，像第 1 行换过的和弦): the reharm score's lines 110 apart
    return 'X:1\nM:' + pc.meter + '\nL:1/8\nK:' + pc.key + '\n%%barnumbers 1\n' + (rh ? '%%staffsep 110\n' : '') + out.join('').replace(/ \|/g, '|').replace(/\n /g, '\n');
  }
  function hCad(pc, sel, li) {      // the phrase end at position li makes its cadence
    var z = sel[li], a = sel[li - 1];
    return pc.pos[li].end === 'auth' ? z === 'I' && (HVF.indexOf(a) >= 0 || HIVF.indexOf(a) >= 0) : (z === 'V' || z === 'V7');
  }
  function hJudge(pc, sel, ovr) {
    var n = pc.pos.length, rows = [], endsOk = 0, endsN = 0;
    pc.pos.forEach(function (P, i) {
      var t = sel[i] || null, nx = pc.pos[i + 1], r1 = t ? hR1(pc, P, t) : false, r2 = t ? P.accept.indexOf(t) >= 0 : false, r3 = true, why = [], half = false;
      if (P.end) { r3 = hCad(pc, sel, i); endsN++; if (r3) endsOk++; half = P.end === 'half'; }
      else if (nx && nx.end === 'auth') r3 = hCad(pc, sel, i + 1);      // a half cadence: only the chord it stops on
      if (!t) why.push('没有选');
      else {
        if (!r1) { var bad = hStrong(pc, P).filter(function (x) { return hPcs(t, pc.tonic).indexOf(((x.m % 12) + 12) % 12) < 0; }); why.push('① 强拍上的 ' + bad.map(function (x) { return hAbcName(x.m, pc); }).join('、') + ' 不是 ' + hName(t, pc.kl) + ' 的和弦音'); }
        if (!r3) why.push(half ? '③ 半终止要停在 V' : '③ 乐句结尾不是 V–I、V7–I 或 IV–I');
        if (r1 && r3 && !r2) why.push('② 书里没列，听一听');
      }
      var flag = !!t && r1 && r3 && !r2, ok = (!!t && r1 && r2 && r3) || (flag && !!ovr[i]);
      rows.push({ i: i, t: t, ok: ok, r1: r1, r2: r2, r3: r3, flag: flag, ovr: !!(flag && ovr[i]), why: why.join('；') });
    });
    var good = rows.filter(function (r) { return r.ok; }).length;
    return { rows: rows, n: n, good: good, rate: n ? good / n : 0, endsOk: endsOk, endsN: endsN };
  }
  function hAbcName(m, pc) { var x = hSpell(m, pc.kl); return (x.a > 0 ? '♯' : x.a < 0 ? '♭' : '') + x.L; }
  /* 第 65 课: a secondary dominant used right, or a stepwise bass line of ≥ 3 notes with a slash chord. 7l E174 (R2-甲存疑 1): only with
     the chords on the book's list of their positions (the secondary dominant and its target; the three of the line) — a position
     taken as reasonable after listening (“书里没列，听一听”) does not count here (before: ① was enough, and 79 % of the takes with
     chords picked at random under ① and every “？” overridden passed 第 65 课 ★) */
  function hNeed(pc, sel, need) {
    var sec = false, line = false, P = pc.pos, onL = function (i) { return !!sel[i] && !!P[i] && (P[i].accept || []).indexOf(sel[i]) >= 0; };
    P.forEach(function (x, i) { var t = sel[i]; if (t && HTARGET[t] && P[i + 1] && hResolves(t, sel[i + 1]) && hR1(pc, x, t) && onL(i) && onL(i + 1)) sec = true; });
    for (var i = 0; i + 2 < P.length; i++) {
      var ts = [sel[i], sel[i + 1], sel[i + 2]]; if (ts.some(function (t) { return !t; })) continue;
      var bs = ts.map(function (t) { return hBassPc(t, pc.tonic); }), d1 = ((bs[1] - bs[0]) % 12 + 12) % 12, d2 = ((bs[2] - bs[1]) % 12 + 12) % 12;
      var up = d1 >= 1 && d1 <= 2 && d2 >= 1 && d2 <= 2, down = d1 >= 10 && d2 >= 10;
      if ((up || down) && ts.some(function (t) { return HT[t][2] !== null; }) && ts.every(function (t, k) { return hR1(pc, P[i + k], t) && onL(i + k); })) line = true;      // E174
    }
    var want = need.filter(function (x) { return x === 'secdom' || x === 'bass'; });
    return { sec: sec, line: line, ok: !want.length || (want.indexOf('secdom') >= 0 && sec) || (want.indexOf('bass') >= 0 && line) };
  }
  function hEvents(pc, chords, bpm, from, to) {      // melody + the chords (bass note and the chord in E2–E4), beats from–to
    var spb = 60 / bpm, evs = [], t0 = from || 0, t1 = to === undefined ? 1e9 : to;
    pc.notes.forEach(function (n) { if (n.b >= t0 - 1e-6 && n.b < t1 - 1e-6) evs.push({ t: (n.b - t0) * spb, m: n.m, d: Math.min(n.d, t1 - n.b) * spb * 0.95, vel: 0.62 }); });
    if (chords) pc.pos.forEach(function (P, i) {
      var t = chords[i]; if (!t) return;
      var nx = pc.pos[i + 1], e = nx ? nx.abs : pc.pickup + pc.nb * pc.bpb;
      if (e <= t0 + 1e-6 || P.abs >= t1 - 1e-6) return;
      var s = Math.max(P.abs, t0), z = Math.min(e, t1), bp = hBassPc(t, pc.tonic), bass = 40 + ((bp - 4) % 12 + 12) % 12;
      evs.push({ t: (s - t0) * spb, m: bass, d: (z - s) * spb * 0.95, vel: 0.5 });
      var X = hx(t); hPcs(t, pc.tonic).forEach(function (q) { if (X[2] !== null && q === bp && Q[X[1]].map(function (x) { return (pc.tonic + X[0] + x) % 12; }).indexOf(q) < 0) return; evs.push({ t: (s - t0) * spb, m: 52 + ((q - 4) % 12 + 12) % 12, d: (z - s) * spb * 0.95, vel: 0.36 }); });      // E147: hx
    });
    return evs;
  }
  /* ---------------------------------------------------------------- 7m E147 (N1): 重配 data-mode="reharm" (第 72 课 ★、第 74 课)
     The melody with its own harmony written above the staff — generated (E26's melody, data-bars 8, 4/4, data-keys default C F G, the
     harmony from I ii iii IV V V7 vi) or written (data-melody + data-answer — or data-accept, its first chord a position —: a melody
     written on the page). 4/4 has two places a bar (beats 1 and 3; a bar of one chord shows it in both), 3/4 one. A place stays
     (“不换”) or takes a chord from one list, by root and not by kind: the secondary dominants V/ii V/V V/vi (第 65 课) and V/IV, the
     borrowed iv ♭VI ♭VII, the passing diminished ♯I°7 ♯ii°7 ♯IV°7 (or their triads ♯I° ♯ii° ♯IV°), the augmented I+ V+, and with
     data-tritone="1" (第 74 课) ♭II7; data-chords may keep a part of it. An inversion of the place's own chord (I/3, I/5, IV/6 …) is
     not a change: it is there for the chord after a passing diminished. Places in a row changed to one chord over one chord are one
     change (一处); its kind is picked beside it (④). Each change is judged:
       ① the melody note sounding on each of its places' first beat is a tone of the new chord — on a seventh chord also a tension of
          data-tensions (9 11 13 ♭9 ♯9 ♯11 ♭13);
       ② a secondary dominant is followed by a chord whose root is a fifth below its own (any quality), ♭II7 by one a semitone below;
          a passing diminished by a chord whose lowest note is a semitone above its root (ii–♯ii°7–I/3: the bass, not the root); an
          augmented by a chord holding the note a semitone above its raised fifth (I–I+–vi: ♯G → A);
       ③ the bass — each note in the octave nearest the one before — does not move by a tritone into the change or out of it (an
          inversion is judged by ③ only); a ✗ there can be marked 例外 after 交卷, once a take (the attempt then counts as self);
       ④ the kind picked is the chord's (副属 / 借用 / 减七经过 / 半音经过 / 三全音代替).
     The last bar (the final I) does not change. Passed: every change right, at least data-min (3) changes of at least data-kinds (2)
     kinds, within data-time (minutes, pausable). The book's own reharmonization (rhRef: at least data-min changes of data-kinds kinds,
     aiming at 4) is found for every melody (a generated one is drawn again until there is one; for a written one that has none, nothing
     is shown and the console says so) and shown with its table after 交卷. data-pass / data-part / data-mark / data-retest-only, the
     clock and E87 as the normal mode; answered on the screen (no pain button, as E155). PN.harmAnswer(id) hands the chords in (after
     交卷) to an analyzer on the page (E148 data-cexpect="harm:ID"). */
  var RHT = {      // [root, quality, slash, kind, [degree, ±1] for a root off the scale]
    'V/ii': [9, '7', null, 'sec'], 'V/V': [2, '7', null, 'sec'], 'V/vi': [4, '7', null, 'sec'], 'V/IV': [0, '7', null, 'sec'],
    'iv': [5, 'min', null, 'bor'], 'bVI': [8, 'maj', null, 'bor', [5, -1]], 'bVII': [10, 'maj', null, 'bor', [6, -1]],
    '#I°7': [1, 'dim7', null, 'dim', [0, 1]], '#ii°7': [3, 'dim7', null, 'dim', [1, 1]], '#IV°7': [6, 'dim7', null, 'dim', [3, 1]],
    '#I°': [1, 'dim', null, 'dim', [0, 1]], '#ii°': [3, 'dim', null, 'dim', [1, 1]], '#IV°': [6, 'dim', null, 'dim', [3, 1]],
    'I+': [0, 'aug', null, 'aug'], 'V+': [7, 'aug', null, 'aug'], 'bII7': [1, '7', null, 'tri', [1, -1]]
  };
  // 7s E220 (第 72 课 R3 建议 6): the diminished ones in lower case as 01 §4 and the theory book — ♯i°7 ♯ii°7 ♯iv°7 (♯i° ♯ii° ♯iv°);
  // the keys stay (a learner's saved answers, data-ref and data-chords written before); a page may write the lower case (RLOW)
  var RNUM = { 'V/ii': 'V/ii', 'V/V': 'V/V', 'V/vi': 'V/vi', 'V/IV': 'V/IV', iv: 'iv', bVI: '♭VI', bVII: '♭VII', '#I°7': '♯i°7', '#ii°7': '♯ii°7', '#IV°7': '♯iv°7',
    '#I°': '♯i°', '#ii°': '♯ii°', '#IV°': '♯iv°', 'I+': 'I+', 'V+': 'V+', bII7: '♭II7' };
  var RLOW = { '#i°7': '#I°7', '#iv°7': '#IV°7', '#i°': '#I°', '#iv°': '#IV°' };
  function rhTok(t) { return RLOW[t] || t; }
  var RKZH = { sec: '副属', bor: '借用', dim: '减七经过', aug: '半音经过', tri: '三全音代替' };
  var RINV = { I: ['I/3', 'I/5'], IV: ['IV/6'], V: ['V/7', 'V/2'], ii: ['ii/4'], vi: ['vi/5'] };
  var RTENS = { '9': 2, b9: 1, '#9': 3, '11': 5, '#11': 6, '13': 9, b13: 8 };
  var RINT = ['不动', '小二度', '大二度', '小三度', '大三度', '纯四度', '三全音'];
  function rhRootName(t, kl) { var x = hx(t); return x[4] ? hDegAcc(kl, x[4][0], x[4][1]) : hDegName(kl, HDEG[x[0]]); }
  function rhBassName(t, kl) { var x = hx(t); return x[2] !== null ? hDegName(kl, HDEG[x[2]]) : rhRootName(t, kl); }
  function rhNum(t) { return RNUM[t] || t; }
  function rhSlots(pc) {
    var out = [], two = pc.bpb === 4;
    for (var b = 0; b < pc.nb; b++) for (var h = 0; h < (two ? 2 : 1); h++) {
      var abs = pc.pickup + b * pc.bpb + h * 2, o = pc.pos[0].ref, st = false;
      pc.pos.forEach(function (P) { if (P.abs <= abs + 1e-6) o = P.ref; if (Math.abs(P.abs - abs) < 1e-6) st = true; });
      out.push({ i: out.length, bar: b, h: h, abs: abs, orig: o, start: st, lock: b === pc.nb - 1 });
    }
    return out;
  }
  function rhNoteAt(pc, t) { var n = null; pc.notes.forEach(function (x) { if (x.b <= t + 1e-6 && x.b + x.d > t + 1e-6) n = x; }); return n; }
  function rhMove(a, b, tonic) { var d = ((hBassPc(b, tonic) - hBassPc(a, tonic)) % 12 + 12) % 12; return d > 6 ? d - 12 : d; }
  /* 7r E193 (第 72 课: 低音跳了几度按半音数起名，B♭ → B 写成小二度、F → G♯ 写成小三度、B♭ → F♯ 写成大三度): named by the letters
     (how many letter names apart, in the direction moved) and the semitones (major / minor / perfect / augmented / diminished) —
     B♭ → B 上行增一度，F → G♯ 上行增二度，B♭ → F♯ 下行减四度; the tritone keeps “跳三全音” with its name */
  var LETI = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 }, INUM = ['一', '二', '三', '四', '五', '六', '七'];
  function ivName(n, semi) {
    var perfect = n === 1 || n === 4 || n === 5, base = [0, 2, 4, 5, 7, 9, 11][n - 1], df = semi - base;
    var q = perfect ? (df === 0 ? '纯' : df === 1 ? '增' : df === -1 ? '减' : df > 1 ? '倍增' : '倍减') : (df === 0 ? '大' : df === -1 ? '小' : df === 1 ? '增' : df === -2 ? '减' : df > 1 ? '倍增' : '倍减');
    return q + INUM[n - 1] + '度';
  }
  /* 7s E220 (第 72 课 R3 建议 7): written as the page's tables 72.6, 72.7 — the interval, then the way: 增一度，往上 (a tritone:
     增四度（三全音），往上; noTT: without the mark, where the text says 跳三全音 already) */
  function rhMoveZh(d, a, b, noTT) {
    if (d === 0 && (!a || !b || a === b)) return '不动';
    var la = a ? LETI[a.charAt(0)] : undefined, lb = b ? LETI[b.charAt(0)] : undefined, nm = null;
    if (la !== undefined && lb !== undefined) nm = ivName((d >= 0 ? (lb - la + 7) % 7 : (la - lb + 7) % 7) + 1, Math.abs(d));
    if (!nm) nm = RINT[Math.abs(d)];
    if (Math.abs(d) === 6 && !noTT && nm !== '三全音') nm += '（三全音）';
    return nm + (d > 0 ? '，往上' : d < 0 ? '，往下' : '');
  }
  function noteZh(n) { var m = /^([A-G])([♯♭]?)$/.exec(n || ''); return m ? m[2] + m[1] : n; }      // E220: a note as 01 §4 writes it — ♭B, ♯G
  PN._rhMoveZh = rhMoveZh;      // tests
  function rhJudge(pc, S, sel, ty, o) {
    o = o || {};
    var tonic = pc.tonic, kl = pc.kl, tens = o.tens || [], exc = o.exc || {}, runs = [], invs = [];
    var eff = function (k) { return k >= 0 && k < S.length ? (sel[k] || S[k].orig) : null; };
    function moves(k0, k1) {
      var out = [], t = eff(k0), p = eff(k0 - 1), nx = eff(k1 + 1);
      if (p) out.push({ a: p, b: t, d: rhMove(p, t, tonic) });
      if (nx) out.push({ a: t, b: nx, d: rhMove(t, nx, tonic) });
      return out;
    }
    function mvTxt(ms, noTT) { return ms.map(function (m) { var na = rhBassName(m.a, kl), nb = rhBassName(m.b, kl); return noteZh(na) + ' → ' + noteZh(nb) + '：' + rhMoveZh(m.d, na, nb, noTT); }).join('；'); }      // E193; E220
    for (var k = 0; k < S.length; k++) {
      var t = sel[k]; if (!t || t === S[k].orig || S[k].lock) continue;
      if (RINV[S[k].orig] && RINV[S[k].orig].indexOf(t) >= 0) {
        var mi = moves(k, k), ok3 = mi.every(function (m) { return Math.abs(m.d) !== 6; });
        invs.push({ k: k, t: t, moves: mi, mtxt: mvTxt(mi), r3: ok3, exc: !ok3 && !!exc[k], ok: ok3 || !!exc[k], why: ok3 ? '' : '③ 低音跳三全音' });
        continue;
      }
      if (!RHT[t]) continue;
      var k1 = k; while (k1 + 1 < S.length && sel[k1 + 1] === t && S[k1 + 1].orig === S[k].orig && !S[k1 + 1].lock) k1++;
      var kn = k1 + 1; while (kn < S.length && eff(kn) === t) kn++;
      var nx = kn < S.length ? eff(kn) : null, x = hx(t), kind = RHT[t][3], ps = hPcs(t, tonic), why = [];
      var allow = ps.concat(x[1] === '7' ? tens.map(function (iv) { return (tonic + x[0] + iv) % 12; }) : []);
      var notes = [];
      for (var j = k; j <= k1; j++) { var n = rhNoteAt(pc, S[j].abs); if (n) notes.push({ k: j, m: n.m, ok: allow.indexOf(((n.m % 12) + 12) % 12) >= 0, tens: ps.indexOf(((n.m % 12) + 12) % 12) < 0 }); }
      var r1 = notes.every(function (q) { return q.ok; });
      if (!r1) why.push('① ' + notes.filter(function (q) { return !q.ok; }).map(function (q) { return (S[q.k].h ? '第 3 拍' : '第 1 拍') + '的 ' + hAbcName(q.m, pc); }).join('、') + ' 不是 ' + hName(t, kl) + ' 的和弦音' + (x[1] === '7' && tens.length ? '，也不是写明的张力音' : ''));
      var r2 = true, root = (tonic + x[0]) % 12;
      if (kind === 'sec' || kind === 'tri') {
        var want = (root + (kind === 'sec' ? 5 : 11)) % 12;
        r2 = !!nx && (tonic + hx(nx)[0]) % 12 === want;
        if (!r2) why.push('② ' + hName(t, kl) + ' 后面要接根音' + (kind === 'sec' ? '低五度' : '低半音') + '的和弦（根音 ' + hAbcName(60 + want, pc) + '）' + (nx ? '，这里接的是 ' + hName(nx, kl) : '，后面没有和弦了'));
      } else if (kind === 'dim') {
        r2 = !!nx && hBassPc(nx, tonic) === (root + 1) % 12;
        if (!r2) why.push('② ' + hName(t, kl) + ' 后面要接最低音高半音的和弦（最低音 ' + hAbcName(61 + root, pc) + '）' + (nx ? '，这里接的 ' + hName(nx, kl) + ' 最低音是 ' + rhBassName(nx, kl) : '，后面没有和弦了'));
      } else if (kind === 'aug') {
        r2 = !!nx && hPcs(nx, tonic).indexOf((root + 9) % 12) >= 0;
        var dg = x[4] ? x[4][0] : HDEG[x[0]], up5 = hDegAcc(kl, (dg + 4) % 7, 1);
        if (!r2) why.push('② ' + hName(t, kl) + ' 里升高的 ' + up5 + ' 要接着往上走半音（下一个和弦里要有 ' + hAbcName(69 + root, pc) + '）' + (nx ? '，这里接的是 ' + hName(nx, kl) : '，后面没有和弦了'));
      }
      var mv = moves(k, k1), r3 = mv.every(function (m) { return Math.abs(m.d) !== 6; }), ex3 = !r3 && !!exc[k];
      if (!r3) why.push('③ 低音跳三全音（' + mvTxt(mv.filter(function (m) { return Math.abs(m.d) === 6; }), true) + '）' + (ex3 ? '：标了例外' : ''));      // E220: noTT
      var pick = ty[k] || null, r4 = pick === kind;
      if (!r4) why.push(pick ? '④ 这是' + RKZH[kind] + '，你选的是' + RKZH[pick] : '④ 没有选“哪一种”');
      runs.push({ k: k, k1: k1, t: t, kind: kind, orig: S[k].orig, nx: nx, notes: notes, r1: r1, r2: r2, r3: r3, exc: ex3, r4: r4, moves: mv, mtxt: mvTxt(mv),
        ok: r1 && r2 && (r3 || ex3) && r4, why: why.join('；') });
      k = k1;
    }
    var kinds = {}; runs.forEach(function (r) { kinds[r.kind] = 1; });
    return { runs: runs, invs: invs, n: runs.length, kinds: Object.keys(kinds).length, allOk: runs.every(function (r) { return r.ok; }) && invs.every(function (v) { return v.ok; }) };
  }
  /* the book's own reharmonization: a change at one place (or a whole bar of one chord) whose ①–④ are right with the places around
     it left as they were — a passing diminished may take the inversion of the chord after it —; the borrowed in place of their own
     kind (iv for IV or ii, ♭VI for vi or IV, ♭VII for V, V7 or IV), the passing chords on beat 3 of the chord the book has them come
     from; one unchanged place between two changes; 4 changes (3 when no more fit) of as many kinds as there are: the best of 300
     random tries. Only the book's example: a learner's change is judged by ①–④ alone */
  function rhRef(pc, S, pal, need) {      // need: { n: data-min, k: data-kinds }; the reference meets them
    var cands = [], two = pc.bpb === 4, BORFOR = { iv: ['IV', 'ii'], bVI: ['vi', 'IV'], bVII: ['V', 'V7', 'IV'] };
    // the passing chords where the book teaches them: on beat 3 of the chord they come from (I–♯I°7–ii, ii–♯ii°7–I/3, IV–♯IV°7–I/5, I–I+–vi, V–V+–I)
    var PASSFOR = { '#I°7': ['I'], '#I°': ['I'], '#ii°7': ['ii'], '#ii°': ['ii'], '#IV°7': ['IV'], '#IV°': ['IV'], 'I+': ['I'], 'V+': ['V', 'V7'] };
    S.forEach(function (s, k) {
      if (s.lock) return;
      var spans = [[k, k]];
      if (two && s.h === 0 && S[k + 1] && !S[k + 1].lock && S[k + 1].orig === s.orig) spans.push([k, k + 1]);
      spans.forEach(function (sp) {
        var nk = sp[1] + 1; if (nk >= S.length) return;
        pal.forEach(function (t) {
          var kind = RHT[t][3];
          if (kind === 'bor' && BORFOR[t].indexOf(s.orig) < 0) return;
          if ((kind === 'dim' || kind === 'aug') && (sp[0] !== sp[1] || !two || s.h !== 1 || PASSFOR[t].indexOf(s.orig) < 0)) return;
          var base = [], j; for (j = sp[0]; j <= sp[1]; j++) base[j] = t;
          var opts = [base];
          if (kind === 'dim' && RINV[S[nk].orig] && !S[nk].lock) RINV[S[nk].orig].forEach(function (iv) { var s2 = base.slice(); s2[nk] = iv; opts.push(s2); });
          opts.forEach(function (s2) {
            var ty = []; ty[sp[0]] = kind;
            var r = rhJudge(pc, S, s2, ty, {});
            if (r.runs.length === 1 && r.runs[0].ok && r.invs.every(function (v) { return v.ok; })) cands.push({ k0: sp[0], k1: s2[nk] ? nk : sp[1], sel: s2, kind: kind });
          });
        });
      });
    });
    if (!cands.length) return null;
    var best = null, nKP = pal.map(function (t) { return RHT[t][3]; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).length;
    need = need || {};
    var maxP = Math.max(4, need.n || 0), needN = Math.max(3, need.n || 0), needK = Math.min(nKP, Math.max(2, need.k || 0));
    for (var tr = 0; tr < 300; tr++) {
      var pool = cands.slice(), used = {}, pick = [], kinds = {};
      for (var q = pool.length - 1; q > 0; q--) { var w = Math.floor(Math.random() * (q + 1)), tmp = pool[q]; pool[q] = pool[w]; pool[w] = tmp; }
      for (var c = 0; c < pool.length && pick.length < maxP; c++) {
        var cd = pool[c], free = true, z;
        for (z = cd.k0 - 1; z <= cd.k1 + 1; z++) if (used[z]) free = false;
        if (!free) continue;
        if (kinds[cd.kind] && Object.keys(kinds).length < Math.min(nKP, maxP) && pool.slice(c + 1).some(function (o2) { return !kinds[o2.kind]; })) continue;
        pick.push(cd); kinds[cd.kind] = 1; for (z = cd.k0; z <= cd.k1; z++) used[z] = 1;
      }
      var nk2 = Object.keys(kinds).length, score = Math.min(pick.length, maxP) * 10 + nk2;
      if (pick.length >= needN && nk2 >= needK && (!best || score > best.score)) best = { score: score, pick: pick };
      if (best && best.score >= maxP * 10 + Math.min(maxP, nKP)) break;
    }
    if (!best) return null;
    var sel = [], ty = [];
    best.pick.forEach(function (cd) { cd.sel.forEach(function (v, j) { if (v) sel[j] = v; }); ty[cd.k0] = cd.kind; });
    return { sel: sel, ty: ty };
  }
  PN._harmBoxes = PN._harmBoxes || {};
  PN.harmAnswer = function (id) { var f = PN._harmBoxes[id]; return f ? f() : null; };      // E148: the chords a reharm box handed in
  function harmReharm(box) {
    box.classList.add('pn-w'); box.innerHTML = '';
    var passId = str(box, 'pass', ''), part = box.getAttribute('data-part') || null, mark = box.getAttribute('data-mark') || '';
    var tri = box.getAttribute('data-tritone') === '1', mins = num(box, 'time', 0), lim = mins * 60000, bpm = num(box, 'bpm', 80);
    var nMin = num(box, 'min', 3), nKinds = num(box, 'kinds', 2), written = !!box.getAttribute('data-melody'), need = { n: nMin, k: nKinds };
    var palAll = ['V/IV', 'I+', '#I°', '#I°7', 'bII7', 'V/V', '#ii°', '#ii°7', 'V/vi', 'iv', '#IV°', '#IV°7', 'V+', 'bVI', 'V/ii', 'bVII'].filter(function (t) { return tri || t !== 'bII7'; });
    var want = str(box, 'chords', '').split(/\s+/).filter(Boolean).map(function (t) { return rhTok(t.replace(/♯/g, '#').replace(/♭/g, 'b')); });      // E220: rhTok
    var pal = want.length ? palAll.filter(function (t) { return want.indexOf(t) >= 0; }) : palAll;
    var kindsOn = ['sec', 'bor', 'dim', 'aug', 'tri'].filter(function (k) { return pal.some(function (t) { return RHT[t][3] === k; }); });
    var tensS = str(box, 'tensions', ''), tens = tensS.split(/\s+/).filter(Boolean).map(function (t) { return RTENS[t.replace(/♯/g, '#').replace(/♭/g, 'b')]; }).filter(function (v) { return v !== undefined; });
    var keys = str(box, 'keys', 'C F G').split(/\s+/).map(keyNorm).filter(function (k) { return KEYPC[k] !== undefined; }); if (!keys.length) keys = ['C'];
    var nBars = num(box, 'bars', 8), meter = str(box, 'meter', '4/4');
    var idx = [].indexOf.call(document.querySelectorAll('.pn-harm'), box);
    // 7p E192 (第 72 课审稿建议 5): a retest copy (data-retest-only) keeps its own piece and clock — it shared the ★'s key (pass id), so
    // after a reload both showed one piece, one clock. The ★ keeps its key (a piece begun today stays); the retest copy gets “-rt”
    var SKEY = 'pn-harm-' + (passId || ((location.pathname.split('/').pop() || 'p') + '-' + idx)) + (part ? '-' + part : '') + (box.hasAttribute('data-retest-only') ? '-rt' : '') + '-rh-v1';
    function today() { return PN.records && PN.records.today ? PN.records.today(new Date()) : new Date().toISOString().slice(0, 10); }
    function newPiece() {
      for (var g = 0; g < 120; g++) {      // ~2 ms a melody; near the most changes a melody can take (data-min) one in ten has a reference
        var p = hGen({ key: rnd(keys), meter: meter, bars: nBars, pal: ['I', 'ii', 'iii', 'IV', 'V', 'V7', 'vi'], need: [] });
        if (p) { var r = rhRef(p, rhSlots(p), pal, need); if (r) return { pc: p, ref: r }; }
      }
      return null;
    }
    function fresh() { var np = written ? null : newPiece(); return { d: today(), pc: np ? np.pc : null, ref: np ? np.ref : null, sel: [], ty: [], acc: 0, run: null, res: null, exc: {}, ts: null, recOk: null }; }
    function load() { try { var v = JSON.parse(localStorage.getItem(SKEY) || 'null'); return v && v.d === today() ? v : null; } catch (e) { return null; } }
    function save() { try { localStorage.setItem(SKEY, JSON.stringify(st)); } catch (e) { } }
    var st = load() || fresh(), wpc = written ? hParseWritten(box) : null;
    function piece() { return written ? wpc : st.pc; }
    var title = box.getAttribute('data-title') || '';
    box.appendChild(el('div', 'pn-head', '▶ 配和弦练习器 · 重配' + (title ? ' · ' + title : '')));
    if (written && wpc && wpc.err) { box.appendChild(el('div', 'pn-warn', '这一题写得有问题：' + wpc.err + '。')); return; }
    if (!piece()) { box.appendChild(el('div', 'pn-warn', '这一次没出成题，刷新页面再试。')); return; }
    var S = rhSlots(piece()), two = piece().bpb === 4;
    /* 7q E208 (第 72 课复核 N1: the reference found at random put F7 / E♭ on beat 3 of bars 5, 7, 13, 15 — where the page says the book does
       not): data-ref on a written melody — the book's own reference, a cell a place, the bars split by | as data-answer, “-” = 不换
       ("- - | - V/vi | … | - -"; 4/4 two places a bar, 3/4 one). A changed place holds a chord of the box's list (V/ii … ♭II7, ♯/♭ or #/b)
       or, after a passing diminished, an inversion of its own chord (I/3, I/5, IV/6, V/7, V/2, ii/4, vi/5); the last bar stays. Shown after
       交卷 instead of one found at random (a data-ref that does not fit: as before, and the console says why) */
    function refOf() {
      var a = box.getAttribute('data-ref'); if (!written || !a) return null;
      var cells = a.split('|').map(function (x) { return x.trim(); }), per = two ? 2 : 1, sel = [], ty = [], why = '';
      if (!cells[0]) cells.shift(); if (cells.length && !cells[cells.length - 1]) cells.pop();
      if (cells.length !== wpc.nb) why = cells.length + ' bars, the melody has ' + wpc.nb;
      cells.forEach(function (c, b) {
        var tk = c.split(/\s+/).filter(Boolean); if (why) return;
        if (tk.length !== per) { why = 'bar ' + (b + 1) + ': ' + tk.length + ' places, not ' + per; return; }
        tk.forEach(function (t0, h) {
          if (why) return;
          var t = rhTok(t0.replace(/♯/g, '#').replace(/♭/g, 'b')), k = b * per + h, s0 = S[k];      // E220: rhTok
          if (t === '-') return;
          if (!s0 || s0.lock) { why = 'bar ' + (b + 1) + ' is the last (the final I stays)'; return; }
          if (RHT[t] ? pal.indexOf(t) < 0 : (RINV[s0.orig] || []).indexOf(t) < 0) { why = 'bar ' + (b + 1) + ': ' + t0 + (RHT[t] ? ' is not in this box\'s list' : ' is neither a chord of the list nor an inversion of ' + s0.orig); return; }
          sel[k] = t;
        });
      });
      if (!why) S.forEach(function (s0, k) { if (sel[k] && RHT[sel[k]] && !contOf(sel, k)) ty[k] = RHT[sel[k]][3]; });
      if (why) { if (window.console) console.warn('pn-harm reharm: data-ref not used — ' + why); return null; }
      var rj = rhJudge(wpc, S, sel, tyOf(sel, ty), {});
      if (window.console && (!rj.runs.every(function (r) { return r.ok; }) || !rj.invs.every(function (v) { return v.ok; }))) console.warn('pn-harm reharm: data-ref does not pass its own four checks');
      return { sel: sel, ty: ty, page: 1 };
    }
    var refW = refOf();
    if (refW) { st.ref = refW; save(); }
    else if (written && (!st.ref || st.ref.page)) { st.ref = rhRef(wpc, S, pal, need); save(); if (!st.ref && window.console) console.warn('pn-harm reharm: no reference reharm meets data-min/data-kinds for this data-melody'); }
    box.appendChild(el('div', 'pn-note', '谱上是一段旋律和它原来的和声。给它重配：下面的表里每一格可以“不换”，也可以换成一个新和弦，再选它是哪一种替换（' + kindsOn.map(function (k) { return RKZH[k]; }).join('、') + '）。' +
      (two ? '每小节两格（第 1、3 拍），换一格只换那两拍；' : '每小节一格；') + '连着几格换成同一个和弦、原来也是同一个和弦的，算一处。原来那个和弦的转位（例如 C/E）不算一处，是给减七经过后面接的和弦用的。最后一小节的主和弦不换。'));
    box.appendChild(el('div', 'pn-note', '交卷以后，每一处换了的判四条：① 这一处强拍（' + (two ? '每一格的第 1 拍' : '第 1 拍') + '）上的旋律音是新和弦的和弦音' + (tens.length ? '（七和弦也可以是张力音 ' + tensS.replace(/b/g, '♭').replace(/#/g, '♯') + '）' : '') +
      '；② 副属和弦后面接根音低五度的和弦' + (tri ? '，三全音代替后面接根音低半音的和弦' : '') + '；减七经过后面接最低音高半音的和弦；增三里升高的那个音接着往上走半音（下一个和弦里有比它高半音的音）；③ 低音就近走（每个低音取离上一个最近的八度），进、出这一处都不跳三全音；④ 你选的“哪一种”对。' +
      '至少换 ' + nMin + ' 处、用到 ' + nKinds + ' 种以上，每一处四条都对，才算合格' + (mins ? '；限时 ' + mins + ' 分钟（可以暂停）' : '') + '。'));
    var meta = el('div', 'pn-note'), trow = el('div', 'pn-row'), bGo = el('button', 'pn-btn big', ''), clock = el('span', 'pn-big sm'), csub = el('span', 'pn-note');
    box.appendChild(meta);
    if (mins) { trow.appendChild(bGo); trow.appendChild(clock); trow.appendChild(csub); box.appendChild(trow); }
    var work = el('div'), sc = el('div', 'pn-staff'), prow = el('div', 'pn-row'), grid = el('div', 'pn-res'), srow = el('div', 'pn-row'), res = el('div', 'pn-res');
    var bMel = el('button', 'pn-btn', '▶ 听旋律'), bOrig = el('button', 'pn-btn', '▶ 旋律＋原来的和弦'), bMine = el('button', 'pn-btn', '▶ 旋律＋我的和弦'), bStop = el('button', 'pn-btn sm', '■ 停');
    var bSub = el('button', 'pn-btn big', '交卷'), bNew = el('button', 'pn-btn', written ? '↺ 重做这一首' : '↻ 换一首新旋律');
    [bMel, bOrig, bMine, bStop].forEach(function (b) { prow.appendChild(b); });
    srow.appendChild(bSub); srow.appendChild(bNew);
    work.appendChild(sc); work.appendChild(prow); work.appendChild(grid); work.appendChild(srow);
    box.appendChild(work); box.appendChild(res); res.style.display = 'none';
    var iv = null;
    function used() { return st.acc + (st.run ? Date.now() - st.run : 0); }
    function mmss(ms) { var s0 = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s0 / 60) + ':' + ('0' + s0 % 60).slice(-2); }
    function started() { return !mins || st.acc > 0 || st.run !== null || st.res; }
    function paintClock() {
      if (!mins) return;
      var u = used(), left = lim - u;
      clock.textContent = st.res ? mmss(st.res.used) : left >= 0 ? mmss(left) : '+' + mmss(-left);
      csub.textContent = st.res ? '用了（' + (st.res.used <= lim ? mins + ' 分钟以内 ✓' : '超时') + '）' : (left >= 0 ? '还剩（已用 ' + mmss(u) + '）' : '超时了（已用 ' + mmss(u) + '）：接着做完，交卷时这一首算不合格') + (st.acc && !st.run ? '，暂停中：旋律先收起来' : '');
      bGo.style.display = st.res ? 'none' : '';
      bGo.textContent = st.run ? '■ 暂停' : st.acc ? '▶ 继续' : '▶ 开始（计时 ' + mins + ' 分钟，可以暂停）';
      work.style.display = st.res || st.run ? '' : 'none';
    }
    function run(on) {
      if (on && !st.run) { st.run = Date.now(); if (!iv) iv = setInterval(function () { if (!box.isConnected) { clearInterval(iv); iv = null; return; } paintClock(); }, 500); }
      else if (!on && st.run) { st.acc += Date.now() - st.run; st.run = null; if (iv) { clearInterval(iv); iv = null; } MT.stopAll && MT.stopAll(); }
      save(); paintClock();
    }
    bGo.onclick = function () { run(!st.run); };
    if (st.run) { if (!iv) iv = setInterval(function () { if (!box.isConnected) { clearInterval(iv); iv = null; return; } paintClock(); }, 500); }
    function effAll(sel) { return S.map(function (s, k) { return sel[k] || s.orig; }); }
    function eventsFor(chs, from, to) {      // the chords by place → hEvents (a place is a position)
      var pc = piece(), fake = { notes: pc.notes, pos: S.map(function (s) { return { abs: s.abs }; }), pickup: pc.pickup, nb: pc.nb, bpb: pc.bpb, tonic: pc.tonic };
      return hEvents(fake, chs, bpm, from, to);
    }
    function contOf(sel, k) { return k > 0 && !!sel[k] && sel[k] === sel[k - 1] && S[k - 1].orig === S[k].orig && !!RHT[sel[k]]; }      // the change of the place before, going on
    function scoreRh(sel) {      // the original chords above the staff, the changes below (→A7)
      var pc = piece(), marks = [];
      S.forEach(function (s, k) {
        var ch = !!sel[k] && sel[k] !== s.orig && !contOf(sel, k);
        if (s.start || ch) marks.push({ abs: s.abs, above: s.start ? hName(s.orig, pc.kl) : undefined, below: ch ? '→' + hName(sel[k], pc.kl) : undefined });
      });
      return hScoreAbc(pc, null, true, marks);
    }
    function drawScore() {
      var pc = piece(); sc.innerHTML = '';
      var abc = scoreRh(st.sel);
      if (window.MT && MT.renderScore) MT.renderScore(sc, abc || ('X:1\nM:' + pc.meter + '\nL:1/8\nK:' + pc.key + '\n%%barnumbers 1\n' + pc.abcRaw), { width: 640, click: false });
    }
    function optsFor(k) {
      var pc = piece(), s = S[k], out = [['', '不换（' + hName(s.orig, pc.kl) + '）']];
      (RINV[s.orig] || []).forEach(function (t) { out.push([t, hName(t, pc.kl) + '（' + t + '，转位）']); });
      pal.slice().sort(function (a, b) { return (hx(a)[0] - hx(b)[0]) || (palAll.indexOf(a) - palAll.indexOf(b)); })
        .forEach(function (t) { if (t !== s.orig) out.push([t, hName(t, pc.kl)]); });      // the name only: what kind it is, is ④
      return out;
    }
    function drawGrid() {
      var pc = piece(); grid.innerHTML = '';
      var t = el('table'), hr = el('tr'); hr.appendChild(el('th', '', '小节'));
      (two ? ['第 1 拍', '第 3 拍'] : ['和弦']).forEach(function (h) { hr.appendChild(el('th', '', h)); }); t.appendChild(hr);
      for (var b = 0; b < pc.nb; b++) {
        var tr = el('tr'); tr.appendChild(el('td', '', String(b + 1)));
        S.filter(function (s) { return s.bar === b; }).forEach(function (s) {
          var td = el('td'), k = s.i;
          if (s.lock) { td.appendChild(el('span', 'pn-note', symZh(hName(s.orig, pc.kl)) + '（结尾，不换）')); tr.appendChild(td); return; }
          var cs = document.createElement('select'); cs.className = 'pn-sel';
          optsFor(k).forEach(function (o) { cs.appendChild(new Option(o[1], o[0])); });
          cs.value = st.sel[k] || ''; cs.disabled = !!st.res;
          var ts = document.createElement('select'); ts.className = 'pn-sel'; ts.appendChild(new Option('哪一种…', ''));
          kindsOn.forEach(function (kd) { ts.appendChild(new Option(RKZH[kd], kd)); });
          ts.value = st.ty[k] || ''; ts.disabled = !!st.res;
          var isSub = !!(st.sel[k] && RHT[st.sel[k]]), cont = contOf(st.sel, k);
          ts.style.display = isSub && !cont ? '' : 'none';
          cs.onchange = function () { st.sel[k] = cs.value || null; if (!st.sel[k] || !RHT[st.sel[k]]) st.ty[k] = null; save(); drawScore(); drawGrid(); };
          ts.onchange = function () { st.ty[k] = ts.value || null; save(); };
          td.appendChild(cs); td.appendChild(ts); if (cont) td.appendChild(el('span', 'pn-note', ' 同上一格'));
          tr.appendChild(td);
        });
        t.appendChild(tr);
      }
      grid.appendChild(t);
    }
    function tyOf(sel, ty) { var out = []; S.forEach(function (s, k) { out[k] = contOf(sel, k) ? out[k - 1] : ty[k]; }); return out; }
    function paintMeta() {
      var pc = piece();
      meta.textContent = (written ? '' : '新旋律 · ') + (KEYZH[pc.key] || pc.key) + ' 大调 · ' + pc.meter + ' · ' + pc.nb + ' 小节 · 原来的和声写在谱上，换了的写在谱下（→）';
    }
    bMel.onclick = function () { playEvents(hEvents(piece(), null, bpm)); };
    bOrig.onclick = function () { playEvents(eventsFor(effAll([]))); };
    bMine.onclick = function () { playEvents(eventsFor(effAll(st.sel))); };
    bStop.onclick = function () { MT.stopAll && MT.stopAll(); };
    function verdict() {
      var pc = piece(), j = rhJudge(pc, S, st.sel, tyOf(st.sel, st.ty), { tens: tens, exc: st.exc }), u = st.res ? st.res.used : used();
      var timeOk = !mins || u <= lim, ok = j.allOk && j.n >= nMin && j.kinds >= nKinds && timeOk;
      return { j: j, ok: ok, timeOk: timeOk, used: u };
    }
    function where(k) { return (S[k].bar + 1) + (two ? (S[k].h ? ' 第 3 拍' : ' 第 1 拍') : ''); }
    function rowsTable(pc, j, ty, withListen, withExc) {
      var t = el('table'); t.appendChild(el('tr', '', '<th>小节</th><th>原来的和弦</th><th>换成</th><th>哪一种</th><th>强拍上的旋律音</th><th>下一个和弦</th><th>低音怎么走</th><th>判</th><th></th>'));      // E220: the page's tables
      var items = j.runs.map(function (r) { return { r: r, k: r.k }; }).concat(j.invs.map(function (v) { return { v: v, k: v.k }; })).sort(function (a, b) { return a.k - b.k; });
      items.forEach(function (it) {
        var tr = el('tr'), r = it.r, v = it.v, k = it.k, ok = r ? r.ok : v.ok, exc = r ? r.exc : v.exc, why = r ? r.why : v.why;
        tr.appendChild(el('td', '', where(k) + (r && r.k1 > r.k ? ' 起' : '')));
        tr.appendChild(el('td', '', symZh(hName(S[k].orig, pc.kl))));
        tr.appendChild(el('td', '', symZh(hName(r ? r.t : v.t, pc.kl)) + '（' + (r ? rhNum(r.t) : v.t) + '）'));
        tr.appendChild(el('td', '', r ? (ty[k] ? RKZH[ty[k]] : '—') : '转位'));
        tr.appendChild(el('td', '', r && r.notes.length ? r.notes.map(function (q) { return hAbcName(q.m, pc) + (q.ok ? (q.tens ? '（张力音）' : '') : ' ✗'); }).join('、') : '—'));
        tr.appendChild(el('td', '', r && r.nx ? symZh(hName(r.nx, pc.kl)) : '—'));
        tr.appendChild(el('td', '', (r ? r.mtxt : v.mtxt) || '—'));
        tr.appendChild(el('td', ok ? 'pass' : 'fail', (ok ? '✓' : '✗') + (exc ? '（例外）' : '') + (why ? ' ' + why : '')));
        var td = el('td');
        if (withListen) {
          var bl = el('button', 'pn-btn sm', '▶ 听这一处');
          bl.onclick = function () { var b0 = pc.pickup + Math.max(0, S[k].bar - 1) * pc.bpb, b1 = pc.pickup + Math.min(pc.nb, S[k].bar + 2) * pc.bpb; playEvents(eventsFor(effAll(st.sel), b0, b1)); };
          td.appendChild(bl);
        }
        var only3 = r ? !r.r3 && !r.exc && r.r1 && r.r2 && r.r4 : !v.r3 && !v.exc;
        if (withExc && only3 && !Object.keys(st.exc).length) {      // ③ only, once a take
          var bx = el('button', 'pn-btn sm', '例外：听过了，这一处跳三全音也好');
          bx.onclick = function () { if (!window.confirm('听过了、觉得这一处低音跳三全音也好，就标成例外（一首只能标一处，这一首会标成自查）？')) return; st.exc[k] = 1; save(); reRecord(); paintRes(); };
          td.appendChild(bx);
        }
        tr.appendChild(td); t.appendChild(tr);
      });
      return t;
    }
    function paintRes() {
      if (!st.res) { res.style.display = 'none'; return; }
      var pc = piece(), v = verdict(); res.style.display = ''; res.innerHTML = '';
      res.appendChild(el('div', 'pn-verdict ' + (v.ok ? 'pass' : 'fail'), v.ok ? '合格' : '没有合格'));
      var bad = v.j.runs.filter(function (r) { return !r.ok; }).length + v.j.invs.filter(function (x) { return !x.ok; }).length;
      res.appendChild(el('div', 'pn-note', '换了 ' + v.j.n + ' 处（要 ≥ ' + nMin + '）' + (v.j.n >= nMin ? ' ✓' : ' ✗') + '；用到 ' + v.j.kinds + ' 种（要 ≥ ' + nKinds + '）' + (v.j.kinds >= nKinds ? ' ✓' : ' ✗') +
        (v.j.n ? '；' + (bad ? bad + ' 处不对 ✗' : '每一处四条都对 ✓') : '') + (mins ? '；用了 ' + mmss(v.used) + (v.timeOk ? '' : '（超过 ' + mins + ' 分钟）') : '') + (Object.keys(st.exc).length ? '；标了一处例外（自查）' : '') + '。'));
      if (v.j.runs.length || v.j.invs.length) { var w = el('div', 'pn-res'); w.appendChild(rowsTable(pc, v.j, tyOf(st.sel, st.ty), true, true)); res.appendChild(w); }
      if (st.ref) {
        var rty = tyOf(st.ref.sel, st.ref.ty), rj = rhJudge(pc, S, st.ref.sel, rty, {});
        res.appendChild(el('div', 'pn-note', '书的一种参考重配（' + rj.n + ' 处：' + rj.runs.map(function (r) { return RKZH[r.kind]; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).join('、') + '；别的换法只要四条都对，一样算对）：'));
        var w2 = el('div', 'pn-res'); w2.appendChild(rowsTable(pc, rj, rty, false, false)); res.appendChild(w2);
        var rr = el('div', 'pn-row'), bRef = el('button', 'pn-btn', '▶ 听书的参考重配');
        bRef.onclick = function () { playEvents(eventsFor(effAll(st.ref.sel))); };
        rr.appendChild(bRef); res.appendChild(rr);
      }
      if (st.ts && passId && PN.records) res.appendChild(el('div', 'pn-note', '已记入练习记录（' + (st.recOk ? '合格' : '没合格') + (Object.keys(st.exc).length ? '，自查' : '') + '）。'));
    }
    function reRecord() {      // the 例外 after 交卷: the attempt follows the new verdict, marked self
      if (!st.ts || !passId || !PN.records || !PN.records.override) return;
      var v = verdict(); if (v.ok !== st.recOk || Object.keys(st.exc).length) { PN.records.override(passId, v.ok, st.ts, 'self'); st.recOk = v.ok; save(); }
    }
    bSub.onclick = function () {
      if (st.res) return;
      swapN.textContent = '';
      var j0 = rhJudge(piece(), S, st.sel, tyOf(st.sel, st.ty), { tens: tens }), noTy = j0.runs.filter(function (r) { return !tyOf(st.sel, st.ty)[r.k]; }).length;
      if (noTy && !window.confirm('还有 ' + noTy + ' 处没选“哪一种”，没选的算不对。交卷？')) return;
      run(false); MT.stopAll && MT.stopAll();
      st.res = { used: st.acc }; var v = verdict();
      if (passId && PN.records) {
        PN.records.attempt(passId, v.ok, { chg: v.j.n, kinds: v.j.kinds, bad: v.j.runs.filter(function (r) { return !r.ok; }).length + v.j.invs.filter(function (x) { return !x.ok; }).length, min: mins ? Math.round(v.used / 6000) / 10 : undefined },
          { part: part, retest: box.hasAttribute('data-retest-only'), warms: mark });
        var a = PN.records.get(passId).attempts.filter(function (x) { return !x.practice; }).pop(); st.ts = a ? a.ts : null; st.recOk = v.ok;
      } else if (mark && PN.records && PN.records.markList) PN.records.markList(mark);
      save(); paintAll(); harmDone();
    };
    // 7q E191b: an analyzer judging the chords handed in here (data-cexpect="harm:ID") updates its notes when they are handed in or cleared
    function harmDone() { if (box.id) try { document.dispatchEvent(new CustomEvent('pn-harmdone', { detail: { id: box.id } })); } catch (e) { } }
    var swapN = el('div', 'pn-note fail');
    bNew.onclick = function () {      // E87 as the normal mode: a measured melody changed after it was seen and before 交卷 — one fail
      var swapFail = !!(passId && PN.records && !written && !st.res && started());
      if (swapFail) { if (!window.confirm('这一首已经开始做了，还没交卷：现在换，这一遍记一次没合格（看过题再换，等于挑题）。换吗？')) return; }
      else if (!st.res && st.sel.some(Boolean) && !window.confirm(written ? '清掉换好的和弦，从头做？' : '换一首新旋律？换好的和弦会清掉' + (mins ? '，计时从 0 开始' : '') + '。')) return;
      if (swapFail) { run(false); PN.records.attempt(passId, false, { swap: 1, min: mins ? Math.round(used() / 6000) / 10 : undefined }, { part: part, retest: box.hasAttribute('data-retest-only'), warms: mark }); }
      if (iv) { clearInterval(iv); iv = null; }
      MT.stopAll && MT.stopAll();
      var keepRef = written ? st.ref : null;
      st = fresh(); if (written) st.ref = refW || keepRef || rhRef(wpc, S, pal, need);      // E208
      if (!written && st.pc) S = rhSlots(st.pc);
      save(); paintAll(); harmDone();
      swapN.textContent = swapFail ? '上一首开始做了、没交卷就换了：记了一次没合格。' : '';
    };
    var coldN = el('div', 'pn-note'); box.insertBefore(coldN, work); box.insertBefore(swapN, coldN);
    function paintAll() {
      paintMeta(); coldN.textContent = passId && PN.records && PN.records.coldNote && !st.res ? PN.records.coldNote(passId, part) : '';
      drawScore(); drawGrid(); paintRes(); paintClock(); bSub.style.display = st.res ? 'none' : '';
      bNew.textContent = written ? '↺ 重做这一首' : st.res ? '↻ 下一首（新旋律）' : '↻ 换一首新旋律';
    }
    if (box.id) PN._harmBoxes[box.id] = function () {      // E148: after 交卷 — the key, the meter, the pickup and the chords a bar ([[name, beats] …])
      if (!st.res) return null;
      var pc = piece(), ch = effAll(st.sel), bars = [];
      for (var b = 0; b < pc.nb; b++) {
        var row = [];
        S.forEach(function (s, k) { if (s.bar !== b) return; var nm2 = hName(ch[k], pc.kl), bt = two ? 2 : pc.bpb; if (row.length && row[row.length - 1][0] === nm2) row[row.length - 1][1] += bt; else row.push([nm2, bt]); });
        bars.push(row);
      }
      return { key: pc.key, meter: pc.meter, pickup: pc.pickup, bars: bars, melody: (pc.notes || []).map(function (x) { return { b: x.b, m: x.m }; }) };      // 7r E184: the melody too (beats from its start, MIDI)
    };
    box._st = function () { return st; }; box._piece = piece; box._verdict = verdict; box._slots = function () { return S; };      // tests
    paintAll();
  }
  PN._harm = { gen: hGen, judge: hJudge, need: hNeed, r1: hR1, name: hName, abc: hScoreAbc, parse: hParseWritten, HT: HT, events: hEvents, RHT: RHT, rhJudge: rhJudge, rhRef: rhRef, rhSlots: rhSlots };      // tests
  PN.register('.pn-harm', function (box) {
    if (box.getAttribute('data-mode') === 'reharm') return harmReharm(box);      // E147
    box.classList.add('pn-w'); box.innerHTML = '';
    var passId = str(box, 'pass', ''), part = box.getAttribute('data-part') || null, mark = box.getAttribute('data-mark') || '';
    var pal = str(box, 'chords', 'I ii IV V V7 vi').split(/\s+/).filter(function (t) { return HT[t]; });
    var rate = num(box, 'rate', 0.8), mins = num(box, 'time', 0), lim = mins * 60000, bpm = num(box, 'bpm', 80);
    var need = str(box, 'need', '').split(/\s+/).filter(Boolean), written = !!box.getAttribute('data-melody');
    var keys = str(box, 'keys', 'C G D F').split(/\s+/).map(keyNorm).filter(function (k) { return KEYPC[k] !== undefined; }); if (!keys.length) keys = ['C'];
    var nBars = num(box, 'bars', 16), meter = str(box, 'meter', '4/4');
    var idx = [].indexOf.call(document.querySelectorAll('.pn-harm'), box);
    var SKEY = 'pn-harm-' + (passId || ((location.pathname.split('/').pop() || 'p') + '-' + idx)) + (part ? '-' + part : '') + (box.hasAttribute('data-retest-only') ? '-rt' : '') + '-v1';      // E192
    function today() { return PN.records && PN.records.today ? PN.records.today(new Date()) : new Date().toISOString().slice(0, 10); }
    function newPiece() { return written ? null : hGen({ key: rnd(keys), meter: meter, bars: nBars, pal: pal, need: need }); }
    function fresh() { return { d: today(), pc: newPiece(), sel: [], acc: 0, run: null, res: null, ovr: {}, ts: null, recOk: null }; }
    function load() { try { var v = JSON.parse(localStorage.getItem(SKEY) || 'null'); return v && v.d === today() ? v : null; } catch (e) { return null; } }
    function save() { try { localStorage.setItem(SKEY, JSON.stringify(st)); } catch (e) { } }
    var st = load() || fresh(), wpc = written ? hParseWritten(box) : null;
    function piece() { return written ? wpc : st.pc; }
    if (!written && !st.pc) st.pc = newPiece();
    var title = box.getAttribute('data-title') || '';
    box.appendChild(el('div', 'pn-head', '▶ 配和弦练习器' + (title ? ' · ' + title : '')));
    if (written && wpc && wpc.err) { box.appendChild(el('div', 'pn-warn', '这一题写得有问题：' + wpc.err + '。')); return; }
    if (!piece()) { box.appendChild(el('div', 'pn-warn', '这一次没出成题（data-chords 里的和弦凑不成乐句），检查 data-chords，或者刷新页面再试。')); return; }
    var info = el('div', 'pn-note', '给每个和弦位置选一个和弦（' + (piece().bpb === 3 ? '每小节第 1 拍一个' : '每小节第 1 拍一个；有两个格子的小节，第 3 拍再一个') + '）。交卷以后一个位置一个位置判：' +      // E103: 3/4 has no second one
      '① 强拍（' + (meter === '3/4' && !written || (written && wpc.bpb === 3) ? '第 1 拍' : '第 1、3 拍') + '）上的旋律音都是这个和弦的和弦音；② 在书给这个位置列的名单里；③ 标了“终止”的乐句结尾，最后两个和弦是 V–I、V7–I 或 IV–I，标了“半终止”的停在 V。' +
      '合理的位置 ≥ ' + Math.round(rate * 100) + '%，每个乐句结尾都做到 ③，才算合格' + (need.length ? '；这一题还要至少用对一次副属和弦，或者写一段三个音以上、一级一级走的低音线（斜杠和弦），用的都要是书给那几个位置列了的和弦（听过以后改判的不算）' : '') + (mins ? '；限时 ' + mins + ' 分钟（可以暂停）' : '') + '。');
    box.appendChild(info);
    var meta = el('div', 'pn-note'), trow = el('div', 'pn-row'), bGo = el('button', 'pn-btn big', ''), clock = el('span', 'pn-big sm'), csub = el('span', 'pn-note');
    box.appendChild(meta);
    if (mins) { trow.appendChild(bGo); trow.appendChild(clock); trow.appendChild(csub); box.appendChild(trow); }
    var work = el('div'), sc = el('div', 'pn-staff'), prow = el('div', 'pn-row'), grid = el('div', 'pn-harmgrid'), srow = el('div', 'pn-row'), res = el('div', 'pn-res');
    var bMel = el('button', 'pn-btn', '▶ 听旋律'), bBoth = el('button', 'pn-btn', '▶ 旋律＋我选的和弦'), bStop = el('button', 'pn-btn sm', '■ 停');
    var bSub = el('button', 'pn-btn big', '交卷'), bNew = el('button', 'pn-btn', written ? '↺ 重做这一首' : '↻ 换一首新旋律');
    prow.appendChild(bMel); prow.appendChild(bBoth); prow.appendChild(bStop);
    srow.appendChild(bSub); srow.appendChild(bNew);
    work.appendChild(sc); work.appendChild(prow); work.appendChild(grid); work.appendChild(srow);
    box.appendChild(work); box.appendChild(res); res.style.display = 'none';
    var iv = null;
    function used() { return st.acc + (st.run ? Date.now() - st.run : 0); }
    function mmss(ms) { var s0 = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s0 / 60) + ':' + ('0' + s0 % 60).slice(-2); }
    function started() { return !mins || st.acc > 0 || st.run !== null || st.res; }
    function paintClock() {
      if (!mins) return;
      var u = used(), left = lim - u;
      clock.textContent = st.res ? mmss(st.res.used) : left >= 0 ? mmss(left) : '+' + mmss(-left);
      csub.textContent = st.res ? '用了（' + (st.res.used <= lim ? mins + ' 分钟以内 ✓' : '超时') + '）' : (left >= 0 ? '还剩（已用 ' + mmss(u) + '）' : '超时了（已用 ' + mmss(u) + '）：接着做完，交卷时这一首算不合格') + (st.acc && !st.run ? '，暂停中：旋律先收起来' : '');
      bGo.style.display = st.res ? 'none' : '';
      bGo.textContent = st.run ? '■ 暂停' : st.acc ? '▶ 继续' : '▶ 开始（计时 ' + mins + ' 分钟，可以暂停）';
      work.style.display = st.res || st.run ? '' : 'none';      // paused: the melody is hidden
    }
    function run(on) {
      if (on && !st.run) { st.run = Date.now(); if (!iv) iv = setInterval(function () { if (!box.isConnected) { clearInterval(iv); iv = null; return; } paintClock(); }, 500); }
      else if (!on && st.run) { st.acc += Date.now() - st.run; st.run = null; if (iv) { clearInterval(iv); iv = null; } MT.stopAll && MT.stopAll(); }
      save(); paintClock();
    }
    bGo.onclick = function () { run(!st.run); };
    if (st.run) { if (!iv) iv = setInterval(function () { if (!box.isConnected) { clearInterval(iv); iv = null; return; } paintClock(); }, 500); }
    function drawScore() {
      var pc = piece(); sc.innerHTML = '';
      var abc = hScoreAbc(pc, st.sel, false);
      if (window.MT && MT.renderScore) {
        if (abc) MT.renderScore(sc, abc, { width: 640, click: false });
        else MT.renderScore(sc, 'X:1\nM:' + pc.meter + '\nL:1/8\nK:' + pc.key + '\n%%barnumbers 1\n' + pc.abcRaw, { width: 640, click: false });
      }
    }
    /* 第 6 批之后 E103: a row a phrase — a phrase ends at a bar marked 终止 / 半终止 (2 or 4 bars); a longer one is cut into rows of 4
       counted back from its end (a cadence ends its row), the bars after the last mark into rows of 4 as before — and in a bar of two
       positions the second box is labelled “第 3 拍” */
    function drawGrid() {
      var pc = piece(); grid.innerHTML = '';
      var byBar = {}; pc.pos.forEach(function (P, i) { (byBar[P.bar] = byBar[P.bar] || []).push(i); });
      var rowEnd = {}, s0 = 0, b;
      for (b = 0; b < pc.nb; b++) {
        if (!(byBar[b] && pc.pos[byBar[b][byBar[b].length - 1]].end)) continue;
        for (var e = b; e >= s0; e -= 4) rowEnd[e] = 1;
        s0 = b + 1;
      }
      for (b = s0 + 3; b < pc.nb; b += 4) rowEnd[b] = 1;
      rowEnd[pc.nb - 1] = 1;
      /* 7o E163 (第 65 课图 65.6、65.14、65.15: a phrase with a bar of two positions put its fifth box on the next line): a phrase stays on
         one line — the boxes a little narrower (14 px, less padding), the row not wrapped: what does not fit scrolls sideways (the 24-bar
         《平安夜》 has phrases of 7 boxes); a line under each phrase as before */
      var PHS = 'padding-bottom:6px;border-bottom:1px solid #e3e8ef;flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch', ph = el('div', 'pn-row'); ph.style.cssText = PHS;
      for (b = 0; b < pc.nb; b++) {
        var cell = el('span', 'pn-harmbar'); cell.style.whiteSpace = 'nowrap'; cell.style.flex = '0 0 auto'; cell.appendChild(el('span', 'pn-note', (b + 1) + ' '));
        byBar[b].forEach(function (i) {
          if (pc.pos[i].beat) cell.appendChild(el('span', 'pn-note', ' 第 3 拍 '));
          var s = document.createElement('select'); s.className = 'pn-sel'; s.style.fontSize = '14px'; s.style.padding = '0 3px'; s.appendChild(new Option('—', ''));      // E163
          pal.forEach(function (t) { s.appendChild(new Option(hName(t, pc.kl) + '（' + t + '）', t)); });
          s.value = st.sel[i] || ''; s.disabled = !!st.res;
          s.onchange = function () { st.sel[i] = s.value || null; save(); drawScore(); };
          cell.appendChild(s);
        });
        var endP = pc.pos[byBar[b][byBar[b].length - 1]].end;
        if (endP) cell.appendChild(el('span', 'pn-note', endP === 'auth' ? ' 终止' : ' 半终止'));
        ph.appendChild(cell);
        if (rowEnd[b]) { grid.appendChild(ph); ph = el('div', 'pn-row'); ph.style.cssText = PHS; }
      }
    }
    function paintMeta() {
      var pc = piece();
      meta.textContent = (written ? '' : '新旋律 · ') + PN_KEYNAME(pc.key) + ' · ' + pc.meter + ' · ' + pc.nb + ' 小节 · ' + pc.pos.length + ' 个和弦位置 · 可以用：' + pal.map(function (t) { return symZh(hName(t, pc.kl)) + '（' + t.replace(/\//g, '\u2060/\u2060') + '）'; }).join(' ');      // E106
    }
    function PN_KEYNAME(k) { return (KEYZH[k] || k) + ' 大调'; }
    bMel.onclick = function () { playEvents(hEvents(piece(), null, bpm)); };
    bBoth.onclick = function () { playEvents(hEvents(piece(), st.sel, bpm)); };
    bStop.onclick = function () { MT.stopAll && MT.stopAll(); };
    function verdict() {
      var pc = piece(), j = hJudge(pc, st.sel, st.ovr), nd = hNeed(pc, st.sel, need), u = st.res ? st.res.used : used();
      var timeOk = !mins || u <= lim, ok = j.rate >= rate - 1e-9 && j.endsOk === j.endsN && nd.ok && timeOk;
      return { j: j, nd: nd, ok: ok, timeOk: timeOk, used: u };
    }
    function paintRes() {
      if (!st.res) { res.style.display = 'none'; return; }
      var pc = piece(), v = verdict(); res.style.display = ''; res.innerHTML = '';
      var flags = v.j.rows.filter(function (r) { return r.flag; }).length, ovrN = Object.keys(st.ovr).length;
      res.appendChild(el('div', 'pn-verdict ' + (v.ok ? 'pass' : 'fail'), v.ok ? '合格' : '没有合格'));
      res.appendChild(el('div', 'pn-note', '合理 ' + v.j.good + ' / ' + v.j.n + ' 个位置（' + Math.round(v.j.rate * 100) + '%，要 ≥ ' + Math.round(rate * 100) + '%）；乐句结尾 ' + v.j.endsOk + ' / ' + v.j.endsN + ' 个做到 ③' +
        (need.length ? '；副属和弦' + (v.nd.sec ? '用对了' : '没有用对') + '，低音线' + (v.nd.line ? '有' : '没有') + (v.nd.ok ? ' ✓' : ' ✗') : '') + (mins ? '；用了 ' + mmss(v.used) + (v.timeOk ? '' : '（超过 ' + mins + ' 分钟）') : '') +
        (ovrN ? '；听过以后改判了 ' + ovrN + ' 处（自查）' : '') + '。'));
      var t = el('table'); t.appendChild(el('tr', '', '<th>小节</th><th>你选的</th><th>判</th><th>为什么</th><th></th>'));
      v.j.rows.forEach(function (r) {
        var P = pc.pos[r.i], tr = el('tr');
        tr.appendChild(el('td', '', (P.bar + 1) + (P.beat ? ' 第 3 拍' : '')));
        tr.appendChild(el('td', '', r.t ? hName(r.t, pc.kl) + '（' + HNUM[r.t] + '）' : '—'));
        tr.appendChild(el('td', r.ok ? 'pass' : 'fail', r.ok ? (r.ovr ? '✓（改判）' : '✓') : r.flag ? '？' : '✗'));
        tr.appendChild(el('td', '', r.why || ''));
        var td = el('td');
        if (r.flag || r.ovr || !r.ok) {
          var bl = el('button', 'pn-btn sm', '▶ 听这一处');
          bl.onclick = function () { var b0 = pc.pickup + Math.max(0, P.bar - 1) * pc.bpb, b1 = pc.pickup + Math.min(pc.nb, P.bar + 2) * pc.bpb; playEvents(hEvents(pc, st.sel, bpm, b0, b1)); };
          td.appendChild(bl);
        }
        if (r.flag && !r.ovr) {
          var bo = el('button', 'pn-btn sm', '听过了，算合理');
          bo.onclick = function () { if (!window.confirm('听过了、觉得这个和弦合理，就算合理（改判只有一次，这一首会标成自查）？')) return; st.ovr[r.i] = 1; save(); reRecord(); paintRes(); };
          td.appendChild(bo);
        }
        tr.appendChild(td); t.appendChild(tr);
      });
      var wrap = el('div', 'pn-res'); wrap.appendChild(t); res.appendChild(wrap);
      if (flags && !ovrN) res.appendChild(el('div', 'pn-note', '标“？”的是书里没列、可是 ① ③ 都满足的：点“▶ 听这一处”听一听，觉得合理就点“听过了，算合理”（只能改一次）。'));      // 7z (NP-4)
      var refRow = el('div', 'pn-row'), bRef = el('button', 'pn-btn', '▶ 听书的参考答案');
      bRef.onclick = function () { playEvents(hEvents(pc, pc.pos.map(function (P) { return P.ref; }), bpm)); };
      refRow.appendChild(bRef); res.appendChild(refRow);
      var refs = [], last = -1; pc.pos.forEach(function (P) { if (P.bar !== last) { refs.push('|'); last = P.bar; } refs.push(hName(P.ref, pc.kl)); });
      res.appendChild(el('div', 'pn-note', '书的参考答案：' + refs.map(function (x) { return x === '|' ? x : symZh(x); }).join(' ').replace(/^\| /, '') + ' ‖；每个位置书列的：' + pc.pos.map(function (P, i) { return (P.bar + 1) + (P.beat ? '′' : '') + ' ' + P.accept.map(function (x) { return symZh(hName(x, pc.kl)); }).join(' / '); }).join('，') + '。'));      // E106
      if (st.ts && passId && PN.records) {
        var rb = el('div', 'pn-note', '已记入练习记录（' + (st.recOk ? '合格' : '没合格') + (ovrN ? '，自查' : '') + '）。'); res.appendChild(rb);
      }
    }
    function reRecord() {      // an override after listening: the attempt follows the new verdict, marked self
      if (!st.ts || !passId || !PN.records || !PN.records.override) return;
      var v = verdict(); if (v.ok !== st.recOk || Object.keys(st.ovr).length) { PN.records.override(passId, v.ok, st.ts, 'self'); st.recOk = v.ok; save(); }
    }
    bSub.onclick = function () {
      if (st.res) return;
      var pc = piece(), empty = pc.pos.filter(function (P, i) { return !st.sel[i]; }).length;
      if (swapN) swapN.textContent = '';      // E87
      if (empty && !window.confirm('还有 ' + empty + ' 个位置没选，没选的算不合理。交卷？')) return;
      run(false); MT.stopAll && MT.stopAll();
      st.res = { used: st.acc }; var v = verdict();
      if (passId && PN.records) {
        PN.records.attempt(passId, v.ok, { rate: Math.round(v.j.rate * 100) / 100, pos: v.j.n, ends: v.j.endsOk + '/' + v.j.endsN, need: need.length ? (v.nd.ok ? 1 : 0) : undefined, min: mins ? Math.round(v.used / 6000) / 10 : undefined },
          { part: part, retest: box.hasAttribute('data-retest-only'), warms: mark });
        var a = PN.records.get(passId).attempts.filter(function (x) { return !x.practice; }).pop(); st.ts = a ? a.ts : null; st.recOk = v.ok;
      } else if (mark && PN.records && PN.records.markList) PN.records.markList(mark);
      save(); paintAll();
    };
    /* 7f E87 (W22): a measured box (data-pass, a melody the book made up): the melody changed after it was seen (the clock started;
       without data-time it is shown at once) and before 交卷 — picking the melody: one fail (“看过题再换”) */
    var swapN = el('div', 'pn-note fail');
    bNew.onclick = function () {
      var swapFail = !!(passId && PN.records && !written && !st.res && started());
      if (swapFail) { if (!window.confirm('这一首已经开始做了，还没交卷：现在换，这一遍记一次没合格（看过题再换，等于挑题）。换吗？')) return; }
      else if (!st.res && st.sel.some(Boolean) && !window.confirm(written ? '清掉选好的和弦，从头做？' : '换一首新旋律？选好的和弦会清掉' + (mins ? '，计时从 0 开始' : '') + '。')) return;
      if (swapFail) { run(false); PN.records.attempt(passId, false, { swap: 1, min: mins ? Math.round(used() / 6000) / 10 : undefined }, { part: part, retest: box.hasAttribute('data-retest-only'), warms: mark }); }
      if (iv) { clearInterval(iv); iv = null; }
      MT.stopAll && MT.stopAll();
      st = fresh(); save(); paintAll();
      swapN.textContent = swapFail ? '上一首开始做了、没交卷就换了：记了一次没合格。' : '';
    };
    var coldN = el('div', 'pn-note'); box.insertBefore(coldN, work); box.insertBefore(swapN, coldN);
    function paintAll() { paintMeta(); coldN.textContent = passId && PN.records && PN.records.coldNote && !st.res ? PN.records.coldNote(passId, part) : ''; drawScore(); drawGrid(); paintRes(); paintClock(); bSub.style.display = st.res ? 'none' : ''; bNew.textContent = written ? '↺ 重做这一首' : st.res ? '↻ 下一首（新旋律）' : '↻ 换一首新旋律'; }
    box._st = function () { return st; }; box._piece = piece; box._verdict = verdict;      // tests
    paintAll();
  });

  /* ================================================================ .pn-sheet (阶段 7 第 4 批 E32; 第 66–68 课、毕业 C)
     扒歌答题卡 / 工作表: 调、拍号、速度、段落图（前奏 4 主歌 8 …）、每一段的和弦、低音、不确定的地方 — kept on this device (one sheet a
     storage key), printable. data-answer="key=G; meter=4/4; tempo=92; form=I4 V8 C8 V8 C8 O4; I=G D Em C; V=G D Em C | G D C D; …"
     (the book's own song: E31's, or a page's original material): "交卷" scores it — the key (tonic and major / minor), the chords
     of each section by position (root and quality; sevenths and sus chords count by their triad: C7 = C, Csus4 = C; the bass of a
     slash chord is not looked at; the longest common run over the larger of the answer's count and yours: a chord more or less
     costs one, 第 6 批 E120), the tempo ±10 %
     (data-ttol), the meter and the form shown; passed = the key right and chords ≥ data-cacc (default 0.8), within data-time
     (minutes, a clock that can pause, as pn-harm). data-pass / data-part / data-mark as the other components: the first submission
     is the attempt — once a sheet (one song): later ones, that day or another, are practice (the answer has been seen; 清空 does not
     change that). Without data-answer: a worksheet only.
     Sections: I 前奏 V 主歌 P 导歌 C 副歌 B 桥段 S 间奏 O 尾声 (either the letter or the word). Chords: names (G D/F♯ Em7) or numbers
     in the key written above (1 5 6m 4). */
  var SH_SEC = { I: '前奏', V: '主歌', P: '导歌', C: '副歌', B: '桥段', S: '间奏', O: '尾声' }, SH_ZH = {};
  Object.keys(SH_SEC).forEach(function (k) { SH_ZH[SH_SEC[k]] = k; });
  var SH_KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'F', 'B♭', 'E♭', 'A♭', 'D♭', 'G♭', 'Am', 'Em', 'Bm', 'F♯m', 'C♯m', 'Dm', 'Gm', 'Cm', 'Fm'];
  function shKey(k) {      // "G" "Em" "B♭" "bB" → {pc, minor} | null
    var t = String(k || '').trim().replace(/♭/g, 'b').replace(/♯/g, '#').replace(/\s*(大调|major)$/i, '').replace(/\s*(小调|minor)$/i, 'm');
    var m = /^([b#]?)([A-Ga-g])([b#]?)(m?)$/.exec(t); if (!m) return null;
    var L = m[2].toUpperCase(), acc = m[1] || m[3], minor = !!m[4] || (!m[4] && m[2] === m[2].toLowerCase() && /小调|minor/i.test(k));
    var pc = ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[L] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0) + 12) % 12;
    return { pc: pc, minor: minor };
  }
  function shForm(sv) {      // "前奏 4，主歌 8 …" or "I4 V8 C8" → [{s: 'I', n: 4}]
    var out = [], re = /(前奏|主歌|导歌|副歌|桥段|间奏|尾声|[IVPCBSO])\s*[:：]?\s*(\d+)/g, m;
    while ((m = re.exec(String(sv || '')))) out.push({ s: SH_ZH[m[1]] || m[1], n: +m[2] });
    return out;
  }
  function shChords(sv, key) {      // "G D/F# | Em7 C" or "1 5 6m 4" → [{root, cls, name}] (bars and beat marks are only separators)
    var NUM = [0, 2, 4, 5, 7, 9, 11], kpc = key ? key.pc : 0, base = key && key.minor ? (kpc + 3) % 12 : kpc;      // numbers count from the major
    return String(sv || '').replace(/[|｜,，、]/g, ' ').split(/\s+/).filter(Boolean).map(function (tok) {
      var t = tok.replace(/[*:：]\d+(\.\d+)?$/, '').replace(/♭/g, 'b').replace(/♯/g, '#').replace(/[()（）]/g, '');
      var root = null, q = '';
      var mn = /^([b#]?)([1-7])(.*)$/.exec(t), ml = /^([A-G])([b#]?)(.*)$/.exec(t);
      if (mn) { root = (base + NUM[+mn[2] - 1] + (mn[1] === '#' ? 1 : mn[1] === 'b' ? -1 : 0) + 12) % 12; q = mn[3]; }
      else if (ml) { root = ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[ml[1]] + (ml[2] === '#' ? 1 : ml[2] === 'b' ? -1 : 0) + 12) % 12; q = ml[3]; }
      else return null;
      q = q.replace(/\/.*$/, '');
      var cls = /^(dim|°|o|m7b5|ø)/.test(q) ? 'dim' : /^(aug|\+)/.test(q) ? 'aug' : /^m(?!aj)/.test(q) || /^min/.test(q) ? 'min' : 'maj';
      return { root: root, cls: cls, name: tok };
    }).filter(Boolean);
  }
  function shLcs(a, b) {      // the longest common run (in order) of two chord lists → {n, hit: [indices of b matched]}
    var A = a.map(function (c) { return c.root + c.cls; }), B = b.map(function (c) { return c.root + c.cls; }), L = [], i, j;
    for (i = 0; i <= A.length; i++) { L.push([]); for (j = 0; j <= B.length; j++) L[i].push(0); }
    for (i = A.length - 1; i >= 0; i--) for (j = B.length - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    var hit = []; i = 0; j = 0;
    while (i < A.length && j < B.length) { if (A[i] === B[j]) { hit.push(j); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
    return { n: L[0][0], hit: hit };
  }
  PN._sheet = { key: shKey, form: shForm, chords: shChords, lcs: shLcs };      // tests
  /* 第 5 批 E31 (第 68 课 ★ 整首扒歌、毕业 C): an original song made from a seed — 主歌 8 + 副歌 8 小节; nine major keys and a e d minor;
     4/4 (pop8 / ballad), 3/4 (waltz), 6/8 (six8), 12/8 (twelve8); chords one or (4/4) two a bar: in a major key the 第 68 课 set (slash,
     secondary dominants, borrowed: E30's cpProg), in a minor key i iv VI III VII and a major V (as the relative major's vi ii IV I V
     V/vi); the verse the band without snare, the chorus the full band; a melody each (chord tones on the strong beats).
     → {key, meter, tempo (the beat: ♩, or ♩. in 6/8 12/8), style, secs: {V: [[sym…] a bar], C: …}, ev(sec, factor)} */
  var SONG_MINOR = { Am: 'C', Em: 'G', Dm: 'F' };
  var SONG_MLOOPS = [['vi', 'IV', 'I', 'V'], ['vi', 'ii', 'V', 'I'], ['vi', 'IV', 'ii', 'V/vi'], ['vi', 'ii', 'V/vi', 'vi'], ['IV', 'V', 'vi', 'vi']];
  function songGen(seed) {
    var saved = Math.random, a = seed >>> 0;
    Math.random = function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    try {
      var key = rnd(['C', 'G', 'D', 'F', 'A', 'E', 'Bb', 'Eb', 'Ab', 'Am', 'Em', 'Dm']), minor = !!SONG_MINOR[key], rel = minor ? SONG_MINOR[key] : key, pc = KEYPC[rel];
      var spell = /b|F/.test(rel) ? 'flat' : 'sharp', style = rnd(['pop8', 'ballad', 'waltz', 'six8', 'twelve8']), meter = PN.bandMeter(style), mi = PN.meterInfo(meter);
      var beats = mi.beats, tempo = style === 'six8' || style === 'twelve8' ? ri(50, 66) : style === 'waltz' ? ri(84, 112) : style === 'ballad' ? ri(66, 80) : ri(80, 104);
      var prog8 = function (sec) {      // 7k E159: the chorus ends on the tonic chord (i, I); the verse may stop on V
        var pr;
        if (minor) {
          var lp = rnd(SONG_MLOOPS), lp2 = rnd(SONG_MLOOPS); pr = lp.concat(lp2).map(function (x) { return [x]; });
          if (sec === 'C') { pr[7] = ['vi']; if (pr[6][0] === 'I' || pr[6][0] === 'vi') pr[6] = [rnd(['V/vi', 'V'])]; }      // … V–i or VII–i (not III–i, i–i)
          else pr[7] = [rnd(['vi', 'V/vi'])];
        }
        // 第 6 批 E116 (W24): 3/4 and 6/8 have one chord a bar — made so from the start; keeping only the first of a bar of two used to
        // drop a secondary dominant's goal (about 21 % of the sections) or every borrowed chord (about 10 %)
        else pr = cpProg(true, meter !== '4/4' && meter !== '12/8', sec === 'C');
        return pr;
      };
      var secs = { V: prog8('V'), C: prog8('C') }, N0 = CH_NAMES[spell];
      var symOf = function (t) { var g = CP_CLS[t], r = (pc + g[0]) % 12, NN = /^(iv|bVI|bVII)$/.test(t) && /#/.test(N0[r]) ? CH_NAMES.flat : N0;
        var x = NN[r] + (g[1] === 'min' ? 'm' : '') + (/^V\//.test(t) && t !== 'V/7' ? '7' : '');
        if (t === 'I/3') x += '/' + N0[(pc + 4) % 12]; if (t === 'V/7') x += '/' + N0[(pc + 11) % 12]; return x; };
      var syms = { V: secs.V.map(function (bb) { return bb.map(symOf); }), C: secs.C.map(function (bb) { return bb.map(symOf); }) };
      var B = PN.barInfo(meter).bar, tonic = 72 + pc; if (tonic > 76) tonic -= 12;
      var RP = MAJ.concat([12]).map(function (x) { return tonic + x; });
      var melody = function (sec) {      // in quarter notes from the section's start
        var mel = [], i = null, strong = mi.compound ? (B > 3 ? [0, 1.5, 3, 4.5] : [0, 1.5]) : (B === 4 ? [0, 2] : [0]);
        /* 7k E159 (R3B 必改 1): the last bar's note is a tone of the chord sounding then — on the tonic chord the tonic (i: the minor's
           tonic), on V its 2, 5 or 7, on any other its own tones; a last bar of two chords (the verse, 4/4 12/8) has a note each. Before:
           the tonic held over the whole bar whatever the chord (72 % of the sections not a chord tone, 62 % a semitone from one) */
        secs[sec].forEach(function (bb, b) {
          var last = b === 7, rp = last ? (bb.length === 2 ? [B / 2, B / 2] : [B]) : meter === '12/8' ? rnd(CD_RH['6/8']).concat(rnd(CD_RH['6/8'])) : rnd(CD_RH[meter] || CD_RH['4/4']), t = 0;
          rp.forEach(function (d) {
            var ch = bb[bb.length === 2 && t >= B / 2 - 1e-9 ? 1 : 0], g = CP_CLS[ch], r = (pc + g[0]) % 12, tones = Q[g[1]].map(function (x) { return (r + x) % 12; });
            var st = strong.some(function (x) { return Math.abs(x - t) < 1e-9; }), cand = [], av = cpAvoid(ch).map(function (x) { return (pc + x) % 12; });      // E121
            var home = last && t + d >= B - 1e-9 && (minor ? ch === 'vi' : ch === 'I') ? (minor ? (pc + 9) % 12 : pc) : null;
            for (var j = 0; j < RP.length; j++) { var ct = tones.indexOf(RP[j] % 12) >= 0; if (last) { if (home !== null ? RP[j] % 12 === home : ct) cand.push(j); continue; } if (i === null) { if (ct) cand.push(j); continue; } if (st && !ct) continue; if (!st && av.indexOf(RP[j] % 12) >= 0) continue; if (Math.abs(j - i) > (st ? 3 : 1)) continue; cand.push(j); }
            if (last && i !== null) cand.sort(function (p1, p2) { return Math.abs(p1 - i) - Math.abs(p2 - i); }).splice(1);
            if (!cand.length && st) cand = cpNearTone(RP, tones, i);      // E159
            if (!cand.length) cand = [i === null ? 0 : i];
            i = rnd(cand); mel.push({ t: b * B + t, d: d, m: RP[i] }); t += d;
          });
        });
        return mel;
      };
      var mels = { V: melody('V'), C: melody('C') };
      return { seed: seed >>> 0, key: key, minor: minor, meter: meter, tempo: tempo, style: style, secs: secs, syms: syms, mels: mels, pc: pc, B: B, beats: beats, compound: !!mi.compound };
    } finally { Math.random = saved; }
  }
  PN._songGen = songGen;      // tests
  function songEvents(sg, which, factor) {      // which: 'all' (verse then chorus, a bar of clicks first), 'V', 'C'
    var bpm = sg.tempo * (factor || 1), spq = 60 / bpm / (sg.compound ? 1.5 : 1), barSec = sg.B * spq, ev = [], t0 = 0, beatSec = 60 / bpm;
    if (which === 'all' || true) { for (var c = 0; c < sg.beats; c++) ev.push({ t: c * beatSec, perc: c ? 'click' : 'accent', vel: 0.6 }); t0 = sg.beats * beatSec; }
    (which === 'all' ? ['V', 'C'] : [which]).forEach(function (sec) {
      var progS = sg.syms[sec].map(function (bb) { return bb.map(function (x) { return x + '*' + (sg.beats / bb.length); }).join(' '); }).join(' ');
      PN.bandEvents({ style: sg.style, prog: progS, keyPc: sg.pc, bpm: bpm, bars: 8, mute: sec === 'V' ? { snare: true } : {}, bass: 'near' }).forEach(function (e) {      // E108
        var c2 = {}; for (var k in e) c2[k] = e[k]; c2.t = e.t + t0; if (sec === 'V' && c2.vel) c2.vel *= 0.85; ev.push(c2); });
      sg.mels[sec].forEach(function (x) { ev.push({ t: t0 + x.t * spq, m: x.m, d: x.d * spq * 0.9, vel: sec === 'C' ? 0.6 : 0.5 }); });
      t0 += 8 * barSec;
    });
    return ev;
  }
  PN._songEvents = songEvents;      // tests
  /* 7x E234 (待办 14; 第 54 课段落顺序听写): data-gen="form" on a .pn-sheet — an original song made from a seed, 4 bars a section,
     4–7 sections in a pop order: 前奏 I (the band only, the verse's chords; only first), 主歌 V (the melody low, the band without its
     snare), 副歌 C (the melody an octave higher, the full band; at least twice), 桥段 B (chords of its own, once, after a chorus and
     before one), 尾奏 O (the band only, the chorus's chords, ending on I; only last). A repeated section is the same music. Major keys,
     4/4 (pop8 or ballad). → {seed, key, pc, style, tempo, form: ['I', 'V', …], secs: {X: {deg, syms, mel}}} */
  var FORM_CORE = [['V', 'C', 'V', 'C'], ['V', 'V', 'C', 'C'], ['V', 'C', 'V', 'C', 'C'], ['V', 'C', 'V', 'C', 'B', 'C'], ['V', 'V', 'C', 'V', 'C'],
    ['V', 'C', 'B', 'C'], ['V', 'V', 'C', 'B', 'C'], ['V', 'C', 'V', 'C', 'B', 'C', 'C'], ['V', 'C', 'C', 'B', 'C']];
  var FORM_LOOPS = { V: [['I', 'V', 'vi', 'IV'], ['I', 'vi', 'IV', 'V'], ['I', 'IV', 'vi', 'V'], ['I', 'iii', 'IV', 'V'], ['I', 'V', 'IV', 'V']],
    C: [['IV', 'V', 'I', 'I'], ['vi', 'IV', 'V', 'I'], ['IV', 'I', 'V', 'I'], ['ii', 'V', 'I', 'I'], ['IV', 'V', 'vi', 'I'], ['vi', 'ii', 'V', 'I']],
    B: [['vi', 'iii', 'IV', 'V'], ['ii', 'iii', 'IV', 'V'], ['IV', 'iii', 'ii', 'V'], ['vi', 'V', 'IV', 'V'], ['ii', 'vi', 'IV', 'V']] };
  var FORM_NAME = { I: '前奏', V: '主歌', C: '副歌', B: '桥段', O: '尾奏' }, FORM_KEYS = ['C', 'G', 'D', 'F', 'A', 'Bb', 'Eb'];
  function formGen(seed) {
    var saved = Math.random, a = seed >>> 0;
    Math.random = function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    try {
      var key = rnd(FORM_KEYS), pc = KEYPC[key], spell = /b|F/.test(key) ? 'flat' : 'sharp', style = rnd(['pop8', 'ballad']), tempo = style === 'ballad' ? ri(72, 84) : ri(88, 104);
      var core = rnd(FORM_CORE).slice(), intro = Math.random() < 0.6, outro = Math.random() < 0.5, form;
      for (;;) { form = (intro ? ['I'] : []).concat(core).concat(outro ? ['O'] : []); if (form.length >= 4 && form.length <= 7) break; if (form.length > 7) { if (outro) outro = false; else intro = false; } else { if (!intro) intro = true; else outro = true; } }
      var V = rnd(FORM_LOOPS.V), C = rnd(FORM_LOOPS.C.filter(function (x) { return x[0] !== V[0]; })), B = rnd(FORM_LOOPS.B.filter(function (x) { return x[0] !== C[0] && x.join() !== V.join(); }));
      var N0 = CH_NAMES[spell], symOf = function (d) { var g = DEG[d]; return N0[(pc + g[0]) % 12] + (g[1] === 'min' ? 'm' : ''); };
      var shift = function (mel, by) { return mel.map(function (x) { return { t: x.t, d: x.d, m: x.m + by }; }); };
      // cdMelody ends on the tonic: a section that stops on another chord (the verse on IV or V, the bridge on V) ends on a tone of it
      var endOn = function (mel, deg) {
        var g = DEG[deg[3]], r = (pc + g[0]) % 12, tones = Q[g[1]].map(function (q) { return (r + q) % 12; }), last = mel[mel.length - 1], prev = mel.length > 1 ? mel[mel.length - 2].m : last.m;
        if (tones.indexOf(((last.m % 12) + 12) % 12) >= 0) return mel;
        var best = null; for (var m = prev - 7; m <= prev + 7; m++) if (tones.indexOf(((m % 12) + 12) % 12) >= 0 && (best === null || Math.abs(m - prev) < Math.abs(best - prev))) best = m;
        last.m = best; return mel;
      };
      var secs = {
        V: { deg: V, mel: endOn(shift(cdMelody(V, pc, '4/4'), -12), V) },
        C: { deg: C, mel: cdMelody(C, pc, '4/4') },
        B: { deg: B, mel: endOn(cdMelody(B, pc, '4/4'), B) },
        I: { deg: V, mel: [] },
        O: { deg: C, mel: [] } };
      Object.keys(secs).forEach(function (k) { secs[k].syms = secs[k].deg.map(symOf); });
      return { seed: seed >>> 0, key: key, pc: pc, style: style, tempo: tempo, form: form, secs: secs };
    } finally { Math.random = saved; }
  }
  PN._formGen = formGen;      // tests
  /* the events of a form song: a bar of clicks, then the sections (o.from, o.only: a section's index; o.melody: false — the chords only;
     o.factor: the speed) → {ev, at: [the seconds each section starts]} */
  function formEvents(fg, o) {
    o = o || {};
    var bpm = fg.tempo * (o.factor || 1), beat = 60 / bpm, barSec = 4 * beat, ev = [], at = [], t0 = 4 * beat;
    for (var c = 0; c < 4; c++) ev.push({ t: c * beat, perc: c ? 'click' : 'accent', vel: 0.6 });
    fg.form.forEach(function (sec, k) {
      if (o.only !== undefined && k !== o.only) return;
      if (o.from !== undefined && k < o.from) return;
      at[k] = t0;
      var S = fg.secs[sec], prog = S.syms.map(function (x) { return x + '*4'; }).join(' '), soft = sec === 'V' ? 0.85 : sec === 'I' || sec === 'O' ? 0.8 : 1;
      PN.bandEvents({ style: fg.style, prog: prog, keyPc: fg.pc, bpm: bpm, bars: 4, mute: sec === 'V' || sec === 'I' ? { snare: true } : {}, bass: 'near' }).forEach(function (e) {
        var c2 = {}; for (var kk in e) c2[kk] = e[kk]; c2.t = e.t + t0; if (c2.vel) c2.vel *= soft; c2.sec = k; ev.push(c2); });
      if (o.melody !== false) S.mel.forEach(function (x) { ev.push({ t: t0 + x.t * beat, m: x.m, d: x.d * beat * 0.9, vel: sec === 'C' ? 0.62 : 0.52, mel: 1, sec: k }); });
      t0 += 4 * barSec;
    });
    return { ev: ev, at: at, end: t0 };
  }
  PN._formEvents = formEvents;      // tests
  function initForm(box) {
    box.classList.add('pn-w'); box.innerHTML = '';
    var passId = str(box, 'pass', ''), part = box.getAttribute('data-part') || null, mark = box.getAttribute('data-mark') || '', rtOnly = box.hasAttribute('data-retest-only');
    var idx = [].indexOf.call(document.querySelectorAll('.pn-sheet'), box);
    var SKEY = 'pn-form-' + (location.pathname.split('/').pop() || 'p').replace(/\.html?$/, '') + '-' + (box.id || idx) + (part ? '-' + part : '');
    function load() { try { return JSON.parse(localStorage.getItem(SKEY) || 'null') || { seen: [] }; } catch (e) { return { seen: [] }; } }
    var st = load(); st.seen = st.seen || [];
    function save() { try { localStorage.setItem(SKEY, JSON.stringify(st)); } catch (e) { } }
    var fg = st.seed ? formGen(st.seed) : null;
    box.appendChild(el('div', 'pn-head', '▶ ' + (box.getAttribute('data-title') || '段落顺序听写（每次一首没听过的歌）')));
    box.appendChild(el('div', 'pn-note', '点“抽一首新歌”：书现场合成一首没听过的原创歌，每 4 小节一段，前奏、主歌、副歌、桥段、尾奏排成 4–7 段，先响一小节预备拍。边听边给每一段选名字（可以单放某一段、调慢、关掉旋律），选完点“交卷”，对答案。抽过的歌不会再抽到。'));
    var coldN = el('div', 'pn-note'); box.appendChild(coldN);
    var row = el('div', 'pn-row'), bNew = el('button', 'pn-btn', '▶ 抽一首新歌'), bPlay = el('button', 'pn-btn', '▶ 从头播放'), bStop = el('button', 'pn-btn', '■ 停止');
    var spd = el('select', 'pn-sel'); spd.innerHTML = '<option value="1">原速</option><option value="0.8">80% 速度</option>';
    var mel = el('label', 'pn-chk'); mel.innerHTML = '<input type="checkbox" checked> 旋律';
    [bNew, bPlay, bStop, spd, mel].forEach(function (x) { row.appendChild(x); }); box.appendChild(row);
    var list = el('div', 'pn-res'); box.appendChild(list);
    var row2 = el('div', 'pn-row'), bSub = el('button', 'pn-btn ok', '交卷'); row2.appendChild(bSub); box.appendChild(row2);
    var res = el('div', 'pn-res'); box.appendChild(res);
    function opts(extra) { var o = { factor: +spd.value, melody: mel.querySelector('input').checked }; for (var k in extra) o[k] = extra[k]; return o; }
    function play(extra) { if (!fg) return; st.played = 1; save(); playEvents(formEvents(fg, opts(extra)).ev); }
    bPlay.onclick = function () { play({}); };
    bStop.onclick = function () { MT.stopAll && MT.stopAll(); };
    function draw() {      // a seed not drawn before on this box
      var sd; do { sd = 1 + Math.floor(Math.random() * 2147483646); } while (st.seen.indexOf(sd) >= 0);
      st.seen.push(sd); if (st.seen.length > 2000) st.seen = st.seen.slice(-2000);
      return sd;
    }
    bNew.onclick = function () {
      var swap = !!(fg && !st.res && st.played && passId && PN.records);
      if (swap && !window.confirm('这一首已经听过了，还没交卷：现在换，这一遍记一次没合格（听过题再换，等于挑题）。换吗？')) return;
      if (swap) PN.records.attempt(passId, false, { swap: 1 }, { part: part, retest: rtOnly, warms: mark });
      MT.stopAll && MT.stopAll();
      st.seed = draw(); st.sel = []; st.res = null; st.played = 0; st.swapped = swap ? 1 : 0; fg = formGen(st.seed); save(); paint();
    };
    bSub.onclick = function () {
      if (!fg || st.res) return;
      var sel = st.sel || [], empty = fg.form.filter(function (x, k) { return !sel[k]; }).length;
      if (empty && !window.confirm('还有 ' + empty + ' 段没选，没选的算错。交卷？')) return;
      MT.stopAll && MT.stopAll();
      var right = fg.form.filter(function (x, k) { return sel[k] === x; }).length, ok = right === fg.form.length;
      st.res = { right: right, n: fg.form.length, ok: ok };
      if (passId && PN.records) PN.records.attempt(passId, ok, { secs: fg.form.length, right: right }, { part: part, retest: rtOnly, warms: mark });
      else if (mark && PN.records && PN.records.markList) PN.records.markList(mark);
      save(); paint();
    };
    function paint() {
      coldN.textContent = passId && PN.records && PN.records.coldNote && !st.res ? PN.records.coldNote(passId, part) : '';
      bNew.textContent = !fg ? '▶ 抽一首新歌' : st.res ? '▶ 下一首（新歌）' : '↻ 换一首';
      [bPlay, bStop, spd, mel].forEach(function (x) { x.style.display = fg ? '' : 'none'; });
      bSub.style.display = fg && !st.res ? '' : 'none';
      list.innerHTML = ''; res.innerHTML = '';
      if (!fg) return;
      list.appendChild(el('div', 'pn-note', '一共 ' + fg.form.length + ' 段（' + fg.form.length * 4 + ' 小节，♩=' + fg.tempo + '）：'));
      var tb = el('table', 'tbl'), sel = st.sel = st.sel || [];
      fg.form.forEach(function (x, k) {
        var tr = el('tr'), c1 = el('td', '', '第 ' + (k + 1) + ' 段（第 ' + (k * 4 + 1) + '–' + (k * 4 + 4) + ' 小节）'), c2 = el('td'), c3 = el('td');
        var s1 = el('select', 'pn-sel'); s1.innerHTML = '<option value="">—</option>' + ['I', 'V', 'C', 'B', 'O'].map(function (q) { return '<option value="' + q + '">' + FORM_NAME[q] + '</option>'; }).join('');
        s1.value = sel[k] || ''; s1.disabled = !!st.res; s1.onchange = function () { sel[k] = s1.value; save(); };
        c2.appendChild(s1);
        var bp = el('button', 'pn-btn sm', '▶ 这一段'); bp.onclick = function () { play({ only: k }); }; c3.appendChild(bp);
        if (st.res) { var good = sel[k] === x; c3.appendChild(el('span', good ? 'pass' : 'fail', good ? ' ✓' : ' ✗ 是' + FORM_NAME[x])); }
        tr.appendChild(c1); tr.appendChild(c2); tr.appendChild(c3); tb.appendChild(tr);
      });
      list.appendChild(tb);
      if (st.res) {
        res.appendChild(el('div', 'pn-verdict ' + (st.res.ok ? 'pass' : 'fail'), st.res.ok ? '全对：合格' : '对了 ' + st.res.right + ' / ' + st.res.n + ' 段：这一首没有全对'));
        var used = {}; fg.form.forEach(function (x) { used[x] = 1; });
        res.appendChild(el('div', 'pn-note', '段落顺序：' + fg.form.map(function (x) { return FORM_NAME[x]; }).join(' → ') + '（每段 4 小节，一共 ' + fg.form.length * 4 + ' 小节；' + (KEYZH[fg.key] || fg.key) + ' 大调）。' +
          ['I', 'V', 'C', 'B', 'O'].filter(function (x) { return used[x]; }).map(function (x) {
            var S = fg.secs[x], ch = S.syms.map(function (y) { return symZh(y); }).join(' ');
            return FORM_NAME[x] + (x === 'I' ? '只有乐队、没有旋律（和弦和主歌一样：' + ch + '）' : x === 'O' ? '只有乐队，和弦 ' + ch + '，最后一个和弦停住' : x === 'V' ? '旋律在低音区，乐队没有军鼓，和弦 ' + ch : x === 'C' ? '旋律高一个八度，乐队最满，出现得最多，和弦 ' + ch : '只出现一次，和弦 ' + ch + '，停在 ' + symZh(S.syms[3]) + ' 上，接回副歌');
          }).join('；') + '。'));
        if (passId && PN.records) PN.records.resultBar(res, passId, st.res.ok, { noFlip: true });
      }
    }
    box._form = function () { return fg; }; box._st = function () { return st; };      // tests
    paint();
  }
  PN.register('.pn-sheet', function (box) {
    if (box.getAttribute('data-gen') === 'form') return initForm(box);      // 7x E234
    box.classList.add('pn-w'); box.innerHTML = '';
    var passId = str(box, 'pass', ''), part = box.getAttribute('data-part') || null, mark = box.getAttribute('data-mark') || '', rtOnly = box.hasAttribute('data-retest-only');      // E128
    var mins = num(box, 'time', 0), lim = mins * 60000, cacc = num(box, 'cacc', 0.8), ttol = num(box, 'ttol', 0.1);
    // 第 6 批 E124: data-need="outkey" — the chords outside the key (副属、借用、小调的 V) at least half right; E119: "meter" — the meter
    // must be right on a sheet with a written answer too (data-gen="song" always needs it)
    var needT = (box.getAttribute('data-need') || '').split(/\s+/), needOut = needT.indexOf('outkey') >= 0, needMet = needT.indexOf('meter') >= 0;
    var ans = null, araw = box.getAttribute('data-answer') || '';
    if (araw) {
      ans = { sec: {} };
      araw.split(/[;；]/).forEach(function (kv) {
        var m = /^\s*([A-Za-z]+)\s*=\s*(.*?)\s*$/.exec(kv); if (!m) return;
        var k = m[1], v = m[2];
        if (k === 'key') ans.key = shKey(v), ans.keyTxt = v; else if (k === 'meter') ans.meter = v; else if (k === 'tempo') ans.tempo = +v; else if (k === 'form') ans.form = shForm(v);
        else if (SH_SEC[k]) ans.sec[k] = v;
      });
      Object.keys(ans.sec).forEach(function (k) { ans.sec[k] = { txt: ans.sec[k], ch: shChords(ans.sec[k], ans.key) }; });
      if (needMet && ans.meter) ans.needMeter = true;      // E119
    }
    var idx = [].indexOf.call(document.querySelectorAll('.pn-sheet'), box);
    var SKEY = 'pn-sheet-' + (location.pathname.split('/').pop() || 'p').replace(/\.html?$/, '') + '-' + (box.id || idx) + (part ? '-' + part : '') + '-v1';      // one sheet = one song: by page and id (several sheets may record the same pass item)
    function today() { return PN.records && PN.records.today ? PN.records.today(new Date()) : new Date().toISOString().slice(0, 10); }
    function fresh() { return { f: {}, acc: 0, run: null, res: null, subDay: null }; }
    var st = (function () { try { return JSON.parse(localStorage.getItem(SKEY) || 'null') || fresh(); } catch (e) { return fresh(); } })();
    function save() { try { localStorage.setItem(SKEY, JSON.stringify(st)); } catch (e) { } }
    function used() { return (st.acc || 0) + (st.run ? Date.now() - st.run : 0); }
    /* 第 5 批 E31: data-gen="song" — the sheet draws one of the book's original songs (songGen) when its clock starts; the answer is
       that song (调、拍号、速度、主歌 8 副歌 8 的和弦), shown after 交卷; the meter must be right too (6/8 和 12/8 写哪一个都算对). A song
       once drawn on this device is not drawn again (its seed kept: pn-sheet-songs-…); “换一首新歌” after 交卷 = a new song, recorded
       on its first submission. */
    var genSong = box.getAttribute('data-gen') === 'song', SEEN = 'pn-sheet-songs-' + SKEY, song = null;
    /* 第 6 批之后 E126 (毕业 C、30 天复测 C): data-ear="5" — after 交卷 a second step: the chorus melody of the song (its mels.C) played
       back by ear, right hand single notes, no metronome (an analyzer of pitch mode without data-bpm: by order of the notes, the
       pitches; hit >= data-eacc (0.85) and at most 1.25 × the notes played), within data-ear minutes from 交卷 (no pause; the clock
       stops at its “● 开始”), one take. The song is recorded once both steps are done: passed = the sheet's verdict and the melody;
       “疼痛，停下（这一首作废）” voids the song in either step; the result table has both. */
    var earMin = genSong ? num(box, 'ear', 0) : 0, eacc = num(box, 'eacc', 0.85);
    function earPending() { return !!(earMin && st.ear && !st.ear.done); }
    function ansFromSong(sg) {
      var a = { sec: {}, needMeter: true, key: shKey(sg.key), keyTxt: sg.minor ? sg.key.charAt(0).toLowerCase() + ' 小调' : (KEYZH[sg.key] || sg.key) + ' 大调', meter: sg.meter, tempo: sg.tempo, form: [{ s: 'V', n: 8 }, { s: 'C', n: 8 }] };
      ['V', 'C'].forEach(function (k) { var txt = sg.syms[k].map(function (bb) { return bb.join(' '); }).join(' | ').replace(/([A-G])b/g, '$1♭').replace(/#/g, '♯'); a.sec[k] = { txt: txt, ch: shChords(txt, a.key) }; });
      return a;
    }
    function drawSong() {
      var seen = []; try { seen = JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch (e) { }
      var seed; do { seed = Math.floor(Math.random() * 4294967296) >>> 0; } while (seen.indexOf(seed) >= 0);
      seen.push(seed); try { localStorage.setItem(SEEN, JSON.stringify(seen.slice(-500))); } catch (e) { }
      return seed;
    }
    if (genSong && st.song) { song = songGen(st.song); ans = ansFromSong(song); }
    function mmss(ms) { var s0 = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s0 / 60) + ':' + ('0' + s0 % 60).slice(-2); }
    box.appendChild(el('div', 'pn-head', '▶ ' + (box.getAttribute('data-title') || (ans || genSong ? (genSong ? '整首扒歌（本书原创的歌）' : '扒歌答题卡') : '扒歌工作表')) + (mins ? '（' + mins + ' 分钟）' : '')));
    if (genSong) box.appendChild(el('div', 'pn-note', '点“抽一首新歌”开始计时：书现场合成一首没听过的原创歌（主歌 8 小节、副歌 8 小节；鼓、贝斯、钢琴和弦加一条旋律）。在下面写出调、拍号、速度（6/8、12/8 写附点四分的速度）、段落图（写“主歌 8，副歌 8”）和两段的和弦；调、拍号都对，和弦对 ≥ ' + Math.round(cacc * 100) + '% 才合格（每个位置只写你定下的一个：多写、漏写都算错一个）' + (needOut ? '；副属、借用、小调的 V 这些调外的和弦，至少要对一半' : '') + '。交卷以后才显示答案。' +
      (earMin ? '交卷以后接着第二步：凭耳朵弹出副歌的旋律（' + earMin + ' 分钟），两步都合格，这一首才合格。' : '')));
    box.appendChild(el('div', 'pn-note', genSong ? '' : ans ? '边听边填：调、拍号、速度、段落和每一段的和弦（和弦名或数字都行；每小节用 | 隔开）。填的东西存在这台设备上，可以打印。填好点“交卷”：调' + (ans.needMeter ? '和拍号' : '') + '要对，和弦按段、按位置比根音和大小（七和弦、挂留按三和弦算，斜杠后面的低音不算；多写、漏写都算错一个），对 ≥ ' + Math.round(cacc * 100) + '% 才合格' + (needOut ? '；副属、借用、小调的 V 这些调外的和弦，至少要对一半' : '') + (mins ? '；要在 ' + mins + ' 分钟以内' : '') + '。' :
      '边听边填，填的东西存在这台设备上，可以打印。和弦写和弦名或数字（数字照上面写的调算），每小节用 | 隔开。'));
    var clockRow = el('div', 'pn-row'), clockTxt = el('span', 'pn-note pn-charttime'), bClock = el('button', 'pn-btn sm', '');
    if (mins || genSong) { clockRow.appendChild(clockTxt); clockRow.appendChild(bClock); box.appendChild(clockRow); }
    var playRow = el('div', 'pn-row');
    if (genSong) {
      [['▶ 从头放', 'all', 1], ['▶ 主歌', 'V', 1], ['▶ 副歌', 'C', 1], ['▶ 慢放（× 0.8）', 'all', 0.8]].forEach(function (b0) { var bt = el('button', 'pn-btn', b0[0]); bt.onclick = function () { if (song) playEvents(songEvents(song, b0[1], b0[2])); }; playRow.appendChild(bt); });
      var bSt = el('button', 'pn-btn', '■ 停'); bSt.onclick = function () { if (MT.stopAll) MT.stopAll(); }; playRow.appendChild(bSt);
      box.appendChild(playRow);
    }
    var form = el('div', 'pn-sheetform'); box.appendChild(form);
    function field(lab, key, kind, ph) {
      var r = el('div', 'pn-srow'); r.style.margin = '6px 0';
      r.appendChild(el('span', 'pn-note', lab + '：'));
      var inp = kind === 'area' ? document.createElement('textarea') : document.createElement('input');
      if (kind === 'area') { inp.rows = 2; inp.style.width = '100%'; } else { inp.type = 'text'; inp.style.width = kind === 'short' ? '7em' : '24em'; }
      inp.placeholder = ph || ''; inp.value = st.f[key] || ''; inp.setAttribute('data-f', key);
      inp.oninput = function () { st.f[key] = inp.value; save(); if (key === 'form') drawSecs(); };
      r.appendChild(inp); form.appendChild(r); return inp;
    }
    field('调', 'key', 'short', 'G 或 Em');
    field('拍号', 'meter', 'short', '4/4');
    field('速度 ♩=', 'tempo', 'short', '92');
    field('段落图', 'form', 'line', '前奏 4，主歌 8，副歌 8，主歌 8，副歌 8，尾声 4');
    var secWrap = el('div'); form.appendChild(secWrap);
    function drawSecs() {
      secWrap.innerHTML = '';
      var f = shForm(st.f.form), seen = {};
      if (f.length) secWrap.appendChild(el('div', 'pn-note', '认出的段落：' + f.map(function (x) { return SH_SEC[x.s] + ' ' + x.n; }).join(' · ')));
      f.forEach(function (x) {
        if (seen[x.s]) return; seen[x.s] = 1;
        var r = el('div', 'pn-srow'); r.style.margin = '4px 0';
        r.appendChild(el('span', 'pn-note', SH_SEC[x.s] + '的和弦（' + x.n + ' 小节）：'));
        var ta = document.createElement('textarea'); ta.rows = 2; ta.style.width = '100%'; ta.placeholder = 'G D | Em C | …（一小节两个和弦写在一起；数字也行：1 5 | 6m 4）';
        ta.value = st.f['ch-' + x.s] || ''; ta.oninput = function () { st.f['ch-' + x.s] = ta.value; save(); };
        r.appendChild(ta); secWrap.appendChild(r);
      });
    }
    field('低音', 'bass', 'area', '主歌低音 G F♯ E C …');
    field('不确定的地方', 'doubt', 'area', '第几段、第几小节，听不清的是什么');
    var row = el('div', 'pn-row'), bSub = el('button', 'pn-btn ok', '交卷'), bPrint = el('button', 'pn-btn', '打印'), bClear = el('button', 'pn-btn sm', '清空，重新开始'), bNew = el('button', 'pn-btn', '换一首新歌');
    // 第 6 批 E123 (第 68 课审稿存疑 A): a pain stop voids this song — not recorded (the day gives no result), the next draw is a new song
    // (01 §5 第三档、毕业 B C: “那一道不算、换新题”); the song stays among those drawn
    var bPain = el('button', 'pn-btn', '疼痛，停下（这一首作废）');
    if (ans || genSong) row.appendChild(bSub); if (genSong) { row.appendChild(bNew); row.appendChild(bPain); } row.appendChild(bPrint); row.appendChild(bClear); box.appendChild(row);
    bPain.onclick = function () {
      if (!song || (st.res && !earPending()) || !window.confirm('疼痛，停下？这一首作废，不记成绩；下一次抽一首新歌。')) return;
      if (passId && PN.records) PN.records.attempt(passId, false, null, { pain: true, part: part, retest: rtOnly, warms: mark });
      if (MT.stopAll) MT.stopAll();
      if (earAna && earAna._abort) earAna._abort();      // E126: a take of the melody in progress
      st = fresh(); st.voided = today(); save(); box.innerHTML = ''; box.removeAttribute('data-pn-init'); if (PN.initAll) PN.initAll(box.parentNode);
    };
    if (genSong && !song && st.voided === today()) box.insertBefore(el('div', 'pn-warn', '上一首作废了（疼痛停下，不记成绩）。先照疼痛规则歇着；下一次点“抽一首新歌”，换一首没听过的。'), row);
    bNew.onclick = function () { st = fresh(); save(); box.innerHTML = ''; box.removeAttribute('data-pn-init'); if (PN.initAll) PN.initAll(box.parentNode); };      // E31: the next song (drawn when its clock starts)
    var res = el('div', 'pn-res'); box.appendChild(res);
    var earBox = el('div', 'pn-res'); earBox.style.display = 'none'; box.appendChild(earBox);      // E126: the second step
    var earAna = null, earTick = null;
    var tick = null;
    function paintClock() {
      if (genSong) { var ep = earPending(); playRow.style.display = song && (st.run || st.res) && !ep ? '' : 'none'; bSub.style.display = song && !st.res ? '' : 'none'; bNew.style.display = st.res && !ep ? '' : 'none'; bPain.style.display = song && (!st.res || ep) ? '' : 'none'; bClear.style.display = ep ? 'none' : ''; }      // E126: not during the second step
      if (!mins && !genSong) return;
      var u = st.res ? st.res.ms : used();
      clockTxt.textContent = genSong && !song ? '' : st.res ? '用了 ' + mmss(u) + (!mins ? '' : u <= lim ? '，在 ' + mins + ' 分钟以内 ✓' : '，超过了 ' + mins + ' 分钟') : '计时 ' + mmss(u) + (mins ? ' / ' + mins + ':00' + (u > lim ? '（已经超时）' : '') : '') + (st.run ? '' : '（暂停中）');
      bClock.style.display = st.res ? 'none' : '';
      bClock.textContent = genSong && !song ? '▶ 抽一首新歌，开始计时' : st.run ? '‖ 暂停' : (st.acc ? '▶ 继续' : '▶ 开始计时');
      form.style.display = !st.res && !st.run ? 'none' : '';      // before the clock starts and while paused the sheet is put away (the time does not count)
      if (st.run && !tick) tick = setInterval(function () { if (!document.body.contains(box)) { clearInterval(tick); tick = null; return; } paintClock(); }, 1000);
      if (!st.run && tick) { clearInterval(tick); tick = null; }
    }
    bClock.onclick = function () {
      if (st.res) return;
      if (genSong && !song) { st.song = drawSong(); st.subDay = null; st.voided = null; song = songGen(st.song); ans = ansFromSong(song); st.run = Date.now(); st.acc = 0; save(); paintClock(); setTimeout(function () { playEvents(songEvents(song, 'all', 1)); }, 150); return; }
      if (st.run) { st.acc = used(); st.run = null; } else st.run = Date.now(); save(); paintClock();
    };
    function verdict() {
      var r = { ms: used(), rows: [] }, lk = shKey(st.f.key);
      r.keyOk = !!(lk && ans.key && lk.pc === ans.key.pc && lk.minor === ans.key.minor);
      r.rows.push(['调', st.f.key || '（没写）', ans.keyTxt || '', r.keyOk]);
      if (ans.meter) {
        var wm = (st.f.meter || '').replace(/\s/g, ''), mOk = wm === ans.meter.replace(/\s/g, '') || (!!ans.needMeter && /^(6|12)\/8$/.test(wm) && /^(6|12)\/8$/.test(ans.meter));      // E31: 6/8 = 12/8
        r.meterOk = mOk; r.rows.push(['拍号', st.f.meter || '（没写）', ans.meter + (ans.needMeter && /\/8$/.test(ans.meter) ? '（6/8、12/8 都算对）' : ''), mOk]);
      }
      if (ans.tempo) { var tv = parseFloat(String(st.f.tempo || '').replace(/[^\d.]/g, '')); r.tempoOk = isFinite(tv) && Math.abs(tv - ans.tempo) <= ans.tempo * ttol + 1e-9; r.rows.push(['速度 ♩=', st.f.tempo || '（没写）', ans.tempo + '（±' + Math.round(ttol * 100) + '%）', r.tempoOk]); }
      if (ans.form) { var lf = shForm(st.f.form), fOk = lf.length === ans.form.length && lf.every(function (x, i) { return x.s === ans.form[i].s && x.n === ans.form[i].n; }); r.rows.push(['段落图', lf.map(function (x) { return SH_SEC[x.s] + ' ' + x.n; }).join(' · ') || '（没写）', ans.form.map(function (x) { return SH_SEC[x.s] + ' ' + x.n; }).join(' · '), fOk]); }
      // 第 6 批 E120 (第 68 课审稿必改 1): a chord written more costs one as one written less — each section's count is the larger of
      // the answer's and yours (two candidates in every place were 100 %)
      var hit = 0, tot = 0, sc0 = ans.key ? (ans.key.minor ? ans.key.pc + 3 : ans.key.pc) : 0, scale = MAJ.map(function (x) { return (sc0 + x) % 12; });
      var TRI = { maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8] };
      function outKey(c) { return TRI[c.cls].some(function (x) { return scale.indexOf((c.root + x) % 12) < 0; }); }      // E124: a note outside the key
      r.outN = 0; r.outRight = 0;
      Object.keys(ans.sec).forEach(function (k) {
        var A = ans.sec[k].ch, mine = shChords(st.f['ch-' + k], lk), m = shLcs(mine, A), den = Math.max(A.length, mine.length);
        hit += m.n; tot += den;
        A.forEach(function (c, j) { if (outKey(c)) { r.outN++; if (m.hit.indexOf(j) >= 0) r.outRight++; } });
        var miss = A.map(function (c, j) { return m.hit.indexOf(j) < 0 ? '第 ' + (j + 1) + ' 个（' + symZh(c.name) + '）' : null; }).filter(Boolean);
        r.rows.push([SH_SEC[k] + '的和弦', (st.f['ch-' + k] || '（没写）') + (miss.length ? '　没对上的：' + miss.join('、') : ''), symZh(ans.sec[k].txt) + '（对 ' + m.n + ' / ' + den + (mine.length > A.length ? '，多写了 ' + (mine.length - A.length) + ' 个' : '') + '）', m.n === A.length && mine.length <= A.length]);
      });
      r.outMiss = needOut && r.outN > 0 && r.outRight * 2 < r.outN;
      if (needOut && r.outN) r.rows.push(['调外的和弦（副属、借用、小调的 V）', '对了 ' + r.outRight + ' 个', r.outN + ' 个，至少要对一半', !r.outMiss]);
      r.cacc = tot ? hit / tot : 1; r.hit = hit; r.tot = tot;
      r.timeOk = !mins || r.ms <= lim;
      r.ok = r.keyOk && r.cacc >= cacc - 1e-9 && r.timeOk && (!ans.needMeter || !!r.meterOk) && !r.outMiss;
      return r;
    }
    function paintRes() {
      res.innerHTML = ''; res.style.display = st.res ? '' : 'none'; if (!st.res) return;
      var r = st.res, E = earMin && st.ear ? st.ear : null, tk = E && E.done ? E.take : null, rows = r.rows;
      var sheetTxt = '调' + (r.keyOk ? '对' : '不对') + (ans && ans.needMeter ? '，拍号' + (r.meterOk ? '对' : '不对') : '') + '，和弦对了 ' + r.hit + ' / ' + r.tot + '（' + Math.round(r.cacc * 100) + '%，标准 ≥ ' + Math.round(cacc * 100) + '%）' + (r.outMiss ? '，调外的和弦只对了 ' + r.outRight + ' / ' + r.outN + '（要至少对一半），这一首不算' : '') + (mins ? (r.timeOk ? '，在时限以内' : '，超时') : '');
      if (!E) res.appendChild(el('div', 'pn-verdict ' + (r.ok ? 'pass' : 'fail'), (r.ok ? '合格' : '没有合格') + '：' + sheetTxt));
      else {      // E126: the melody step with it
        var hitN = tk && !tk.none ? Math.round((tk.hit || 0) * tk.n) : 0, okAll = !!(tk && r.ok && tk.ok);
        var mTxt = !tk ? '' : tk.none ? '，副歌旋律没有弹' : '，副歌旋律对了 ' + hitN + ' / ' + tk.n + ' 个音（' + Math.round((tk.hit || 0) * 100) + '%，标准 ≥ ' + Math.round(eacc * 100) + '%）' + (tk.count > tk.lim ? '，弹的音太多（' + tk.count + ' 个，最多 ' + tk.lim + ' 个）' : '') + (tk.late ? '，超过 ' + earMin + ' 分钟才开始弹' : '');
        res.appendChild(tk ? el('div', 'pn-verdict ' + (okAll ? 'pass' : 'fail'), (okAll ? '合格' : '没有合格') + '：' + sheetTxt + mTxt)
          : el('div', 'pn-verdict', '第一步交卷了：' + sheetTxt + '。接着做下面的第二步（凭耳朵弹副歌旋律），两步都做完才算这一首。'));
        rows = rows.concat([['凭耳朵弹副歌旋律', !tk ? '还没弹' : tk.none ? '没有弹' : '音高对了 ' + hitN + ' / ' + tk.n + '，弹了 ' + tk.count + ' 个音，' + mmss(tk.ms) + ' 开始弹', '对 ≥ ' + Math.round(eacc * 100) + '%，弹的音 ≤ ' + (tk ? tk.lim : Math.floor(song.mels.C.length * 1.25 + 1e-9)) + ' 个，' + earMin + ' 分钟以内开始弹', tk ? !!tk.ok : null]]);
      }
      var tb = '<table><tr><th>项目</th><th>你写的</th><th>答案</th><th></th></tr>' + rows.map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + String(x[1]).replace(/</g, '&lt;') + '</td><td>' + x[2] + '</td><td class="' + (x[3] === null ? '' : x[3] ? 'pass' : 'fail') + '">' + (x[3] === null ? '—' : x[3] ? '✓' : '✗') + '</td></tr>'; }).join('') + '</table>';
      res.appendChild(el('div', '', tb));
      if (r.note) res.appendChild(el('div', 'pn-note', r.note));
    }
    bSub.onclick = function () {
      if (!ans || st.res) return;
      if (st.run) { st.acc = used(); st.run = null; }
      var r = verdict(), first = !st.subDay;      // one sheet (one song) is recorded once: after that its answer has been seen
      if (earMin && song) {      // E126: the melody step next; the song is recorded when it is over
        if (passId && !first) r.note = '这一份 ' + st.subDay + ' 已经交过（看过答案）：这一遍只算练习，不记。';
        if (!passId && mark && PN.records && PN.records.markList) PN.records.markList(mark);
        st.res = r; st.subDay = today(); st.ear = { run: Date.now(), press: null, take: null, done: false, first: first };
        save(); paintClock(); paintRes(); paintEar(); bSub.style.display = 'none'; return;
      }
      if (passId && PN.records && first) { PN.records.attempt(passId, r.ok, { key: r.keyOk ? 1 : 0, cacc: Math.round(r.cacc * 100) / 100, tempo: r.tempoOk === undefined ? undefined : (r.tempoOk ? 1 : 0), ms: Math.round(r.ms / 1000) }, { part: part, retest: rtOnly, warms: mark }); r.note = '已记入练习记录（' + (r.ok ? '合格' : '没合格') + '）。'; }
      else if (passId) r.note = '这一份 ' + st.subDay + ' 已经交过（看过答案）：这一遍只算练习，不记。';
      if (!passId && mark && PN.records && PN.records.markList) PN.records.markList(mark);
      st.res = r; st.subDay = today(); save(); paintClock(); paintRes(); bSub.style.display = 'none';
    };
    // ---- E126: the second step (凭耳朵弹副歌旋律)
    function earUsed() { return st.ear ? Math.max(0, Date.now() - st.ear.run) : 0; }
    function earNotes() { var rel = SONG_MINOR[song.key] || song.key, pref = /b|F/.test(rel) ? 'flat' : 'sharp'; return song.mels.C.map(function (x) { return MT.name(MT.fromMidi(x.m, pref), 'ascii'); }); }
    function paintEarClock() {
      var ck = earBox._ck; if (!ck || !st.ear) return;
      var recNow = !!(earAna && earAna.querySelector('.pn-btn.big.rec')), u = recNow && st.ear.press !== null ? st.ear.press : earUsed();
      ck.textContent = (recNow ? '计时停在 ' : '计时 ') + mmss(u) + ' / ' + earMin + ':00' + (u > earMin * 60000 ? '（已经超时）' : '') + (recNow ? '（正在录）' : '');
    }
    function earDone(tk) {
      var r = st.res; st.ear.take = tk; st.ear.done = true;
      var okAll = !!(r.ok && tk.ok);
      if (passId && PN.records && st.ear.first) {
        PN.records.attempt(passId, okAll, { key: r.keyOk ? 1 : 0, cacc: Math.round(r.cacc * 100) / 100, tempo: r.tempoOk === undefined ? undefined : (r.tempoOk ? 1 : 0), ms: Math.round(r.ms / 1000),
          ear: tk.none ? 0 : Math.round((tk.hit || 0) * 100) / 100, ems: Math.round(tk.ms / 1000) }, { part: part, retest: rtOnly, warms: mark });
        r.note = '已记入练习记录（' + (okAll ? '合格' : '没合格') + '）。';
      }
      if (MT.stopAll) MT.stopAll();
      save(); paintClock(); paintRes(); paintEar();
    }
    function paintEar() {
      if (!earMin) return;
      if (!earPending()) { earBox.innerHTML = ''; earBox.style.display = 'none'; earAna = null; earBox._ck = null; if (earTick) { clearInterval(earTick); earTick = null; } return; }
      earBox.style.display = '';
      if (!earAna) {      // the step's controls (again after a reload: the clock goes on from 交卷)
        var ex = earNotes(), cLim = Math.floor(ex.length * 1.25 + 1e-9);
        earBox.innerHTML = '';
        earBox.appendChild(el('div', 'pn-head', '▶ 第二步：凭耳朵弹副歌旋律（' + earMin + ' 分钟）'));
        earBox.appendChild(el('div', 'pn-note', '计时从交卷算起，' + earMin + ' 分钟，不能暂停；点“● 开始”的那一下计时就停。先听：“▶ 只放副歌”可以放好几遍，在琴上把旋律找出来；找好了点下面的“● 开始”，右手单音把副歌的旋律从头弹到尾（不跟节拍器，快慢随你），弹完点“■ 停止”。只录一遍。按先后比音高（整段低一个八度或高一个八度弹也算）：' + ex.length + ' 个音要对 ≥ ' + Math.round(eacc * 100) + '%，弹的音不超过 ' + cLim + ' 个（找音、重弹的也算在里面）；超过 ' + earMin + ' 分钟才开始弹的不算对。连 MIDI 时按键判，只有麦克风时听音高（测的这一遍不唱、不出声）。'));
        var r1 = el('div', 'pn-row'), bC = el('button', 'pn-btn', '▶ 只放副歌'), bS = el('button', 'pn-btn', '■ 停'), ck = el('span', 'pn-note pn-charttime'), bQ = el('button', 'pn-btn sm', '不弹了（这一步记没合格）');
        bC.onclick = function () { if (song && !(earAna && earAna.querySelector('.pn-btn.big.rec'))) playEvents(songEvents(song, 'C', 1)); };      // not while recording
        bS.onclick = function () { if (MT.stopAll) MT.stopAll(); };
        bQ.onclick = function () { if (!earPending() || !window.confirm('不弹副歌旋律了？这一步记没合格，这一首也就没合格。')) return; if (earAna && earAna._abort) earAna._abort(); earDone({ none: true, ok: false, ms: earUsed(), n: ex.length, lim: cLim, count: 0 }); };
        r1.appendChild(bC); r1.appendChild(bS); r1.appendChild(ck); r1.appendChild(bQ); earBox.appendChild(r1); earBox._ck = ck;
        var a0 = el('div', 'pn-rec');
        a0.setAttribute('data-mode', 'pitch'); a0.setAttribute('data-expect', ex.join(' ')); a0.setAttribute('data-thresh', 'hit>=' + eacc + ' count<=' + cLim); a0.setAttribute('data-label', '副歌旋律（右手单音）');
        a0.setAttribute('data-oct', '1');      // 7l E172: the whole chorus an octave below or above counts
        a0._onTake = function (rs) {
          if (!earPending() || earAna !== a0) return;
          var mt = rs.metrics || {}, g2 = a0.querySelector('.pn-btn.big'); if (g2) g2.style.display = 'none';      // one take
          var ms = st.ear.press !== null && st.ear.press !== undefined ? st.ear.press : earUsed(), late = ms > earMin * 60000 + 1e-9;
          earDone({ hit: typeof mt.hit === 'number' ? mt.hit : 0, count: mt.count || 0, n: ex.length, lim: cLim, ms: ms, late: late, ok: !!rs.ok && !late });
        };
        earAna = a0; earBox.appendChild(a0); if (PN.initAll) PN.initAll(earBox);
        var go = a0.querySelector('.pn-btn.big');
        if (go) go.addEventListener('click', function () { if (earPending() && earAna === a0 && /开始/.test(go.textContent)) { st.ear.press = earUsed(); save(); paintEarClock(); } });
      }
      paintEarClock();
      if (!earTick) earTick = setInterval(function () { if (!document.body.contains(box) || !earPending()) { clearInterval(earTick); earTick = null; return; } paintEarClock(); }, 1000);
    }
    bPrint.onclick = function () { try { window.print(); } catch (e) { } };
    // 7l E165 (R2-乙必改 3): 清空 clears the boxes only — the song keeps the time it has used (the clock goes on if it was going);
    // before, the clock started again from 0 (第 68 课: 25 minutes, then 清空, recorded as 0 seconds and passed)
    bClear.onclick = function () { var sd = st.subDay, sg = st.song, u = used(), on = !!st.run; st = fresh(); st.subDay = sd; if (sg) st.song = sg; st.acc = u; st.run = on ? Date.now() : null; save(); box.innerHTML = ''; box.removeAttribute('data-pn-init'); if (PN.initAll) PN.initAll(box.parentNode); };      // the same song (E31) stays
    drawSecs(); paintClock(); paintRes(); paintEar(); if (st.res) bSub.style.display = 'none';
    box._sheet = { st: function () { return st; }, verdict: verdict, ans: ans, ansNow: function () { return ans; }, song: function () { return song; }, earAna: function () { return earAna; } };      // tests
  });
})();
