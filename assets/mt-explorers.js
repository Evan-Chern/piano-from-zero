/* mt-explorers.js — interactive explorers / trainers for 《零基础乐理》 (needs mt-core.js + mt-widgets.js + abcjs).
 * Each is a <div class="mt-XXX" data-...> placeholder; see briefs/03_components.md for the full attribute list.
 *   .mt-ear        ear-training quiz (interval / triad / seventh / scale / cadence / meter / updown)
 *   .mt-drill      visual drills (note reading / key signature / interval / chord on the staff)
 *   .mt-metronome  metronome with meter accents, subdivision, tap tempo
 *   .mt-rhythm     step-grid rhythm sequencer
 *   .mt-circle     circle of fifths (click a key -> signature, scale, neighbours)
 *   .mt-intervals  interval explorer (build / pick)
 *   .mt-scales     scale explorer
 *   .mt-chords     chord explorer
 *   .mt-prog       chord progression player (Roman numerals)
 *   .mt-tone       pitch / loudness / waveform tone generator
 *   .mt-timbre     additive-synthesis timbre lab
 *   .mt-harmonics  harmonic series explorer
 *   .mt-tuning     tuning comparator (12-TET / just / Pythagorean) with beats
 *   .mt-motif      motif transformation lab
 */
(function () {
  'use strict';
  var MT = window.MT, U = MT.ui;
  MT.registerX = function (sel, fn) { MT.register(sel, function (el) { el.classList.add('mt-x'); fn(el); }); };
  var rnd = Math.random;
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function head(el, title) { var h = U.el('div', { 'class': 'mt-xhead' }, el); U.el('span', { 'class': 'mt-xtitle' }, h, title); return h; }

  // ------------------------------------------------------------ ABC helpers
  var KEYSIG_CACHE = {};
  function keyAcc(keyName, mode) {   // map letter -> accidental implied by the key signature
    var k = (keyName || 'C') + '|' + (mode || 'major');
    if (KEYSIG_CACHE[k]) return KEYSIG_CACHE[k];
    var ks = MT.keySig(MT.parse(keyName || 'C', 4), mode || 'major'), map = {};
    'CDEFGAB'.split('').forEach(function (L) { map[L] = 0; });
    if (ks) ks.accs.forEach(function (n) { map[n.L] = n.a; });
    KEYSIG_CACHE[k] = map; return map;
  }
  /* notes -> ABC body. items: array of notes or arrays (chords); opts: {key, mode, len:'2', bars: n per bar or 0, sep:' '} */
  MT.abcBody = function (items, opts) {
    opts = opts || {};
    var ks = keyAcc(opts.key, opts.mode), barAcc = {}, out = [], count = 0;
    function one(n) {
      n = MT.parse(n);
      var id = n.L + n.o, implied = (id in barAcc) ? barAcc[id] : ks[n.L], acc = '';
      if (n.a !== implied) { acc = ({ '-2': '__', '-1': '_', '0': '=', '1': '^', '2': '^^' })[n.a]; barAcc[id] = n.a; }
      else if (opts.courtesy && n.a !== 0) acc = ({ '-2': '__', '-1': '_', '1': '^', '2': '^^' })[n.a];
      return acc + MT.toABC(n, { noAcc: true });
    }
    items.forEach(function (it, i) {
      var len = (opts.lens && opts.lens[i] !== undefined) ? opts.lens[i] : (opts.len || '');
      var tok;
      if (it === null || it === 'z') tok = 'z' + len;
      else if (Array.isArray(it)) tok = '[' + it.map(one).join('') + ']' + len;
      else tok = one(it) + len;
      if (opts.anno && opts.anno[i]) tok = '"' + (opts.annoPos || '^') + opts.anno[i] + '"' + tok;
      out.push(tok);
      count++;
      if (opts.bars && count % opts.bars === 0 && i < items.length - 1) { out.push('|'); barAcc = {}; }
    });
    return out.join(' ');
  };
  MT.abcTune = function (body, o) {
    o = o || {};
    var k = o.key ? MT.abcKey(o.key, o.mode) : 'C';
    return 'X:1\n' + (o.title ? 'T:' + o.title + '\n' : '') + 'M:' + (o.meter || 'none') + '\nL:' + (o.L || '1/4') + '\n' +
      (o.Q ? 'Q:' + o.Q + '\n' : '') + 'K:' + k + (o.clef ? ' clef=' + o.clef : '') + '\n' + body + (o.end === false ? '' : ' |]') + '\n';
  };
  /* render (or re-render) a small score into host; returns {vo} */
  MT.showScore = function (host, abc, o) {
    o = o || {};
    host.innerHTML = '';
    host.classList.add('mt-score');
    return MT.renderScore(host, abc, { width: o.width || 420, scale: o.scale || 1, click: o.click !== false, timbre: o.timbre });
  };
  var Q_LABEL = { P: '纯', M: '大', m: '小', A: '增', d: '减' };
  function ivLabel(code) { var iv = MT.ivName(code); return iv.zh; }
  var KIND3 = { maj: '大三和弦', min: '小三和弦', aug: '增三和弦', dim: '减三和弦' };
  var KIND7 = { dom7: '大小七和弦（属七）', maj7: '大大七和弦（大七）', min7: '小小七和弦（小七）', m7b5: '减小七和弦（半减七）', dim7: '减减七和弦（减七）', mM7: '小大七和弦', augM7: '增大七和弦' };
  var DEG_NAMES = ['主音', '上主音', '中音', '下属音', '属音', '下中音', '导音'];
  var NATURAL_ROOTS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var ROOT_OPTS = ['C', '♯C', '♭D', 'D', '♭E', 'E', 'F', '♯F', '♭G', 'G', '♭A', 'A', '♭B', 'B', '♭C', '♯G', '♯D', '♯A'];
  function rootSelect(parent, value, list) { return U.select((list || ROOT_OPTS).map(function (r) { return [r, r]; }), parent, value); }
  function mid(m) { return MT.fromMidi(m, 'sharp'); }

  // ============================================================ ear trainer
  var EAR = {
    interval: { title: '听辨练习 · 音程', set: 'm2 M2 m3 M3 P4 P5 m6 M6 m7 M7 P8', label: ivLabel },
    triad: { title: '听辨练习 · 三和弦', set: 'maj min aug dim', label: function (k) { return KIND3[k]; } },
    seventh: { title: '听辨练习 · 七和弦', set: 'dom7 maj7 min7 m7b5 dim7', label: function (k) { return KIND7[k]; } },
    scale: { title: '听辨练习 · 音阶与调式', set: 'major natural_minor harmonic_minor melodic_minor_asc', label: function (k) { return MT.SCALES[k][1]; } },
    cadence: { title: '听辨练习 · 终止式', set: 'PAC HC PC DC', label: function (k) { return { PAC: '正格终止（V–I）', IAC: '不完满正格终止（V–I，旋律停在 3）', HC: '半终止（停在 V）', PC: '变格终止（IV–I）', DC: '阻碍终止（V–vi）' }[k]; } },
    meter: { title: '听辨练习 · 拍子', set: '2 3 4', label: function (k) { return { '2': '二拍子（强 弱）', '3': '三拍子（强 弱 弱）', '4': '四拍子（强 弱 次强 弱）' }[k]; } },
    updown: { title: '听辨练习 · 音的高低', set: 'up down same', label: function (k) { return { up: '第二个音更高', down: '第二个音更低', same: '一样高' }[k]; } },
    quality: { title: '听辨练习 · 大调还是小调', set: 'major minor', label: function (k) { return { major: '大调（明亮）', minor: '小调（暗淡）' }[k]; } }
  };
  function cadenceEvents(kind, keyM, beat) {   // simple 4-voice cadences in C-like position transposed by keyM
    var V = {
      PAC: [[48, 64, 67, 72], [53, 65, 69, 72], [43, 62, 67, 71], [48, 60, 64, 72]],
      IAC: [[48, 64, 67, 72], [53, 65, 69, 72], [43, 62, 67, 74], [48, 60, 67, 76]],
      HC: [[48, 64, 67, 72], [53, 65, 69, 72], [45, 64, 69, 72], [43, 62, 67, 71]],
      PC: [[48, 64, 67, 72], [43, 62, 67, 71], [53, 65, 69, 72], [48, 64, 67, 72]],
      DC: [[48, 64, 67, 72], [53, 65, 69, 72], [43, 62, 67, 71], [45, 64, 69, 72]]
    }[kind];
    var evs = [];
    V.forEach(function (ch, i) { ch.forEach(function (m) { evs.push({ t: i * beat * 2, dur: beat * 2 * (i === 3 ? 1.6 : 0.95), midi: m + keyM, vel: 0.55 }); }); });
    return evs;
  }
  function initEar(el) {
    var kind = U.data(el, 'kind', 'interval'), cfg = EAR[kind];
    if (!cfg) throw new Error('unknown ear kind ' + kind);
    var set = (U.data(el, 'set', cfg.set)).split(/\s+/), mode = U.data(el, 'mode', kind === 'interval' ? 'up' : 'block');
    var rr = U.data(el, 'roots', 'C4-G4').split('-'), lo = MT.midi(rr[0]), hi = MT.midi(rr[1]);
    var labelOf = cfg.label;
    if (kind === 'cadence' && set.indexOf('IAC') >= 0) labelOf = function (k) { return k === 'PAC' ? '完满正格终止（V–I，旋律停在 1）' : cfg.label(k); };
    head(el, U.data(el, 'title', cfg.title));
    var stat = U.el('span', { 'class': 'mt-score-txt' }, el.querySelector('.mt-xhead'), '');
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var bNew = U.btn('▶ 出一道题', ctl, 'on'), bAgain = U.btn('↻ 再听一次', ctl);
    var modeSel = null;
    if (kind === 'interval') modeSel = U.select([['up', '旋律音程·上行'], ['down', '旋律音程·下行'], ['harmonic', '和声音程（同时响）'], ['mixed', '随机混合']], ctl, mode);
    if (kind === 'triad' || kind === 'seventh') modeSel = U.select([['block', '柱式（同时响）'], ['arp', '分解（依次响）']], ctl, mode);
    var opts = U.el('div', { 'class': 'mt-opts' }, el);
    var fb = U.el('div', { 'class': 'mt-out' }, el, '点“出一道题”开始。每道题会随机生成，答完可以再听一次，也可以点任一选项按钮旁的 ♪ 听听它的标准样子。');
    var cur = null, n = 0, right = 0, answered = false;
    var btns = {};
    set.forEach(function (k) {
      var w = U.el('span', { 'class': 'mt-optw' }, opts);
      var b = U.btn(labelOf(k), w, 'mt-opt');
      var demo = U.btn('♪', w, 'mt-mini', '听一个示例');
      btns[k] = b;
      b.addEventListener('click', function () { answer(k); });
      demo.addEventListener('click', function () { playItem(make(k, 60), true); });
    });
    function make(k, root) {
      var q = { k: k, root: root };
      if (kind === 'interval') {
        var iv = MT.ivName(k), m = (modeSel ? modeSel.value : mode);
        if (m === 'mixed') m = pick(['up', 'down', 'harmonic']);
        q.m = m; q.a = root; q.b = (m === 'down') ? root - iv.semis : root + iv.semis;
        q.na = null;   // spelled notes for the feedback text: try both spellings of the root, keep the one with fewer accidentals
        ['sharp', 'flat'].forEach(function (pref) {
          var ra = MT.fromMidi(root, pref), rb;
          try { rb = MT.transpose(ra, k, m !== 'down'); } catch (e) { return; }
          var cost = Math.abs(ra.a) + Math.abs(rb.a) + (Math.abs(rb.a) > 1 ? 2 : 0);
          if (q.na === null || cost < q.cost) { q.na = ra; q.nb = rb; q.cost = cost; }
        });
      } else if (kind === 'triad' || kind === 'seventh') {
        q.notes = MT.chord(MT.fromMidi(root), k).map(MT.midi);
      } else if (kind === 'scale') {
        q.notes = MT.scale(MT.fromMidi(root), k).map(MT.midi); q.notes.push(root + 12);
      } else if (kind === 'quality') {
        q.notes = MT.scale(MT.fromMidi(root), k === 'major' ? 'major' : 'natural_minor').map(MT.midi).slice(0, 5);
        q.notes = q.notes.concat([q.notes[3], q.notes[2], q.notes[1], q.notes[0]]);
      } else if (kind === 'updown') {
        q.a = root; q.b = k === 'same' ? root : root + (k === 'up' ? 1 : -1) * (1 + Math.floor(rnd() * 5));
      }
      return q;
    }
    function playItem(q, isDemo) {
      var beat = 0.6, evs = [];
      if (kind === 'interval' || kind === 'updown') {
        if (q.m === 'harmonic') evs = [{ t: 0, dur: 1.8, midi: q.a, vel: 0.6 }, { t: 0, dur: 1.8, midi: q.b, vel: 0.6 }];
        else evs = [{ t: 0, dur: 0.9, midi: q.a, vel: 0.7 }, { t: 1.0, dur: 1.1, midi: q.b, vel: 0.7 }];
      } else if (kind === 'triad' || kind === 'seventh') {
        var arp = modeSel && modeSel.value === 'arp';
        q.notes.forEach(function (m, i) { evs.push({ t: arp ? i * 0.45 : 0, dur: arp ? 2.2 - i * 0.2 : 2, midi: m, vel: 0.55 }); });
        if (arp) q.notes.forEach(function (m) { evs.push({ t: q.notes.length * 0.45 + 0.2, dur: 1.6, midi: m, vel: 0.5 }); });
      } else if (kind === 'scale' || kind === 'quality') {
        q.notes.forEach(function (m, i) { evs.push({ t: i * 0.36, dur: 0.34, midi: m, vel: 0.65 }); });
      } else if (kind === 'cadence') {
        evs = cadenceEvents(q.k, (q.root - 60), beat);
      } else if (kind === 'meter') {
        var bars = 4, per = parseInt(q.k, 10), lvl = { '2': [1, 0], '3': [1, 0, 0], '4': [1, 0, 0.5, 0] }[q.k];
        var melody = [60, 62, 64, 65, 67, 65, 64, 62];
        for (var i = 0; i < bars * per; i++) {
          var a = lvl[i % per];
          evs.push({ t: i * 0.42, dur: 0.38, midi: (a === 1 ? 48 : 55) + (q.root - 60), vel: a === 1 ? 0.95 : (a === 0.5 ? 0.6 : 0.35) });
          evs.push({ t: i * 0.42, dur: 0.38, midi: melody[i % 8] + 12 + (q.root - 60), vel: a === 1 ? 0.7 : 0.35 });
        }
      }
      if (!isDemo) evs.forEach(function (e) { e.vel *= 1; });
      MT.play(evs, {});
    }
    function ask() {
      var root = lo + Math.floor(rnd() * (hi - lo + 1));
      if (kind === 'cadence' || kind === 'meter') root = 60 + pick([0, 2, -3, 5, -5, 7]);
      cur = make(pick(set), root); answered = false;
      Object.keys(btns).forEach(function (k) { btns[k].classList.remove('right', 'wrong'); });
      fb.textContent = '请听题，然后点选你听到的答案。';
      playItem(cur);
    }
    function answer(k) {
      if (!cur || answered) { if (!cur) fb.textContent = '先点“出一道题”。'; return; }
      answered = true; n++;
      var ok = k === cur.k; if (ok) right++;
      btns[cur.k].classList.add('right'); if (!ok) btns[k].classList.add('wrong');
      var detail = '';
      if (kind === 'interval') detail = '：' + U.nn(cur.na || mid(cur.a)) + ' → ' + U.nn(cur.nb || mid(cur.b)) + '，' + MT.ivName(cur.k).semis + ' 个半音';
      fb.innerHTML = (ok ? '<b class="ok">✓ 答对了</b>' : '<b class="no">✗ 正确答案是：' + labelOf(cur.k) + '</b>') + detail + '。点“出一道题”继续，或“再听一次”对照。';
      stat.textContent = '答对 ' + right + ' / ' + n;
    }
    bNew.addEventListener('click', ask);
    bAgain.addEventListener('click', function () { if (cur) playItem(cur); else ask(); });
  }

  // ============================================================ visual drills
  function initDrill(el) {
    var kind = U.data(el, 'kind', 'note'), clef = U.data(el, 'clef', 'treble');
    var titles = { note: '识谱练习 · 认音符', keysig: '识谱练习 · 认调号', interval: '识谱练习 · 认音程', chord: '识谱练习 · 认和弦' };
    head(el, U.data(el, 'title', titles[kind] || '练习'));
    var stat = U.el('span', { 'class': 'mt-score-txt' }, el.querySelector('.mt-xhead'), '');
    var stage = U.el('div', { 'class': 'mt-drill-stage' }, el);
    var opts = U.el('div', { 'class': 'mt-opts' }, el);
    var fb = U.el('div', { 'class': 'mt-out' }, el, '');
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var bNext = U.btn('下一题 ›', ctl, 'on');
    var n = 0, right = 0, cur = null, answered = false, btns = {};
    var rng = (U.data(el, 'range', clef === 'bass' ? 'E2-C4' : (clef === 'alto' ? 'D3-B4' : 'C4-A5'))).split('-');
    var acc = U.data(el, 'acc', '0') === '1';
    var optList;
    if (kind === 'note') optList = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
    else if (kind === 'keysig') optList = (U.data(el, 'set', 'C G D A E B ♯F ♯C F ♭B ♭E ♭A ♭D ♭G ♭C')).split(/\s+/);
    else if (kind === 'interval') optList = (U.data(el, 'set', 'm2 M2 m3 M3 P4 A4 d5 P5 m6 M6 m7 M7 P8')).split(/\s+/);
    else optList = (U.data(el, 'set', 'maj min aug dim')).split(/\s+/);
    var keyMode = U.data(el, 'mode', 'major');
    var octMode = kind === 'note' && U.data(el, 'octave', '0') === '1';
    if (clef === 'grand' && !U.data(el, 'range', null)) rng = ['G2', 'E5'];
    function setOctOptions(n) {   // answers with octave numbers: right one, octave up/down, neighbour letter
      opts.innerHTML = ''; btns = {};
      var cand = [n, { L: n.L, a: n.a, o: n.o + 1 }, { L: n.L, a: n.a, o: n.o - 1 }];
      var nb = MT.transpose(n, rnd() < 0.5 ? 'M2' : 'm2', rnd() < 0.5); cand.push({ L: nb.L, a: n.a, o: nb.o });
      cand.sort(function () { return rnd() - 0.5; });
      cand.forEach(function (c) {
        var key = c.L + c.o, b = U.btn(U.nn(c), opts, 'mt-opt'); btns[key] = b;
        b.addEventListener('click', function () { answer(key); });
      });
    }
    if (!octMode) optList.forEach(function (k) {
      var lab = k;
      if (kind === 'keysig') lab = keyMode === 'minor' ? (k.toLowerCase() + ' 小调') : (k + ' 大调');
      if (kind === 'interval') lab = ivLabel(k);
      if (kind === 'chord') lab = KIND3[k] || KIND7[k];
      var b = U.btn(lab, opts, 'mt-opt');
      btns[k] = b;
      b.addEventListener('click', function () { answer(k); });
    });
    function ask() {
      answered = false;
      Object.keys(btns).forEach(function (k) { btns[k].classList.remove('right', 'wrong'); });
      fb.textContent = '';
      var abc;
      if (kind === 'note') {
        var lo = MT.parse(rng[0]), hi = MT.parse(rng[1]), d0 = MT.diatonicNum(lo), d1 = MT.diatonicNum(hi);
        var d = d0 + Math.floor(rnd() * (d1 - d0 + 1)), L = 'CDEFGAB'[d % 7], o = Math.floor(d / 7);
        var a = acc ? pick([0, 0, 1, -1]) : 0;
        cur = { k: L, note: { L: L, a: a, o: o } };
        if (octMode) { cur.k = L + o; setOctOptions(cur.note); }
        if (clef === 'grand') {
          var up = MT.midi(cur.note) >= 60, nb = MT.abcBody([cur.note], { len: '2' });
          abc = 'X:1\nM:none\nL:1/4\nK:C\n%%score {RH LH}\nV:RH clef=treble\nV:LH clef=bass\n[V:RH] ' + (up ? nb : 'x2') + ' |]\n[V:LH] ' + (up ? 'x2' : nb) + ' |]\n';
        } else abc = MT.abcTune(MT.abcBody([cur.note], { len: '2' }), { clef: clef });
      } else if (kind === 'keysig') {
        var t = pick(optList);
        var tonic = keyMode === 'minor' ? t : t;
        cur = { k: t };
        abc = 'X:1\nM:none\nL:1/4\nK:' + MT.abcKey(tonic, keyMode) + (clef !== 'treble' ? ' clef=' + clef : '') + '\nx4 |]\n';
      } else if (kind === 'interval') {
        var code = pick(optList), iv = MT.ivName(code), tries = 0, base, top;
        do {
          base = { L: pick(NATURAL_ROOTS), a: acc ? pick([0, 0, 1, -1]) : 0, o: 4 };
          try { top = MT.transpose(base, code); } catch (e) { top = null; }
          tries++;
        } while ((!top || Math.abs(top.a) > 1) && tries < 40);
        cur = { k: code, a: base, b: top };
        abc = MT.abcTune(MT.abcBody([base, top, [base, top]], { len: '2', bars: 0 }), { clef: clef });
        void iv;
      } else {
        var kc = pick(optList), tries2 = 0, root, ns;
        do {
          root = { L: pick(NATURAL_ROOTS), a: acc ? pick([0, 0, 1, -1]) : 0, o: 4 };
          var odd = (root.a === 1 && (root.L === 'E' || root.L === 'B')) || (root.a === -1 && (root.L === 'F' || root.L === 'C'));
          ns = MT.chord(root, kc);
          tries2++;
        } while ((odd || ns.some(function (x) { return Math.abs(x.a) > 1; })) && tries2 < 40);
        var invN = 0;
        if (U.data(el, 'inv', '0') === '1') {
          invN = Math.floor(rnd() * ns.length); ns = MT.chord(root, kc, invN);
          if (MT.midi(ns[0]) > 72) ns = ns.map(function (x) { return { L: x.L, a: x.a, o: x.o - 1 }; });   // keep it on the staff
        }
        cur = { k: kc, notes: ns, inv: invN };
        abc = MT.abcTune(MT.abcBody([ns], { len: '4' }), { clef: clef });
      }
      MT.showScore(stage, abc, { width: 220, click: true, scale: 2 });
    }
    function answer(k) {
      if (!cur) return;
      if (answered) return;
      answered = true; n++;
      var ok = k === cur.k; if (ok) right++;
      btns[cur.k].classList.add('right'); if (!ok) btns[k].classList.add('wrong');
      var msg = ok ? '<b class="ok">✓ 正确</b>' : '<b class="no">✗ 正确答案：' + btns[cur.k].textContent + '</b>';
      if (kind === 'note') { msg += '（' + U.nn(cur.note) + '）'; MT.playNotes([cur.note], { dur: 2 }); }
      if (kind === 'interval') { msg += '（' + U.nn(cur.a) + ' → ' + U.nn(cur.b) + '）'; MT.playNotes([cur.a, cur.b], { dur: 1.2 }); }
      if (kind === 'chord') {
        var invTxt = cur.notes.length === 3 ? ['原位', '第一转位（六和弦，6）', '第二转位（四六和弦，6/4）'][cur.inv || 0] : ['原位（7）', '第一转位（五六和弦，6/5）', '第二转位（三四和弦，4/3）', '第三转位（二和弦，2）'][cur.inv || 0];
        msg += '（' + cur.notes.map(function (x) { return U.nn(x, false); }).join(' ') + '；' + invTxt + '）'; MT.playNotes(cur.notes, { mode: 'chord' });
      }
      if (kind === 'keysig') { var ks = MT.keySig(MT.parse(cur.k, 4), keyMode); msg += '（' + (ks.count === 0 ? '无升降号' : Math.abs(ks.count) + ' 个' + (ks.count > 0 ? '升号' : '降号')) + '）'; }
      fb.innerHTML = msg;
      stat.textContent = '答对 ' + right + ' / ' + n;
    }
    bNext.addEventListener('click', ask);
    ask();
  }

  // ============================================================ metronome
  var METERS = {
    '2/4': { p: 'S w', per: 1 }, '3/4': { p: 'S w w', per: 1 }, '4/4': { p: 'S w s w', per: 1 }, '2/2': { p: 'S w', per: 1 },
    '3/8': { p: 'S w w', per: 1 }, '6/8': { p: 'S w w s w w', per: 3 }, '9/8': { p: 'S w w s w w s w w', per: 3 },
    '12/8': { p: 'S w w s w w s w w s w w', per: 3 }, '5/4': { p: 'S w w s w', per: 1, groups: [3, 2] }, '7/8': { p: 'S w s w s w w', per: 1, groups: [2, 2, 3] },
    '6/4': { p: 'S w w s w w', per: 1 }
  };
  MT.METERS = METERS;
  function initMetronome(el) {
    var meters = U.data(el, 'meters', '2/4 3/4 4/4 6/8 5/4 7/8').split(/\s+/);
    var bpm = U.num(el, 'bpm', 80), meter = U.data(el, 'meter', meters[0]), sub = U.num(el, 'sub', 1);
    head(el, U.data(el, 'title', '节拍器'));
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var bPlay = U.btn('▶ 开始', ctl, 'on');
    var mSel = U.select(meters.map(function (m) { return [m, m + ' 拍']; }), ctl, meter);
    var lab = U.el('label', { 'class': 'mt-tempo' }, ctl, '速度 ');
    var sl = U.el('input', { type: 'range', min: '30', max: '208', value: String(bpm) }, lab);
    var out = U.el('span', { 'class': 'mt-tempo-v' }, lab, bpm + ' BPM');
    var subSel = U.select([['1', '不细分'], ['2', '每拍分 2'], ['3', '每拍分 3'], ['4', '每拍分 4']], ctl, String(sub));
    var bTap = U.btn('按节奏连点测速度', ctl);
    var dots = U.el('div', { 'class': 'mt-beats' }, el);
    var note = U.el('div', { 'class': 'mt-out' }, el, '');
    var timer = null, nextT = 0, k = 0, cells = [], pulses = [], perBeat = 1;
    function layout() {
      dots.innerHTML = ''; cells = [];
      var def = METERS[mSel.value] || METERS['4/4'];
      pulses = def.p.split(' '); perBeat = def.per;
      pulses.forEach(function (p, i) {
        var c = U.el('span', { 'class': 'mt-beat ' + (p === 'S' ? 'strong' : (p === 's' ? 'mid' : 'weak')) }, dots, p === 'S' ? '强' : (p === 's' ? '次强' : '弱'));
        if (perBeat > 1 && i % perBeat === perBeat - 1 && i < pulses.length - 1) U.el('span', { 'class': 'mt-beat-gap' }, dots, '');
        if (def.groups) { var acc = 0; for (var gi = 0; gi < def.groups.length - 1; gi++) { acc += def.groups[gi]; if (i === acc - 1) U.el('span', { 'class': 'mt-beat-gap' }, dots, ''); } }
        cells.push(c);
      });
      var desc = { '2/4': '每小节 2 拍，强—弱', '3/4': '每小节 3 拍，强—弱—弱', '4/4': '每小节 4 拍，强—弱—次强—弱', '6/8': '每小节 6 个八分音符，分成两组（每组是一大拍）：强 弱 弱｜次强 弱 弱', '9/8': '三大拍，每大拍 3 个八分音符', '12/8': '四大拍，每大拍 3 个八分音符', '5/4': '5 拍，常见分组 3+2', '7/8': '7 个八分音符，常见分组 2+2+3', '2/2': '每小节 2 拍，以二分音符为一拍', '3/8': '每小节 3 拍，以八分音符为一拍', '6/4': '6 拍，分组 3+3' }[mSel.value] || '';
      note.textContent = desc + (perBeat > 1 ? '（速度滑块按“大拍”计算，每大拍 3 个点）' : '');
    }
    function schedule() {
      var c = MT.audio.ensure(); if (!c) return;
      var pulseDur = 60 / parseFloat(sl.value) / perBeat, subN = perBeat > 1 ? 1 : parseInt(subSel.value, 10);
      while (nextT < c.currentTime + 0.15) {
        var i = k % pulses.length, p = pulses[i];
        MT.audio.perc(p === 'S' ? 'accent' : (p === 's' ? 'click' : 'click'), nextT, p === 'S' ? 0.95 : (p === 's' ? 0.65 : 0.4));
        for (var s = 1; s < subN; s++) MT.audio.perc('sub', nextT + s * pulseDur / subN, 0.35);
        (function (ii, when) { setTimeout(function () { cells.forEach(function (x) { x.classList.remove('now'); }); if (cells[ii]) cells[ii].classList.add('now'); }, Math.max(0, (when - c.currentTime) * 1000)); })(i, nextT);
        nextT += pulseDur; k++;
      }
    }
    function start() { var c = MT.audio.ensure(); if (!c) return; MT.stopAll(); k = 0; nextT = c.currentTime + 0.08; timer = setInterval(schedule, 25); schedule(); bPlay.textContent = '■ 停止'; bPlay.classList.add('playing'); el.__stop = stop; }
    function stop() { if (timer) clearInterval(timer); timer = null; bPlay.textContent = '▶ 开始'; bPlay.classList.remove('playing'); cells.forEach(function (x) { x.classList.remove('now'); }); }
    bPlay.addEventListener('click', function () { if (timer) stop(); else start(); });
    mSel.addEventListener('change', function () { layout(); k = 0; });
    sl.addEventListener('input', function () { out.textContent = sl.value + ' BPM'; });
    var taps = [];
    bTap.addEventListener('click', function () {
      var t = performance.now(); taps = taps.filter(function (x) { return t - x < 2500; }); taps.push(t);
      if (taps.length >= 3) { var iv = (taps[taps.length - 1] - taps[0]) / (taps.length - 1); var b = Math.round(60000 / iv); b = Math.max(30, Math.min(208, b)); sl.value = b; out.textContent = b + ' BPM'; }
    });
    layout();
    MT.metronomes = (MT.metronomes || []).concat([{ stop: stop }]);
  }

  // ============================================================ rhythm grid
  function initRhythm(el) {
    var meter = U.data(el, 'meter', '4/4'), steps = U.num(el, 'steps', 16), bars = U.num(el, 'bars', 1), bpm = U.num(el, 'bpm', 90);
    var rows = U.data(el, 'rows', 'clap').split(/\s+/), pat = U.data(el, 'pattern', '').split('|');
    var perBeat = U.num(el, 'per-beat', meter === '6/8' || meter === '12/8' ? 3 : (steps / (parseInt(meter, 10) || 4)));
    var names = { clap: '拍手', kick: '底鼓', snare: '军鼓', hat: '踩镲', wood: '木鱼', click: '咔哒' };
    head(el, U.data(el, 'title', '节奏网格'));
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var bPlay = U.btn('▶ 播放（循环）', ctl, 'on');
    var lab = U.el('label', { 'class': 'mt-tempo' }, ctl, '速度 ♩= ');
    var sl = U.el('input', { type: 'range', min: '40', max: '180', value: String(bpm) }, lab);
    var out = U.el('span', { 'class': 'mt-tempo-v' }, lab, String(bpm));
    var cbL = U.el('label', { 'class': 'mt-chk' }, ctl, '');
    var cb = U.el('input', { type: 'checkbox' }, cbL); cbL.appendChild(document.createTextNode(' 节拍器'));
    cb.checked = U.data(el, 'click', '1') !== '0';
    var bClear = U.btn('清空', ctl);
    var grid = U.el('div', { 'class': 'mt-grid' }, el);
    var total = steps * bars, cells = [];
    rows.forEach(function (r, ri) {
      var row = U.el('div', { 'class': 'mt-grow' }, grid);
      U.el('span', { 'class': 'mt-glab' }, row, names[r] || r);
      var p = (pat[ri] || '').replace(/\s/g, '');
      cells[ri] = [];
      for (var i = 0; i < total; i++) {
        var c = U.el('button', { type: 'button', 'class': 'mt-cell' + (i % perBeat === 0 ? ' beat' : '') + (i % steps === 0 ? ' bar' : '') }, row, '');
        if (p[i] === 'x' || p[i] === 'X') c.classList.add('on');
        if (p[i] === 'X') c.classList.add('acc');
        c.addEventListener('click', function () { this.classList.toggle('on'); });
        cells[ri].push(c);
      }
    });
    var cnt = U.el('div', { 'class': 'mt-grow mt-gcount' }, grid);
    U.el('span', { 'class': 'mt-glab' }, cnt, '拍');
    for (var i2 = 0; i2 < total; i2++) U.el('span', { 'class': 'mt-gnum' + (i2 % perBeat === 0 ? ' beat' : '') }, cnt, i2 % perBeat === 0 ? String(Math.floor((i2 % steps) / perBeat) + 1) : (perBeat === 4 ? ['', 'e', '&', 'a'][i2 % 4] : (perBeat === 2 ? '&' : '·')));
    var timer = null, nextT = 0, k = 0;
    function schedule() {
      var c = MT.audio.ensure(); if (!c) return;
      var stepDur = 60 / parseFloat(sl.value) * ((meter === '6/8' || meter === '12/8') ? 1.5 : 1) / perBeat;
      while (nextT < c.currentTime + 0.15) {
        var i = k % total;
        rows.forEach(function (r, ri) { var cc = cells[ri][i]; if (cc.classList.contains('on')) MT.audio.perc(r === 'click' ? 'click' : r, nextT, cc.classList.contains('acc') ? 1 : 0.75); });
        if (cb.checked && i % perBeat === 0) MT.audio.perc(i % steps === 0 ? 'accent' : 'click', nextT, i % steps === 0 ? 0.6 : 0.35);
        (function (ii, when) { setTimeout(function () { grid.querySelectorAll('.now').forEach(function (x) { x.classList.remove('now'); }); rows.forEach(function (r, ri) { cells[ri][ii].classList.add('now'); }); }, Math.max(0, (when - c.currentTime) * 1000)); })(i, nextT);
        nextT += stepDur; k++;
      }
    }
    function stop() { if (timer) clearInterval(timer); timer = null; bPlay.textContent = '▶ 播放（循环）'; bPlay.classList.remove('playing'); grid.querySelectorAll('.now').forEach(function (x) { x.classList.remove('now'); }); }
    bPlay.addEventListener('click', function () {
      if (timer) { stop(); return; }
      var c = MT.audio.ensure(); if (!c) return; MT.stopAll(); k = 0; nextT = c.currentTime + 0.08; timer = setInterval(schedule, 25); schedule();
      bPlay.textContent = '■ 停止'; bPlay.classList.add('playing');
    });
    sl.addEventListener('input', function () { out.textContent = sl.value; });
    bClear.addEventListener('click', function () { grid.querySelectorAll('.mt-cell.on').forEach(function (x) { x.classList.remove('on', 'acc'); }); });
    MT.metronomes = (MT.metronomes || []).concat([{ stop: stop }]);
  }

  MT.registerX('.mt-ear', initEar);
  MT.registerX('.mt-drill', initDrill);
  MT.registerX('.mt-metronome', initMetronome);
  MT.registerX('.mt-rhythm', initRhythm);
  var _stopAll = MT.stopAll;
  MT.stopAll = function () { _stopAll(); (MT.metronomes || []).forEach(function (m) { try { m.stop(); } catch (e) { } }); };

  // expose helpers for part 2
  MT._x = { head: head, pick: pick, rootSelect: rootSelect, ivLabel: ivLabel, KIND3: KIND3, KIND7: KIND7, DEG_NAMES: DEG_NAMES, keyAcc: keyAcc, mid: mid };
})();

