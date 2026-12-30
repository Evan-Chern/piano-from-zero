/* 《零基础钢琴弹奏》 pn-midi: optional Web MIDI (feature-detected) + the MIDI self-check widget (.pn-midicheck).
 *   PN.midi.supported()            navigator.requestMIDIAccess exists (Safari on iPad: no; bridge browsers / desktop Chrome: yes)
 *   PN.midi.connect() -> Promise   ask for access, attach every input, keep listening to hot-plug
 *   PN.midi.on(fn)                 fn({type:'on'|'off'|'cc', note, vel, cc, val, t (AudioContext seconds), ts (ms), port}) ; returns unsubscribe
 *   PN.midi.watch(fn) -> {hit, stop()}   a take judged on MIDI: fn('midi') once when its MIDI input goes away on the way (7z3)
 *   PN.midi.send(note, vel, whenCtx, durSec, ch)   note to the first output (the FP-18), scheduled with MIDI timestamps */
(function () {
  'use strict';
  var PN = window.PN = window.PN || {};
  var M = PN.midi = { access: null, listeners: [], connected: false, outs: [], ins: [], log: [] };
  M.supported = function () { return !!navigator.requestMIDIAccess; };
  /* result of the MIDI self-check on this device: true = MIDI timing can be trusted, false = not, null = not tested */
  M.trusted = function () { try { var v = JSON.parse(localStorage.getItem('pn-midicheck') || 'null'); return v && typeof v.timing === 'boolean' ? v.timing : null; } catch (e) { return null; } };
  function ctxTime(ts) {
    var c = window.MT && MT.audio.ctx;
    if (!c) return ts / 1000;
    if (c.getOutputTimestamp) {
      var o = c.getOutputTimestamp();
      if (o && o.performanceTime) return o.contextTime + (ts - o.performanceTime) / 1000;
    }
    return c.currentTime - (performance.now() - ts) / 1000;
  }
  function onMsg(e) {
    var d = e.data, st = d[0] & 0xf0, ev = null;
    if (st === 0x90 && d[2] > 0) ev = { type: 'on', note: d[1], vel: d[2] };
    else if (st === 0x80 || (st === 0x90 && d[2] === 0)) ev = { type: 'off', note: d[1], vel: 0 };
    else if (st === 0xb0) ev = { type: 'cc', cc: d[1], val: d[2] };
    if (!ev) return;
    ev.ts = e.timeStamp || performance.now(); ev.t = ctxTime(ev.ts);
    ev.port = portKey(e.currentTarget || e.target);      // 7z3: which input it came from (M.watch)
    M.log.push(ev); if (M.log.length > 2000) M.log.splice(0, 1000);
    M.listeners.slice().forEach(function (fn) { try { fn(ev); } catch (err) { } });
  }
  /* 7z3: a port unplugged may stay in the access's maps with its state 'disconnected' (Chrome keeps it there for a replug): it is
     not counted — before, the book went on taking MIDI as connected after the cable was pulled */
  function portKey(p) { return p ? String(p.id || p.name || '') : ''; }
  function attach() {
    M.ins = []; M.outs = [];
    M.access.inputs.forEach(function (inp) { inp.onmidimessage = onMsg; if (inp.state !== 'disconnected') M.ins.push(inp); });
    M.access.outputs.forEach(function (o) { if (o.state !== 'disconnected') M.outs.push(o); });
    M.connected = M.ins.length > 0;
  }
  /* 7z (data-need="midi"): every change of the connection is told — to the listeners ({type: 'state'}) and as a page event
     'pn-midi-state' {connected}: the first connection too (it used to be told only to the one who asked), so a test waiting for MIDI
     opens when the book reconnects by itself after the page has loaded */
  function told(e) {
    M.listeners.slice().forEach(function (fn) { try { fn({ type: 'state', port: e && e.port && e.port.name, state: e && e.port && e.port.state }); } catch (err) { } });
    try { document.dispatchEvent(new CustomEvent('pn-midi-state', { detail: { connected: M.connected } })); } catch (err) { }
  }
  M._told = told;      // tests
  M.connect = function () {
    if (M.access) { attach(); told(null); return Promise.resolve(M); }
    if (!M.supported()) return Promise.reject(new Error('这个浏览器不支持网页 MIDI（iPad 的 Safari 不支持；可以用 MIDI 桥接浏览器，或电脑上的 Chrome / Edge）'));
    return navigator.requestMIDIAccess({ sysex: false }).then(function (acc) {
      M.access = acc; attach();
      acc.onstatechange = function (e) { attach(); told(e); };
      told(null);
      return M;
    });
  };
  M.on = function (fn) { M.listeners.push(fn); return function () { var i = M.listeners.indexOf(fn); if (i >= 0) M.listeners.splice(i, 1); }; };
  /* 7z3 (协调人 12-30, as 7w E228's “中途被打断”): a take judged on MIDI whose MIDI input goes away on the way (unplugged: its state
     'disconnected', or gone from the inputs) stops at once and counts neither way. M.watch(fn) at the start of the take (MIDI
     connected): fn('midi') once, when an input that was there at the start is gone and it is the one in use — the one the take's
     notes came from; before the first note, any of them (with one input, that one) — or no input is left; w.hit = 'midi' (null: none),
     w.stop() when the take is over. MIDI coming back does not resume it (the take starts again with its button) */
  M.watch = function (fn) {
    var w = { hit: null, off: false }, start = M.ins.map(portKey), used = {};
    var un = M.on(function (ev) {
      if (w.off || w.hit) return;
      if (ev.type !== 'state') { if (ev.port) used[ev.port] = 1; return; }
      var now = M.ins.map(portKey), lost = start.filter(function (k) { return now.indexOf(k) < 0; });
      var anyUsed = Object.keys(used).length > 0;
      if (!M.connected || (lost.length && (!anyUsed || lost.some(function (k) { return used[k]; })))) {
        w.hit = 'midi';
        try { fn('midi'); } catch (e) { if (PN.errors) PN.errors.push('midi.watch: ' + e); }
      }
    });
    w.stop = function () { w.off = true; un(); };
    return w;
  };
  PN.MIDI_GONE_TXT = 'MIDI 在测的途中断开了：这一遍不算，不记合格也不记没合格。接好以后重新开始。';      // 7z3: what a take stopped by it says
  M.send = function (note, vel, whenCtx, dur, ch) {
    var o = M.outs[0]; if (!o) return false;
    ch = (ch || 1) - 1;
    var c = MT.audio.ctx, now = performance.now();
    var at = whenCtx && c ? now + Math.max(0, (whenCtx - c.currentTime) * 1000) : now;
    try {
      o.send([0x90 | ch, note, Math.max(1, Math.min(127, Math.round(vel || 80)))], at);
      o.send([0x80 | ch, note, 0], at + (dur || 0.5) * 1000);
      return true;
    } catch (e) { return false; }
  };
  // ---------------------------------------------------------------- top-bar button + auto reconnect on every page
  /* Only where the browser has Web MIDI (not iPad Safari). After the first successful connection the book remembers it
     (localStorage pn-midi-auto) and reconnects silently on every page, so MIDI grading and the MIDI remote work in lessons. */
  function topbarButton() {
    if (!M.supported()) return;
    var bar = document.querySelector('.topbar'), stop = document.getElementById('stopAll');
    if (!bar || document.getElementById('pnMidiBtn')) return;
    var b = document.createElement('button'); b.className = 'tbtn'; b.id = 'pnMidiBtn'; b.type = 'button';
    function show() { b.textContent = M.connected ? 'MIDI ✓' : '连接 MIDI'; b.title = M.connected ? '已连接：' + M.ins.map(function (i) { return i.name; }).join('、') : '连接电钢琴的 MIDI（可选）'; }
    b.onclick = function () {
      M.connect().then(function () { if (M.connected) { try { localStorage.setItem('pn-midi-auto', '1'); } catch (e) { } } show(); })
        .catch(function (err) { b.textContent = 'MIDI ✗'; b.title = String(err && err.message || err); });
    };
    if (stop && stop.parentNode === bar) bar.insertBefore(b, stop); else bar.appendChild(b);
    show();
    M.on(function (ev) { if (ev.type === 'state') show(); });
    var auto = null; try { auto = localStorage.getItem('pn-midi-auto'); } catch (e) { }
    if (auto === '1' && !navigator.webdriver) M.connect().then(show).catch(function () { });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', topbarButton); else topbarButton();

  /* MIDI remote keys for practice mode: A0 = previous, B♭0 = play/stop, B0 = next */
  M.REMOTE = { 21: 'prev', 22: 'toggle', 23: 'next' };

  // ---------------------------------------------------------------- self-check widget
  var el = function (t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
  var ITEMS = [
    ['notes', '接收音符：按下、松开和力度', '先弹 C4，再在任意一个键上轻弹一下、重弹一下。'],
    ['precision', '时间精度（不被凑整到屏幕刷新）', '在同一个键上尽量快地连弹 12 下。'],
    ['latency', '延迟稳定', '点“开始”后跟着节拍器，在 C4 上弹 16 拍。'],
    ['pairs', '消息不丢失', '前面几项做完后自动统计：每个“按下”都要有对应的“松开”。'],
    ['pedal', '延音踏板（踩下、抬起）', '踩下、抬起踏板各 3 次。'],
    ['halfpedal', '踏板的深浅（需要 DP-10，可选）', '慢慢把踏板踩到底，再慢慢抬起。'],
    ['out', '向琴发送音符（MIDI 输出）', '点“发一个音”，确认琴里响了一声。'],
    ['outtime', '按时刻发送音符', '点“发 8 个音”，听它们是否均匀。'],
    ['hotplug', '插拔通知', '拔下 USB 线，再插上。']];
  function initCheck(box) {
    box.classList.add('pn-w'); box.innerHTML = '';
    box.appendChild(el('div', 'pn-head', '▶ MIDI 自检：逐项检查这个浏览器能不能用书里的 MIDI 功能'));
    var top = el('div', 'pn-row'), bConn = el('button', 'pn-btn big', '连接 MIDI'), stat = el('span', 'pn-note', M.supported() ? '这个浏览器支持网页 MIDI。用 USB 线（iPad 用 USB-C 转 USB-B 线）连好 FP-18，再点“连接 MIDI”。' : '这个浏览器不支持网页 MIDI：书里的 MIDI 评分不会出现，改用录音分析器和检查表。');
    top.appendChild(bConn); top.appendChild(stat); box.appendChild(top);
    var tab = el('table', 'tbl'), res = {};
    tab.innerHTML = '<thead><tr><th>功能</th><th>怎么做</th><th>结果</th></tr></thead>';
    var tb = el('tbody'); tab.appendChild(tb);
    ITEMS.forEach(function (it) {
      var tr = el('tr'); tr.innerHTML = '<td>' + it[1] + '</td><td>' + it[2] + '</td><td class="r">—</td>';
      tb.appendChild(tr); res[it[0]] = tr.querySelector('.r');
    });
    box.appendChild(tab);
    var acts = el('div', 'pn-row'), bLat = el('button', 'pn-btn', '开始延迟测试'), bOut = el('button', 'pn-btn', '发一个音'), bOut8 = el('button', 'pn-btn', '发 8 个音');
    var bYes = el('button', 'pn-btn', '听到了'), bEven = el('button', 'pn-btn', '很均匀'), bUneven = el('button', 'pn-btn', '不均匀');
    [bLat, bOut, bYes, bOut8, bEven, bUneven].forEach(function (b) { acts.appendChild(b); });
    box.appendChild(acts);
    var notes = [], ons = {}, offs = 0, onsN = 0, ccs = [], fast = [], latDev = null;
    function set(k, ok, txt) { res[k].innerHTML = ok === null ? '<span class="pn-note">— ' + txt + '</span>' : '<span class="' + (ok ? 'pass' : 'fail') + '">' + (ok ? '✓ ' : '✗ ') + txt + '</span>'; }
    function verdictSummary() {
      var core = ['notes', 'precision', 'latency', 'pairs', 'pedal'].every(function (k) { return /✓/.test(res[k].textContent); });
      stat.textContent = core ? '前 5 项都通过：这台设备上的 MIDI 评分可以信任。' : '前 5 项还没有全部通过：没通过的那些评分请改用录音分析器或检查表。';
      // remember the timing verdict: the recording analyzers only use MIDI timing when it was not found unreliable here
      var pOk = /✓/.test(res.precision.textContent), pBad = /✗/.test(res.precision.textContent), lOk = /✓/.test(res.latency.textContent), lBad = /✗/.test(res.latency.textContent);
      if ((pOk || pBad) && (lOk || lBad)) { try { localStorage.setItem('pn-midicheck', JSON.stringify({ date: new Date().toISOString().slice(0, 10), timing: pOk && lOk })); } catch (e) { } }
    }
    bConn.onclick = function () {
      M.connect().then(function () {
        if (M.connected) { try { localStorage.setItem('pn-midi-auto', '1'); } catch (e) { } }
        stat.textContent = M.connected ? '已连接：' + M.ins.map(function (i) { return i.name; }).join('、') : '已经允许 MIDI，但没有找到输入设备：检查线和琴的电源。';
        res.hotplug.textContent = '等待插拔……';
        M.on(function (ev) {
          if (ev.type === 'state') { set('hotplug', true, '收到插拔通知（' + (ev.port || '') + ' ' + (ev.state || '') + '）'); return; }
          if (ev.type === 'on') {
            onsN++; ons[ev.note] = (ons[ev.note] || 0) + 1; notes.push(ev);
            var vs = notes.map(function (n) { return n.vel; });
            var names = notes.slice(-4).map(function (n) { return MT.name(MT.fromMidi(n.note), 'zh'); }).join(' ');
            var first = notes[0].note, transposed = first !== 60 && Math.abs(first - 60) <= 6;
            if (notes.length >= 3) set('notes', Math.max.apply(null, vs) - Math.min.apply(null, vs) >= 20 && !transposed, '收到 ' + notes.length + ' 个音（最近：' + names + '），力度 ' + Math.min.apply(null, vs) + '–' + Math.max.apply(null, vs) +
              (transposed ? '。你先弹的是 C4，书收到的却是 ' + MT.name(MT.fromMidi(first), 'zh') + '：琴上可能开了移调（说明书第 8 页），把移调调回 0 再测' : ''));
            else res.notes.textContent = '收到：' + names;
            fast.push(ev.ts);
            if (fast.length >= 12) {
              var d = []; for (var i = 1; i < fast.length; i++) d.push(fast[i] - fast[i - 1]);
              var frac = d.map(function (x) { var r = x / 16.667; return Math.abs(r - Math.round(r)); });
              var quant = frac.filter(function (f) { return f < 0.06; }).length / frac.length > 0.8;
              set('precision', !quant, quant ? '时间看起来被凑整到约 17 毫秒（屏幕刷新），节奏类 MIDI 评分不可信' : '时间精度正常');
              fast = [];
            }
          } else if (ev.type === 'off') { offs++; }
          else if (ev.type === 'cc' && ev.cc === 64) {
            ccs.push(ev.val);
            var downs = ccs.filter(function (v) { return v >= 64; }).length, mids = ccs.filter(function (v) { return v > 5 && v < 122; }).length;
            if (downs >= 3) set('pedal', true, '收到踩下 / 抬起');
            set('halfpedal', mids >= 3 ? true : null, mids >= 3 ? '有中间值：可以做半踏板练习' : '只有“踩下 / 抬起”两种值：随琴的 DP-2 是开关踏板，这一项不适用');
          }
          if (onsN >= 5) set('pairs', Math.abs(onsN - offs) <= 1, '按下 ' + onsN + ' 次、松开 ' + offs + ' 次');
          verdictSummary();
        });
      }).catch(function (err) { stat.textContent = String(err.message || err); });
    };
    bLat.onclick = function () {
      if (!M.connected) { stat.textContent = '先连接 MIDI。'; return; }
      var met = new PN.Metro({ bpm: 80, meter: '4/4', countIn: 1 }); met.start();
      var grid = []; for (var i = 0; i < 16; i++) grid.push(met.beatTime(i));
      var got = [], un = M.on(function (ev) { if (ev.type === 'on') got.push(ev.t); });
      setTimeout(function () {
        met.stop(); un();
        var g = PN.dsp.matchGrid(got, grid, 0.25), st = PN.dsp.stats(g.dev);
        latDev = st;
        set('latency', g.dev.length >= 12 && st.sd < 18, '平均 ' + Math.round(st.mean) + ' 毫秒、波动（标准差）' + Math.round(st.sd) + ' 毫秒');
        verdictSummary();
      }, (grid[15] - MT.audio.ctx.currentTime + 1) * 1000);
    };
    // 7w E227 (RB3 必改 4): no component sends to the piano (PN.midi.send: this check only) — items 7 and 8 say they do not affect grading
    var NO_OUT = '（书现在不往琴里发声，不影响评分）', NO_OUT8 = '（书现在不用 MIDI 输出，不影响评分）';
    bOut.onclick = function () { set('out', M.send(60, 90, null, 0.6), M.outs.length ? '已发送 C4：琴里响了就点“听到了”' : '没有找到 MIDI 输出' + NO_OUT); };
    bYes.onclick = function () { set('out', true, '琴里响了：MIDI 输出正常' + NO_OUT); };
    bOut8.onclick = function () {
      if (!M.outs.length) { set('outtime', false, '没有找到 MIDI 输出' + NO_OUT8); return; }
      var c = MT.audio.ensure(); for (var i = 0; i < 8; i++) M.send(60 + (i % 2) * 7, 80, c.currentTime + 0.3 + i * 0.25, 0.2); res.outtime.textContent = '已发送，请判断是否均匀';
    };
    bEven.onclick = function () { set('outtime', true, '发出去的时刻稳' + NO_OUT8); };
    bUneven.onclick = function () { set('outtime', false, '发出去的时刻不稳' + NO_OUT8); };
  }
  PN.register('.pn-midicheck', initCheck);
})();
