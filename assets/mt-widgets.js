/* mt-widgets.js — declarative widgets for 《零基础乐理》 (needs mt-core.js; scores need abcjs-basic-min.js).
 * Auto-initialised on DOMContentLoaded (MT.initAll(root) re-scans a subtree):
 *   button.mt-play[data-notes]        one-click playback of notes / chords / sequences
 *   div.mt-piano                       SVG keyboard (click to play, marks, labels, step arcs)
 *   div.mt-score > script[type=text/vnd.abc]   staff notation via abcjs + play with highlighting
 *   div.mt-jianpu > script[type=text/x-jianpu]  numbered notation (简谱) + play with highlighting
 *   .checkpoint .quiz[data-answer]     multiple-choice questions with instant feedback
 */
(function () {
  'use strict';
  var MT = window.MT;
  var SVGNS = 'http://www.w3.org/2000/svg';
  var U = MT.ui = {};
  U.el = function (tag, attrs, parent, text) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === 'class') e.className = attrs[k]; else if (k === 'html') e.innerHTML = attrs[k]; else e.setAttribute(k, attrs[k]); }
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
  U.svg = function (tag, attrs, parent, text) {
    var e = document.createElementNS(SVGNS, tag);
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
  U.btn = function (label, parent, cls, title) {
    var b = U.el('button', { type: 'button', 'class': 'mt-btn' + (cls ? ' ' + cls : '') }, parent, label);
    if (title) b.title = title;
    return b;
  };
  U.select = function (options, parent, value) {   // options: [[value, label], ...]
    var s = U.el('select', { 'class': 'mt-sel' }, parent);
    options.forEach(function (o) { var op = U.el('option', { value: o[0] }, s, o[1]); if (String(o[0]) === String(value)) op.selected = true; });
    return s;
  };
  U.data = function (el, k, def) { var v = el.getAttribute('data-' + k); return v === null ? def : v; };
  U.num = function (el, k, def) { var v = el.getAttribute('data-' + k); return v === null || v === '' ? def : parseFloat(v); };
  U.list = function (el, k) { var v = el.getAttribute('data-' + k); return v ? v.trim().split(/\s+/) : []; };
  /* human label of a note: '♯F4' or with Chinese reading */
  U.nn = function (n, oct) { return MT.name(n, 'zh', oct !== false); };
  MT.widgetErrors = [];
  function guard(name, el, fn) {
    try { fn(); } catch (e) {
      MT.widgetErrors.push(name + ': ' + (e && e.message));
      if (window.__errors) window.__errors.push('widget ' + name + ': ' + (e && e.message));
      var w = U.el('div', { 'class': 'mt-err' }, null, '（交互组件加载失败：' + (e && e.message) + '）');
      el.appendChild(w);
    }
  }

  // ======================================================== play buttons
  /* <button class="mt-play" data-notes="C4 E4 G4" data-mode="seq|chord|arp" data-tempo="96" data-timbre="piano">▶ 听</button>
     data-notes uses the mini-language of MT.seqParse (C4*2 = 2 beats, C4/2 = half beat, [C4 E4 G4] or C4+E4+G4 = chord, z = rest).
     data-freqs="440 660" plays raw frequencies together (data-mode="seq" to play one after another), data-dur = seconds. */
  function initPlay(b) {
    var label = b.innerHTML;
    if (!/▶|■/.test(b.textContent)) b.innerHTML = '▶ ' + label;
    label = b.innerHTML;
    var h = null;
    b.addEventListener('click', function () {
      if (h && h.playing) { h.stop(); return; }
      var opts = { tempo: U.num(b, 'tempo', 96), timbre: U.data(b, 'timbre', 'piano'), mode: U.data(b, 'mode', 'seq'),
        vel: U.num(b, 'vel', 0.7), onEnd: reset, onStop: reset };
      b.classList.add('playing'); b.innerHTML = label.replace('▶', '■');
      var freqs = U.data(b, 'freqs', null);
      if (freqs) {
        var fs = freqs.trim().split(/\s+/).map(parseFloat), d = U.num(b, 'dur', 1.6), evs = [];
        fs.forEach(function (f, i) { evs.push({ t: opts.mode === 'seq' ? i * d : 0, dur: d * (opts.mode === 'seq' ? 0.92 : 1), freq: f, vel: opts.vel, timbre: opts.timbre === 'piano' ? 'sine' : opts.timbre }); });
        h = MT.play(evs, opts);
        return;
      }
      var notes = U.data(b, 'notes', '');
      if (opts.mode === 'chord') notes = '[' + notes.replace(/[\[\]]/g, '').replace(/\*[\d.\/]+|\/\d+/g, '') + ']*' + U.num(b, 'beats', 2.5);
      if (opts.mode === 'arp') {
        var ns = notes.replace(/[\[\]]/g, '').replace(/\*[\d.\/]+|\/\d+/g, '').trim().split(/\s+/), beat = 60 / opts.tempo, evs2 = [];
        ns.forEach(function (x, i) { evs2.push({ t: i * beat * 0.5, dur: beat * (0.5 * (ns.length - i) + 2), midi: MT.midi(x), vel: opts.vel * 0.86 }); });
        h = MT.play(evs2, opts);
        return;
      }
      h = MT.playSeq(notes, opts);
    });
    function reset() { b.classList.remove('playing'); b.innerHTML = label; }
  }

  // ======================================================== piano keyboard
  /* <div class="mt-piano" data-range="C3-C5" data-labels="white|all|none|solfa|jianpu|c" data-marks="C4 E4 G4"
          data-mark-text="1 3 5" data-color="s1" data-marks2="..." data-color2="s2" data-steps="C4 D4 E4 F4 G4 A4 B4 C5"
          data-click="play|none" data-show="1" data-numbers="C4" data-height="140"></div>
     JS API: var p = MT.piano(el, opts); p.mark(notesArray, colorClass, texts); p.clear(); p.flash(midi); p.onKey = fn(midi) */
  /* label for the step between two consecutive scale notes: 半 / 全 / 增二 / 小三 …, using spelling when available */
  MT.stepLabel = function (a, b, d) {
    if (d === undefined) d = MT.midi(b) - MT.midi(a);
    if (d === 1) return '半';
    if (d === 2) return '全';
    var spelled = typeof a !== 'number' && typeof b !== 'number';
    if (spelled) {
      try { var iv = MT.interval(a, b); return iv.zh.replace('度', ''); } catch (e) { }
    }
    return d === 3 ? '小三' : (d + '个半音');
  };
  MT.piano = function (host, o) {
    o = o || {};
    var lo = MT.midi(o.from || 'C4'), hi = MT.midi(o.to || 'C5');
    while (MT.isBlack(lo)) lo--; while (MT.isBlack(hi)) hi++;
    var WW = o.whiteW || 34, WH = o.height || 150, BW = Math.round(WW * 0.6), BH = Math.round(WH * 0.62);
    var whites = []; for (var m = lo; m <= hi; m++) if (!MT.isBlack(m)) whites.push(m);
    var top = o.steps ? 34 : 6, W = whites.length * WW + 2, H = WH + top + (o.belowText ? 26 : 8);
    var wrap = U.el('div', { 'class': 'mt-piano-wrap' }, host);
    var svg = U.svg('svg', { 'class': 'dg mt-kb', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': o.aria || '钢琴键盘' }, wrap);
    svg.style.maxWidth = W + 'px';
    var keys = {}, xOf = {};
    var gW = U.svg('g', {}, svg), gB = U.svg('g', {}, svg), gMark = U.svg('g', { 'class': 'mt-kb-marks' }, svg), gTop = U.svg('g', {}, svg);
    whites.forEach(function (m, i) {
      var x = 1 + i * WW;
      var r = U.svg('rect', { x: x, y: top, width: WW, height: WH, rx: 4, 'class': 'mt-key w', 'data-m': m, tabindex: '0' }, gW);
      keys[m] = r; xOf[m] = x + WW / 2;
    });
    for (var mb = lo; mb <= hi; mb++) {
      if (!MT.isBlack(mb)) continue;
      var xl = xOf[mb - 1] + WW / 2 - BW / 2;
      var rb = U.svg('rect', { x: xl, y: top, width: BW, height: BH, rx: 3, 'class': 'mt-key b', 'data-m': mb, tabindex: '0' }, gB);
      keys[mb] = rb; xOf[mb] = xl + BW / 2;
    }
    var labels = o.labels || 'white';
    var lab = function (m) {
      var n = MT.fromMidi(m, o.prefer || 'sharp'), deg = ['C', 'D', 'E', 'F', 'G', 'A', 'B'].indexOf(n.L);
      if (labels === 'solfa') return n.a ? '' : MT.SOLFEGE[deg];
      if (labels === 'jianpu') return n.a ? '' : String(deg + 1);
      if (labels === 'c') return (n.L === 'C' && !n.a) ? 'C' + n.o : '';
      if (labels === 'names') return n.a ? '' : n.L;
      return n.a ? '' : n.L + n.o;
    };
    if (labels !== 'none') {
      whites.forEach(function (m) { var t = lab(m); if (t) U.svg('text', { x: xOf[m], y: top + WH - 10, 'text-anchor': 'middle', 'class': 'mt-kl' + (labels === 'solfa' || labels === 'jianpu' || labels === 'names' ? '' : ' small') + (m === 60 ? ' mid' : '') }, gTop, t); });
      if (labels === 'all') {
        for (var m2 = lo; m2 <= hi; m2++) if (MT.isBlack(m2)) {
          var s = MT.fromMidi(m2, 'sharp'), f = MT.fromMidi(m2, 'flat');
          U.svg('text', { x: xOf[m2], y: top + BH - 25, 'text-anchor': 'middle', 'class': 'mt-kl bk' }, gTop, '♯' + s.L);
          U.svg('text', { x: xOf[m2], y: top + BH - 8, 'text-anchor': 'middle', 'class': 'mt-kl bk' }, gTop, '♭' + f.L);
        }
      }
    }
    var api = { svg: svg, keys: keys, x: xOf, lo: lo, hi: hi, top: top, WH: WH, BH: BH, onKey: null };
    api.clear = function () { while (gMark.firstChild) gMark.removeChild(gMark.firstChild); Object.keys(keys).forEach(function (k) { keys[k].classList.remove('on', 'on2', 'on3', 'on4'); keys[k].removeAttribute('data-c'); }); };
    /* mark keys: notes (strings/objects/midi), color 's1'..'s8', texts (array, optional) */
    api.mark = function (notes, color, texts) {
      color = color || 's1';
      notes.forEach(function (n, i) {
        var m = typeof n === 'number' ? n : MT.midi(n);
        var k = keys[m]; if (!k) return;
        var black = MT.isBlack(m), cx = xOf[m], cy = top + (black ? (labels === 'all' ? BH - 46 : BH - 14) : WH - (labels === 'none' ? 22 : 38));
        var tx = texts && texts[i] !== undefined ? texts[i] : null;
        var two = tx !== null && String(tx).length >= 2;
        U.svg('circle', { cx: cx, cy: cy, r: black ? (two ? 9.5 : 8.5) : (two ? 11 : 10), 'class': 'f-' + color + ' mt-dot' }, gMark);
        if (tx !== null && tx !== '') U.svg('text', { x: cx, y: cy + 4, 'text-anchor': 'middle', 'class': 'mt-dot-t' + (two ? ' two' : '') }, gMark, tx);
      });
    };
    /* step arcs above the keys between consecutive notes: label 全/半 (or semitone count) */
    api.steps = function (notes, mode) {
      var ms = notes.map(function (n) { return typeof n === 'number' ? n : MT.midi(n); });
      for (var i = 1; i < ms.length; i++) {
        var a = xOf[ms[i - 1]], b = xOf[ms[i]]; if (a === undefined || b === undefined) continue;
        var d = ms[i] - ms[i - 1], cls = d === 1 ? 's2' : (d === 2 ? 's1' : 's7');
        if (d === 3 && typeof notes[i - 1] !== 'number' && typeof notes[i] !== 'number') {
          try { if (MT.interval(notes[i - 1], notes[i]).en === 'm3') cls = 's3'; } catch (e) { }   // 小三度 ≠ 增二度
        }
        var mid = (a + b) / 2, y0 = top - 2;
        U.svg('path', { d: 'M' + (a + 3) + ',' + y0 + ' Q' + mid + ',' + (y0 - 22) + ' ' + (b - 3) + ',' + y0, 'class': 'ln2 k-' + cls, fill: 'none' }, gMark);
        var t = mode === 'semis' ? String(d) : MT.stepLabel(notes[i - 1], notes[i], d);
        U.svg('text', { x: mid, y: y0 - 16, 'text-anchor': 'middle', 'class': 'mt-step-t t-' + cls }, gMark, t);
      }
    };
    api.flash = function (m, ms) {
      var k = keys[m]; if (!k) return;
      k.classList.add('down');
      setTimeout(function () { k.classList.remove('down'); }, ms || 260);
    };
    function press(m) {
      if (o.click !== 'none') MT.play([{ t: 0, dur: 0.9, midi: m, vel: 0.7, timbre: o.timbre }], { exclusive: false, lead: 0.01 });
      api.flash(m);
      if (api.onKey) api.onKey(m);
      if (o.onKey) o.onKey(m);
    }
    svg.addEventListener('pointerdown', function (e) { var t = e.target.closest('.mt-key'); if (t) { e.preventDefault(); press(parseInt(t.getAttribute('data-m'), 10)); } });
    svg.addEventListener('keydown', function (e) { var t = e.target.closest('.mt-key'); if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); press(parseInt(t.getAttribute('data-m'), 10)); } });
    return api;
  };
  function initPiano(el) {
    var rng = U.data(el, 'range', 'C4-C5').split('-');
    var out = null;
    var p = MT.piano(el, { from: rng[0], to: rng[1], labels: U.data(el, 'labels', 'white'), click: U.data(el, 'click', 'play'),
      steps: !!U.data(el, 'steps', null), height: U.num(el, 'height', 150), whiteW: U.num(el, 'key-width', 34), prefer: U.data(el, 'prefer', 'sharp'),
      aria: U.data(el, 'aria', null) });
    var groups = [['marks', 'color', 'mark-text'], ['marks2', 'color2', 'mark-text2'], ['marks3', 'color3', 'mark-text3']];
    groups.forEach(function (g, gi) {
      var ns = U.list(el, g[0]); if (!ns.length) return;
      var tx = U.data(el, g[2], null);
      p.mark(ns, U.data(el, g[1], ['s1', 's2', 's3'][gi]), tx === null ? null : tx.split(/\s+/).map(function (s) { return s === '_' ? '' : s; }));
    });
    var st = U.list(el, 'steps'); if (st.length) p.steps(st, U.data(el, 'step-mode', 'name'));
    if (U.data(el, 'show', null)) {
      out = U.el('div', { 'class': 'mt-out' }, el, '点一下琴键，听听它的声音，这里会显示它的名字。');
      p.onKey = function (m) {
        var s = MT.fromMidi(m, 'sharp'), f = MT.fromMidi(m, 'flat');
        var nm = MT.isBlack(m) ? (U.nn(s) + ' / ' + U.nn(f)) : U.nn(s);
        out.textContent = '你按下了：' + nm + (m === 60 ? '（中央 C）' : '') + '　·　频率约 ' + MT.freq(m).toFixed(2) + ' Hz';
      };
    }
    el.__piano = p;
  }

  // ======================================================== staff notation via abcjs
  /* <div class="mt-score" data-width="620" data-tempo="96" data-timbre="piano" data-click="1" data-noplay data-tempo-ctl
          data-label="播放" data-chords="on" data-scale="1"><script type="text/vnd.abc">X:1 ...</script></div>
     data-tempo = quarter notes per minute (overrides Q: if both given; default: Q: of the tune, else 96). */
  MT.scoreFont = '"Noto Sans CJK SC","PingFang SC","Microsoft YaHei",sans-serif';
  MT.scores = [];
  function qpmOf(vo, el) {
    var t = U.num(el, 'tempo', null);
    if (t) return t;
    try {
      var tp = vo.metaText && vo.metaText.tempo;
      if (tp && tp.bpm) {
        var dur = (tp.duration && tp.duration.length) ? tp.duration.reduce(function (a, b) { return a + b; }, 0) : 0.25;
        return tp.bpm * dur / 0.25;
      }
    } catch (e) { }
    return 96;
  }
  /* crop an abcjs SVG to its drawn content and let it scale down (never up) with the column */
  MT.fitSvg = function (svg, box, scale) {
    scale = scale || (svg.__mtScale || 1); svg.__mtScale = scale;
    var bb = null;
    try { bb = svg.getBBox(); } catch (e) { bb = null; }
    if (!bb || bb.width < 2) {   // not rendered yet (e.g. inside a closed <details>): retry when it opens
      var d = svg.closest('details');
      // (the fingering numbers too: fixFingerStems could not measure them while hidden — 阶段 3 第三轮 W8)
      if (d && !svg.__mtFitWait) { svg.__mtFitWait = true; d.addEventListener('toggle', function () { if (d.open) setTimeout(function () { try { MT.fixFingerStems(svg); } catch (e) { } MT.fitSvg(svg, box, scale); }, 0); }); }
      return;
    }
    var x0 = Math.max(0, bb.x - 3), y0 = Math.max(0, bb.y - 4);
    var w = Math.ceil(bb.x + bb.width + 6 - x0), h = Math.ceil(bb.y + bb.height + 6 - y0);
    svg.setAttribute('viewBox', x0.toFixed(1) + ' ' + y0.toFixed(1) + ' ' + w + ' ' + h);
    svg.setAttribute('width', w); svg.setAttribute('height', h);
    svg.style.width = '100%'; svg.style.maxWidth = Math.round(w * scale) + 'px'; svg.style.height = 'auto';
    if (box) { box.style.maxWidth = Math.round(w * scale + 2) + 'px'; box.style.height = 'auto'; box.style.overflow = 'visible'; }   // abcjs pins the container height
  };
  /* a fingering number (1–5) that a note stem runs through or along (a stem-up left hand, 05 §3; the tip of a stem-up A4 under the
     row of right-hand numbers): moved sideways off the stem, 1.5 px clear (阶段 3 第三轮 W5; the same test as render_book's
     "fingering number pierced by a stem"). Returns how many were moved. */
  MT.fixFingerStems = function (svg) {
    var stems = Array.prototype.map.call(svg.querySelectorAll('line.abcjs-stem'), function (p) {
      var x1 = +p.getAttribute('x1'), x2 = +p.getAttribute('x2'), y1 = +p.getAttribute('y1'), y2 = +p.getAttribute('y2');
      return { x: (x1 + x2) / 2, y0: Math.min(y1, y2), y1: Math.max(y1, y2) };
    });
    if (!stems.length) return 0;
    var moved = 0;
    Array.prototype.forEach.call(svg.querySelectorAll('text'), function (t) {
      if (!/^[1-5]$/.test((t.textContent || '').trim())) return;
      var cls = (t.getAttribute('class') || '') + ' ' + ((t.parentNode && t.parentNode.getAttribute && t.parentNode.getAttribute('class')) || '');
      if (/measure-number|triplet|lyric/.test(cls)) return;
      var b; try { b = t.getBBox(); } catch (e) { return; }
      if (!b || !b.width) return;
      var s = stems.filter(function (q) { var ov = Math.min(q.y1, b.y + b.height) - Math.max(q.y0, b.y); return q.x >= b.x - 0.5 && q.x <= b.x + b.width + 0.5 && ov >= 2; })[0];
      if (!s) return;
      var dx = s.x >= b.x + b.width / 2 ? (s.x - 1.5) - (b.x + b.width) : (s.x + 1.5) - b.x;      // off to the side the stem is not on
      t.setAttribute('x', (+t.getAttribute('x') || 0) + dx);
      Array.prototype.forEach.call(t.querySelectorAll('tspan[x]'), function (ts) { ts.setAttribute('x', (+ts.getAttribute('x') || 0) + dx); });
      moved++;
    });
    return moved;
  };
  /* 阶段 7 第 2e 批 E70: run fn(el) once el is drawn — now, or when every closed <details> around it is open and it has a box
     (the toggle event; a ResizeObserver for any other hidden box, e.g. display:none until "看答案") — once */
  MT.whenShown = function (el, fn) {
    function shown() {
      for (var d = el.parentNode; d && d.nodeType === 1; d = d.parentNode) if (d.tagName === 'DETAILS' && !d.open) return false;
      return el.getClientRects().length > 0;
    }
    if (shown()) { fn(el); return; }
    var done = false, ro = null, dets = [];
    function go() { if (done || !shown()) return; done = true; if (ro) ro.disconnect(); dets.forEach(function (d) { d.removeEventListener('toggle', onT); }); fn(el); }
    function onT() { setTimeout(go, 0); }
    for (var d = el.parentNode; d && d.nodeType === 1; d = d.parentNode) if (d.tagName === 'DETAILS') { dets.push(d); d.addEventListener('toggle', onT); }
    if (window.ResizeObserver) { try { ro = new ResizeObserver(function () { go(); }); ro.observe(el); } catch (e) { ro = null; } }
    if (!ro) { var tries = 0; (function poll() { if (done) return; if (shown()) { go(); return; } if (++tries < 400) setTimeout(poll, 300); })(); }      // no ResizeObserver (old Safari)
  };
  /* 阶段 7 第 2e 批 E63 (阶段 6 R3A 建议 11): abcjs draws the dot of a flagged note (an unbeamed dotted eighth, stem up) against the
     tip of its flag — the dotted eighth then reads as a plain eighth. Such a dot is moved right, clear of the flag (as engravers put
     it), but never closer than 1 px to the next note, rest or bar line of its voice on that line. Returns how many were moved. */
  MT.fixDots = function (svg) {
    var moved = 0;
    function bbox(e) { try { var b = e.getBBox(); return b && b.width > 0 ? b : null; } catch (er) { return null; } }
    Array.prototype.forEach.call(svg.querySelectorAll('.abcjs-note'), function (g) {
      var fl = g.querySelector('path[data-name^="flags."]'), fb = fl ? bbox(fl) : null;
      if (!fb) return;
      Array.prototype.forEach.call(g.querySelectorAll('path[data-name="dots.dot"]'), function (dt) {
        var db = bbox(dt);
        if (!db || !(db.x < fb.x + fb.width + 1 && db.x + db.width > fb.x - 1 && db.y < fb.y + fb.height + 1 && db.y + db.height > fb.y - 1)) return;
        var cls = g.getAttribute('class') || '', L = (/abcjs-l(\d+)/.exec(cls) || [])[1], V = (/abcjs-v(\d+)/.exec(cls) || [])[1], gb = bbox(g), next = Infinity;
        if (L !== undefined && gb) Array.prototype.forEach.call(svg.querySelectorAll('.abcjs-l' + L), function (e) {
          var c = ' ' + (e.getAttribute('class') || '') + ' ';
          if (e === g || !/ abcjs-(note|rest|bar) /.test(c) || (/ abcjs-(note|rest) /.test(c) && c.indexOf(' abcjs-v' + V + ' ') < 0)) return;
          var b = bbox(e); if (b && b.x > gb.x + 1 && b.x < next) next = b.x;
        });
        var dx = Math.min(fb.x + fb.width + 1.2 - db.x, next - 1 - (db.x + db.width));
        if (dx > 0.3) { dt.setAttribute('transform', 'translate(' + dx.toFixed(2) + ',0)'); moved++; }
      });
    });
    return moved;
  };
  MT.renderScore = function (host, abc, o) {
    o = o || {};
    if (!window.ABCJS) throw new Error('abcjs not loaded');
    abc = String(abc).replace(/"_\*"/g, '"_✱"');      // the pedal release mark: the text calls it ✱, the ASCII * drew half as tall as Ped. (阶段 5 R3A 跨页 6)
    var width = o.width || 620;
    var box = U.el('div', { 'class': 'mt-score-svg' }, host);
    var params = {
      add_classes: true, staffwidth: width, scale: 1,
      paddingtop: 6, paddingbottom: 6, paddingleft: 6, paddingright: 10,
      foregroundColor: '#15171a', selectionColor: '#f47230', dragColor: '#f47230',
      format: { gchordfont: 'sans-serif 13', annotationfont: 'sans-serif 12', vocalfont: 'sans-serif 13', wordsfont: 'sans-serif 13',
        titlefont: 'sans-serif 15', subtitlefont: 'sans-serif 13', tempofont: 'sans-serif 12', composerfont: 'sans-serif 12', partsfont: 'sans-serif 13',
        measurefont: 'sans-serif 10', tripletfont: 'sans-serif 11', infofont: 'sans-serif 12', historyfont: 'sans-serif 12', textfont: 'sans-serif 13' }
    };
    if (o.click) params.clickListener = function (abcelem, tuneNumber, classes, analysis, drag, mouseEvent) {
      var mp = abcelem && abcelem.midiPitches;
      if (mp && mp.length && MT.clickHook) { try { mp = MT.clickHook(host, abcelem, vo, mp) || mp; } catch (e) { } }
      if (mp && mp.length) {
        var evs = mp.map(function (p) { return { t: 0, dur: Math.min(1.6, Math.max(0.35, p.duration * 240 / (o.qpm || 96))), midi: p.pitch, vel: 0.7, timbre: o.timbre }; });
        MT.play(evs, { exclusive: false, lead: 0.01 });
      }
    };
    if (o.wrap) params.wrap = { minSpacing: 1.8, maxSpacing: 2.8, preferredMeasuresPerLine: o.wrap };
    var vo = ABCJS.renderAbc(box, abc, params)[0];
    var svg = box.querySelector('svg');
    // %%barnumbers 0 (a number at the start of every line but the first): abcjs counts a pickup bar as bar 1, the book does not
    // (弱起不算一小节, 01 §5) — with a pickup every shown number goes down by one (阶段 5 R3A 跨页 3)
    if (svg && /%%barnumbers/.test(abc) && vo && vo.getPickupLength) {
      try { if (vo.getPickupLength() > 0) Array.prototype.forEach.call(svg.querySelectorAll('text.abcjs-bar-number'), function (t) { var n = parseInt(t.textContent, 10); if (n > 1) t.textContent = String(n - 1); }); } catch (e) { }
    }
    // the passes that measure the drawing (getBBox) wait until the score is shown: inside a closed <details> or a hidden box every
    // bbox is 0 — the bar numbers of %%barnumbers 0 were all taken for "in the middle of a line" there and removed, for good
    // (阶段 7 第 2e 批 E70, W19); now they run when the <details> opens or the box first shows (MT.whenShown)
    if (svg) MT.whenShown(box, function () {
      // … with data-wrap (lines broken by abcjs) %%barnumbers 0 numbered every bar: keep only a number standing at the start of its
      // line (left of that line's first bar line), drop the ones in the middle of a line (阶段 5 W15). A first line keeps its number
      // when abcjs draws one there (an excerpt that starts later: %%setbarnb; 阶段 5 W16). Nothing is removed on a bbox of 0.
      if (/%%barnumbers\s+0\b/.test(abc)) {
        try {
          var firstBar = {};
          Array.prototype.forEach.call(svg.querySelectorAll('.abcjs-bar'), function (b) {
            var l = +((/abcjs-l(\d+)/.exec(b.getAttribute('class') || '') || [0, -1])[1]), bb = null;
            try { bb = b.getBBox(); } catch (e2) { }
            if (!bb || !(bb.height > 0)) return;
            if (!(l in firstBar) || bb.x < firstBar[l]) firstBar[l] = bb.x;
          });
          Array.prototype.forEach.call(svg.querySelectorAll('text.abcjs-bar-number'), function (t) {
            var l = +((/abcjs-l(\d+)/.exec(t.getAttribute('class') || '') || [0, -1])[1]), tb = null;
            try { tb = t.getBBox(); } catch (e3) { }
            if (!tb || !(tb.width > 0)) return;
            if (l in firstBar && tb.x >= firstBar[l] - 1) t.parentNode.removeChild(t);
          });
        } catch (e) { }
      }
      try { MT.fixFingerStems(svg); } catch (e) { }
      try { MT.fixDots(svg); } catch (e) { }
      MT.fitSvg(svg, box, o.scale || 1);
    });
    if (o.click && vo) { try { vo.setUpAudio({ qpm: o.qpm || 96, chordsOff: true }); } catch (e) { } }   // attaches midiPitches for click-to-hear
    var warn = (vo && vo.warnings) || [];
    if (warn.length) { MT.widgetErrors.push('abc: ' + warn.join(' | ')); if (window.__abcWarnings) window.__abcWarnings.push({ abc: abc.slice(0, 120), warnings: warn.map(String) }); }
    return { vo: vo, box: box };
  };
  /* ------------------------------------------------------------------ structure marks in the playback (阶段 6 E4)
     abcjs plays repeats and 1st / 2nd endings but not D.C. / D.S. / Coda / Fine. MT.scoreBars(tune) → the written bars (linear
     whole-note times from the first voice of the first staff) with their repeat signs, endings and jump marks; MT.scoreOrder(bars) →
     the order they are played in: the first time through with the repeats and endings as written; at the bar marked D.C. / D.S.
     back to the beginning / the segno, from there without repeats (the last ending of each set); "al Fine" (or a plain D.C. / D.S.
     where a Fine is written) stops after the bar marked Fine, "al Coda" goes on after the bar with the "To Coda" sign to the Coda.
     Marks: the decorations !D.C.! !D.S.! !D.C.alfine! !D.C.alcoda! !D.S.alfine! !D.S.alcoda! !dacapo! !fine! !segno! !coda!
     !dacoda! (03 §5) — on a note: that note's bar; before a bar line: the bar that ends there — or the same words as text
     ("_D.S. al Coda", "^Fine", "^To Coda"). The !coda! before the D.C. / D.S. bar is the "To Coda" point, the one after it the Coda.
     Only tunes with such a mark are played this new way (MT.scoreJumps); everything else exactly as before. */
  var JUMP_DEC = { 'D.C.': 'dc', dacapo: 'dc', 'D.C.alfine': 'dcf', 'D.C.alcoda': 'dcc', 'D.S.': 'ds', 'D.S.alfine': 'dsf', 'D.S.alcoda': 'dsc', fine: 'fine', segno: 'segno', coda: 'coda', dacoda: 'tocoda' };
  function jumpText(s) {
    var t = String(s || '').replace(/\s+/g, ' ').trim();
    if (/^D\.? ?C\.? ?al ?Fine$/i.test(t)) return 'dcf'; if (/^D\.? ?C\.? ?al ?Coda$/i.test(t)) return 'dcc'; if (/^(D\.? ?C\.?|Da ?Capo)$/i.test(t)) return 'dc';
    if (/^D\.? ?S\.? ?al ?Fine$/i.test(t)) return 'dsf'; if (/^D\.? ?S\.? ?al ?Coda$/i.test(t)) return 'dsc'; if (/^(D\.? ?S\.?|Dal ?Segno)$/i.test(t)) return 'ds';
    if (/^Fine$/i.test(t)) return 'fine'; if (/^To ?Coda\b/i.test(t)) return 'tocoda'; if (/^Coda$/i.test(t)) return 'coda';
    return null;
  }
  MT.scoreBars = function (vo) {
    var bars = [], s0 = 0, t = 0, pendRep = false, curEnd = null, trip = null, hasJump = false, hasRepeat = false;
    (vo && vo.lines || []).forEach(function (ln) {
      var v = ln.staff && ln.staff[0] && ln.staff[0].voices && ln.staff[0].voices[0]; if (!v) return;
      v.forEach(function (e) {
        if (e.el_type === 'note') { if (e.startTriplet) trip = e.tripletMultiplier || (2 / 3); if (!(e.rest && e.rest.type === 'spacer')) t += (e.duration || 0) * (trip || 1); if (e.endTriplet) trip = null; return; }      // y takes no time (阶段 7 第 2e 批 E62)
        if (e.el_type !== 'bar') return;
        var ty = e.type || '';
        if (t > s0 + 1e-9) { bars.push({ s: s0, e: t, repStart: pendRep, repEnd: /right_repeat|dbl_repeat/.test(ty), ending: curEnd, marks: {} }); pendRep = false; s0 = t; }
        if (/left_repeat|dbl_repeat/.test(ty)) pendRep = true;
        if (/repeat/.test(ty)) hasRepeat = true;
        if (e.endEnding) curEnd = null;
        if (e.startEnding) { curEnd = String(e.startEnding).split(/[,\s]+/).map(function (x) { var r = /^(\d+)-(\d+)$/.exec(x); if (!r) return [+x]; var a = []; for (var k = +r[1]; k <= +r[2]; k++) a.push(k); return a; }).reduce(function (a, b) { return a.concat(b); }, []).filter(function (x) { return x > 0; }); hasRepeat = true; }
      });
    });
    if (t > s0 + 1e-9) bars.push({ s: s0, e: t, repStart: pendRep, repEnd: false, ending: curEnd, marks: {} });
    function barAt(x, ending) {      // the bar a note at x is in; a bar line at x: the bar that ends there
      for (var i = 0; i < bars.length; i++) { if (ending ? Math.abs(bars[i].e - x) < 1e-9 : (x >= bars[i].s - 1e-9 && x < bars[i].e - 1e-9)) return i; }
      return bars.length && !ending && x >= bars[bars.length - 1].e - 1e-9 ? bars.length - 1 : -1;
    }
    function mark(i, k) { if (i >= 0 && k) { bars[i].marks[k] = 1; hasJump = true; } }
    (vo && vo.lines || []).forEach(function (ln) {
      (ln.staff || []).forEach(function (st, si) {
        (st.voices || []).forEach(function (v, vi) {
          var key = si + ':' + vi, x = (bars.__pos || (bars.__pos = {}))[key] || 0, tr = null;
          v.forEach(function (e) {
            if (e.el_type === 'bar') { (e.decoration || []).forEach(function (d) { mark(barAt(x, true), JUMP_DEC[d]); }); return; }
            if (e.el_type !== 'note') return;
            (e.decoration || []).forEach(function (d) { mark(barAt(x, false), JUMP_DEC[d]); });
            (e.chord || []).forEach(function (c) { if (c.position !== 'default') mark(barAt(x, false), jumpText(c.name)); });
            if (e.startTriplet) tr = e.tripletMultiplier || (2 / 3); if (!(e.rest && e.rest.type === 'spacer')) x += (e.duration || 0) * (tr || 1); if (e.endTriplet) tr = null;
          });
          bars.__pos[key] = x;
        });
      });
    });
    delete bars.__pos;
    return { bars: bars, hasJump: hasJump, hasRepeat: hasRepeat };
  };
  MT.scoreOrder = function (bars) {
    var n = bars.length, J = -1, mode = null, i, guard = 0;
    for (i = 0; i < n && J < 0; i++) { var m = bars[i].marks; mode = m.dcf ? 'dcf' : m.dcc ? 'dcc' : m.dsf ? 'dsf' : m.dsc ? 'dsc' : m.dc ? 'dc' : m.ds ? 'ds' : null; if (mode) J = i; }
    var order = [], rs = 0, pass = 1, inEnd = false, via = false;
    // the first time through: repeats and endings as written, up to the bar with the D.C. / D.S.
    for (i = 0; i < n && guard++ < 8 * n + 64;) {
      var b = bars[i];
      if (b.repStart && !via) { rs = i; pass = 1; }
      via = false;
      if (!b.ending && inEnd) { inEnd = false; pass = 1; rs = i; }      // past a set of endings: a new section
      if (b.ending) { inEnd = true; if (b.ending.indexOf(pass) < 0) { i++; continue; } }
      order.push(i);
      if (b.repEnd && pass === 1) { pass = 2; i = rs; via = true; inEnd = false; continue; }
      if (b.repEnd) { pass = 1; rs = i + 1; }
      if (i === J) break;
      i++;
    }
    if (J < 0) return { order: order, mode: null, jumpAt: -1 };
    // after the jump: no repeats, the last ending of each set; Fine or To Coda
    var last = {}, g = null;
    for (i = 0; i < n; i++) { if (bars[i].ending) { if (!g) g = []; g.push(i); } else if (g) { var mx = Math.max.apply(null, [].concat.apply([], g.map(function (k) { return bars[k].ending; }))); g.forEach(function (k) { last[k] = mx; }); g = null; } }
    if (g) { var mx2 = Math.max.apply(null, [].concat.apply([], g.map(function (k) { return bars[k].ending; }))); g.forEach(function (k) { last[k] = mx2; }); }
    var segno = -1; for (i = 0; i < n; i++) if (bars[i].marks.segno) { segno = i; break; }
    var hasFine = bars.some(function (x) { return x.marks.fine; });
    var toFine = mode === 'dcf' || mode === 'dsf' || ((mode === 'dc' || mode === 'ds') && hasFine), toCoda = mode === 'dcc' || mode === 'dsc';
    var coda = -1; for (i = J + 1; i < n; i++) if (bars[i].marks.coda) { coda = i; break; }
    var start = /^ds/.test(mode) ? Math.max(0, segno) : 0;
    for (i = start; i < n && guard++ < 16 * n + 64; i++) {
      var c = bars[i];
      if (c.ending && c.ending.indexOf(last[i]) < 0) continue;
      if (i > J && toCoda) break;      // the Coda is reached through the To Coda sign only
      order.push(i);
      if (toFine && c.marks.fine) return { order: order, mode: mode, jumpAt: J };
      if (toCoda && i <= J && (c.marks.tocoda || c.marks.coda) && coda > 0) {
        for (var k = coda; k < n; k++) { if (bars[k].ending && bars[k].ending.indexOf(last[k]) < 0) continue; order.push(k); }
        return { order: order, mode: mode, jumpAt: J, coda: coda };
      }
    }
    return { order: order, mode: mode, jumpAt: J };
  };
  /* the same tune with its repeat signs and ending numbers blanked (same length: every startChar stays where it was) — abcjs then
     plays every written bar once, in the written order */
  MT.linearAbc = function (abc) {
    return String(abc).split('\n').map(function (ln) {
      if (/^\s*(%|[A-Za-z]:)/.test(ln)) return ln;
      return ln.replace(/:\|:/g, ' | ').replace(/::/g, '||').replace(/:\|/g, ' |').replace(/\|:/g, '| ')
        .replace(/\[(\d[\d,\-]*)/g, function (m) { return ' ' + m.slice(1).replace(/./g, ' '); }).replace(/\|(\d[\d,\-]*)/g, function (m) { return '|' + m.slice(1).replace(/./g, ' '); });
    }).join('\n');
  };
  /* tunes with D.C. / D.S. / Coda / Fine: the playback events in the order of MT.scoreOrder (null for every other tune) */
  MT.scoreJumps = function (vo, abc, o) {
    var sb = MT.scoreBars(vo); if (!sb.hasJump || !sb.bars.length) return null;
    var ord = MT.scoreOrder(sb.bars); if (!ord.mode) return null;
    var lin = ABCJS.parseOnly(MT.linearAbc(String(abc).replace(/"_\*"/g, '"_✱"')))[0]; if (!lin) return null;
    var au = lin.setUpAudio({ qpm: o.qpm, chordsOff: o.chordsOff }), le = [];
    au.tracks.forEach(function (tr) { tr.forEach(function (e) { if (e.cmd === 'note') le.push(e); }); });
    var evs = [], T = 0;
    ord.order.forEach(function (bi) {
      var b = sb.bars[bi];
      le.forEach(function (e) {
        if (e.start < b.s - 1e-9 || e.start >= b.e - 1e-9) return;
        evs.push({ t: (T + e.start - b.s) * o.spw, dur: Math.max(0.02, (e.duration - (e.gap || 0)) * o.spw), midi: e.pitch + (e.cents ? e.cents / 100 : 0), vel: Math.min(1, (e.volume || 90) / 118), timbre: o.timbre, sc: e.startChar });
      });
      T += b.e - b.s;
    });
    return { evs: evs, order: ord.order, mode: ord.mode, bars: sb.bars };
  };
  function initScore(el) {
    var src = el.querySelector('script[type="text/vnd.abc"]');
    var abc = src ? src.textContent.replace(/^\s*\n/, '').replace(/\n\s+/g, '\n').trim() : (U.data(el, 'abc', '') || '').replace(/\\n/g, '\n');
    var timbre = U.data(el, 'timbre', 'piano');
    var r = MT.renderScore(el, abc, { width: U.num(el, 'width', 620), scale: U.num(el, 'scale', 1), click: U.data(el, 'click', '1') !== '0', timbre: timbre,
      wrap: U.num(el, 'wrap', 0) || 0 });
    var vo = r.vo;
    if (!vo) return;
    var qpm = qpmOf(vo, el);
    var setup = function () {
      var opts = { qpm: qpm, chordsOff: U.data(el, 'chords', 'off') !== 'on' };
      var au = vo.setUpAudio(opts);
      return au;
    };
    var au0 = setup();   // also attaches midiPitches for click-to-hear
    el.__score = { vo: vo, qpm: qpm, abc: abc };
    if (el.hasAttribute('data-noplay')) return;
    var bar = U.el('div', { 'class': 'mt-ctl' }, el);
    var label = U.data(el, 'label', '播放');
    var b = U.btn('▶ ' + label, bar, 'mt-play-btn');
    var tempoOut = null, slider = null;
    // the slider counts in the beat the score's Q: is written in (Q:1/8=96 → ♪, Q:3/8=60 → ♩.); without Q: from the meter (3/8 → ♪,
    // 6/8 → ♩.); internally qpm stays quarter notes per minute (unit = the beat in quarter notes)
    var unit = 1;
    try {
      var tp0 = vo.metaText && vo.metaText.tempo, d0 = tp0 && tp0.duration && tp0.duration.length ? tp0.duration.reduce(function (a, c) { return a + c; }, 0) : 0;
      if (d0) unit = d0 / 0.25;
      else { var mm = /^M:\s*(\d+)\s*\/\s*(\d+)/m.exec(abc || ''); if (mm && +mm[2] === 8) unit = (+mm[1] % 3 === 0 && +mm[1] > 3) ? 1.5 : 0.5; }
    } catch (e) { }
    if ([0.5, 1, 1.5].indexOf(unit) < 0) unit = 1;
    var usym = unit === 0.5 ? '♪' : unit === 1.5 ? '♩.' : '♩', urange = unit === 0.5 ? [60, 300] : unit === 1.5 ? [30, 140] : [40, 200];
    if (el.hasAttribute('data-tempo-ctl')) {
      var lab = U.el('label', { 'class': 'mt-tempo' }, bar, '速度 ' + usym + '= ');
      slider = U.el('input', { type: 'range', min: String(urange[0]), max: String(urange[1]), step: '1', value: String(Math.round(qpm / unit)) }, lab);
      tempoOut = U.el('span', { 'class': 'mt-tempo-v' }, lab, String(Math.round(qpm / unit)));
      slider.addEventListener('input', function () { tempoOut.textContent = slider.value; });
    }
    var hint = U.el('span', { 'class': 'mt-hint' }, bar, U.data(el, 'click', '1') !== '0' ? '提示：点击谱上的音符可以单独听它' : '');
    var h = null, hlTimers = [];
    function clearHl() { hlTimers.forEach(clearTimeout); hlTimers = []; el.querySelectorAll('.mt-hl').forEach(function (n) { n.classList.remove('mt-hl'); }); }
    function stopUI() { b.textContent = '▶ ' + label; b.classList.remove('playing'); clearHl(); }
    b.addEventListener('click', function () {
      if (h && h.playing) { h.stop(); return; }
      var q = slider ? parseFloat(slider.value) * unit : qpm;
      var au = vo.setUpAudio({ qpm: q, chordsOff: U.data(el, 'chords', 'off') !== 'on' });
      var spw = 240 / q;   // seconds per whole note
      /* 7r E183 (第 74 课三份摇摆的谱只好关掉播放): data-swing="1" (or "8") / "16" — written in plain eighths (sixteenths), played swung
         2:1: inside each beat (each half beat) the time is stretched so the off-beat note falls two thirds in, as the analyzers' grid
         (E35); a quarter-note beat only (not x/8 meters) */
      var swA = U.data(el, 'swing', ''), swU = unit === 1 && (swA === '1' || swA === '8') ? spw / 4 : unit === 1 && swA === '16' ? spw / 8 : 0;
      var swWarp = function (t) { if (!swU) return t; var k = Math.floor(t / swU + 1e-6), x = Math.max(0, t - k * swU), hh = swU / 2; return k * swU + (x <= hh + 1e-9 ? x * 4 / 3 : 2 * swU / 3 + (x - hh) * 2 / 3); };
      var evs = [];
      au.tracks.forEach(function (tr) {
        tr.forEach(function (e) {
          if (e.cmd !== 'note') return;
          var d = Math.max(0.02, (e.duration - (e.gap || 0)) * spw);
          evs.push({ t: e.start * spw, dur: d, midi: e.pitch + (e.cents ? e.cents / 100 : 0), vel: Math.min(1, (e.volume || 90) / 118), timbre: timbre, sc: e.startChar });
        });
      });
      // highlight schedule from abcjs timing (beat-length aware)
      var bl = vo.getBeatLength ? vo.getBeatLength() : 0.25;
      var tm = vo.setTiming(q * 0.25 / bl);
      clearHl();
      var lead = 60;
      // D.C. / D.S. / Coda / Fine (阶段 6 E4): the events in the order the music is played; the notes light up in that order
      var JP = null; try { JP = MT.scoreJumps(vo, abc, { qpm: q, chordsOff: U.data(el, 'chords', 'off') !== 'on', spw: spw, timbre: timbre }); } catch (e) { JP = null; }
      if (JP) {
        evs = JP.evs;
        var scN = {};
        tm.forEach(function (ev) { if (ev.type === 'event' && ev.elements && ev.startChar !== undefined && !scN[ev.startChar]) scN[ev.startChar] = [].concat.apply([], ev.elements.map(function (x) { return x || []; })); });
        var seenHl = {};
        evs.forEach(function (e) {
          var key = e.sc + '@' + Math.round(e.t * 1000); if (seenHl[key] || !scN[e.sc]) return; seenHl[key] = 1;
          scN[e.sc].forEach(function (node) {
            if (!node || !node.classList) return;
            hlTimers.push(setTimeout(function () { node.classList.add('mt-hl'); }, e.t * 1000 + lead));
            hlTimers.push(setTimeout(function () { node.classList.remove('mt-hl'); }, e.t * 1000 + lead + Math.max(120, e.dur * 1000 * 0.97)));
          });
        });
      } else tm.forEach(function (ev) {
        if (ev.type !== 'event' || !ev.elements) return;
        ev.elements.forEach(function (set) {
          (set || []).forEach(function (node) {
            if (!node || !node.classList) return;
            var cls = node.getAttribute('class') || '', m = /abcjs-d(\d+)-(\d+)/.exec(cls);
            var dsec = m ? parseFloat(m[1] + '.' + m[2]) * spw : 0.3;
            var msw = swU ? swWarp(ev.milliseconds / 1000) * 1000 : ev.milliseconds;      // E183
            hlTimers.push(setTimeout(function () { node.classList.add('mt-hl'); }, msw + lead));
            hlTimers.push(setTimeout(function () { node.classList.remove('mt-hl'); }, msw + lead + Math.max(120, dsec * 1000 * 0.97)));
          });
        });
      });
      b.textContent = '■ 停止'; b.classList.add('playing');
      if (swU) evs.forEach(function (e) { var e1 = e.t + e.dur; e.t = swWarp(e.t); e.dur = Math.max(0.02, swWarp(e1) - e.t); });      // 7r E183
      el.__lastEvs = evs;      // tests (E183)
      if (MT.scoreHook) { try { evs = MT.scoreHook(el, vo, evs, spw) || evs; } catch (e) { } }
      h = MT.play(evs, { onEnd: stopUI, onStop: stopUI, lead: lead / 1000 });
    });
    void au0; void hint;
  }

  // ======================================================== 简谱 (numbered notation)
  /* <div class="mt-jianpu" data-key="C" data-meter="2/4" data-tempo="88" data-do="C4" data-width="680" data-noplay>
       <script type="text/x-jianpu">
         1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 - ||
         w: 一 闪 一 闪 亮 晶 晶
       </script></div>
     Tokens: [#|b] digit(0-7) [' or , repeated] [_ repeated] [.]   e.g. #4  5,  1'  6_  5__  3.  2_.
             notes written together without spaces (1_2_) share one underline (beam group);  -  extends by one beat;
             |  ||  |]  |:  :|  bar lines;  ( ... ) slur;  ~ tie to next note;  3:1_2_3_  triplet group.
     Lyrics lines start with w: (one syllable per sounding note; * skips a note).
     Chord symbols: "F" (or [F]) right before a note, rest or dash, e.g.  "C"1 1 5 5 | "F"6 6 "C"5 -  — drawn above that note. */
  function parseJianpu(text) {
    var lines = text.split('\n'), music = [], lyr = [];
    lines.forEach(function (ln) { var t = ln.trim(); if (!t) return; if (/^w:/.test(t)) lyr = lyr.concat(t.slice(2).trim().split(/\s+/)); else music.push(t); });
    var words = music.join(' ').split(/\s+/).filter(Boolean);
    var items = [], groupId = 0, slurOpen = false, tieNext = false, chordNext = null;
    var NOTE = /([#b♯♭=♮]?)([0-7])([',]*)(_*)(\.?)/g;
    function push(it) { if (chordNext && it.kind !== 'bar') { it.chord = chordNext; chordNext = null; } items.push(it); }
    words.forEach(function (w) {
      var cm = /^(?:"([^"]+)"|\[([^\]]+)\])/.exec(w);
      while (cm) { chordNext = cm[1] || cm[2]; w = w.slice(cm[0].length); cm = /^(?:"([^"]+)"|\[([^\]]+)\])/.exec(w); }
      if (!w) return;
      if (w === '//') { if (items.length) items[items.length - 1].breakAfter = true; return; }   // forced line break (after a bar line)
      if (/^(\|\||\|\]|\|:|:\||\||:\|:)$/.test(w)) { items.push({ kind: 'bar', v: w }); return; }
      if (w === '-') { push({ kind: 'dash', beats: 1 }); return; }
      if (w === '~') { tieNext = true; return; }
      var tieAfter = false;
      if (w[0] === '~') { tieNext = true; w = w.slice(1); }
      if (w.length > 1 && w[w.length - 1] === '~') { tieAfter = true; w = w.slice(0, -1); }
      var trip = false;
      if (/^3:/.test(w)) { trip = true; w = w.slice(2); }
      var slurStart = w[0] === '(', slurEnd = w[w.length - 1] === ')';
      w = w.replace(/^\(/, '').replace(/\)$/, '');
      var m, first = true, got = [];
      NOTE.lastIndex = 0;
      groupId++;
      while ((m = NOTE.exec(w)) !== null) {
        var nat = (m[1] === '=' || m[1] === '♮');
        var acc = m[1] === '#' || m[1] === '♯' ? 1 : ((m[1] && !nat) ? -1 : 0);
        var oct = 0; for (var k = 0; k < m[3].length; k++) oct += (m[3][k] === "'" ? 1 : -1);
        var lines_ = m[4].length, dot = !!m[5];
        var beats = Math.pow(0.5, lines_) * (dot ? 1.5 : 1) * (trip ? 2 / 3 : 1);
        var it = { kind: m[2] === '0' ? 'rest' : 'note', deg: parseInt(m[2], 10), acc: acc, nat: nat, oct: oct, lines: lines_, dot: dot, beats: beats, group: groupId, trip: trip };
        if (first && slurStart) it.slurStart = true;
        if (first && tieNext) { it.tieFrom = true; tieNext = false; }
        first = false; got.push(it); push(it);
      }
      if (got.length && slurEnd) got[got.length - 1].slurEnd = true;
      if (tieAfter) tieNext = true;
      if (got.length && trip) { got[0].tripStart = true; got[got.length - 1].tripEnd = true; }
      void slurOpen;
    });
    // lyrics -> sounding notes (skip rests, tied continuations)
    var li = 0;
    items.forEach(function (it) { if (it.kind === 'note' && !it.tieFrom && li < lyr.length) { var s = lyr[li++]; if (s !== '*') it.lyric = s; } });
    return items;
  }
  function jianpuDoMidi(key, doOverride) {
    if (doOverride) return MT.midi(doOverride);
    var t = MT.parse(key || 'C', 4), pc = MT.pc(t), off = pc > 6 ? pc - 12 : pc;
    return 60 + off;
  }
  MT.parseJianpu = parseJianpu;
  function initJianpu(el) {
    var src = el.querySelector('script[type="text/x-jianpu"]');
    var text = src ? src.textContent : '';
    var key = U.data(el, 'key', 'C'), meter = U.data(el, 'meter', '4/4'), qpm = U.num(el, 'tempo', 88);
    var items = parseJianpu(text);
    var doM = jianpuDoMidi(key, U.data(el, 'do', null));
    var MAJ = [0, 0, 2, 4, 5, 7, 9, 11];
    var width = U.num(el, 'width', 680);
    var hasLyr = items.some(function (it) { return it.lyric; }), hasCh = items.some(function (it) { return it.chord; });
    var chH = hasCh ? 22 : 0, LH = (hasLyr ? 96 : 74) + chH, headH = 30;
    // layout tokens into lines
    function wOf(it) {
      if (it.kind === 'bar') return it.v === '|' ? 18 : 24;
      if (it.kind === 'dash') return 30;
      var w = it.lines >= 2 ? 20 : (it.lines === 1 ? 25 : 31);
      if (it.dot) w += 8;
      if (it.acc || it.nat) w += 8;
      if (it.lyric) w = Math.max(w, lyrW(it.lyric) + 7);      // a note is never narrower than its lyric ("the boat", not "theboat")
      return w;
    }
    function lyrW(t) {      // estimated width of a lyric at 15 px
      var w = 0;
      for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i), ch = t.charAt(i); w += c >= 0x2E80 ? 15 : /[A-Z]/.test(ch) ? 10 : /[a-z0-9]/.test(ch) ? (/[iljtf]/.test(ch) ? 5 : (/[mw]/.test(ch) ? 12 : 8.5)) : 4.5; }
      return w;
    }
    // group into measures (break only at bar lines), then balance the measures over the needed number of lines
    var maxX = width - 16, measures = [], cur = [], cw = 0;
    items.forEach(function (it) {
      cur.push(it); cw += wOf(it);
      if (it.kind === 'bar') { measures.push({ items: cur, w: cw, brk: !!it.breakAfter }); cur = []; cw = 0; }
    });
    if (cur.length) measures.push({ items: cur, w: cw });
    var total = measures.reduce(function (a, m) { return a + m.w; }, 0);
    var nl = Math.max(1, Math.ceil(total / maxX)), lines, target;
    var forced = measures.some(function (m) { return m.brk; });
    if (forced) {   // manual line breaks ("//" after a bar line); still wrap if a line gets too wide
      lines = [[]]; var fx = 0;
      measures.forEach(function (m, mi) {
        if (fx + m.w > maxX && fx > 0) { lines.push([]); fx = 0; }
        m.items.forEach(function (it) { lines[lines.length - 1].push(it); }); fx += m.w;
        if (m.brk && mi < measures.length - 1) { lines.push([]); fx = 0; }
      });
    }
    for (var tries = 0; tries < 6 && !forced; tries++) {
      target = Math.min(maxX, total / nl * 1.04);
      lines = [[]]; var x = 0;
      measures.forEach(function (m) {
        if (x + m.w > target && x > 0 && lines.length < nl) { lines.push([]); x = 0; }
        else if (x + m.w > maxX && x > 0) { lines.push([]); x = 0; }
        m.items.forEach(function (it) { lines[lines.length - 1].push(it); }); x += m.w;
      });
      var widest = Math.max.apply(null, lines.map(function (l) { return l.reduce(function (a, it) { return a + wOf(it); }, 0); }));
      if (widest <= maxX) break;
      nl++;
    }
    var H = headH + lines.length * LH + 6;
    var wrap = U.el('div', { 'class': 'mt-jp-wrap' }, el);
    var svg = U.svg('svg', { 'class': 'dg mt-jp', viewBox: '0 0 ' + width + ' ' + H, role: 'img', 'aria-label': '简谱' }, wrap);
    svg.style.maxWidth = width + 'px';
    if (lines.length > 1) svg.setAttribute('data-pcuts', lines.slice(1).map(function (l, i) { return headH + (i + 1) * LH; }).join(' '));      // E81: printed one row at a time
    var keyTxt = '1=' + MT.name(MT.parse(key, 4), 'zh', false);
    U.svg('text', { x: 4, y: 20, 'class': 'mt-jp-head' }, svg, keyTxt + '　' + meter + (U.data(el, 'show-tempo', null) ? '　♩=' + qpm : ''));
    var playable = [], t = 0, lastNote = null, barAcc = {};
    lines.forEach(function (line, li) {
      var y = headH + li * LH + 40 + chH;   // digit baseline (chord symbols, if any, sit above it)
      var xx = 10, groupRuns = {};
      line.forEach(function (it) {
        var w = wOf(it);
        if (it.kind === 'bar') {
          barAcc = {};
          var bx = xx + w / 2, y1 = y - 22, y2 = y + 8;
          if (it.v === '|') U.svg('line', { x1: bx, y1: y1, x2: bx, y2: y2, 'class': 'mt-jp-bar' }, svg);
          else if (it.v === '||') { U.svg('line', { x1: bx - 3, y1: y1, x2: bx - 3, y2: y2, 'class': 'mt-jp-bar' }, svg); U.svg('line', { x1: bx + 2, y1: y1, x2: bx + 2, y2: y2, 'class': 'mt-jp-bar' }, svg); }
          else if (it.v === '|]') { U.svg('line', { x1: bx - 4, y1: y1, x2: bx - 4, y2: y2, 'class': 'mt-jp-bar' }, svg); U.svg('rect', { x: bx, y: y1, width: 4, height: y2 - y1, 'class': 'mt-jp-thick' }, svg); }
          else if (it.v === '|:' || it.v === ':|') {
            var thickX = it.v === '|:' ? bx - 6 : bx + 2, thinX = it.v === '|:' ? bx : bx - 3, dotX = it.v === '|:' ? bx + 5 : bx - 8;
            U.svg('rect', { x: thickX, y: y1, width: 4, height: y2 - y1, 'class': 'mt-jp-thick' }, svg);
            U.svg('line', { x1: thinX, y1: y1, x2: thinX, y2: y2, 'class': 'mt-jp-bar' }, svg);
            U.svg('circle', { cx: dotX, cy: y - 12, r: 1.8, 'class': 'mt-jp-dotc' }, svg); U.svg('circle', { cx: dotX, cy: y - 3, r: 1.8, 'class': 'mt-jp-dotc' }, svg);
          }
          xx += w; return;
        }
        var g = U.svg('g', { 'class': 'mt-jp-n' }, svg);
        var cx = xx + w / 2 - (it.dot ? 4 : 0) + ((it.acc || it.nat) ? 3 : 0);
        if (it.chord) U.svg('text', { x: cx - 6, y: y - 34 - Math.max(0, it.oct || 0) * 6, 'class': 'mt-jp-ch' }, svg, it.chord);
        if (it.kind === 'dash') {
          U.svg('line', { x1: cx - 8, y1: y - 7, x2: cx + 8, y2: y - 7, 'class': 'mt-jp-dash' }, g);
          if (lastNote) { lastNote.beats += 1; lastNote.els.push(g); }
          t += 1;   // the dash itself occupies one beat: later notes start after it
          it.cx = cx; xx += w; return;
        }
        U.svg('text', { x: cx, y: y, 'text-anchor': 'middle', 'class': 'mt-jp-d' }, g, String(it.deg));
        if (it.acc || it.nat) U.svg('text', { x: cx - 14, y: y - 9, 'text-anchor': 'middle', 'class': 'mt-jp-acc' }, g, it.nat ? '♮' : (it.acc > 0 ? '♯' : '♭'));
        if (it.dot) U.svg('circle', { cx: cx + 10, cy: y - 6, r: 2, 'class': 'mt-jp-dotc' }, g);
        for (var k = 0; k < it.oct; k++) U.svg('circle', { cx: cx, cy: y - 22 - k * 6, r: 2, 'class': 'mt-jp-dotc' }, g);
        var below = y + 5 + it.lines * 4;
        for (var k2 = 0; k2 < -it.oct; k2++) U.svg('circle', { cx: cx, cy: below + 3 + k2 * 6, r: 2, 'class': 'mt-jp-dotc' }, g);
        if (it.lyric) U.svg('text', { x: cx, y: y + 34, 'text-anchor': 'middle', 'class': 'mt-jp-lyr' }, svg, it.lyric);
        it.cx = cx; it.x0 = xx + 2; it.x1 = xx + w - 2 - (it.dot ? 0 : 0);
        if (it.lines) { var gr = groupRuns[it.group] = groupRuns[it.group] || []; gr.push(it); }
        if (it.kind === 'note') {
          var key = it.deg + ':' + it.oct, ea;
          if (it.acc || it.nat) { ea = it.acc; barAcc[key] = ea; }      // explicit sign: valid until the bar line
          else ea = (key in barAcc) ? barAcc[key] : 0;
          var m = doM + MAJ[it.deg] + ea + 12 * it.oct;
          if (it.tieFrom && lastNote) { lastNote.beats += it.beats; lastNote.els.push(g); }   // tie = same pitch, longer
          else { lastNote = { midi: m, t: t, beats: it.beats, els: [g] }; playable.push(lastNote); }
        } else { lastNote = null; playable.push({ midi: null, t: t, beats: it.beats, els: [g] }); }
        it.y = y;
        t += it.beats;
        xx += w;
      });
      // underlines per beam group: for each level, one line per maximal run of notes having >= level underlines
      Object.keys(groupRuns).forEach(function (gid) {
        var run = groupRuns[gid];
        for (var lev = 1; lev <= 3; lev++) {
          var i = 0;
          while (i < run.length) {
            if (run[i].lines >= lev) {
              var j = i;
              while (j + 1 < run.length && run[j + 1].lines >= lev) j++;
              var yy = run[i].y + 4 + lev * 4;
              U.svg('line', { x1: run[i].cx - 8, y1: yy, x2: run[j].cx + 8 + (run[j].dot ? 6 : 0), y2: yy, 'class': 'mt-jp-ul' }, svg);
              i = j + 1;
            } else i++;
          }
        }
      });
      // slurs + ties + triplets
      var open = null, tripOpen = null, prev = null;
      line.forEach(function (it) {
        if (it.kind === 'note' && it.tieFrom && prev && prev.cx !== undefined) arc(prev.cx, it.cx, it.y - 26 - Math.max(0, prev.oct, it.oct) * 6, svg);
        if (it.slurStart) open = it;
        if (it.slurEnd && open) { arc(open.cx, it.cx, it.y - 28 - Math.max(0, open.oct, it.oct) * 6, svg); open = null; }
        if (it.tripStart) tripOpen = it;
        if (it.tripEnd && tripOpen) { var mx = (tripOpen.cx + it.cx) / 2; arc(tripOpen.cx, it.cx, it.y - 26, svg); U.svg('text', { x: mx, y: it.y - 34, 'text-anchor': 'middle', 'class': 'mt-jp-trip' }, svg, '3'); tripOpen = null; }
        if (it.kind === 'note' || it.kind === 'rest') prev = it;
      });
    });
    function arc(a, b, y, parent) { U.svg('path', { d: 'M' + (a - 2) + ',' + (y + 6) + ' Q' + ((a + b) / 2) + ',' + (y - 6) + ' ' + (b + 2) + ',' + (y + 6), 'class': 'mt-jp-slur' }, parent); }
    el.__jianpu = { items: items, notes: playable };
    if (el.hasAttribute('data-noplay')) return;
    var bar = U.el('div', { 'class': 'mt-ctl' }, el);
    var label = U.data(el, 'label', '播放');
    var b = U.btn('▶ ' + label, bar, 'mt-play-btn');
    var h = null;
    function stopUI() { b.textContent = '▶ ' + label; b.classList.remove('playing'); svg.querySelectorAll('.mt-hl').forEach(function (n) { n.classList.remove('mt-hl'); }); }
    b.addEventListener('click', function () {
      if (h && h.playing) { h.stop(); return; }
      var beat = 60 / qpm, evs = [];
      playable.forEach(function (p) {
        var on = function () { p.els.forEach(function (g) { g.classList.add('mt-hl'); }); };
        var off = function () { p.els.forEach(function (g) { g.classList.remove('mt-hl'); }); };
        if (p.midi === null) evs.push({ t: p.t * beat, dur: p.beats * beat, silent: true, on: on, off: off });
        else evs.push({ t: p.t * beat, dur: p.beats * beat * 0.96, midi: p.midi, vel: 0.7, on: on, off: off, timbre: U.data(el, 'timbre', 'piano') });
      });
      b.textContent = '■ 停止'; b.classList.add('playing');
      h = MT.play(evs, { onEnd: stopUI, onStop: stopUI });
    });
  }

  // ======================================================== quizzes inside checkpoints
  /* <div class="quiz" data-answer="B"><div class="q">…</div><ul class="opts"><li data-k="A">…</li>…</ul><div class="explain">…</div></div> */
  function initQuiz(q) {
    var ans = (q.getAttribute('data-answer') || '').trim();
    var opts = Array.prototype.slice.call(q.querySelectorAll('.opts > li'));
    var ex = q.querySelector('.explain');
    if (ex) ex.hidden = true;
    var fb = U.el('div', { 'class': 'quiz-fb', 'aria-live': 'polite' }, null);
    if (ex) q.insertBefore(fb, ex); else q.appendChild(fb);
    opts.forEach(function (li, i) {
      if (!li.hasAttribute('data-k')) li.setAttribute('data-k', 'ABCDEFGH'[i]);
      li.setAttribute('tabindex', '0'); li.setAttribute('role', 'button');
      var k = li.getAttribute('data-k');
      var badge = U.el('span', { 'class': 'opt-k' }, null, k);
      li.insertBefore(badge, li.firstChild);
      function choose(e) {
        if (e && e.target && e.target.closest('button, a, .mt-play')) return;   // let inline play buttons work
        if (q.classList.contains('done')) return;
        var ok = k === ans;
        li.classList.add(ok ? 'right' : 'wrong');
        if (ok) {
          q.classList.add('done', 'correct');
          opts.forEach(function (o) { if (o !== li) o.classList.add('dim'); });
          fb.textContent = q.classList.contains('retried') ? '✓ 答对了（第二次尝试）。' : '✓ 答对了！';
          fb.className = 'quiz-fb ok';
          if (ex) ex.hidden = false;
        } else {
          q.classList.add('retried');
          fb.textContent = '✗ 不对哦，再想想？（也可以点“看解析”）';
          fb.className = 'quiz-fb no';
          if (ex && !q.querySelector('.show-ex')) {
            var sb = U.btn('看解析', fb.parentNode, 'show-ex');
            fb.parentNode.insertBefore(sb, ex);
            sb.addEventListener('click', function () {
              ex.hidden = false; q.classList.add('done', 'revealed');
              opts.forEach(function (o) { if (o.getAttribute('data-k') === ans) o.classList.add('right'); else if (!o.classList.contains('wrong')) o.classList.add('dim'); });
              sb.remove();
            });
          }
        }
        var cp = q.closest('.checkpoint');
        if (cp) updateCp(cp);
      }
      li.addEventListener('click', choose);
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(e); } });
    });
  }
  function updateCp(cp) {
    var qs = cp.querySelectorAll('.quiz'), done = 0, right = 0;
    qs.forEach(function (q) { if (q.classList.contains('done')) done++; if (q.classList.contains('correct') && !q.classList.contains('retried')) right++; });
    var s = cp.querySelector('.cp-score');
    if (s) s.textContent = '已完成 ' + done + ' / ' + qs.length + (done ? ('，一次答对 ' + right + ' 题') : '');
    if (done === qs.length && qs.length) {
      cp.classList.add('cp-done');
      try { var id = location.pathname.split('/').pop() + '#' + cp.id; localStorage.setItem('mt-cp:' + id, String(right) + '/' + qs.length); } catch (e) { }
    }
  }
  function initCheckpoint(cp) {
    var head = cp.querySelector('.cp-head');
    if (head && !cp.querySelector('.cp-score')) U.el('span', { 'class': 'cp-score' }, head, '');
    updateCp(cp);
  }

  // ======================================================== printing: a long score one system at a time
  /* 阶段 7 第 4 批 E81 (阶段 6 核对人：打印练习单时《坦率》第 13–17 小节那一行被横着切开): abcjs draws a whole score as one SVG,
     and a picture taller than a page is cut wherever the page ends (break-inside: avoid cannot keep it together). Before printing
     every SVG of two or more systems — abcjs: the g.abcjs-staff-wrapper children; 简谱: the row cuts in data-pcuts — gets a copy per
     system (the same drawing cropped by its viewBox at the middle of the gap between two systems; only the top-level parts that
     reach into it are copied), and only the copies print, each break-inside: avoid. After printing the copies are removed. */
  function printCuts(svg, R, vb, k) {
    var pc = svg.getAttribute('data-pcuts');
    if (pc) return pc.split(/\s+/).filter(Boolean).map(Number).filter(function (y) { return y > vb.y && y < vb.y + vb.height; });
    var ws = [].filter.call(svg.children, function (c) { return /\babcjs-staff-wrapper\b/.test(c.getAttribute('class') || ''); }).map(function (w) {
      var r = w.getBoundingClientRect(); return { y0: vb.y + (r.top - R.top) * k, y1: vb.y + (r.bottom - R.top) * k, h: r.height };
    }).filter(function (w) { return w.h > 0; }).sort(function (a, b) { return a.y0 - b.y0; });
    var cuts = [];
    for (var i = 1; i < ws.length; i++) { var a = Math.max.apply(null, ws.slice(0, i).map(function (w) { return w.y1; })), b = ws[i].y0; cuts.push(b > a ? (a + b) / 2 : b); }
    return cuts;
  }
  function printSplit() {
    [].forEach.call(document.querySelectorAll('svg'), function (svg) {
      if (svg.__mtPL || svg.closest('.mt-plines') || !svg.parentNode) return;
      var R = svg.getBoundingClientRect(); if (!R.height || !R.width) return;
      var b0 = svg.viewBox && svg.viewBox.baseVal, vb = b0 && b0.width && b0.height ? { x: b0.x, y: b0.y, width: b0.width, height: b0.height } : { x: 0, y: 0, width: R.width, height: R.height };
      var k = vb.height / R.height, cuts = printCuts(svg, R, vb, k);
      if (!cuts.length) return;
      var ys = [vb.y].concat(cuts, [vb.y + vb.height]), kids = [].map.call(svg.children, function (c) {
        var tag = c.tagName.toLowerCase(), r = c.getBoundingClientRect && c.getBoundingClientRect();
        return { el: c, always: tag === 'style' || tag === 'defs' || tag === 'title' || !r || (!r.height && !r.width), y0: r ? vb.y + (r.top - R.top) * k : 0, y1: r ? vb.y + (r.bottom - R.top) * k : 0 };
      });
      var wrap = document.createElement('div'); wrap.className = 'mt-plines';
      for (var i = 0; i < ys.length - 1; i++) {
        var y0 = ys[i], y1 = ys[i + 1]; if (y1 - y0 < 0.5) continue;
        var c = svg.cloneNode(false);
        kids.forEach(function (q) { if (q.always || (q.y1 > y0 + 0.01 && q.y0 < y1 - 0.01)) c.appendChild(q.el.cloneNode(true)); });
        [].forEach.call(c.querySelectorAll('[id]'), function (x) { x.removeAttribute('id'); }); c.removeAttribute('id');
        c.removeAttribute('data-pcuts'); c.removeAttribute('width'); c.removeAttribute('height');
        c.setAttribute('viewBox', vb.x + ' ' + y0 + ' ' + vb.width + ' ' + (y1 - y0));
        c.setAttribute('preserveAspectRatio', 'xMinYMin meet');
        c.style.cssText = 'display:block;width:100%;height:auto;max-width:' + R.width + 'px;aspect-ratio:' + vb.width + ' / ' + (y1 - y0) + ';margin:0';
        var line = document.createElement('div'); line.className = 'mt-pline'; line.appendChild(c); wrap.appendChild(line);
      }
      svg.parentNode.insertBefore(wrap, svg.nextSibling); svg.classList.add('mt-psrc'); svg.__mtPL = wrap;
      var fig = svg.closest('figure'); if (fig) fig.classList.add('mt-pfig');      // such a figure may break between two systems
    });
  }
  function printUnsplit() {
    [].forEach.call(document.querySelectorAll('.mt-plines'), function (w) { if (w.parentNode) w.parentNode.removeChild(w); });
    [].forEach.call(document.querySelectorAll('svg.mt-psrc'), function (s) { s.classList.remove('mt-psrc'); s.__mtPL = null; });
    [].forEach.call(document.querySelectorAll('figure.mt-pfig'), function (f) { f.classList.remove('mt-pfig'); });
  }
  MT.printLines = function (on) { if (on) printSplit(); else printUnsplit(); };      // the print button and tests call it; the browser's print does too
  window.addEventListener('beforeprint', function () { try { printSplit(); } catch (e) { } });
  window.addEventListener('afterprint', function () { try { printUnsplit(); } catch (e) { } });

  // ======================================================== registry + init
  MT.widgets = MT.widgets || {};
  MT.register = function (sel, fn) { MT.widgets[sel] = fn; };
  MT.register('button.mt-play', initPlay);
  MT.register('.mt-piano', initPiano);
  MT.register('.mt-score', initScore);
  MT.register('.mt-jianpu', initJianpu);
  MT.register('.quiz', initQuiz);
  MT.register('.checkpoint', initCheckpoint);
  MT.initAll = function (root) {
    root = root || document;
    Object.keys(MT.widgets).forEach(function (sel) {
      root.querySelectorAll(sel).forEach(function (el) {
        el.__mtInit = el.__mtInit || {};
        if (el.__mtInit[sel]) return;
        el.__mtInit[sel] = true;
        guard(sel, el, function () { MT.widgets[sel](el); });
      });
    });
    window.__mtReady = true;
    document.dispatchEvent(new Event('mt-ready'));
  };
  window.__abcWarnings = window.__abcWarnings || [];
  function boot() { MT.initAll(document); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 0); });
  else setTimeout(boot, 0);
})();