/* ---------------------------------------------------------------- part 2: circle, intervals, scales, chords, progressions */
(function () {
  'use strict';
  var MT = window.MT, U = MT.ui, X = MT._x;

  // ============================================================ circle of fifths
  var CIRCLE = [
    { M: 'C', m: 'a', n: 0 }, { M: 'G', m: 'e', n: 1 }, { M: 'D', m: 'b', n: 2 }, { M: 'A', m: '♯f', n: 3 },
    { M: 'E', m: '♯c', n: 4 }, { M: 'B', m: '♯g', n: 5, eM: '♭C', em: '♭a', en: -7 }, { M: '♯F', m: '♯d', n: 6, eM: '♭G', em: '♭e', en: -6 },
    { M: '♭D', m: '♭b', n: -5, eM: '♯C', em: '♯a', en: 7 }, { M: '♭A', m: 'f', n: -4 }, { M: '♭E', m: 'c', n: -3 },
    { M: '♭B', m: 'g', n: -2 }, { M: 'F', m: 'd', n: -1 }
  ];
  MT.CIRCLE = CIRCLE;
  function accTxt(n) { return n === 0 ? '无升降号' : (Math.abs(n) + (n > 0 ? '♯' : '♭')); }
  function initCircle(el) {
    var W = 520, cx = 260, cy = 260, R1 = 250, R2 = 180, R3 = 118, R4 = 68;
    var wrap = U.el('div', { 'class': 'mt-circle-wrap' }, el);
    var svg = U.svg('svg', { 'class': 'dg mt-circ', viewBox: '0 0 ' + W + ' ' + W, role: 'img', 'aria-label': '五度圈' }, wrap);
    var side = U.el('div', { 'class': 'mt-circle-side' }, wrap);
    var info = U.el('div', { 'class': 'mt-out' }, side, '点击圈上的任意一个调。');
    var sc = U.el('div', { 'class': 'mt-score' }, side);
    var ctl = U.el('div', { 'class': 'mt-ctl' }, side);
    var bScale = U.btn('▶ 听音阶', ctl), bChord = U.btn('▶ 听主和弦', ctl);
    var showMinor = U.data(el, 'minor', '1') !== '0';
    var sectors = [];
    function pt(r, a) { return [cx + r * Math.sin(a), cy - r * Math.cos(a)]; }
    CIRCLE.forEach(function (k, i) {
      var a0 = (i - 0.5) * Math.PI / 6, a1 = (i + 0.5) * Math.PI / 6;
      function ring(ro, ri, cls, role) {
        var p0 = pt(ro, a0), p1 = pt(ro, a1), p2 = pt(ri, a1), p3 = pt(ri, a0);
        var d = 'M' + p0 + ' A' + ro + ',' + ro + ' 0 0 1 ' + p1 + ' L' + p2 + ' A' + ri + ',' + ri + ' 0 0 0 ' + p3 + ' Z';
        var path = U.svg('path', { d: d, 'class': 'mt-sec ' + cls, 'data-i': i, 'data-role': role, tabindex: '0' }, svg);
        return path;
      }
      var outer = ring(R1, R2, 'maj', 'M'), inner = showMinor ? ring(R2, R3, 'min', 'm') : null;
      var pm = pt((R1 + R2) / 2, i * Math.PI / 6);
      U.svg('text', { x: pm[0], y: pm[1] + (k.eM ? -5 : 7), 'text-anchor': 'middle', 'class': 'mt-ck-M', 'data-i': i, 'data-role': 'M' }, svg, k.M);
      if (k.eM) U.svg('text', { x: pm[0], y: pm[1] + 17, 'text-anchor': 'middle', 'class': 'mt-ck-e', 'data-i': i, 'data-role': 'M' }, svg, '=' + k.eM);
      if (showMinor) {
        var pn = pt((R2 + R3) / 2, i * Math.PI / 6);
        U.svg('text', { x: pn[0], y: pn[1] + (k.em ? -6 : 6), 'text-anchor': 'middle', 'class': 'mt-ck-m', 'data-i': i, 'data-role': 'm' }, svg, k.m);
        if (k.em) U.svg('text', { x: pn[0], y: pn[1] + 14, 'text-anchor': 'middle', 'class': 'mt-ck-e', 'data-i': i, 'data-role': 'm' }, svg, '=' + k.em);
      }
      var pa = pt((R3 + R4) / 2 + 4, i * Math.PI / 6);
      U.svg('text', { x: pa[0], y: pa[1] + 5, 'text-anchor': 'middle', 'class': 'mt-ck-a' }, svg, k.n === 0 ? '0' : (Math.abs(k.n) + (k.n > 0 ? '♯' : '♭')) + (k.en ? '/' + Math.abs(k.en) + (k.en > 0 ? '♯' : '♭') : ''));
      sectors.push({ outer: outer, inner: inner, k: k });
    });
    U.svg('circle', { cx: cx, cy: cy, r: R4 - 6, 'class': 'mt-ccenter' }, svg);
    U.svg('text', { x: cx, y: cy - 6, 'text-anchor': 'middle', 'class': 'mt-ck-c' }, svg, '顺时针：上行纯五度');
    U.svg('text', { x: cx, y: cy + 14, 'text-anchor': 'middle', 'class': 'mt-ck-c' }, svg, '逆时针：上行纯四度');
    var sel = null;
    function choose(i, role) {
      var k = CIRCLE[i]; sel = { i: i, role: role };
      sectors.forEach(function (s, j) {
        [s.outer, s.inner].forEach(function (p) { if (p) p.classList.remove('sel', 'near'); });
        var dist = Math.min((j - i + 12) % 12, (i - j + 12) % 12);
        if (dist <= 1) { if (s.outer) s.outer.classList.add('near'); if (s.inner) s.inner.classList.add('near'); }
      });
      (role === 'M' ? sectors[i].outer : sectors[i].inner).classList.add('sel');
      svg.querySelectorAll('text[data-i]').forEach(function (t) { t.classList.toggle('on-sel', t.getAttribute('data-i') === String(i) && t.getAttribute('data-role') === role); });
      var tonic = role === 'M' ? k.M : k.m.toUpperCase().replace('♯', '♯').replace('♭', '♭');
      if (role === 'm') tonic = k.m.charAt(0) === '♯' || k.m.charAt(0) === '♭' ? k.m.charAt(0) + k.m.charAt(1).toUpperCase() : k.m.toUpperCase();
      var mode = role === 'M' ? 'major' : 'minor';
      var ks = MT.keySig(MT.parse(tonic, 4), mode);
      var accs = ks.accs.map(function (n) { return MT.name(n, 'zh', false); }).join(' ');
      var near = [CIRCLE[(i + 11) % 12], CIRCLE[(i + 1) % 12]];
      var nearTxt = role === 'M' ? (k.m + ' 小调（关系小调）、' + near[0].M + ' 大调、' + near[0].m + ' 小调、' + near[1].M + ' 大调、' + near[1].m + ' 小调')
        : (k.M + ' 大调（关系大调）、' + near[0].m + ' 小调、' + near[0].M + ' 大调、' + near[1].m + ' 小调、' + near[1].M + ' 大调');
      if (!showMinor) nearTxt = '逆时针方向的邻居 ' + near[0].M + ' 大调（少一个升号或多一个降号），顺时针方向的邻居 ' + near[1].M + ' 大调（多一个升号或少一个降号）';
      info.innerHTML = '<b>' + (role === 'M' ? tonic + ' 大调' : k.m + ' 小调') + '</b>　调号：' + (ks.count === 0 ? '无升降号' : Math.abs(ks.count) + ' 个' + (ks.count > 0 ? '升号' : '降号') + '（' + accs + '）') +
        '<br><span class="t3">' + (showMinor ? '近关系调（浅色高亮）：' : '五度圈上的邻居（浅色高亮）：') + nearTxt + '</span>';
      var scale = MT.scale(MT.parse(tonic, 4), mode === 'major' ? 'major' : 'natural_minor');
      var oct = scale[0].L >= 'A' && scale[0].L <= 'B' ? -1 : 0;
      scale = scale.map(function (n) { return { L: n.L, a: n.a, o: n.o + oct }; });
      scale.push({ L: scale[0].L, a: scale[0].a, o: scale[0].o + 1 });
      el.__scale = scale; el.__tonic = tonic; el.__mode = mode;
      var abc = MT.abcTune(MT.abcBody(scale, { key: tonic, mode: mode, len: '' }), { key: tonic, mode: mode });
      MT.showScore(sc, abc, { width: 330 });
    }
    svg.addEventListener('click', function (e) { var t = e.target.closest('.mt-sec'); if (t) choose(parseInt(t.getAttribute('data-i'), 10), t.getAttribute('data-role')); });
    svg.addEventListener('keydown', function (e) { var t = e.target.closest('.mt-sec'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); choose(parseInt(t.getAttribute('data-i'), 10), t.getAttribute('data-role')); } });
    bScale.addEventListener('click', function () { if (el.__scale) MT.playNotes(el.__scale, { tempo: 160 }); });
    bChord.addEventListener('click', function () {
      if (!el.__scale) return;
      var t = el.__scale[0];
      MT.playNotes(MT.chord(t, el.__mode === 'major' ? 'maj' : 'min'), { mode: 'chord' });
    });
    var start = U.data(el, 'start', 'C');
    var si = 0, srole = 'M';
    CIRCLE.forEach(function (k, i) { if (k.M === start) { si = i; srole = 'M'; } if (k.m === start) { si = i; srole = 'm'; } });
    choose(si, srole);
  }

  // ============================================================ interval explorer
  var IV_LIST = ['P1', 'm2', 'M2', 'A2', 'm3', 'M3', 'P4', 'A4', 'd5', 'P5', 'A5', 'm6', 'M6', 'd7', 'm7', 'M7', 'P8', 'm9', 'M9', 'm10', 'M10', 'P11', 'P12'];
  function half(semis) { var w = Math.floor(semis / 2); return semis % 2 ? (w ? w + '½' : '½') : String(w); }
  function initIntervals(el) {
    var mode = U.data(el, 'mode', 'build');
    X.head(el, U.data(el, 'title', mode === 'pick' ? '音程探索器 · 在键盘上点两个音' : '音程探索器 · 选一个起点和一个音程'));
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var panel = U.el('div', { 'class': 'mt-grid2' }, el);
    var left = U.el('div', {}, panel), right = U.el('div', {}, panel);
    var sc = U.el('div', { 'class': 'mt-score' }, left);
    var info = U.el('div', { 'class': 'mt-out' }, right);
    var pianoHost = U.el('div', {}, el);
    var piano = MT.piano(pianoHost, { from: 'C4', to: 'B5', labels: 'c', click: 'play' });
    var ctl2 = U.el('div', { 'class': 'mt-ctl' }, el);
    var bMel = U.btn('▶ 先后弹（旋律音程）', ctl2), bHar = U.btn('▶ 同时弹（和声音程）', ctl2);
    var cur = null;
    function show(a, b) {
      var iv = MT.interval(a, b), inv = MT.invertIv(iv);
      cur = [a, b];
      var cons = MT.consonance(iv), cz = { superperfect: '极完全协和', perfect: '完全协和', imperfect: '不完全协和', dissonant: '不协和' }[cons];
      info.innerHTML = '<div class="mt-big">' + iv.zh + '</div>' +
        '<div>' + U.nn(a) + ' → ' + U.nn(b) + '　英文缩写 ' + iv.en + '</div>' +
        '<div>度数：' + iv.num + '（字母 ' + a.L + '→' + b.L + ' 连头带尾数 ' + iv.num + ' 个）　半音数：' + iv.semis + '（音数 ' + half(iv.semis) + '）</div>' +
        '<div>协和程度：<span class="mt-tag c-' + cons + '">' + cz + '</span>　转位后：' + inv.zh + '</div>';
      var abc = MT.abcTune(MT.abcBody([a, b, [a, b]], { len: '2' }), {});
      MT.showScore(sc, abc, { width: 260 });
      piano.clear(); piano.mark([a], 's1', ['1']); piano.mark([b], 's2', ['2']);
    }
    if (mode === 'pick') {
      var spell = U.select([['sharp', '黑键按升号拼写'], ['flat', '黑键按降号拼写']], ctl, 'sharp');
      var first = null;
      info.textContent = '在下面的键盘上先点一个音，再点第二个音。';
      MT.showScore(sc, MT.abcTune('x4', {}), { width: 200, click: false });
      piano.onKey = function (m) {
        var n = MT.fromMidi(m, spell.value);
        if (!first) { first = n; piano.clear(); piano.mark([n], 's1', ['1']); info.textContent = '第一个音：' + U.nn(n) + '。再点第二个音。'; }
        else { show(first, n); first = null; }
      };
    } else {
      var rs = X.rootSelect(ctl, U.data(el, 'root', 'C'));
      var octSel = U.select([['4', '第 4 组（C4–B4）'], ['3', '第 3 组']], ctl, '4');
      var is = U.select(IV_LIST.map(function (c) { return [c, X.ivLabel(c) + ' (' + c + ')']; }), ctl, U.data(el, 'interval', 'M3'));
      var ds = U.select([['up', '向上'], ['down', '向下']], ctl, 'up');
      var upd = function () {
        var a = MT.parse(rs.value, parseInt(octSel.value, 10));
        var b;
        try { b = MT.transpose(a, is.value, ds.value === 'up'); } catch (e) { info.textContent = '这个组合需要三重升降号，换一个吧。'; return; }
        if (ds.value === 'down') show(b, a); else show(a, b);
      };
      [rs, octSel, is, ds].forEach(function (s) { s.addEventListener('change', upd); });
      upd();
    }
    bMel.addEventListener('click', function () { if (cur) MT.playNotes(cur, { dur: 1.3 }); });
    bHar.addEventListener('click', function () { if (cur) MT.playNotes(cur, { mode: 'chord' }); });
  }

  // ============================================================ scale explorer
  function initScales(el) {
    var kinds = U.data(el, 'kinds', 'major natural_minor harmonic_minor melodic_minor_asc').split(/\s+/);
    X.head(el, U.data(el, 'title', '音阶探索器'));
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var rs = X.rootSelect(ctl, U.data(el, 'tonic', 'C'), U.data(el, 'tonics', null) ? U.data(el, 'tonics').split(/\s+/) : null);
    var ks = U.select(kinds.map(function (k) { return [k, MT.SCALES[k][1]]; }), ctl, U.data(el, 'kind', kinds[0]));
    var sigL = U.el('label', { 'class': 'mt-chk' }, ctl, ''); var sig = U.el('input', { type: 'checkbox' }, sigL); sigL.appendChild(document.createTextNode(' 用调号记写'));
    sig.checked = U.data(el, 'keysig', '0') === '1';
    var sc = U.el('div', { 'class': 'mt-score' }, el);
    var pianoHost = U.el('div', {}, el);
    var tbl = U.el('div', { 'class': 'mt-tblbox' }, el);
    var ctl2 = U.el('div', { 'class': 'mt-ctl' }, el);
    var bUp = U.btn('▶ 上行', ctl2), bDown = U.btn('▶ 下行', ctl2), bBoth = U.btn('▶ 上行 + 下行', ctl2);
    var cur = null;
    function upd() {
      var t = MT.parse(rs.value, 4);
      if (t.L === 'A' || t.L === 'B' || (t.L === 'G' && t.a > 0)) t.o = 3;
      var kind = ks.value, notes = MT.scale(t, kind);
      notes.push({ L: notes[0].L, a: notes[0].a, o: notes[0].o + 1 });
      var desc = null;
      if (kind === 'melodic_minor_asc') desc = MT.scale(t, 'natural_minor').concat([{ L: t.L, a: t.a, o: t.o + 1 }]).reverse();
      if (kind === 'melodic_major_desc') { desc = MT.scale(t, 'melodic_major_desc').concat([{ L: t.L, a: t.a, o: t.o + 1 }]).reverse(); notes = MT.scale(t, 'major').concat([{ L: t.L, a: t.a, o: t.o + 1 }]); }
      cur = { up: notes, down: desc || notes.slice().reverse() };
      var keyName = null, modeName = 'major';
      var mainKind = /minor|aeolian/.test(kind) ? 'minor' : 'major';
      if (sig.checked && (kind === 'major' || /minor/.test(kind))) { keyName = rs.value; modeName = mainKind; }
      var body = MT.abcBody(cur.up, { key: keyName, mode: modeName, len: '' });
      var body2 = MT.abcBody(cur.down, { key: keyName, mode: modeName, len: '' });
      var anno = []; for (var q = 1; q < notes.length; q++) anno.push(MT.stepLabel(notes[q - 1], notes[q]));
      var abc = MT.abcTune(body + ' | ' + body2, { key: keyName, mode: modeName });
      MT.showScore(sc, abc, { width: 600 });
      pianoHost.innerHTML = '';
      var lo = MT.midi(notes[0]) - (MT.isBlack(MT.midi(notes[0])) ? 1 : 0);
      var p = MT.piano(pianoHost, { from: MT.fromMidi(lo - 0), to: MT.fromMidi(MT.midi(notes[notes.length - 1]) + 1), labels: 'white', steps: true, whiteW: 32 });
      var cnNames = CN_MODE_NAMES[kind];
      p.mark(notes, 's1', notes.map(function (n, i) { return i < notes.length - 1 ? (cnNames ? cnNames[i] : String(i + 1)) : (cnNames ? cnNames[0] : '1'); }));
      p.steps(notes);
      var rows = notes.slice(0, notes.length - 1).map(function (n, i) {
        var iv = MT.interval(notes[0], n);
        var degName = notes.length === 8 ? X.DEG_NAMES[i] : (cnNames ? cnNames[i] : '');
        if (notes.length === 8 && i === 6 && MT.interval(notes[0], n).semis === 10) degName = '下主音（离主音全音，不是导音）';
        return '<tr><td>' + (cnNames ? ('第 ' + (i + 1) + ' 音') : ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'][i]) + '</td><td>' + U.nn(n, false) + '</td><td>' + degName + '</td><td>' + iv.zh + '</td><td class="num">' + (i < anno.length ? anno[i] : '') + '</td></tr>';
      }).join('');
      tbl.innerHTML = '<table class="tbl mt-small"><thead><tr><th>' + (cnNames ? '顺序' : '级') + '</th><th>音名</th><th>' + (cnNames ? '五声名称' : '音级名称') + '</th><th>与主音的音程</th><th class="num">到下一音</th></tr></thead><tbody>' + rows + '</tbody></table>';
    }
    [rs, ks, sig].forEach(function (s) { s.addEventListener('change', upd); });
    bUp.addEventListener('click', function () { if (cur) MT.playNotes(cur.up, { tempo: 150 }); });
    bDown.addEventListener('click', function () { if (cur) MT.playNotes(cur.down, { tempo: 150 }); });
    bBoth.addEventListener('click', function () { if (cur) MT.playNotes(cur.up.concat(cur.down.slice(1)), { tempo: 150 }); });
    upd();
  }

  var CN_FIVE = ['宫', '商', '角', '徵', '羽'];
  function rot(k) { return CN_FIVE.slice(k).concat(CN_FIVE.slice(0, k)); }
  var CN_MODE_NAMES = { gong: rot(0), shang: rot(1), jue: rot(2), zhi: rot(3), yu: rot(4), major_pentatonic: rot(0), minor_pentatonic: rot(4) };
  // ============================================================ chord explorer
  var TONE_NAMES = ['根音', '三音', '五音', '七音', '九音'];
  var TONE_COLORS = ['s1', 's3', 's4', 's5', 's7'];
  function initChords(el) {
    var kinds = U.data(el, 'kinds', 'maj min aug dim').split(/\s+/);
    X.head(el, U.data(el, 'title', '和弦探索器'));
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var rs = X.rootSelect(ctl, U.data(el, 'root', 'C'));
    var ks = U.select(kinds.map(function (k) { return [k, (MT.CHORDS[k][1]) + '（以 C 为根音写作 C' + MT.CHORDS[k][2] + '）']; }), ctl, U.data(el, 'kind', kinds[0]));
    var maxInv = Math.max.apply(null, kinds.map(function (k) { return MT.CHORDS[k][0].split(' ').length; })) - 1;
    var invNames = ['原位', '第一转位', '第二转位', '第三转位'];
    var is = U.select(invNames.slice(0, maxInv + 1).map(function (nm, i) { return [String(i), nm]; }), ctl, '0');
    if (U.data(el, 'inv', '1') === '0') is.style.display = 'none';
    var panel = U.el('div', { 'class': 'mt-grid2' }, el);
    var sc = U.el('div', { 'class': 'mt-score' }, panel);
    var info = U.el('div', { 'class': 'mt-out' }, panel);
    var pianoHost = U.el('div', {}, el);
    var ctl2 = U.el('div', { 'class': 'mt-ctl' }, el);
    var bBlock = U.btn('▶ 柱式（同时）', ctl2), bArp = U.btn('▶ 分解（依次）', ctl2);
    var cur = null;
    function upd() {
      var kind = ks.value, n = MT.CHORDS[kind][0].split(' ').length, inv = Math.min(parseInt(is.value, 10), n - 1);
      var root = MT.parse(rs.value, 4); if (root.L >= 'G' || (root.L === 'F' && root.a > 0)) root.o = 3;
      var base = MT.chord(root, kind, 0), ns = MT.chord(root, kind, inv);
      cur = ns;
      var roles = ns.map(function (x) { var k = base.findIndex(function (b) { return b.L === x.L && b.a === x.a; }); return k; });
      var stack = []; for (var i = 1; i < base.length; i++) stack.push(MT.interval(base[i - 1], base[i]).zh);
      var bassRole = TONE_NAMES[roles[0]];
      var abc = MT.abcTune(MT.abcBody([ns, null].concat(ns), { len: '', lens: ['2', '', '', '', '', ''].slice(0, ns.length + 2) }), {});
      MT.showScore(sc, abc, { width: 300 });
      var sym = MT.chordSymbol(root, kind) + (inv ? '/' + MT.name(ns[0], 'en', false) : '');
      var figs = base.length === 3 ? ['（记作 5/3，通常省略）', '（六和弦，记作 6）', '（四六和弦，记作 6/4）'] : (base.length === 4 ? ['（记作 7）', '（五六和弦，记作 6/5）', '（三四和弦，记作 4/3）', '（二和弦，记作 2 或 4/2）'] : ['', '', '', '', '']);
      info.innerHTML = '<div class="mt-big">' + sym + '</div><div>' + MT.CHORDS[kind][1] + '　' + invNames[inv] + (figs[inv] || '') + '，低音是' + bassRole + '</div>' +
        '<div>组成音（从根音往上）：' + base.map(function (x, i) { return '<span class="t-' + TONE_COLORS[i] + '">' + U.nn(x, false) + '（' + TONE_NAMES[i] + '）</span>'; }).join('　') + '</div>' +
        '<div>三度叠置：' + stack.join(' + ') + '</div>';
      pianoHost.innerHTML = '';
      var p = MT.piano(pianoHost, { from: 'C3', to: 'C6', labels: 'c', whiteW: 26, height: 120 });
      ns.forEach(function (x, i) { p.mark([x], TONE_COLORS[roles[i]], [['根', '三', '五', '七', '九'][roles[i]]]); });
    }
    [rs, ks, is].forEach(function (s) { s.addEventListener('change', upd); });
    bBlock.addEventListener('click', function () { if (cur) MT.playNotes(cur, { mode: 'chord' }); });
    bArp.addEventListener('click', function () { if (cur) MT.playNotes(cur.concat([cur]).slice(0, cur.length), { tempo: 160 }); });
    upd();
  }

  // ============================================================ progression player
  var FUNC_CLS = { T: 's1', S: 's6', D: 's8' };
  function voiceLead(prev, chord) {   // choose an octave placement of chord tones near prev (close position, C4..C5 area)
    var pcs = chord.map(MT.midi).map(function (m) { return ((m % 12) + 12) % 12; });
    var best = null;
    for (var base = 52; base <= 66; base++) {   // lowest voice candidates
      var cand = [], ok = true;
      // build close voicing starting from some chord tone >= base
      for (var r = 0; r < pcs.length; r++) {
        var order = pcs.slice(r).concat(pcs.slice(0, r)), v = [], last = base - 1;
        order.forEach(function (pc) { var m = last + 1; while (((m % 12) + 12) % 12 !== pc) m++; v.push(m); last = m; });
        if (v[0] !== base) continue;
        cand.push(v);
      }
      cand.forEach(function (v) {
        var cost = 0;
        if (prev) { var s = v.slice().sort(), q = prev.slice().sort(); for (var i = 0; i < Math.min(s.length, q.length); i++) cost += Math.abs(s[i] - q[i]); }
        else cost = Math.abs(v[0] - 60);
        if (v[v.length - 1] > 79) cost += 20;
        if (!best || cost < best.cost) best = { v: v, cost: cost };
      });
      void ok;
    }
    return best ? best.v : chord.map(MT.midi);
  }
  function initProg(el) {
    var key = U.data(el, 'key', 'C'), mode = U.data(el, 'mode', 'major'), progTimbre = U.data(el, 'timbre', 'piano');
    var chords = U.data(el, 'chords', 'I IV V I').split(/\s+/), bpm = U.num(el, 'bpm', 84), beats = U.num(el, 'beats', 4);
    X.head(el, U.data(el, 'title', '和弦进行播放器'));
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var bPlay = U.btn('▶ 播放进行', ctl, 'on');
    var keySel = X.rootSelect(ctl, key, mode === 'minor' ? ['A', 'E', 'B', 'D', 'G', 'C', 'F'] : ['C', 'G', 'D', 'A', 'F', '♭B', '♭E', 'E']);
    var stSel = U.select([['block', '柱式和弦'], ['arp', '分解和弦'], ['alberti', '阿尔贝蒂低音'], ['waltz', '圆舞曲（低音—和弦—和弦，每个和弦 3 拍）'], ['march', '进行曲（低音—和弦交替）'], ['pop', '流行伴奏']], ctl, U.data(el, 'style', 'block'));
    var lab = U.el('label', { 'class': 'mt-tempo' }, ctl, '速度 ♩= ');
    var sl = U.el('input', { type: 'range', min: '40', max: '160', value: String(bpm) }, lab);
    var out = U.el('span', { 'class': 'mt-tempo-v' }, lab, String(bpm));
    var chipsBox = U.el('div', { 'class': 'mt-chips' }, el);
    var edit = U.data(el, 'edit', '0') === '1';
    var pal = edit ? U.el('div', { 'class': 'mt-ctl mt-pal' }, el) : null;
    var note = U.el('div', { 'class': 'mt-out' }, el, '');
    var melody = U.data(el, 'melody', null);
    var h = null;
    function parseTok(tok) {   // "V7*2:D" -> {rn:'V7', beats:2, f:'D'}
      var m = /^(.*?)(?:\*(\d+(?:\.\d+)?))?(?::([TSD]))?$/.exec(tok);
      return { rn: m[1], beats: m[2] ? parseFloat(m[2]) : null, f: m[3] || null };
    }
    function info(tok) {
      var pt = parseTok(tok), rn = pt.rn;
      var c = MT.romanToChord(rn, keySel.value, mode);
      var notes = MT.chord(c.root, c.kind, 0);
      var head = rn.split('/')[0];   // for applied chords (V/V, ii7/V) the function is read from the numeral before the slash
      var deg = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'].indexOf(head.replace(/^[#b♯♭]/, '').replace(/[^IViv].*$/, '').toUpperCase());
      var f = deg >= 0 ? MT.funcOf(deg) : 'T';
      if (/^[b♭]/.test(rn)) f = 'S';
      if (pt.f) f = pt.f;
      return { rn: rn, c: c, notes: notes, beats: pt.beats, sym: MT.chordSymbol(c.root, c.kind) + (c.inv ? '/' + MT.name(MT.chord(c.root, c.kind, c.inv)[0], 'en', false) : ''), f: f };
    }
    function render() {
      chipsBox.innerHTML = '';
      chords.forEach(function (rn, i) {
        var d; try { d = info(rn); } catch (e) { d = { rn: rn, sym: '?', f: 'T' }; }
        var chip = U.el('span', { 'class': 'mt-chip f-' + d.f, 'data-i': i }, chipsBox, '');
        U.el('b', {}, chip, d.rn); U.el('span', {}, chip, d.sym + (d.beats ? '　×' + d.beats + '拍' : ''));
        U.el('small', {}, chip, { T: '主', S: '下属', D: '属' }[d.f]);
        if (edit) { var x = U.el('button', { type: 'button', 'class': 'mt-chip-x', title: '删除' }, chip, '×'); x.addEventListener('click', function () { chords.splice(i, 1); render(); }); }
      });
      note.textContent = '颜色：蓝 = 主功能（T），绿 = 下属功能（S），红 = 属功能（D）。';
    }
    if (edit) {
      var palette = mode === 'minor' ? ['i', 'ii°', 'III', 'iv', 'V', 'V7', 'VI', 'VII', 'vii°'] : ['I', 'ii', 'iii', 'IV', 'V', 'V7', 'vi', 'vii°'];
      U.el('span', { 'class': 'lab' }, pal, '点击添加：');
      palette.forEach(function (rn) { var b = U.btn(rn, pal); b.addEventListener('click', function () { if (chords.length < 16) { chords.push(rn); render(); } }); });
      var bc = U.btn('清空', pal); bc.addEventListener('click', function () { chords = []; render(); });
      var br = U.btn('恢复示例', pal); var orig = chords.slice(); br.addEventListener('click', function () { chords = orig.slice(); render(); });
    }
    bPlay.addEventListener('click', function () {
      if (h && h.playing) { h.stop(); return; }
      var beat = 60 / parseFloat(sl.value), evs = [], prev = null, style = stSel.value, tBeats = 0;
      chords.forEach(function (rn, i) {
        var d = info(rn), v = voiceLead(prev, MT.chord(d.c.root, d.c.kind, 0)); prev = v;
        var nb = d.beats || (style === 'waltz' && !el.hasAttribute('data-beats') ? 3 : beats);
        var t0 = tBeats * beat, rootM = MT.midi(d.c.root) % 12, bass = 36 + rootM + (rootM > 7 ? -12 : 0) + 12;
        tBeats += nb;
        if (d.c.inv) { var bn = MT.chord(d.c.root, d.c.kind, d.c.inv)[0]; var bm = MT.midi(bn) % 12; bass = 36 + bm + (bm > 7 ? -12 : 0) + 12; }
        var on = (function (k) { return function () { chipsBox.querySelectorAll('.mt-chip').forEach(function (c) { c.classList.toggle('now', parseInt(c.getAttribute('data-i'), 10) === k); }); }; })(i);
        evs.push({ t: t0, dur: 0.01, silent: true, on: on });
        var len = nb * beat;
        if (style === 'block') {
          for (var kb = 0; kb < nb; kb += 4) {   // re-strike each bar: piano tones decay
            var seg = Math.min(4, nb - kb) * beat, tb = t0 + kb * beat, vk = kb ? 0.38 : 0.5;
            v.forEach(function (m) { evs.push({ t: tb, dur: seg * 0.95, midi: m, vel: vk, timbre: progTimbre }); });
            evs.push({ t: tb, dur: seg * 0.95, midi: bass, vel: vk + 0.05, timbre: progTimbre });
          }
        }
        else if (style === 'arp') { var seq = [bass].concat(v).concat([v[1]]); for (var k = 0; k < nb * 2; k++) evs.push({ t: t0 + k * beat / 2, dur: beat * 0.9, midi: seq[k % seq.length], vel: 0.5 }); }
        else if (style === 'alberti') { var al = [v[0], v[2], v[1], v[2]]; for (var k2 = 0; k2 < nb * 2; k2++) evs.push({ t: t0 + k2 * beat / 2, dur: beat * 0.45, midi: al[k2 % 4] - 12, vel: 0.45 }); }
        else if (style === 'waltz') { for (var k3 = 0; k3 < nb; k3++) { if (k3 % 3 === 0) evs.push({ t: t0 + k3 * beat, dur: beat * 0.9, midi: bass, vel: 0.6 }); else v.forEach(function (m) { evs.push({ t: t0 + k3 * beat, dur: beat * 0.6, midi: m, vel: 0.35 }); }); } }
        else if (style === 'march') { for (var k5 = 0; k5 < nb; k5++) { if (k5 % 2 === 0) evs.push({ t: t0 + k5 * beat, dur: beat * 0.8, midi: k5 % 4 === 0 ? bass : bass + 7, vel: 0.6 }); else v.forEach(function (m) { evs.push({ t: t0 + k5 * beat, dur: beat * 0.45, midi: m, vel: 0.38 }); }); } }
        else { for (var k4 = 0; k4 < nb; k4++) { evs.push({ t: t0 + k4 * beat, dur: beat * 0.9, midi: bass, vel: k4 % 2 ? 0.35 : 0.6 }); v.forEach(function (m) { evs.push({ t: t0 + k4 * beat + beat / 2, dur: beat * 0.4, midi: m, vel: 0.35 }); }); } }
      });
      if (melody) {
        var sq = MT.seqParse(melody);
        sq.forEach(function (st) { st.notes.forEach(function (n) { evs.push({ t: st.t * beat, dur: st.beats * beat * 0.95, midi: MT.midi(n), vel: 0.75 }); }); });
      }
      bPlay.textContent = '■ 停止'; bPlay.classList.add('playing');
      var done = function () { bPlay.textContent = '▶ 播放进行'; bPlay.classList.remove('playing'); chipsBox.querySelectorAll('.now').forEach(function (c) { c.classList.remove('now'); }); };
      h = MT.play(evs, { onEnd: done, onStop: done });
    });
    keySel.addEventListener('change', render);
    sl.addEventListener('input', function () { out.textContent = sl.value; });
    render();
  }

  MT.registerX('.mt-circle', initCircle);
  MT.registerX('.mt-intervals', initIntervals);
  MT.registerX('.mt-scales', initScales);
  MT.registerX('.mt-chords', initChords);
  MT.registerX('.mt-prog', initProg);
  MT.voiceLead = voiceLead;
})();

