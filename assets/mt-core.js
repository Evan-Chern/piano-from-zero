/* mt-core.js — music theory + Web Audio engine for 《零基础乐理》.
 * Exposes window.MT:
 *   MT.parse('♯F4') -> {L:'F', a:1, o:4}     MT.midi(n)  MT.freq(midi)  MT.name(n, style)
 *   MT.interval(n1, n2) -> {num, q, semis, simple, zh, en}
 *   MT.transpose(n, 'M3', up)  MT.scale(tonic, kind)  MT.chord(root, kind, inv)  MT.keySig(tonic, mode)
 *   MT.diatonic(tonic, kind)   MT.toABC(n)  MT.seqParse('C4 D4*2 [C4 E4 G4]')
 *   MT.audio.* (lazy AudioContext), MT.play(events, opts) -> handle {stop()}
 * Mirrors scripts/theory.py (same algorithms) — keep them in sync.
 */
(function () {
  'use strict';
  var MT = window.MT = window.MT || {};
  var LETTERS = 'CDEFGAB';
  var NAT = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var ACC_SYM = { '-2': '𝄫', '-1': '♭', '0': '', '1': '♯', '2': '𝄪' };
  var ACC_ASCII = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': 'x' };
  var ACC_ZH = { '-2': '重降', '-1': '降', '0': '', '1': '升', '2': '重升' };
  MT.LETTERS = LETTERS; MT.NAT = NAT;
  MT.SOLFEGE = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'];

  // ------------------------------------------------------------ notes
  function accValue(s) {
    var v = 0, rest = s, toks = [['𝄪', 2], ['𝄫', -2], ['##', 2], ['bb', -2], ['x', 2],
      ['♯', 1], ['♭', -1], ['#', 1], ['b', -1], ['♮', 0], ['n', 0]];
    while (rest.length) {
      var hit = false;
      for (var i = 0; i < toks.length; i++) {
        if (rest.indexOf(toks[i][0]) === 0) { v += toks[i][1]; rest = rest.slice(toks[i][0].length); hit = true; break; }
      }
      if (!hit) throw new Error('bad accidental ' + s);
    }
    return v;
  }
  var NOTE_RE = /^((?:𝄪|𝄫|[#b♯♭♮xn])*)([A-Ga-g])((?:𝄪|𝄫|[#b♯♭♮xn])*)(-?\d+)?$/;
  MT.parse = function (s, defOct) {
    if (typeof s === 'object') return s;
    s = String(s).trim();
    var m = NOTE_RE.exec(s);
    if (!m) throw new Error('cannot parse note "' + s + '"');
    if (m[1] && m[3]) throw new Error('accidental on both sides: ' + s);
    return { L: m[2].toUpperCase(), a: accValue(m[1] || m[3] || ''), o: m[4] !== undefined ? parseInt(m[4], 10) : (defOct === undefined ? 4 : defOct) };
  };
  MT.note = function (L, a, o) { return { L: L, a: a || 0, o: o === undefined ? 4 : o }; };
  MT.li = function (n) { return LETTERS.indexOf(n.L); };
  MT.diatonicNum = function (n) { return LETTERS.indexOf(n.L) + 7 * n.o; };
  MT.midi = function (n) { n = MT.parse(n); return 12 * (n.o + 1) + NAT[n.L] + n.a; };
  MT.pc = function (n) { n = MT.parse(n); return ((NAT[n.L] + n.a) % 12 + 12) % 12; };
  MT.A4 = 440;
  MT.freq = function (m, a4) { if (typeof m !== 'number') m = MT.midi(m); return (a4 || MT.A4) * Math.pow(2, (m - 69) / 12); };
  /* styles: zh '♯F4' (default, Chinese order) | en 'F♯4' | ascii 'F#4' | read '升F4' | abc '^F' */
  MT.name = function (n, style, octave) {
    n = MT.parse(n); style = style || 'zh';
    var o = (octave === false) ? '' : String(n.o);
    if (style === 'zh') return ACC_SYM[n.a] + n.L + o;
    if (style === 'en') return n.L + ACC_SYM[n.a] + o;
    if (style === 'ascii') return n.L + ACC_ASCII[n.a] + o;
    if (style === 'read') return ACC_ZH[n.a] + n.L + o;
    if (style === 'abc') return MT.toABC(n);
    throw new Error('bad style ' + style);
  };
  MT.toABC = function (n, opts) {
    n = MT.parse(n);
    var acc = (opts && opts.noAcc) ? '' : ({ '-2': '__', '-1': '_', '0': (opts && opts.natural) ? '=' : '', '1': '^', '2': '^^' })[n.a];
    if (n.o >= 5) return acc + n.L.toLowerCase() + new Array(n.o - 5 + 1).join("'");
    return acc + n.L + new Array(4 - n.o + 1).join(',');
  };
  /* spelled note for a MIDI number (pref: 'sharp' | 'flat') */
  MT.fromMidi = function (m, pref) {
    var pc = ((m % 12) + 12) % 12, o = Math.floor(m / 12) - 1;
    var SH = [['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0]];
    var FL = [['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]];
    var e = (pref === 'flat' ? FL : SH)[pc];
    return { L: e[0], a: e[1], o: o };
  };
  MT.isBlack = function (m) { return [1, 3, 6, 8, 10].indexOf(((m % 12) + 12) % 12) >= 0; };

  // ------------------------------------------------------------ intervals
  var REF = [0, 2, 4, 5, 7, 9, 11];
  var Q_ZH = { P: '纯', M: '大', m: '小', A: '增', d: '减', AA: '倍增', dd: '倍减' };
  var NUM_ZH = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七'];
  MT.Q_ZH = Q_ZH; MT.NUM_ZH = NUM_ZH;
  function quality(simple, diff) {
    var t = (simple === 1 || simple === 4 || simple === 5) ? { '0': 'P', '1': 'A', '-1': 'd', '2': 'AA', '-2': 'dd' }
      : { '0': 'M', '-1': 'm', '1': 'A', '-2': 'd', '2': 'AA', '-3': 'dd' };
    var q = t[String(diff)];
    if (!q) throw new Error('quality out of range');
    return q;
  }
  function mkIv(num, q, semis) {
    return { num: num, q: q, semis: semis, simple: (num - 1) % 7 + 1, zh: Q_ZH[q] + NUM_ZH[num] + '度', en: q + num, tones: semis / 2 };
  }
  MT.interval = function (a, b) {
    a = MT.parse(a); b = MT.parse(b);
    var da = MT.diatonicNum(a), db = MT.diatonicNum(b), ma = MT.midi(a), mb = MT.midi(b);
    if (db < da || (db === da && mb < ma)) { var t = a; a = b; b = t; t = da; da = db; db = t; t = ma; ma = mb; mb = t; }
    var steps = db - da, semis = mb - ma, simple = steps % 7 + 1, octs = Math.floor(steps / 7);
    return mkIv(steps + 1, quality(simple, semis - 12 * octs - REF[simple - 1]), semis);
  };
  MT.parseInterval = function (s) {
    var m = /^(AA|dd|P|M|m|A|d)(\d+)$/.exec(String(s).trim());
    if (!m) throw new Error('bad interval ' + s);
    var q = m[1], num = parseInt(m[2], 10), simple = (num - 1) % 7 + 1, octs = Math.floor((num - 1) / 7);
    var perfect = (simple === 1 || simple === 4 || simple === 5);
    var off = perfect ? { P: 0, A: 1, d: -1, AA: 2, dd: -2 }[q] : { M: 0, m: -1, A: 1, d: -2, AA: 2, dd: -3 }[q];
    if (off === undefined) throw new Error('quality ' + q + ' invalid for ' + simple);
    return { num: num, semis: REF[simple - 1] + off + 12 * octs, q: q };
  };
  MT.ivName = function (s) { var p = MT.parseInterval(s); return mkIv(p.num, p.q, p.semis); };
  MT.transpose = function (n, ivl, up) {
    n = MT.parse(n); if (up === undefined) up = true;
    var p = MT.parseInterval(ivl), steps = p.num - 1;
    var d = MT.diatonicNum(n) + (up ? steps : -steps);
    var L = LETTERS[((d % 7) + 7) % 7], no = Math.floor(d / 7);
    var target = MT.midi(n) + (up ? p.semis : -p.semis);
    var a = target - (12 * (no + 1) + NAT[L]);
    if (Math.abs(a) > 2) throw new Error('needs ' + a + ' accidentals');
    return { L: L, a: a, o: no };
  };
  MT.invertIv = function (iv) {   // inversion of a simple interval (num 1..8); compound intervals are reduced first
    var sw = { P: 'P', M: 'm', m: 'M', A: 'd', d: 'A', AA: 'dd', dd: 'AA' };
    var num = iv.num, semis = iv.semis;
    while (num > 8) { num -= 7; semis -= 12; }
    var inum = (num === 1) ? 8 : (num === 8 ? 1 : 9 - num);
    return mkIv(inum, sw[iv.q], 12 - semis);
  };
  /* classical (Chinese textbook) classification of a (simple or compound) interval:
     'superperfect' 极完全协和 (P1 P8) | 'perfect' 完全协和 (P5 P4) | 'imperfect' 不完全协和 (M3 m3 M6 m6) | 'dissonant' 不协和 (all others) */
  MT.consonance = function (iv) {
    var s = iv.simple, q = iv.q;
    if (q === 'P' && s === 1) return 'superperfect';   // 纯一度、纯八度（及复音程纯十五度）：极完全协和
    if (q === 'P') return 'perfect';
    if ((s === 3 || s === 6) && (q === 'M' || q === 'm')) return 'imperfect';
    return 'dissonant';
  };

  // ------------------------------------------------------------ scales & chords
  var SCALES = {
    major: ['P1 M2 M3 P4 P5 M6 M7', '自然大调'],
    harmonic_major: ['P1 M2 M3 P4 P5 m6 M7', '和声大调'],
    melodic_major_desc: ['P1 M2 M3 P4 P5 m6 m7', '旋律大调（下行）'],
    natural_minor: ['P1 M2 m3 P4 P5 m6 m7', '自然小调'],
    harmonic_minor: ['P1 M2 m3 P4 P5 m6 M7', '和声小调'],
    melodic_minor_asc: ['P1 M2 m3 P4 P5 M6 M7', '旋律小调（上行）'],
    ionian: ['P1 M2 M3 P4 P5 M6 M7', '伊奥尼亚调式'],
    dorian: ['P1 M2 m3 P4 P5 M6 m7', '多利亚调式'],
    phrygian: ['P1 m2 m3 P4 P5 m6 m7', '弗里几亚调式'],
    lydian: ['P1 M2 M3 A4 P5 M6 M7', '利底亚调式'],
    mixolydian: ['P1 M2 M3 P4 P5 M6 m7', '混合利底亚调式'],
    aeolian: ['P1 M2 m3 P4 P5 m6 m7', '爱奥利亚调式'],
    locrian: ['P1 m2 m3 P4 d5 m6 m7', '洛克里亚调式'],
    major_pentatonic: ['P1 M2 M3 P5 M6', '大调五声音阶'],
    minor_pentatonic: ['P1 m3 P4 P5 m7', '小调五声音阶'],
    blues: ['P1 m3 P4 A4 P5 m7', '布鲁斯音阶'],
    whole_tone: ['P1 M2 M3 A4 A5 A6', '全音阶'],
    gong: ['P1 M2 M3 P5 M6', '宫调式'],
    shang: ['P1 M2 P4 P5 m7', '商调式'],
    jue: ['P1 m3 P4 m6 m7', '角调式'],
    zhi: ['P1 M2 P4 P5 M6', '徵调式'],
    yu: ['P1 m3 P4 P5 m7', '羽调式']
  };
  MT.SCALES = SCALES;
  MT.scale = function (tonic, kind) {
    tonic = MT.parse(tonic);
    var def = SCALES[kind]; if (!def) throw new Error('unknown scale ' + kind);
    return def[0].split(' ').map(function (iv) { return MT.transpose(tonic, iv); });
  };
  MT.steps = function (notes) {
    var ms = notes.map(MT.midi); ms.push(ms[0] + 12);
    var out = []; for (var i = 1; i < ms.length; i++) out.push(ms[i] - ms[i - 1]);
    return out;
  };
  var CHORDS = {
    maj: ['P1 M3 P5', '大三和弦', ''], min: ['P1 m3 P5', '小三和弦', 'm'], aug: ['P1 M3 A5', '增三和弦', 'aug'],
    dim: ['P1 m3 d5', '减三和弦', 'dim'], sus2: ['P1 M2 P5', '挂二和弦', 'sus2'], sus4: ['P1 P4 P5', '挂四和弦', 'sus4'],
    dom7: ['P1 M3 P5 m7', '大小七和弦', '7'], maj7: ['P1 M3 P5 M7', '大大七和弦', 'maj7'],
    min7: ['P1 m3 P5 m7', '小小七和弦', 'm7'], m7b5: ['P1 m3 d5 m7', '减小七和弦', 'm7♭5'],
    dim7: ['P1 m3 d5 d7', '减减七和弦', 'dim7'], mM7: ['P1 m3 P5 M7', '小大七和弦', 'm(maj7)'],
    augM7: ['P1 M3 A5 M7', '增大七和弦', 'maj7♯5'], '6': ['P1 M3 P5 M6', '加六和弦', '6'],
    m6: ['P1 m3 P5 M6', '小加六和弦', 'm6'], add9: ['P1 M3 P5 M9', '加九和弦', 'add9'],
    dom9: ['P1 M3 P5 m7 M9', '属九和弦', '9'], maj9: ['P1 M3 P5 M7 M9', '大九和弦', 'maj9'],
    min9: ['P1 m3 P5 m7 M9', '小九和弦', 'm9'], '7sus4': ['P1 P4 P5 m7', '属七挂四和弦', '7sus4']
  };
  MT.CHORDS = CHORDS;
  MT.chord = function (root, kind, inv) {
    root = MT.parse(root);
    var def = CHORDS[kind]; if (!def) throw new Error('unknown chord ' + kind);
    var ns = def[0].split(' ').map(function (iv) { return MT.transpose(root, iv); });
    for (var k = 0; k < (inv || 0); k++) {
      var n = ns.shift(); n = { L: n.L, a: n.a, o: n.o + 1 };
      while (MT.midi(n) <= MT.midi(ns[ns.length - 1])) n.o++;
      ns.push(n);
    }
    return ns;
  };
  MT.chordSymbol = function (root, kind) { root = MT.parse(root); return root.L + ACC_SYM[root.a] + CHORDS[kind][2]; };
  var SHARP_ORDER = 'FCGDAEB', FLAT_ORDER = 'BEADGCF';
  /* key signature: returns {count: +n sharps / -n flats, accs: [notes in writing order]} */
  MT.keySig = function (tonic, mode) {
    var t = MT.parse(tonic); t = { L: t.L, a: t.a, o: 4 };
    if (mode === 'minor' || mode === 'natural_minor' || mode === 'aeolian') t = MT.transpose(t, 'm3');
    var sc = MT.scale(t, 'major');
    var sh = sc.filter(function (n) { return n.a > 0; }), fl = sc.filter(function (n) { return n.a < 0; });
    if ((sh.length && fl.length) || sc.some(function (n) { return Math.abs(n.a) > 1; })) return null; // theoretical key
    if (sh.length) return { count: sh.length, accs: SHARP_ORDER.slice(0, sh.length).split('').map(function (L) { return { L: L, a: 1, o: 4 }; }) };
    return { count: -fl.length, accs: FLAT_ORDER.slice(0, fl.length).split('').map(function (L) { return { L: L, a: -1, o: 4 }; }) };
  };
  MT.MAJOR_KEYS = ['C', 'G', 'D', 'A', 'E', 'B', '♯F', '♯C', 'F', '♭B', '♭E', '♭A', '♭D', '♭G', '♭C'];
  MT.MINOR_KEYS = ['A', 'E', 'B', '♯F', '♯C', '♯G', '♯D', '♯A', 'D', 'G', 'C', 'F', '♭B', '♭E', '♭A'];
  /* ABC "K:" value for a key name ('♭E', 'minor') -> 'Eb' / 'Ebm' */
  MT.abcKey = function (tonic, mode) {
    var t = MT.parse(tonic, 4);
    return t.L + ({ '-1': 'b', '0': '', '1': '#' })[t.a] + ((mode === 'minor') ? 'm' : '');
  };
  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  var K3 = { 'M3 P5': 'maj', 'm3 P5': 'min', 'M3 A5': 'aug', 'm3 d5': 'dim' };
  var K7 = { 'M3 P5 m7': 'dom7', 'M3 P5 M7': 'maj7', 'm3 P5 m7': 'min7', 'm3 d5 m7': 'm7b5', 'm3 d5 d7': 'dim7', 'm3 P5 M7': 'mM7', 'M3 A5 M7': 'augM7' };
  MT.roman = function (deg, kind) {
    var r = ROMAN[deg];
    if (['min', 'dim', 'min7', 'm7b5', 'dim7', 'mM7'].indexOf(kind) >= 0) r = r.toLowerCase();
    return r + ({ maj: '', min: '', aug: '+', dim: '°', dom7: '7', maj7: 'maj7', min7: '7', m7b5: 'ø7', dim7: '°7', mM7: '(maj7)', augM7: '+maj7' })[kind];
  };
  MT.diatonic = function (tonic, kind) {
    var sc = MT.scale(MT.parse(tonic, 4), kind || 'major');
    var ext = sc.concat(sc.map(function (n) { return { L: n.L, a: n.a, o: n.o + 1 }; }), sc.map(function (n) { return { L: n.L, a: n.a, o: n.o + 2 }; }));
    var out = [];
    for (var d = 0; d < 7; d++) {
      var r = ext[d], t3 = ext[d + 2], t5 = ext[d + 4], t7 = ext[d + 6];
      var i3 = MT.interval(r, t3).en, i5 = MT.interval(r, t5).en, i7 = MT.interval(r, t7).en;
      var k3 = K3[i3 + ' ' + i5] || '?', k7 = K7[i3 + ' ' + i5 + ' ' + i7] || '?';
      out.push({ deg: d, triad: [r, t3, t5], kind3: k3, seventh: [r, t3, t5, t7], kind7: k7, roman3: MT.roman(d, k3), roman7: MT.roman(d, k7) });
    }
    return out;
  };
  /* parse a Roman numeral like 'V7', 'ii', 'vii°', 'V/V', 'bVI', 'IV6' in a key -> {root, kind, inv} */
  MT.romanToChord = function (rn, tonic, mode) {
    var s = String(rn).trim(), inv = 0, sec = null;
    var slash = s.indexOf('/');
    if (slash > 0) { sec = s.slice(slash + 1); s = s.slice(0, slash); }
    var keyTonic = MT.parse(tonic, 4), keyMode = mode || 'major';
    if (sec) { // secondary function: tonicize degree
      var tgt = MT.romanToChord(sec, tonic, mode);
      keyTonic = tgt.root; keyMode = (tgt.kind === 'min' || tgt.kind === 'min7') ? 'minor' : 'major';
    }
    var m = /^([#b♯♭]?)(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(.*)$/.exec(s);
    if (!m) throw new Error('bad roman ' + rn);
    var accP = m[1] === '#' || m[1] === '♯' ? 1 : (m[1] ? -1 : 0);
    var deg = ROMAN.indexOf(m[2].toUpperCase()), lower = (m[2] !== m[2].toUpperCase()), suf = m[3];
    var scaleKind = (keyMode === 'minor') ? 'harmonic_minor' : 'major';
    var sc = MT.scale(keyTonic, (keyMode === 'minor') ? 'natural_minor' : 'major');
    var root = sc[deg];
    if (keyMode === 'minor' && deg === 6 && !lower && !accP) root = sc[6];                     // VII in minor (natural)
    if (keyMode === 'minor' && deg === 6 && lower) root = MT.scale(keyTonic, scaleKind)[6];      // vii° uses leading tone
    if (accP) root = { L: root.L, a: root.a + accP, o: root.o };
    var kind;
    if (/^(°7|o7|dim7)/.test(suf)) { kind = 'dim7'; suf = suf.replace(/^(°7|o7|dim7)/, ''); }
    else if (/^(ø7|ø7|m7b5)/.test(suf)) { kind = 'm7b5'; suf = suf.replace(/^(ø7|ø7|m7b5)/, ''); }
    else if (/^maj7/.test(suf)) { kind = lower ? 'mM7' : 'maj7'; suf = suf.slice(4); }
    else if (/^\+/.test(suf)) { kind = 'aug'; suf = suf.slice(1); }
    else if (/^(°|o|dim)/.test(suf)) { kind = 'dim'; suf = suf.replace(/^(°|o|dim)/, ''); }
    else if (/^7/.test(suf)) { kind = lower ? 'min7' : 'dom7'; suf = suf.slice(1); }
    else kind = lower ? 'min' : 'maj';
    var sev = /^(65|6\/5|43|4\/3|42|4\/2|2)$/.test(suf);
    if (sev && (kind === 'maj' || kind === 'min' || kind === 'dim')) {   // figures imply a seventh chord: use the diatonic one
      var dk = MT.diatonic(keyTonic, scaleKind)[deg];
      kind = (accP === 0 && dk) ? dk.kind7 : (kind === 'maj' ? 'dom7' : (kind === 'min' ? 'min7' : 'm7b5'));
      if (kind === '?') kind = 'dom7';
    }
    if (/^(65|6\/5)/.test(suf)) inv = 1; else if (/^(43|4\/3)/.test(suf)) inv = 2; else if (/^(42|2|4\/2)/.test(suf)) inv = 3;
    else if (/^(64|6\/4)/.test(suf)) inv = 2; else if (/^6/.test(suf)) inv = 1;
    return { root: { L: root.L, a: root.a, o: 4 }, kind: kind, inv: inv };
  };
  /* function of a diatonic degree in major: T / S / D */
  MT.funcOf = function (deg) { return ['T', 'S', 'T', 'S', 'D', 'T', 'D'][deg]; };

  // ------------------------------------------------------------ sequence mini-language
  /* tokens separated by spaces: C4  C4*2  C4/2  C4*3/2  z (rest)  [C4 E4 G4]*2 or C4+E4+G4*2  |  (bar, ignored) */
  MT.seqParse = function (s) {
    var out = [], t = 0, toks = [], buf = '', depth = 0;
    s = String(s);
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (ch === '[') depth++;
      if (ch === ']') depth--;
      if (/\s/.test(ch) && depth === 0) { if (buf) toks.push(buf); buf = ''; } else buf += ch;
    }
    if (buf) toks.push(buf);
    toks.forEach(function (tok) {
      if (tok === '|' || tok === '||') return;
      var dur = 1, m = /^(.*?)(?:\*(\d+(?:\.\d+)?)(?:\/(\d+))?|\/(\d+))?$/.exec(tok);
      var body = m[1];
      if (m[2]) dur = parseFloat(m[2]) / (m[3] ? parseInt(m[3], 10) : 1);
      else if (m[4]) dur = 1 / parseInt(m[4], 10);
      var notes = [], rm = /^[zr](\d+(?:\.\d+)?)$/.exec(body);
      if (rm) { body = 'z'; dur = dur * parseFloat(rm[1]); }   // 'z2' = two-beat rest (ABC-style), same as 'z*2'
      if (body === 'z' || body === 'r' || body === '0') notes = [];
      else if (body[0] === '[') notes = body.slice(1, -1).trim().split(/\s+/).map(function (x) { return MT.parse(x); });
      else notes = body.split('+').map(function (x) { return MT.parse(x); });
      out.push({ t: t, beats: dur, notes: notes });
      t += dur;
    });
    out.total = t;
    return out;
  };

  // ------------------------------------------------------------ audio engine
  var A = MT.audio = { ctx: null, volume: 0.8, waves: {}, active: [] };
  /* build the output graph on a context (real or OfflineAudioContext for tests) */
  A.init = function (c) {
    A.ctx = c; A.waves = {}; A._noise = null;
    A.comp = c.createDynamicsCompressor();
    A.comp.threshold.value = -16; A.comp.knee.value = 12; A.comp.ratio.value = 4; A.comp.attack.value = 0.005; A.comp.release.value = 0.2;
    A.master = c.createGain(); A.master.gain.value = A.volume;
    A.dry = c.createGain(); A.dry.gain.value = 1;
    A.wet = c.createGain(); A.wet.gain.value = 0.16;
    A.bus = c.createGain();
    A.bus.connect(A.dry); A.dry.connect(A.master);
    try {
      A.rev = c.createConvolver(); A.rev.buffer = makeImpulse(c, 1.6, 2.8);
      A.bus.connect(A.rev); A.rev.connect(A.wet); A.wet.connect(A.master);
    } catch (e) { /* no reverb */ }
    A.master.connect(A.comp); A.comp.connect(c.destination);
    return c;
  };
  A.ensure = function () {
    if (!A.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      var c;
      try { c = new AC(); } catch (e) { return null; }
      A.init(c);
    }
    // also 'interrupted' (Safari on iPad / iPhone after the lock screen or a call; 阶段 7 第 2e 批 E67)
    if ((A.ctx.state === 'suspended' || A.ctx.state === 'interrupted') && A.ctx.resume) { try { A.ctx.resume(); } catch (e) { } }
    return A.ctx;
  };
  A.setVolume = function (v) { A.volume = v; if (A.master) A.master.gain.value = v; };
  function makeImpulse(c, seconds, decay) {
    var rate = c.sampleRate, len = Math.floor(rate * seconds), buf = c.createBuffer(2, len, rate);
    var seed = 12345;
    function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; }
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) d[i] = rnd() * Math.pow(1 - i / len, decay) * (i < rate * 0.01 ? i / (rate * 0.01) : 1);
    }
    return buf;
  }
  var HARM = {
    piano: [0, 1, 0.62, 0.38, 0.24, 0.17, 0.12, 0.08, 0.06, 0.045, 0.03, 0.02, 0.015, 0.01],
    organ: [0, 1, 0.55, 0.32, 0.2, 0.12, 0.07, 0.045, 0.03],
    soft: [0, 1, 0.22, 0.06, 0.02],
    reed: [0, 1, 0.08, 0.6, 0.05, 0.42, 0.04, 0.28, 0.03, 0.18, 0.02, 0.1]
  };
  A.wave = function (kind, amps) {
    var c = A.ctx, key = kind || 'custom';
    if (!amps && A.waves[key]) return A.waves[key];
    amps = amps || HARM[kind] || HARM.piano;
    var re = new Float32Array(amps.length), im = new Float32Array(amps.length);
    for (var i = 0; i < amps.length; i++) im[i] = amps[i];
    var w = c.createPeriodicWave(re, im, { disableNormalization: false });
    if (HARM[kind]) A.waves[key] = w;
    return w;
  };
  /* schedule one tone; returns a voice {stop(when), end} */
  A.tone = function (f, t0, dur, opts) {
    var c = A.ensure(); if (!c) return null;
    opts = opts || {};
    var timbre = opts.timbre || 'piano', vel = (opts.vel === undefined ? 0.7 : opts.vel), dest = opts.dest || A.bus;
    var g = c.createGain(), oscs = [], end;
    g.gain.value = 0;
    g.connect(dest);
    var peak = 0.22 * vel;
    if (timbre === 'piano' || timbre === 'soft') {
      var m = 69 + 12 * Math.log(f / 440) / Math.LN2;
      var tau = Math.max(0.35, Math.min(3.2, 2.4 * Math.pow(2, -(m - 48) / 22)));
      var lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4;
      var fStart = Math.min(16000, f * (timbre === 'soft' ? 6 : 16)), fEnd = Math.min(12000, f * (timbre === 'soft' ? 2 : 3.2));
      lp.frequency.setValueAtTime(fStart, t0);
      lp.frequency.exponentialRampToValueAtTime(fEnd, t0 + Math.max(0.12, tau * 0.6));
      lp.connect(g);
      [-3, 3].forEach(function (cents) {
        var o = c.createOscillator(); o.setPeriodicWave(A.wave(timbre)); o.frequency.value = f; o.detune.value = cents;
        o.connect(lp); oscs.push(o);
      });
      peak *= 0.75;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.004);
      g.gain.setTargetAtTime(peak * 0.45, t0 + 0.004, 0.09);          // fast initial drop
      g.gain.setTargetAtTime(peak * 0.0001, t0 + 0.25, tau);           // long decay
      end = t0 + dur;
      g.gain.cancelScheduledValues(end);
      g.gain.setTargetAtTime(0, end, 0.06);
      end += 0.45;
    } else if (timbre === 'organ' || timbre === 'reed') {
      var o2 = c.createOscillator(); o2.setPeriodicWave(A.wave(timbre)); o2.frequency.value = f; o2.connect(g); oscs.push(o2);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(peak * 0.8, t0 + 0.025);
      end = t0 + dur;
      g.gain.setValueAtTime(peak * 0.8, Math.max(t0 + 0.026, end - 0.02));
      g.gain.linearRampToValueAtTime(0, end + 0.06);
      end += 0.1;
    } else if (timbre === 'custom' && opts.amps) {
      var o3 = c.createOscillator(); o3.setPeriodicWave(A.wave('custom', opts.amps)); o3.frequency.value = f; o3.connect(g); oscs.push(o3);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak * 0.8, t0 + 0.02);
      end = t0 + dur; g.gain.setValueAtTime(peak * 0.8, Math.max(t0 + 0.021, end - 0.02)); g.gain.linearRampToValueAtTime(0, end + 0.05); end += 0.1;
    } else { // sine
      var o4 = c.createOscillator(); o4.type = 'sine'; o4.frequency.value = f; o4.connect(g); oscs.push(o4);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak * 1.1, t0 + 0.02);
      end = t0 + dur; g.gain.setValueAtTime(peak * 1.1, Math.max(t0 + 0.021, end - 0.03)); g.gain.linearRampToValueAtTime(0, end + 0.05); end += 0.1;
    }
    oscs.forEach(function (o) { o.start(t0); o.stop(end + 0.05); });
    var voice = {
      end: end, gain: g, oscs: oscs,
      stop: function (when) {
        var tt = Math.max(c.currentTime, when || c.currentTime);
        try { g.gain.cancelScheduledValues(tt); g.gain.setTargetAtTime(0, tt, 0.03); } catch (e) { }
        oscs.forEach(function (o) { try { o.stop(tt + 0.2); } catch (e) { } });
      }
    };
    oscs[0].onended = function () { try { g.disconnect(); } catch (e) { } };
    return voice;
  };
  /* noise buffer (cached) */
  function noiseBuf(c) {
    if (A._noise) return A._noise;
    var len = c.sampleRate, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0), seed = 99;
    for (var i = 0; i < len; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = seed / 0x7fffffff * 2 - 1; }
    A._noise = b; return b;
  }
  /* percussion: kind = click | accent | wood | kick | snare | hat | clap */
  A.perc = function (kind, t0, vel) {
    var c = A.ensure(); if (!c) return null;
    vel = vel === undefined ? 0.8 : vel;
    var g = c.createGain(); g.connect(A.dry || A.master);
    var nodes = [];
    function env(peak, decay) { g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t0 + decay); }
    if (kind === 'click' || kind === 'accent' || kind === 'sub') {
      var o = c.createOscillator(); o.type = 'sine';
      o.frequency.value = kind === 'accent' ? 1760 : (kind === 'sub' ? 880 : 1320);
      o.connect(g); env((kind === 'sub' ? 0.25 : 0.5) * vel, 0.05); o.start(t0); o.stop(t0 + 0.07); nodes.push(o);
    } else if (kind === 'wood') {
      var o5 = c.createOscillator(); o5.type = 'triangle'; o5.frequency.setValueAtTime(1100, t0); o5.frequency.exponentialRampToValueAtTime(700, t0 + 0.04);
      o5.connect(g); env(0.5 * vel, 0.06); o5.start(t0); o5.stop(t0 + 0.08); nodes.push(o5);
    } else if (kind === 'kick') {
      var k = c.createOscillator(); k.type = 'sine'; k.frequency.setValueAtTime(140, t0); k.frequency.exponentialRampToValueAtTime(42, t0 + 0.18);
      k.connect(g); env(0.9 * vel, 0.35); k.start(t0); k.stop(t0 + 0.4); nodes.push(k);
    } else { // snare / hat / clap
      var s = c.createBufferSource(); s.buffer = noiseBuf(c);
      var flt = c.createBiquadFilter();
      if (kind === 'hat') { flt.type = 'highpass'; flt.frequency.value = 7000; env(0.28 * vel, 0.05); }
      else if (kind === 'clap') { flt.type = 'bandpass'; flt.frequency.value = 1200; flt.Q.value = 0.8; env(0.7 * vel, 0.14); }
      else { flt.type = 'bandpass'; flt.frequency.value = 1800; flt.Q.value = 0.6; env(0.6 * vel, 0.18); }
      s.connect(flt); flt.connect(g); s.start(t0); s.stop(t0 + 0.3); nodes.push(s);
      if (kind === 'snare') { var b = c.createOscillator(); b.type = 'triangle'; b.frequency.value = 190; var bg = c.createGain(); bg.gain.setValueAtTime(0.3 * vel, t0); bg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1); b.connect(bg); bg.connect(g); b.start(t0); b.stop(t0 + 0.12); nodes.push(b); }
    }
    return { stop: function () { nodes.forEach(function (n) { try { n.stop(); } catch (e) { } }); } };
  };

  // ------------------------------------------------------------ transport (exclusive playback with visual callbacks)
  var current = null, loose = [];
  MT.stopAll = function () {
    if (current) { current.stop(); current = null; }
    loose.splice(0).forEach(function (h) { try { h.stop(); } catch (e) { } });
  };
  /* events: [{t: sec, dur: sec, midi | freq | perc, vel, timbre, amps, on: fn, off: fn}]
     opts: {exclusive: true, onEnd: fn, onStop: fn, lead: 0.06} */
  MT.play = function (events, opts) {
    opts = opts || {};
    var c = A.ensure();
    if (opts.exclusive !== false) MT.stopAll();
    var handle = { stopped: false, voices: [], timers: [], playing: true };
    var t0 = c ? c.currentTime + (opts.lead || 0.06) : 0;
    var lastEnd = 0;
    events.forEach(function (ev) {
      var ts = t0 + ev.t;
      if (c) {
        var v = null;
        if (ev.silent) v = null;
        else if (ev.perc) v = A.perc(ev.perc, ts, ev.vel);
        else {
          var f = ev.freq || MT.freq(ev.midi);
          v = A.tone(f, ts, Math.max(0.03, ev.dur), { timbre: ev.timbre || opts.timbre, vel: ev.vel, amps: ev.amps || opts.amps });
        }
        if (v) handle.voices.push(v);
      }
      lastEnd = Math.max(lastEnd, ev.t + (ev.dur || 0.05));
      if (ev.on) handle.timers.push(setTimeout(ev.on, Math.max(0, (ev.t + (opts.lead || 0.06)) * 1000)));
      if (ev.off) handle.timers.push(setTimeout(ev.off, Math.max(0, (ev.t + (opts.lead || 0.06) + (ev.dur || 0.05)) * 1000)));
    });
    handle.timers.push(setTimeout(function () {
      handle.playing = false;
      if (current === handle) current = null;
      if (opts.onEnd) opts.onEnd();
    }, (lastEnd + (opts.lead || 0.06)) * 1000 + 60));
    handle.stop = function () {
      if (handle.stopped) return;
      handle.stopped = true; handle.playing = false;
      handle.voices.forEach(function (v) { if (v && v.stop) v.stop(); });
      handle.timers.forEach(function (tm) { clearTimeout(tm); });
      if (opts.onStop) opts.onStop();
      if (current === handle) current = null;
    };
    if (opts.exclusive !== false) current = handle;
    else {
      loose.push(handle);
      if (loose.length > 64) loose.splice(0, loose.length - 64);
      handle.timers.push(setTimeout(function () { var k = loose.indexOf(handle); if (k >= 0) loose.splice(k, 1); }, (lastEnd + 0.5) * 1000));
    }
    return handle;
  };
  /* quick helpers */
  MT.playNotes = function (notes, opts) {   // notes: array of note strings/objects or MIDI numbers
    opts = opts || {};
    var mode = opts.mode || 'seq', beat = 60 / (opts.tempo || 96), dur = (opts.dur || 1) * beat, evs = [];
    notes.forEach(function (n, i) {
      var m = typeof n === 'number' ? n : MT.midi(n);
      if (mode === 'chord') evs.push({ t: 0, dur: dur * (opts.chordBeats || 2), midi: m, vel: 0.6 });
      else if (mode === 'arp') evs.push({ t: i * dur * 0.5, dur: dur * 2 - i * dur * 0.5 + dur, midi: m, vel: 0.6 });
      else evs.push({ t: i * dur, dur: dur * 0.95, midi: m, vel: 0.7 });
    });
    return MT.play(evs, opts);
  };
  MT.playSeq = function (seqStr, opts) {
    opts = opts || {};
    var beat = 60 / (opts.tempo || 96), sq = MT.seqParse(seqStr), evs = [];
    sq.forEach(function (st, i) {
      var on = opts.onStep ? (function (k, x) { return function () { opts.onStep(k, x); }; })(i, st) : null;
      if (!st.notes.length) { evs.push({ t: st.t * beat, dur: st.beats * beat, silent: true, on: on }); return; }
      st.notes.forEach(function (n, j) {
        evs.push({ t: st.t * beat, dur: st.beats * beat * (opts.legato || 0.95), midi: MT.midi(n), vel: opts.vel || 0.7, on: j === 0 ? on : null });
      });
    });
    return MT.play(evs, opts);
  };
  /* deterministic PRNG for quizzes/demos */
  MT.rng = function (seed) {
    var s = (seed >>> 0) || 1;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s >>> 0) / 4294967296; };
  };
  MT.version = '1.0';
})();