/* ---------------------------------------------------------------- part 3: acoustics (tone, timbre, harmonics, tuning) + motif lab */
(function () {
  'use strict';
  var MT = window.MT, U = MT.ui, X = MT._x;

  /* a sustained, live-controllable voice */
  function liveVoice(type, f, amp, amps) {
    var c = MT.audio.ensure(); if (!c) return null;
    var o = c.createOscillator(), g = c.createGain();
    if (amps) o.setPeriodicWave(MT.audio.wave('custom', amps)); else o.type = type || 'sine';
    o.frequency.value = f; g.gain.value = 0;
    o.connect(g); g.connect(MT.audio.dry || MT.audio.master);
    o.start();
    g.gain.setTargetAtTime(amp, c.currentTime, 0.02);
    return {
      o: o, g: g,
      set: function (f2, a2) { if (f2) o.frequency.setTargetAtTime(f2, c.currentTime, 0.015); if (a2 !== undefined) g.gain.setTargetAtTime(a2, c.currentTime, 0.03); },
      wave: function (t, amps2) { if (amps2) o.setPeriodicWave(MT.audio.wave('custom', amps2)); else o.type = t; },
      stop: function () { g.gain.setTargetAtTime(0, c.currentTime, 0.03); try { o.stop(c.currentTime + 0.25); } catch (e) { } }
    };
  }
  function nearestNote(f) {
    var m = 69 + 12 * Math.log(f / MT.A4) / Math.LN2, r = Math.round(m), cents = Math.round((m - r) * 100);
    return { m: r, cents: cents };
  }
  function drawWave(svg, amps, cycles, ampScale, W, H) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    U.svg('line', { x1: 0, y1: H / 2, x2: W, y2: H / 2, 'class': 'axis' }, svg);
    var pts = [], N = 400, mx = 0, vals = [];
    for (var i = 0; i <= N; i++) {
      var t = i / N * cycles * 2 * Math.PI, v = 0;
      for (var k = 1; k < amps.length; k++) v += amps[k] * Math.sin(k * t);
      vals.push(v); mx = Math.max(mx, Math.abs(v));
    }
    vals.forEach(function (v, i) { pts.push((i / N * W).toFixed(1) + ',' + (H / 2 - v / (mx || 1) * (H / 2 - 6) * ampScale).toFixed(1)); });
    U.svg('polyline', { points: pts.join(' '), 'class': 'ln2 k-s1', fill: 'none' }, svg);
  }
  var SHAPES = {
    sine: [0, 1], square: [0, 1, 0, 1 / 3, 0, 1 / 5, 0, 1 / 7, 0, 1 / 9, 0, 1 / 11, 0, 1 / 13],
    sawtooth: [0, 1, 1 / 2, 1 / 3, 1 / 4, 1 / 5, 1 / 6, 1 / 7, 1 / 8, 1 / 9, 1 / 10, 1 / 11, 1 / 12],
    triangle: [0, 1, 0, -1 / 9, 0, 1 / 25, 0, -1 / 49, 0, 1 / 81]
  };

  // ============================================================ tone generator
  function initTone(el) {
    var show = U.data(el, 'controls', 'freq amp wave').split(/\s+/);
    X.head(el, U.data(el, 'title', '纯音发生器'));
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var bOn = U.btn('▶ 发声', ctl, 'on');
    var f0 = U.num(el, 'freq', 440), a0 = U.num(el, 'db', -12);
    var rowF = U.el('div', { 'class': 'mt-row' }, el), rowA = U.el('div', { 'class': 'mt-row' }, el), rowW = U.el('div', { 'class': 'mt-row' }, el);
    U.el('span', { 'class': 'lab' }, rowF, '频率');
    var sf = U.el('input', { type: 'range', min: '0', max: '1000', value: '0' }, rowF);
    var of = U.el('span', { 'class': 'mt-tempo-v' }, rowF, '');
    U.el('span', { 'class': 'lab' }, rowA, '响度');
    var sa = U.el('input', { type: 'range', min: '-40', max: '0', step: '1', value: String(a0) }, rowA);
    var oa = U.el('span', { 'class': 'mt-tempo-v' }, rowA, '');
    U.el('span', { 'class': 'lab' }, rowW, '波形');
    var ws = U.select([['sine', '正弦波（纯音）'], ['triangle', '三角波'], ['square', '方波'], ['sawtooth', '锯齿波']], rowW, U.data(el, 'wave', 'sine'));
    if (show.indexOf('freq') < 0) rowF.style.display = 'none';
    if (show.indexOf('amp') < 0) rowA.style.display = 'none';
    if (show.indexOf('wave') < 0) rowW.style.display = 'none';
    var W = 640, H = 120;
    var svg = U.svg('svg', { 'class': 'dg mt-wave', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '波形' }, el);
    var cap = U.el('div', { 'class': 'mt-out' }, el, '');
    var FMIN = 55, FMAX = 1760;
    function f2s(f) { return Math.round(1000 * Math.log(f / FMIN) / Math.log(FMAX / FMIN)); }
    function s2f(s) { return FMIN * Math.pow(FMAX / FMIN, s / 1000); }
    sf.value = String(f2s(f0));
    var v = null;
    function amp() { return 0.35 * Math.pow(10, parseFloat(sa.value) / 20); }
    function upd() {
      var f = s2f(parseFloat(sf.value)), nn = nearestNote(f), n = MT.fromMidi(nn.m, 'sharp');
      of.textContent = f.toFixed(1) + ' Hz（最接近 ' + U.nn(n) + (nn.cents ? '，' + (nn.cents > 0 ? '高' : '低') + Math.abs(nn.cents) + ' 音分' : '') + '）';
      oa.textContent = sa.value + ' dB（相对最大音量）';
      var cycles = Math.max(1, Math.min(14, f / 110 * 2));
      drawWave(svg, SHAPES[ws.value], cycles, Math.pow(10, parseFloat(sa.value) / 20), W, H);
      cap.textContent = '图中画的是空气的“气压随时间的变化”，横轴是时间（固定的一小段），纵轴是气压偏离平常值的大小（振幅）。频率越高，同样一段时间里波峰越多；音量越大，波越“高”。当前画出了约 ' + cycles.toFixed(1) + ' 个周期（仅示意）。';
      if (v) { v.set(f, amp()); v.wave(ws.value); }
    }
    bOn.addEventListener('click', function () {
      if (v) { v.stop(); v = null; bOn.textContent = '▶ 发声'; bOn.classList.remove('playing'); return; }
      MT.stopAll();
      v = liveVoice(ws.value, s2f(parseFloat(sf.value)), amp());
      bOn.textContent = '■ 停止'; bOn.classList.add('playing');
      MT.metronomes = (MT.metronomes || []).concat([{ stop: function () { if (v) { v.stop(); v = null; bOn.textContent = '▶ 发声'; bOn.classList.remove('playing'); } } }]);
    });
    [sf, sa].forEach(function (s) { s.addEventListener('input', upd); });
    ws.addEventListener('change', upd);
    upd();
  }

  // ============================================================ timbre lab (additive synthesis)
  var TIMBRE_PRESETS = {
    '纯音（只有基音）': [1, 0, 0, 0, 0, 0, 0, 0],
    '像长笛（泛音很少）': [1, 0.25, 0.08, 0.03, 0, 0, 0, 0],
    '像单簧管（奇数号分音多）': [1, 0, 0.55, 0, 0.35, 0, 0.2, 0],
    '像小号（泛音丰富）': [1, 0.8, 0.65, 0.55, 0.42, 0.3, 0.2, 0.12],
    '锯齿波（1/n）': [1, 0.5, 0.333, 0.25, 0.2, 0.167, 0.143, 0.125]
  };
  function initTimbre(el) {
    X.head(el, U.data(el, 'title', '音色实验室：把泛音一层层叠起来'));
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var bOn = U.btn('▶ 发声', ctl, 'on');
    var ps = U.select(Object.keys(TIMBRE_PRESETS).map(function (k) { return [k, k]; }), ctl, Object.keys(TIMBRE_PRESETS)[0]);
    var fs = U.select([['110', '基音 110 Hz（A2）'], ['220', '基音 220 Hz（A3）'], ['440', '基音 440 Hz（A4）']], ctl, '220');
    var box = U.el('div', { 'class': 'mt-sliders' }, el), sl = [];
    for (var k = 0; k < 8; k++) {
      var col = U.el('label', { 'class': 'mt-vs' }, box, '');
      var s = U.el('input', { type: 'range', min: '0', max: '100', value: '0', 'aria-label': '第' + (k + 1) + '分音' }, col);
      U.el('span', {}, col, k === 0 ? '基音' : '第' + (k + 1) + '分音');
      U.el('span', { 'class': 't3' }, col, '×' + (k + 1));
      sl.push(s);
    }
    var W = 640, H = 120;
    var svg = U.svg('svg', { 'class': 'dg mt-wave', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '合成波形' }, el);
    var cap = U.el('div', { 'class': 'mt-out' }, el, '');
    var v = null;
    function amps() { var a = [0]; sl.forEach(function (s) { a.push(parseFloat(s.value) / 100); }); return a; }
    function upd() {
      var a = amps(); drawWave(svg, a, 3, 1, W, H);
      var f = parseFloat(fs.value);
      cap.textContent = '各分音频率：' + sl.map(function (s, i) { return (f * (i + 1)) + ' Hz'; }).slice(0, 5).join('、') + '…　波形不同，但它们的“周期”都和基音相同，所以听起来音高不变，只是音色在变。';
      if (v) { if (a.slice(1).some(function (x) { return x > 0; })) v.wave(null, a); v.set(f); }
    }
    function preset() { var p = TIMBRE_PRESETS[ps.value]; sl.forEach(function (s, i) { s.value = String(Math.round(p[i] * 100)); }); upd(); }
    bOn.addEventListener('click', function () {
      if (v) { v.stop(); v = null; bOn.textContent = '▶ 发声'; bOn.classList.remove('playing'); return; }
      MT.stopAll();
      var a = amps(); if (!a.slice(1).some(function (x) { return x > 0; })) { sl[0].value = '100'; a = amps(); }
      v = liveVoice(null, parseFloat(fs.value), 0.12, a);
      bOn.textContent = '■ 停止'; bOn.classList.add('playing');
      MT.metronomes = (MT.metronomes || []).concat([{ stop: function () { if (v) { v.stop(); v = null; bOn.textContent = '▶ 发声'; bOn.classList.remove('playing'); } } }]);
    });
    sl.forEach(function (s) { s.addEventListener('input', upd); });
    ps.addEventListener('change', preset); fs.addEventListener('change', upd);
    preset();
  }

  // ============================================================ harmonic series
  var STEP_NAMES = { 1: '小二度', 2: '大二度', 3: '小三度', 4: '大三度', 5: '纯四度', 7: '纯五度', 12: '纯八度' };
  function stepName(k) {   // interval between partial k-1 and k, described against 12-TET
    var c = 1200 * Math.log(k / (k - 1)) / Math.LN2, n = Math.round(c / 100), dev = c - 100 * n, nm = STEP_NAMES[n] || (n + ' 个半音');
    var base = k + ':' + (k - 1) + ' = ' + c.toFixed(1) + ' 音分，';
    if (Math.abs(dev) < 2.5) return base + nm;
    if (Math.abs(dev) <= 20) return base + nm + '（比平均律' + (dev > 0 ? '宽 ' : '窄 ') + Math.abs(dev).toFixed(0) + ' 音分）';
    if (Math.abs(dev) < 40) return base + '≈ ' + nm + '（' + (dev > 0 ? '宽 ' : '窄 ') + Math.abs(dev).toFixed(0) + ' 音分）';
    var lo = STEP_NAMES[Math.floor(c / 100)] || '', hi = STEP_NAMES[Math.ceil(c / 100)] || '';
    return base + '介于' + lo + '与' + hi + '之间';
  }
  function initHarmonics(el) {
    var fund = MT.parse(U.data(el, 'fund', 'C2')), n = U.num(el, 'n', 16);
    X.head(el, U.data(el, 'title', '泛音列探索器'));
    var f0 = MT.freq(fund);
    var sc = U.el('div', { 'class': 'mt-score' }, el);
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var bSeq = U.btn('▶ 依次播放各分音', ctl), bSum = U.btn('▶ 一层层叠加', ctl), bTone = U.btn('▶ 听复合音（全部同时）', ctl);
    var tbl = U.el('div', { 'class': 'mt-tblbox' }, el);
    var rows = [], notes = [], anno = [];
    for (var k = 1; k <= n; k++) {
      var f = f0 * k, nn = nearestNote(f), note = MT.fromMidi(nn.m, (k === 7 || k === 13 || k === 14) ? 'flat' : 'sharp');
      notes.push(note); anno.push(String(k));
      rows.push('<tr data-k="' + k + '"><td class="num">' + k + '</td><td class="num">' + f.toFixed(1) + '</td><td>' + U.nn(note) + '</td><td class="num">' + (nn.cents > 0 ? '+' : (nn.cents < 0 ? '−' : '')) + Math.abs(nn.cents) + '</td><td>' + (k > 1 ? stepName(k) : '（基音）') + '</td><td><button type="button" class="mt-mini" data-k="' + k + '">♪</button></td></tr>');
    }
    var trebleIdx = notes.findIndex(function (x) { return MT.midi(x) >= 60; });
    var bassPart = notes.slice(0, trebleIdx), treblePart = notes.slice(trebleIdx);
    var abc = 'X:1\nM:none\nL:1/4\nK:C\n%%score {RH LH}\nV:RH clef=treble\nV:LH clef=bass\n[V:RH] ' +
      bassPart.map(function () { return 'x'; }).join(' ') + ' ' + MT.abcBody(treblePart, { anno: anno.slice(trebleIdx) }) + ' |]\n[V:LH] ' +
      MT.abcBody(bassPart, { anno: anno.slice(0, trebleIdx), annoPos: '_' }) + ' ' + treblePart.map(function () { return 'x'; }).join(' ') + ' |]\n';
    MT.showScore(sc, abc, { width: 640 });
    tbl.innerHTML = '<table class="tbl mt-small"><thead><tr><th class="num">分音序号</th><th class="num">频率 (Hz)</th><th>最接近的音</th><th class="num">偏差（音分）</th><th>与上一个分音的音程</th><th>听</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>';
    tbl.addEventListener('click', function (e) { var b = e.target.closest('button[data-k]'); if (b) { var k = parseInt(b.getAttribute('data-k'), 10); MT.play([{ t: 0, dur: 1.4, freq: f0 * k, vel: 0.6, timbre: 'sine' }], {}); } });
    bSeq.addEventListener('click', function () { var evs = []; for (var k = 1; k <= n; k++) evs.push({ t: (k - 1) * 0.42, dur: 0.4, freq: f0 * k, vel: 0.6, timbre: 'sine' }); MT.play(evs, {}); });
    bSum.addEventListener('click', function () { var evs = []; for (var k = 1; k <= Math.min(n, 10); k++) evs.push({ t: (k - 1) * 0.6, dur: (Math.min(n, 10) - k + 1) * 0.6 + 1.2, freq: f0 * k, vel: 0.5 / Math.sqrt(k), timbre: 'sine' }); MT.play(evs, {}); });
    bTone.addEventListener('click', function () { var evs = []; for (var k = 1; k <= n; k++) evs.push({ t: 0, dur: 2.2, freq: f0 * k, vel: 0.55 / k, timbre: 'sine' }); MT.play(evs, {}); });
  }

  // ============================================================ tuning comparator
  var TUNE_ITEMS = {
    P5: { lab: '纯五度', just: [1, 3 / 2], pyth: [1, 3 / 2], et: [0, 7] },
    P4: { lab: '纯四度', just: [1, 4 / 3], pyth: [1, 4 / 3], et: [0, 5] },
    M3: { lab: '大三度', just: [1, 5 / 4], pyth: [1, 81 / 64], et: [0, 4] },
    m3: { lab: '小三度', just: [1, 6 / 5], pyth: [1, 32 / 27], et: [0, 3] },
    M6: { lab: '大六度', just: [1, 5 / 3], pyth: [1, 27 / 16], et: [0, 9] },
    maj: { lab: '大三和弦', just: [1, 5 / 4, 3 / 2], pyth: [1, 81 / 64, 3 / 2], et: [0, 4, 7] },
    min: { lab: '小三和弦', just: [1, 6 / 5, 3 / 2], pyth: [1, 32 / 27, 3 / 2], et: [0, 3, 7] }
  };
  function cents(r) { return 1200 * Math.log(r) / Math.LN2; }
  function initTuning(el) {
    X.head(el, U.data(el, 'title', '律制对比：同一个音程，三种算法'));
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var is = U.select(Object.keys(TUNE_ITEMS).map(function (k) { return [k, TUNE_ITEMS[k].lab]; }), ctl, U.data(el, 'item', 'M3'));
    var bs = U.select([['220', '低音 A3（220 Hz）'], ['261.6255653', '低音 C4（261.63 Hz）']], ctl, '261.6255653');
    var tm = U.select([['organ', '音色：风琴（持续，便于听拍音）'], ['sine', '音色：正弦波'], ['piano', '音色：钢琴']], ctl, 'organ');
    var ctl2 = U.el('div', { 'class': 'mt-ctl' }, el);
    var bE = U.btn('▶ 十二平均律', ctl2), bJ = U.btn('▶ 纯律', ctl2), bP = U.btn('▶ 五度相生律', ctl2), bAB = U.btn('▶ 平均律 → 纯律 交替对比', ctl2);
    var info = U.el('div', { 'class': 'mt-tblbox' }, el);
    function ratios(kind) { var it = TUNE_ITEMS[is.value]; return kind === 'et' ? it.et.map(function (s) { return Math.pow(2, s / 12); }) : it[kind]; }
    function upd() {
      var it = TUNE_ITEMS[is.value], b = parseFloat(bs.value);
      var row = function (name, kind) {
        var rs = ratios(kind);
        return '<tr><td>' + name + '</td><td>' + rs.map(function (r) { return (b * r).toFixed(2); }).join(' / ') + ' Hz</td><td class="num">' + rs.slice(1).map(function (r) { return cents(r).toFixed(1); }).join(' / ') + '</td></tr>';
      };
      info.innerHTML = '<table class="tbl mt-small"><thead><tr><th>律制</th><th>各音频率</th><th class="num">相对低音的音分</th></tr></thead><tbody>' +
        row('十二平均律', 'et') + row('纯律', 'just') + row('五度相生律', 'pyth') + '</tbody></table>' +
        '<p class="t3">1 个十二平均律半音 = 100 音分。比较“音分”一栏：纯五度三种律制几乎一样（700 与 701.96），大三度则相差明显（400 / 386.3 / 407.8）。' + it.lab + '用风琴音色持续发声时，越不“纯”的版本，越能听到音量在“哇—哇—”地起伏（拍音）。</p>';
    }
    function play(kind, t0, evs) {
      var b = parseFloat(bs.value), rs = ratios(kind);
      rs.forEach(function (r) { evs.push({ t: t0, dur: 2.6, freq: b * r, vel: 0.5, timbre: tm.value }); });
    }
    function go(kinds) { var evs = []; kinds.forEach(function (k, i) { play(k, i * 3, evs); }); MT.play(evs, {}); }
    bE.addEventListener('click', function () { go(['et']); });
    bJ.addEventListener('click', function () { go(['just']); });
    bP.addEventListener('click', function () { go(['pyth']); });
    bAB.addEventListener('click', function () { go(['et', 'just', 'et', 'just']); });
    [is, bs].forEach(function (s) { s.addEventListener('change', upd); });
    upd();
  }

  // ============================================================ motif lab
  function diatonicShift(notes, steps, keyTonic) {
    var sc = MT.scale(MT.parse(keyTonic || 'C', 4), 'major');
    return notes.map(function (n) {
      if (!n) return n;   // rest
      var idx = sc.findIndex(function (s) { return s.L === n.L; });
      if (idx < 0) return n;
      var d = MT.diatonicNum(n) + steps, L = 'CDEFGAB'[((d % 7) + 7) % 7], o = Math.floor(d / 7);
      var sn = sc.find(function (s) { return s.L === L; });
      return { L: L, a: sn ? sn.a : 0, o: o };
    });
  }
  function initMotif(el) {
    var seq = MT.seqParse(U.data(el, 'motif', 'C4/2 D4/2 E4 C4')), key = U.data(el, 'key', 'C');
    X.head(el, U.data(el, 'title', '动机变化实验室'));
    var ctl = U.el('div', { 'class': 'mt-ctl' }, el);
    var ops = [['orig', '原形'], ['rep', '重复'], ['seq_up', '模进（上移二度）'], ['seq_down', '模进（下移二度）'], ['inv', '倒影'], ['retro', '逆行'], ['aug', '扩大（时值×2）'], ['dim', '缩小（时值÷2）']];
    var btns = {};
    ops.forEach(function (o) { var b = U.btn(o[1], ctl); btns[o[0]] = b; b.addEventListener('click', function () { apply(o[0]); }); });
    var sc = U.el('div', { 'class': 'mt-score' }, el);
    var info = U.el('div', { 'class': 'mt-out' }, el, '');
    var ctl2 = U.el('div', { 'class': 'mt-ctl' }, el);
    var bPlay = U.btn('▶ 听：原形 + 变化', ctl2, 'on');
    var cur = null;
    var notes = seq.map(function (s) { return s.notes[0] || null; }), lens = seq.map(function (s) { return s.beats; });
    function lenStr(b) {   // beats (quarter notes, L:1/4) -> ABC length suffix
      for (var q = 1; q <= 16; q *= 2) {
        var p = b * q;
        if (Math.abs(p - Math.round(p)) < 1e-9) { p = Math.round(p); return q === 1 ? (p === 1 ? '' : String(p)) : (p === 1 ? '/' + q : p + '/' + q); }
      }
      return '';
    }
    function toAbc(ns, ls) { return MT.abcBody(ns, { key: key, lens: ls.map(lenStr) }); }
    function apply(op) {
      Object.keys(btns).forEach(function (k) { btns[k].classList.toggle('sel', k === op); });
      var ns = notes.slice(), ls = lens.slice(), txt = '';
      if (op === 'orig') txt = '原形：作为“种子”的动机。';
      if (op === 'rep') { ns = ns.concat(notes); ls = ls.concat(lens); txt = '重复：原样再说一遍，加深印象。'; }
      if (op === 'seq_up') { ns = notes.concat(diatonicShift(notes, 1, key)); ls = lens.concat(lens); txt = '模进：把同一个形状整体搬到高一级的位置（音级上移一度，音程大小可能略变）。'; }
      if (op === 'seq_down') { ns = notes.concat(diatonicShift(notes, -1, key)); ls = lens.concat(lens); txt = '模进：整体下移一级。'; }
      if (op === 'inv') {
        var axis = MT.diatonicNum(notes.filter(function (x) { return !!x; })[0]);
        var inv = notes.map(function (n) { if (!n) return n; var d = 2 * axis - MT.diatonicNum(n); return diatonicShift([{ L: 'CDEFGAB'[((d % 7) + 7) % 7], a: 0, o: Math.floor(d / 7) }], 0, key)[0]; });
        ns = notes.concat(inv); ls = lens.concat(lens); txt = '倒影：以第一个音为轴，上行变下行、下行变上行（按调内音级镜像）。';
      }
      if (op === 'retro') { ns = notes.concat(notes.slice().reverse()); ls = lens.concat(lens.slice().reverse()); txt = '逆行：把音的顺序倒过来。'; }
      if (op === 'aug') { ns = notes.concat(notes); ls = lens.concat(lens.map(function (b) { return b * 2; })); txt = '扩大：音高不变，每个音的时值加倍。'; }
      if (op === 'dim') { ns = notes.concat(notes); ls = lens.concat(lens.map(function (b) { return b / 2; })); txt = '缩小：音高不变，每个音的时值减半。'; }
      cur = { ns: ns, ls: ls };
      var n0 = notes.length, body = toAbc(ns.slice(0, n0), ls.slice(0, n0));
      if (ns.length > n0) body += ' || ' + toAbc(ns.slice(n0), ls.slice(n0));   // double bar between the motif and its transformation
      var abc = MT.abcTune(body, { key: key, L: '1/4' });
      MT.showScore(sc, abc, { width: 560 });
      info.textContent = txt;
    }
    bPlay.addEventListener('click', function () {
      if (!cur) return;
      var beat = 0.5, t = 0, evs = [];
      cur.ns.forEach(function (n, i) { if (n) evs.push({ t: t, dur: cur.ls[i] * beat * 0.95, midi: MT.midi(n), vel: 0.7 }); t += cur.ls[i] * beat; });
      MT.play(evs, {});
    });
    apply('orig');
  }

  MT.registerX('.mt-tone', initTone);
  MT.registerX('.mt-timbre', initTimbre);
  MT.registerX('.mt-harmonics', initHarmonics);
  MT.registerX('.mt-tuning', initTuning);
  MT.registerX('.mt-motif', initMotif);
})();
