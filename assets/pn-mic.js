/* 《零基础钢琴弹奏》 pn-mic: microphone capture, DSP (onsets, level, YIN pitch), latency calibration,
 * recording analyzer .pn-rec (modes drop | even | timing | dyn | pitch | free) and pitch meter .pn-pitch.
 * All analysis functions are pure (PN.dsp.*) so they can be tested offline with synthetic buffers. */
(function () {
  'use strict';
  var PN = window.PN = window.PN || {};
  var el = function (t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };

  // ================================================================ DSP
  var D = PN.dsp = {};
  D.fft = function (re, im) {                      // in-place radix-2
    var n = re.length, i, j, k, m;
    for (i = 1, j = 0; i < n; i++) {
      var bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (m = 2; m <= n; m <<= 1) {
      var ang = -2 * Math.PI / m, wr = Math.cos(ang), wi = Math.sin(ang);
      for (k = 0; k < n; k += m) {
        var cr = 1, ci = 0;
        for (j = 0; j < m / 2; j++) {
          var ar = re[k + j], ai = im[k + j], br = re[k + j + m / 2], bi = im[k + j + m / 2];
          var tr = br * cr - bi * ci, ti = br * ci + bi * cr;
          re[k + j] = ar + tr; im[k + j] = ai + ti; re[k + j + m / 2] = ar - tr; im[k + j + m / 2] = ai - ti;
          var ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
        }
      }
    }
  };
  function hann(n) { var w = new Float32Array(n); for (var i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)); return w; }
  var HANN = {};
  D.rmsDb = function (x, a, b) {
    a = Math.max(0, a | 0); b = Math.min(x.length, b | 0);
    var s = 0; for (var i = a; i < b; i++) s += x[i] * x[i];
    return 10 * Math.log10(s / Math.max(1, b - a) + 1e-12);
  };
  /* onset detection: spectral flux (N=1024, hop=256) + adaptive threshold, refined on a 1.5 ms energy envelope.
   * returns [{t: seconds, db: peak level dBFS in the 80 ms after the onset}] */
  D.onsets = function (x, sr, opt) {
    opt = opt || {};
    var N = 1024, H = 256, w = HANN[N] || (HANN[N] = hann(N));
    var nf = Math.max(0, Math.floor((x.length - N) / H) + 1);
    var k0 = Math.floor(80 * N / sr), k1 = Math.min(N / 2, Math.floor((opt.maxHz || 9000) * N / sr));
    var prev = new Float32Array(N / 2), flux = new Float32Array(nf), en = new Float32Array(nf);
    var re = new Float32Array(N), im = new Float32Array(N);
    for (var f = 0; f < nf; f++) {
      var o = f * H, e = 0;
      for (var i = 0; i < N; i++) { var v = x[o + i]; re[i] = v * w[i]; im[i] = 0; e += v * v; }
      en[f] = 10 * Math.log10(e / N + 1e-12);
      D.fft(re, im);
      var fl = 0;
      for (var k = k0; k < k1; k++) {
        var mg = Math.log(1 + 100 * Math.sqrt(re[k] * re[k] + im[k] * im[k]));
        var d = mg - prev[k]; if (d > 0.25) fl += d; prev[k] = mg;
      }
      flux[f] = fl;
    }
    // noise floor: 15th percentile of frame energy — of the whole take, or (opt.floorSec, the count-in before the first expected
    // note) of the frames before the playing starts, whichever is lower: in a long piece that never goes quiet (legato, a held
    // right hand over a moving left hand) the 15th percentile of the whole take IS the playing, and every new note failed the
    // "10 dB above the floor" gate (阶段 4 W10: 《绿袖子》 185 of 188 notes missed on a synthetic take, 《坦率》 265 of 282)
    var sorted = Array.prototype.slice.call(en).sort(function (a, b) { return a - b; });
    var floor = sorted.length ? sorted[Math.floor(sorted.length * 0.15)] : -100;
    var fmax = 0; for (f = 0; f < nf; f++) if (flux[f] > fmax) fmax = flux[f];
    function fluxPeak(g) {      // a peak of the spectral flux above its local median (the first gate of every onset below)
      if (!(flux[g] >= flux[g - 1] && flux[g] > flux[g + 1])) return false;
      var lo2 = Math.max(0, g - 8), hi2 = Math.min(nf, g + 9), lc = [];
      for (var q2 = lo2; q2 < hi2; q2++) lc.push(flux[q2]);
      lc.sort(function (a, b) { return a - b; });
      return flux[g] >= lc[Math.floor(lc.length / 2)] * 1.3 + fmax * (opt.rel || 0.05);
    }
    // 阶段 7 第 2e 批 E69 (W22): opt.floorLead — a take with no count-in (pitch mode without data-bpm): the room before the first note
    // is the floor's sample, from "开始" to the first onset (under 0.3 s: the first 0.5 s, its quietest fifth — no count-in clicks to
    // stay above). A legato, fast take (2.2 notes a second and more) never goes quiet, so its 15th percentile was the playing: with
    // 1 s of quiet at the start, 《小星星》 lost 8–31 of 42 notes
    var floorPct = 0.5;
    if (opt.floorLead && !(opt.floorSec > 0.3)) {
      var f1 = -1; for (var g1 = 1; g1 < nf - 1 && f1 < 0; g1++) if (fluxPeak(g1)) f1 = g1;
      var lead = f1 > 0 ? f1 * H / sr - 0.03 : 0;
      opt.floorSec = lead >= 0.3 ? lead : 0.5; floorPct = 0.2;
    }
    if (opt.floorSec && opt.floorSec > 0.3) {
      var nPre = Math.min(nf, Math.floor((opt.floorSec * sr - N) / H) + 1);
      if (nPre >= 8) { var pre = Array.prototype.slice.call(en, 0, nPre).sort(function (a, b) { return a - b; }); floor = Math.min(floor, pre[Math.floor(pre.length * floorPct)]); }
    }
    var minGap = Math.round((opt.minIOI || 0.07) * sr / H), win = 8, out = [], last = -1e9;
    for (f = 1; f < nf - 1; f++) {
      if (!(flux[f] >= flux[f - 1] && flux[f] > flux[f + 1])) continue;
      var lo = Math.max(0, f - win), hi = Math.min(nf, f + win + 1), loc = [];
      for (var q = lo; q < hi; q++) loc.push(flux[q]);
      loc.sort(function (a, b) { return a - b; });
      var thr = loc[Math.floor(loc.length / 2)] * 1.3 + fmax * (opt.rel || 0.05);
      if (flux[f] < thr) { if (opt.dbg) opt.dbg.push({ t: f * H / sr, why: 'flux', v: flux[f], thr: thr }); continue; }
      var lvl = Math.max(en[Math.min(nf - 1, f + 1)], en[Math.min(nf - 1, f + 2)], en[Math.min(nf - 1, f + 3)]);
      if (lvl < floor + (opt.gate || 10)) { if (opt.dbg) opt.dbg.push({ t: f * H / sr, why: 'level' }); continue; }
      if (f - last < minGap) { if (out.length && flux[f] > out[out.length - 1]._fl) { out.pop(); } else continue; }
      out.push({ f: f, _fl: flux[f] }); last = f;
    }
    // refine on a 1.5 ms RMS envelope: background b (min in the 30 ms before), peak p (max in the analysis window);
    // onset = first time the envelope crosses b + (p - b) / 2 (linear RMS). Reject candidates that add < 1.5 dB.
    var hop2 = Math.max(16, Math.round(sr * 0.0015));
    function rmsLin(a) { var s2 = 0, b2 = Math.min(x.length, a + hop2); for (var i2 = Math.max(0, a); i2 < b2; i2++) s2 += x[i2] * x[i2]; return Math.sqrt(s2 / hop2); }
    var res = [];
    out.forEach(function (p) {
      var a = Math.max(0, p.f * H - Math.round(0.012 * sr)), b = Math.min(x.length - hop2, p.f * H + N + Math.round((opt.extend || 0.004) * sr));
      var env = [], pos = [];
      for (var s = a; s < b; s += hop2) { env.push(rmsLin(s)); pos.push(s); }
      if (!env.length) return;
      var pi = 0; for (var j = 1; j < env.length; j++) if (env[j] > env[pi]) pi = j;
      var pre0 = Math.max(0, a - Math.round(0.030 * sr)), bg = 0;
      for (var s3 = pre0; s3 <= a; s3 += hop2) bg = Math.max(bg, rmsLin(s3));
      if (env[pi] <= bg * 1.05) { bg = 1e9; for (j = 0; j < pi; j++) bg = Math.min(bg, env[j]); if (bg > env[pi]) bg = 0; }
      var half = bg + (env[pi] - bg) / 2, oi = pi;
      for (j = 0; j <= pi; j++) { if (env[j] >= half) { oi = j; break; } }
      var t0 = pos[oi];
      // energy gate: new note must add energy
      var before = D.rmsDb(x, t0 - Math.round(0.030 * sr), t0 - Math.round(0.003 * sr));
      // near an expected note time (opt.near, capture seconds) a smaller rise is enough: a soft left-hand note under a held
      // right-hand note, or the same key struck again right after its release, adds only ~1 dB (阶段 4 R2A; the spectral-flux and
      // level gates above still have to pass, so silence near an expected time gives nothing)
      var need = opt.rise || 1.5, far = false, afterEnd = false;
      if (opt.near && opt.near.length) {
        var tt = t0 / sr, nt = opt.nearTol || 0.1, dmin = 1e9;
        for (var z = 0; z < opt.near.length; z++) dmin = Math.min(dmin, Math.abs(opt.near[z] - tt));
        if (dmin <= nt) need = Math.min(need, opt.riseNear || 0.6);
        // … and far from every expected time a candidate must be a clear new note (3 dB): under the pedal the ringing chord
        // swells and beats, and those swells (1.6–1.8 dB on a synthetic take) came out as extra notes (阶段 4 W9, 第 30 课 C 部分)
        else if (dmin > Math.max(0.12, nt * 1.2)) {
          far = true;
          // after the last expected note (the final chord ringing, or the ending pushed back by a stop): the 08:32 rule — a clear
          // 3 dB new note, its level after the onset in a 30 ms window. The B′ windows and the 1.5 dB gate of D1 are for candidates
          // inside the piece: after a half-beat stop the late last note has a smaller B′ rise and an expected pitch, so D1 dropped
          // it and tail went back to 0 (阶段 5 R2B 第七节)
          if (opt._lastNear === undefined) opt._lastNear = Math.max.apply(null, opt.near);
          afterEnd = tt > opt._lastNear;
          /* 7q E177 (W25: 第 54 课《小城地图》♩=88 停半拍查不出): after the end 2 dB, not 3 — the late last chord after a half-beat
             stop rose 1.6–2.8 dB over the notes still ringing under the pedal (6 of 12 takes missed at ♩=88); a correct take's
             candidates after its final chord rose at most 0.96 dB (30 takes). The swells inside a piece (1.6–1.8 dB) keep their 3 dB */
          need = Math.max(need, afterEnd ? 2 : (opt.riseFar || 3));
        }
      }
      // the level after the onset: the loudest 10 ms window of the next 60 ms. Far from every expected time it is compared like
      // with like: "before" is also the loudest 10 ms window (every 5 ms, 45→3 ms before the onset) when that is larger than the
      // 27 ms RMS — 10 ms is shorter than one period of F2–C3, so a held low chord's 10 ms level swings 3–5 dB with the phase; taking
      // the loudest window on both sides cancels the swing (真采样核对 A1: 第 20 课四条循环 17–27 extra notes on a correct take),
      // while a real attack's spike still stands out. (A 30 ms "after" window did the same but blunted real attacks: short extra
      // notes over a ringing left hand were missed — 真采样复测 4.5/4.7, B′.)
      var wl = Math.round(0.010 * sr), wA = afterEnd ? Math.round(0.030 * sr) : wl, after = -200;
      if (far && !afterEnd) { var bm = -200; for (var ub = t0 - Math.round(0.045 * sr); ub + wl <= t0 - Math.round(0.003 * sr); ub += Math.round(0.005 * sr)) bm = Math.max(bm, D.rmsDb(x, ub, ub + wl)); before = Math.max(before, bm); }
      for (var u = t0; u <= Math.min(x.length - wA, t0 + Math.round(0.06 * sr) - wA); u += wl) after = Math.max(after, D.rmsDb(x, u, u + wA));
      if (after <= -200) after = D.rmsDb(x, t0, t0 + wA);
      if (after - before < need) { if (opt.dbg) opt.dbg.push({ t: t0 / sr, why: 'rise', v: after - before, need: need }); return; }
      if (res.length && (t0 / sr - res[res.length - 1].t) < (opt.minIOI || 0.09)) {
        if (after > res[res.length - 1].db) res.pop(); else return;
      }
      var pk = -200;
      // dynamics ladders (mode dyn, opt.lvl50): one 50 ms RMS window 5–55 ms after the onset — the loudest 10 ms window swings with
      // the phase and two equal steps could not be told from a correct ladder (真采样复测 4.7 G); only for dyn (wdb got worse elsewhere)
      if (opt.lvl50) pk = D.rmsDb(x, t0 + Math.round(0.005 * sr), Math.min(x.length, t0 + Math.round(0.055 * sr)));
      else for (var u2 = t0; u2 < Math.min(x.length, t0 + Math.round(0.08 * sr)); u2 += wl) pk = Math.max(pk, D.rmsDb(x, u2, u2 + wl));
      res.push({ t: t0 / sr, db: pk, rise: after - before });
    });
    return res;
  };
  /* YIN fundamental estimate on x[a .. a+n) ; returns {f0, conf} (conf 0..1, f0 = 0 if none) */
  D.yin = function (x, sr, a, n, fmin, fmax) {
    fmin = fmin || 55; fmax = fmax || 1600;
    var tmin = Math.floor(sr / fmax), tmax = Math.min(Math.floor(sr / fmin), Math.floor(n / 2));
    if (a + n > x.length) n = x.length - a;
    if (n < 2 * tmax) tmax = Math.floor(n / 2);
    var d = new Float32Array(tmax + 1), cm = new Float32Array(tmax + 1), run = 0;
    for (var tau = 1; tau <= tmax; tau++) {
      var s = 0;
      for (var i = 0; i < n - tmax; i++) { var df = x[a + i] - x[a + i + tau]; s += df * df; }
      d[tau] = s; run += s; cm[tau] = run > 0 ? s * tau / run : 1;
    }
    var best = -1;
    for (tau = tmin; tau <= tmax; tau++) { if (cm[tau] < 0.15) { while (tau + 1 <= tmax && cm[tau + 1] < cm[tau]) tau++; best = tau; break; } }
    if (best < 0) { var mv = 1e9; for (tau = tmin; tau <= tmax; tau++) if (cm[tau] < mv) { mv = cm[tau]; best = tau; } if (mv > 0.35) return { f0: 0, conf: 0 }; }
    var x0 = best > 1 ? cm[best - 1] : cm[best], x2 = best < tmax ? cm[best + 1] : cm[best], den = x0 + x2 - 2 * cm[best];
    var bt = den !== 0 ? best + (x0 - x2) / (2 * den) : best;
    return { f0: sr / bt, conf: Math.max(0, 1 - cm[best]), tau: bt, cm: cm, tmin: tmin };      // tau, cm: E85
  };
  D.midiOf = function (f) { return 69 + 12 * Math.log(f / 440) / Math.LN2; };
  /* pitch of the note starting at time t: analyse 40–130 ms after the attack */
  D.pitchAt = function (x, sr, t) {
    var a = Math.round((t + 0.04) * sr), n = Math.round(0.09 * sr);
    var r = D.yin(x, sr, a, n);
    if (!r.f0) return null;
    var m = D.midiOf(r.f0);
    return { midi: m, near: Math.round(m), cents: Math.round((m - Math.round(m)) * 100), conf: r.conf };
  };
  /* 7g E85 (W22: pitch 模式叠按时音高认错): a note struck while the one before still sounds (legato, the keys overlapping) — the
     two together repeat only at a common subperiod, and YIN takes that: a pitch far below the written notes (A3 after D4 heard as D2,
     E4 after G4 as C2, F4 after C4 as F3). When the pitch heard is more than 2 semitones below the lowest written note (lo), the
     periods tau/2 … tau/8 with a dip of their own (YIN's cumulative mean ≤ 0.4) inside lo–hi are the notes sounding; the new one is
     the best dip that is not the note heard just before (prev). A note really played that low has no such dips: it stays as heard. */
  D.pitchAtSub = function (x, sr, t, lo, hi, prev) {
    var a = Math.round((t + 0.04) * sr), n = Math.round(0.09 * sr), r = D.yin(x, sr, a, n);
    if (!r.f0) return null;
    var m = D.midiOf(r.f0), out = { midi: m, near: Math.round(m), cents: Math.round((m - Math.round(m)) * 100), conf: r.conf };
    if (lo === null || lo === undefined || out.near >= lo || !r.cm) return out;
    var cm = r.cm, cands = [];
    for (var k = 2; k <= 8; k++) {
      var tk = r.tau / k; if (tk < r.tmin) break;
      var i0 = Math.max(r.tmin, Math.floor(tk * 0.97)), i1 = Math.min(cm.length - 2, Math.ceil(tk * 1.03)), bi = -1, bv = 1e9;
      for (var i = i0; i <= i1; i++) if (cm[i] < bv) { bv = cm[i]; bi = i; }
      if (bi < 1 || bv > 0.4) continue;
      var den = cm[bi - 1] + cm[bi + 1] - 2 * cm[bi], bt = den !== 0 ? bi + (cm[bi - 1] - cm[bi + 1]) / (2 * den) : bi;
      var mm = D.midiOf(sr / bt), nn = Math.round(mm);
      if (nn < lo || nn > hi) continue;
      cands.push({ midi: mm, near: nn, cm: bv });
    }
    if (!cands.length) return out;
    var np = cands.filter(function (c) { return !prev || c.near !== prev.near; }), pool = np.length ? np : cands;
    pool.sort(function (p, q) { return p.cm - q.cm; });
    var c0 = pool[0];
    return { midi: c0.midi, near: c0.near, cents: Math.round((c0.midi - c0.near) * 100), conf: Math.max(0, 1 - c0.cm), sub: out.near };
  };
  D.stats = function (arr) {
    var n = arr.length; if (!n) return { n: 0, mean: 0, sd: 0 };
    var m = 0; arr.forEach(function (v) { m += v; }); m /= n;
    var s = 0; arr.forEach(function (v) { s += (v - m) * (v - m); });
    return { n: n, mean: m, sd: Math.sqrt(s / Math.max(1, n - 1)) };
  };
  /* "±y dB": smallest y such that 90% of the levels lie within mean ± y */
  D.spread90 = function (dbs) {
    var st = D.stats(dbs); if (!st.n) return 0;
    var dev = dbs.map(function (v) { return Math.abs(v - st.mean); }).sort(function (a, b) { return a - b; });
    return dev[Math.min(dev.length - 1, Math.ceil(dev.length * 0.9) - 1)];
  };
  /* interval CV: sd / mean of successive inter-onset intervals */
  D.cv = function (ts) {
    var iv = []; for (var i = 1; i < ts.length; i++) iv.push(ts[i] - ts[i - 1]);
    var st = D.stats(iv); return st.n ? st.sd / st.mean : 0;
  };
  /* with a beat grid: the evenness only between two notes matched to NEIGHBOURING expected notes — a note the microphone did not
     hear doubled one interval and pushed cv over the limit (阶段 5 R2B: x5 ④ under the pedal, 2 unheard notes → cv 0.17, a correct
     take failed half the time); a real unevenness of the playing still shows. Falls back to all onsets with fewer than 3 such pairs */
  D.cvGrid = function (ts, pairs) {
    var byG = {}; (pairs || []).forEach(function (q) { byG[q[0]] = ts[q[1]]; });
    var iv = []; Object.keys(byG).map(Number).sort(function (a, b) { return a - b; }).forEach(function (gi) { if (byG[gi + 1] !== undefined) iv.push(byG[gi + 1] - byG[gi]); });
    if (iv.length < 3) return D.cv(ts);
    var st = D.stats(iv); return st.n ? st.sd / st.mean : 0;
  };
  /* the longest run of expected notes in a row with no note matched to them (a stop, a lost passage): the unheard notes of a correct
     take are single ones, a stop of one beat leaves 2+ in a row, a lost bar 8 (阶段 5 R2B: on a regular grid a stop moves the rest onto
     later slots and found / extra hardly change) */
  /* notes that came after the last written note (unmatched, later than its time + tol): in a regular texture a stop of half a beat moves
     everything after it one slot later — the one trace it leaves is the last note landing after the end (阶段 5 R2A) */
  // 阶段 7 第 2b 批 E51 (W19): a note inside a fill window (data-free) is not a tail note (an ending fill after the last written note)
  D.tailCount = function (ts, pairs, grid, tol, orn) {
    if (!grid || !grid.length) return null;
    var used = {}; (pairs || []).forEach(function (q) { used[q[1]] = 1; });
    var end = grid[grid.length - 1] + tol, n = 0; ts.forEach(function (t, i) { if (!used[i] && t > end && !(orn && PN.ornFreeIndex(orn, t) >= 0)) n++; });
    return n;
  };
  D.missRun = function (n, pairs) {
    var got = {}; (pairs || []).forEach(function (q) { got[q[0]] = 1; });
    var run = 0, best = 0; for (var i = 0; i < n; i++) { if (got[i]) run = 0; else { run++; if (run > best) best = run; } }
    return best;
  };
  /* match onsets to expected times (both sorted, seconds); returns deviations (ms) and missing / extra counts */
  /* onsets ↔ expected times: the best one-to-one matching in time order (dynamic programming; a match costs its distance, an
     expected note or an onset left alone costs tol each). It used to be greedy — each expected time took the nearest unused
     onset within tol — and with fast notes one missed note let the NEXT note be pulled back into the missed slot (sixteenths at
     ♩=72: 0.208 s apart, tol 0.1875 s): a 173 ms "deviation" and the wrong slot reported missing (阶段 5 W14, 第 43 课).
     Returns pairs [expIdx, onsetIdx] in expected order, dev (ms) in the same order, missing, extra. */
  D.matchGrid = function (onsets, expect, tol) {
    tol = tol || 0.2;
    var n = expect.length, m = onsets.length;
    if (!n || !m) return { dev: [], missing: n, extra: m, pairs: [] };
    var eo = expect.map(function (t, i) { return i; }).sort(function (a, b) { return expect[a] - expect[b] || a - b; });
    var oo = onsets.map(function (t, i) { return i; }).sort(function (a, b) { return onsets[a] - onsets[b] || a - b; });
    var W = m + 1, C = new Float64Array((n + 1) * W), B = new Uint8Array((n + 1) * W), i, j;
    for (j = 0; j <= m; j++) { C[j] = j * tol; B[j] = 2; }
    for (i = 1; i <= n; i++) {
      var e = expect[eo[i - 1]], r = i * W, r0 = (i - 1) * W;
      C[r] = i * tol; B[r] = 1;
      for (j = 1; j <= m; j++) {
        var best = C[r0 + j] + tol, bk = 1;                                     // expected note i left alone (missing)
        var c2 = C[r + j - 1] + tol; if (c2 < best) { best = c2; bk = 2; }      // onset j left alone (extra)
        var d = Math.abs(onsets[oo[j - 1]] - e);
        if (d <= tol) { var c3 = C[r0 + j - 1] + d; if (c3 < best) { best = c3; bk = 3; } }   // matched
        C[r + j] = best; B[r + j] = bk;
      }
    }
    var pairs = []; i = n; j = m;
    while (i > 0 && j > 0) { var k = B[i * W + j]; if (k === 3) { pairs.push([eo[i - 1], oo[j - 1]]); i--; j--; } else if (k === 1) i--; else j--; }
    pairs.sort(function (a, b) { return a[0] - b[0]; });
    var dev = pairs.map(function (q) { return (onsets[q[1]] - expect[q[0]]) * 1000; });
    return { dev: dev, missing: n - pairs.length, extra: m - pairs.length, pairs: pairs };
  };

  /* optimal alignment (edit distance) of detected values to expected ones; returns [[expIdx, detIdx]] for diagonal steps */
  D.align = function (det, exp) {
    var n = exp.length, m = det.length, C = [], i, j;
    for (i = 0; i <= n; i++) { C.push([]); for (j = 0; j <= m; j++) C[i].push(i === 0 ? j : (j === 0 ? i : 0)); }
    for (i = 1; i <= n; i++) for (j = 1; j <= m; j++) C[i][j] = Math.min(C[i - 1][j] + 1, C[i][j - 1] + 1, C[i - 1][j - 1] + (exp[i - 1] === det[j - 1] ? 0 : 1));
    var out = []; i = n; j = m;
    while (i > 0 && j > 0) {
      if (C[i][j] === C[i - 1][j - 1] + (exp[i - 1] === det[j - 1] ? 0 : 1)) { out.push([i - 1, j - 1]); i--; j--; }
      else if (C[i][j] === C[i - 1][j] + 1) i--; else j--;
    }
    return out.reverse();
  };
  /* 7l E172 (R2-乙建议 10, 凭耳朵弹副歌 E126): data-oct="1" — the whole take an octave below or above the written notes counts: the shift
     (−12, 0, +12) whose alignment matches the most notes (0 when even); a part in one octave and a part in another is not shifted */
  D.octFit = function (det, exp) {
    var best = 0, bestH = -1;
    [0, -12, 12].forEach(function (sh) {
      var ex = exp.map(function (e) { return typeof e === 'number' ? e + sh : e; }), h = 0;
      D.align(det, ex).forEach(function (q) { if (det[q[1]] === ex[q[0]]) h++; });
      if (h > bestH) { bestH = h; best = sh; }
    });
    return best;
  };
  /* for each pair of successive onsets: how far (dB) the level falls between them, relative to the first note's peak */
  D.dips = function (x, sr, ts) {
    var out = [], w = Math.round(0.010 * sr);
    for (var k = 0; k + 1 < ts.length; k++) {
      var a = Math.round(ts[k] * sr), b = Math.round(ts[k + 1] * sr), pk = -200, mn = 200;
      for (var u = a; u < Math.min(b, a + Math.round(0.08 * sr)); u += w) pk = Math.max(pk, D.rmsDb(x, u, u + w));
      for (var v = a + Math.round(0.10 * sr); v < b - Math.round(0.005 * sr); v += w) mn = Math.min(mn, D.rmsDb(x, v, v + w));
      out.push(mn === 200 ? { drop: 0, min: pk } : { drop: Math.max(0, pk - mn), min: mn });
    }
    return out;
  };

  /* legato / non-legato by the key release (真采样复测 4.7 D): between 70 ms after an onset and 5 ms before the next one, the 30 ms
     level falling by ≥ 6 dB within 60 ms is the damper coming down = the sound stopped. The total fall used by D.dips is not that:
     high notes decay that much by themselves (false breaks: D major right hand) and low notes released do not (missed breaks).
     Same return shape as D.dips ({drop: 99 when released, min}); used for leg in even / timing modes (drop mode keeps D.dips). */
  D.dipsRel = function (x, sr, ts) {
    var out = [], w = Math.round(0.010 * sr), w3 = Math.round(0.030 * sr), g = Math.round(0.060 * sr);
    for (var k = 0; k + 1 < ts.length; k++) {
      var a = Math.round(ts[k] * sr), b = Math.round(ts[k + 1] * sr), pk = -200, mn = 200, rel = false, u, v;
      for (u = a; u < Math.min(b, a + Math.round(0.08 * sr)); u += w) pk = Math.max(pk, D.rmsDb(x, u, u + w));
      for (v = a + Math.round(0.10 * sr); v < b - Math.round(0.005 * sr); v += w) mn = Math.min(mn, D.rmsDb(x, v, v + w));
      for (v = a + Math.round(0.07 * sr); v + g + w3 <= b - Math.round(0.005 * sr); v += w) { if (D.rmsDb(x, v, v + w3) - D.rmsDb(x, v + g, v + g + w3) >= 6) { rel = true; break; } }
      out.push(mn === 200 ? { drop: 0, min: pk } : { drop: rel ? 99 : 0, min: rel ? mn : 0 });
    }
    return out;
  };

  /* zero-phase low-pass (4th-order Butterworth, run forward and backward) — removes the 3.5 kHz metronome tick */
  D.lowpass = function (x, sr, fc) {
    function biquad(inp, q) {
      var w0 = 2 * Math.PI * fc / sr, al = Math.sin(w0) / (2 * q), cs = Math.cos(w0);
      var b0 = (1 - cs) / 2, b1 = 1 - cs, b2 = (1 - cs) / 2, a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al;
      b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
      var out = new Float32Array(inp.length), x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (var i = 0; i < inp.length; i++) { var v = inp[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; out[i] = y; }
      return out;
    }
    function rev(a) { var r = new Float32Array(a.length); for (var i = 0; i < a.length; i++) r[i] = a[a.length - 1 - i]; return r; }
    var y = biquad(biquad(x, 0.5412), 1.3066);
    y = rev(biquad(biquad(rev(y), 0.5412), 1.3066));
    return y;
  };
  /* energy above 2.5 kHz relative to 60–1500 Hz in the 30 ms after time t (a metronome tick → large, a piano note → small) */
  D.bandRatio = function (x, sr, t) {
    var N = 1024, a = Math.max(0, Math.round(t * sr)), re = new Float32Array(N), im = new Float32Array(N), w = HANN[N] || (HANN[N] = hann(N));
    for (var i = 0; i < N; i++) { re[i] = (x[a + i] || 0) * w[i]; im[i] = 0; }
    D.fft(re, im);
    var lo = 0, hi = 0;
    for (var k = 1; k < N / 2; k++) { var f = k * sr / N, e = re[k] * re[k] + im[k] * im[k]; if (f >= 60 && f < 1500) lo += e; else if (f >= 2500 && f < 9000) hi += e; }
    return hi / (lo + 1e-12);
  };

  // ================================================================ microphone
  var M = PN.mic = { stream: null, err: null };
  M.supported = function () { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); };
  M.open = function () {
    if (M.stream) return Promise.resolve(M.stream);
    if (!M.supported()) return Promise.reject(new Error('这个浏览器不能使用麦克风（iPad 上需要通过 https 网址打开本书）'));
    // WebKit Audio Session API (Safari 16.4+): playing AND recording, not silenced by the silent mode
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { }
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } })
      .then(function (s) { M.stream = s; return s; });
  };
  /* start capturing; returns {stop() -> {x: Float32Array, sr, t0}, level() -> dBFS of the last block, seconds() -> recorded so far}
     7z3 ⑦ (x5 ⑥: 连着录 8–11 分钟): opt.lite (the recording box: listened to, never measured) keeps 16-bit samples at half the rate
     (48 kHz → 24 kHz; 44.1 → 22.05): 11 minutes are 32 MB, not 127 MB of 32-bit floats and as much again joined at the end;
     stop() then gives {lite: 1, chunks: [Int16Array …], n, sr, t0} (played as a WAV: capWav). The analyzers keep the full take */
  M.record = function (opt) {
    var lite = !!(opt && opt.lite);
    var c = MT.audio.ensure();
    var src = c.createMediaStreamSource(M.stream);
    var proc = c.createScriptProcessor(2048, 1, 1), chunks = [], t0 = null, lastDb = -100, n = 0;
    var dec = lite && c.sampleRate >= 44100 ? 2 : 1, srOut = c.sampleRate / dec;
    var mute = c.createGain(); mute.gain.value = 0;
    proc.onaudioprocess = function (e) {
      var d = e.inputBuffer.getChannelData(0);
      if (t0 === null) t0 = (e.playbackTime || c.currentTime) - d.length / c.sampleRate;
      if (lite) {
        var m = Math.floor(d.length / dec), q = new Int16Array(m);
        for (var i = 0; i < m; i++) { var v = dec === 2 ? (d[2 * i] + d[2 * i + 1]) * 0.5 : d[i]; v = v > 1 ? 1 : v < -1 ? -1 : v; q[i] = v < 0 ? v * 0x8000 : v * 0x7FFF; }
        chunks.push(q); n += m;
      } else { chunks.push(new Float32Array(d)); n += d.length; }
      lastDb = D.rmsDb(d, 0, d.length);
    };
    src.connect(proc); proc.connect(mute); mute.connect(c.destination);
    return {
      level: function () { return lastDb; },
      seconds: function () { return n / srOut; },
      stop: function () {
        try { src.disconnect(); proc.disconnect(); mute.disconnect(); } catch (e) { }
        if (lite) return { lite: 1, chunks: chunks, n: n, sr: srOut, t0: t0 === null ? c.currentTime : t0 };
        var x = new Float32Array(n), o = 0; chunks.forEach(function (ch) { x.set(ch, o); o += ch.length; });
        return { x: x, sr: c.sampleRate, t0: t0 === null ? c.currentTime : t0 };
      }
    };
  };
  // latency (output + input round trip of this device), measured by the calibration widget; seconds
  PN.latency = function () {
    try { var v = parseFloat(localStorage.getItem('pn-latency')); return isFinite(v) ? v : null; } catch (e) { return null; }
  };
  PN.setLatency = function (v) { try { localStorage.setItem('pn-latency', String(v)); } catch (e) { } };

  // ================================================================ thresholds
  /* "cv<=0.15 db<=4 dev<=50" -> [{k:'cv', op:'<=', v:0.15}, …] */
  function parseThresh(s) {
    return (s || '').split(/\s+/).filter(Boolean).map(function (t) {
      // "maxdev<=0.125b": a fraction of a beat, turned into milliseconds at the tempo of each take (see beatsToMs)
      // a metric's name may end in a digit (acc4, 阶段 7 第 2e 批 E58 — "acc4>=0" was dropped here), a value may be negative
      var m = /^([a-z][a-z0-9]*)(<=|>=)(-?[\d.]+)(b?)$/.exec(t); return m ? { k: m[1], op: m[2], v: parseFloat(m[3]), vb: m[4] ? parseFloat(m[3]) : null } : null;
    }).filter(Boolean);
  }
  var LABEL = { strong: '强拍上有音的比例', stops: '停顿（次）', speed: '速度（平均，是原速的多少）', drift: '速度波动（每 4 小节和开头比，%）', lead: '开头 4 小节的速度和目标速度差多少（%）', mel: '旋律音照题面对上的比例（MIDI）', lowdense: 'C3 以下的密集和弦（次，MIDI）', cv: '间隔波动', dev: '平均节奏偏差（毫秒）', maxdev: '最大偏差（毫秒）', db: '音量起伏（±dB）', step: '相邻两级的最小差（dB）',
                cents: '平均音高偏差（音分）', hit: '音高命中率', tempo: '速度波动（%）', missing: '漏掉的音', extra: '多出来的音', count: '识别到的音数',
                gap: '断开率（音与音之间断开的比例）', leg: '连奏率（音与音之间没有断开的比例）', echo: '拍回正确的小节比例', hold: '长音按满的比例', vel: '力度起伏（MIDI，±力度值）', cards: '弹对的节奏卡', align: '同时落下的地方差多少（毫秒，九成的地方以内，MIDI）', alignmax: '同时落下的地方最多差（毫秒，MIDI）', cvel: '同时按下的几个音力度差（九成以内，MIDI）', err: '错音、漏音、多弹合计', wdb: '盯住的音比旁边两个音响多少（dB；轻的只列出、不判）', pwrong: '听到的音里音名错的（个，漏听的不算）', cerr: '弹错的和弦（MIDI，个；只看音名，排法、转位不管）', wvel: '盯住的音比旁边两个音的力度高多少（MIDI，力度值；低的只列出、不判）', wdev: '盯住的音和前一个音隔得比该有的长或短多少（毫秒）', topv: '同时按下的音里最高的音比其余的响多少（MIDI，力度值，平均）', handv: '右手比左手响多少（MIDI，平均力度值之差）', accent: '第 1 拍比其他拍响（dB）', acc4: '第 1 拍比后半小节的拍头响多少（dB，MIDI；6/8 的“4 不比 1 响”）', lhold: '左手长音按满的比例（MIDI）', ped: '踏板换对的比例（MIDI）', lhit: '左手弹对的音（MIDI）', khit: '每一下按的键都对（MIDI，整组比）', kerr: '按错、漏按、多按合计（MIDI，按每一下的键数）', found: '按时听到的音占写好的音（比例）', missrun: '连着没听到的音最多几个（停下、丢一段）', tail: '最后一个写好的音以后还多出来的音（停下以后整体推后）', fills: '有填充的句尾（处）', fillout: '句尾以外多出来的音（个）', fillv: '旋律比填充响多少（MIDI，力度值）', grace: '装饰音弹对的比例（MIDI）', roll: '琶音式和弦弹对的比例（MIDI）', perr: '判音高的那些音里错的、漏的（个）', wleg: '盯住的音和前一个音连着（MIDI，没断开的比例）', dur: '按键时长占到下一个音的时间（MIDI，九成的音以内）', wbias: '盯住的音平均早到或晚到多少（毫秒；附点弹圆时每个都早）', chorus: '副歌比主歌响多少（dB，各段平均）', layers: '听得出的力度层次（相邻两级至少差 2 dB）' };
  /* ratio metrics (0–1): measured value AND threshold both shown as a percentage with up to one decimal (阶段 5 第二轮复核:
     ped 0.952 was shown as "1" next to "≥ 0.96 ✗", found 0.945 as "0.9" with a ✓) */
  var RATIO = { cv: 1, hit: 1, gap: 1, leg: 1, echo: 1, hold: 1, lhold: 1, lhit: 1, khit: 1, ped: 1, wleg: 1, dur: 1, grace: 1, roll: 1, found: 1, swingin: 1, strong: 1 };
  /* 7n E35: the swung pairs — swingin = the share whose long–short ratio is inside SWING_BAND (决定 I-12: 1.6–2.4), swingmed = the median
     ratio, swingn = how many pairs were measured (on the microphone a light off-beat note is missed and its pair cannot be measured) */
  var SWING_BAND = [1.6, 2.4];
  LABEL.swingin = '长短比在 1.6–2.4 之间的摇摆对（占量到的几成）'; LABEL.swingmed = '摇摆的长短比（中位数，拍上的音 ÷ 拍后的音）'; LABEL.swingn = '量到的摇摆对（对）';
  function pct(x) { var r = Math.round(x * 10) / 10; return (Math.abs(r - Math.round(r)) < 1e-9 ? String(Math.round(r)) : r.toFixed(1)) + '%'; }
  function fmtT(k, v) { return RATIO[k] ? pct(v > 1 ? v : v * 100) : String(v); }
  PN._fmtT = fmtT;
  function fmt(k, v) {
    if (RATIO[k]) return pct(v * 100);
    if (k === 'dev' || k === 'maxdev' || k === 'wdev' || k === 'wbias') return v.toFixed(0);
    if (k === 'wleg' || k === 'dur') return (v * 100).toFixed(0) + '%';
    if (k === 'db' || k === 'step' || k === 'wdb' || k === 'chorus') return v.toFixed(1);
    if (k === 'tempo') return v.toFixed(1);
    if (k === 'swingmed') return v.toFixed(2);      // E35
    return String(Math.round(v * 10) / 10);
  }
  function judge(metrics, th) {
    var rows = [], ok = true;
    th.forEach(function (t) {
      var v = metrics[t.k];
      if (v === undefined || v === null || isNaN(v)) { rows.push({ k: t.k, v: null, t: t, ok: false }); ok = false; return; }
      var cmpV = (t.k === 'cv' || t.k === 'hit' || t.k === 'gap' || t.k === 'leg' || t.k === 'echo' || t.k === 'hold' || t.k === 'lhold' || t.k === 'lhit' || t.k === 'khit' || t.k === 'ped' || t.k === 'wleg' || t.k === 'dur' || t.k === 'grace' || t.k === 'roll' || t.k === 'found' || t.k === 'swingin') && t.v > 1 ? v * 100 : v;
      var pass = t.op === '<=' ? cmpV <= t.v + 1e-9 : cmpV >= t.v - 1e-9;
      rows.push({ k: t.k, v: v, t: t, ok: pass }); if (!pass) ok = false;
    });
    return { ok: ok, rows: rows };
  }
  PN.judge = judge; PN.parseThresh = parseThresh;
  function beatsToMs(th, bpm) { return th.map(function (t) { return t.vb === null || t.vb === undefined ? t : { k: t.k, op: t.op, v: Math.round(t.vb * 60000 / bpm), vb: t.vb }; }); }
  PN.beatsToMs = beatsToMs;

  /* a length in sixteenths: "4", "1.5", or a fraction "4/3" (an eighth-note triplet, 第 53 课; parseFloat would read it as 4) */
  function patLen(s) { var m = /^([\d.]+)\/([\d.]+)$/.exec(s); return m ? parseFloat(m[1]) / parseFloat(m[2]) : parseFloat(s); }
  PN.patLen = patLen;
  /* expected onset times (seconds after the first measured beat) for a pattern of lengths in sixteenths: "4 4 4 4 | 2 2 4 8" */
  function patternTimes(pat, beatDur, beatNote) {
    var ts = [], t = 0, sixteenth = beatDur * (1 / 16) / beatNote;
    (pat || '').replace(/\|/g, ' ').split(/\s+/).filter(Boolean).forEach(function (tok) {
      var rest = tok.charAt(0) === 'r', v = patLen(rest ? tok.slice(1) : tok);
      if (!rest) ts.push(t);
      t += v * sixteenth;
    });
    return ts;
  }
  PN.patternTimes = patternTimes;
  /* 7n E35 (第 73 课摇摆八分、第 74 课爵士华尔兹; data-swing): sw = 8 — the eighths of a quarter beat swing, 16 — the sixteenths of an
     eighth. In a unit (the beat; the eighth for 16) whose notes and rests all start on its start or its middle, what starts in the
     middle starts 2/3 of the way in (the 2:1 grid: “长—短”, the first two of a triplet tied, then the third) and the note before it
     ends there; a unit with anything finer or a triplet in it stays as written. Only with a quarter beat (2/4 3/4 4/4). Each note
     keeps p16 (its place in sixteenths, as written) and swU (the unit swings) for swingTriples */
  function patternNotes(pat, beatDur, beatNote, sw) {   // [{t, dur}] (seconds) for "4 4 8 | r4 12"
    var out = [], t = 0, sixteenth = beatDur * (1 / 16) / beatNote, pos = 0, bounds = [];
    (pat || '').replace(/\|/g, ' ').split(/\s+/).filter(Boolean).forEach(function (tok) {
      var rest = tok.charAt(0) === 'r', v = patLen(rest ? tok.slice(1) : tok);
      if (!rest) out.push({ t: t, dur: v * sixteenth, len: v, p16: pos });
      bounds.push(pos); t += v * sixteenth; pos += v;
    });
    if ((sw === 8 || sw === 16) && Math.abs(beatNote - 0.25) < 1e-9) {
      var U = sw === 16 ? 2 : 4, H = U / 2, uDur = U * sixteenth, okU = {};
      var unitOf = function (p) { return Math.floor((p + 1e-6) / U); }, inU = function (p) { return p - unitOf(p) * U; };
      bounds.concat([pos]).forEach(function (p) { var u = unitOf(p), r = inU(p); if (Math.abs(r) > 1e-6 && Math.abs(r - H) > 1e-6) okU[u] = false; });
      var map = function (p) { var u = unitOf(p); return okU[u] !== false && Math.abs(inU(p) - H) < 1e-6 ? u * uDur + uDur * 2 / 3 : p * sixteenth; };
      out.forEach(function (q) { var e = map(q.p16 + q.len); q.t = map(q.p16); q.dur = e - q.t; q.swU = okU[unitOf(q.p16)] !== false; });
      out.swing = sw;
    }
    return out;
  }
  PN.patternNotes = patternNotes;
  /* E35: the swung pairs as [on, off, next] (indices of the pattern's notes): the note on a unit's start, half a unit long, the one in
     its middle, and the next one on the next unit's start — its long–short ratio is (off − on) ÷ (next − off) */
  function swingTriples(pn) {
    var out = [], U = pn.swing === 16 ? 2 : 4, H = U / 2;
    if (!pn.swing) return out;
    for (var i = 0; i + 2 < pn.length; i++) {
      var a = pn[i], b = pn[i + 1], c = pn[i + 2], r = a.p16 - Math.floor((a.p16 + 1e-6) / U) * U;
      if (a.swU && Math.abs(r) < 1e-6 && Math.abs(a.len - H) < 1e-6 && Math.abs(b.p16 - a.p16 - H) < 1e-6 && Math.abs(c.p16 - a.p16 - U) < 1e-6) out.push([i, i + 1, i + 2]);
    }
    return out;
  }
  PN.swingTriples = swingTriples;
  /* E35: the ratio of every swung pair played (the matched onsets ts of pairs [grid index, onset index]); in = the share inside lo–hi */
  D.swingStats = function (pairs, ts, triples, lo, hi) {
    var by = {}; (pairs || []).forEach(function (q) { by[q[0]] = q[1]; });
    var rs = [], rows = [], headMiss = 0, offMiss = 0;
    (triples || []).forEach(function (tr, k) {
      var a = by[tr[0]], b = by[tr[1]], c = by[tr[2]];
      // 7q E207: why a pair was not measured — a beat head not heard (this one or the next: a stop, bars left out) or only its off-beat
      if (a === undefined || c === undefined) { headMiss++; return; }
      if (b === undefined) { offMiss++; return; }
      var d1 = ts[b] - ts[a], d2 = ts[c] - ts[b]; if (d1 > 0 && d2 > 0) { rs.push(d1 / d2); rows.push({ k: k, r: d1 / d2 }); }
    });
    if (!rs.length) return { n: 0, exp: (triples || []).length, share: null, med: null, list: rs, rows: rows, headMiss: headMiss, offMiss: offMiss };
    var srt = rs.slice().sort(function (x, y) { return x - y; }), med = srt.length % 2 ? srt[(srt.length - 1) / 2] : (srt[srt.length / 2 - 1] + srt[srt.length / 2]) / 2;
    return { n: rs.length, exp: triples.length, share: rs.filter(function (r) { return r >= lo - 1e-9 && r <= hi + 1e-9; }).length / rs.length, med: med, list: rs, rows: rows, headMiss: headMiss, offMiss: offMiss };
  };
  D.swingInto = function (mt, pairs, ts, triples) {
    var sw = D.swingStats(pairs, ts, triples, SWING_BAND[0], SWING_BAND[1]);
    mt.swingin = sw.share; mt.swingmed = sw.med; mt.swingn = sw.n; mt._swingExp = sw.exp; mt._swingList = sw.list; mt._swingRows = sw.rows;
    mt._swingHeadMiss = sw.headMiss; mt._swingOffMiss = sw.offMiss;      // E207
  };
  /* pedal changes on MIDI (control 64, the FP-18's damper pedal): at every change time T the pedal must go UP no earlier than
     T − 50 ms (earlier = the sound breaks) and no later than T + 1/2 beat (later = the old chord blurs into the new one), and be DOWN
     again within 1 beat of T. The first T only needs the pedal to go down within 1 beat. ccs = [{t, val}] -> {ped: share right, rows} */
  /* opt.kinds[k]: 's' = a segment starts (the pedal goes down within 1 beat; the first one is always 's'), 'c' = change (as above),
     'r' = release (data-pedal "/N", 第 40 课《致爱丽丝》加踏板版: lift in the same window and stay up until the next segment starts);
     opt.downMax (data-pedal-down, ms → s): after the lift the pedal must be down again within this time (大纲: 300 ms), instead of
     "within 1 beat of the change" */
  PN.pedalChanges = function (ccs, times, beatDur, win, rel, opt) {      // win = [earliest, latest] lift after the new chord, s; rel = release of the chord's lowest key
    var lo = win ? win[0] : -0.05, hi = win ? win[1] : 0.5 * beatDur, kinds = opt && opt.kinds, downMax = opt && opt.downMax;
    var rows = [], good = 0, prevDown = null, segOpen = true;
    function firstDown(after) { return ccs.filter(function (c) { return c.val >= 64 && c.t > after; })[0] || null; }
    function downAt(t) { var st = false; ccs.forEach(function (c) { if (c.t <= t) st = c.val >= 64; }); return st; }
    times.forEach(function (T, k) {
      var kind = kinds && kinds[k] ? kinds[k] : (k === 0 ? 's' : 'c');
      var r = { k: k, ok: false, why: '', kind: kind }, nextT0 = k + 1 < times.length ? times[k + 1] : null;
      // the segment never got its pedal (its start failed — counted there): the next change is where the pedal goes down, judged
      // as a start; a release there only needs the pedal to stay up. One mistake, one wrong place (no chain).
      if (!segOpen && kind === 'c') kind = 's';
      if (!segOpen && kind === 'r') {
        var reN = firstDown(T + hi);
        r.ok = !downAt(T + hi) && !(reN && reN.t < (nextT0 !== null ? nextT0 - 0.05 : (opt && opt.end) || Infinity));
        r.why = r.ok ? '' : '放了以后又踩下了（到下一段开始之前都不踩）'; prevDown = null; segOpen = true;
        if (r.ok) good++; rows.push(r); return;
      }
      if (kind === 's') {
        var dn0 = ccs.filter(function (c) { return c.val >= 64 && c.t >= T - 0.05 && c.t <= T + beatDur; })[0];
        // a later segment: the pedal already down (never let go at the release before) is that release's mistake, counted there once
        var held = k > 0 && !dn0 && downAt(T - 0.05);
        r.ok = !!dn0 || held; r.why = r.ok ? '' : k === 0 ? '第一个和弦之后没有踩下' : r.kind === 'c' ? '这里没有踩下踏板' : '新的一段开始时没有踩下';
        prevDown = dn0 ? dn0.t : held ? T : null; segOpen = r.ok;
      } else {
        var after = prevDown !== null ? prevDown : times[k - 1];
        var up = ccs.filter(function (c) { return c.val < 64 && c.t > after; })[0], dn = null, nextT = k + 1 < times.length ? times[k + 1] : null;
        if (up && up.t > T + hi && nextT !== null && up.t >= nextT + lo) {
          // no lift at all here (the pedal stayed down): that lift is the NEXT point's — judged there; prevDown stays, so the next
          // point still finds its own lift (阶段 5 W16: one missed change made every later change fail, 5/28)
          r.why = kind === 'r' ? '这里没有放踏板（这一段该在这里放开）' : '这里没有换踏板（前一个和弦一直糊着）'; rows.push(r); return;
        }
        if (kind === 'r') {
          if (!up || up.t > T + hi) r.why = '放得太晚（这一段该在这里放开，后面的音糊进来了）';
          else if (up.t < T + lo) r.why = '放得太早（' + (lo > 0 ? '脚和手几乎同时动，容易先抬后弹，声音会断' : '这个音还没弹，声音先断了') + '）';
          else {
            var re = firstDown(up.t);
            if (re && re.t < (nextT !== null ? nextT - 0.05 : (opt && opt.end) || Infinity)) r.why = '放了以后又踩下了（到下一段开始之前都不踩）';
            else r.ok = true;
          }
          prevDown = null;
        } else {
          if (!up || up.t > T + hi) r.why = '抬得太晚（前一个和弦糊进来了）';
          else if (up.t < T + lo) r.why = '抬得太早（' + (lo > 0 ? '脚和手几乎同时动，容易先抬后弹，声音会断' : '换和弦前声音断了') + '）';
          else {
            dn = firstDown(up.t);
            if (!dn || (downMax ? dn.t - up.t > downMax + 1e-9 : dn.t > T + beatDur)) r.why = '抬起以后没有及时踩下' + (downMax ? '（超过 ' + Math.round(downMax * 1000) + ' 毫秒）' : '');
            else if (rel && rel[k] !== undefined && rel[k] !== null && rel[k] < dn.t - 0.02) r.why = '踩下踏板之前手已经放开了（低音断了）';
            else r.ok = true;
          }
          var nd = r.ok ? dn : (up ? firstDown(up.t) : firstDown(T));
          prevDown = nd ? nd.t : prevDown;
        }
      }
      if (r.ok) good++;
      rows.push(r);
    });
    return { ped: times.length ? good / times.length : null, rows: rows };
  };

  /* left-hand long notes on MIDI (data-lpattern, the left hand's own rhythm; data-split, default C4: lower notes are the left hand):
     every left-hand note of a half note or longer must be held ≥ 85 % of its value (70 % when the same key is struck again at once);
     an octave or chord = all left-hand keys struck within 90 ms, every one of them must be held. -> share held, or null */
  // early (beats, data-lhold-early, 阶段 3 审稿后加): before a DIFFERENT left-hand note the hand may leave that much early (第 18 课
  // “按到最后半拍再走” = 0.5): the share needed becomes (value − early) / value − 0.05, at most 85 %
  PN.leftHold = function (lons, loffs, lpn, from, tol, toT, early) {      // toT: end of the take (a key still down then counts as held)
    var held = 0, cnt = 0;
    lpn.forEach(function (q, qi) {
      if (q.len < 8) return;
      var T = from + q.t, first = lons.filter(function (o) { return Math.abs(o.t - T) <= tol; })[0];
      // a long note that was not played at all is not counted here (like the right hand's hold): the missing note is already
      // counted by lhit / kerr / err — counting it again made "≤ 1 wrong in 17–48 bars" fail on one missed bass note (阶段 4 核对 C)
      if (!first) return;
      cnt++;
      var grp = lons.filter(function (o) { return o.t >= first.t && o.t <= first.t + 0.09; }), nx = lpn[qi + 1];
      var again = !!(nx && Math.abs(nx.t - (q.t + q.dur)) < 0.02);
      var ok = grp.every(function (o) {
        var off = loffs.filter(function (f) { return f.note === o.note && f.t > o.t - 0.001; })[0], end = off ? off.t : (toT || o.t);
        var rep = again && lons.some(function (n2) { return n2.note === o.note && Math.abs(n2.t - (from + nx.t)) <= tol; });
        var need = rep ? 0.7 : (early && nx ? Math.min(0.85, (q.len - 4 * early) / q.len - 0.05) : 0.85);
        return end - o.t >= need * q.dur;
      });
      if (ok) held++;
    });
    return cnt ? held / cnt : null;
  };
  /* left-hand notes on MIDI: data-lexpect = what the left hand plays at each note of data-lpattern ("C3 G3 C2+C3 …", + = together).
     Every left-hand note of the pattern: the keys struck (below the split) within ±tol must be exactly those. -> share right, or null
     pcOnly (data-lpc="1", 流行钢琴简易谱视奏: the left hand is not written, the learner chooses the octave): the same number of keys with
     the same pitch classes ("C2+C3" = two keys, both C) */
  /* 和弦对不对 (阶段 6 E12; s6 决定 D2), on MIDI, by note names only — voicing, inversion above the bass and octaves are free:
       (1) the lowest key struck in the chord is its bass: the root, a slash chord's note after the slash;
       (2) the third is there (a sus chord's 2nd / 4th), a seventh chord's seventh too; the fifth may be left out — counted with the
           keys still held down from before when the chord starts;
       (3) every left-hand key (below data-split) struck in the chord is a chord tone;
       (4) the right hand only where the chord falls: its keys struck then are chord tones (passing notes after that are free).
     A chord with no key struck is wrong. ons / offs: [{t, note}], output latency removed. */
  /* 第 7 批 E36: tens — data-tensions ("9 13", semitones above the root): on a chord with a seventh, those tones struck by the right hand
     are not outside the chord (谱上写 Dm7、右手弹 F A C E 也对); the missing tones named by what they are (11 has no third: its seventh) */
  var TENS = { '9': 2, b9: 1, '#9': 3, '11': 5, '#11': 6, '13': 9, b13: 8 };
  PN.tensionsOf = function (s) { return String(s || '').replace(/♯/g, '#').replace(/♭/g, 'b').split(/[\s,]+/).filter(function (t) { return TENS[t] !== undefined; }).map(function (t) { return TENS[t]; }); };
  /* 7l E173 (R2-乙建议 15): the keys pressed, when they make another chord than the written one, named by that chord — B♭7 played for
     B7 (第 70 课升调过渡 ♭E → E, the old key's V7): “最低的音是 ♭B”, before “♯A” (by the written B7); the written chord's own notes
     (该是 …、少了 …) keep its names; keys that make no chord of the list, or the written chord itself: as before */
  var PRESS_Q = [['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]], ['dim', [0, 3, 6]], ['dim7', [0, 3, 6, 9]],
    ['m7b5', [0, 3, 6, 10]], ['aug', [0, 4, 8]], ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]]];
  var PRESS_R = ['C', ['Db', 'C#'], 'D', ['Eb', 'Eb'], 'E', 'F', ['F#', 'F#'], 'G', ['Ab', 'G#'], 'A', ['Bb', 'Bb'], 'B'];
  function pressedN(keys, c, N) {
    var pcs = [], low = null;
    keys.forEach(function (e) { var p = e.note % 12; if (pcs.indexOf(p) < 0) pcs.push(p); if (!low || e.note < low.note) low = e; });
    if (!low || (pcs.length === c.pcs.length && pcs.every(function (p) { return c.pcs.indexOf(p) >= 0; }) && low.note % 12 === c.bass)) return N;
    var roots = [low.note % 12].concat(pcs.filter(function (p) { return p !== low.note % 12; }));
    for (var i = 0; i < roots.length; i++) for (var j = 0; j < PRESS_Q.length; j++) {
      var r = roots[i], q = PRESS_Q[j], cp = q[1].map(function (x) { return (r + x) % 12; });
      if (cp.length !== pcs.length || !cp.every(function (p) { return pcs.indexOf(p) >= 0; })) continue;
      var nm = PRESS_R[r]; if (typeof nm !== 'string') nm = nm[/^(m(?!aj)|dim)/.test(q[0]) ? 1 : 0];
      return chordNFor(nm + q[0], { pcs: cp }, { flat: false });
    }
    return N;
  }
  function chordWhy(c, inS, held, isLand, split, N, tens) {
    if (!inS.length) return ['没有弹'];
    var Np = pressedN(inS, c, N);      // E173
    var seventh = c.pcs.some(function (pc) { var iv = (pc - c.root + 12) % 12; return iv === 10 || iv === 11 || (iv === 9 && /dim7/.test(c.q || '')); });
    var tPcs = seventh && tens && tens.length ? tens.map(function (x) { return (c.root + x) % 12; }) : [];
    var why = [], has = {}, low = inS[0], oL = [], oR = [], lhNew = false, hLow = null;
    inS.forEach(function (e) { has[e.note % 12] = 1; if (e.note < low.note) low = e; if (e.note < split) lhNew = true; });
    held.forEach(function (e) { has[e.note % 12] = 1; if (e.note < split && (!hLow || e.note < hLow.note)) hLow = e; });
    // the bass (阶段 6 第六批): the lowest key struck in the chord — but when the left hand strikes no new key in it (it holds the
    // bass over, a tie: 第 55 课公式 ⑥ ⑦), the lowest left-hand key still down when the chord starts. A new left-hand key: the
    // struck keys only, so a bass held a little too long in legato is not taken for the next chord's
    var bassE = !lhNew && hLow ? hLow : low;
    if (bassE.note % 12 !== c.bass) why.push('最低的音是 ' + Np(bassE.note % 12) + '，该是 ' + N(c.bass));
    c.need.forEach(function (pc) { if (has[pc]) return; var iv = (pc - c.root + 12) % 12; why.push('少了' + (c.n9 === pc ? '九音' : iv === 3 || iv === 4 ? '三音' : iv === 2 || iv === 5 ? '挂留的音' : (iv === 6 || iv === 8) && /^(dim|aug)$/.test(c.q || '') ? '五音' : '七音') + ' ' + N(pc)); });      // E36: by the interval; E187: the ninth; E191: the fifth of dim / aug
    inS.forEach(function (e) {
      var pc = e.note % 12; if (c.pcs.indexOf(pc) >= 0) return;
      if (e.note < split) { if (oL.indexOf(pc) < 0) oL.push(pc); } else if (tPcs.indexOf(pc) < 0 && isLand(e) && oR.indexOf(pc) < 0) oR.push(pc);      // E36: a tension allowed
    });
    if (oL.length) why.push('左手有和弦外的音 ' + oL.map(Np).join(' '));
    if (oR.length) why.push('和弦落下时右手有和弦外的音 ' + oR.map(Np).join(' '));
    return why;
  }
  function chordGot(inS, N) { var seen = [], o = []; inS.slice().sort(function (a, b) { return a.note - b.note; }).forEach(function (e) { var pc = e.note % 12; if (seen.indexOf(pc) < 0) { seen.push(pc); o.push(N(pc)); } }); return o.join(' '); }
  function chordRel(ons, offs) {
    return ons.map(function (e) { var r = null; offs.forEach(function (f) { if (f.note === e.note && f.t > e.t && (r === null || f.t < r)) r = f.t; }); return { t: e.t, note: e.note, rel: r }; })
      .sort(function (a, b) { return a.t - b.t || a.note - b.note; });
  }
  // the note names of the result rows (最低的音、少了三音、和弦外的音、按了): the accidental first, as the book writes a note (阶段 7 第 4 批
  // E75: ♭E, ♯F; before: E♭ — the chord names stay as chord symbols are written)
  function chordN(o) { return function (pc) { var s = PN.pcName ? PN.pcName(pc, o.flat) : String(pc); return /^[A-G][♭♯]$/.test(s) ? s.charAt(1) + s.charAt(0) : s; }; }
  /* 第 6 批之后 E134 (W24, 第 70 课升调过渡 ♭E → E): each chord's notes named by the chord itself — a root with ♭ / ♯ by it; a natural
     root by its tones spelt in thirds (E: G♯ → sharps; Cm: E♭, C7: B♭ → flats); none either way (C, Am, G7): the take's as before */
  var CH_LET = 'CDEFGAB', CH_NAT = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function chordNFor(sym, info, o) {
    var m = /^([A-G])([#b♯♭]?)/.exec(String(sym || '')); if (!m || !info || !info.pcs) return chordN(o);
    if (/[b♭]/.test(m[2])) return chordN({ flat: true });
    if (/[#♯]/.test(m[2])) return chordN({ flat: false });
    var r = CH_NAT[m[1]], li = CH_LET.indexOf(m[1]), fl = 0, sh = 0;
    info.pcs.forEach(function (pc) {
      var iv = ((pc - r) % 12 + 12) % 12, st = iv === 0 ? 0 : iv <= 2 ? 1 : iv <= 4 ? 2 : iv === 5 ? 3 : iv <= 8 ? 4 : 6, L = CH_LET.charAt((li + st) % 7);
      var acc = ((pc - CH_NAT[L]) % 12 + 12) % 12; if (acc === 1) sh++; else if (acc === 11) fl++;
    });
    return fl && !sh ? chordN({ flat: true }) : sh && !fl ? chordN({ flat: false }) : chordN(o);
  }
  // by the beat grid: spans [{t0, t1, info, tok, sym, bar, beat}]; a key struck up to tol before a span's start belongs to it
  PN.chordCheck = function (ons, offs, spans, o) {
    var tol = o.tol || 0.15, split = o.split || 60, N = chordN(o), on = chordRel(ons, offs), rows = [], err = 0;
    spans.forEach(function (sp, i) {
      var row = { i: i, bar: sp.bar, beat: sp.beat, tok: sp.tok, sym: sp.sym };
      if (!sp.info) { row.skip = true; rows.push(row); return; }
      var inS = on.filter(function (e) { return e.t >= sp.t0 - tol && e.t < sp.t1 - tol; });
      var held = on.filter(function (e) { return e.t < sp.t0 - tol && (e.rel === null || e.rel > sp.t0 + tol); });
      var Ns = chordNFor(sp.sym, sp.info, o);      // E134
      row.why = chordWhy(sp.info, inS, held, function (e) { return Math.abs(e.t - sp.t0) <= tol; }, split, Ns, o.tensions); row.ok = !row.why.length; row.got = chordGot(inS, inS.length ? pressedN(inS, sp.info, Ns) : Ns);      // E173
      if (!row.ok) err++; rows.push(row);
    });
    return { err: err, rows: rows };
  };
  /* data-timing="free": no beat grid — the keys (grouped: struck within 90 ms = together) are cut into the written chords in order,
     the cut that makes the fewest chords wrong (each chord one or more groups in a row; a chord may get none = not played). Where a
     chord falls = its first group; a rolled chord (list[k].roll, data-roll) = its groups in the first 0.3 s (阶段 6 第六批: the
     roll's right-hand keys come 0.04–0.25 s after its first key). */
  PN.chordOrder = function (ons, offs, list, o) {
    var split = o.split || 60, N = chordN(o), on = chordRel(ons, offs), cl = [];
    on.forEach(function (e) { var g = cl[cl.length - 1]; if (g && e.t - g[0].t <= 0.09) g.push(e); else cl.push([e]); });
    var K = list.length, m = cl.length, INF = 1e9, maxLen = Math.max(8, Math.ceil(3 * m / Math.max(1, K)) + 4), k, j, j2, q;
    /* 阶段 7 第 4 批 E71 (W19 第 57 课): how many key groups one chord may take. The first chord has no limit — a learner's own intro
       played on it (data-cexpect="chart" has no intro) used to run over into the second chord, which was then judged wrong —, nor the
       last (an ending on it); the others by their length in beats (a chord of two bars may take twice as many), never fewer than
       before. Only the first and the last chord search further: the time stays that of one more chord. */
    var totNb = 0, byNb = list.every(function (x) { return x.nb > 0; });
    if (byNb) list.forEach(function (x) { totNb += x.nb; });
    function capOf(kk) { return kk === 0 || kk === K - 1 ? m : (byNb && totNb > 0 ? Math.max(maxLen, Math.ceil(3 * m * list[kk].nb / totNb) + 4) : maxLen); }
    // the rules as bit masks of note names (the same test as chordWhy, fast enough for a whole song)
    var bit = function (pc) { return 1 << pc; }, mk = function (pcs) { var x = 0; pcs.forEach(function (p) { x |= bit(p); }); return x; };
    var cAll = [], cLh = [], cRh = [], cMin = [], held = [], heldN = [], hLow = [];
    cl.forEach(function (g) {
      var all = 0, lh = 0, rh = 0, mn = 999, t0 = g[0].t, h = 0, hn = [];
      g.forEach(function (e) { var b0 = bit(e.note % 12); all |= b0; if (e.note < split) lh |= b0; else rh |= b0; if (e.note < mn) mn = e.note; });
      on.forEach(function (e) { if (e.t < t0 - 0.001 && (e.rel === null || e.rel > t0 + 0.02)) { h |= bit(e.note % 12); hn.push(e); } });
      cAll.push(all); cLh.push(lh); cRh.push(rh); cMin.push(mn); held.push(h); heldN.push(hn);
      hLow.push(hn.reduce(function (a0, e) { return e.note < split && e.note < a0 ? e.note : a0; }, 999));      // the lowest left-hand key held down
    });
    var CH = list.map(function (x) { var c = x.info; return c ? { pcs: mk(c.pcs), need: mk(c.need), bass: c.bass } : null; });
    var f = [], bk = [];
    for (k = 0; k <= K; k++) { var fr = [], br = []; for (j = 0; j <= m; j++) { fr.push(INF); br.push(-1); } f.push(fr); bk.push(br); }
    f[0][0] = 0;
    for (k = 0; k < K; k++) {
      var c = CH[k], capK = capOf(k);
      for (j = 0; j <= m; j++) {
        var base = f[k][j]; if (base >= INF) continue;
        var ce = base + (c ? 1 : 0) + 0.001;      // this chord not played
        if (ce < f[k + 1][j] - 1e-9) { f[k + 1][j] = ce; bk[k + 1][j] = j; }
        var all = 0, lh = 0, mn = 999, rhL = 0, rollK = !!list[k].roll, lim = Math.min(m, j + capK);
        for (j2 = j + 1; j2 <= lim; j2++) {
          q = j2 - 1; all |= cAll[q]; lh |= cLh[q]; if (cMin[q] < mn) mn = cMin[q];
          if (q === j || (rollK && cl[q][0].t - cl[j][0].t <= 0.3 + 1e-9)) rhL |= cRh[q];      // where it falls: a rolled chord's first 0.3 s
          var bn = lh ? mn : (hLow[j] < 999 ? hLow[j] : mn);      // no new left-hand key: the bass held over
          var ok = !c || ((bn % 12) === c.bass && (c.need & ~(all | held[j])) === 0 && (lh & ~c.pcs) === 0 && (rhL & ~c.pcs) === 0);
          var cst = base + (ok ? 0 : 1);
          if (cst < f[k + 1][j2] - 1e-9) { f[k + 1][j2] = cst; bk[k + 1][j2] = j; }
        }
      }
    }
    var end = m; if (f[K][m] >= INF) { end = 0; for (j = 0; j <= m; j++) if (f[K][j] < INF) end = j; }
    var rows = [], err = 0, b = end;
    for (k = K; k >= 1; k--) {
      var a = bk[k][b]; if (a < 0) a = b;
      var inS = [], land = []; for (q = a; q < b; q++) { inS = inS.concat(cl[q]); if (q === a || (list[k - 1].roll && cl[q][0].t - cl[a][0].t <= 0.3 + 1e-9)) land = land.concat(cl[q]); }
      var row = { i: k - 1, tok: list[k - 1].tok, sym: list[k - 1].sym }, c2 = list[k - 1].info;
      if (!c2) row.skip = true;
      else { var Nk = chordNFor(list[k - 1].sym, c2, o); row.why = a === b ? ['没有弹'] : chordWhy(c2, inS, heldN[a], function (e) { return land.indexOf(e) >= 0; }, split, Nk, o.tensions); row.ok = !row.why.length; row.got = chordGot(inS, inS.length ? pressedN(inS, c2, Nk) : Nk); if (!row.ok) err++; }      // E134, E173
      rows.unshift(row); b = a;
    }
    return { err: err, rows: rows };
  };
  // letters moved by scale step, as the chord chart's answer (B♭ in C → F in G): a chart's chords for the key it has drawn
  var LETS = 'CDEFGAB', PCL = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function moveSym(s, fromMaj, toMaj, flat) {
    var fl = PN.pcName(fromMaj, PN.flatKey(fromMaj)).charAt(0), tl = PN.pcName(toMaj, PN.flatKey(toMaj)).charAt(0);
    var d = ((toMaj - fromMaj) % 12 + 12) % 12, st = (LETS.indexOf(tl) - LETS.indexOf(fl) + 7) % 7;
    return s.replace(/([A-G])([#b♯♭]?)/g, function (all, L, a) {
      var pc = (PCL[L] + (/[#♯]/.test(a) ? 1 : /[b♭]/.test(a) ? -1 : 0) + d + 24) % 12, nl = LETS.charAt((LETS.indexOf(L) + st) % 7), off = ((pc - PCL[nl]) % 12 + 12) % 12;
      return off === 0 ? nl : off === 1 ? nl + '#' : off === 11 ? nl + 'b' : PN.pcName(pc, flat).replace('♯', '#').replace('♭', 'b');
    });
  }
  function chordSymZh(s) { return String(s || '').replace(/([A-G])#/g, '$1♯').replace(/([A-G])b/g, '$1♭').replace(/\//g, '\u2060/\u2060'); }      // E106: not broken at the slash
  /* 7q E195 (第 72 课巩固 1 审稿: 连 MIDI 时“回放这一遍”放的是麦克风录音，戴耳机弹的人回放什么也听不到): a take with MIDI is played back
     from the keys and the pedal recorded, with the book's piano (a key held by the pedal rings until the pedal goes up), and the
     metronome's clicks of the take (softly: dragged or not is heard against them, as in the microphone's recording); the microphone's
     recording, when it has sound, on a button of its own */
  function midiTakeEvents(mt) {
    var on = (mt.on || []).slice().sort(function (a, b) { return a.t - b.t; }), off = (mt.off || []).slice().sort(function (a, b) { return a.t - b.t; });
    var ped = (mt.cc || []).slice().sort(function (a, b) { return a.t - b.t; }), used = {}, out = [];
    if (!on.length) return out;
    var clicks = (mt.clicks || []).filter(function (t) { return t > on[0].t - 8 && t < on[on.length - 1].t + 4; });
    var t0 = Math.min(on[0].t, clicks.length ? clicks[0] : on[0].t) - 0.2;
    out.t0 = t0;      // 7z3 ②: the take's clock at 0 (the player shows the bar)
    clicks.forEach(function (t) { out.push({ t: t - t0, perc: 'click', vel: 0.35 }); });
    function downAt(t) { var d = false; ped.forEach(function (c) { if (c.t <= t) d = (c.val || 0) >= 64; }); return d; }
    function upAfter(t) { for (var i = 0; i < ped.length; i++) if (ped[i].t > t && (ped[i].val || 0) < 64) return ped[i].t; return null; }
    on.forEach(function (e) {
      var k = -1; for (var i = 0; i < off.length; i++) if (!used[i] && off[i].note === e.note && off[i].t > e.t) { k = i; break; }
      var end = k >= 0 ? off[k].t : e.t + 1.5; if (k >= 0) used[k] = 1;
      if (downAt(end)) { var up = upAfter(end); end = up !== null ? up : end + 3; }
      out.push({ t: e.t - t0, m: e.note, d: Math.max(0.06, end - e.t), vel: Math.max(0.12, Math.min(1, (e.vel || 80) / 127)) });
    });
    return out;
  }
  function playMidiTake(mt) { var evs = midiTakeEvents(mt); if (evs.length && PN.playEvents) PN.playEvents(evs); }
  function capHasSound(cap) {      // the piano's own speaker heard (with headphones only the room is: under -34 dBFS)
    if (cap && !cap.x && cap.n) return true;      // 7z3 ⑦: the recording box's (lite) take — kept for its sound
    if (!cap || !cap.x || !cap.x.length) return false;
    for (var i = 0, x = cap.x; i < x.length; i += 4) if (x[i] > 0.02 || x[i] < -0.02) return true;
    return false;
  }
  function playCapBuf(cap) {
    if (!cap || !cap.x || !cap.x.length) return;
    var c = MT.audio.ensure(), buf = c.createBuffer(1, cap.x.length, cap.sr); buf.getChannelData(0).set(cap.x);
    var src = c.createBufferSource(); src.buffer = buf; src.connect(MT.audio.master || c.destination); src.start();
    if (PN.input && PN.input.mute) PN.input.mute(c.currentTime + buf.duration);
  }
  PN._midiTakeEvents = midiTakeEvents;      // tests
  PN.playCap = playCapBuf;      // 7z: the chord quiz plays back its microphone recording (pn-assess)
  /* 7z3 ② (协调人 12-30, FX4: 去手机以后，只有麦克风时两只手的音全靠回放这一遍听): the playback of a take, PN.player(host, src, o) —
     src {cap} (the microphone's recording) or {midi} (a take's keys and pedal, 7q E195); o.label (the first button), o.plan (the
     take's beat grid: where it is, as a bar). Buttons: “▶ 回放这一遍” / “‖ 暂停” / “▶ 继续”, “↶ 退 5 秒”, and 1× 0.75× 0.5× only where
     the pitch stays: the microphone's recording is a WAV in an audio element with preservesPitch (no slower ones in a browser that has
     none: a playback out of tune cannot be listened to for the notes); MIDI's keys are played again from the place with the book's
     piano, slower without any change of pitch. Where it is: “第 N 小节 · 0:12 / 0:41” (“预备” before bar 1), the seconds when the take
     has no grid. One plays at a time (another started pauses it); a player taken off the page stops. The microphone's recording is
     brought up to a hearing level (at most 8×, as pn-tap's, 7z) — a room's recording is quiet */
  var PITCH_OK = (function () { try { var a = document.createElement('audio'); return 'preservesPitch' in a || 'webkitPreservesPitch' in a || 'mozPreservesPitch' in a; } catch (e) { return false; } })();
  var PLAYING = null;
  function capLen(cap) { return cap ? (cap.x ? cap.x.length : cap.n || 0) : 0; }
  function capWav(cap) {      // a take as a 16-bit mono WAV (once: kept on the take; a recording box's chunks go into it and are let go)
    if (cap.blob) return cap.blob;
    var n = 0, parts, pk = 0, i, k, g;
    if (cap.chunks) {
      cap.chunks.forEach(function (ch) { n += ch.length; for (i = 0; i < ch.length; i++) { var a = ch[i] < 0 ? -ch[i] : ch[i]; if (a > pk) pk = a; } });
      g = pk > 0 ? Math.min(8, 0.9 * 32767 / pk) : 1;
      if (g > 1.001) cap.chunks.forEach(function (ch) { for (i = 0; i < ch.length; i++) { var v = Math.round(ch[i] * g); ch[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v; } });
      parts = cap.chunks;
    } else {
      var x = cap.x; n = x.length;
      for (i = 0; i < n; i++) { var b = x[i] < 0 ? -x[i] : x[i]; if (b > pk) pk = b; }
      g = pk > 0 ? Math.min(8, 0.9 / pk) : 1;
      var q = new Int16Array(n);
      for (i = 0; i < n; i++) { var w = x[i] * g; w = w > 1 ? 1 : w < -1 ? -1 : w; q[i] = w < 0 ? w * 0x8000 : w * 0x7FFF; }
      parts = [q];
    }
    var h = new ArrayBuffer(44), dv = new DataView(h), sr = Math.round(cap.sr);
    function str(o, t) { for (k = 0; k < t.length; k++) dv.setUint8(o + k, t.charCodeAt(k)); }
    str(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); str(36, 'data'); dv.setUint32(40, n * 2, true);
    cap.blob = new Blob([h].concat(parts), { type: 'audio/wav' });
    if (cap.chunks) cap.chunks = null;
    return cap.blob;
  }
  function barOf(plan, t) {      // the bar at audio-clock time t (1 = the first bar of the take; 0 = before it), null: no grid
    if (!plan || !plan.grid || !plan.grid.length || !plan.gridBar) return null;
    if (t < plan.grid[0] - 0.05) return 0;
    var lo = 0, hi = plan.grid.length - 1;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (plan.grid[mid] <= t + 0.05) lo = mid; else hi = mid - 1; }
    return (plan.gridBar[lo] || 0) + 1;
  }
  function mmss2(t) { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }
  function player(host, src, o) {
    o = o || {};
    var isMidi = !!src.midi, evs = isMidi ? midiTakeEvents(src.midi) : null, cap = src.cap || null, lab = o.label || '▶ 回放这一遍';
    var row = el('div', 'pn-row pn-pb'), bPlay = el('button', 'pn-btn sm', lab), bBack = el('button', 'pn-btn sm', '↶ 退 5 秒'), pos = el('span', 'pn-note', '');
    var rates = isMidi || PITCH_OK ? [1, 0.75, 0.5] : [1], rate = 1, rB = [], au = null, state = 'stop', at = 0, t0 = 0, tick = 0, dur = 0;
    if (isMidi) evs.forEach(function (e) { dur = Math.max(dur, e.t + (e.d || 0.3)); }); else dur = cap && cap.sr ? capLen(cap) / cap.sr : 0;
    row.appendChild(bPlay); row.appendChild(bBack);
    if (rates.length > 1) rates.forEach(function (r) { var b = el('button', 'pn-btn sm' + (r === 1 ? ' on' : ''), r + '×'); b.onclick = function () { setRate(r); }; rB.push(b); row.appendChild(b); });
    row.appendChild(pos); host.appendChild(row);
    function where() {
      if (!isMidi) return au ? au.currentTime : at;
      if (state !== 'play') return at;
      var c = MT.audio.ctx; return Math.min(dur, at + Math.max(0, (c ? c.currentTime : t0) - t0) * rate);
    }
    function clockOf(p) { return (isMidi ? evs.t0 || 0 : cap.t0 || 0) + p; }
    function paint() {
      var p = where(), b = barOf(o.plan, clockOf(p));
      bPlay.textContent = state === 'play' ? '‖ 暂停' : state === 'pause' ? '▶ 继续' : lab;
      pos.textContent = (state === 'stop' && p < 0.05 ? '共 ' + mmss2(dur) : (b === null ? '' : b === 0 ? '预备 · ' : '第 ' + b + ' 小节 · ') + mmss2(p) + ' / ' + mmss2(dur)) + (rate !== 1 ? '（' + rate + '×）' : '');
    }
    function stopTick() { if (tick) { clearInterval(tick); tick = 0; } }
    function ended() { state = 'stop'; at = 0; stopTick(); if (au) { try { au.pause(); au.currentTime = 0; } catch (e) { } } if (PLAYING === api) PLAYING = null; paint(); }
    function onTick() {
      if (!row.isConnected) { pause(); stopTick(); return; }
      if (isMidi && where() >= dur - 0.01) { ended(); return; }
      if (PN.input && PN.input.mute && MT.audio.ctx) PN.input.mute(MT.audio.ctx.currentTime + 0.6);
      paint();
    }
    function midiGo(p) {
      var c = MT.audio.ensure(); if (!c) return;
      if (MT.stopAll) MT.stopAll();
      t0 = c.currentTime + 0.08; at = p;
      evs.forEach(function (e) {
        var end = e.t + (e.d || 0.3); if (end <= p + 0.01) return;
        var s0 = Math.max(e.t, p), when = t0 + (s0 - p) / rate, d = (end - s0) / rate;
        if (e.perc) { if (e.t >= p) MT.audio.perc(e.perc, when, e.vel || 0.8); }
        else MT.audio.tone(MT.freq(e.m), when, d, { vel: e.vel === undefined ? 0.6 : e.vel, sustain: e.sus });
      });
    }
    function ensureAu() {
      if (au) return au;
      if (!cap.url) cap.url = URL.createObjectURL(capWav(cap));
      au = document.createElement('audio'); au.preload = 'auto'; au.src = cap.url;
      try { au.preservesPitch = true; au.mozPreservesPitch = true; au.webkitPreservesPitch = true; } catch (e) { }
      au.addEventListener('ended', ended);
      return au;
    }
    function play() {
      if (PLAYING && PLAYING !== api) PLAYING.pause();
      PLAYING = api; state = 'play';
      if (isMidi) midiGo(at);
      else { var a = ensureAu(); if (at > 0 && !(a.currentTime > 0)) { try { a.currentTime = at; } catch (e) { } } a.playbackRate = rate; var pr = a.play(); if (pr && pr.catch) pr.catch(function () { state = 'pause'; paint(); }); }
      stopTick(); tick = setInterval(onTick, 200); paint();
    }
    function pause() {
      if (state !== 'play') return;
      at = where(); state = 'pause';
      if (isMidi) { if (MT.stopAll) MT.stopAll(); } else if (au) au.pause();
      stopTick(); if (PLAYING === api) PLAYING = null; paint();
    }
    function back() {
      var p = Math.max(0, where() - 5);
      if (isMidi) { at = p; if (state === 'play') midiGo(p); }
      else { if (au) au.currentTime = p; else at = 0; }
      if (state === 'stop') state = p > 0 ? 'pause' : 'stop';
      paint();
    }
    function setRate(r) {
      var p = where(); rate = r; rB.forEach(function (b, i) { b.classList.toggle('on', rates[i] === r); });
      if (isMidi) { at = p; if (state === 'play') midiGo(p); } else if (au) { au.playbackRate = r; try { au.preservesPitch = true; } catch (e) { } }
      paint();
    }
    bPlay.onclick = function () { if (state === 'play') pause(); else play(); };
    bBack.onclick = back;
    function seek(p) { p = Math.max(0, Math.min(dur, p)); if (isMidi) { at = p; if (state === 'play') midiGo(p); } else if (au) au.currentTime = p; else at = p; if (state === 'stop' && p > 0) state = 'pause'; paint(); }      // tests
    var api = { play: play, pause: pause, back: back, rate: setRate, seek: seek, where: where, state: function () { return state; }, rates: rates, el: row };
    row._player = api;      // tests
    paint();
    return api;
  }
  PN.player = player;
  PN.capWav = capWav;      // tests
  /* 7z3 ⑦: the screen kept on while a take records — an auto-lock (2 minutes on an iPad by default) would hide the page and stop the
     take (E228). Screen Wake Lock (Safari 16.4+); where there is none, nothing. PN.wakeHold() → release() */
  PN.wakeHold = function () {
    var done = false, wl = null;
    try { if (navigator.wakeLock && navigator.wakeLock.request) navigator.wakeLock.request('screen').then(function (l) { if (done) l.release().catch(function () { }); else wl = l; }).catch(function () { }); } catch (e) { }
    return function () { done = true; if (wl) { wl.release().catch(function () { }); wl = null; } };
  };
  // 7q E191b (W26 第 72 课): with an augmented or a diminished triad among the chords judged (E191: their fifth must be there) the note says so
  /* 7s E215 (第 74 课复核: 加了 data-lexpect 的分析器逐个查左手的键，说明还写着“排法、转位、八度不管”): lx — the left hand's keys are
     judged as written (data-lexpect with lhit in the MIDI thresholds); lx.hold: lhold too */
  function chordNote(free, need9, da, lx) {
    return '连 MIDI 时还判和弦（' + (lx ? '和弦按音名判，右手的排法、转位、八度不管；左手照写好的键查，排法、八度要对' + (lx.hold ? '，还查按满' : '') : '只看音名，排法、转位、八度不管') + '）：最低的音是根音（斜杠和弦是斜杠后面的音），三音要在，七和弦要有七音，' + (need9 ? '记号里有 9 的（九和弦、6/9、加九）要有九音，' : '') + '五音可以省' + (da ? '（增三、减三的五音要按）' : '') + '，左手不弹和弦外的音，右手只看每个和弦落下的那一下' +
      (free ? '；不看节拍，只按先后对' : '') + '。只有麦克风时不判和弦：弹完回放这一遍听，照谱一个一个和弦核对。';      // 7z (NP-4)
  }
  function lexNote(attrs) {      // E215: [{attr: value}] (a set: its base and each question) → lx for chordNote, or null
    var has = function (a, k) { return parseThresh(a['data-midi-thresh'] || '').concat(parseThresh(a['data-thresh'] || '')).some(function (t) { return t.k === k; }); };
    var lx = attrs.filter(function (a) { return (a['data-lexpect'] || '').trim() && has(a, 'lhit'); });
    return lx.length ? { hold: lx.some(function (a) { return has(a, 'lhold'); }) } : null;
  }
  /* 7o E187 (第 71 课 ★ 2-5-1 题组: 九个调都弹成七和弦也 9/9 合格): data-cneed="9" — a chord whose symbol has a 9 (9 m9 maj9 6/9 m6/9 7♭9
     7♯9 9sus4 add9 madd9) must have its ninth too; 11 and 13 as before (their symbols have no 9), the other chords as before */
  var NINTH_OF = { '9': 2, m9: 2, maj9: 2, '69': 2, m69: 2, '7b9': 1, '7#9': 3, '9sus4': 2, add9: 2, add2: 2, madd9: 2 };
  function dimAugIn(cx) {      // 7q E191b: a chord list (data-cexpect: names or numbers, | bars, *n / :n lengths) with a dim or aug triad
    return String(cx || '').split(/[\s|]+/).filter(Boolean).some(function (tk) {
      var t = tk.replace(/(\*|:)[\d.]+$/, ''), sym = /^[b♭#♯]?[1-7]/.test(t) && PN.numChord ? PN.numChord(t, 0, false) : t, i = sym && PN.chordInfo ? PN.chordInfo(sym) : null;
      return !!(i && (i.q === 'dim' || i.q === 'aug'));
    });
  }
  PN.chordNeed9 = function (info) {
    if (!info || NINTH_OF[info.q] === undefined) return info;
    var n9 = (info.root + NINTH_OF[info.q]) % 12, o = {}; Object.keys(info).forEach(function (k) { o[k] = info[k]; });
    o.need = info.need.indexOf(n9) >= 0 ? info.need.slice() : info.need.concat([n9]); o.n9 = n9; return o;
  };
  PN.leftHit = function (lons, lpn, lexp, from, tol, counts, superAt, pcOnly) {      // counts (optional object): gets {right, n}; superAt(T): inside a fill window the written keys only have to be there
    // the key presses form groups (keys struck within 90 ms of the group's first key); the groups are matched one-to-one to the
    // expected times, each to the NEAREST free group within ±tol (D.matchGrid) — before, the earliest key inside the window was taken:
    // in running sixteenths a slightly late note (+25–60 ms at ♩=60–72) was then taken for the next note too (阶段 5 W14, 第 43 课)
    var srt = lons.slice().sort(function (a, b) { return a.t - b.t; }), grs = [], cur = null;
    srt.forEach(function (o) { if (cur && o.t - cur.t <= 0.09) cur.notes.push(o.note); else { cur = { t: o.t, notes: [o.note] }; grs.push(cur); } });
    var Ts = lpn.map(function (q) { return from + q.t; }), gm = D.matchGrid(grs.map(function (x) { return x.t; }), Ts, tol), byT = {};
    gm.pairs.forEach(function (q) { byT[q[0]] = grs[q[1]]; });
    var right = 0, n = 0;
    lpn.forEach(function (q, qi) {
      var want = lexp[qi]; if (!want) return; n++;
      var gr = byT[qi]; if (!gr) return;
      var got = gr.notes.slice().sort(function (a, b) { return a - b; }), w = want.slice().sort(function (a, b) { return a - b; });
      if (pcOnly) { var pcf = function (m) { return ((m % 12) + 12) % 12; }; got = got.map(pcf).sort(function (a, b) { return a - b; }); w = w.map(pcf).sort(function (a, b) { return a - b; }); }
      if (superAt && superAt(Ts[qi]) ? w.every(function (x) { return got.indexOf(x) >= 0; }) : (got.length === w.length && got.every(function (x, k) { return x === w[k]; }))) right++;
    });
    if (counts) { counts.right = right; counts.n = n; }
    return n ? right / n : null;
  };

  /* 第 45 课 ornaments (阶段 5 W15). ctx.orn = {free: [{t0, t1, lab}] fill windows (ctx s), grace: [expected-note indices], gexp:
     [MIDI keys of the graces, same order, optional], roll: [indices of rolled chords]}. */
  function ornTol(ctx) { return ctx.tol || Math.min(0.2, 0.45 * (ctx.gridStep || 0.5)); }
  PN.ornInFree = function (orn, t) { return PN.ornFreeIndex(orn, t) >= 0; };
  // the end is not included, with a 20 ms margin: the grid times are summed step by step, so the next bar's downbeat can come out a
  // hair below the window's end and a fill dragged onto it would count as a fill (阶段 5 W15)
  PN.ornFreeIndex = function (orn, t) { if (!orn || !orn.free) return -1; for (var w = 0; w < orn.free.length; w++) if (t >= orn.free[w].t0 - 0.05 && t < orn.free[w].t1 - 0.02) return w; return -1; };
  /* the grace before a main note: of the onsets around it, a pair 25–200 ms apart whose later one is within ±tol of the beat (the
     later one closest to the beat) — the earlier one is the grace; never reaching back over the previous expected note */
  function gracePair(list, T, lo, tol, sameKeyOK) {
    var near = list.filter(function (x) { return x.t >= lo && x.t <= T + tol; }).sort(function (a, b) { return a.t - b.t; }), best = null;
    near.forEach(function (m, j) {
      if (Math.abs(m.t - T) > tol) return;
      var g = near.slice(0, j).filter(function (x) { return (sameKeyOK || x.note !== m.note) && m.t - x.t >= 0.025 - 1e-9 && m.t - x.t <= 0.2 + 1e-9; }).pop();
      if (g && (!best || Math.abs(m.t - T) < Math.abs(best.m.t - T))) best = { m: m, g: g };
    });
    return best;
  }
  /* microphone: drop each grace onset (not an extra note, not taken for the main note) and all but the last onset of a rolled chord
     (its time is the last, highest note: "最后一个音落在拍上"); the grace's key and the roll's order are MIDI-only (grace, roll) */
  PN.ornMic = function (abs, ctx) {
    var o = ctx.orn, tol = ornTol(ctx), G = ctx.gridTimes, drop = {};
    var L = abs.map(function (x, i) { return { t: x.t, note: 0, i: i }; });
    (o.grace || []).forEach(function (gi) {
      var T = G[gi]; if (T === undefined) return;
      var lo = Math.max(T - tol - 0.2, gi > 0 ? G[gi - 1] + tol : -1e9), bp = gracePair(L.filter(function (x) { return !drop[x.i]; }), T, lo, tol, true);
      if (bp) drop[bp.g.i] = 1;
    });
    (o.roll || []).forEach(function (ri) {
      var T = G[ri]; if (T === undefined) return;
      var lo = Math.max(T - 0.5, ri > 0 ? G[ri - 1] + tol : -1e9), grp = L.filter(function (x) { return !drop[x.i] && x.t >= lo && x.t <= T + tol; });
      grp.slice(0, -1).forEach(function (x) { drop[x.i] = 1; });
      // 阶段 7 第 2e 批 E59: only there or not — the onset left (often the low first note: the top ones are not heard under the pedal)
      // counts as on the beat when it is within a roll's width (≤ 250 ms, MIDI's roll rule) before it; the roll's timing is MIDI's (roll)
      if (grp.length) { var kept = abs[grp[grp.length - 1].i]; if (kept.t >= T - 0.27) kept.t = T; }
    });
    return abs.filter(function (x, i) { return !drop[i]; });
  };
  /* MIDI: the graces are taken out of the key presses, a rolled chord's keys get the time of its last key (so they form one onset
     there, also for khit / kerr); grace = share of the graces present, ≤ 150 ms before the main note and on the right key (data-gexpect);
     roll = share of the rolled chords played low → high, spread 40–250 ms. Returns {evs, grace, roll, rows} (evs: raw times) */
  PN.ornMidi = function (evs, ctx, outLat, keysExp) {
    var o = ctx.orn, tol = ornTol(ctx), G = ctx.gridTimes, drop = {}, shift = {}, rows = [], gOK = 0, gN = 0, rOK = 0, rN = 0;
    var E = evs.map(function (e, i) { return { t: e.t - outLat, note: e.note, i: i, raw: e.t }; });
    (o.grace || []).forEach(function (gi, k) {
      var T = G[gi]; if (T === undefined) return; gN++;
      var lo = Math.max(T - tol - 0.2, gi > 0 ? G[gi - 1] + tol : -1e9), bp = gracePair(E.filter(function (x) { return !drop[x.i]; }), T, lo, tol, false), ok = false, why = '';
      if (!bp) why = '没有听到装饰音（或者和主音同时按下了）';
      else {
        drop[bp.g.i] = 1;
        var gap = bp.m.t - bp.g.t, key = o.gexp && o.gexp[k];
        if (gap > 0.15 + 1e-9) why = '装饰音离主音太远（' + Math.round(gap * 1000) + ' 毫秒，要在 150 毫秒以内）';
        else if (key && bp.g.note !== key) why = '装饰音按错了键';
        else ok = true;
      }
      if (ok) gOK++;
      rows.push({ kind: 'grace', i: gi, ok: ok, why: why });
    });
    (o.roll || []).forEach(function (ri) {
      var T = G[ri]; if (T === undefined) return; var opt = (o.rollOpt || []).indexOf(ri) >= 0; if (!opt) rN++;      // E110 ①: an optional one is not counted
      // searched from 0.5 s before (an over-long roll is still one chord, judged "太长"), never back over the previous written note
      var want = keysExp && keysExp[ri] ? keysExp[ri] : null, lo = Math.max(T - 0.5, ri > 0 ? G[ri - 1] + tol : -1e9);
      var grp = E.filter(function (x) { return !drop[x.i] && x.t >= lo && x.t <= T + tol && (!want || want.indexOf(x.note) >= 0); }).sort(function (a, b) { return a.t - b.t; });
      if (!grp.length) { if (!opt) rows.push({ kind: 'roll', i: ri, ok: false, why: '没有弹到' }); return; }
      var last = grp[grp.length - 1], spread = last.t - grp[0].t, up = grp.every(function (x, j) { return !j || x.note > grp[j - 1].note; });
      grp.forEach(function (x) { shift[x.i] = last.raw; });
      var ok = grp.length >= 2 && up && spread >= 0.04 - 1e-9 && spread <= 0.25 + 1e-9;
      if (opt) return;      // E110 ①: rolled or not, no row
      if (ok) rOK++;
      rows.push({ kind: 'roll', i: ri, ok: ok, why: ok ? '' : grp.length < 2 ? '只按了一个音' : !up ? '没有从低到高' : spread < 0.04 ? '几个音几乎同时落下（没有琶音）' : '琶音拉得太长（' + Math.round(spread * 1000) + ' 毫秒，最多 250 毫秒）' });
    });
    var out = [];
    evs.forEach(function (e, i) { if (drop[i]) return; out.push(shift[i] !== undefined ? { t: shift[i], note: e.note, vel: e.vel, type: e.type } : e); });
    return { evs: out, grace: gN ? gOK / gN : null, roll: rN ? rOK / rN : null, rows: rows };
  };
  /* fills: onsets not matched to any expected note that lie in a fill window are fill notes — not extra notes; fills = windows with at
     least one, fillout = the extra notes left outside every window */
  PN.ornFills = function (mt, ts, orn) {
    var used = {}; (mt._pairs || []).forEach(function (q) { used[q[1]] = 1; });
    var hit = {}, n = 0, at = [];
    ts.forEach(function (t, i) { if (used[i]) return; var w = PN.ornFreeIndex(orn, t); if (w >= 0) { hit[w] = 1; n++; at.push(i); } });
    mt.extra = Math.max(0, (mt.extra || 0) - n); mt.fills = Object.keys(hit).length; mt.fillout = mt.extra; mt._fillIdx = at; mt._fillWins = hit;
  };
  /* both hands on MIDI: key presses within win seconds form one onset (time of the first, note = the highest = the melody);
     align = the largest spread inside one onset, in ms */
  PN.midiClusters = function (ons, win) {
    ons = ons.slice().sort(function (a, b) { return a.t - b.t; });
    var cl = [], cur = null, spreads = [], vdiff = [];
    ons.forEach(function (o) { if (cur && o.t - cur.t0 <= win) cur.notes.push(o); else { cur = { t0: o.t, notes: [o] }; cl.push(cur); } });
    var out = cl.map(function (c) {
      var last = c.notes[c.notes.length - 1].t, top = c.notes.reduce(function (a, b) { return b.note > a.note ? b : a; });
      if (c.notes.length > 1) {
        spreads.push((last - c.t0) * 1000);
        var vs = c.notes.map(function (x) { return x.vel; }); vdiff.push(Math.max.apply(null, vs) - Math.min.apply(null, vs));
      }
      var vv = vs0(c);
      return { t: c.t0, vel: Math.max.apply(null, vv), avel: vv.reduce(function (a, x) { return a + x; }, 0) / vv.length, note: top.note, all: c.notes };      // avel: E58
    });
    function vs0(c) { return c.notes.map(function (x) { return x.vel; }); }
    function p90(a) { if (!a.length) return 0; var b = a.slice().sort(function (x, y) { return x - y; }); return b[Math.min(b.length - 1, Math.ceil(0.9 * b.length) - 1)]; }
    // align = the spread (ms) that 90 % of the "together" places stay within (one stray MIDI time stamp does not fail a take);
    // alignmax = the largest spread; cvel = the velocity difference inside a chord / double stop that 90 % stay within
    return { ons: out, align: p90(spreads), alignmax: spreads.length ? Math.max.apply(null, spreads) : 0, cvel: vdiff.length ? p90(vdiff) : null };
  };
  /* 即兴核对 (pn-rec data-mode="improv"): cap = recording, ctx = analyzer context (latency, clickTimes …),
     o = {from (ctx time of bar 1), bars, beatDur, beats, allowed: [pitch classes] | null, tonic: pitch class,
          阶段 7 第 6 批 E39 (data-mic-ct): chords: [[pitch classes] per bar, cycling] | null, strong: [beat indices], minPitch}.
     E39: ct = share of the notes on the strong beats (±1/4 beat) that are tones of that bar's chord, by the pitch heard — the right
     hand alone, one note at a time (毕业 I ①: 左手不弹). Notes heard below minPitch are left out and counted (low: the left hand
     playing, or an octave misheard); notes on a strong beat whose pitch was not heard clearly are left out and counted (ctUnk). */
  /* 7q E178 (W27 第 75 课: 停了半拍以后整体往后挪着弹，“每一小节都有音”看不出): the strong beats (o.strong of each bar: 1 and 3 in 4/4,
     else 1) with a note within 1/4 beat of them — judged where the thresholds have strong>=… (an improv analyzer). A whole take moved by
     half a beat or one and a half shows it; moved by one or two beats it does not (the strong beats have notes again) */
  function strongCover(ts, o) {
    var bd = o.beatDur, n = 0, hit = 0, miss = [];
    for (var b = 0; b < o.bars; b++) (o.strong || [0]).forEach(function (x) {
      var tb = o.from + (b * o.beats + x) * bd; n++;
      if (ts.some(function (t) { return Math.abs(t - tb) <= 0.25 * bd + 1e-9; })) hit++; else if (miss.indexOf(b + 1) < 0) miss.push(b + 1);
    });
    return { n: n, hit: hit, share: n ? hit / n : 0, miss: miss };
  }
  PN.checkImprov = function (cap, ctx, o) {
    ctx = ctx || {}; ctx.gridTimes = null;
    var mt = PN.analyzeRec(cap, ctx), xs = D.lowpass(cap.x, cap.sr, 2000);
    var beatDur = o.beatDur, barDur = o.beats * beatDur, from = o.from, bars = o.bars, impAllowed = o.allowed, impTonic = o.tonic;

    var notes = (mt._onsets || []).map(function (o) {
      var p = D.pitchAt(xs, cap.sr, o.rt);
      return { t: o.t, rt: o.rt, pc: p && p.conf > 0.6 ? ((p.near % 12) + 12) % 12 : null, near: p ? p.near : null, bar: Math.floor((o.t - from + 0.12) / barDur) };
    }).filter(function (n) { return n.bar >= 0; });
    var inside = notes.filter(function (n) { return n.bar < bars; }), late = notes.filter(function (n) { return n.bar >= bars; });
    var perBar = []; for (var b = 0; b < bars; b++) perBar.push(0);
    inside.forEach(function (n) { perBar[n.bar]++; });
    var empty = []; perBar.forEach(function (c, k) { if (!c) empty.push(k + 1); });
    var known = inside.filter(function (n) { return n.pc !== null; });
    var wrong = impAllowed ? known.filter(function (n) { return impAllowed.indexOf(n.pc) < 0; }) : [];
    /* one doubtful reading in 20 notes is tolerated — 7q E179 (W27 第 75 课: 57 个音放过 2 个五声以外的音): at most one in a take. Real-sample
       takes of 36–127 notes (第 3、4、15、73、75 课 analyzers, 40 takes, 3 074 notes) read no note of the scale as outside it */
    var wrongOk = wrong.length <= Math.min(1, Math.floor(known.length * 0.05));
    var last = inside.length ? inside[inside.length - 1] : null;
    var rel = last ? D.releaseAfter(xs, cap.sr, last.rt, last.rt + 4 * beatDur + 0.3) : null;
    var lastBeats = last && rel !== null ? (rel - last.rt) / beatDur : 0;
    var endOk = impTonic === null ? !!last : !!(last && last.bar === bars - 1 && last.pc === impTonic && lastBeats >= 1.8);   // data-tonic="none": ending not checked
    var ok = !empty.length && wrongOk && endOk && !late.length;
    var ct = null, strongN = 0, ctN = 0, ctWrong = [], ctUnk = 0, low = [];
    if (o.chords && o.chords.length) {
      inside.forEach(function (n) {
        if (o.minPitch && n.pc !== null && n.near < o.minPitch) { low.push(n); return; }
        var pos = (n.t - from) / beatDur - n.bar * o.beats, sb = (o.strong || [0]).some(function (x) { return Math.abs(pos - x) <= 0.25; });
        if (!sb) return;
        if (n.pc === null) { ctUnk++; return; }
        strongN++;
        if (o.chords[n.bar % o.chords.length].indexOf(n.pc) >= 0) ctN++; else ctWrong.push(n.bar + 1);
      });
      ct = strongN ? ctN / strongN : 0;
    }
    // 7s E204 (data-mic-low="1", 第 73 课布鲁斯即兴: 没写和弦，左手弹了也查不出): the notes heard below minPitch without chords too
    else if (o.lowOnly && o.minPitch) low = inside.filter(function (n) { return n.pc !== null && n.near < o.minPitch; });
    return { empty: empty, known: known, wrong: wrong, wrongOk: wrongOk, last: last, lastBeats: lastBeats, endOk: endOk, late: late, ok: ok, times: notes.map(function (n) { return n.t; }),
      ct: ct, strongN: strongN, ctWrong: ctWrong, ctUnk: ctUnk, low: low, nIn: inside.length, strongCov: strongCover(inside.map(function (n) { return n.t; }), o) };
  };
  /* 阶段 7 第 6 批 E34 自由演奏分析 (data-mode="perform"; 第 69、70 课 ★ 编配、毕业 A 不开节拍器的弹唱、毕业 B; s7_decisions G):
     a take with no written notes — the learner's own arrangement, singing to one's own playing. o = {from (the first beat after the
     count-in), beatDur (the count-in's), beats (a bar), gap (beats, default 1.5), split (MIDI: the left hand below it, default 60),
     notes: [{t, note, vel, off}] + pedal: [{t, down}] (MIDI) | onsets: [{t, db}] + frames: {t0, dt, db: []} + clicks (the microphone),
     sections: [{b0, b1, tag: 'V'|'C'|''}] (bars, 1-based, both ends in)}. →
     · the beat, followed from the left hand's strikes (MIDI; the microphone: every onset; keys within 90 ms are one strike): each beat
       the nearest strike within 0.3 beat, else the beat where it should be; after a missed beat a strike off the grid starts the beat
       again from there when two of the three beats after it have a strike of either hand (the playing went on late; a syncopation does
       not). The
       tempo it starts from: the count-in's, or another (0.7–1.4 ×) only where clearly more of its beats have a strike of either hand.
       The tempo of every 4 bars, the mean (the last 2 bars, a ritardando, left out), drift = the largest difference of a 4-bar group
       from the first (%).
     · stops: ① no key down and the pedal up (MIDI) / the level within 10 dB of the room's (microphone, the metronome's clicks left
       out) for more than gap beats; ② the beat starting again off the grid (a stop with the keys held that is not a whole number of
       beats). Between the first and the last strike; an ending held over is not one. A stop of whole beats with the keys or the pedal
       held is not heard (it looks like a long note).
     · lowdense (MIDI): strikes below C3 with three or more different note names — a close chord in the bass;
     · topv (MIDI): in keys struck together with the highest one in the right hand, its velocity over the others' mean, averaged;
     · chorus: the sections marked C over those marked V (dB: the microphone's 50 ms frames, MIDI velocity / 2.5). */
  PN.performStats = function (o) {
    var bd = o.beatDur, B = o.beats || 4, gapB = o.gap || 1.5, split = o.split || 60, midi = !!(o.notes && o.notes.length), out = { midi: midi };
    function med(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s.length ? s[Math.floor(s.length / 2)] : null; }
    var src = midi ? o.notes.slice().sort(function (a, b) { return a.t - b.t; }) : (o.onsets || []).slice().sort(function (a, b) { return a.t - b.t; }), cl = [];
    src.forEach(function (e) { if (e.t < o.from - 0.4 * bd) return; var g = cl[cl.length - 1]; if (g && e.t - g.t <= 0.09) g.k.push(e); else cl.push({ t: e.t, k: [e] }); });
    out.strikes = cl.length;
    if (!cl.length) { out.empty = true; return out; }
    var tFirst = cl[0].t, tLast = cl[cl.length - 1].t, all = cl.map(function (g) { return g.t; });
    var lh = midi ? cl.filter(function (g) { return g.k.some(function (e) { return e.note < split; }); }).map(function (g) { return g.t; }) : all;
    if (lh.length < 4) lh = all;
    var endB = Math.max(tLast, o.from) + 0.5 * bd;
    function nearest(list, x, w) { var best = null, d0 = 1e9; for (var i = 0; i < list.length; i++) { if (list[i] < x - w) continue; if (list[i] > x + w) break; var d = Math.abs(list[i] - x); if (d < d0) { d0 = d; best = list[i]; } } return best; }
    function between(list, a, z) { for (var i = 0; i < list.length; i++) if (list[i] > a && list[i] < z) return list[i]; return null; }
    function track(P1) {
      var P = P1, t = o.from, bts = [], hit = [], jumps = [], miss = 0;
      var f0 = nearest(lh, o.from, 0.3 * P); if (f0 !== null) t = f0;
      bts.push(t); hit.push(f0 !== null);
      while (bts.length < 20000) {
        var pred = t + P; if (pred > endB) break;
        var best = nearest(lh, pred, 0.3 * P);
        if (best === null && miss >= 1) {      // off the grid after a missed beat: the beat starts again there, if the strikes after it go on from it
          var ofg = between(lh, t + 0.3 * P, pred - 0.3 * P);
          if (ofg !== null) {
            /* 7l E167: the strikes after it go on from it (3 of the next 4 beats) and the old beat is gone (at most 1 of its next 4) —
               a fill at a phrase end after a long note (off the beat, the next bar back on it) no longer counts the beat again from it
               (before: 2 of 3 and more than on the old beat) */
            var nNew = 0, nOld = 0;
            for (var q = 1; q <= 4; q++) { if (nearest(all, ofg + q * P, 0.25 * P) !== null) nNew++; if (nearest(all, pred + (q - 1) * P, 0.25 * P) !== null) nOld++; }
            if (nNew >= 3 && nOld <= 1) { jumps.push({ i: bts.length, t: ofg, late: (ofg - t) / P }); bts.push(ofg); hit.push(true); t = ofg; miss = 0; continue; }
          }
        }
        var nt = best !== null ? best : pred;
        if (best !== null) { P = Math.max(0.5 * bd, Math.min(2 * bd, 0.75 * P + 0.25 * (nt - t))); miss = 0; } else miss++;
        bts.push(nt); hit.push(best !== null); t = nt;
      }
      // how well this beat fits: the share of its beats that have a strike (either hand) within 0.2 beat, less the restarts
      var any = bts.filter(function (x, i) { var p2 = i + 1 < bts.length ? bts[i + 1] - x : P; return nearest(all, x, 0.2 * p2) !== null; }).length;
      return { beats: bts, hit: hit, jumps: jumps, score: (any - 2 * jumps.length) / Math.max(1, bts.length) };
    }
    var tr = null;      // the count-in's tempo first: another one only when it fits clearly better
    /* 7n E182 (W22、W24: 第 64、70 课的骨架分析器): with data-hold (one chord a bar, held) and the metronome going, the beat is the
       metronome's — following one strike a bar the beat finder took a period of 3 strikes in 4 beats (4/4, 12/8: “速度 75%”) or 2 in 3
       (3/4: 67%), and a stop of 3 beats with the keys held came out shorter than data-hold + 1.5 beats (missed) */
    if (o.hold > 0 && o.metro) {
      var fb = []; for (var tb = o.from; tb <= endB + 1e-9 && fb.length < 20000; tb += bd) fb.push(tb);
      if (fb.length < 2) fb.push(o.from + bd);
      tr = { beats: fb, hit: fb.map(function () { return true; }), jumps: [], score: 1 }; out.metroGrid = true;
    }
    else [1, 0.9, 1.1, 0.8, 1.25, 0.7, 1.4].forEach(function (f) { var r = track(bd / f); if (!tr || r.score > tr.score + 0.05) tr = r; });
    var beats = tr.beats;
    out.beatTimes = beats;
    function idxAt(x) { var k = 0; while (k + 1 < beats.length && beats[k + 1] <= x + 1e-6) k++; return k; }
    function barAt(x) { return Math.floor(idxAt(x) / B) + 1; }
    var nBars = Math.floor((beats.length - 1) / B), useBars = Math.max(0, nBars - 2), groups = [];
    /* 7g E143 (W25: x7 ② 的歌里谱上写着渐慢、延长、自由速度的小节): o.skip — bar numbers (1-based, as the groups count them) left
       out of the speed: each 4-bar group's tempo from its other bars (a group with fewer than 2 of them: none, “—”), the average the
       same; a stop inside such a bar is not counted (a fermata, a held pause); the end check (E130, E139) is off */
    var skipB = {}; (o.skip || []).forEach(function (b) { if (b > 0) skipB[b] = 1; });
    var hasSkip = Object.keys(skipB).length > 0;
    function keptTempo(j0, j1) { var kept = 0, dur = 0; for (var j = j0; j < j1; j++) if (!skipB[j + 1]) { kept++; dur += beats[(j + 1) * B] - beats[j * B]; } return { kept: kept, bpm: kept && dur > 0 ? 60 * B * kept / dur : null }; }
    for (var g = 0; (g + 1) * 4 <= useBars; g++) {
      if (!hasSkip) { var a = beats[g * 4 * B], z = beats[(g + 1) * 4 * B]; groups.push({ b0: g * 4 + 1, b1: g * 4 + 4, bpm: 60 * 4 * B / (z - a) }); continue; }
      var kt = keptTempo(g * 4, g * 4 + 4); groups.push({ b0: g * 4 + 1, b1: g * 4 + 4, bpm: kt.kept >= 2 ? kt.bpm : null, kept: kt.kept });
    }
    out.groups = groups; out.bars = nBars; if (hasSkip) out.skip = Object.keys(skipB).map(Number).sort(function (x, y) { return x - y; });
    // 7s E210 (x7 ② T: 一组里能算速度的小节都填进 data-skip，这一组写“—”、照样不判): the 4-bar groups left with fewer than 2 bars that
    // count — the take's tempo cannot be measured there ("量不了速度", as E200's tap)
    if (hasSkip) out.nogo = groups.filter(function (x) { return x.bpm === null; }).map(function (x) { return x.b0 + '–' + x.b1; });
    // 第 6 批之后 E130 (W24, 律动版只有麦克风): a stop of whole beats with the left hand's eighths ringing over it is not heard as
    // silence, but everything after it comes those beats later: the final chord (the last of the loud strikes — within 3 dB of the
    // loudest — from the bar before the last bar of data-form + intro + outro on) against the last bar's beat 1, on the beat grid
    // E139 (W24): on MIDI too — keys held through a stop of whole beats leave no gap and the beat goes on; a strike's level there:
    // each key's velocity as 40·log10(vel / 127) dB, the keys' powers added (a chord of both hands is louder than one key); the final
    // chord: the last strike held a beat or more (a key, or the pedal over it) within 10 dB of the loudest — none: the last within 6
    // dB (a soft or a short strike after it is not taken for it); the microphone's last strike within 3 dB of the loudest as before
    // 7s E216: o.endBar — the last bar when there are no sections (data-bars="ask": the bars the learner wrote in)
    var endBarE = o.sections && o.sections.length ? o.sections[o.sections.length - 1].b1 : (o.endBar > 0 ? o.endBar : 0);
    if (endBarE && !hasSkip) {      // E143: not with bars left out of the speed (a ritardando moves the end)
      var nSec = endBarE, fdB = (nSec - 1) * B;
      var fIdx = function (x) { var k = idxAt(x), p = k + 1 < beats.length ? beats[k + 1] - beats[k] : (k > 0 ? beats[k] - beats[k - 1] : bd); return k + (x - beats[k]) / p; };
      var gdb = function (g) {
        if (midi) { var pw = 0; g.k.forEach(function (e) { var v = Math.max(1, typeof e.vel === 'number' ? e.vel : 64) / 127; pw += v * v * v * v; }); return 10 * Math.log10(pw); }
        return Math.max.apply(null, g.k.map(function (e) { return typeof e.db === 'number' ? e.db : -99; }));
      };
      var nearE = cl.filter(function (g) { return fIdx(g.t) >= fdB - B - 0.5; });
      if (nearE.length) {
        var mxE = Math.max.apply(null, nearE.map(gdb)), loudE = nearE.filter(function (g) { return gdb(g) >= mxE - (midi ? 6 : 3); }), finE = loudE[loudE.length - 1];
        if (midi) {      // E139: on MIDI the final chord is also held — a key (or the pedal over it) down a beat or more; a short strike after it is not it
          var pdI = [], pd0 = null;
          (o.pedal || []).slice().sort(function (a, b) { return a.t - b.t; }).forEach(function (p) { if (p.down && pd0 === null) pd0 = p.t; else if (!p.down && pd0 !== null) { pdI.push([pd0, p.t]); pd0 = null; } });
          if (pd0 !== null) pdI.push([pd0, Infinity]);
          var heldE = function (g) { return Math.max.apply(null, g.k.map(function (e) { var z = e.off !== undefined && e.off !== null && e.off > e.t ? e.off : Infinity; pdI.forEach(function (v) { if (z >= v[0] && z <= v[1]) z = v[1]; }); return z - g.t; })); };
          var longE = nearE.filter(function (g) { return gdb(g) >= mxE - 10 && heldE(g) >= 0.9 * bd; });      // held: within 10 dB (an ending played softer)
          if (longE.length) finE = longE[longE.length - 1];
        }
        out.endShift = fIdx(finE.t) - fdB; out.endAt = { bar: Math.floor(fIdx(finE.t) / B) + 1, beat: Math.round((fIdx(finE.t) % B) * 2) / 2 + 1 };
        /* 7s E216: with the bars the learner wrote in (no sections), a ritardando at the end (one's own score often has one) moves the
           final chord later too — the beat finder does not always follow it. The strikes of the last 2 bars against those before
           (the median time between strikes): slower by r (at most 1.5×) allows (r − 1) × 2 bars' beats more before it is a stop */
        if (!(o.sections && o.sections.length)) {
          var dBe = []; for (var ib = 1; ib < beats.length; ib++) dBe.push(beats[ib] - beats[ib - 1]);
          var mbE = med(dBe) || bd, wS = finE.t - 2 * B * mbE, ioW = [], ioR = [];
          for (var ig = 1; ig < cl.length && cl[ig].t <= finE.t + 1e-6; ig++) { var dI = cl[ig].t - cl[ig - 1].t; (cl[ig - 1].t >= wS - 1e-6 ? ioW : ioR).push(dI); }
          var rR = ioW.length >= 3 && ioR.length >= 3 ? med(ioW) / med(ioR) : 1;
          out.endRit = Math.round(rR * 100) / 100; out.endTol = 1.75 + Math.max(0, Math.min(1.5, rR) - 1) * 2 * B;
        }
      }
    }
    if (useBars > 0) out.bpm = hasSkip ? keptTempo(0, useBars).bpm : 60 * useBars * B / (beats[useBars * B] - beats[0]);
    var gT = groups.filter(function (x) { return x.bpm !== null; });      // E143: the groups with a tempo
    if (gT.length >= 2) { var g0 = gT[0].bpm; out.drift = Math.max.apply(null, gT.map(function (x) { return Math.abs(x.bpm - g0) / g0 * 100; })); }
    else if (gT.length === 1) out.drift = 0;
    // ---- stops ① silence
    var stops = [];
    if (midi) {
      var iv = o.notes.map(function (e) { return [e.t, e.off !== undefined && e.off !== null && e.off > e.t ? e.off : e.t + 0.3]; }), pd = null;
      (o.pedal || []).slice().sort(function (a, b) { return a.t - b.t; }).forEach(function (p) { if (p.down && pd === null) pd = p.t; else if (!p.down && pd !== null) { iv.push([pd, p.t]); pd = null; } });
      if (pd !== null) iv.push([pd, Math.max(pd, tLast) + bd]);      // the pedal still down at the end
      iv.sort(function (a, b) { return a[0] - b[0]; });
      var cur = null;
      iv.forEach(function (v) { if (!cur) { cur = v.slice(); return; } if (v[0] <= cur[1]) cur[1] = Math.max(cur[1], v[1]); else { if (cur[1] >= tFirst - 1e-6 && v[0] <= tLast + 1e-6) stops.push({ t: cur[1], len: v[0] - cur[1], kind: 'quiet' }); cur = v.slice(); } });
    } else if (o.frames && o.frames.db && o.frames.db.length) {
      // 7l E167 (W22): a frame is the click's when it overlaps c − 0.03 … c + 0.12 (it starts before c + 0.12 and ends after c − 0.03);
      // before, only the frames STARTING in that window: the one starting 30–50 ms before the click held it and was not quiet, and a
      // stop of 2 beats was cut in two (3/4, 6/8 missed)
      var F = o.frames, near = function (x) { return (o.clicks || []).some(function (c) { return x < c + 0.12 && x + F.dt > c - 0.03; }); }, run0 = null, pre = [];
      for (var k0 = 0; k0 < F.db.length; k0++) { var t0f = F.t0 + k0 * F.dt; if (t0f > tFirst - 0.15) break; if (isFinite(F.db[k0]) && !near(t0f)) pre.push(F.db[k0]); }
      // the room: the frames before the first note (the count-in's clicks left out); too few of them, the quietest 5 % of the take
      var floor = pre.length >= 5 ? med(pre) : null;
      if (floor === null) { var lv = F.db.filter(function (x) { return isFinite(x); }).sort(function (x, y) { return x - y; }); floor = lv.length ? lv[Math.floor(lv.length * 0.05)] : -90; }
      var qRuns = [], ia = 0;
      for (var k = 0; k < F.db.length; k++) {
        var tk = F.t0 + k * F.dt; if (tk < tFirst) { run0 = null; continue; }
        // 7l: a strike ends a quiet stretch where it is (the click's frames just after a strike on the beat are counted as quiet; one
        // still open at the last strike was dropped before); after a short note the quiet frames start a new one
        while (ia < all.length && all[ia] <= tk + 1e-9) { if (run0 !== null && all[ia] > run0 + 1e-9) qRuns.push({ t: run0, len: all[ia] - run0, kind: 'quiet' }); run0 = null; ia++; }
        if (tk > tLast) break;
        if (F.db[k] < floor + 10 || near(tk)) { if (run0 === null) run0 = tk; } else { if (run0 !== null) qRuns.push({ t: run0, len: tk - run0, kind: 'quiet' }); run0 = null; }
      }
      /* 7l E167 (R2-乙必改 7): a quiet stretch is a stop when the sound was cut — the dampers: from the last frame above the room + 10 dB
         to the first one inside it the level falls by ≥ 4 dB within 0.4 s (the frames of the click left out; R2-乙's real-sample takes:
         a chord ringing away fell ≤ 2.8 dB there, a stop with the keys let go ≥ 4.9) —, or when it is very long (> 4 beats). A chord ringing away under
         the pedal or the keys (尾奏前的全音符和弦) falls slowly and is no stop: before, its tail below the room + 10 dB for 1.5 beats was
         one (lyrical arrangements: 21 of 90 correct takes). A stop with the keys or the pedal held is not heard this way (it rings
         away too): the final chord coming late (E130) is what shows it */
      var dropDb = 4, maxDt = 0.4, longB = 4;
      qRuns.forEach(function (q) {
        // the fall into it: from the last frame still above the room + 10 dB to the first frame inside it (the click's frames left out:
        // a stop starts on a beat, where the click is) — the dampers: dropDb or more within maxDt; a chord ringing away: a dB or two
        var kq = Math.round((q.t - F.t0) / F.dt), kEnd = Math.round((q.t + q.len - F.t0) / F.dt), kF = -1, kL = -1, kk;
        for (kk = kq; kk < kEnd && kk < F.db.length; kk++) if (!near(F.t0 + kk * F.dt) && isFinite(F.db[kk])) { kF = kk; break; }
        for (kk = (kF >= 0 ? kF : kq) - 1; kk >= Math.max(0, kq - Math.round(0.6 / F.dt)); kk--) if (!near(F.t0 + kk * F.dt) && isFinite(F.db[kk]) && F.db[kk] >= floor + 10) { kL = kk; break; }
        var cut = kF >= 0 && kL >= 0 && F.db[kL] - F.db[kF] >= dropDb && (kF - kL) * F.dt <= maxDt + 1e-9;
        if (kF > kq) { var sh = (kF - kq) * F.dt; q.t += sh; q.len -= sh; }      // it starts where the sound is gone (not on the click before a bar line: the bar before)
        if (cut || q.len > longB * bd) { q.cut = cut; stops.push(q); }      // cut: E190
      });
      out.floor = floor;
    }
    var dB = [], mb; for (var i = 1; i < beats.length; i++) dB.push(beats[i] - beats[i - 1]); mb = med(dB) || bd;      // the take's own beat
    /* 7l E176 (W22): o.hold (data-hold, beats) — the longest stretch the piece has between two key presses (a skeleton, one chord a bar
       held: 4 in 4/4): a stretch longer than that by more than the gap (1.5 beats) is a stop — keys held through it leave no silence
       and no beat off the grid (背谱想不起来的停法). Only with data-hold: an arrangement with longer notes would be cut by it */
    /* 7o E190 (W22: the analyzer with data-hold played as an accompaniment pattern, a strike every beat; the microphone, let go 4 beats:
       “停了约 2 拍” in 3/4 and 6/8): the next strike was due as many beats after the one before as the strikes usually are apart (their
       median, at most data-hold) — data-hold beats for a skeleton, one beat for a pattern; before, always data-hold beats */
    var sGaps = []; for (var gs = 1; gs < cl.length; gs++) sGaps.push((cl[gs].t - cl[gs - 1].t) / mb);
    var dueB = o.hold > 0 ? Math.min(o.hold, med(sGaps) || o.hold) : 0;
    if (o.hold > 0) for (var gi = 1; gi < cl.length; gi++) {
      var gL = (cl[gi].t - cl[gi - 1].t) / mb;
      if (gL > o.hold + gapB + 1e-9) stops.push({ t: cl[gi - 1].t + dueB * mb, len: (gL - dueB) * mb, kind: 'hold' });
    }
    stops = stops.filter(function (s) { return s.len / mb > gapB + 1e-9; });
    // ② the beat starting again off the grid (a stop with the keys held, not a whole number of beats). 7l E167: not on the microphone
    // with the metronome going (o.clicks after the first beat): one plays on with it, a stop is whole beats — what came out here were
    // the beat finder's own slips (a syncopated passage took it half a beat off, coming back was “a stop”: x7 ③, 6 of 15 correct takes)
    var metroOn = !midi && (o.clicks || []).filter(function (c) { return c > o.from + 0.5 * bd; }).length >= 4;
    if (!metroOn) tr.jumps.forEach(function (jp) { var fr = jp.late - Math.floor(jp.late); stops.push({ t: jp.t - fr * mb, len: fr * mb, kind: 'jump' }); });
    stops.sort(function (a, b) { return a.t - b.t; });
    var merged = [];      // one stop seen two ways (a hole and then the beat off the grid, a quiet gap …) is one
    stops.forEach(function (s) {
      var qc = s.kind === 'quiet' && (midi || s.cut) ? s : null, p = merged[merged.length - 1];
      if (p && s.t <= p.t + p.len + 2 * mb) { var e = Math.max(p.t + p.len, s.t + s.len); p.len = Math.max(p.len, e - p.t); if (s.kind === 'hold') p.hold = s; if (qc && !p.qcut) p.qcut = qc; return; }
      merged.push({ t: s.t, len: s.len, kind: s.kind, hold: s.kind === 'hold' ? s : null, qcut: qc });
    });
    /* 7n E182: one seen as a held stretch too (data-hold) is told by it — where the next chord was due and how much later it came; the
       quiet stretch around it (the microphone: a held chord ringing away under the room + 10 dB) began inside the bar before.
       7o E189 (W24) / E190 (W22): with the keys let go there is a real silence (MIDI: no key down, the pedal up; the microphone: the
       sound cut) — that one times it (the held stretch counts data-hold beats from the strike before: right for a skeleton, short for
       an accompaniment pattern struck every beat, “停了约 2 拍” for 4), and on MIDI the result says the keys were let go ('holdq') */
    merged.forEach(function (m) {
      if (!m.hold) return;
      var src = m.qcut || m.hold; m.t = src.t; m.len = src.len; m.kind = m.qcut ? (midi ? 'holdq' : 'quiet') : 'hold'; m.atBar = true;
    });
    out.stopList = merged.map(function (s) { return { t: s.t, beats: s.len / mb, bar: barAt(s.t + (s.atBar ? 0.25 * mb : 0)), kind: s.kind }; }).filter(function (s) { return !skipB[s.bar]; });      // E143; with data-hold: where the chord was due / let go just before a bar line (E182, E190)
    out.stops = out.stopList.length;
    // ---- lowdense, topv (MIDI)
    if (midi) {
      var low = cl.filter(function (g) { var pcs = {}; g.k.forEach(function (e) { if (e.note < 48) pcs[((e.note % 12) + 12) % 12] = 1; }); return Object.keys(pcs).length >= 3; });
      out.lowdense = low.length; out.lowList = low.map(function (g) { return barAt(g.t); });
      var tv = []; cl.forEach(function (g) { if (g.k.length < 2) return; var top = g.k.reduce(function (a, b) { return b.note > a.note ? b : a; }); if (top.note < split) return; var rest = g.k.filter(function (x) { return x !== top; }); tv.push(top.vel - rest.reduce(function (s, x) { return s + x.vel; }, 0) / rest.length); });
      out.topv = tv.length ? tv.reduce(function (s, x) { return s + x; }, 0) / tv.length : null;
    }
    // ---- sections
    if (o.sections && o.sections.length) {
      var rows = o.sections.map(function (sc) {
        var t0 = beats[Math.min(beats.length - 1, (sc.b0 - 1) * B)], t1 = (sc.b1 * B) < beats.length ? beats[sc.b1 * B] : tLast + 0.5 * bd, lvx = null;
        /* 7l E166 (R2-乙必改 6): MIDI — the melody (the highest key of each strike, at or above the split) and the rest (the accompaniment)
           each by its mean velocity (÷ 2.5 as before: 1 dB ≈ 2.5), the section's level the mean of the two: a chorus made fuller (左手变密、
           右手加和弦音, the soft notes added) or sparser (律动版的柱式和弦) is measured by how hard it is played, not by how many keys.
           Before: all the keys' mean velocity — the added soft notes made a chorus played 12 louder measure 1.7–2.6 dB (x7). The keys'
           power added up per beat (E139's scale) was tried: it took the texture for loudness the other way (律动版 +12: 3 of 5) */
        if (midi) {
          var mvA = [], avA = [], avg = function (a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; };
          cl.forEach(function (g) {
            if (g.t < t0 - 0.05 || g.t >= t1 - 0.05) return;
            var top = g.k.reduce(function (a, b) { return b.note > a.note ? b : a; });
            g.k.forEach(function (e) { if (e === top && top.note >= split) mvA.push(e.vel); else avA.push(e.vel); });
          });
          var lm = mvA.length ? avg(mvA) / 2.5 : null, la = avA.length ? avg(avA) / 2.5 : null;
          lvx = lm !== null && la !== null ? (lm + la) / 2 : lm !== null ? lm : la;
        }
        else if (o.frames && o.frames.db) { var acc = []; for (var k2 = 0; k2 < o.frames.db.length; k2++) { var tk2 = o.frames.t0 + k2 * o.frames.dt; if (tk2 >= t0 && tk2 < t1 && isFinite(o.frames.db[k2])) acc.push(o.frames.db[k2]); } if (acc.length) lvx = acc.reduce(function (s, x) { return s + x; }, 0) / acc.length; }
        return { b0: sc.b0, b1: sc.b1, tag: sc.tag, lv: lvx, played: t0 <= tLast };
      });
      var av = function (tag) { var r = rows.filter(function (x) { return x.tag === tag && x.lv !== null && x.played; }); return r.length ? r.reduce(function (s, x) { return s + x.lv; }, 0) / r.length : null; };
      var cS = av('C'), vS = av('V'); out.chorus = cS !== null && vS !== null ? cS - vS : null; out.sections = rows;
    }
    return out;
  };
  /* 第 5 批 E84b: a push (第 51 课推拍: the next chord struck on “4 和”, half a beat early, or “4 a”, a sixteenth, tied over the bar
     line, beat 1 not struck again). cl: the strike times (sorted; keys within 90 ms are one strike), ns: each strike's keys (MIDI; none
     on the microphone), spans: [{b0, nb, pcs, bass}] (beats from bar 1); → the strike that is chord k's push (k > 0), or -1. It is the
     last strike 0.6–0.1 beat before chord k's place, with none after it until a quarter beat past the place; on MIDI it has two or
     more of chord k's notes (a chord, not one note of a broken chord) and one that chord k − 1 has not, or chord k's bass (a new one)
     as its lowest key; with the bass only, or on the microphone, the next strike inside chord k must be back on the beat — after a
     stop of half a beat the strikes come off it, on the “和”. 第 6 批 E111 (W22): pushed onto the same chord (or one with fewer of
     its notes and the same bass: Gmaj7 → G) — nothing in the keys tells it from the chord before, so (MIDI) it is a push when two or
     more of its keys are held over the place (tied over the bar line, rs: each strike's key releases); let go before it, a stop
     there is still found. E111 ②: only notes of the chord before but a new bass (F♯m7 → A, A → A/C♯, Dmaj7 → D/F♯): with that bass
     struck by the left hand (below split, data-split) and two or more keys held over the place, a push even when the next strike is
     off the beat (推完马上接八分音符); let go before it, the next strike must be back on the beat as before. */
  function pushIdx(cl, ns, spans, k, from, bd, rs, split) {
    var sp = spans[k], t0 = from + sp.b0 * bd, t1 = t0 + sp.nb * bd, prev = spans[k - 1], pi = -1, ks, i;
    function pc12(m) { return ((m % 12) + 12) % 12; }
    function heldOver() { return ((rs && rs[pi]) || []).filter(function (r) { return r === null || r > t0 + 0.25 * bd; }).length; }
    for (i = 0; i < cl.length && cl[i] < t0 - 0.1 * bd; i++) if (cl[i] >= t0 - 0.6 * bd) pi = i;
    if (pi < 0 || (pi + 1 < cl.length && cl[pi + 1] < t0 + 0.25 * bd)) return -1;
    ks = ns[pi] || [];
    if (sp.pcs && ks.length) {
      var kp = []; ks.forEach(function (m) { var q = pc12(m); if (sp.pcs.indexOf(q) >= 0 && kp.indexOf(q) < 0) kp.push(q); });
      if (kp.length < 2) return -1;      // a chord, not one note of the broken chord before it
      if (kp.some(function (q) { return !(prev && prev.pcs && prev.pcs.indexOf(q) >= 0); })) return pi;
      if (prev && prev.pcs && prev.bass === sp.bass && sp.pcs.every(function (q) { return prev.pcs.indexOf(q) >= 0; })) return heldOver() >= 2 ? pi : -1;      // E111
      if (pc12(Math.min.apply(null, ks)) !== sp.bass || (prev && prev.bass === sp.bass)) return -1;
      if (Math.min.apply(null, ks) < (split || 60) && heldOver() >= 2) return pi;      // E111 ②
    }
    var nx = cl[pi + 1];
    if (nx !== undefined && nx < t1 - 0.6 * bd) { var x = (nx - t0) / bd; if (Math.abs(x - Math.round(x)) > 0.25) return -1; }
    return pi;
  }
  /* 阶段 7 第 4 批之后 · 第 5 批 E84 (W22: 和弦谱分析器判不出停顿): where the playing stopped. times = every key struck (MIDI, both hands:
     {t, note}) or every onset heard (microphone: numbers); keys within 90 ms are one strike. o = {from, beatDur, bars, beats, spans:
     [{b0, nb, sym, pcs, bass}] (the chords where they are written, beats from bar 1) | null, maxGap (beats, default 1.5), sustain,
     split (MIDI: the left hand below it, default 60; E111 ②)}.
     ① A chord comes in late: its first strike (from a quarter beat before where it is written) is 0.3 beat or more after it, the
        chord before it having come in on time — counted once where the falling behind starts (a stop of half a beat, one beat … in
        a 骨架型 that strikes once a chord, and the 抒情分解 alike).
     ② Inside one chord two strikes more than maxGap beats apart (a 分解型 stopping and going on). Without spans the whole take is
        one window (only ②). → {stops, list: [{bar, beat, kind: 'late' | 'gap', beats}]}
     E84b: a push (第 51 课推拍, pushIdx) is the chord coming in on time. */
  PN.findStops = function (times, o) {
    var bd = o.beatDur, from = o.from, end = from + o.bars * o.beats * bd, maxGap = o.maxGap || 1.5, cl = [], ns = [], rs = [];
    times.map(function (x) { return typeof x === 'number' ? { t: x, note: null } : x; }).sort(function (a, b) { return a.t - b.t; }).forEach(function (x) {
      if (x.t < from - 0.5 * bd || x.t > end + 0.25 * bd) return;
      if (!cl.length || x.t - cl[cl.length - 1] > 0.09) { cl.push(x.t); ns.push([]); rs.push([]); }
      if (x.note !== null && x.note !== undefined) { ns[ns.length - 1].push(x.note); if (x.off !== undefined) rs[rs.length - 1].push(x.off); }      // E111: when each key was let go (MIDI)
    });
    var hasSp = !!(o.spans && o.spans.length), list = [], spans = hasSp ? o.spans : [{ b0: 0, nb: o.bars * o.beats, sym: '' }];
    function at(x) { var bar = Math.floor(x / o.beats + 1e-6), bt = x - bar * o.beats; return { bar: bar + 1, beat: Math.floor(bt + 1e-6) + 1, half: bt - Math.floor(bt + 1e-6) >= 0.5 - 1e-6 }; }
    var pu = spans.map(function (sp, k) { return hasSp && k > 0 ? pushIdx(cl, ns, spans, k, from, bd, rs, o.split) : -1; }), isPu = {};      // E84b: a push is the chord on time, its gaps from its place
    pu.forEach(function (i) { if (i >= 0) isPu[i] = 1; });
    var S = spans.map(function (sp, k) {      // the strikes of chord k: its push (at its place), and from a quarter beat before its place to a quarter beat before the next
      var t0 = from + sp.b0 * bd, t1 = t0 + sp.nb * bd, out = pu[k] >= 0 ? [t0] : [];
      for (var i = 0; i < cl.length; i++) if (cl[i] >= t0 - 0.25 * bd && cl[i] < t1 - 0.25 * bd && !isPu[i]) out.push(cl[i]);
      return out;
    });
    var wasLate = false, gaps = [], lateAt = S.map(function (inS, k) { return inS.length ? (inS[0] - (from + spans[k].b0 * bd)) / bd >= 0.3 - 1e-9 : null; });
    spans.forEach(function (sp, k) {      // o.sustain (the microphone, which may miss a chord's first onset): late only where the next chord is late too
      var t0 = from + sp.b0 * bd, t1 = from + (sp.b0 + sp.nb) * bd, inS = S[k];
      if (!inS.length) return;
      var isLate = false;
      if (hasSp) {
        var late = (inS[0] - t0) / bd; isLate = late >= 0.3 - 1e-9;
        var lateRaw = isLate;
        if (isLate && o.sustain) { var nx = lateAt.slice(k + 1).filter(function (x) { return x !== null; })[0]; if (nx === false) isLate = false; }
        if (isLate && !wasLate) { var p0 = at(sp.b0); list.push({ bar: p0.bar, beat: p0.beat, half: p0.half, kind: 'late', beats: Math.round(late * 2) / 2 || 0.5, sym: sp.sym }); }
        else if (lateRaw && !isLate) {      // not believed as late (microphone): the silence before it still counts when it is long
          var prev = cl.filter(function (t) { return t < inS[0] - 1e-6; }).pop();
          if (prev !== undefined && (inS[0] - prev) / bd > maxGap + 1e-9) gaps.push({ g: (inS[0] - prev) / bd, x: (prev - from) / bd });
        }
        wasLate = isLate;
      }
      if (isLate) return;      // behind the beat: the strikes in this window are the shifted ones of that one stop
      for (var i = 1; i < inS.length; i++) if (!(k + 1 < spans.length && inS[i] >= t1 - 0.6 * bd)) gaps.push({ g: (inS[i] - inS[i - 1]) / bd, x: (inS[i - 1] - from) / bd });      // a strike just before the next chord may be a push into it
    });
    var norm = gaps.filter(function (g) { return g.g <= maxGap + 1e-9; }).map(function (g) { return g.g; }).sort(function (a, b) { return a - b; });
    var typ = norm.length ? norm[Math.floor(norm.length / 2)] : 1;
    gaps.forEach(function (g) {
      if (g.g <= maxGap + 1e-9) return;
      var p = at(g.x + typ); list.push({ bar: p.bar, beat: p.beat, half: p.half, kind: 'gap', beats: Math.max(0.5, Math.round((g.g - typ) * 2) / 2) });
    });
    list.sort(function (a, b) { return a.bar - b.bar || a.beat - b.beat; });
    return { stops: list.length, list: list, strikes: cl.length };
  };
  function stopsText(st) {
    return st.list.map(function (x) {
      var w = '第 ' + x.bar + ' 小节' + (x.beat > 1 || x.half ? '第 ' + x.beat + ' 拍' + (x.half ? '后半拍' : '') : '');
      return x.kind === 'late' ? w + (x.sym ? '的 ' + x.sym : '') + '进来晚了约 ' + x.beats + ' 拍' : w + '停了约 ' + x.beats + ' 拍';
    }).join('；');
  }
  PN._stopsText = stopsText;      // tests

  /* 即兴核对 from MIDI (both hands can be told apart): ons = [{t, note}] (output latency already removed), offs = [{t, note}],
     o = {from, bars, beatDur, beats, allowed, tonic, minPitch (only notes ≥ it count: the improvising right hand),
          chords: [[pitch classes] per bar, cycling] | null, strong: [beat indices counted as strong]}.
     ct = share of your notes on the strong beats (±1/4 beat) that are tones of that bar's chord. */
  PN.checkImprovMidi = function (ons, offs, o) {
    var beatDur = o.beatDur, barDur = o.beats * beatDur, from = o.from, bars = o.bars;
    var notes = ons.filter(function (n) { return !o.minPitch || n.note >= o.minPitch; }).map(function (n) {
      return { t: n.t, note: n.note, pc: ((n.note % 12) + 12) % 12, near: n.note, bar: Math.floor((n.t - from + 0.12) / barDur) };
    }).filter(function (n) { return n.bar >= 0; });
    var inside = notes.filter(function (n) { return n.bar < bars; }), late = notes.filter(function (n) { return n.bar >= bars; });
    var perBar = []; for (var b = 0; b < bars; b++) perBar.push(0);
    inside.forEach(function (n) { perBar[n.bar]++; });
    var empty = []; perBar.forEach(function (c, k) { if (!c) empty.push(k + 1); });
    var wrong = o.allowed ? inside.filter(function (n) { return o.allowed.indexOf(n.pc) < 0; }) : [];
    var wrongOk = !wrong.length;                                    // MIDI reads every key exactly
    var last = inside.length ? inside[inside.length - 1] : null, lastBeats = 0;
    // a last note still held when the take stopped counts as held to the end of the take (o.toT), not as 0 beats
    if (last) { var off = (offs || []).filter(function (f) { return f.note === last.note && f.t > last.t; })[0]; lastBeats = ((off ? off.t : Math.max(last.t, o.toT || last.t)) - last.t) / beatDur; }
    var endOk = o.tonic === null ? !!last : !!(last && last.bar === bars - 1 && last.pc === o.tonic && lastBeats >= 1.8);
    var ct = null, strongN = 0, ctN = 0, ctWrong = [];
    if (o.chords && o.chords.length) {
      inside.forEach(function (n) {
        var pos = (n.t - from) / beatDur - n.bar * o.beats, sb = (o.strong || [0]).some(function (x) { return Math.abs(pos - x) <= 0.25; });
        if (!sb) return;
        strongN++;
        if (o.chords[n.bar % o.chords.length].indexOf(n.pc) >= 0) ctN++; else ctWrong.push(n.bar + 1);
      });
      ct = strongN ? ctN / strongN : 0;
    }
    var ok = !empty.length && wrongOk && endOk && !late.length && (ct === null || o.ctMin === undefined || ct >= o.ctMin - 1e-9);
    return { empty: empty, known: inside, wrong: wrong, wrongOk: wrongOk, last: last, lastBeats: lastBeats, endOk: endOk, late: late, ct: ct, strongN: strongN, ctWrong: ctWrong, ok: ok, midi: true,
      strongCov: strongCover(inside.map(function (n) { return n.t; }), o) };      // 7q E178
  };

  /* 书问你答: for each answer window {start, end, lateTo, book: [times of the book's own notes]} (ctx seconds) -> {n, last (midi), home, late, ok} */
  PN.qaRounds = function (cap, lat, wins, opt) {
    var xs = D.lowpass(cap.x, cap.sr, 2000);
    var on = D.onsets(xs, cap.sr, { maxHz: 1900, extend: 0.03 }).map(function (o) { return { t: cap.t0 + o.t - lat, raw: o.t, db: o.db }; });
    if (on.length) {      // drop very soft "onsets" (key noise, taps) like the other analyzers do
      var med = on.map(function (o) { return o.db; }).sort(function (a, b) { return a - b; })[Math.floor(on.length / 2)];
      if (typeof med === 'number') on = on.filter(function (o) { return typeof o.db !== 'number' || o.db >= med - 18; });
    }
    return wins.map(function (it) {
      var book = it.book || [];
      function notBook(o) { return !book.some(function (b) { return Math.abs(o.t - b) < 0.09; }); }   // the book's own question notes
      var all = on.filter(function (o) { return o.t >= it.start - 0.15 && o.t < it.end - 0.05 && notBook(o); });
      // data-minpitch: only notes from that pitch up (the right hand) are COUNTED; the ending is judged on the last onset's
      // pitch class whatever hand it came from (both hands landing on C3 + C4 may be heard as C3: still C)
      var mine = opt.minPitch ? all.filter(function (o) { var q = D.pitchAt(xs, cap.sr, o.raw); return q && q.conf > 0.5 && q.near >= opt.minPitch; }) : all;
      var late = on.filter(function (o) { return o.t >= it.end - 0.05 && o.t < (it.lateTo || it.end + 0.6) && notBook(o); });
      var lastO = all.length ? all[all.length - 1] : null, p = lastO ? D.pitchAt(xs, cap.sr, lastO.raw) : null;
      var home = !!(p && p.conf > 0.5 && ((p.near % 12) + 12) % 12 === opt.tonicPc);
      // 7q E181: where they are — the beat after the answer's end (opt.beatDur), so a note in the next question's second bar can be found
      var lateAt = opt.beatDur ? late.slice(0, 3).map(function (o) { return '答完以后第 ' + (Math.floor((o.t - it.end) / opt.beatDur + 1e-6) + 1) + ' 拍'; }) : null;
      return { n: mine.length, last: p ? p.near : null, home: home, late: late.length > 0, lateAt: lateAt, ok: mine.length >= (opt.min || 2) && home && !late.length };
    });
  };

  /* 7q E209 (第 5 课教“测的时候拔掉耳机（连了 MIDI 的除外）”，书问你答却只听麦克风：戴着耳机连 MIDI 的，pass-l05-6 一遍一遍判没合格):
     with MIDI the answers are judged from the keys — the same three things as the microphone's: enough notes (from data-minpitch up),
     the last one the tonic, nothing played after the answer (to lateTo). Keys struck within 50 ms are one (a chord is one, as one onset);
     the ending: the last such group has the tonic in it. The book's questions are not MIDI: nothing to leave out.
     ons = [{t (ctx seconds, the output latency taken off), note}] */
  PN.qaRoundsMidi = function (ons, wins, opt) {
    var on = ons.slice().sort(function (a, b) { return a.t - b.t; }), cl = [];
    on.forEach(function (e) { var g = cl[cl.length - 1]; if (g && e.t - g.t <= 0.05) g.k.push(e.note); else cl.push({ t: e.t, k: [e.note] }); });
    return wins.map(function (it) {
      var all = cl.filter(function (g) { return g.t >= it.start - 0.15 && g.t < it.end - 0.05; });
      var mine = opt.minPitch ? all.filter(function (g) { return g.k.some(function (m) { return m >= opt.minPitch; }); }) : all;
      var late = cl.filter(function (g) { return g.t >= it.end - 0.05 && g.t < (it.lateTo || it.end + 0.6); });
      var lastG = all.length ? all[all.length - 1] : null, home = !!(lastG && lastG.k.some(function (m) { return ((m % 12) + 12) % 12 === opt.tonicPc; }));
      var lateAt = opt.beatDur ? late.slice(0, 3).map(function (g) { return '答完以后第 ' + (Math.floor((g.t - it.end) / opt.beatDur + 1e-6) + 1) + ' 拍'; }) : null;
      var lastN = lastG ? (home ? lastG.k.filter(function (m) { return ((m % 12) + 12) % 12 === opt.tonicPc; })[0] : Math.min.apply(null, lastG.k)) : null;
      return { n: mine.length, last: lastN, home: home, late: late.length > 0, lateAt: lateAt, ok: mine.length >= (opt.min || 2) && home && !late.length, midi: true };
    });
  };

  /* analyse a capture for a given mode; cap = {x, sr, t0}; ctx = {mode, gridTimes (ctx seconds), expectNotes, n} */
  PN.analyzeRec = function (cap, ctx) {
    var lat = ctx.latency || 0, sr = cap.sr;
    var xs = (ctx.clickTimes && ctx.clickTimes.length) ? D.lowpass(cap.x, sr, 2000) : cap.x;   // ticks removed before detection
    var oo = xs === cap.x ? {} : { maxHz: 1900, extend: 0.030 };
    if (ctx.gridTimes && ctx.gridTimes.length) oo.near = ctx.gridTimes.map(function (g) { return g - cap.t0 + lat; });   // expected times in the capture
    // the count-in: the room before the playing; 7q E202: with a band intro, the room before the band (ctx.floorTo, its first beat) —
    // the band heard by the microphone in the count-in raised the floor 20–33 dB and the notes after it fell under its 10 dB gate
    if (ctx.from !== undefined && ctx.from !== null) oo.floorSec = (ctx.floorTo !== undefined && ctx.floorTo !== null ? ctx.floorTo : ctx.from) - cap.t0 + lat - 0.08;
    else if (ctx.mode === 'pitch') oo.floorLead = 1;      // E69: no count-in — the room before the first note
    // the onset search runs at about 22–24 kHz: its frame (1024), hop (256) and local median (±8 frames) are counted in samples, so
    // at the iPad's 48 kHz the time resolution and the local window were half of what they were tuned on, and slow low notes / two
    // hands a few ms apart failed the flux gate (真采样核对 A2). Low-passed first (anti-alias), then every dec-th sample; pitches,
    // dips and levels elsewhere still use the full-rate signal
    var dec = Math.max(1, Math.floor(sr / 22050)), xo = xs, sro = sr;
    if (dec > 1) {
      var src = xs === cap.x ? D.lowpass(cap.x, sr, Math.min(9000, 0.45 * sr / dec)) : xs;
      xo = new Float32Array(Math.floor(src.length / dec)); for (var di = 0; di < xo.length; di++) xo[di] = src[di * dec];
      sro = sr / dec;
    }
    // far from the grid a 1.5 dB rise is let through (not 3): such a soft candidate is kept as an extra note below only when its
    // pitch is new — not one of the notes expected around it (真采样复测 4.7 D1)
    if (oo.near && ctx.softExtra !== false) oo.riseFar = 1.5;
    if (ctx.mode === 'dyn') oo.lvl50 = true;
    var on = D.onsets(xo, sro, oo);
    var abs = on.map(function (o) { return { t: cap.t0 + o.t - lat, db: o.db, rt: o.t, rise: o.rise }; });
    // 7q E202: the band intro's own notes heard by the microphone (their attacks, up to the first measured beat) are not the learner's —
    // its last swung eighth, a quarter beat before the take, was one more note
    if (ctx.bandTimes && ctx.bandTimes.length && ctx.from !== undefined) abs = abs.filter(function (o) { return !(o.t < ctx.from + 0.05 && ctx.bandTimes.some(function (b) { return Math.abs(o.t - b) < 0.05; })); });
    if (xs !== cap.x && abs.length) {      // residue of a tick with no note on it: near a tick time and far softer than the notes
      var near = function (o) { return ctx.clickTimes.some(function (c) { return Math.abs(o.t - c) < 0.04; }); };
      var ref = abs.filter(function (o) { return !near(o); }).map(function (o) { return o.db; });
      if (ref.length < 3) ref = abs.map(function (o) { return o.db; });
      ref.sort(function (a, b) { return a - b; });
      var med = ref[Math.floor(ref.length / 2)];
      abs = abs.filter(function (o) { return !(near(o) && o.db < med - 18); });
    }

    if (ctx.mode !== 'dyn' && abs.length >= 4) {      // key clicks, taps, breathing: far softer than the notes
      var lv = abs.map(function (o) { return o.db; }).sort(function (a, b) { return a - b; }), md = lv[Math.floor(lv.length / 2)];
      abs = abs.filter(function (o) { return o.db >= md - 18; });
    }
    var over = 0;
    if (ctx.limit && abs.length > ctx.limit) { over = abs.length - ctx.limit; abs = abs.slice(0, ctx.limit); }   // stats on the first n; report the rest
    if (ctx.from !== undefined) abs = abs.filter(function (o) { return o.t >= ctx.from - 0.25; });
    if (ctx.to !== undefined) abs = abs.filter(function (o) { return o.t <= ctx.to + 0.3; });
    // an onset that is not matched to any expected time counts as an extra note only if it is a clear new note (rise ≥ 3 dB, the
    // gate far from the grid): a swell of the ringing chord just before a real note (1.6 dB on a synthetic take under the pedal)
    // must not become an extra note (阶段 4 W9); a soft onset let in near an expected time counts only when it is the one matched
    if (ctx.gridTimes && ctx.gridTimes.length && abs.length) {
      var g0 = D.matchGrid(abs.map(function (o) { return o.t; }), ctx.gridTimes, ctx.tol || Math.min(0.2, 0.45 * (ctx.gridStep || 0.5)));
      var used0 = {}; g0.pairs.forEach(function (q) { used0[q[1]] = 1; });
      var endG = ctx.gridTimes[ctx.gridTimes.length - 1] + (ctx.tol || Math.min(0.2, 0.45 * (ctx.gridStep || 0.5)));      // E177
      var pcOf = function (m) { return ((m % 12) + 12) % 12; };
      abs = abs.filter(function (o, i) {
        if (used0[i] || !(typeof o.rise === 'number' && o.rise < 3)) return true;
        if (o.t > endG) return true;      // 7q E177: after the last written note nothing is expected — its pitch (the same name as the last chord's) says nothing
        if (!oo.riseFar || o.rise < 1.5) return false;
        // D1: a 1.5–3 dB candidate is an extra note only if its pitch class is not one of the notes expected around it
        // (grid notes i−2 … i+1 of data-expect / data-kexpect, and the left-hand notes of the last 1.5 s): a swell of the ringing
        // chord sounds one of those; a wrong extra key usually does not
        var p = D.pitchAt(xs, sr, o.rt); if (!p || p.conf < 0.6) return false;
        var pcx = pcOf(p.near), gt = ctx.gridTimes, ex = ctx.expectNotes || [], ke = ctx.keysExp || [], pcs = [], gi = 0;
        while (gi + 1 < gt.length && gt[gi + 1] <= o.t) gi++;
        for (var q = Math.max(0, gi - 2); q <= Math.min(gt.length - 1, gi + 1); q++) {
          if (ex[q] !== undefined && ex[q] !== null) pcs.push(pcOf(ex[q]));
          (ke[q] || []).forEach(function (m) { pcs.push(pcOf(m)); });
        }
        (ctx.lnotes || []).forEach(function (l) { if (l.t <= o.t + 0.1 && l.t >= o.t - 1.5) l.pcs.forEach(function (c) { pcs.push(c); }); });
        return pcs.indexOf(pcx) < 0;
      });
    }
    if (ctx.orn && ctx.gridTimes && ctx.gridTimes.length && abs.length) abs = PN.ornMic(abs, ctx);
    var mt = { count: abs.length, over: over }, ts = abs.map(function (o) { return o.t; }), dbs = abs.map(function (o) { return o.db; });
    if (ctx.mode === 'drop' || ctx.mode === 'even' || ctx.mode === 'timing') mt.db = D.spread90(dbs);
    if (ctx.mode === 'even') mt.cv = D.cv(ts);
    if (ctx.gridTimes && ctx.gridTimes.length) {
      var g = D.matchGrid(ts, ctx.gridTimes, ctx.tol || Math.min(0.2, 0.45 * (ctx.gridStep || 0.5)));
      // 阶段 7 第 2e 批 E59 (R2B 必改 2): a rolled chord (data-roll) is only checked to be there — under the pedal the top notes of the
      // roll are often not heard and the onset left is the low one, early by the roll's width: not in the mean / the largest deviation
      var rollSet = {}; ((ctx.orn && ctx.orn.roll) || []).forEach(function (ri) { rollSet[ri] = 1; });
      var ad = g.dev.filter(function (x, k) { return !rollSet[g.pairs[k][0]]; }).map(Math.abs), st = D.stats(ad);
      mt.dev = st.mean; mt._devN = ad.length; mt.maxdev = ad.length ? Math.max.apply(null, ad) : 0; mt.missing = g.missing; mt.extra = g.extra;
      mt._dev = g.dev; mt._pairs = g.pairs; mt.found = ctx.gridTimes.length ? (ctx.gridTimes.length - g.missing) / ctx.gridTimes.length : null;
      mt.missrun = D.missRun(ctx.gridTimes.length, g.pairs);
      mt.tail = D.tailCount(ts, g.pairs, ctx.gridTimes, ctx.tol || Math.min(0.2, 0.45 * (ctx.gridStep || 0.5)), ctx.orn);
      if (ctx.mode === 'even') mt.cv = D.cvGrid(ts, g.pairs);
      if (ctx.orn && ctx.orn.free && ctx.orn.free.length) PN.ornFills(mt, ts, ctx.orn);
      if (ctx.swing) D.swingInto(mt, g.pairs, ts, ctx.swing.triples);      // E35
    }
    if (ctx.mode === 'dyn') {      // data-dir="down" (渐弱): each note softer than the one before; step is then that drop
      var steps = []; for (var i = 1; i < dbs.length; i++) steps.push(ctx.dir === 'down' ? dbs[i - 1] - dbs[i] : dbs[i] - dbs[i - 1]);
      mt.step = steps.length ? Math.min.apply(null, steps) : 0; mt._steps = steps;
    }
    if (ctx.mode === 'pitch' || (ctx.expectNotes && ctx.expectNotes.length && ctx.mode !== 'drop')) {
      var exp = ctx.expectNotes || [], hits = 0, cents = [], pjHits = 0, unclear = 0, wrongN = 0;
      if (ctx.mode === 'pitch' && ctx.octOk && exp.length && !mt._pairs) {      // E172: an octave off as a whole
        var sh0 = D.octFit(abs.map(function (o) { var p0 = D.pitchAt(xs, sr, o.rt); return p0 ? p0.near : -1; }), exp);
        if (sh0) { exp = exp.map(function (e) { return typeof e === 'number' ? e + sh0 : e; }); mt.octShift = sh0; }
      }
      // 7g E85: pitch mode (the notes in the order written, no beat grid) — a pitch far below the written notes is looked at again
      // (D.pitchAtSub: the keys of a legato line overlapping); the other modes as before
      var subR = null;
      if (ctx.mode === 'pitch') { var ev0 = exp.filter(function (e) { return typeof e === 'number' && isFinite(e); }); if (ev0.length) subR = [Math.min.apply(null, ev0) - 2, Math.max.apply(null, ev0) + 2]; }
      var ps = [];
      abs.forEach(function (o, i) { ps.push(subR ? D.pitchAtSub(xs, sr, o.rt, subR[0], subR[1], i && o.rt - abs[i - 1].rt < 1.5 ? ps[i - 1] : null) : D.pitchAt(xs, sr, o.rt)); });
      var pairs2 = [];
      if (mt._pairs) pairs2 = mt._pairs;                       // aligned by the beat grid
      else pairs2 = D.align(ps.map(function (p) { return p ? p.near : -1; }), exp);   // aligned by pitch sequence
      pairs2.forEach(function (pr) {
        var p = ps[pr[1]], e = exp[pr[0]];
        // inside a fill window a fill note may sound with the written one: the microphone does not judge the pitch there
        if (ctx.orn && ctx.gridTimes && PN.ornInFree(ctx.orn, ctx.gridTimes[pr[0]])) { hits++; return; }
        if (ctx.together && ctx.together[pr[0]]) {      // both hands together: present and in time is all the microphone can tell …
          var tp = ctx.togetherPcs && ctx.togetherPcs[pr[0]];      // … unless the hands' notes are known (data-lexpect): then the pitch class
          if (tp && p && p.conf > 0.5 && tp.indexOf(((p.near % 12) + 12) % 12) < 0) { wrongN++; return; }
          hits++; return;
        }
        if (e === undefined || e === null) return;
        // the onset was heard but no pitch came out of it (a low note under the pedal, 40–130 ms after its attack): not a wrong note —
        // counted as "没听清" (真采样核对 B3: perr counted it as wrong)
        if (!p) { hits++; unclear++; return; }
        // below C3 the microphone often hears a piano note an octave off (the second partial is louder): judged by pitch class
        // there (a wrong key is still caught; an octave slip is not) — 第 28–30 课左手 G2–B2、F2–B2 (W9)
        var pcHere = ctx.pcOnly || e < 48;
        var dm = p.midi - e; if (pcHere) dm -= 12 * Math.round(dm / 12);
        if (p.near === e || (pcHere && (((p.near - e) % 12) + 12) % 12 === 0)) { hits++; pjHits++; } else wrongN++;
        cents.push(Math.abs(dm * 100));
      });
      if (exp.length) {
        mt.hit = hits / exp.length; mt.cents = cents.length ? D.stats(cents).mean : null; mt._pitches = ps;
        // err = wrong + missing + extra notes, counted together (sight-reading: a stop shows up as missing / extra notes)
        mt.err = (exp.length - hits) + (mt.extra || 0);
        // perr = among the notes judged by pitch (not the * / together ones), how many are wrong or missing (阶段 3 第二轮审稿:
        // with many * chords, hit>=0.9 let 2 of 8 bass notes go wrong)
        var pjN = exp.filter(function (e, i) { return !(ctx.together && ctx.together[i]) && e !== undefined && e !== null; }).length;
        mt.perr = Math.max(0, pjN - pjHits - unclear); mt.unclear = unclear;
        // pwrong = among the notes that WERE heard and are judged by pitch (both hands together with data-lexpect: by pitch class),
        // how many came out with a wrong name; a note not heard at all is not counted (that is found / missrun). With found it lets
        // the microphone miss an onset without letting a wrong note through (x5 ⑤: a forgotten ♯ / ♭, the raised 7th of a minor scale)
        mt.pwrong = wrongN;
      }
    }
    if (ctx.watch && ctx.watch.length) {      // data-watch: the watched notes alone (PN.watchNotes); pairs by beat grid, by pitch, or in order
      var wp = mt._pairs || pairs2 || abs.map(function (o, k) { return [k, k]; });
      var wn = PN.watchNotes(wp, ctx.watch, function (k) { return abs[k] ? abs[k].db : null; }, function (k) { return abs[k].t; }, PN.watchNominal(ctx.gridTimes, ts, ctx.mode === 'even'), ctx.watchSkip || 0);
      mt.wdb = wn.lvl; mt.wdev = wn.dt; mt.wbias = wn.bias === null ? null : Math.abs(wn.bias); mt._wbiasSigned = wn.bias; mt._watch = wn.rows; mt._wskip = wn.skipped;
    }
    // accent ("一重两轻" made measurable): bar by bar, how much louder the beat-1 note is than the other on-beat notes of the
    // SAME bar (dB), averaged over the bars that have both — so a phrase-ending long note (a bar with only beat 1) does not count
    if (ctx.gridBeat && mt._pairs && mt._pairs.length) { var ac = PN.barAccent(mt._pairs, ctx.gridBeat, ctx.gridBar, function (k) { return abs[k] ? abs[k].db : null; }); if (ac !== null) mt.accent = ac; }
    if (abs.length >= 2) {      // legato / non-legato: does the sound stop between notes? (meant for ♩ or shorter values)
      var dips = (ctx.mode === 'even' || ctx.mode === 'timing' ? D.dipsRel : D.dips)(xs, sr, abs.map(function (o) { return o.rt; }));
      var lv = []; for (var u = 0; u + 441 < xs.length; u += 441) lv.push(D.rmsDb(xs, u, u + 441));
      lv.sort(function (a, b) { return a - b; });
      var floorDb = lv.length ? lv[Math.floor(lv.length * 0.1)] : -90;
      var gaps = dips.map(function (d) { return d.drop >= 25 || d.min <= floorDb + 10; });
      mt.gap = gaps.filter(Boolean).length / gaps.length;
      mt.leg = 1 - mt.gap; mt._dips = dips.map(function (d) { return Math.round(d.drop); });
    }
    if (ctx.mode === 'even' && ts.length > 8) {     // tempo drift: compare mean IOI of first and last quarter
      var iv = []; for (var j = 1; j < ts.length; j++) iv.push(ts[j] - ts[j - 1]);
      var q = Math.max(2, Math.floor(iv.length / 4)), a1 = D.stats(iv.slice(0, q)).mean, a2 = D.stats(iv.slice(-q)).mean;
      mt.tempo = Math.abs(a2 - a1) / a1 * 100;
    }
    if (ctx.longNotes && ctx.longNotes.length && mt._pairs) {      // were the long notes held for their whole value?
      var held = 0, cnt = 0, usedK = {};
      mt._pairs.forEach(function (q) { usedK[q[1]] = 1; });
      ctx.longNotes.forEach(function (ln) {
        var pr = mt._pairs.filter(function (q) { return q[0] === ln.i; })[0]; if (!pr) return;
        var o = abs[pr[1]], need = (ln.need || 0.85) * ln.dur;
        // an extra note struck inside the long note (a short note bumped while the whole note sounds): its own quick decay was
        // taken for the long note's release, so one slip counted twice — as an extra note AND as a long note not held. The extra
        // note is counted (extra / err); this long note is not judged (阶段 4 核对 C 建议 j, 第 15 课 L 遍)
        if (abs.some(function (a2, k) { return !usedK[k] && a2.t > o.t + 0.15 && a2.t < o.t + need; })) return;
        cnt++;
        var rel = D.releaseAfter(xs, sr, o.rt, o.rt + ln.dur + 0.3);
        if (rel - o.rt >= need) held++;
      });
      mt.hold = cnt ? held / cnt : null;
    }
    mt._onsets = abs;
    return mt;
  };
  /* time (s, recording clock) when a sounding note was released: the first fast fall (≥ 12 dB within 100 ms) after t+0.15 s */
  D.releaseAfter = function (x, sr, t, tEnd) {
    var w = Math.round(0.010 * sr), a = Math.round((t + 0.15) * sr), b = Math.min(x.length - w, Math.round(tEnd * sr)), lv = [];
    for (var u = a; u < b; u += w) lv.push(D.rmsDb(x, u, u + w));
    for (var i = 0; i + 10 < lv.length; i++) if (lv[i] - lv[i + 10] >= 12) return (a + i * w) / sr;
    return tEnd;
  };

  // ================================================================ .pn-rec widget
  // bar-by-bar accent: pairs = [[expectedIndex, playedIndex]], beat / bar of every expected note, level(playedIndex) in dB
  PN.barAccent = function (pairs, gridBeat, gridBar, level) {
    if (!gridBar) return null;
    var bars = {};
    pairs.forEach(function (q) {
      var b = gridBeat[q[0]], bar = gridBar[q[0]], v = level(q[1]);
      if (b === undefined || b < 0 || bar === undefined || v === null || v === undefined || !isFinite(v)) return;
      var B = bars[bar] || (bars[bar] = { one: null, rest: [] });
      if (b === 0) B.one = v; else B.rest.push(v);
    });
    var diffs = [];
    Object.keys(bars).forEach(function (k) { var B = bars[k]; if (B.one !== null && B.rest.length) diffs.push(B.one - B.rest.reduce(function (a, x) { return a + x; }, 0) / B.rest.length); });
    return diffs.length ? diffs.reduce(function (a, x) { return a + x; }, 0) / diffs.length : null;
  };
  /* 阶段 7 第 2e 批 E58 (R2B 必改 1): 6/8, 12/8 — the first eighth of the bar against the mean of the eighths that are not beat heads (6/8:
     2 3 5 6), and acc4: the first eighth against the other beat heads (6/8: the 4th) — "4 不比 1 响" is acc4 >= 0. gridEighth = the eighth
     of the bar of every expected note (-1 = not on an eighth). -> {accent, acc4} (dB; null when no bar has both) */
  PN.barAccentC = function (pairs, gridEighth, gridBar, level) {
    var bars = {};
    pairs.forEach(function (q) {
      var e = gridEighth[q[0]], bar = gridBar[q[0]], v = level(q[1]);
      if (e === undefined || e < 0 || bar === undefined || v === null || v === undefined || !isFinite(v)) return;
      var B = bars[bar] || (bars[bar] = { one: null, rest: [], heads: [] });
      if (e === 0) B.one = v; else if (e % 3) B.rest.push(v); else B.heads.push(v);
    });
    var mean = function (a) { return a.reduce(function (x, y) { return x + y; }, 0) / a.length; }, d1 = [], d4 = [];
    Object.keys(bars).forEach(function (k) { var B = bars[k]; if (B.one === null) return; if (B.rest.length) d1.push(B.one - mean(B.rest)); if (B.heads.length) d4.push(B.one - mean(B.heads)); });
    return { accent: d1.length ? mean(d1) : null, acc4: d4.length ? mean(d4) : null };
  };
  function eighthsOf(pn, beatDur, perBar) {      // E58: the eighth of the bar of every pattern note in a compound meter (-1 = between eighths)
    var e8 = beatDur / 3;
    return pn.map(function (q) { var e = q.t / e8; return Math.abs(e - Math.round(e)) < 0.04 ? Math.round(e) % (3 * perBar) : -1; });
  }
  /* data-watch="4 13": watched notes (1-based numbers of the expected notes, e.g. the thumb-under and cross-over notes of a
     scale). The spread metrics (db, vel) leave out the most deviant note of the take, so ONE accented crossing passes them;
     these look at the watched notes alone. pairs = [[expectedIndex, playedIndex]]; level(playedIndex) in the metric's own
     units (dB or velocity); timeOf(playedIndex) in seconds; nominal(i) = how long the interval INTO expected note i should be
     (seconds), or null when it cannot be known. Per watched note: lvl = its level minus the mean of its two neighbours
     (expected notes i-1 and i+1, when they were played); dt = (interval from note i-1 to note i) - nominal (ms): a hitch
     before the crossing shows up as a longer interval. Result: {rows, lvl, low, dt: max |dt|}; a watched note that was not
     played makes them null (the take fails that row). 阶段 7 第 5 批 E97 (R2 第 59、60、64 课合手真采样): lvl is the LOUDER side
     only — the largest amount a watched note stands out above its neighbours (0 when none does): the book's standard is that the
     crossings are “不重一下”, and with both hands the microphone hears a watched note SOFTER now and then (the other hand covering
     it), which failed takes played right; how much softer (low) is listed in the result, not judged. Before E97 lvl was max |lvl|. */
  PN.watchNotes = function (pairs, watch, level, timeOf, nominal, skip) {
    var at = {}; (pairs || []).forEach(function (q) { at[q[0]] = q[1]; });
    function lv(j) { if (at[j] === undefined) return null; var v = level(at[j]); return (typeof v === 'number' && isFinite(v)) ? v : null; }
    var rows = (watch || []).map(function (i) {
      if (at[i] === undefined) return { i: i, missing: true, lvl: null, dt: null };
      var L = lv(i), nb = [lv(i - 1), lv(i + 1)].filter(function (v) { return v !== null; });
      var lvl = (L !== null && nb.length) ? L - nb.reduce(function (a, b) { return a + b; }, 0) / nb.length : null;
      var dt = null, want = at[i - 1] !== undefined ? nominal(i) : null;
      if (want !== null && want !== undefined) dt = (timeOf(at[i]) - timeOf(at[i - 1]) - want) * 1000;
      return { i: i, k: at[i], lvl: lvl, dt: dt };
    });
    // skip (data-mic-thresh with found below 1, microphone only): up to that many unheard watched notes are left out instead of
    // failing the take; at least one watched note must have been heard
    var nMiss = rows.filter(function (r) { return r.missing; }).length, skipped = nMiss > 0 && nMiss <= (skip || 0) && nMiss < rows.length ? nMiss : 0;
    var bad = !rows.length || (nMiss > 0 && !skipped);
    function mx(k) {
      if (bad) return null;
      var v = rows.filter(function (r) { return !r.missing && typeof r[k] === 'number'; }).map(function (r) { return Math.abs(r[k]); });
      return v.length ? Math.max.apply(null, v) : null;
    }
    // bias = the mean SIGNED interval error of the watched notes (ms): a dotted rhythm rounded towards a triplet makes every watched
    // sixteenth early by the same amount, while random jitter averages out (wbias, 阶段 4 R2B; wdev is the largest single error)
    var dts = rows.filter(function (r) { return !r.missing && typeof r.dt === 'number'; }).map(function (r) { return r.dt; });
    var bias = (bad || !dts.length) ? null : dts.reduce(function (a, b) { return a + b; }, 0) / dts.length;
    var lvs = bad ? null : rows.filter(function (r) { return !r.missing && typeof r.lvl === 'number'; }).map(function (r) { return r.lvl; });
    var up = lvs && lvs.length ? Math.max(0, Math.max.apply(null, lvs)) : null, low = lvs && lvs.length ? Math.max(0, -Math.min.apply(null, lvs)) : null;
    return { rows: rows, lvl: up, low: low, dt: mx('dt'), bias: bias, skipped: skipped };
  };
  /* nominal interval into expected note i: from the beat grid, or (no grid, data-mode="even") the median interval of the take */
  PN.watchNominal = function (gridTimes, ts, even) {
    if (gridTimes && gridTimes.length) return function (i) { return i > 0 && i < gridTimes.length ? gridTimes[i] - gridTimes[i - 1] : null; };
    if (!even || !ts || ts.length < 3) return function () { return null; };
    var iv = []; for (var k = 1; k < ts.length; k++) iv.push(ts[k] - ts[k - 1]);
    iv.sort(function (a, b) { return a - b; }); var med = iv[Math.floor(iv.length / 2)];
    return function (i) { return i > 0 ? med : null; };
  };
  var VEL_PER_DB = 2.5;      // MIDI: a microphone level standard in dB becomes this many velocity values (to calibrate on the FP-18)
  // 7z (NP-5): the routes without a microphone (answers checked against a phone recording) are off. 7z2: their words still speak of
  // a phone video — change them (to the book's microphone, no video) before turning this on
  var NO_MIC_ROUTES = false;
  // 7z (NP-5): what a data-need="midi" test says without MIDI (pn-input, pn-assess: PN.NEED_MIDI_TXT)
  var NEED_MIDI_TXT = PN.NEED_MIDI_TXT = '这一项要连 MIDI 才能测；没连 MIDI 的，这一项不做，不挡着往下学。';
  var MODE_NAME = { drop: '落键均匀测试', even: '均匀度测试', timing: '节奏测验', dyn: '力度阶梯测试', pitch: '音高测试', free: '录一段，马上回放', echo: '听后拍回', cards: '节奏卡测验', qa: '书问你答', improv: '即兴核对', perform: '自由演奏分析' };
  function parseNotes(s) {      // "C4 *E4 G4": a leading * marks a note struck together with the other hand (see together below)
    return (s || '').split(/\s+/).filter(Boolean).map(function (n) { try { return MT.midi(n.replace(/^\*/, '').replace('♯', '#').replace('♭', 'b')); } catch (e) { return null; } });
  }
  function parseTogether(s) { return (s || '').split(/\s+/).filter(Boolean).map(function (n) { return n.charAt(0) === '*'; }); }
  /* 题组 (阶段 6 第五批; 第 55、56 课 ★, x6): pn-rec data-mode="set". The bank is written inside the analyzer, one child a question:
       <div class="pn-rec" data-mode="set" data-n="8" data-pass="…" data-bpm="72" data-thresh="…" data-intro-style="ballad">
         <div class="pn-q" data-intro-key="G" data-intro-prog="I V" data-pattern="…" data-expect="…">G 大调 · 第 7 条</div> …
       </div>
     Every question is an analyzer of its own (timing mode): the set's data-* are the defaults (bpm, meter, thresholds, data-intro-*,
     data-split …), the question's own data-* replace them; its text is the prompt. A question without data-bars records as long as its
     data-pattern (whole bars). data-n questions are drawn without repeats (default all) and kept for the day: a reload shows the same.
     data-self="2": that many of them are 回放自查 questions (7z: was 录像自查), drawn among those marked data-selfcheck="1" (may be either) or "only" (never
     measured); such a question plays the band intro only, then the metronome is silent and nothing is measured — it records for the
     length of its pattern, and its row gets "✓ 这一题对 / ✗ 不对" (data-self-text: what the prompt adds, default "回放自查").
     One take a question (no re-take inside a set); the whole set is ONE attempt (data-pass / data-part / data-mark / data-retest-only
     as usual): passed when every measured question passed and every self-check question was marked ✓. A measured row may be flipped
     after listening back (改判, as on one analyzer); a flip or a self-check mark after the set was recorded overrides that attempt.
     "疼痛，停下" stops the set (a pain attempt, as on one analyzer). No data-cover in a set. 第 6 批之后 E100
     (第 61 课): data-tempos="64" — slower practice tempos for the whole set, chosen before its first question; at one of them every
     question is played at it and the set is practice (not recorded, a practice mark), as on one analyzer. */
  var SET_ONLY = { 'data-dev': 1, 'data-mode': 1, 'data-n': 1, 'data-self': 1, 'data-self-text': 1, 'data-pass': 1, 'data-mark': 1, 'data-part': 1, 'data-retest': 1,
    'data-retest-only': 1, 'data-retest-parts': 1, 'data-label': 1, 'data-tempos': 1, 'data-review-tempos': 1, 'data-review-only': 1, 'data-cover': 1, 'data-selfcheck': 1, 'data-pn-init': 1 };
  function patBars(pat, meter) {      // whole bars of a pattern (rests included)
    var mi = PN.meterInfo(meter), tot = 0;
    (pat || '').replace(/\|/g, ' ').split(/\s+/).filter(Boolean).forEach(function (tok) { var v = patLen(tok.charAt(0) === 'r' ? tok.slice(1) : tok); if (v > 0) tot += v; });
    return Math.max(1, Math.ceil(tot / (mi.beats * 16 * mi.beatNote) - 1e-6));
  }
  PN._patBars = patBars;
  function initRecSet(box) {
    var passId = box.getAttribute('data-pass') || '', part = box.getAttribute('data-part') || null, mark = box.getAttribute('data-mark') || '';
    var retestOnly = box.hasAttribute('data-retest-only'), isExam = /^exam-/.test(passId), setDevOn = box.getAttribute('data-dev') === 'set';
    var bank = [].slice.call(box.querySelectorAll('.pn-q')).map(function (q, i) {
      var a = {}; [].forEach.call(q.attributes, function (x) { if (x.name.indexOf('data-') === 0 && x.name !== 'data-selfcheck' && x.name !== 'data-tag') a[x.name] = x.value; });
      return { i: i, a: a, text: (q.textContent || '').replace(/\s+/g, ' ').trim() || '第 ' + (i + 1) + ' 题', sc: q.getAttribute('data-selfcheck') || '', tag: q.getAttribute('data-tag') || '' };
    });
    var base = {}; [].forEach.call(box.attributes, function (x) { if (x.name.indexOf('data-') === 0 && !SET_ONLY[x.name]) base[x.name] = x.value; });
    var N = Math.max(1, Math.min(bank.length, Math.round(+(box.getAttribute('data-n') || bank.length)) || bank.length));
    var K = Math.max(0, Math.min(N, Math.round(+(box.getAttribute('data-self') || 0)) || 0)), selfText = box.getAttribute('data-self-text') || '回放自查';      // 7z (NP-4): was 录像自查
    var meter = base['data-meter'] || '4/4', bs = PN.beatSym(meter), bpm0 = +(base['data-bpm'] || 72);
    /* 7n E180 (第 74 课 ★ 的复习速度表 80 88 88 96 96): data-review-tempos — on a review day of the passed set (its data-pass) every question
       is played at that review's tempo, the k-th review at the k-th (as one analyzer); data-review-only (E55) — the set is recorded only
       on that item's review days, other days it is practice */
    var revTempos = (box.getAttribute('data-review-tempos') || '').split(/[\s,]+/).filter(Boolean).map(Number).filter(function (x) { return x > 0; });
    var revBpm = (function () {
      if (!passId || !PN.records || !revTempos.length) return null;
      var st = PN.records.state(passId);
      if (!(st.state === 'passed' && st.due && st.due <= PN.records.today(new Date()))) return null;
      return revTempos[Math.min(st.reviewsOk || 0, revTempos.length - 1)];
    })(), offBpm = revBpm || bpm0;      // today's tempo for the record
    var reviewOnly = box.hasAttribute('data-review-only') && !!passId && !!(PN.records && PN.records.reviewOnlyWhy);
    var setTempos = (box.getAttribute('data-tempos') || '').split(/[\s,]+/).filter(Boolean).map(Number).filter(function (x) { return x > 0 && x !== offBpm; }), setBpm = null;      // E100
    var iBars = base['data-intro-style'] || base['data-intro-prog'] || bank.some(function (b) { return b.a['data-intro-style'] || b.a['data-intro-prog']; }) ? Math.max(1, Math.round(+(base['data-intro-bars'] || 2))) : 0;
    // 阶段 7 第 2d 批 (W21): today's draw is kept under a key of this set itself — its pass id, or else the page and the set (the id of the
    // figure / element around it, else its place among the page's sets); it was the first data-mark, and sets sharing it overwrote each
    // other. A draw kept under the old key today is moved over.
    var SETS = [].filter.call(document.querySelectorAll('.pn-rec'), function (x) { return x.getAttribute('data-mode') === 'set'; });
    var anc = box.id ? box : (box.parentElement && box.parentElement.closest ? box.parentElement.closest('[id]') : null), ancSets = anc ? SETS.filter(function (x) { return anc.contains(x); }) : [];
    var setTag = anc && anc.id ? anc.id + (ancSets.length > 1 ? '-' + ancSets.indexOf(box) : '') : 's' + SETS.indexOf(box);
    var pageF = (String(location.pathname || '').split('/').pop() || 'page').replace(/\.html?$/, '');
    var OLDKEY = 'pn-recset-' + (passId || (mark ? 'mark-' + mark.split(/\s+/)[0] : 'p' + [].indexOf.call(document.querySelectorAll('.pn-rec'), box))) + (part ? '-' + part : '') + '-v1';
    /* 7q E192 (第 71、72、74 课): a retest copy (data-retest-only) draws its own questions of the day under “-rt” — it shared the ★'s
       draw, so opening the retest copy showed the ★'s questions before the ★ was played. What has been drawn (HKEY, E68) is still kept
       once for the item, so neither copy draws a question the other has shown; when a new round starts (E68 / E99 ②), the questions the
       other copy shows today count as drawn in it (kept by question, sv.h). A set with no such twin on its page draws as before */
    var SKEY = passId ? OLDKEY.replace(/-v1$/, (retestOnly ? '-rt' : '') + '-v1') : 'pn-recset-' + pageF + '-' + setTag + (part ? '-' + part : '') + '-v2';
    var twin = !!passId && SETS.some(function (x) { return x !== box && x.getAttribute('data-pass') === passId && (x.getAttribute('data-part') || null) === part; });
    function today() { return PN.records && PN.records.today ? PN.records.today(new Date()) : new Date().toISOString().slice(0, 10); }
    function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function draw1(okQ) {      // okQ (E68): the questions it may draw from (default: all)
      var pick = [], used = {}, pool = okQ ? bank.filter(function (b) { return okQ[b.i]; }) : bank;
      shuffle(pool.filter(function (b) { return b.sc === '1' || b.sc === 'only'; })).slice(0, K).forEach(function (b) { pick.push({ i: b.i, self: 1 }); used[b.i] = 1; });
      shuffle(pool.filter(function (b) { return b.sc !== 'only' && !used[b.i]; })).slice(0, N - pick.length).forEach(function (b) { pick.push({ i: b.i, self: 0 }); });
      return shuffle(pick);
    }
    /* 阶段 7 第 2b 批 E50 (W19, 第 55 课 24 题抽 6): data-draw="④>=1 *<=2" with each question's data-tag="④" — TAG>=n at least n of the
       drawn questions with that tag, TAG<=n at most n, *<=n at most n of any one tag (questions without a tag are free). The draw is made
       again (up to 500 times) until it keeps to them; if it never can, the one breaking the fewest. No data-draw: as before */
    var dRules = (box.getAttribute('data-draw') || '').split(/\s+/).filter(Boolean).map(function (tk) { var m = /^(.+?)(>=|<=)(\d+)$/.exec(tk); return m ? { tag: m[1], op: m[2], n: +m[3] } : null; }).filter(Boolean);
    function drawBad(pick) {
      var cnt = {}, bad = 0; pick.forEach(function (q) { var t = bank[q.i].tag; if (t) cnt[t] = (cnt[t] || 0) + 1; });
      dRules.forEach(function (r) {
        (r.tag === '*' ? Object.keys(cnt) : [r.tag]).forEach(function (t) { var c = cnt[t] || 0; if (r.op === '<=' ? c > r.n : c < r.n) bad += r.op === '<=' ? c - r.n : r.n - c; });
      });
      return bad;
    }
    function draw(okQ) {
      if (!dRules.length) return draw1(okQ);
      var best = null, bb = 1e9;
      for (var t = 0; t < 500; t++) { var p = draw1(okQ), b = drawBad(p); if (b < bb) { best = p; bb = b; } if (!b) break; }
      return best;
    }
    box._drawTest = function () { return draw(); };      // tests
    /* 阶段 7 第 2e 批 E68 (大纲阶段 7 "每一道都是没见过的题"): a measured set (data-pass) remembers on this device which questions it has
       drawn (under its own key, by the question's text and data-*), and draws from the ones not drawn yet; when those are not enough
       for one draw (N questions, K of them self-check), the record starts again from the whole bank — "这一组题都做过一遍了，从头再抽"
       under the results that day. Practice sets (no data-pass) draw as before and record nothing. */
    var HKEY = (passId ? OLDKEY : SKEY).replace(/^pn-recset-/, 'pn-recset-seen-');
    function qid(b) { var h = 0x811c9dc5, str = JSON.stringify(b.a) + '|' + b.text; for (var c = 0; c < str.length; c++) { h ^= str.charCodeAt(c); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); }
    function otherToday() {      // 7q E192: what the twin (★ ↔ retest copy) shows today, as question ids — a new round starts with them
      var sn = {}; if (!twin) return sn;
      try { var sv = JSON.parse(localStorage.getItem(retestOnly ? OLDKEY : OLDKEY.replace(/-v1$/, '-rt-v1')) || 'null'); if (sv && sv.d === today() && sv.h) sv.h.forEach(function (h) { sn[h] = 1; }); } catch (e) { }
      return sn;
    }
    function poolOf(sn) {      // 7q E192: the questions outside sn, if they are enough for one draw
      var okQ = {}, nOk = 0, nOkSelf = 0;
      bank.forEach(function (b) { if (sn[qid(b)]) return; okQ[b.i] = 1; if (b.sc !== 'only') nOk++; if (b.sc === '1' || b.sc === 'only') nOkSelf++; });
      return Object.keys(okQ).length >= N && nOkSelf >= K && nOk + Math.min(K, nOkSelf) >= N ? okQ : null;
    }
    function drawPref(sn) {      // 7q E192: too few questions outside sn for one draw — all of them, the rest from sn (as few as it can)
      function inSn(b) { return !!sn[qid(b)]; }
      function ord(arr) { return shuffle(arr.filter(function (b) { return !inSn(b); })).concat(shuffle(arr.filter(inSn))); }
      function one() {
        var pick = [], used = {};
        ord(bank.filter(function (b) { return b.sc === '1' || b.sc === 'only'; })).slice(0, K).forEach(function (b) { pick.push({ i: b.i, self: 1 }); used[b.i] = 1; });
        ord(bank.filter(function (b) { return b.sc !== 'only' && !used[b.i]; })).slice(0, N - pick.length).forEach(function (b) { pick.push({ i: b.i, self: 0 }); });
        return shuffle(pick);
      }
      var best = null, bb = 1e9;
      for (var t = 0; t < (dRules.length ? 500 : 1); t++) { var p = one(), b = drawBad(p); if (b < bb) { best = p; bb = b; } if (!b) break; }
      return best;
    }
    function drawRound(sn) {      // 7q E192: a new round's draw — outside the twin's questions of today as far as the bank allows (keeping to data-draw)
      if (!Object.keys(sn).length) return draw(null);      // no twin, or it has drawn nothing today: as before
      var okS = poolOf(sn), q = okS ? draw(okS) : null;
      if (!q || (dRules.length && drawBad(q) > 0)) { var q3 = drawPref(sn); if (!q || drawBad(q3) < drawBad(q)) q = q3; }
      return q;
    }
    function drawNew() {
      if (!passId) return { q: draw() };
      var seen = {}; try { seen = JSON.parse(localStorage.getItem(HKEY) || '{}').s || {}; } catch (e) { seen = {}; }
      var okQ = poolOf(seen), fresh = !!okQ, reset = !fresh && Object.keys(seen).length > 0;
      if (!fresh) seen = otherToday();
      var q = fresh ? draw(okQ) : drawRound(seen);
      // 第 5 批 E99 ② (R2: data-draw="*<=1" broken near the end of a round — once only 4 different keys): when the questions not drawn
      // yet cannot keep to data-draw, the new round starts now — drawn from the whole bank, keeping to it
      if (fresh && dRules.length && drawBad(q) > 0 && Object.keys(okQ).length < bank.length) { var sn2 = otherToday(), q2 = drawRound(sn2); if (drawBad(q2) < drawBad(q)) { q = q2; seen = sn2; reset = 'rules'; } }
      q.forEach(function (x) { seen[qid(bank[x.i])] = 1; });
      try { localStorage.setItem(HKEY, JSON.stringify({ s: seen })); } catch (e) { }
      return { q: q, reset: reset };
    }
    box._drawNewTest = drawNew;      // tests
    var qs = null, drawReset = false;
    function kept(k) { try { var sv = JSON.parse(localStorage.getItem(k) || 'null'); if (sv && sv.d === today() && sv.q && sv.q.length && sv.q.every(function (x) { return bank[x.i]; })) { drawReset = sv.reset === 'rules' ? 'rules' : !!sv.reset; return sv.q; } return null; } catch (e) { return null; } }
    qs = kept(SKEY);
    if (!qs && !passId && SKEY !== OLDKEY && (qs = kept(OLDKEY))) { try { localStorage.setItem(SKEY, JSON.stringify({ d: today(), q: qs })); localStorage.removeItem(OLDKEY); } catch (e) { } }      // moved over (the first set to read it)
    if (!qs) {
      var dn = drawNew(), sv0; qs = dn.q; drawReset = dn.reset || false; sv0 = drawReset ? { d: today(), q: qs, reset: drawReset === 'rules' ? 'rules' : 1 } : { d: today(), q: qs };
      if (twin) sv0.h = qs.map(function (x) { return qid(bank[x.i]); });      // 7q E192
      try { localStorage.setItem(SKEY, JSON.stringify(sv0)); } catch (e) { }
    }
    var nSelf = qs.filter(function (q) { return q.self; }).length, rows, cur, recorded, ts, finished, pained, notRec, qb, broke, brokeMidi;
    box.classList.add('pn-w'); box.innerHTML = '';
    var setHead = el('div', 'pn-head', ''), headTxt = function () { return '▶ 录音分析器 · ' + (box.getAttribute('data-label') || '题组') + '（' + qs.length + ' 题' + (nSelf ? '，其中 ' + nSelf + ' 题' + selfText : '') + '，' + bs + '=' + (setBpm || offBpm) + (setBpm ? '，练习' : revBpm ? '，复习速度' : '') + (iBars ? '，每题先放 ' + iBars + ' 小节乐队' : '') + '）'; };
    setHead.textContent = headTxt(); box.appendChild(setHead);
    if (setTempos.length) {      // E100: the practice tempos, before the first question is played
      var tRow = el('div', 'pn-row pn-limits'); tRow.appendChild(el('span', 'pn-note', '速度：'));
      setTempos.concat([offBpm]).sort(function (x, y) { return x - y; }).forEach(function (v) {
        var b = el('button', 'pn-btn' + (v === offBpm ? ' on' : ''), bs + '=' + v + (v === offBpm ? (revBpm ? '（今天的复习速度）' : passId ? '（过关速度）' : '（默认速度）') : '（练习）'));
        b.onclick = function () {
          if (b.disabled || (rows && rows.some(function (r) { return r.state !== 'todo' && r.state !== 'now'; }))) return;      // chosen before the set is under way
          if (qb && qb.querySelector('.pn-btn.big.rec')) return;      // not while the first question records
          setBpm = v === offBpm ? null : v; [].forEach.call(tRow.querySelectorAll('button'), function (x) { x.classList.remove('on'); }); b.classList.add('on');
          setHead.textContent = headTxt(); if (rows && rows[cur] && rows[cur].state === 'now') showQ();
        };
        tRow.appendChild(b);
      });
      box.appendChild(tRow);
    }
    function tLock(on) { if (tRow) [].forEach.call(tRow.querySelectorAll('button'), function (x) { x.disabled = !!on; }); }      // E100: from “● 开始” of the first question
    if (revBpm) box.appendChild(el('div', 'pn-note', '今天是这一项的复习：每一题照复习速度 ' + bs + '=' + revBpm + ' 弹（复习速度表 ' + revTempos.join(' ') + '，过关时是 ' + bs + '=' + bpm0 + '）。'));      // E180
    box.appendChild(el('div', 'pn-note', '这一组 ' + qs.length + ' 题算一遍：一题一题弹，每题只弹一次；' + (nSelf ? '测的题都合格、' + selfText + '的题都点了 ✓' : '每一题都合格') + '，这一遍才算合格。今天刷新页面，还是这几题。'));
    var lat = PN.latency();
    if (lat === null) {
      box.appendChild(el('div', 'pn-warn', '这台设备还没校准延迟：没校准时测出的节奏偏差会偏大，所以这里的结果先不记进练习记录（连着 MIDI 弹的除外）。先在下面做一次校准（1 分钟）。'));
      var cal = el('div', 'pn-calib'); box.appendChild(cal); if (PN.initAll) setTimeout(function () { PN.initAll(box); }, 0);
    } else box.appendChild(el('div', 'pn-note', '本机延迟（已校准）：' + Math.round(lat * 1000) + ' 毫秒，会自动扣除。'));
    box.appendChild(el('div', 'pn-note', '测的题只在心里数拍，不出声、不唱（人声会被当成多弹的音）。提示：用琴自己的喇叭出声（不要插耳机），iPad 放在谱架上同一个位置；书会关掉浏览器的自动增益。'));
    if (base['data-cexpect'] || bank.some(function (b) { return b.a['data-cexpect']; })) {      // 阶段 6 E12; E187; 7q E191b: a dim / aug triad in any question
      var daS = [base['data-cexpect']].concat(bank.map(function (b) { return b.a['data-cexpect']; })).some(function (cx) {
        if (cx === 'chart') { var cc = PN.chartChords ? PN.chartChords(base['data-chart'] || undefined) : null; return !!(cc && dimAugIn(cc.list.join(' '))); }
        return dimAugIn(cx);
      });
      var lxS = lexNote(bank.map(function (b) { var a = {}; Object.keys(base).forEach(function (k) { a[k] = base[k]; }); Object.keys(b.a).forEach(function (k) { a[k] = b.a[k]; }); return a; }));      // E215
      box.appendChild(el('div', 'pn-note', chordNote(base['data-timing'] === 'free', /(^|\s)9(\s|$)/.test(base['data-cneed'] || ''), daS, lxS) + (K ? '自查的题连 MIDI 时也按先后判和弦。' : '')));
    }
    var cold = el('div', 'pn-note'); box.appendChild(cold);
    var qHead = el('div', 'pn-big sm'), qNote = el('div', 'pn-note'), host = el('div');
    box.appendChild(qHead); box.appendChild(qNote); box.appendChild(host);
    var nav = el('div', 'pn-row'), bNext = el('button', 'pn-btn', '下一题 →'), bEnd = el('button', 'pn-btn sm', '结束这一组（记为没合格）'), bAgain = el('button', 'pn-btn', '↻ 从第 1 题重来');
    var bPain = passId ? el('button', 'pn-btn', isExam ? '疼痛，停下（不记成绩）' : '疼痛，停下（不算没过）') : null;
    nav.appendChild(bNext); nav.appendChild(bEnd); if (bPain) nav.appendChild(bPain); nav.appendChild(bAgain); box.appendChild(nav);
    var table = el('div', 'pn-res'); box.appendChild(table);
    var pHost = el('div', 'pn-pbs'); box.appendChild(pHost);      // 7z3 ②: a question's playback (its buttons in the table)
    function setPlay(k, src) { pHost.innerHTML = ''; pHost.appendChild(el('div', 'pn-note', '第 ' + (k + 1) + ' 题的回放：')); var p = player(pHost, src, { label: '▶ 回放这一遍', plan: rows[k] && rows[k].plan }); p.play(); }
    function playCap(cap) { playCapBuf(cap); }
    function failText(res) {
      var f = (res.rows || []).filter(function (r) { return !r.ok; }).map(function (r) { return (LABEL[r.k] || r.k) + ' ' + (r.v === null ? '—' : fmt(r.k, r.v)) + '（标准 ' + r.t.op.replace('<=', '≤').replace('>=', '≥') + ' ' + fmtT(r.k, r.t.v) + '）'; });
      if (!f.length && res.metrics && typeof res.metrics.missing === 'number') f.push('漏掉 ' + res.metrics.missing + ' 个、多出来 ' + (res.metrics.extra || 0) + ' 个音');
      return f.join('；');
    }
    function complete() { return rows.every(function (r) { return r.state === 'done' || r.state === 'practice' || (r.state === 'self' && r.ok !== null); }); }
    /* 阶段 7 第 2e 批 E61 (R2B 建议 1、R1B 存疑 3): data-dev="set" — the mean deviation over all the notes of the measured questions
       (each question is judged without it); the threshold is the questions' own dev (weighted by their notes) */
    function setDevNow() {
      var n = 0, sum = 0, thw = 0; rows.forEach(function (r) { if (r.state === 'done' && r.setDev && r.setDev.n) { n += r.setDev.n; sum += r.setDev.sum; thw += r.setDev.th * r.setDev.n; } });
      return n ? { mean: sum / n, th: thw / n, n: n, ok: sum / n <= thw / n + 1e-9 } : null;
    }
    function overall() { var sd = setDevOn ? setDevNow() : null; return rows.every(function (r) { return r.ok === true; }) && (!sd || sd.ok); }
    function whyNot() {      // '' = this set goes into the pass record (as notRecorded() of one analyzer)
      if (!passId || !PN.records) return 'none';
      if (reviewOnly) { var rw = PN.records.reviewOnlyWhy(passId); if (rw) return '复习短题：' + rw + '，这一组只算练习，不记进过关记录。'; }      // E180 (E55)
      if (setBpm) return '这一组用的是练习速度（' + bs + '=' + setBpm + '），只算练习，不记进过关记录。';      // E100
      if (rows.some(function (r) { return r.state === 'practice'; })) return '麦克风用不了：这一组只跟着乐队练了，没有记进练习记录。';      // E52
      if (PN.latency() === null && rows.some(function (r) { return r.state === 'done' && !r.midi; })) return '这一组没有记进练习记录（还没校准延迟）。';
      return '';
    }
    /* 7w E228: a question interrupted (the page hidden, the sound stopped by the system): the set is one take — it stops and counts
       neither way, as a take that did not count (E211's sv mark; practice when the set would not have been recorded anyway) */
    function brokeSet(midi) {
      if (finished) return;
      // 7z3: a question's MIDI gone (PN.midi.watch) — the set counts neither way and nothing is recorded, no mark (the cold start stays)
      if (midi) { brokeMidi = true; broke = true; finished = true; recorded = null; notRec = 'broke'; return; }
      notRec = whyNot();
      if (notRec === '') { PN.records.markPractice(passId, part, retestOnly, false, true); notRec = 'broke'; }
      else if (notRec !== 'none' && PN.records && PN.records.markPractice) PN.records.markPractice(passId, part, retestOnly);
      if (mark && PN.records && PN.records.markList) PN.records.markList(mark);
      broke = true; finished = true; recorded = null;
    }
    function settle(force) {
      if (pained || broke) return;
      if (recorded !== null) {      // already recorded: a flip / a self-check mark afterwards changes that attempt
        var o2 = overall();
        if (o2 !== recorded) { if (ts !== null && PN.records) PN.records.override(passId, o2, ts); recorded = o2; }
        return;
      }
      if (!force && !complete()) return;
      var ok = !force && overall(); notRec = whyNot();
      if (notRec === '') {
        PN.records.attempt(passId, ok, { set: rows.length, right: rows.filter(function (r) { return r.ok === true; }).length, self: nSelf, bpm: offBpm },
          { part: part, retest: retestOnly, warms: mark, src: nSelf ? 'self' : 'auto' });
        var last = PN.records.get(passId).attempts.filter(function (x) { return !x.practice; }).pop(); ts = last ? last.ts : null;
      } else {
        if (notRec !== 'none' && PN.records && PN.records.markPractice) PN.records.markPractice(passId, part, retestOnly);
        if (mark && PN.records && PN.records.markList) PN.records.markList(mark);
      }
      recorded = ok; finished = true;
    }
    function paint() {
      var r0 = rows[cur], doneNow = r0 && (r0.state === 'done' || r0.state === 'self' || r0.state === 'practice');
      bNext.style.display = !finished && doneNow && cur + 1 < rows.length ? '' : 'none';
      bEnd.style.display = !finished && rows.some(function (r) { return r.state === 'done' && r.ok === false; }) ? '' : 'none';
      if (bPain) bPain.style.display = finished ? 'none' : '';
      bAgain.style.display = finished ? '' : 'none';
      table.innerHTML = '';
      if (pained) {
        table.appendChild(el('div', 'pn-verdict', '已停下：' + (isExam ? '这一项今天不再记录成绩，改天再考，不算没过。' : '今天这一项不算冷启动、也不算复习，不算没过；改天再测。')));
        table.appendChild(el('div', 'pn-note', '按第 1 课的疼痛规则处理（表 1.1）：疼的地方第二天还疼，这项技术先停 2–3 天。'));
        return;
      }
      if (broke && brokeMidi) {      // 7z3; 7z4: a question with no microphone and no MIDI note (nomidi)
        var stS = rows.map(function (r) { return r.state; }), kM = stS.indexOf('midi'), nmS = kM < 0;
        table.appendChild(el('div', 'pn-verdict', nmS ? '这一组不算数：没有收到 MIDI 的音' : '这一组不算数：MIDI 断开了'));
        table.appendChild(el('div', 'pn-note', nmS ? '第 ' + (stS.indexOf('nomidi') + 1) + ' 题没有收到 MIDI 的音（麦克风也用不了），没法判：这一组不算，不记合格也不记没合格。先在开课准备的“MIDI 自检”里弹几个音，看书收不收得到，再点“↻ 从第 1 题重来”。'
          : '第 ' + (kM + 1) + ' 题 MIDI 在测的途中断开了：这一组不算，不记合格也不记没合格。接好以后，点“↻ 从第 1 题重来”。'));
      }
      else if (broke) {      // E228
        table.appendChild(el('div', 'pn-verdict', '这一组不算数'));
        table.appendChild(el('div', 'pn-note', '第 ' + (rows.map(function (r) { return r.state; }).indexOf('broke') + 1) + ' 题' + PN.BREAK_TXT.replace('不记合格或没合格。', '这一组不记合格或没合格。') +
          (notRec === 'broke' ? '冷启动、复习那天：先回放，决定点不点“✗ 自评没合格”，再弹。' : '') + '要测，点“↻ 从第 1 题重来”。' + PN.BREAK_TIP));
      }
      else if ((finished || complete()) && rows.some(function (r) { return r.state === 'practice'; })) table.appendChild(el('div', 'pn-verdict', '这一组只跟着乐队练了（麦克风用不了，不判）'));      // E52
      else if (finished || complete()) { var okA = recorded !== null ? recorded : overall(); table.appendChild(el('div', 'pn-verdict ' + (okA ? 'pass' : 'fail'), okA ? '这一组合格' : '这一组没有合格')); }
      else if (rows.some(function (r) { return r.state === 'done' && r.ok === false; })) table.appendChild(el('div', 'pn-note', '这一组已经不能合格了：可以接着弹完剩下的题当练习，也可以点“结束这一组”。'));
      else if (rows.every(function (r) { return r.state === 'done' || r.state === 'self'; })) table.appendChild(el('div', 'pn-note', '还有 ' + rows.filter(function (r) { return r.state === 'self' && r.ok === null; }).length + ' 题要自查：回放这一遍听，然后点 ✓ 或 ✗。'));
      var tb = el('table'); tb.appendChild(el('tr', '', '<th>题</th><th>题目</th><th>结果</th><th></th>'));
      rows.forEach(function (r, k) {
        var tr = el('tr'), c3 = el('td'), c4 = el('td');
        tr.appendChild(el('td', '', String(k + 1)));
        // 阶段 7 第 2d 批 (W21): a question not reached yet is not shown (data-prep: the prompt only when its turn comes)
        var c2 = el('td'); c2.textContent = (r.state === 'todo' || (r.state === 'now' && r.hid)) && !finished ? '第 ' + (k + 1) + ' 题' : r.b.text + (r.q.self ? '（' + selfText + '）' : '') + (r.prep ? '（准备 ' + r.prep.s + ' 秒' + (r.prep.auto ? '，到点自动开始' : '') + '）' : ''); tr.appendChild(c2);
        if (r.state === 'todo') c3.textContent = finished ? '没弹' : '还没弹';
        else if (r.state === 'now') c3.textContent = '正在弹';
        else if (r.state === 'practice') c3.textContent = '只练（麦克风用不了，不判）';      // E52
        else if (r.state === 'broke') c3.textContent = '中途被打断了（不算）';      // E228
        else if (r.state === 'midi') c3.textContent = 'MIDI 断开了（不算）';      // 7z3
        else if (r.state === 'nomidi') c3.textContent = '没有收到 MIDI 的音（不算）';      // 7z4
        else if (r.state === 'self') {
          c3.innerHTML = (r.mark === null || r.mark === undefined ? selfText + '：回放这一遍听，再点右边' : (r.mark ? '<span class="pass">✓ 自查：对</span>' : '<span class="fail">✗ 自查：不对</span>')) +
            (r.cok === null || r.cok === undefined ? '' : '；和弦（MIDI）' + (r.cok ? '<span class="pass">' + (r.cerr ? '错 ' + r.cerr + ' 处，在允许以内' : '都对') + '</span>' : '<span class="fail">✗ 错 ' + r.cerr + ' 处</span>'));
          [[true, '✓ 这一题对'], [false, '✗ 不对']].forEach(function (p) {
            var b = el('button', 'pn-btn sm' + (r.mark === p[0] ? ' on' : ''), p[1]);
            b.onclick = function () { r.mark = p[0]; r.ok = p[0] && r.cok !== false; settle(); paint(); }; c4.appendChild(b);
          });
        } else {
          c3.innerHTML = (r.ok ? '<span class="pass">✓ 合格</span>' : '<span class="fail">✗ 没有合格</span>') + (r.flip ? '（改判，自查）' : '');
          if (!r.ok && !r.flip && r.why) { var w = el('span', 'pn-note'); w.textContent = '：' + r.why; c3.appendChild(w); }
          var bf = el('button', 'pn-btn sm', r.flip ? '撤销改判' : (r.ok ? '改判为没合格' : '改判为合格'));
          bf.onclick = function () { r.flip = !r.flip; r.ok = r.flip ? !r.auto : r.auto; settle(); paint(); }; c4.appendChild(bf);
        }
        if (r.midiTake && r.midiTake.on && r.midiTake.on.length) {      // 7q E195: with MIDI, the keys played back; the microphone's own as well when it has sound
          var bm = el('button', 'pn-btn sm', '▶ 回放'); bm.onclick = function () { setPlay(k, { midi: r.midiTake }); }; c4.appendChild(bm);      // 7z3 ②: in the player below the table
          if (capHasSound(r.cap)) { var bq = el('button', 'pn-btn sm', '▶ 麦克风录音'); bq.onclick = function () { setPlay(k, { cap: r.cap }); }; c4.appendChild(bq); }
        } else if (capLen(r.cap)) { var bp = el('button', 'pn-btn sm', '▶ 回放'); bp.onclick = function () { setPlay(k, { cap: r.cap }); }; c4.appendChild(bp); }
        tr.appendChild(c3); tr.appendChild(c4); tb.appendChild(tr);
      });
      table.appendChild(tb);
      if (setDevOn) { var sdv = setDevNow(); if (sdv) table.appendChild(el('div', 'pn-note', '整组的平均偏差（测的题合起来 ' + sdv.n + ' 个音）：' + Math.round(sdv.mean) + ' 毫秒，标准 ≤ ' + Math.round(sdv.th) + ' 毫秒 ' + (sdv.ok ? '✓' : '✗') + (complete() ? '' : '（还没做完，最后按全部的题算）'))); }
      if (finished) {
        if (notRec === '') table.appendChild(el('div', 'pn-note', '已记入练习记录（' + (recorded ? '合格' : '没合格') + '）。回放核对后觉得哪一题判错了，可以在表里改判（会标为自查）。'));
        else if (notRec !== 'none' && notRec !== 'broke') table.appendChild(el('div', 'pn-note', notRec));
      }
      if (drawReset) table.appendChild(el('div', 'pn-note', twin ? (drawReset === 'rules' ? '没抽过的题凑不齐这一组规定的搭配（正式件、复测件一起算），从头再抽。' : '这一组题都抽过一遍了（正式件、复测件一起算），从头再抽。') :
        drawReset === 'rules' ? '没做过的题凑不齐这一组规定的搭配，从头再抽。' : '这一组题都做过一遍了，从头再抽。'));      // E68, E99 ②; 7q E192: a twin counts the other copy's draws
    }
    function took(res) {      // one question's take is over (the question's analyzer calls this)
      var r = rows[cur]; if (!r || finished) return;
      r.cap = res.cap || null; r.midiTake = res.midi || null; r.plan = res.plan || null; r.prep = qb && qb._prepUsed !== null && qb._prepUsed !== undefined ? { s: qb._prepUsed, auto: qb._prepAuto } : null;
      if (res.broke) { var bm = res.broke === 'midi' || res.broke === 'nomidi'; r.state = bm ? res.broke : 'broke'; r.ok = null; brokeSet(bm); paint(); return; }      // E228; 7z3; 7z4: nomidi
      if (res.nomic) { r.state = 'practice'; r.ok = null; }      // E52: no microphone, only played along
      else if (res.self) { r.state = 'self'; r.ok = null; r.mark = null; r.cok = res.chords ? res.chords.ok : null; r.cerr = res.chords ? res.chords.err : null; }
      else { r.state = 'done'; r.ok = r.auto = !!res.ok; r.midi = !!(res.metrics && res.metrics.midi); r.why = r.ok ? '' : failText(res); r.setDev = res.setDev || null; }
      settle(); paint();
    }
    function showQ() {
      var r = rows[cur]; r.state = 'now'; host.innerHTML = '';
      qHead.textContent = '第 ' + (cur + 1) + ' / ' + rows.length + ' 题：' + r.b.text;
      qNote.textContent = r.q.self ? '这一题' + selfText + '：只放乐队引子，接着节拍器停下，不测时间；弹完回放这一遍听，在下面的表里点 ✓ 或 ✗。' : '';
      var a = {}; Object.keys(base).forEach(function (k) { a[k] = base[k]; }); Object.keys(r.b.a).forEach(function (k) { a[k] = r.b.a[k]; });
      a['data-mode'] = r.b.a['data-mode'] || 'timing';
      if (setBpm && a['data-bpm'] !== 'chart') a['data-bpm'] = String(setBpm);      // E100: a practice tempo for every question
      else if (revBpm && a['data-bpm'] !== 'chart') a['data-bpm'] = String(revBpm);      // E180: today's review tempo for every question
      if (!r.b.a['data-bars'] && a['data-pattern'] && (r.b.a['data-pattern'] || !base['data-bars'])) a['data-bars'] = String(patBars(a['data-pattern'], a['data-meter'] || '4/4'));
      qb = el('div', 'pn-rec'); Object.keys(a).forEach(function (k) { qb.setAttribute(k, a[k]); }); qb.setAttribute('data-pn-init', '1');
      qb._inSet = { self: !!r.q.self, setDev: setDevOn }; qb._onTake = took;
      host.appendChild(qb); initRec(qb);
      if (tRow && cur === 0) { var go0 = qb.querySelector('.pn-btn.big'); if (go0) go0.addEventListener('click', function () { tLock(true); }); }      // E100
      if (+(a['data-prep'] || 0) > 0) {      // E22: data-prep — the question shows when its countdown starts: after “下一题” at once, the first one with “● 开始”
        var qTxt = qHead.textContent, rP = r; r.hid = true; qb._onPrep = function () { qHead.textContent = qTxt; if (rP.hid) { rP.hid = false; paint(); } };      // 2d: the table too
        if (cur > 0 && qb._beginPrep) qb._beginPrep();
        else qHead.textContent = '第 ' + (cur + 1) + ' / ' + rows.length + ' 题：点“● 开始”看题目（看到以后准备 ' + (+a['data-prep']) + ' 秒）';
      }
      paint();
    }
    function begin() {
      rows = qs.map(function (q) { return { q: q, b: bank[q.i], state: 'todo', ok: null, auto: null, flip: false, why: '', cap: null, midi: false, mark: null, cok: null, cerr: null }; });
      cur = 0; recorded = null; ts = null; finished = false; pained = false; notRec = ''; broke = false; brokeMidi = false; pHost.innerHTML = '';
      cold.textContent = PN.records && passId ? PN.records.coldNote(passId, part) || '' : '';
      cold.style.display = cold.textContent ? '' : 'none';
      tLock(false); showQ();
    }
    bNext.onclick = function () { if (finished || cur + 1 >= rows.length) return; if (qb && qb._abort) qb._abort(); cur++; showQ(); };
    bEnd.onclick = function () { if (finished) return; if (qb && qb._abort) qb._abort(); settle(true); finished = true; host.innerHTML = ''; qHead.textContent = ''; qNote.textContent = ''; paint(); };
    bAgain.onclick = function () { begin(); };
    if (bPain) bPain.onclick = function () {
      if (finished) return;
      if (qb && qb._abort) qb._abort();
      if (PN.records) PN.records.attempt(passId, false, null, { pain: true, part: part, retest: retestOnly, warms: mark });
      pained = true; finished = true; host.innerHTML = ''; qHead.textContent = ''; qNote.textContent = ''; paint();
    };
    box._set = { rows: function () { return rows; }, qs: qs, cur: function () { return cur; }, took: took, qb: function () { return qb; }, recorded: function () { return recorded; } };   // tests
    if (!bank.length) { box.appendChild(el('div', 'pn-warn', '题组里没有题（写成 <div class="pn-q" …>题目</div>）。')); return; }
    begin();
  }
  function initRec(box) {
    var mode = box.getAttribute('data-mode') || 'free';
    if (mode === 'set') return initRecSet(box);
    var inSet = box._inSet || null, selfTake = !!(inSet && inSet.self);      // 题组: one question of a set (no head, no notes, one take)
    // 阶段 7 第 2 批 E24: data-bpm="chart" / data-bars="chart" — the tempo / bars of the chart this analyzer goes with (data-chart);
    // with data-cexpect="chart" and no data-bpm / data-bars written, the same (when the chart has them: a generated one, data-bpm)
    var cxChart = (box.getAttribute('data-cexpect') || '').trim() === 'chart';
    var bpmChart = box.getAttribute('data-bpm') === 'chart' || (cxChart && !box.hasAttribute('data-bpm')), barsChart = box.getAttribute('data-bars') === 'chart' || (cxChart && !box.hasAttribute('data-bars'));
    var bpm = box.getAttribute('data-bpm') === 'chart' ? 80 : +(box.getAttribute('data-bpm') || 72), meter = box.getAttribute('data-meter') || '4/4';
    /* 7m E148 (N2): data-cexpect="ask" — the learner writes the chords of their own score here; data-cexpect="harm:ID" — the chords the
       reharm box ID handed in (E147, after its 交卷); data-bpm="ask" — the tempo marked on the score. Kept on this device; locked
       once a take has been recorded with them (“清空，换一份” to write another: the takes before stay, and each record has what was
       written — cx the chords, abpm the tempo) */
    var cexA = (box.getAttribute('data-cexpect') || '').trim(), askC = cexA === 'ask', harmC = /^harm:/.test(cexA) ? cexA.slice(5).trim() : null, askB = box.getAttribute('data-bpm') === 'ask';
    var AKEY = 'pn-rec-ask-' + (box.getAttribute('data-pass') || '') + '-' + (box.getAttribute('data-part') || '') + '-' + (location.pathname.split('/').pop() || 'p') + '-' + [].indexOf.call(document.querySelectorAll('.pn-rec'), box) + '-v1';
    // E238: data-ask-key="NAME" — where what is filled in is kept, for an analyzer a page script builds on the spot (x7 ② A: its place
    // among the page's analyzers changes with what else is built that day)
    if (box.getAttribute('data-ask-key')) AKEY = 'pn-rec-ask-' + box.getAttribute('data-ask-key') + '-' + (location.pathname.split('/').pop() || 'p') + '-v1';
    var ask = (function () { try { return JSON.parse(localStorage.getItem(AKEY) || 'null') || {}; } catch (e) { return {}; } })();
    function askSave() { try { localStorage.setItem(AKEY, JSON.stringify(ask)); } catch (e) { } }
    var paintAsk = null;      // the panel (below)
    if (askB) bpm = ask.bpm > 0 ? ask.bpm : 72;
    function harmCx() { var ha = harmC && PN.harmAnswer ? PN.harmAnswer(harmC) : null; return ha ? '| ' + ha.bars.map(function (row) { return row.map(function (c) { return c[0]; }).join(' '); }).join(' | ') + ' |' : null; }
    /* 7r E184 (第 72 课“弹自己写的重配”大纲要旋律错音 0): with data-cexpect="harm:ID", on MIDI the melody handed in with the chords is
       compared, as E131: the take's top line (the highest key at or above data-split of each strike, keys within 50 ms), each melody
       note in order looked for from just over half a beat before its time to just under half a beat after, by note name (any octave);
       keys added (fills) cost nothing, a note not found is missing, or wrong when another key was struck there. mel = found ÷ notes —
       judged where data-midi-thresh has mel>=…; the microphone does not compare it */
    function harmMelCheck(evs) {
      var ha = harmC && PN.harmAnswer ? PN.harmAnswer(harmC) : null;
      if (!ha || !ha.melody || !ha.melody.length || !plan || plan.from === undefined || !evs || !evs.length) return null;
      var bd = 60 / bpm, sp = lSplit || 60, cl = [];
      evs.slice().sort(function (a, b) { return a.t - b.t; }).forEach(function (e) { var g = cl[cl.length - 1]; if (g && e.t - g.t <= 0.05) g.k.push(e.note); else cl.push({ t: e.t, k: [e.note] }); });
      var tops = cl.map(function (g) { var rh = g.k.filter(function (m) { return m >= sp; }); return rh.length ? { t: g.t, m: Math.max.apply(null, rh) } : null; }).filter(Boolean);
      var used = {}, hit = 0, miss = [], wrong = [];
      ha.melody.forEach(function (n, k) {
        var T = plan.from + n.b * bd, lo = T - 0.55 * bd, hi = T + 0.45 * bd, found = -1, other = -1;
        for (var i = 0; i < tops.length; i++) { if (used[i] || tops[i].t < lo) continue; if (tops[i].t > hi) break; if ((((tops[i].m - n.m) % 12) + 12) % 12 === 0) { found = i; break; } if (other < 0) other = i; }
        if (found >= 0) { used[found] = 1; hit++; } else if (other >= 0) wrong.push(k + 1); else miss.push(k + 1);
      });
      return { rate: hit / ha.melody.length, hit: hit, n: ha.melody.length, miss: miss, wrong: wrong };
    }
    var askBars = mode === 'perform' && box.getAttribute('data-bars') === 'ask';      // 7s E216
    /* 7x E238 (E148 的补充; 第 47、58 课 ★ 弹唱、x6 ⑩⑪、x7 ② A: a whole song from the learner's own score, its length not known to the
       book): data-bars="cells" with data-cexpect="ask" — the cells of the chords filled in are the bars, one cell a bar (“| C | Am F | G |”
       = 3 bars): the take is as long as that, and every bar's chords are judged (MIDI); a stop or a wrong chord anywhere in the song counts */
    var barsCells = askC && box.getAttribute('data-bars') === 'cells';
    function cellsOf(cx) { var t = String(cx || ''); return t.indexOf('|') < 0 ? 0 : t.split('|').map(function (x) { return x.trim(); }).filter(Boolean).length; }
    var sub = +(box.getAttribute('data-sub') || 1), bars = barsChart || askBars || barsCells ? 16 : +(box.getAttribute('data-bars') || 4);
    if (barsCells && cellsOf(ask.cx)) bars = cellsOf(ask.cx);
    var countIn = box.getAttribute('data-countin') === '0' ? 0 : 1, nDrops = +(box.getAttribute('data-n') || (mode === 'dyn' ? 5 : 10));
    // 第 6 批 E34 (data-mode="perform"): the take is as long as the playing — "■ 停止" ends it (data-bars: a fixed length instead), at most
    // data-max minutes (default 10); data-metro="countin": the count-in only, then the metronome is silent; data-form="V8 C8 V8 C8" with
    // the intro and outro bars the learner fills in before the take = the sections (主歌 V, 副歌 C) for chorus
    var perfBars = mode === 'perform' && box.hasAttribute('data-bars') && !barsChart && !askBars, perfOff = mode === 'perform' && box.getAttribute('data-metro') === 'countin';
    var perfForm = mode === 'perform' ? (box.getAttribute('data-form') || '').trim() : '', perfIntro = null, perfOutro = null;
    var perfMelS = mode === 'perform' ? (box.getAttribute('data-mel') || '').trim() : '';      // 第 6 批之后 E131: the melody (MIDI) from a score
    // 乐队引子 (阶段 6 第四批，第 56 课 ★ “跟着 2 小节伴奏，在第 3 小节弹出这一条”): data-intro-style (pn-band 的风格), data-intro-key,
    // data-intro-prog (one chord a bar), data-intro-bars (default 2) — the band plays those bars as the count-in (the measuring
    // metronome ticks along), then only the metronome: the analysis starts after the intro, the band's own sound is not analysed
    // 7g E141 (阶段 8 的布鲁斯、五声音阶即兴：“先放 2 小节乐队当预备拍”): the improvisation check (data-mode="improv") too
    var intro = null;
    if ((box.getAttribute('data-intro-style') || box.getAttribute('data-intro-prog')) && (mode === 'timing' || mode === 'even' || mode === 'improv'))
      intro = { style: box.getAttribute('data-intro-style') || 'pop8', key: box.getAttribute('data-intro-key') || 'C', prog: box.getAttribute('data-intro-prog') || 'I', bars: Math.max(1, Math.round(+(box.getAttribute('data-intro-bars') || 2))) };
    var th = parseThresh(box.getAttribute('data-thresh') || ({ drop: 'db<=3', even: 'cv<=0.15 db<=4', timing: 'dev<=60', dyn: 'step>=3', pitch: 'hit>=0.8' }[mode] || ''));
    var expect = parseNotes(box.getAttribute('data-expect')), together = parseTogether(box.getAttribute('data-expect'));
    var pattern = box.getAttribute('data-pattern') || '';
    // 7n E35: data-swing="1" (or "8": 摇摆八分) / "16" (摇摆十六分) — the pattern's grid is 2:1 (patternNotes; dev, maxdev on it), the
    // swung pairs give swingin / swingmed / swingn; on the microphone fewer than 90 % of the pairs measured: the take does not count
    var swA = (box.getAttribute('data-swing') || '').trim(), swingOn = swA === '16' ? 16 : (swA === '1' || swA === '8') ? 8 : 0;
    var passId = box.getAttribute('data-pass') || '';
    var cexpS = (box.getAttribute('data-cexpect') || '').trim(), ckeyS = box.getAttribute('data-key') || '', cFree = box.getAttribute('data-timing') === 'free';      // 阶段 6 E12 (below)
    var cNeed9 = /(^|\s)9(\s|$)/.test(box.getAttribute('data-cneed') || '');      // 7o E187
    var cPush = box.getAttribute('data-push') === '1';      // 第 5 批 E84b (below, chordsOf)
    // 阶段 7 第 2 批 E43: data-chart="ID" (or data-key="chart:ID"): the chord chart with that id — a page with several draw charts.
    // Its key for data-key="chart" (data-chart alone: the same), its chords for data-cexpect="chart" (E24)
    var chartId = box.getAttribute('data-chart') || '';
    if (/^chart:/.test(ckeyS)) { chartId = chartId || ckeyS.slice(6); ckeyS = 'chart'; }
    if ((chartId || cexpS === 'chart') && !ckeyS) ckeyS = 'chart';
    var chartOn = !!(chartId || cexpS === 'chart');      // goes with a chart (by id, or the page's draw / generated chart)
    function chartKeyOf() { return PN.chartKey ? PN.chartKey(chartId || undefined) : null; }
    function chartBoxOf() { return chartOn && PN.chartEl ? PN.chartEl(chartId || undefined) : null; }
    var silent = (box.getAttribute('data-silent') || '').split(':').map(Number);
    var hands2 = box.getAttribute('data-hands') === '2';   // both hands sound together (a chord of notes on most beats)
    /* data-midi-only="1" (阶段 7 第 2 批 E48; 第 58 课《送别》完整版边弹边唱): measured only with MIDI connected (the voice would be
       taken for notes on the microphone). Without MIDI "● 开始" records nothing and records nothing in the pass record: the video by
       the page's caption is the check. No "不出声、不唱", no speaker hint, no latency calibration (MIDI needs none). */
    /* 7z (NP-5: 两头的键): data-need="midi" — a test only MIDI can judge. Without MIDI the box says so (NEED_MIDI_TXT), “● 开始” cannot be
       pressed and nothing is recorded (no fail: the item does not hold the learner back); once MIDI is connected it measures as usual
       (the microphone is not used). Its pass row says “要连 MIDI 才测” while MIDI is not connected (pn-records) */
    var needMidi = box.getAttribute('data-need') === 'midi' && !inSet;
    var midiOnly = (box.getAttribute('data-midi-only') === '1' || needMidi) && !inSet;
    function midiOk() { return !!(PN.midi && PN.midi.connected && PN.midi.trusted() !== false); }
    var cluster1 = box.getAttribute('data-cluster') === '1';   // ONE hand plays double stops / chords: merge them on MIDI only (the microphone still checks hold)
    // data-tempos="60 66 72": slower practice tempos; only the official data-bpm counts for the pass record
    var officialBpm = bpm, tempos = (box.getAttribute('data-tempos') || '').split(/[\s,]+/).filter(Boolean).map(Number).filter(function (x) { return x > 0; });
    // data-review-tempos="80 88 88 96 96": the k-th review of a passed piece is measured at the k-th tempo (fluency tempo through reviews)
    var revTempos = (box.getAttribute('data-review-tempos') || '').split(/[\s,]+/).filter(Boolean).map(Number).filter(function (x) { return x > 0; });
    var userTempo = false;
    function reviewBpmToday() {
      if (!passId || !PN.records || !revTempos.length) return null;
      var st = PN.records.state(passId);
      if (!(st.state === 'passed' && st.due && st.due <= PN.records.today(new Date()))) return null;
      return revTempos[Math.min(st.reviewsOk || 0, revTempos.length - 1)];
    }
    function recordTempo() { return reviewBpmToday() || officialBpm; }
    box.classList.add('pn-w');
    box.innerHTML = '';
    var mi = PN.meterInfo(meter);
    var bs = PN.beatSym(meter);      // ♩ / ♪ (3/8) / ♩. (6/8) in every tempo mark of this analyzer
    // 第 6 批之后 E88 (W22): the title's own part (data-label or the mode's name) and the part in brackets the analyzer writes; a new
    // tempo / bar count goes into the bracket only (a label's own "♩=60", "第 1–4 小节" stay as written)
    var descL = box.getAttribute('data-label') || (mode === 'dyn' && box.getAttribute('data-dir') === 'down' ? '力度阶梯测试（渐弱）' : MODE_NAME[mode]);
    // 7z5 ③ (第十五节第 6 条): the recording box (free: recorded, not judged) is “▶ 录音框 · ……”; only the analyzers that judge are 录音分析器
    var HEAD = mode === 'free' ? '▶ 录音框 · ' : '▶ 录音分析器 · ';
    // 7z6 ⑰: a recording box with data-label says no “（录一段，马上回放）” after it (the labels say it themselves: “……：录一遍、马上回放”);
    // one without a label is “▶ 录音框 · 录一段，马上回放” (MODE_NAME)
    var descA = (mode === 'free' ? '' : mode === 'drop' || mode === 'dyn' ? '（连续 ' + nDrops + ' 次）' : (mode === 'echo' ? '（' + bs + '=' + bpm + '，书拍一小节、你拍回一小节）' : (mode === 'cards' ? '（' + bs + '=' + bpm + '，每张：看一小节、预备一小节、弹一小节）' : mode === 'qa' ? '（' + bs + '=' + bpm + '，书弹问句，你在接下来的小节里答）' : mode === 'pitch' && !box.hasAttribute('data-bpm') ? '（不跟节拍器，按先后比音高）' : mode === 'perform' ? '（' + bs + '=' + bpm + '，' + meter + '，' + (perfBars ? bars + ' 小节' : '弹完点“■ 停止”') + (countIn ? '，先数一小节' : '') + (perfOff ? '，之后节拍器不响' : '') + '）' : '（' + bs + '=' + bpm + '，' + meter + '，' + bars + ' 小节' + (intro ? '，先放 ' + intro.bars + ' 小节乐队' : countIn ? '，先数一小节' : '') + '）')));
    var desc = descL + descA;
    if (askB && !(ask.bpm > 0)) { descA = descA.replace(/(♩\.?|♪)=\d+，?/, ''); desc = descL + descA; }      // 7s E222 (R3 建议 14): data-bpm="ask" not filled in — no tempo in the title
    if (barsCells && !cellsOf(ask.cx)) { descA = descA.replace(/\d+ 小节/, '小节数照你填的格数'); desc = descL + descA; }      // E238: not filled in yet
    // 7y E243 (FX3): a self-filled chords analyzer whose label already says its meter (第 58 课、x6: “……（连 MIDI 时用；4/4）”) does not
    // say it again after the label
    if (barsCells && descL.indexOf(meter) >= 0) { descA = descA.replace(meter + '，', ''); desc = descL + descA; }
    function headWith(v) { return HEAD + descL + descA.replace(/(♩\.?|♪)=\d+/, bs + '=' + v).replace(/\d+ 小节/, bars + ' 小节'); }
    var headEl = el('div', 'pn-head', HEAD + desc); box.appendChild(headEl); if (inSet) headEl.style.display = 'none';
    /* 7r E188 (第 69–71 课的抽题框、谱池: 一份只记一遍): data-once="KEY" with data-pass — the first take recorded for that KEY (the drawn
       piece, the chart) on this device is the one; later takes of the same KEY are practice, as the page scripts did themselves */
    var onceKey = (box.getAttribute('data-once') || '').trim(), OKEY = onceKey && passId ? 'pn-once-' + passId + (box.getAttribute('data-part') ? '-' + box.getAttribute('data-part') : '') + '-' + onceKey : null;
    function onceDone() { if (!OKEY) return null; try { return JSON.parse(localStorage.getItem(OKEY) || 'null'); } catch (e) { return null; } }
    var takeSeq = 0, heldMark = null;      // E210
    if (onceDone()) { var od0 = onceDone(), odz = String(od0.d || '').split('-'); box.appendChild(el('div', 'pn-note', '这一份已经测过一遍（' + (odz.length === 3 ? (+odz[1]) + ' 月 ' + (+odz[2]) + ' 日' : '') + '记了' + (od0.ok ? '合格' : '没合格') + '）：一份只记一遍，再弹只算练习。')); }
    if (tempos.length) {
      var trow = el('div', 'pn-row pn-limits'); trow.appendChild(el('span', 'pn-note', '速度：'));
      var list = tempos.concat([officialBpm]).filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
      list.forEach(function (v) {
        var b = el('button', 'pn-btn' + (v === officialBpm ? ' on' : ''), bs + '=' + v + (v === officialBpm ? (passId ? '（过关速度）' : '（默认速度）') : '（练习）'));
        b.onclick = function () { if (rec) return; bpm = v; userTempo = true; [].forEach.call(trow.querySelectorAll('button'), function (x) { x.classList.remove('on'); }); b.classList.add('on'); headEl.textContent = headWith(v); };
        trow.appendChild(b);
      });
      box.appendChild(trow);
    }
    if (perfForm) {      // E34: the learner's own intro and outro, so the bars of the verses and choruses are known
      var prow = el('div', 'pn-row'), mkN = function (lab, v) { var w = el('label', 'pn-chk', lab + ' <input type="number" min="0" max="16" step="1" value="' + v + '" style="width:4em"> 小节'); prow.appendChild(w); return w.querySelector('input'); };
      prow.appendChild(el('span', 'pn-note', '这一题' + perfForm.split(/\s+/).map(function (tk) { return (tk.charAt(0) === 'C' ? '副歌 ' : '主歌 ') + tk.slice(1); }).join('、') + ' 小节；照你的编配表填前奏、尾奏：'));
      perfIntro = mkN('前奏', +(box.getAttribute('data-form-intro') || 4)); perfOutro = mkN('尾奏', +(box.getAttribute('data-form-outro') || 4));
      box.appendChild(prow);
    }
    if ((askC || askB || harmC || askBars) && !inSet) {      // E148: what the learner writes in; E216: the bars
      var askBox = el('div', 'pn-res'); box.appendChild(askBox);
      var askBad = function (t) { return String(t || '').split(/[\s|]+/).filter(Boolean).map(function (x) { return x.replace(/(\*|:)[\d.]+$/, ''); }).filter(function (x) { return !(PN.chordInfo && PN.chordInfo(x)) && !(ckeyS && /^[b♭#♯]?[1-7]/.test(x)); }); };
      var askN = function (t) { return String(t || '').split(/[\s|]+/).filter(Boolean).length; };
      var reInit = function () { box.innerHTML = ''; box.removeAttribute('data-pn-init'); if (PN.initAll) PN.initAll(box.parentNode); };
      paintAsk = function () {
        askBox.innerHTML = '';
        var lk = !!ask.locked;
        if (askC) {
          askBox.appendChild(el('div', 'pn-note', barsCells ? '你谱上的和弦（照你写的谱，从第一小节填到最后一小节：一小节一格，用 | 隔开，例如“| C | Am F | Dm G7 | C |”；反复的照弹的遍数再填一遍。填了几格就测几小节；连 MIDI 时照这些判和弦，哪一小节停了、和弦错了都算）：' :
            mode === 'perform' ? '你谱上的和弦（照弹的顺序从头填到尾，一小节用 | 隔开，例如“| C | Am F | Dm G7 | C |”；反复的照弹的遍数再填一遍。连 MIDI 时按先后对：一个一个和弦照这个顺序核对，快慢不管）：' :      // E238: perform judges the chords by order
            '你谱上的和弦（照你写的谱填，一小节用 | 隔开，例如“| C | Am F | Dm G7 | C |”；连 MIDI 时照这些判和弦）：'));
          if (lk) askBox.appendChild(el('div', 'pn-note', chordSymZh(ask.cx) + '（已经测过，锁住了）'));
          else {
            var ta = document.createElement('textarea'); ta.rows = 2; ta.style.width = '100%'; ta.value = ask.cx || ''; askBox.appendChild(ta);
            var r1 = el('div', 'pn-row'), b1 = el('button', 'pn-btn sm', '确定'), m1 = el('span', 'pn-note', ask.cx ? '已经填了 ' + askN(ask.cx) + ' 个和弦。' : '');
            b1.onclick = function () { var bad = askBad(ta.value); if (!ta.value.trim()) { m1.textContent = '还没有填。'; return; } if (bad.length) { m1.textContent = '认不出：' + bad.join(' ') + '（写成 C、Am、G7、F/A、C♯dim7、C+ 这样）'; return; }
              if (barsCells && !cellsOf(ta.value)) { m1.textContent = '一小节一格，用 | 隔开（例如“| C | Am F | G |”）：填了几格就测几小节。'; return; }      // E238
              ask.cx = ta.value.trim(); askSave();
              if (barsCells) { bars = cellsOf(ask.cx); descA = descA.replace(/小节数照你填的格数/, bars + ' 小节'); headEl.textContent = headWith(bpm); }
              m1.textContent = '好了：' + askN(ask.cx) + ' 个和弦' + (barsCells ? '，' + bars + ' 小节' : '') + '。'; if (cSay) cSay(); };      // 7q E191b: the chord note follows
            r1.appendChild(b1); r1.appendChild(m1); askBox.appendChild(r1);
          }
        }
        if (harmC) { var hc = harmCx(); askBox.appendChild(el('div', 'pn-note', '和弦照上面重配练习器交卷的那一套判' + (hc ? '：' + chordSymZh(hc) : '：先去那里交卷，这里才能测。'))); }
        if (askB) {
          // E238: data-bpm-label — what the tempo box asks for (default 谱上标的速度; 第 58 课 ★: “这一遍的速度（照速度一小节算好的）”)
          var bpmLab = box.getAttribute('data-bpm-label') || '谱上标的速度';
          if (lk) askBox.appendChild(el('div', 'pn-note', bpmLab + '：' + bs + '=' + ask.bpm + '（已经测过，锁住了）'));
          else {
            var r2 = el('div', 'pn-row'), inp = document.createElement('input'), b2 = el('button', 'pn-btn sm', '确定'), m2 = el('span', 'pn-note', ask.bpm ? '' : '先填' + bpmLab + '，节拍器和“速度”一行都照它。');
            inp.type = 'number'; inp.min = 30; inp.max = 240; inp.value = ask.bpm || ''; inp.style.width = '6em';
            r2.appendChild(el('span', 'pn-note', bpmLab + ' ' + bs + '=')); r2.appendChild(inp); r2.appendChild(b2); r2.appendChild(m2); askBox.appendChild(r2);
            b2.onclick = function () { var v = Math.round(+inp.value); if (!(v >= 30 && v <= 240)) { m2.textContent = '写 30–240 之间的数。'; return; } ask.bpm = v; askSave(); reInit(); };
          }
        }
        /* 7s E216 (第 74 课曲目卡): data-bars="ask" (perform) — how many bars the piece has, from the learner's own score: the final chord is
           due on the last bar's beat 1, and coming two beats or more after it is a stop (E130, E139) the sounding notes covered */
        if (askBars) {
          if (lk) askBox.appendChild(el('div', 'pn-note', '这一首一共 ' + ask.bars + ' 小节（已经测过，锁住了）'));
          else {
            var r3 = el('div', 'pn-row'), inp3 = document.createElement('input'), b3 = el('button', 'pn-btn sm', '确定'), m3 = el('span', 'pn-note', ask.bars ? '' : '先填一共几小节：最后一个和弦来晚了，就知道中间停过。');
            inp3.type = 'number'; inp3.min = 2; inp3.max = 999; inp3.value = ask.bars || ''; inp3.style.width = '5em';
            r3.appendChild(el('span', 'pn-note', '这一首一共几小节（从你弹的第一小节数到最后一个和弦那一小节，反复的照弹的遍数算）：')); r3.appendChild(inp3); r3.appendChild(b3); r3.appendChild(m3); askBox.appendChild(r3);
            b3.onclick = function () { var v = Math.round(+inp3.value); if (!(v >= 2 && v <= 999)) { m3.textContent = '写 2–999 之间的数。'; return; } ask.bars = v; askSave(); m3.textContent = '好了：' + v + ' 小节。'; };
          }
        }
        if (lk) { var bc = el('button', 'pn-btn sm', '清空，换一份'); bc.onclick = function () { if (!window.confirm('清空填的东西，换一份？以前测的几遍照旧记着，记录里能看到换过。')) return; ask = {}; askSave(); reInit(); }; askBox.appendChild(bc); }
      };
      paintAsk();
    }
    function askMissing() {      // E148: a take needs what is asked
      if (askC && !ask.cx) return '先在上面填好你谱上的和弦，点“确定”。';
      if (barsCells && !cellsOf(ask.cx)) return '先在上面按小节填好和弦（一小节一格，用 | 隔开），点“确定”。';      // E238
      if (askB && !(ask.bpm > 0)) return '先填好' + (box.getAttribute('data-bpm-label') || '谱上标的速度') + '，点“确定”。';      // E238: data-bpm-label
      if (askBars && !(ask.bars > 0)) return '先填好这一首一共几小节，点“确定”。';      // E216
      if (harmC && !harmCx()) return '先在上面的重配练习器交卷：这里照你交的那一套和弦判。';
      return '';
    }
    if (cexpS && !inSet) {      // 阶段 6 E12
      var cNote = el('div', 'pn-note', ''), cSay = function () {
        var ck = ckeyS === 'chart' ? chartKeyOf() : null, cb0 = chartBoxOf(), none = cb0 && cb0._genNew && !cb0._genHas();      // E24: no chart drawn yet
        var secret = !!(cb0 && cb0._keySecret && cb0._keySecret());      // 第 5 批 E102: a hidden guitar chart's key is not named before 看答案 / 交卷
        var ceD = cexpList(), da = !!(ceD && ceD.list.some(function (x) { return x.info && (x.info.q === 'dim' || x.info.q === 'aug'); }));      // 7q E191b
        var lxA = {}; ['data-lexpect', 'data-midi-thresh', 'data-thresh'].forEach(function (k) { if (box.getAttribute(k) !== null) lxA[k] = box.getAttribute(k); });      // E215
        cNote.textContent = chordNote(cFree, cNeed9, da, lexNote([lxA])) + (ck ? (secret ? '和弦照上面那份吉他谱换算后的和弦判。' : cexpS === 'chart' ? '和弦照上面那份和弦谱判' + (none ? '（出了谱才定调）' : '（' + ck.name + '）') + '。' : '和弦按上面和弦谱“现在弹”的调判：' + ck.name + '。') : ''); };
      cSay(); box.appendChild(cNote); if (ckeyS === 'chart' || cexpS === 'chart') document.addEventListener('pn-chartkey', cSay);
      if (harmC) document.addEventListener('pn-harmdone', function (e) { if (e.detail && e.detail.id === harmC && box.isConnected) { cSay(); if (paintAsk) paintAsk(); } });      // 7q E191b
      if (chartOn) setTimeout(cSay, 0);      // E43: the chart is set up after the analyzers
    }
    function chartSync() {      // E24: the tempo / bars of the chart, before a take (not during one)
      if (!chartOn || rec) return;
      var cb0 = chartBoxOf();
      if (cb0 && cb0._genNew && !cb0._genHas()) {      // E88: no chart drawn yet — its tempo and bars are not known: none written
        var wN = bpmChart && barsChart ? '速度和小节数照出的谱' : bpmChart ? '速度照出的谱' : '小节数照出的谱', aN = descA;
        if (bpmChart) aN = aN.replace(/(♩\.?|♪)=\d+，/, '');
        aN = barsChart && /\d+ 小节/.test(aN) ? aN.replace(/\d+ 小节/, wN) : aN.replace(/）$/, '，' + wN + '）');
        headEl.textContent = '▶ 录音分析器 · ' + descL + aN; return;
      }
      var cc = PN.chartChords ? PN.chartChords(chartId || undefined) : null; if (!cc) return;
      if (bpmChart && cc.bpm) bpm = officialBpm = cc.bpm;
      if (barsChart && cc.nBars) bars = cc.nBars;
      if ((bpmChart && cc.bpm) || (barsChart && cc.nBars)) headEl.textContent = headWith(bpm);
    }
    if (chartOn && (bpmChart || barsChart)) { setTimeout(chartSync, 0); document.addEventListener('pn-chartkey', function () { chartSync(); }); }
    if (revTempos.length) {
      var rb0 = reviewBpmToday();
      box.appendChild(el('div', 'pn-note', rb0 ? '今天这首到期复习：按复习速度 ' + bs + '=' + rb0 + ' 测（复习速度表：' + revTempos.map(function (v, i) { return '第 ' + (i + 1) + ' 次 ' + bs + '=' + v; }).join('，') + '）。没过的话，下次复习还是这个速度。'
        : '过关以后，复习时速度会按 ' + revTempos.map(function (v) { return bs + '=' + v; }).join(' → ') + ' 一次次提上去。'));
    }
    // 阶段 7 第 6 批 E55 (data-review-only): a review's short task writing the same data-pass — recorded only on that item's review days
    var reviewOnly = box.hasAttribute('data-review-only') && !!passId && !!(PN.records && PN.records.reviewOnlyWhy);
    if (reviewOnly) { var rw0 = PN.records.reviewOnlyWhy(passId); box.appendChild(el('div', 'pn-note', '复习短题：' + (rw0 ? rw0 + '，这一遍只算练习，不记进过关记录。' : '今天是这一项的复习日，这一遍记进过关记录，当作这一次复习。'))); }
    var row = el('div', 'pn-row'), bGo = el('button', 'pn-btn big', '● 开始'), meter_ = el('div', 'pn-meter', '<i></i>');
    // stopping because of pain must not count as a fail: exams are retaken another day; a lesson item's cold start / review that
    // day gives no result (阶段 5 R1B: lesson items had no such button, and a stop counted as a failed review — people played on)
    var bPain = null, isExam = /^exam-/.test(passId);
    if (passId) { bPain = el('button', 'pn-btn', isExam ? '疼痛，停下（不记成绩）' : '疼痛，停下（不算没过）'); bPain.style.display = 'none'; }
    var status = el('span', 'pn-note', '');
    row.appendChild(bGo); if (bPain) row.appendChild(bPain); row.appendChild(meter_); row.appendChild(status);
    box.appendChild(row);
    /* 7z3 ③ (协调人 12-30): the recording box with data-bpm (and data-meter): “● 开始” gives a bar of count-in (data-countin="0": none),
       then the metronome goes on while it records (its clicks are in the recording: dragging or not is heard); a tick box turns it off
       (only the count-in then). Without data-bpm nothing sounds, as before. 7z3 ⑦: one recording at most FREE_MAX s (20 minutes;
       a note 2 minutes before, then it stops by itself and plays back as usual) */
    var FREE_MAX = 20 * 60, freeWarned = false, freeMetCb = null;
    if (mode === 'free' && box.hasAttribute('data-bpm') && bpm > 0) {
      var fmRow = el('label', 'pn-note pn-freemet'); freeMetCb = el('input'); freeMetCb.type = 'checkbox'; freeMetCb.checked = true;
      fmRow.appendChild(freeMetCb); fmRow.appendChild(document.createTextNode(' 节拍器（' + PN.beatSym(meter) + '=' + bpm + '，' + meter + '）：' + (countIn ? '先响一小节预备拍，' : '') + '录的时候一直响；不勾就' + (countIn ? '只响预备拍' : '不响')));
      box.appendChild(fmRow);
    }
    function freeMetOn() { return !!freeMetCb; }      // the count-in at least (the tick box: the clicks after it)
    box._freeMax = function (v) { FREE_MAX = v; };      // tests
    var nomicN = el('div', 'pn-note pn-nomic', '麦克风用不了：这一遍只用 MIDI 测（琴声、踏板照常判；没有麦克风录音）。'); nomicN.style.display = 'none'; box.appendChild(nomicN);      // 7z4
    var res = el('div', 'pn-res'); res.style.display = 'none'; box.appendChild(res);
    var timed = mode === 'timing' || mode === 'even' || mode === 'echo' || mode === 'cards' || mode === 'qa' || mode === 'improv';
    var lat = PN.latency();
    if (midiOnly && !needMidi) box.appendChild(el('div', 'pn-note', '这一项只在连 MIDI 时测；没有 MIDI 时照图注自评。'));      // E48; 7z: no video
    else if (needMidi) {      // 7z: data-need="midi" — the note follows MIDI coming and going; “● 开始” only with MIDI
      // 7z2 (FX1): data-need-quiet="1" with it — the page says it itself: no note (but for a connected MIDI the self-check does not
      // trust: the page does not say that one), only “● 开始” held back
      var needQuiet = box.getAttribute('data-need-quiet') === '1';
      var needN = el('div', 'pn-note pn-needmidi', ''); box.insertBefore(needN, res);
      var needPaint = function () {
        var on = midiOk(), dis = PN.midi && PN.midi.connected && PN.midi.trusted() === false;
        needN.textContent = on ? '这一项只在连 MIDI 时测：已经连上 MIDI，可以测了。' : NEED_MIDI_TXT + (dis ? '（这台设备的 MIDI 自检说按键的时间不准，书不用它评分。）' : '');
        needN.style.display = needQuiet && !dis ? 'none' : '';
        if (!rec) bGo.disabled = !on;
      };
      needPaint(); document.addEventListener('pn-midi-state', function () { if (box.isConnected) needPaint(); });
    }
    else if (timed && lat === null && !inSet) {
      box.appendChild(el('div', 'pn-warn', '这台设备还没校准延迟：没校准时测出的节奏偏差会偏大，所以这里的结果先不记进练习记录。先在下面做一次校准（1 分钟）。'));
      var cal = el('div', 'pn-calib'); box.appendChild(cal); if (PN.initAll) setTimeout(function () { PN.initAll(box); }, 0);
    } else if (timed && !inSet) box.appendChild(el('div', 'pn-note', '本机延迟（已校准）：' + Math.round(lat * 1000) + ' 毫秒，会自动扣除。'));
    // free mode just records and plays back (边弹边唱的录音也用它): no "do not sing" line there
    if (mode === 'perform' && !inSet) box.appendChild(el('div', 'pn-note', '连 MIDI 时可以边弹边唱（只听琴键）；只有麦克风时，测的这一遍不唱、不出声（人声会被当成琴声，停顿和速度就量不准）。'));      // E34
    else if (mode !== 'free' && !inSet && !midiOnly) box.appendChild(el('div', 'pn-note', '测的这一遍只在心里数拍，不出声、不唱（人声会被当成多弹的音）。'));
    if (!inSet && !midiOnly) box.appendChild(el('div', 'pn-note', '提示：用琴自己的喇叭出声（不要插耳机），iPad 放在谱架上同一个位置；书会关掉浏览器的自动增益。'));
    var rec = null, met = null, raf = 0, plan = null, autoStop = 0, lastCap = null, midiEv = null, midiOff = null, midiCC = null, unMidi = null;
    var introV = [];      // the intro band's notes (题组: stopped when the set is stopped); 7q E206: and every sound a take schedules ahead
    /* 7q E206 (第 71 课审稿: 谱池换下一份时把旧的分析器从页面上拿掉，它的准备倒计时还在走，2 分钟以后在页面外面自己开测、响预备拍和
       节拍器、录音，58 秒后给过关项记了一次正式成绩): a box no longer on the page stops everything — the countdown, the count-in, the
       metronome, the band, the recording, MIDI — and gives no result, no record, no practice mark. Every timer of a take asks first, and a
       watch (0.4 s) runs while a countdown or a take is on */
    var watchT = null;
    function gone() { return !box.isConnected; }
    function killGone() {
      if (watchT) { clearInterval(watchT); watchT = null; }
      try { if (typeof prepStop === 'function') prepStop(); } catch (e) { }
      introV.forEach(function (v) { try { if (v && v.stop) v.stop(); } catch (e) { } }); introV = [];
      cancelAnimationFrame(raf); clearTimeout(autoStop);
      if (rec) { try { rec.stop(); } catch (e) { } rec = null; }
      if (unMidi) { unMidi(); unMidi = null; }
      if (met) { try { met.stop(); } catch (e) { } met = null; }
      brkOff(); midiWOff();      // E228; 7z3
      box._gone = true;
    }
    function watchOn() {
      if (watchT) return;
      watchT = setInterval(function () { if (gone()) killGone(); else if (!rec && !met && !(typeof prepT !== 'undefined' && prepT)) { clearInterval(watchT); watchT = null; } }, 400);
    }
    box._killGone = killGone;      // tests
    function notRecorded() {      // '' when this take goes into the pass record, otherwise the reason
      if (!passId || !PN.records) return 'none';
      if (onceDone()) return '这一份已经测过一遍：一份只记一遍，这一遍只算练习，不记进过关记录。';      // 7r E188
      if (reviewOnly) { var rw = PN.records.reviewOnlyWhy(passId); if (rw) return '复习短题：' + rw + '，这一遍只算练习，不记进过关记录。'; }
      if (cover && peeked) return '这一遍中途切走了页面（遮谱的画面离开过），不算背谱，只算练习，不记进过关记录。';
      if (cover && coverBrk) return '这一遍中途被打断了（来电，或者别的 App 占用了声音），只算练习，不记进过关记录。';      // 7w E228: the cover's rule (practice), not a second one
      if (box._peek0) return '测以前看过这个调的答案：这一遍只算练习，不记进过关记录。';      // 7l E169
      var rt = recordTempo();
      if (bpm !== rt) return reviewBpmToday() ? '今天是复习，要按复习速度 ' + bs + '=' + rt + ' 测才记录；这一遍（' + bs + '=' + bpm + '）只算练习。' : '这一遍用的是练习速度（' + bs + '=' + bpm + '），只算练习，不记进过关记录。';
      if (timed && PN.latency() === null && !(midiEv && midiEv.length)) return '这一遍没有记进练习记录（还没校准延迟）。';
      return '';
    }
    function recordable() { return notRecorded() === ''; }
    function recM(m) {      // E148: what was written goes into the record, and is locked
      if (!askC && !askB && !harmC && !askBars) return m;
      m = m || {};
      if (askC) m.cx = ask.cx; else if (harmC) m.cx = harmCx();
      if (askB) m.abpm = ask.bpm;
      if (askBars) m.abars = ask.bars;      // E216
      ask.locked = 1; askSave(); if (paintAsk) paintAsk();
      return m;
    }
    function noteNotRecorded() {
      var r = notRecorded(); if (r && r !== 'none') res.appendChild(el('div', 'pn-note', r));
      // the item was played: today's next "first attempt" must not count as a cold start / review / exam
      if (r && r !== 'none' && PN.records && PN.records.markPractice) PN.records.markPractice(passId, box.getAttribute('data-part') || null, box.hasAttribute('data-retest-only'));
      // a practice copy of a pass / exam item (data-mark="pass-l14-2" or "exam-x2-3", several allowed): using it warms that item up
      var mk = box.getAttribute('data-mark');
      if (mk && PN.records && PN.records.markPractice) PN.records.markList(mk);
    }
    function takeMidi() { return midiEv && midiEv.length ? { on: midiEv.slice(), off: (midiOff || []).slice(), cc: (midiCC || []).slice(), clicks: plan && plan.clicks ? plan.clicks.slice() : [] } : null; }      // E195
    function addPlayback() {      // 7z3 ②: players (pause, back 5 s, slower where the pitch stays, the bar)
      var tm = takeMidi(), capL = lastCap, hold = el('div', 'pn-pbs');
      if (tm) {      // 7q E195: with MIDI, the keys and the pedal played back with the book's piano
        res.appendChild(hold); player(hold, { midi: tm }, { label: '▶ 回放这一遍', plan: plan });
        if (capHasSound(capL)) player(hold, { cap: capL }, { label: '▶ 回放麦克风录音', plan: plan });
        return;
      }
      if (!capLen(capL)) return;
      res.appendChild(hold); player(hold, { cap: capL }, { label: '▶ 回放这一遍', plan: plan });
    }
    function setLevel() { if (!rec) return; if (gone()) { killGone(); return; } var v = rec.level(); meter_.firstChild.style.width = Math.max(0, Math.min(100, (v + 60) * 1.7)) + '%';
      if (mode === 'free' && !freeWarned && rec.seconds && rec.seconds() > FREE_MAX - 120) { freeWarned = true; status.textContent = '已经录了 ' + Math.round(rec.seconds() / 60) + ' 分钟：一段最多录 ' + FREE_MAX / 60 + ' 分钟，还有 2 分钟就自动停下（停下以后照常回放）。'; }      // 7z3 ⑦
      raf = requestAnimationFrame(setLevel); }
    if (bPain) bPain.onclick = function () {
      if (!rec) return;
      cancelAnimationFrame(raf); clearTimeout(autoStop);
      try { rec.stop(); } catch (e) { } rec = null;
      if (unMidi) { unMidi(); unMidi = null; }
      if (met) { met.stop(); met = null; }
      bGo.textContent = '● 开始'; bGo.classList.remove('rec'); status.textContent = ''; bPain.style.display = 'none';
      brkOff(); midiWOff();      // E228; 7z3
      if (PN.records) PN.records.attempt(passId, false, null, { pain: true, part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') });
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict">已停下：' + (isExam ? '这一项今天不再记录成绩，改天再考，不算没过。' : '今天这一项不算冷启动、也不算复习，不算没过；改天再测。') + '</div><div class="pn-note">按第 1 课的疼痛规则处理（表 1.1）：疼的地方第二天还疼，这项技术先停 2–3 天。</div>';
    };
    box._abort = function () {      // 题组: the set moves on / stops during this take — no result
      if (typeof prepStop === 'function') prepStop();      // E22: a countdown in progress
      introV.forEach(function (v) { try { if (v && v.stop) v.stop(); } catch (e) { } }); introV = [];
      if (!rec) { if (met) { met.stop(); met = null; clearTimeout(autoStop); status.textContent = ''; } return false; }      // E52: a take without a microphone
      cancelAnimationFrame(raf); clearTimeout(autoStop); brkOff(); midiWOff();      // E228; 7z3
      try { rec.stop(); } catch (e) { } rec = null;
      if (unMidi) { unMidi(); unMidi = null; }
      if (met) { met.stop(); met = null; }
      closeCover(); bGo.textContent = '● 开始'; bGo.classList.remove('rec'); status.textContent = '';
      return true;
    };
    var stopAt = null;      // audio-clock time the take stopped (a key still down then = held until here)
    /* 7w E228 (RB3 存疑 2: 测到一半来电、锁屏、切到别的 App，被打断的那一遍多半记成没合格，冷启动那天等于没过): from the start of a take to its
       end, the page hidden or the book's sound stopped by the system (PN.breakWatch) stops the take at once; it counts neither way — a
       take that did not count (E211's sv mark: no cold start, review, exam or retest that day; a ✗ 自评没合格 right after it takes its
       place), or practice when the take would not have been recorded anyway (a practice tempo, not calibrated …); a chart made for a
       measured take is not used again (the next take a new one, no fail: 12-24). In a 题组 the question
       hands it to the set (the whole set counts neither way). data-cover keeps its own rule (背谱: the page left = practice; the
       sound stopped alone is practice there too), so the two never meet */
    var brk = null, coverBrk = null, wakeRel = null;
    function brkOn() { brkOff(); brk = PN.breakWatch ? PN.breakWatch(onBreak) : null; wakeRel = PN.wakeHold ? PN.wakeHold() : null; }      // 7z3 ⑦: the screen kept on
    function brkOff() { if (brk) { brk.stop(); brk = null; } if (wakeRel) { wakeRel(); wakeRel = null; } }
    function onBreak(why) {
      if (!rec) return;
      if (gone()) { killGone(); return; }
      if (cover) { if (why !== 'hidden') coverBrk = why; return; }      // the cover's rule (onVis: peeked); the take goes on
      brkOff(); midiWOff();      // 7z3
      stopAt = MT.audio.ctx ? MT.audio.ctx.currentTime : null;
      cancelAnimationFrame(raf); clearTimeout(autoStop);
      var cap = rec.stop(); rec = null; lastCap = cap;
      if (unMidi) { unMidi(); unMidi = null; }
      introV.forEach(function (v) { try { if (v && v.stop) v.stop(); } catch (e) { } }); introV = [];
      if (met) { met.stop(); met = null; }
      bGo.textContent = '● 再测一次'; bGo.classList.remove('rec'); status.textContent = '';
      if (inSet) bGo.style.display = 'none';
      if (bPain) bPain.style.display = 'none';
      /* 12-24 (协调人): a measured take on a chart made for it (E87, E197) — counted neither way like the rest, no fail; that chart is
         not used again (it has been seen): marked as done with, so the next “● 开始” makes a new one without E197's question and fail */
      var cbB = chartOn ? chartBoxOf() : null, newChart = !!(cbB && cbB._genOpen && cbB._genOpen());
      if (newChart && cbB._genJudged) cbB._genJudged();
      res.style.display = '';
      if (mode === 'free') { keepFree(cap); paintFree('中途被打断了（切到别的 App、锁屏或来电）：这一遍录到打断的地方为止。'); box._last = { broke: why }; return; }      // 7z5 ④: a recording, kept as it is
      if (inSet) {      // the set says what it means (no record here: a question has no data-pass)
        res.innerHTML = '<div class="pn-verdict">这一题不算数：中途被打断了</div>';
        box._last = { broke: why };
        if (box._onTake) box._onTake({ broke: why, cap: cap, midi: takeMidi(), plan: plan });
        return;
      }
      var rcd = recordable(), pid = !!(passId && rcd);
      res.innerHTML = '<div class="pn-verdict">这一遍不算数</div><div class="pn-note">这一遍' + PN.BREAK_TXT +
        (pid ? '冷启动、复习那天：先回放，决定点不点“✗ 自评没合格”，再弹。' : '') + '请再弹一遍。' + (newChart ? '下一次是一份新谱。' : '') + (pid ? '这一遍要是自己知道弹错了，在过关表这一项点“✗ 自评没合格”。' : '') + PN.BREAK_TIP + '</div>';
      addPlayback();
      if (pid) {
        PN.records.markPractice(passId, box.getAttribute('data-part') || null, box.hasAttribute('data-retest-only'), false, true);      // E211's sv
        var mkB = box.getAttribute('data-mark'); if (mkB && PN.records.markList) PN.records.markList(mkB);
      } else noteNotRecorded();
      box._last = { broke: why };
    }
    box._break = function () { return brk; };      // tests
    /* 7z3 (协调人 12-30, as E228's “中途被打断”): a take judged on MIDI (MIDI connected and trusted at its start) whose MIDI input goes
       away on the way (PN.midi.watch) stops at once and counts neither way: no attempt, no mark — not even E211's sv (today's cold start
       is still there) — nothing for data-mark; a chart made for the take is done with as in E228 (the next take a new one, no fail). In
       a 题组 the question hands it to the set (the set counts neither way, nothing recorded). MIDI coming back does not resume it; without
       MIDI the take does not go on with the microphone */
    var midiW = null;
    function midiWOff() { if (midiW) { midiW.stop(); midiW = null; } }
    function onMidiGone() {
      if (gone()) { killGone(); return; }
      if (!rec) return;      // the microphone still opening: start() looks at midiW.hit when it has opened
      midiStop();
    }
    function midiStop() {
      midiWOff(); brkOff();
      stopAt = MT.audio.ctx ? MT.audio.ctx.currentTime : null;
      cancelAnimationFrame(raf); clearTimeout(autoStop);
      var cap = null; if (rec) { try { cap = rec.stop(); } catch (e) { } rec = null; lastCap = cap; }
      if (unMidi) { unMidi(); unMidi = null; }
      introV.forEach(function (v) { try { if (v && v.stop) v.stop(); } catch (e) { } }); introV = [];
      if (met) { met.stop(); met = null; }
      closeCover();
      bGo.textContent = '● 再测一次'; bGo.classList.remove('rec'); status.textContent = '';
      if (inSet) bGo.style.display = 'none';
      if (bPain) bPain.style.display = 'none';
      var cbM = chartOn ? chartBoxOf() : null, newChartM = !!(cbM && cbM._genOpen && cbM._genOpen());
      if (newChartM && cbM._genJudged) cbM._genJudged();
      res.style.display = ''; box._last = { broke: 'midi' };
      if (inSet) { res.innerHTML = '<div class="pn-verdict">这一题不算数：MIDI 断开了</div>'; if (box._onTake) box._onTake({ broke: 'midi', cap: cap, midi: null }); return; }
      res.innerHTML = '<div class="pn-verdict">这一遍不算数：MIDI 断开了</div><div class="pn-note">' + PN.MIDI_GONE_TXT + (newChartM ? '下一次是一份新谱。' : '') + '</div>';
      if (typeof needPaint === 'function') needPaint();
    }
    function finish() {
      if (!rec) return;
      if (gone()) { killGone(); return; }      // E206
      brkOff(); midiWOff();      // E228; 7z3
      stopAt = MT.audio.ctx ? MT.audio.ctx.currentTime : null;
      cancelAnimationFrame(raf); clearTimeout(autoStop);
      var cap = rec.stop(); rec = null; lastCap = cap;
      if (unMidi) { unMidi(); unMidi = null; }
      if (met) { if (plan) plan.clicks = (met.clicks || []).slice(); met.stop(); met = null; }
      bGo.textContent = '● 再测一次'; bGo.classList.remove('rec'); status.textContent = ''; closeCover();
      if (inSet) bGo.style.display = 'none';      // 题组: one take a question
      if (bPain) bPain.style.display = 'none';
      var tAtt0 = Date.now();
      if (cap && cap.nomic && !(midiEv && midiEv.length)) { noMidiNotes(cap); return; }      // 7z4: no microphone and not one MIDI note
      show(cap);
      if (cap && cap.nomic) noMicNote();      // 7z4
      onceSave(tAtt0);
    }
    function onceSave(t0) {      // 7r E188: a take recorded (since t0) — the KEY is done
      if (!OKEY || !PN.records) return;
      var atts = PN.records.get(passId).attempts || [], aL = atts[atts.length - 1];
      if (aL && aL.ts >= t0 && !aL.practice && !aL.pain) try { localStorage.setItem(OKEY, JSON.stringify({ d: aL.d, ok: !!aL.ok, ts: aL.ts })); } catch (e) { }
    }
    /* data-sections="1-4:p 5-12:mp:V 13-20:f:C …" (阶段 5 W16, 第 48 课): bar ranges (bar 1 = the first bar of data-pattern, a pickup
       bar included), the written dynamic, V = verse / C = chorus. Each section's level: on the microphone the mean of the 50 ms
       RMS frames in dB (the pedal's ringing counts too: steadier than the attacks), on MIDI the mean velocity of its keys turned
       into dB (VEL_PER_DB). chorus = mean of the C sections − mean of the V sections; layers = how many written levels (pp p mp
       mf f ff, in order) are each ≥ 2 dB above the last one counted (p < mp < f, 2 dB apart → 3) */
    var sections = (box.getAttribute('data-sections') || '').split(/\s+/).filter(Boolean).map(function (tok) {
      var m = /^(\d+)-(\d+):(ppp|pp|p|mp|mf|f|ff|fff)(?::([VC]))?$/.exec(tok); return m ? { b0: +m[1], b1: +m[2], dyn: m[3], tag: m[4] || '' } : null;
    }).filter(Boolean);
    var DYN_ORDER = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'];
    function sectionLevels(mt, cap, ctx) {
      var barDur = mi.beats * 60 / bpm, lat = ctx.latency || 0;
      var ac = MT.audio && MT.audio.ctx, outL = ac ? (ac.outputLatency || 0) + (ac.baseLatency || 0) : 0;
      var useM = !!(midiEv && midiEv.length);
      var rows = sections.map(function (sc) {
        var t0 = plan.from + (sc.b0 - 1) * barDur, t1 = plan.from + sc.b1 * barDur, lv = null;
        if (useM) {
          var vs = midiEv.filter(function (e) { var t = e.t - outL; return t >= t0 - 0.05 && t < t1 - 0.05; }).map(function (e) { return e.vel; });
          if (vs.length) lv = vs.reduce(function (a, b) { return a + b; }, 0) / vs.length / VEL_PER_DB;
        } else if (cap && cap.x && cap.x.length) {
          var sr = cap.sr, a = Math.max(0, Math.round((t0 - cap.t0 + lat) * sr)), b = Math.min(cap.x.length, Math.round((t1 - cap.t0 + lat) * sr)), fr = Math.round(0.05 * sr), acc = [], k;
          for (k = a; k + fr <= b; k += fr) acc.push(D.rmsDb(cap.x, k, k + fr));
          if (acc.length) lv = acc.reduce(function (x, y) { return x + y; }, 0) / acc.length;
        }
        return { sc: sc, lv: lv };
      });
      var ok = rows.filter(function (r) { return r.lv !== null; });
      if (!ok.length) return;
      var avg = function (list) { return list.length ? list.reduce(function (x, r) { return x + r.lv; }, 0) / list.length : null; };
      var cS = avg(ok.filter(function (r) { return r.sc.tag === 'C'; })), vS = avg(ok.filter(function (r) { return r.sc.tag === 'V'; }));
      mt.chorus = cS !== null && vS !== null ? cS - vS : null;
      var by = {}; ok.forEach(function (r) { (by[r.sc.dyn] = by[r.sc.dyn] || []).push(r); });
      var lvls = DYN_ORDER.filter(function (d) { return by[d]; }).map(function (d) { return avg(by[d]); });
      var layers = lvls.length ? 1 : 0, ref = lvls.length ? lvls[0] : null;
      for (var i = 1; i < lvls.length; i++) if (lvls[i] >= ref + 2) { layers++; ref = lvls[i]; }
      mt.layers = layers;
      var mean = avg(ok);
      mt._sections = rows.map(function (r) { return { b0: r.sc.b0, b1: r.sc.b1, dyn: r.sc.dyn, tag: r.sc.tag, rel: r.lv === null ? null : r.lv - mean }; });
      mt._sectionsMidi = useM;
    }
    function show(cap) {
      if (selfTake) {      // 题组 · 回放自查: nothing measured
        var chS = null;
        if (cexpS && midiEv && midiEv.length) {      // 阶段 6 E12: the chords by order (no beat grid here)
          var oLs = (MT.audio.ctx && (MT.audio.ctx.outputLatency || 0)) + (MT.audio.ctx && MT.audio.ctx.baseLatency || 0);
          var crS = chordsOf(midiEv, (midiOff || []).map(function (e) { return { t: e.t - oLs, note: e.note }; }), oLs, { from: plan ? plan.from : undefined }, true);
          var ctS = th.concat(midiTh).filter(function (t) { return t.k === 'cerr'; })[0], limS = ctS ? ctS.v : 0;
          if (crS) chS = { err: crS.err, ok: crS.err <= limS + 1e-9, lim: limS, text: chordRowsText(crS.rows, true) };
        }
        res.style.display = ''; res.innerHTML = (chS ? '<div class="pn-verdict ' + (chS.ok ? 'pass' : 'fail') + '">和弦（MIDI，按先后对）：' + (chS.err ? '错 ' + chS.err + ' 处' : '都对') + (chS.ok ? '' : '，超过了 ' + chS.lim + ' 处') + '</div>' + (chS.text ? '<div class="pn-note">' + chS.text + '。</div>' : '') : '') +
          '<div class="pn-note">录好了。点“回放这一遍”听一听，然后在下面的表里点 ✓ 或 ✗。</div>'; addPlayback();
        box._last = { self: true, chords: chS }; if (box._onTake) box._onTake({ self: true, cap: cap, chords: chS, midi: takeMidi(), plan: plan }); return;
      }
      var ctx = { mode: mode, latency: PN.latency() || 0, expectNotes: expect, dir: box.getAttribute('data-dir') || 'up', octOk: box.getAttribute('data-oct') === '1' };      // E172
      // both hands on the microphone: where the two hands strike together the pitch detector hears the LEFT hand (the lowest
      // note), so those notes are not judged by pitch — marked with * in data-expect, or found from data-lpattern
      if (hands2 || cluster1) {      // one-hand chords too: the * notes of data-expect are not judged by pitch (the bass notes are)
        var tg = together.slice();
        if (hands2 && lpattern && plan && plan.grid) {
          var lpnT = patternNotes(lpattern, 60 / bpm, mi.beatNote, swingOn).map(function (q) { return plan.from + q.t; });
          plan.grid.forEach(function (gt, gi) { if (lpnT.some(function (lt) { return Math.abs(lt - gt) < 0.02; })) tg[gi] = true; });
          // with data-lexpect the heard note (the lowest, usually the left hand's) is checked by pitch class against both hands'
          // notes at that moment: a wrong left-hand key shows up (a forgotten ♯ in a harmonic minor scale played in octaves)
          if (lexpect.length) {
            var tpc = {};
            plan.grid.forEach(function (gt, gi) {
              var li = -1; lpnT.forEach(function (lt, k) { if (li < 0 && Math.abs(lt - gt) < 0.02) li = k; });
              if (li < 0 || !lexpect[li]) return;
              var pcs = lexpect[li].map(function (m) { return ((m % 12) + 12) % 12; });
              if (expect[gi] !== undefined && expect[gi] !== null) pcs.push(((expect[gi] % 12) + 12) % 12);
              // … or the note just before, still sounding (a RH note held over a new LH note: the microphone may hear the held one)
              if (gi > 0 && expect[gi - 1] !== undefined && expect[gi - 1] !== null) pcs.push(((expect[gi - 1] % 12) + 12) % 12);
              tpc[gi] = pcs;
            });
            ctx.togetherPcs = tpc;
          }
        }
        ctx.together = tg;
        // both hands on the microphone: a left-hand note still sounding often makes a right-hand note heard an octave low, so the
        // right hand is judged by pitch class (a wrong key is still caught; an octave slip is not)
        // one hand, bass + chord (data-cluster="1" with * on the chords, 第 25 课低音—和弦): a low bass note (E2, G2) is often heard
        // an octave off on the microphone, so the bass notes are judged by pitch class too
        if (hands2 || (cluster1 && tg.some(Boolean))) ctx.pcOnly = true;
      } else if (together.some(Boolean)) {
        // one hand without data-hands / data-cluster: a "*C4" in data-expect is not judged by pitch on the microphone either (before,
        // the * was honoured only with two hands or chords — a pedalled single-hand line still had its pitch judged; 阶段 5 W16:
        // 第 48 课 L 遍 a correct real-sample take showed 237–242 wrong notes). Present and in time counts; MIDI still compares the note
        ctx.together = together.slice();
      }
      if (plan) { ctx.swing = plan.swing && plan.swing.length ? { triples: plan.swing } : null;      // E35
        if (plan.introAt !== undefined && plan.introAt !== null) ctx.floorTo = plan.introAt; if (plan.bandTimes) ctx.bandTimes = plan.bandTimes;      // E202
        ctx.gridTimes = plan.grid; ctx.gridBeat = plan.gridBeat; ctx.gridBar = plan.gridBar; ctx.gridEighth = plan.gridEighth || null; ctx.gridStep = plan.step; ctx.from = plan.from; ctx.to = plan.to; ctx.clickTimes = plan.clicks; ctx.orn = ornCtx(ctx); }
      // for judging soft extra notes by pitch on the microphone (D1): the keys of every note, and the left hand's notes with times
      if (keysExp.length) ctx.keysExp = keysExp;
      if (plan && lpattern && lexpect.length) {
        ctx.lnotes = [];
        patternNotes(lpattern, 60 / bpm, mi.beatNote, swingOn).forEach(function (q, j) { if (lexpect[j]) ctx.lnotes.push({ t: plan.from + q.t, pcs: lexpect[j].map(function (m) { return ((m % 12) + 12) % 12; }) }); });
      }
      // data-pc="1": every note judged by pitch class on the microphone (a pedalled left hand: the low notes go on sounding and the
      // new one is often heard an octave off; 阶段 5 W16)
      if (box.getAttribute('data-pc') === '1') ctx.pcOnly = true;
      if (mode === 'echo') return showEcho(cap, ctx);
      if (mode === 'qa') return showQA(cap, ctx);
      if (mode === 'improv') return showImprov(cap, ctx);
      if (mode === 'perform') return showPerform(cap, ctx);      // 第 6 批 E34
      if (mode === 'cards') return showCards(cap, ctx);
      if (mode === 'free') { keepFree(cap); paintFree(''); return; }      // 7z5 ④: the last 4 takes
      if (mode === 'drop' || mode === 'dyn') ctx.limit = nDrops;
      if (plan && plan.longNotes) ctx.longNotes = plan.longNotes;
      if (watch.length) ctx.watch = watch;
      // only the microphone, with a data-mic-thresh whose found row lets k written notes go unheard: a watched note that was not
      // heard is one of those k — it is skipped and the other watched notes are judged (x5 ⑤, ♩=80: 1.6% of correct takes failed only
      // because the one onset the microphone missed was a watched one); more unheard watched notes than k still fail
      if (watch.length && micTh && plan && plan.grid) { var fRow = micTh.filter(function (t) { return t.k === 'found'; })[0]; if (fRow) ctx.watchSkip = Math.floor(plan.grid.length * (1 - (fRow.v > 1 ? fRow.v / 100 : fRow.v)) + 1e-9); }
      var mt = (midiEv && midiEv.length) ? fromMidi(midiEv, ctx) : PN.analyzeRec(cap, ctx);
      if (mode === 'drop' || mode === 'dyn') mt.count = mt._onsets.length;
      if (sections.length && plan && plan.from !== undefined) sectionLevels(mt, cap, ctx);
      // two hands on the microphone: how far apart the hands are and whether long notes were held cannot be measured
      // the standard of THIS take: measured by MIDI, data-midi-thresh replaces db (and wdb when it gives wvel); chosen per take,
      // so a take on the microphone after a MIDI take (cable pulled out, no notes came in) is judged by the microphone standard
      // a level standard in dB that data-midi-thresh does not replace is converted (1 dB ≈ VEL_PER_DB velocity values):
      // db -> vel, wdb -> wvel, step (dyn) -> step in velocity values
      if (mt.midi && harmC && midiEv && midiEv.length && midiTh.some(function (t) { return t.k === 'mel'; })) {      // 7r E184
        var oLm = (MT.audio.ctx && (MT.audio.ctx.outputLatency || 0)) + (MT.audio.ctx && MT.audio.ctx.baseLatency || 0);
        var melH = harmMelCheck(midiEv.map(function (e) { return { t: e.t - oLm, note: e.note }; })); if (melH) { mt.mel = melH.rate; mt._melH = melH; }
      }
      var thTake = !mt.midi && micTh ? micTh : th, autoVel = false;
      if (mt.midi) {
        var mHas = function (k) { return midiTh.some(function (t) { return t.k === k; }); };
        thTake = [];
        th.forEach(function (t) {
          var to = t.k === 'db' ? 'vel' : t.k === 'wdb' ? 'wvel' : t.k === 'step' ? 'step' : null;
          if (!to) { thTake.push(t); return; }
          if (mHas(to)) return;
          thTake.push({ k: to, op: t.op, v: Math.round(t.v * VEL_PER_DB * 10) / 10, vb: null }); autoVel = true;
        });
        thTake = thTake.concat(midiTh);
      }
      var thUse = beatsToMs(thTake, bpm), skipped = [];
      // E110 ①: every data-roll chord written "~" (rolled or not): roll is not judged (no row, not among those the microphone skips)
      if (ornRoll.length && ornRollOpt.length === ornRoll.length) thUse = thUse.filter(function (t) { return t.k !== 'roll'; });
      if (!mt.midi) thUse = thUse.filter(function (t) { if (t.k === 'align' || t.k === 'alignmax' || t.k === 'cvel' || (hands2 && t.k === 'hold' && !holdBoth)) { skipped.push(t.k); return false; } return true; });      // E205: holdBoth
      if (!mt.midi) thUse = thUse.filter(function (t) { if (t.k === 'lhold' || t.k === 'ped' || t.k === 'lhit' || t.k === 'khit' || t.k === 'kerr' || t.k === 'cerr' || t.k === 'fillv' || t.k === 'grace' || t.k === 'roll' || t.k === 'vel' || t.k === 'wvel' || t.k === 'topv' || t.k === 'handv' || t.k === 'wleg' || t.k === 'dur' || t.k === 'acc4') { skipped.push(t.k); return false; } return true; });   // left-hand notes, pedal, velocity: MIDI only
      // 阶段 7 第 2e 批 E61 (R2B 建议 1): a 题组 with data-dev="set" judges the mean deviation over the whole set's notes; a question
      // is judged without it and hands its deviations to the set (the largest single deviation stays the question's)
      var setDev = null;
      if (box._inSet && box._inSet.setDev && !box._inSet.self) {
        var dT = thUse.filter(function (t) { return t.k === 'dev'; })[0];
        if (dT) { thUse = thUse.filter(function (t) { return t.k !== 'dev'; }); setDev = { th: dT.v, n: mt._devN || 0, sum: (mt.dev || 0) * (mt._devN || 0) }; }
      }
      var j = judge(mt, thUse);
      // 7n E35: on the microphone fewer than 90 % of the swung pairs measured (a light off-beat note not heard: its pair cannot be
      // measured, and the share would be of the pairs that were): the take does not count — not passed, not failed, not recorded
      // 7q E185 (第 74 课爵士华尔兹 8 对：右手同一个键三分之一拍后再按，麦克风常漏一下): fewer than 10 pairs — one may be missed
      var swNeed = mt._swingExp && mt._swingExp < 10 ? mt._swingExp - 1 : 0.9 * mt._swingExp;
      /* 7q E207 (第 73 课审稿: 丢 1 小节、丢 2 小节、停半拍、弹成附点 3:1 都成了“不算数”，不记录): too few pairs measured voids the take only
         when only off-beats went unheard — every beat head was heard (② a head not heard too: a stop, bars left out — judged as played)
         and the pairs that were measured have the right ratio (③ their median outside the band 1.6–2.4, at least 3 of them: a dotted
         3:1 whose short note is swallowed — judged, the ratio is wrong; the median, not the share: soft off-beats heard a little late
         put a few pairs over 2.4 (第 73 课十六分摇摆，拍后力度 40：中位 2.38，带内 71%), a dotted 3:1 gives 2.7–3.2) */
      var swShort = !!(swingOn && !mt.midi && mt._swingExp && (mt.swingn || 0) < swNeed - 1e-9);
      var swHeads = swShort && (mt._swingHeadMiss || 0) > 0;
      var swRatio = swShort && !swHeads && (mt.swingn || 0) >= 3 && mt.swingmed !== null && (mt.swingmed > SWING_BAND[1] + 1e-9 || mt.swingmed < SWING_BAND[0] - 1e-9);
      /* 7s E207b (第 74 课复核: 爵士华尔兹中间正好停一拍，后面整体推后一拍，拍头又落回拍头的格子，只有“和”落空 → 不算数): notes heard that
         are not the written ones (extra), or after the last written one (tail) — the playing moved, not a soft off-beat — judged as
         played. Soft, joined off-beats leave both at 0 and still void the take */
      var swMore = swShort && !swHeads && !swRatio && ((mt.extra || 0) > 0 || (mt.tail || 0) > 0);
      var swVoid = swShort && !swHeads && !swRatio && !swMore;
      mt._swingWhy = swShort ? (swHeads ? 'heads' : swRatio ? 'ratio' : swMore ? 'more' : 'off') : null;
      if ((mode === 'drop' || mode === 'dyn') && (mt.count < nDrops || mt.over > 0)) { j.ok = false; }
      // wrong-note budget (conventions §5): missing and extra notes both count; data-allow raises it for long pieces
      // with an err threshold (wrong + missing + extra, e.g. sight-reading err<=2) that threshold IS the budget: no separate one
      var allow = +(box.getAttribute('data-allow') || 0), hasErr = thUse.some(function (t) { return t.k === 'err' || t.k === 'kerr'; }) || (!mt.midi && !!micTh);
      if (plan && !hasErr && (mt.missing + mt.extra) > allow) j.ok = false;
      var cTime = box._chartTime || null; box._chartTime = null;      // 阶段 7 第 2c 批: the time the chart took to work out
      if (cTime && cTime.over) j.ok = false;
      /* 第 5 批 E95 (阶段 6 第二轮抽查必改 1: 第 56 课 ★、x6 ⑬ 的结尾公式): data-must="23:1 24:1" — the strikes at these bar:beat (1-based)
         must be there and on the beat, apart from found / kerr's budgets: the nearest strike (MIDI: any key, 90 ms a strike; a rolled
         one, data-roll, by its last key within 0.3 s; microphone: an onset; rolled: up to 270 ms early counts as on the beat, E59, E113) within
         half a beat, off by no more than this take's maxdev (default 1/8 beat); not there, early, late: the take fails and the row says so */
      var mustRow = '', mustS = (box.getAttribute('data-must') || '').trim();
      if (mustS && plan && plan.from !== undefined) {
        var bdM = 60 / bpm, mdT = thUse.filter(function (t) { return t.k === 'maxdev'; })[0], tolMs = mdT ? mdT.v : bdM * 1000 / 8;
        var oLM = (MT.audio.ctx && (MT.audio.ctx.outputLatency || 0)) + (MT.audio.ctx && MT.audio.ctx.baseLatency || 0);
        var keysT = mt.midi ? (midiEv || []).map(function (e) { return e.t - oLM; }).sort(function (a, b) { return a - b; }) : (mt._onsets || []).map(function (o) { return o.t; }).sort(function (a, b) { return a - b; });
        var pnR = pattern ? patternNotes(pattern, 1, mi.beatNote, swingOn) : [], rollBeats = ornRoll.map(function (ri) { return pnR[ri] ? pnR[ri].t : null; }).filter(function (x) { return x !== null; });
        var mres = mustS.split(/\s+/).map(function (tok) {
          var m = /^(\d+):([\d.]+)$/.exec(tok); if (!m) return null;
          var xb = (+m[1] - 1) * mi.beats + (+m[2] - 1), tw = plan.from + xb * bdM, rolled = rollBeats.some(function (rb) { return Math.abs(rb - xb) < 1e-6; });
          var near = keysT.filter(function (t) { return Math.abs(t - tw) <= 0.5 * bdM; });
          if (!near.length) return { tok: tok, bar: +m[1], beat: m[2], miss: true };
          var t0 = near.reduce(function (a, t) { return Math.abs(t - tw) < Math.abs(a - tw) ? t : a; }, near[0]);
          if (rolled && mt.midi) { var grp = near.filter(function (t) { return t >= t0 - 1e-6 && t <= t0 + 0.3; }); t0 = grp[grp.length - 1]; }
          // 第 6 批 E113 (阶段 6 抽查建议 1): a rolled one on the microphone is heard from its first key, before the beat — up to 270 ms
          // early counts as on it; late is late as for any other (the whole roll late was “准（+255 毫秒）”)
          var dev = (t0 - tw) * 1000, ok = dev < 0 ? -dev <= (rolled && !mt.midi ? Math.max(tolMs, 270) : tolMs) + 1e-6 : dev <= tolMs + 1e-6;
          return { tok: tok, bar: +m[1], beat: m[2], dev: Math.round(dev), ok: ok };
        }).filter(Boolean);
        var mOk = mres.every(function (x) { return x.ok; }); if (!mOk) j.ok = false;
        mustRow = '<tr><td>必须弹到、按拍判的几下（偏差 ≤ ' + Math.round(tolMs) + ' 毫秒）</td><td>' + mres.map(function (x) {
          return '第 ' + x.bar + ' 小节第 ' + x.beat + ' 拍' + (x.miss ? '没有弹' : x.ok ? '准（' + (x.dev > 0 ? '+' : '') + x.dev + ' 毫秒）' : (x.dev < 0 ? '早了 ' + (-x.dev) : '晚了 ' + x.dev) + ' 毫秒');
        }).join('；') + '</td><td></td><td class="' + (mOk ? 'pass' : 'fail') + '">' + (mOk ? '✓' : '✗') + '</td></tr>';
        mt._must = mres;
      }
      res.style.display = '';
      // 7s E219 (R2 建议 8): with a pass item the note on a take that did not count begins with 冷启动、复习那天：先回放，决定点不点 ✗，再弹
      var h = swVoid ? '<div class="pn-verdict">' + (inSet ? '这一题不算数（算没有合格）' : '这一遍不算数') + '</div><div class="pn-note">摇摆的一对一对音只量到 ' + (mt.swingn || 0) + ' 对（一共 ' + mt._swingExp + ' 对，' + (mt._swingExp < 10 ? '漏了两对以上' : '不到九成') + '）：拍头的音都听到了，拍后那个音弹得太轻，或者同一个键连着弹、前一下还按着，麦克风没有听到，量不出长短比。' + (inSet ? '' : (passId ? '冷启动、复习那天：先回放，决定点不点“✗ 自评没合格”，再弹。' : '') + '请再弹一遍：拍后那个音也弹清楚（不用重，听得见就行）；同一个键连着弹，前一下先抬起来一点。' + (passId ? '这一遍要是自己知道弹错了，在过关表这一项点“✗ 自评没合格”。' : '')) + '</div><table><tr><th>指标</th><th>测得</th><th>标准</th><th></th></tr>' :
        '<div class="pn-verdict ' + (j.ok ? 'pass' : 'fail') + '">' + (j.ok ? (inSet ? '这一题合格' : '这一遍合格') : (inSet ? '这一题没有合格' : '这一遍没有合格')) + '</div><table><tr><th>指标</th><th>测得</th><th>标准</th><th></th></tr>';
      j.rows.forEach(function (r) { h += '<tr><td>' + (LABEL[r.k] || r.k) + '</td><td>' + (r.v === null ? '—' : fmt(r.k, r.v)) + '</td><td>' + r.t.op.replace('<=', '≤').replace('>=', '≥') + ' ' + fmtT(r.k, r.t.v) + '</td><td class="' + (r.ok ? 'pass' : 'fail') + '">' + (r.ok ? '✓' : '✗') + '</td></tr>'; });
      h += mustRow;      // E95
      if (mt.octShift) h += '<tr><td colspan="4" class="pn-note">整段' + (mt.octShift < 0 ? '低' : '高') + '一个八度弹的：照那个八度比音高（八度不算错）。</td></tr>';      // 7l E172
      h += '<tr><td>识别到的音</td><td>' + (mt.count + (mt.over || 0)) + '</td><td>' + (plan ? plan.grid.length : (mode === 'drop' || mode === 'dyn' ? nDrops : '—')) + '</td><td>' + (mt.over ? '<span class="fail">多了 ' + mt.over + ' 个</span>' : '') + '</td></tr>';
      if (mt.over) h += '<tr><td colspan="4" class="pn-note">多识别出来的音：可能是同一下按出了两个音、碰到了别的键，或者有杂音。回放听一听；确实只弹了 ' + nDrops + ' 下，' + (passId && recordable() ? '就用下面的“改判”' : '别的几项又都合格，这一遍就当合格') + '。音量统计用的是前 ' + nDrops + ' 个。</td></tr>';      // E114: the button only with a recorded take
      // the budget that applies (阶段 4 修改核对: "0 / 0" with a red ✗ stood under "这一遍合格" when data-allow / an err threshold
      // allowed it): an err / kerr threshold counts them itself; else missing + extra ≤ data-allow (0 by default)
      if (plan) { var meOK = hasErr || (mt.missing + mt.extra) <= allow;
        var micOnly = !mt.midi && micTh;
        h += '<tr><td>漏掉 / 多出来的音</td><td>' + mt.missing + ' / ' + mt.extra + '</td><td>' + (micOnly ? '只有麦克风时按上面的“按时听到的音”“多出来的音”等几行判' : hasErr ? '算在上面的合计里' : allow ? '合计 ≤ ' + allow : '0 / 0') + '</td><td class="' + (meOK ? 'pass' : 'fail') + '">' + (hasErr || micOnly ? '' : meOK ? '✓' : '✗') + '</td></tr>'; }
      if (!mt.midi && micTh) {      // say what the microphone thresholds of THIS item judge (阶段 4 核对 C: the fixed sentence said extra notes were not judged while an extra<=0 row stood above it)
        var mk = function (k) { return micTh.some(function (t) { return t.k === k; }); }, said = [];
        var mv = function (k) { for (var q = 0; q < micTh.length; q++) if (micTh[q].k === k) return micTh[q].v; return null; };
        // how many misses / extra notes THIS item allows (阶段 0–4 第二轮复核: "漏听的一两下" stood under items allowing 5 misses,
        // "多弹的音……照样判" under extra<=1, and "这首" under technique items)
        var fV = mv('found'), eV = mv('extra'), nG = plan && plan.grid ? plan.grid.length : 0;
        var missOK = fV !== null && nG ? Math.floor(nG * (1 - (fV > 1 ? fV / 100 : fV)) + 1e-9) : 0;
        if (mk('missrun') || mk('tail')) said.push('停顿、整小节没弹');
        if (eV !== null) said.push(eV >= 1 ? '多弹的音（允许 ' + eV + ' 个，再多就不合格；轻的短音不一定听得出）' : '多弹的音（轻的短音不一定听得出）');
        if (hands2 && ctx.togetherPcs && mk('pwrong')) {
          // two hands together, the hands' notes known (data-lexpect) and pwrong judged (双手同向两个八度, x5 ⑤): the microphone misses an
          // onset now and then — those are allowed; a wrong name (a forgotten ♯ / ♭) is still judged
          h += '<tr><td colspan="4" class="pn-note">只有麦克风时，这一项用另一套门槛：两只手同时弹，麦克风会零星漏听一下，' +
            (missOK >= 1 ? '所以漏听的 ' + missOK + ' 下以内不算错' + (watch.length ? '（漏听的正好是盯住的音，就看其余几下）' : '') + '；' : fV !== null ? '可这一项漏听的音照样算错（一下也不许漏）；' : '所以') +
            (mv('pwrong') >= 1 ? '音名错 ' + mv('pwrong') + ' 处以内不算错，' : '') +   // 十六分双手音阶 pwrong<=1 (阶段 6 W17)
            [mv('pwrong') >= 1 ? '音名错得更多' : '音名错了'].concat(said).join('、') + '照样判。没判的那些，回放这一遍听，照过关表的检查表自查；连 MIDI 时全都自动判。</td></tr>';
        } else {
        if (mk('perr') || mk('hit')) said.push('单独弹的那几个音的音高');
        if (mk('pwrong')) said.push(mv('pwrong') >= 1 ? '听到的音的音名（错 ' + mv('pwrong') + ' 处以内不算错）' : '听到的音的音名');
        h += '<tr><td colspan="4" class="pn-note">只有麦克风时，这一项用另一套门槛：几个音叠着一直响的地方，麦克风会零星漏听、听错八度，所以' + (missOK >= 1 ? '漏听的 ' + missOK + ' 下以内不算错，' : '') +
          (mk('perr') || mk('hit') || mk('pwrong') ? '叠着的那些音不判音高' : '不判音对不对') + (missOK < 1 && fV !== null ? '；这一项漏听的音照样算错（一下也不许漏）' : '') + (said.length ? '；' + said.join('、') + '照样判' : '') +
          '。没判的那些，回放这一遍听，照过关表的检查表自查；连 MIDI 时全都自动判。</td></tr>';
        }
      }
      if (swingOn && mt._swingExp) {      // E35: the swung pairs played
        var swBad = (mt._swingRows || []).filter(function (r) { return r.r < SWING_BAND[0] - 1e-9 || r.r > SWING_BAND[1] + 1e-9; });
        h += '<tr><td colspan="4" class="pn-note">' + (swingOn === 16 ? '摇摆十六分' : '摇摆八分') + '：' + (swingOn === 16 ? '每半拍' : '每拍') + '里的一对音照 2:1 对（前一个占三分之二，后一个占三分之一），节奏偏差也照这个格子算。量到 ' + (mt.swingn || 0) + ' 对（一共 ' + mt._swingExp + ' 对' + (mt.midi ? '' : '；只有麦克风时，拍头都听到了、只是拍后的音没听到，' + (mt._swingExp < 10 ? '漏了两对以上' : '量到的不到九成') + '，这一遍不算数') + '）' +
          (mt._swingWhy === 'heads' ? '；没量到的里面有拍头的音也没听到（停了、空了几拍），照常判' : mt._swingWhy === 'ratio' ? '；量到的长短比中位数不在 ' + SWING_BAND[0] + '–' + SWING_BAND[1] + '（像附点：拍后的音太短、被吞掉的也算长短比不对），照常判' :
            mt._swingWhy === 'more' ? '；还听到了不在写好的地方的音' + ((mt.tail || 0) > 0 ? '（写好的最后一个音以后还有 ' + mt.tail + ' 个）' : '') + '：多半是中间停了一下、后面整体挪后了，照常判' : '') +      // E207b
          (mt.swingn ? '，长短比中位数 ' + mt.swingmed.toFixed(2) + '（1.0 是平均八分，2.0 是三连音的 2:1，3.0 是附点）' : '') + '。' +
          (swBad.length ? '长短比不在 ' + SWING_BAND[0] + '–' + SWING_BAND[1] + ' 的 ' + swBad.length + ' 对：' + (function () {
            var byBar = [], at = {}; swBad.forEach(function (r) { var bb = (plan.gridBar[ctx.swing.triples[r.k][0]] || 0) + 1; if (!(bb in at)) { at[bb] = byBar.length; byBar.push({ b: bb, rs: [] }); } byBar[at[bb]].rs.push(r.r.toFixed(1)); });
            return byBar.slice(0, 8).map(function (x) { return '第 ' + x.b + ' 小节（' + x.rs.join('、') + '）'; }).join('，') + (byBar.length > 8 ? '……' : '');
          })() + '。' : '') + '</td></tr>';
      }
      h += '</table>';
      if (mt._watch && mt._watch.length) h += '<div class="pn-note">盯住的音（图上橙色标出）：' + mt._watch.map(function (r) {
        if (r.missing) return '第 ' + (r.i + 1) + ' 个没有测到' + (mt._wskip ? '（只有麦克风时算在允许漏听的那一下里，这一下不判）' : '');
        var a = [];
        if (typeof r.lvl === 'number') a.push(mt.midi ? '力度' + (r.lvl >= 0 ? '比旁边两个音高 ' : '比旁边两个音低 ') + Math.abs(Math.round(r.lvl)) : (r.lvl >= 0 ? '比旁边两个音响 ' : '比旁边两个音轻 ') + Math.abs(r.lvl).toFixed(1) + ' dB');
        if (typeof r.dt === 'number') a.push('和前一个音隔得' + (r.dt >= 0 ? '长了 ' : '短了 ') + Math.abs(Math.round(r.dt)) + ' 毫秒');
        return '第 ' + (r.i + 1) + ' 个' + (a.length ? a.join('，') : '');
      }).join('；') + '。' + (mt._watch.some(function (r) { return !r.missing && typeof r.lvl === 'number' && r.lvl < 0; }) ? '比旁边轻的只列出、不判（这一项查的是“不重一下”）。' : '') +
        (mt._wlegBreaks && mt._wlegBreaks.length && thUse.some(function (t) { return t.k === 'wleg'; }) ? ' 这几个音前面断开了：第 ' + mt._wlegBreaks.join('、') + ' 个。' : '') +
        (typeof mt._wbiasSigned === 'number' && mt._watch.length > 1 ? ' 平均' + (mt._wbiasSigned < 0 ? '早到 ' : '晚到 ') + Math.abs(Math.round(mt._wbiasSigned)) + ' 毫秒。' : '') + '</div>';
      if (mt._sections && mt._sections.length) {      // data-sections: each section's level against its written dynamic
        h += '<table class="pn-sec"><tr><th>小节</th><th>写的力度</th><th>测到的响度（和整首平均比，dB' + (mt._sectionsMidi ? '，由 MIDI 力度换算' : '') + '）</th></tr>' +
          mt._sections.map(function (r) { var w = r.rel === null ? 0 : Math.max(0, Math.min(60, 30 + r.rel * 3)); return '<tr><td>' + r.b0 + '–' + r.b1 + (r.tag === 'C' ? '（副歌）' : r.tag === 'V' ? '（主歌）' : '') + '</td><td>' + r.dyn + '</td><td>' + (r.rel === null ? '—' : '<span class="pn-bar" style="display:inline-block;width:' + w.toFixed(0) + 'px;height:8px;background:#4a7ab7;margin-right:6px;vertical-align:middle"></span>' + (r.rel >= 0 ? '+' : '') + r.rel.toFixed(1)) + '</td></tr>'; }).join('') + '</table>';
      }
      var wSet = {}; (mt._watch || []).forEach(function (r) { if (!r.missing) wSet[r.i] = r.k; });
      if (mt._dev && mt._dev.length) h += devChart(mt._dev, (mt._pairs || []).map(function (q, k) { return wSet[q[0]] !== undefined ? k : -1; }).filter(function (k) { return k >= 0; }));
      if (mode === 'drop' || mode === 'dyn' || mode === 'even') h += dbChart(mt._onsets.map(function (o) { return o.db; }), Object.keys(wSet).map(function (i) { return wSet[i]; }));
      if (cover && !peeked && !coverBrk) h += '<div class="pn-note">这一遍是遮住谱弹的（背谱）。</div>';
      if (mt.midi) h += '<div class="pn-note">这一遍用 MIDI 测（按键时刻、力度与松键时刻）。' + (autoVel ? '音量的标准按 1 dB ≈ ' + VEL_PER_DB + ' 个力度值换算成力度。' : '') + '</div>';
      if (mt._orn && mt._orn.some(function (r) { return !r.ok; })) h += '<div class="pn-note">' + mt._orn.filter(function (r) { return !r.ok; }).map(function (r) { return (r.kind === 'grace' ? '装饰音（第 ' : '琶音式和弦（第 ') + (r.i + 1) + ' 个音）' + r.why; }).join('；') + '。</div>';
      if (typeof mt.fills === 'number') h += '<div class="pn-note">填充：' + (mt.fills ? '落在 ' + mt.fills + ' 处句尾（第 ' + Object.keys(mt._fillWins || {}).map(function (w) { return ornFree[+w] ? ornFree[+w].bar : '?'; }).join('、') + ' 小节）' : '句尾没有听到填充') + (mt.fillout ? '；句尾以外多出来的音 ' + mt.fillout + ' 个（不打断节拍：填充只放在句尾留出的地方）' : '') + '。</div>';
      if (mt._cerr) { var cwT = chordRowsText(mt._cerr, mt._cfree), cSk = mt._cerr.filter(function (r) { return r.skip; }).map(function (r) { return r.tok; });
        h += '<div class="pn-note">和弦' + (mt._ckey ? '（按 ' + mt._ckey + ' 判）' : '') + (mt._cfree ? '（不看节拍，按先后对）' : '') + '：' + (cwT ? '弹错的——' + cwT : '都对') + '。' + (cSk.length ? '这几个和弦记号认不出，没判：' + cSk.join(' ') + '。' : '') + '</div>'; }
      if (mt._ped && mt._ped.some(function (r) { return !r.ok; })) h += '<div class="pn-note">踏板（按换、踩、放的地方从头数）：' + mt._ped.filter(function (r) { return !r.ok; }).map(function (r) { return '第 ' + (r.k + 1) + ' 处' + r.why; }).join('；') + '。</div>';
      if (skipped.length) h += '<div class="pn-note">' + (!hands2 || skipped.every(function (k) { return k === 'lhold' || k === 'ped' || k === 'lhit' || k === 'khit' || k === 'kerr' || k === 'cerr' || k === 'fillv' || k === 'grace' || k === 'roll' || k === 'vel' || k === 'wvel' || k === 'topv' || k === 'handv'; }) ? '只有麦克风时测不了：' : '两只手一起弹，麦克风测不了：') + skipped.map(function (k) { return k === 'topv' ? '最高的音比同时按下的其他音响多少' : k === 'handv' ? '右手比左手响多少' : k === 'vel' ? '力度值（音量起伏用上面的 dB 那一行）' : k === 'wvel' ? '盯住的音的力度值（用上面盯住的音的 dB 那一行）' : k === 'align' || k === 'alignmax' ? '同时落下的几个音差多少毫秒（差到 90 毫秒以上会听成两下，算多弹的音）' : k === 'cvel' ? '同时按下的几个音一样不一样响' : k === 'lhold' ? '左手的长音有没有按满' : k === 'lhit' ? '左手弹的音对不对' : k === 'khit' || k === 'kerr' ? '每一下按的键对不对（两只手的每个音）' : k === 'cerr' ? '和弦弹得对不对（回放这一遍听，照谱一个一个和弦核对）' : k === 'fillv' ? '填充比旋律轻多少' : k === 'grace' ? '装饰音按对了没有、离主音多远' : k === 'roll' ? '琶音式和弦是不是从低到高、拉开得合不合适' : k === 'ped' ? '踏板换得对不对（换的地方声音不断、也不糊）' : '长音有没有按满（另一只手还在响）'; }).join('；') + '。这几项弹完回放这一遍听，照检查表自查；连 MIDI 时自动测。</div>';
      if (!mt.midi && holdBoth && mt.hold !== null && mt.hold !== undefined) h += '<div class="pn-note">只有麦克风时，长音按满只听得出两只手一起松开的地方；只松开一只手（另一只手还在响）听不出，回放听一听。</div>';      // E205
      if (prepS && box._prepUsed !== null) h += '<div class="pn-note">准备了 ' + box._prepUsed + ' 秒' + (box._prepAuto ? '（准备时间到，自己开始的）' : '') + '。</div>';      // E22
      if (cTime) { var cs = Math.round(cTime.used / 1000); h += '<div class="pn-note">换算这份谱用了 ' + Math.floor(cs / 60) + ':' + ('0' + cs % 60).slice(-2) + '（限 ' + Math.round(cTime.lim / 60000) + ' 分钟' + (cTime.over ? (cTime.practice ? '，超过了' : '，超过了：这一遍记没合格') : '以内 ✓') + '）。</div>'; }
      res.innerHTML = h;
      if (mt._melH) res.appendChild(el('div', 'pn-note', '旋律（连 MIDI：照重配练习器交卷的那一首的旋律按先后对右手最上面的音，加的音不算错）：对了 ' + mt._melH.hit + ' / ' + mt._melH.n +
        (mt._melH.miss.length ? '；漏了第 ' + mt._melH.miss.slice(0, 12).join('、') + ' 个' : '') + (mt._melH.wrong.length ? '；弹错第 ' + mt._melH.wrong.slice(0, 12).join('、') + ' 个' : '') + '。'));      // E184
      keyDone();      // E102
      addPlayback();
      if (swVoid) {      // E35: not recorded; the item was played (a warm-up, not a cold start)
        if (passId && PN.records && PN.records.markPractice) PN.records.markPractice(passId, box.getAttribute('data-part') || null, box.hasAttribute('data-retest-only'), false, true);      // 7s E211: sv
        var mkV = box.getAttribute('data-mark'); if (mkV && PN.records && PN.records.markList) PN.records.markList(mkV);
      }
      else if (recordable()) { PN.records.attempt(passId, j.ok, recM(summarize(mt)), { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') }); PN.records.resultBar(res, passId, j.ok); }
      else noteNotRecorded();
      if (swVoid) j.ok = false;
      box._last = { metrics: mt, ok: j.ok, swVoid: swVoid };
      if (setDev) res.appendChild(el('div', 'pn-note', '这一题的平均偏差 ' + Math.round(mt.dev || 0) + ' 毫秒：不单独判，题组里的音合起来算（见题组下面）。'));      // E61
      if (box._onTake) box._onTake({ ok: j.ok, metrics: mt, rows: j.rows, cap: cap, setDev: setDev, midi: takeMidi(), plan: plan });      // 题组 (E195: the keys too); 7z3 ②: the grid
    }
    /* metrics from MIDI note-ons (ctx seconds): same keys as the microphone path; velocity spread instead of dB */
    function fromMidi(evs, ctx) {
      var outLat = (MT.audio.ctx && (MT.audio.ctx.outputLatency || 0)) + (MT.audio.ctx && MT.audio.ctx.baseLatency || 0);
      var orn = ctx.orn && ctx.gridTimes && ctx.gridTimes.length ? ctx.orn : null, ornR = null;
      if (orn && ((orn.grace && orn.grace.length) || (orn.roll && orn.roll.length))) { ornR = PN.ornMidi(evs, ctx, outLat, keysExp); evs = ornR.evs; }
      var ons = evs.map(function (e) { return { t: e.t - outLat, vel: e.vel, note: e.note }; });
      if (ctx.from !== undefined) ons = ons.filter(function (o) { return o.t >= ctx.from - 0.25 && o.t <= (ctx.to || 1e9) + 0.3; });
      var alignMs = null;
      var alignMax = null, cvel = null;
      if ((hands2 || cluster1) && ons.length) { var mc = PN.midiClusters(ons, 0.09); ons = mc.ons; alignMs = mc.align; alignMax = mc.alignmax; cvel = mc.cvel; }
      var overM = 0; if (ctx.limit && ons.length > ctx.limit) { overM = ons.length - ctx.limit; ons = ons.slice(0, ctx.limit); }
      var ts = ons.map(function (o) { return o.t; }), vels = ons.map(function (o) { return o.vel; });
      var mt = { midi: true, align: alignMs, alignmax: alignMax, cvel: cvel, over: overM, count: ons.length, vel: D.spread90(vels), _onsets: ons.map(function (o) { return { t: o.t, db: 20 * Math.log10(Math.max(1, o.vel) / 127) }; }) };
      if (mode === 'even') mt.cv = D.cv(ts);
      // balance (第 33 课): topv = in every group of keys struck together (data-hands="2" / data-cluster="1"), the highest key's velocity
      // minus the mean of the others, averaged (melody over its chord, the upper note of a third / sixth); handv = mean velocity of the
      // keys from data-split up (right hand) minus the mean of the keys below it (left hand), over the whole take
      var tvs = []; ons.forEach(function (o) { if (o.all && o.all.length > 1) { var tp = o.all.reduce(function (a, b) { return b.note > a.note ? b : a; }), rest = o.all.filter(function (x) { return x !== tp; }); tvs.push(tp.vel - rest.reduce(function (a, x) { return a + x.vel; }, 0) / rest.length); } });
      mt.topv = tvs.length ? tvs.reduce(function (a, x) { return a + x; }, 0) / tvs.length : null;
      var inWin = evs.map(function (e) { return { t: e.t - outLat, note: e.note, vel: e.vel }; }).filter(function (e) { return ctx.from === undefined || (e.t >= ctx.from - 0.25 && e.t <= (ctx.to || 1e9) + 0.3); });
      var rvs = inWin.filter(function (e) { return e.note >= lSplit; }), lvs = inWin.filter(function (e) { return e.note < lSplit; });
      mt.handv = rvs.length && lvs.length ? rvs.reduce(function (a, e) { return a + e.vel; }, 0) / rvs.length - lvs.reduce(function (a, e) { return a + e.vel; }, 0) / lvs.length : null;
      if (mode === 'dyn') { var st = [], dDown = box.getAttribute('data-dir') === 'down'; for (var i = 1; i < vels.length; i++) st.push(dDown ? vels[i - 1] - vels[i] : vels[i] - vels[i - 1]); mt.step = st.length ? Math.min.apply(null, st) : 0; }
      if (ctx.gridTimes && ctx.gridTimes.length) {
        var g = D.matchGrid(ts, ctx.gridTimes, ctx.tol || Math.min(0.2, 0.45 * (ctx.gridStep || 0.5)));
        var ad = g.dev.map(Math.abs); mt.dev = D.stats(ad).mean; mt._devN = ad.length; mt.maxdev = ad.length ? Math.max.apply(null, ad) : 0; mt.missing = g.missing; mt.extra = g.extra; mt._dev = g.dev; mt._pairs = g.pairs;
        mt.found = ctx.gridTimes.length ? (ctx.gridTimes.length - g.missing) / ctx.gridTimes.length : null;
        mt.missrun = D.missRun(ctx.gridTimes.length, g.pairs);
        mt.tail = D.tailCount(ts, g.pairs, ctx.gridTimes, ctx.tol || Math.min(0.2, 0.45 * (ctx.gridStep || 0.5)), orn);
        if (mode === 'even') mt.cv = D.cvGrid(ts, g.pairs);
        if (ctx.swing) D.swingInto(mt, g.pairs, ts, ctx.swing.triples);      // E35
        if (orn && orn.free && orn.free.length) {
          PN.ornFills(mt, ts, orn);
          // fillv: the written melody (the highest key of each written onset outside the windows, from data-split up) against the fill
          // notes (the fill onsets' keys, and keys added to a written onset inside a window) — the fills lighter than the melody
          var melV = [], filV = [];
          (mt._pairs || []).forEach(function (q) {
            var o = ons[q[1]]; if (!o) return; var all = o.all || [o];
            var wi = PN.ornFreeIndex(orn, ctx.gridTimes[q[0]]);
            if (wi >= 0) {
              // keys added to a written onset inside a window are fill notes too — and they make that window count in fills (a fill
              // on the same eighth as the left hand's open broken chord has no onset of its own; 阶段 5 W15, 第 45 课)
              var want = keysExp[q[0]];
              if (want) all.forEach(function (x) { if (want.indexOf(x.note) < 0) { filV.push(x.vel); mt._fillWins[wi] = 1; } });
            }
            else { var tp = all.reduce(function (a, b) { return b.note > a.note ? b : a; }); if (tp.note >= lSplit) melV.push(tp.vel); }
          });
          (mt._fillIdx || []).forEach(function (i) { var o = ons[i]; (o.all || [o]).forEach(function (x) { filV.push(x.vel); }); });
          var avg = function (a) { return a.reduce(function (s0, x) { return s0 + x; }, 0) / a.length; };
          mt.fillv = melV.length && filV.length ? avg(melV) - avg(filV) : null;
          mt.fills = Object.keys(mt._fillWins || {}).length;
          // align / alignmax measure the hands landing together: a fill key merged into a written onset inside a window is a separate
          // layer (60–90 ms after the left hand's eighth is normal there) — those onsets leave the two measures (阶段 5 W15)
          var spr = []; ons.forEach(function (o) { if (!o.all || o.all.length < 2 || PN.ornInFree(orn, o.t)) return; var tt = o.all.map(function (x) { return x.t; }); spr.push((Math.max.apply(null, tt) - Math.min.apply(null, tt)) * 1000); });
          if (mt.align !== null && mt.align !== undefined) { var sp2 = spr.slice().sort(function (a, b) { return a - b; }); mt.align = sp2.length ? sp2[Math.min(sp2.length - 1, Math.ceil(0.9 * sp2.length) - 1)] : 0; mt.alignmax = spr.length ? Math.max.apply(null, spr) : 0; }
        }
      }
      if (ornR) { mt.grace = ornR.grace; mt.roll = ornR.roll; mt._orn = ornR.rows; }
      // a bare * in data-expect (one hand's chord, 第 25 课低音—和弦) is not judged by pitch here either: present and in time counts as
      // right, as on the microphone (the chord's keys are judged by data-kexpect / khit); "*C4" (both hands together) still compares C4
      var expect0 = expect;
      if (expect.length && mode === 'pitch' && box.getAttribute('data-oct') === '1' && !mt._pairs) {      // E172: an octave off as a whole
        var shM = D.octFit(ons.map(function (o) { return o.note; }), expect);
        if (shM) { expect = expect.map(function (e) { return typeof e === 'number' ? e + shM : e; }); mt.octShift = shM; }
      }
      if (expect.length) {
        var pr = mt._pairs || D.align(ons.map(function (o) { return o.note; }), expect), hits = 0, pjH = 0, wrongM = 0;
        var okIdx = {};
        pr.forEach(function (q) {
          var o = ons[q[1]], e = expect[q[0]];
          // inside a fill window a fill note may be the highest key of the onset: the written note only has to be among its keys
          var inW = orn && ctx.gridTimes && PN.ornInFree(orn, ctx.gridTimes[q[0]]) && o && o.all && o.all.some(function (x) { return x.note === e; });
          if (o && ((e === null && together[q[0]]) || o.note === e || inW)) { hits++; okIdx[q[0]] = 1; if (e !== null) pjH++; }
          else if (o && e !== null && e !== undefined) wrongM++;
        });
        mt.pwrong = wrongM;
        mt.hit = hits / expect.length; mt.err = (expect.length - hits) + (mt.extra || 0);
        // data-lonly="5 9 …" (pn-sight): 1-based notes where only the left hand strikes (the right hand holds) — a wrong or missing note
        // there is the LEFT hand's, counted by lerr below (data-err-both); not counted twice (阶段 4 R2B)
        var lonlyA = (box.getAttribute('data-lonly') || '').split(/\s+/).filter(Boolean).map(function (x) { return +x - 1; });
        mt._lonlyMiss = lonlyA.filter(function (i) { return i >= 0 && i < expect.length && !okIdx[i]; }).length;
        mt.perr = expect.filter(function (e) { return e !== null && e !== undefined; }).length - pjH;      // MIDI judges every note with a name
      }
      expect = expect0;
      if (watch.length) {      // data-watch on MIDI: velocity (wvel), velocity as dB (wdb, the same scale as the MIDI accent), interval (wdev)
        var wpM = mt._pairs || pr || ons.map(function (o, k) { return [k, k]; }), nomM = PN.watchNominal(ctx.gridTimes, ts, mode === 'even');
        var tOf = function (k) { return ons[k].t; };
        var wv = PN.watchNotes(wpM, watch, function (k) { return ons[k] ? ons[k].vel : null; }, tOf, nomM);
        var wd = PN.watchNotes(wpM, watch, function (k) { return ons[k] ? 20 * Math.log10(Math.max(1, ons[k].vel) / 127) : null; }, tOf, nomM);
        mt.wvel = wv.lvl; mt.wdb = wd.lvl; mt.wdev = wv.dt; mt.wbias = wv.bias === null ? null : Math.abs(wv.bias); mt._wbiasSigned = wv.bias;
        mt._watch = wv.rows.map(function (r, x) { return { i: r.i, k: r.k, missing: r.missing, lvl: r.lvl, dt: r.dt, db: wd.rows[x].lvl }; });
      }
      if (ctx.gridBeat && mt._pairs && mt._pairs.length) {      // MIDI accent: the same bar-by-bar measure, velocity as dB
        // 阶段 7 第 2e 批 E58: the keys struck together count with their mean velocity (it was the loudest key: a bass note against the
        // loudest key of the chord); 6/8, 12/8: the first eighth against 2 3 5 6, and acc4 (1 against 4)
        var vdbM = function (k) { var o = ons[k]; return o ? 20 * Math.log10(Math.max(1, o.avel || o.vel) / 127) : null; };
        if (ctx.gridEighth) { var acc8 = PN.barAccentC(mt._pairs, ctx.gridEighth, ctx.gridBar, vdbM); if (acc8.accent !== null) mt.accent = acc8.accent; if (acc8.acc4 !== null) mt.acc4 = acc8.acc4; }
        else { var acm = PN.barAccent(mt._pairs, ctx.gridBeat, ctx.gridBar, vdbM); if (acm !== null) mt.accent = acm; }
      }
      // key releases (MIDI note-off): exact legato / non-legato and "long notes held for their value"
      var offs = (midiOff || []).map(function (e) { return { t: e.t - outLat, note: e.note }; });
      function releaseOf(o) { var r = null; offs.forEach(function (f) { if (r === null && f.note === o.note && f.t > o.t - 0.001) r = f.t; }); return r; }
      ons.forEach(function (o) { o.rel = releaseOf(o); });
      // wleg (MIDI): the watched notes (data-watch) are joined legato to the note before them — the previous key is still down when
      // the watched one is struck (15 ms grace). For the hand-over points of 第 35 课 两手接力 (阶段 4 R2B), where leg>=0.9 let one
      // of the four hand-overs break; the result lists the breaks
      if (watch.length && (mt._pairs || pr)) {
        var atL = {}; (mt._pairs || pr).forEach(function (q) { atL[q[0]] = q[1]; });
        var nL = 0, okL = 0, brk = [];
        watch.forEach(function (wi) {
          var k1 = atL[wi], k0 = atL[wi - 1]; if (k1 === undefined || k0 === undefined) return;
          var cur = ons[k1], prev = ons[k0]; if (!cur || !prev || prev.rel === null) return;
          nL++; if (prev.rel >= cur.t - 0.015) okL++; else brk.push(wi + 1);
        });
        if (nL) { mt.wleg = okL / nL; mt._wlegBreaks = brk; }
      }
      if (ons.length >= 2) {
        var gp = 0, nn = 0, durs = [];
        for (var k = 0; k + 1 < ons.length; k++) {
          if (ons[k].rel === null) continue; nn++; if (ons[k].rel < ons[k + 1].t - 0.015) gp++;
          var iv = ons[k + 1].t - ons[k].t; if (iv > 0.05) durs.push((ons[k].rel - ons[k].t) / iv);
        }
        if (nn) { mt.gap = gp / nn; mt.leg = 1 - mt.gap; }
        // dur (MIDI): how long the keys are held, as a share of the time to the next note — nine notes in ten at most this much
        // (断奏 "只响一半或更短": dur<=0.6; a non-legato 落—放 is ~0.8–0.9, which gap>=0.9 alone lets pass; 阶段 4 审稿)
        if (durs.length) { durs.sort(function (a, b) { return a - b; }); mt.dur = durs[Math.min(durs.length - 1, Math.floor(0.9 * (durs.length - 1) + 0.5))]; }
      }
      if (ctx.longNotes && ctx.longNotes.length && mt._pairs) {
        var held = 0, cnt = 0;
        ctx.longNotes.forEach(function (ln) {
          var q = mt._pairs.filter(function (x) { return x[0] === ln.i; })[0]; if (!q) return;
          var o = ons[q[1]]; if (!o) return; cnt++;
          var end = o.rel === null ? (ctx.to || o.t) : o.rel;
          if (end - o.t >= (ln.need || 0.85) * ln.dur) held++;
        });
        mt.hold = cnt ? held / cnt : null;
      }
      if (pedalSpec && ctx.gridTimes && ctx.gridTimes.length) {
        // where the pedal must change: data-pedal="bar" = every bar's first expected note; or 1-based indices of expected notes
        var idx = [];
        var pk = [];      // per point: 's' segment start, 'c' change, 'r' release ("/N")
        if (pedalSpec === 'bar') { (ctx.gridBar || []).forEach(function (b, i) { if (ctx.gridBeat && ctx.gridBeat[i] === 0 && idx.every(function (j) { return ctx.gridBar[j] !== b; })) { idx.push(i); pk.push('c'); } }); }
        else pedalSpec.split(/\s+/).filter(Boolean).forEach(function (x) { var rl = x.charAt(0) === '/', i = +(rl ? x.slice(1) : x) - 1; if (i >= 0 && i < ctx.gridTimes.length) { idx.push(i); pk.push(rl ? 'r' : 'c'); } });
        pk = pk.map(function (q, j) { return q === 'r' ? 'r' : (j === 0 || pk[j - 1] === 'r') ? 's' : 'c'; });
        var ccs = (midiCC || []).map(function (e) { return { t: e.t - outLat, val: e.val }; });
        // measured from the moment the chord was actually struck (its matched onset), else from the beat
        var tAt = idx.map(function (i) { var q = (mt._pairs || []).filter(function (x) { return x[0] === i; })[0]; return q && ons[q[1]] ? ons[q[1]].t : ctx.gridTimes[i]; });
        // when did the hand let go of the lowest key struck at each change (MIDI note-off): it must stay down until the pedal is down again
        var relAt = tAt.map(function (T) {
          var at = evs.filter(function (e) { return Math.abs(e.t - outLat - T) <= 0.09; }); if (!at.length) return null;
          var low = at.reduce(function (a, b) { return b.note < a.note ? b : a; }), lowOn = low.t - outLat;
          var off = offs.filter(function (f) { return f.note === low.note && f.t > lowOn; })[0]; return off ? off.t : null;
        });
        var pw = (box.getAttribute('data-pedal-win') || '').split(/\s+/).filter(Boolean).map(Number), pwin = pw.length === 2 ? [pw[0] / 1000, pw[1] / 1000] : null;
        var pdm = +(box.getAttribute('data-pedal-down') || 0);
        var pc = PN.pedalChanges(ccs, tAt, 60 / bpm, pwin, relAt, { kinds: pk, downMax: pdm ? pdm / 1000 : 0, end: ctx.to ? ctx.to + 0.3 : null });
        mt.ped = pc.ped; mt._ped = pc.rows;
      }
      if (lpattern && ctx.from !== undefined) {
        var lons, loffs;
        if (lhandLow) {      // data-lhand="low": in every group of keys struck within 90 ms the lowest is the left hand's (both hands may use the same key)
          var srt = evs.map(function (e) { return { t: e.t - outLat, note: e.note }; }).sort(function (a, b) { return a.t - b.t; }), grs = [], gcur = null;
          srt.forEach(function (o) { if (gcur && o.t - gcur[0].t <= 0.09) gcur.push(o); else { gcur = [o]; grs.push(gcur); } });
          lons = grs.map(function (g) { return g.reduce(function (a, b) { return b.note < a.note ? b : a; }); });
          loffs = offs;
        } else { lons = evs.filter(function (e) { return e.note < lSplit; }).map(function (e) { return { t: e.t - outLat, note: e.note }; }); loffs = offs.filter(function (f) { return f.note < lSplit; }); }
        var lpn0 = patternNotes(lpattern, 60 / bpm, mi.beatNote, swingOn), ltol = Math.min(0.2, 0.45 * (ctx.gridStep || 0.5));
        mt.lhold = PN.leftHold(lons, loffs, lpn0, ctx.from, ltol, (ctx.to || 0) + 0.3, +(box.getAttribute('data-lhold-early') || 0));
        if (lexpect.length) {
          mt.lhit = PN.leftHit(lons, lpn0, lexpect, ctx.from, ltol, null, null, box.getAttribute('data-lpc') === '1');
          // data-err-both="1" (视奏): the left hand's wrong / missing notes count in err too — "错音、漏音、多弹合计 ≤ 3" means both hands
          if (box.getAttribute('data-err-both') === '1' && mt.lhit !== null && mt.err !== undefined) {
            var nLx = lexpect.filter(Boolean).length; mt.lerr = Math.round((1 - mt.lhit) * nLx); mt.err += mt.lerr - (mt._lonlyMiss || 0);
          }
        }
      }
      if (keysExp.length && pattern && ctx.from !== undefined) {
        var kons = evs.map(function (e) { return { t: e.t - outLat, note: e.note }; }), kc = {};
        mt.khit = PN.leftHit(kons, patternNotes(pattern, 60 / bpm, mi.beatNote, swingOn), keysExp, ctx.from, Math.min(0.2, 0.45 * (ctx.gridStep || 0.5)), kc,
          orn && orn.free && orn.free.length ? function (T) { return PN.ornInFree(orn, T); } : null);
        // kerr = the onsets whose keys are not exactly right (wrong, missing, or a key too many there) + the extra onsets between
        // them: ONE count for "错音、漏音、多弹合计 ≤ N" on MIDI (阶段 4 修改核对: khit and extra judged apart let "a wrong LH key +
        // one extra note" pass err<=1 / khit>=0.99, and made "one extra note only" fail khit + extra<=0)
        if (kc.n) mt.kerr = (kc.n - kc.right) + (mt.extra || 0);
      } else if (keysExp.length && !pattern) {      // data-mode="even" (no pattern, 两只手的音阶): the i-th group of keys (within 90 ms)
        var grK = PN.midiClusters(evs.map(function (e) { return { t: e.t - outLat, note: e.note, vel: e.vel }; }), 0.09).ons, rk = 0, nk = 0;
        keysExp.forEach(function (want, i) {
          if (!want) return; nk++; var g = grK[i]; if (!g) return;
          var got = (g.all || [g]).map(function (x) { return x.note; }).sort(function (a, b) { return a - b; }), w = want.slice().sort(function (a, b) { return a - b; });
          if (got.length === w.length && got.every(function (x, k) { return x === w[k]; })) rk++;
        });
        mt.khit = nk ? rk / nk : null;
      }
      if (cexpS) {      // data-cexpect (阶段 6 E12)
        var crM = chordsOf(evs, offs, outLat, ctx);
        if (crM) { mt.cerr = crM.err; mt._cerr = crM.rows; mt._ckey = crM.keyName; mt._cfree = crM.free; }
      }
      return mt;
    }
    function summarize(mt) { var o = {}; ['dev', 'maxdev', 'cv', 'db', 'step', 'hit', 'cents', 'tempo', 'count', 'gap', 'leg', 'hold', 'lhold', 'lhit', 'khit', 'kerr', 'perr', 'ped', 'err', 'accent', 'acc4', 'align', 'alignmax', 'cvel', 'wdb', 'wvel', 'wdev', 'topv', 'handv', 'fills', 'fillout', 'fillv', 'grace', 'roll', 'found', 'missrun', 'tail', 'pwrong', 'cerr', 'swingin', 'swingmed', 'swingn'].forEach(function (k) { if (mt[k] !== undefined && mt[k] !== null) o[k] = Math.round(mt[k] * 1000) / 1000; }); o.bpm = bpm; return o; }
    var midiTh = parseThresh(box.getAttribute('data-midi-thresh') || '');
    // data-mic-thresh (阶段 5 W14, 第 43 课): what the MICROPHONE alone can judge in a texture it cannot count (several notes held
    // and ringing under running sixteenths: with real piano samples a correct take lost 30 of 176 onsets) — used INSTEAD of
    // data-thresh when there is no MIDI; the missing / extra budget (data-allow) is not checked then; found = the share of the written
    // notes heard at their time (a stop, a lost passage still fail: write e.g. found>=0.75); the pitches and the count are self-checked
    var micTh = box.getAttribute('data-mic-thresh') ? parseThresh(box.getAttribute('data-mic-thresh')) : null;
    var lpattern = box.getAttribute('data-lpattern') || '', lSplit = 60, pedalSpec = box.getAttribute('data-pedal') || '';
    /* 7s E205 (第 74 课 ★: I 要按满两小节，只有麦克风时查不出): with two hands the microphone does not judge hold (the other hand
       still sounds) — except where both hands play one rhythm (data-lpattern the same as data-pattern: every note a chord of both
       hands) and data-mic-thresh asks for hold: a chord let go by both hands (the dampers down) is heard; one hand let go is not
       (counted as held). Before a different chord the hand may leave data-lhold-early beats early, as lhold */
    var patTok = function (x) { return String(x || '').replace(/\|/g, ' ').split(/\s+/).filter(Boolean).join(' '); };
    var holdBoth = hands2 && !!lpattern && patTok(lpattern) === patTok(pattern) && !!micTh && micTh.some(function (t) { return t.k === 'hold'; });
    function longNotesFor(pn) {      // the pattern's long notes (half notes and longer) for hold
      var out = [], lE = holdBoth ? +(box.getAttribute('data-lhold-early') || 0) : 0;      // E205
      pn.forEach(function (q, qi) {
        if (q.len < 8) return;
        // a long note followed at once by the SAME key must be released a little early to re-strike it: ask 70 % instead of 85 %
        // without data-expect the pattern is played on ONE key, so a following note is always a re-strike of the same key
        var sameKey = expect.length ? (expect.length > qi + 1 && expect[qi] != null && expect[qi + 1] === expect[qi]) : true;
        var nx = pn[qi + 1], same = !!(nx && sameKey && Math.abs(nx.t - (q.t + q.dur)) < 0.02);
        out.push({ i: qi, dur: q.dur, need: same ? 0.7 : (lE > 0 && nx ? Math.min(0.85, (q.len - 4 * lE) / q.len - 0.05) : 0.85) });
      });
      return out;
    }
    // 第 45 课 (阶段 5 W15): data-free="4:3-4.5 8:3-4.5" fill windows (bar:beat-from–beat-to, 1-based, end not included; notes there that
    // are not written are fills, not extra notes); data-grace="5 12" (1-based written notes with a grace just before; data-gexpect="C#5 F#4"
    // their keys, MIDI); data-roll="3 9" (rolled chords, timed by the last key)
    var ornFree = (box.getAttribute('data-free') || '').split(/\s+/).filter(Boolean).map(function (tok) { var m = /^(\d+):([\d.]+)-([\d.]+)$/.exec(tok); return m ? { bar: +m[1], f: +m[2], t: +m[3] } : null; }).filter(Boolean);
    var ornIdx = function (a) { return (box.getAttribute(a) || '').split(/\s+/).filter(Boolean).map(function (x) { return Math.round(+x) - 1; }).filter(function (i) { return i >= 0; }); };
    // 第 6 批之后 E110 ① (W20): data-roll="~29" — that chord may be rolled or not (a block ending allowed): gathered as a roll (its keys
    // at the last one's time) but not judged (no roll row); "3 ~29": 3 must be rolled, 29 either way
    var ornGrace = ornIdx('data-grace'), rollToks = (box.getAttribute('data-roll') || '').split(/\s+/).filter(Boolean);
    var ornRoll = rollToks.map(function (x) { return Math.round(+x.replace(/^~/, '')) - 1; }).filter(function (i) { return i >= 0; });
    var ornRollOpt = rollToks.filter(function (x) { return /^~/.test(x); }).map(function (x) { return Math.round(+x.slice(1)) - 1; }).filter(function (i) { return i >= 0; });
    var ornGexp = (box.getAttribute('data-gexpect') || '').split(/\s+/).filter(Boolean).map(function (n) { try { return MT.midi(n.replace('♯', '#').replace('♭', 'b')); } catch (e) { return null; } });
    function ornCtx(ctx) {
      if ((!ornFree.length && !ornGrace.length && !ornRoll.length) || ctx.from === undefined) return null;
      var bd = 60 / bpm, per = mi.beats;
      return { free: ornFree.map(function (w) { return { t0: ctx.from + ((w.bar - 1) * per + (w.f - 1)) * bd, t1: ctx.from + ((w.bar - 1) * per + (w.t - 1)) * bd, lab: w.bar }; }),
        grace: ornGrace, gexp: ornGexp, roll: ornRoll, rollOpt: ornRollOpt };
    }
    // data-watch="4 13": 1-based numbers of the expected notes to watch on their own (wdb / wvel / wdev; see PN.watchNotes)
    var watch = (box.getAttribute('data-watch') || '').split(/\s+/).filter(Boolean).map(function (x) { return Math.round(+x) - 1; }).filter(function (i) { return i >= 0; });
    var lexpect = (box.getAttribute('data-lexpect') || '').split(/\s+/).filter(Boolean).map(function (tok) {
      try { return tok.split('+').map(function (n) { return MT.midi(n.replace('♯', '#').replace('♭', 'b')); }); } catch (e) { return null; } });
    // data-kexpect = the keys of EVERY note of data-pattern ("C4+E4+G4 …", * = not checked; like data-lexpect but for all keys, no
    // split): one hand playing chords; khit = share of the notes whose keys struck within ±tol are exactly those (MIDI only)
    var keysExp = (box.getAttribute('data-kexpect') || '').split(/\s+/).filter(Boolean).map(function (tok) {
      if (tok === '*') return null;
      try { return tok.split('+').map(function (n) { return MT.midi(n.replace('♯', '#').replace('♭', 'b')); }); } catch (e) { return null; } });
    try { if (box.getAttribute('data-split')) lSplit = MT.midi(box.getAttribute('data-split').replace('♯', '#').replace('♭', 'b')); } catch (e) { }
    var lhandLow = box.getAttribute('data-lhand') === 'low';
    /* data-cexpect (阶段 6 E12): the chords, judged on MIDI (cerr = how many are wrong; the microphone skips it): "C G Am F" one bar
       each, "C*2" two bars, "C:2" two beats, or the chart's bars "| C | Am F |" (a bar's chords share it); numbers "1 5 6m 4" with
       data-key (a key, or "chart": the key the page's pn-chart has drawn and is "现在弹"); data-timing="free": not by the beat grid,
       the chords in order (a ritardando ending; a 题组's 回放自查 question measures nothing else) */
    function cexpList() {
      if (!cexpS || !PN.chordInfo) return null;
      var tonic = null, from0 = null, keyName = '', cexpU = cexpS;
      if (askC) { if (!ask.cx) return null; cexpU = ask.cx; }      // E148
      else if (harmC) { cexpU = harmCx(); if (!cexpU) return null; }
      else if (cexpS === 'chart') {      // E24: the chart's own chords, already in the key played
        var cc = PN.chartChords ? PN.chartChords(chartId || undefined) : null; if (!cc || !cc.list.length) return null;
        cexpU = cc.bars ? '| ' + cc.bars.map(function (b) { return b.join(' '); }).join(' | ') + ' |' : cc.list.join(' ');
        tonic = cc.tonic; keyName = cc.name;
      }
      else if (ckeyS === 'chart') { var ck = chartKeyOf(); if (ck) { tonic = ck.tonic; from0 = ck.orig; keyName = ck.name; } }
      else if (ckeyS) { tonic = PN.keyTonic(ckeyS); keyName = PN.zhKey(tonic, /m$/.test(ckeyS)); }
      var flat = tonic !== null ? PN.flatKey(tonic) : /[A-G][b♭]/.test(cexpU), per = mi.beats, out = [], beat = 0;
      function add(tok, nb) {
        var sym = /^[b♭#♯]?[1-7]/.test(tok) ? PN.numChord(tok, tonic === null ? 0 : tonic, flat) : (from0 !== null && from0 !== tonic ? moveSym(tok, from0, tonic, flat) : tok);
        var bar0 = Math.floor(beat / per + 1e-6);
        var inf = sym ? PN.chordInfo(sym) : null; if (cNeed9) inf = PN.chordNeed9(inf);      // E187
        out.push({ tok: tok, sym: sym, info: inf, b0: beat, nb: nb, bar: bar0 + 1, beat: Math.round((beat - bar0 * per) * 100) / 100 + 1 });
        beat += nb;
      }
      if (cexpU.indexOf('|') >= 0) cexpU.split('|').map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (cell) { var ts = cell.split(/\s+/); ts.forEach(function (tk) { add(tk, per / ts.length); }); });
      else cexpU.split(/\s+/).forEach(function (tk) { var m = /^(.+?)(?:\*([\d.]+)|:([\d.]+))?$/.exec(tk); add(m[1], m[2] ? +m[2] * per : m[3] ? +m[3] : per); });
      return { list: out, flat: flat, keyName: keyName };
    }
    function chordsOf(evs0, offs0, outLat, ctx, forceFree) {      // offs0: latency already removed
      var ce = cexpList(); if (!ce || !ce.list.length) return null;
      if (ornRoll.length && pattern) {      // data-roll: that chord is rolled (by order its landing is 0.3 s long; by the beat grid PN.ornMidi has gathered its keys)
        var pnB = patternNotes(pattern, 1, mi.beatNote, swingOn);
        ornRoll.forEach(function (ri) { var q0 = pnB[ri]; if (q0) ce.list.forEach(function (s0) { if (q0.t >= s0.b0 - 1e-6 && q0.t < s0.b0 + s0.nb - 1e-6) s0.roll = true; }); });
      }
      var from = ctx && ctx.from !== undefined ? ctx.from : null, free = cFree || forceFree || from === null, bd = 60 / bpm;
      var ons = evs0.map(function (e) { return { t: e.t - outLat, note: e.note }; }).filter(function (e) { return from === null || (e.t >= from - 0.25 && (free || e.t <= (ctx.to || 1e9) + 0.3)); });
      if (cPush && !free) ons = pushOnTime(ons, ce.list, from, bd);
      var tensA = PN.tensionsOf(box.getAttribute('data-tensions'));      // E36
      var r = free ? PN.chordOrder(ons, offs0, ce.list, { split: lSplit, flat: ce.flat, tensions: tensA })
        : PN.chordCheck(ons, offs0, ce.list.map(function (s0) { return { t0: from + s0.b0 * bd, t1: from + (s0.b0 + s0.nb) * bd, info: s0.info, tok: s0.tok, sym: s0.sym, bar: s0.bar, beat: s0.beat }; }),
          { split: lSplit, tol: Math.min(0.2, 0.45 * (ctx.gridStep || 0.5)), flat: ce.flat, tensions: tensA });
      r.keyName = ce.keyName; r.free = free; return r;
    }
    /* 第 5 批 E84b: data-push="1" (第 62、63 课: 推拍 may be chosen) — a pushed chord's keys (PN pushIdx) count where the chord is
       written, by the beat grid: the bar before has not got them, and this one has its bass and chord on beat 1. Without it a push is
       one or two chords wrong, as the pages before (第 57 课 wants the chords on the beat). */
    function pushOnTime(ons, list, from0, bd0) {
      var o2 = ons.slice().sort(function (a, b) { return a.t - b.t; }), cl = [], ns = [], gi = [], mv = {};
      o2.forEach(function (e) { if (!cl.length || e.t - cl[cl.length - 1] > 0.09) { cl.push(e.t); ns.push([]); } ns[ns.length - 1].push(e.note); gi.push(cl.length - 1); });
      var sps = list.map(function (s0) { return { b0: s0.b0, nb: s0.nb, pcs: s0.info ? s0.info.pcs : null, bass: s0.info ? s0.info.bass : null }; });
      for (var k = 1; k < sps.length; k++) { var pi = pushIdx(cl, ns, sps, k, from0, bd0); if (pi >= 0) mv[pi] = from0 + sps[k].b0 * bd0; }
      return o2.map(function (e, i) { return mv[gi[i]] !== undefined ? { t: mv[gi[i]], note: e.note } : e; });
    }
    function chordRowsText(rows, free) {
      return rows.filter(function (r) { return !r.ok && !r.skip; }).map(function (r) {
        var lab = /^[b♭#♯]?[1-7]/.test(r.tok) ? r.tok + '（' + chordSymZh(r.sym) + '）' : chordSymZh(r.sym) + (r.tok !== r.sym ? '（原调写 ' + chordSymZh(r.tok) + '）' : '');
        return (free || !r.bar ? '第 ' + (r.i + 1) + ' 个和弦 ' : '第 ' + r.bar + ' 小节' + (r.beat > 1 ? '第 ' + r.beat + ' 拍' : '') + ' ') + lab + '：' + r.why.join('，') + (r.got ? '（按了 ' + r.got + '）' : '');
      }).join('；');
    }
    // data-cover="1" (背谱): from the start of a take a full-screen cover hides the page (only the bar count and a stop button);
    // leaving the page during the take (switching apps, tabs: visibilitychange) = the score was looked at: the take only counts as practice
    var cover = box.getAttribute('data-cover') === '1', coverEl = null, peeked = false;
    function onVis() { if (document.hidden) peeked = true; }
    function openCover() {
      if (!cover) return;
      peeked = false; coverBrk = null;
      coverEl = el('div', 'pn-cover'); coverEl.setAttribute('role', 'dialog');
      coverEl.appendChild(el('div', 'pn-cover-t', '背谱：谱已经遮住'));
      var cst = el('div', 'pn-cover-st', (status.textContent || '预备……').replace('■ 停止', '■ 停下')); coverEl.appendChild(cst);      // 7l E175: the cover's own button
      var cb = el('button', 'pn-btn big', '■ 停下'); cb.onclick = function () { finish(); }; coverEl.appendChild(cb);
      coverEl.appendChild(el('div', 'pn-cover-n', '这一遍里不要切走页面：切走了，这一遍只算练习。'));
      document.body.appendChild(coverEl);
      document.addEventListener('visibilitychange', onVis);
    }
    function coverStatus(t) { if (coverEl) { var q = coverEl.querySelector('.pn-cover-st'); if (q) q.textContent = String(t).replace('■ 停止', '■ 停下'); } }      // E175 (W22): the status says the button of the cover
    function closeCover() { if (coverEl) { coverEl.remove(); coverEl = null; } document.removeEventListener('visibilitychange', onVis); }
    function start() {
      if (gone()) { killGone(); return; }      // E206
      takeSeq++;      // E210: a re-measure offered for the last take is no longer it
      chartSync();      // E24
      status.textContent = '正在打开麦克风……';
      var rbt = reviewBpmToday();
      if (rbt && !userTempo && bpm !== rbt) { bpm = rbt; headEl.textContent = headWith(rbt) + ' · 今天是复习'; }
      var cn = PN.records ? PN.records.coldNote(passId, box.getAttribute('data-part')) : '';
      midiEv = null;
      // 7z3 ⑤: the recording box (free: recorded, not judged — singing, playing along a record) takes no MIDI: its playback is the
      // microphone's recording, voice and record and all, MIDI connected or not
      if (mode !== 'free' && PN.midi && PN.midi.connected && PN.midi.trusted() !== false) { midiEv = []; midiOff = []; midiCC = []; unMidi = PN.midi.on(function (ev) { if (ev.type === 'on') midiEv.push(ev); else if (ev.type === 'off') midiOff.push(ev); else if (ev.type === 'cc' && ev.cc === 64) midiCC.push(ev); }); }
      midiWOff(); if (midiEv && PN.midi.watch) midiW = PN.midi.watch(onMidiGone);      // 7z3: a take judged on MIDI
      var midiDis = !midiEv && mode !== 'free' && PN.midi && PN.midi.connected && PN.midi.trusted() === false;      // 7z4: as it was at the start
      var micGo = function (noMic) {      // the take, once the microphone is open (7z4: noMic — it could not be opened; MIDI only)
        if (gone()) { killGone(); return; }      // E206: taken off the page while the microphone was opening
        if (midiW && midiW.hit) { midiStop(); return; }      // 7z3: MIDI went away while the microphone was opening
        var c = MT.audio.ensure();
        nomicN.style.display = noMic ? '' : 'none';      // 7z4
        rec = noMic ? noMicRec(c) : PN.mic.record(mode === 'free' ? { lite: true } : undefined); watchOn(); brkOn();      // E228; 7z3 ⑦: the recording box's lite take
        if (cn) setTimeout(function () { status.textContent = cn + ' ' + status.textContent; }, 0);
        bGo.textContent = '■ 停止'; bGo.classList.add('rec'); if (bPain) bPain.style.display = '';
        openCover();
        setLevel();
        if (mode === 'free') {      // 7z3 ③ ⑦
          plan = null; freeWarned = false;
          autoStop = setTimeout(finish, FREE_MAX * 1000);
          if (freeMetOn()) {
            met = new PN.Metro({ bpm: bpm, meter: meter, sub: 1, accent: true, countIn: countIn, silentFn: function () { return !freeMetCb.checked; },      // the tick box, live
              onTick: function (inf) { if (inf.sub !== 0 || inf.beat !== 0 || freeWarned) return; status.textContent = inf.countIn ? '预备……' : '正在录音' + (freeMetCb.checked ? '（节拍器开着）' : '') + ' · 第 ' + (inf.bar + 1) + ' 小节'; } });
            met.start(); status.textContent = countIn ? '预备……' : '正在录音（节拍器开着）……';
          } else status.textContent = '正在录音……';
          return;
        }
        if (mode === 'drop' || mode === 'dyn' || (mode === 'pitch' && !box.hasAttribute('data-bpm'))) {
          plan = null; status.textContent = mode === 'pitch' ? '正在录音：' + (box.getAttribute('data-verb') || '弹') + '完按“■ 停止”。' : '正在录音：' + (box.getAttribute('data-verb') || '弹') + ' ' + nDrops + ' 次，' + (box.getAttribute('data-verb') || '弹') + '完按“停止”。';      // 阶段 7 第 2c 批: pitch without data-bpm (第 62 课凭耳朵弹) has no count
          return;
        }
        var sil = silent.length === 2 && silent[0] ? silent : null;
        if (mode === 'echo') { startEcho(c); return; }
        if (mode === 'qa') { startQA(c); return; }
        if (mode === 'cards') { startCards(c); return; }
        if (mode === 'perform' && !perfBars) bars = Math.ceil(Math.max(1, +(box.getAttribute('data-max') || 10)) * 60 / (mi.beats * 60 / bpm));      // E34
        met = new PN.Metro(Object.assign(selfTake || perfOff ? { silentFn: function () { return true; } } : {}, { bpm: bpm, meter: meter, sub: 1, accent: true, countIn: intro ? intro.bars : countIn, silent: sil, hi: true, lead: intro ? 0.8 : 0,      // E202: 0.65 s more of the room before the band
          onTick: function (inf) { if (inf.sub !== 0 || inf.beat !== 0) return; status.textContent = inf.countIn ? (intro ? '乐队引子……' : '预备……') : '第 ' + (inf.bar + 1) + (mode === 'perform' && !perfBars ? ' 小节（弹完点“■ 停止”）' : ' / ' + bars + ' 小节'); coverStatus(status.textContent); } }));      // 题组 · 回放自查: silent after the intro
        met.start();
        introV = [];
        var bandT = [];      // E202: the band's note attacks (ctx seconds)
        if (intro && PN.bandEvents) {      // the intro bars, from the first count-in beat
          PN.bandEvents({ style: intro.style, prog: intro.prog, key: intro.key, bpm: bpm, bars: intro.bars }).forEach(function (e) {
            if (e.perc) introV.push(MT.audio.perc(e.perc, met.t0 + e.t, e.vel)); else { introV.push(MT.audio.tone(MT.freq(e.m), met.t0 + e.t, e.d, { vel: e.vel })); bandT.push(met.t0 + e.t); }
          });
        }
        var beatDur = 60 / bpm, perBar = mi.beats, firstBeat = met.beatTime(0);
        var grid = [], step, gridBeat = [], gridBar = [];
        var longNotes = null;
        if (pattern) {
          var pn = patternNotes(pattern, beatDur, mi.beatNote, swingOn);
          grid = pn.map(function (q) { return firstBeat + q.t; }); step = beatDur / 2;
          // beat inside the bar of every expected note (-1 = off the beat): for the accent metric
          gridBeat = pn.map(function (q) { var b = q.t / beatDur; return Math.abs(b - Math.round(b)) < 0.02 ? Math.round(b) % perBar : -1; });
          gridBar = pn.map(function (q) { return Math.floor(q.t / beatDur / perBar + 1e-6); });
          var gridEighth = mi.compound ? eighthsOf(pn, beatDur, perBar) : null;      // E58
          longNotes = longNotesFor(pn);
        }
        else {
          var per = mi.beats * sub; step = beatDur / sub;
          for (var i = 0; i < bars * per; i++) { grid.push(firstBeat + i * step); gridBeat.push(i % sub === 0 ? Math.floor(i / sub) % mi.beats : -1); gridBar.push(Math.floor(i / per)); }
          if (expect.length && expect.length < grid.length) { grid = grid.slice(0, expect.length); gridBeat = gridBeat.slice(0, expect.length); gridBar = gridBar.slice(0, expect.length); }
        }
        var total = bars * perBar * beatDur;
        plan = { grid: grid, gridBeat: gridBeat, gridBar: gridBar, gridEighth: pattern && mi.compound ? gridEighth : null, swing: pattern && swingOn ? swingTriples(pn) : null, introAt: intro ? met.t0 : null, bandTimes: bandT.length ? bandT : null, step: step, from: firstBeat, to: firstBeat + total, longNotes: longNotes && longNotes.length && (holdBoth || th.some(function (t) { return t.k === 'hold'; })) ? longNotes : null };
        status.textContent = selfTake ? (intro ? '先听 ' + intro.bars + ' 小节乐队，接着节拍器停下：' : '') + '照题目弹，这一题不测时间，录下来自查（多录 2 小节，弹完也可以点“■ 停止”）。' : intro ? '先听 ' + intro.bars + ' 小节乐队（节拍器也响），接着只剩节拍器：从第 ' + (intro.bars + 1) + ' 小节起你弹。' : countIn ? '先听一小节预备拍，然后开始弹。' : '开始弹。';
        // 7z3 ⑥ (第 55 课 带渐慢的自查题: 按原速算的长度，渐慢、延长以后结尾被截掉): a self question (not timed) records 2 bars more
        autoStop = setTimeout(finish, Math.max(500, (firstBeat + total - c.currentTime + (afterWin() || 0.8) + (selfTake ? 2 * perBar * beatDur : 0)) * 1000));      // E99 ③
      };
      PN.mic.open().then(function () { micGo(null); }).catch(function (err) {
        /* 7z4 (协调人 12-30: 连 MIDI 要用 MIDI 浏览器，它的网页视图不一定给麦克风): MIDI connected (and trusted) and the microphone cannot
           be opened (no permission, taken by another app, no getUserMedia) — a mode MIDI judges goes on with MIDI only, judged and
           recorded as with MIDI always; the playback is MIDI's (no “▶ 回放麦克风录音”). The recording box (free) and 听后拍回 (echo:
           the microphone hears the claps) are the microphone's: they say so, as before */
        if (!rec && midiEv && mode !== 'free' && mode !== 'echo' && !gone()) { micGo(err || true); return; }
        status.textContent = '';
        if (unMidi) { unMidi(); unMidi = null; }
        midiWOff();      // 7z3
        res.style.display = '';
        var micWhy = mode === 'free' ? '录音框要用麦克风录，连着 MIDI 也替不了；修好麦克风再录（开课准备里有麦克风的设置）。'
          : mode === 'echo' ? '听后拍回要用麦克风听你拍回的节奏，连着 MIDI 也替不了；先只练不测，修好麦克风再测（开课准备里有麦克风的设置）。'
          : midiDis ? '这台设备的 MIDI 自检说按键的时间不准，书不用它评分，所以这一遍也测不了；先只练不测，修好麦克风再测（开课准备里有麦克风的设置）。'
          : '连上 MIDI 就能只用 MIDI 测（琴声、踏板照常判）；没有 MIDI 的，先只练不测，修好麦克风再测（开课准备里有麦克风的设置）。';
        res.innerHTML = '<div class="pn-warn">麦克风用不了：' + String(err.message || err) + '<br>' + micWhy + '</div>';      // 7z (NP-1): no phone; as 附录 G; 7z4: as it is now
        // 阶段 7 第 2b 批 E52 (W19): without a microphone the band intro and the metronome can still be played — practice, nothing judged
        // or recorded. In a 题组 it starts at once (the question then counts as “只练”, and the set is not recorded); one analyzer: a button
        if (inSet) noMicTake();
        else if (intro) { var bNo = el('button', 'pn-btn', '▶ 只放乐队引子和节拍器（只练、不判）'); bNo.onclick = function () { bNo.remove(); noMicTake(); }; res.appendChild(bNo); }
      });
    }
    /* 7z4: a take without the microphone (MIDI only): a recorder that records nothing (its take is an empty one, marked nomic) */
    function noMicRec(c) {
      var t0 = c.currentTime, w0 = Date.now();
      return { level: function () { return -100; }, seconds: function () { return (Date.now() - w0) / 1000; }, stop: function () { return { x: new Float32Array(0), sr: c.sampleRate, t0: t0, nomic: 1 }; } };
    }
    /* 7z5 ④ (第十五节第 13 条): the recording box keeps its last 4 takes — “第 N 遍” (numbered as they were recorded), the one picked in
       the player (7z3 ⑤); a 5th puts out the oldest; all of them together at most FREE_TOTAL s (30 minutes, about 86 MB as 7z3 ⑩
       keeps them: the oldest go first). Kept in the page only: closing or reloading it clears them */
    var FREE_KEEP = 4, FREE_TOTAL = 30 * 60, freeTakes = [], freeNo = 0, freeSel = null, freePl = null;
    function capSec(c) { return c && c.sr ? capLen(c) / c.sr : 0; }
    function keepFree(cap) {
      if (!capLen(cap)) return;
      freeTakes.push({ no: ++freeNo, cap: cap, dur: capSec(cap) }); freeSel = freeTakes[freeTakes.length - 1];
      var tot = function () { return freeTakes.reduce(function (a, t) { return a + t.dur; }, 0); };
      while (freeTakes.length > FREE_KEEP || (freeTakes.length > 1 && tot() > FREE_TOTAL)) {
        var old = freeTakes.shift();
        try { if (old.cap.url) URL.revokeObjectURL(old.cap.url); } catch (e) { }
        old.cap.chunks = null; old.cap.blob = null; old.cap.x = null;
      }
    }
    function paintFree(why) {
      if (freePl) { try { freePl.pause(); } catch (e) { } freePl = null; }
      res.style.display = '';
      res.innerHTML = (why ? '<div class="pn-verdict">' + why + '</div>' : '') + '<div class="pn-note">' + (box.getAttribute('data-done') || (passId ? '录好了：回放这一遍，对照过关表里的检查表逐条核对。' : '录好了：点“回放这一遍”听一听。')) + '</div>';
      if (!freeTakes.length) return;
      if (freeTakes.indexOf(freeSel) < 0) freeSel = freeTakes[freeTakes.length - 1];
      if (freeTakes.length > 1) {
        var row = el('div', 'pn-row pn-takes'); row.appendChild(el('span', 'pn-note', '最近 ' + freeTakes.length + ' 遍：'));
        freeTakes.forEach(function (t) {
          var b = el('button', 'pn-btn sm' + (t === freeSel ? ' on' : ''), '第 ' + t.no + ' 遍（' + mmss2(t.dur) + '）');
          b.onclick = function () { if (freeSel === t) return; freeSel = t; paintFree(why); };
          row.appendChild(b);
        });
        res.appendChild(row);
      }
      var hold = el('div', 'pn-pbs'); res.appendChild(hold);
      // 7z6 ⑰: the newest take picked — “▶ 回放这一遍”, as the pages say (“再点‘▶ 回放这一遍’”); an earlier one — “▶ 回放第 N 遍”
      freePl = player(hold, { cap: freeSel.cap }, { label: freeSel === freeTakes[freeTakes.length - 1] ? '▶ 回放这一遍' : '▶ 回放第 ' + freeSel.no + ' 遍' });
      res.appendChild(el('div', 'pn-note', '这个录音框留最近 ' + FREE_KEEP + ' 遍（一共不超过 ' + FREE_TOTAL / 60 + ' 分钟），可以挑着回放、比一比；关掉或刷新页面就清空。'));
    }
    box._freeTakes = function () { return freeTakes.map(function (t) { return { no: t.no, dur: Math.round(t.dur * 10) / 10 }; }); };      // tests
    box._freeTotal = function (v) { FREE_TOTAL = v; };      // tests
    function noMicNote() { res.appendChild(el('div', 'pn-note', '麦克风用不了：这一遍没有麦克风录音（琴声、踏板照 MIDI 判了，回放的是合成的琴声；人声、原曲没录下来）。')); }
    /* 7z4: a MIDI-only take that got no note at all: nothing heard, nothing to judge (the piano's MIDI may not be coming through) — it
       counts neither way, as a take MIDI left (7z3); in a 题组 the set counts neither way */
    function noMidiNotes(cap) {
      res.style.display = ''; box._last = { broke: 'nomidi' };
      var cbN = chartOn ? chartBoxOf() : null; if (cbN && cbN._genOpen && cbN._genOpen() && cbN._genJudged) cbN._genJudged();
      if (inSet) { res.innerHTML = '<div class="pn-verdict">这一题不算数：没有收到 MIDI 的音</div>'; if (box._onTake) box._onTake({ broke: 'nomidi', cap: cap, midi: null, plan: plan }); return; }
      res.innerHTML = '<div class="pn-verdict">这一遍不算数：没有收到 MIDI 的音</div><div class="pn-note">麦克风用不了，这一遍又没有收到琴的 MIDI 音，没法判：不记合格也不记没合格。先在开课准备的“MIDI 自检”里弹几个音，看书收不收得到，再测。</div>';
      if (typeof needPaint === 'function') needPaint();
    }
    function noMicTake() {      // E52
      if (met || rec) return;
      if (gone()) { killGone(); return; }      // E206
      var c = MT.audio.ensure(); if (!c) return;
      met = new PN.Metro(Object.assign(selfTake ? { silentFn: function () { return true; } } : {}, { bpm: bpm, meter: meter, sub: 1, accent: true, countIn: intro ? intro.bars : countIn, hi: true,
        onTick: function (inf) { if (inf.sub !== 0 || inf.beat !== 0) return; status.textContent = (inf.countIn ? (intro ? '乐队引子……' : '预备……') : '第 ' + (inf.bar + 1) + ' / ' + bars + ' 小节') + '（麦克风用不了：只练、不判）'; } }));
      met.start();
      introV = [];
      if (intro && PN.bandEvents) PN.bandEvents({ style: intro.style, prog: intro.prog, key: intro.key, bpm: bpm, bars: intro.bars }).forEach(function (e) {
        introV.push(e.perc ? MT.audio.perc(e.perc, met.t0 + e.t, e.vel) : MT.audio.tone(MT.freq(e.m), met.t0 + e.t, e.d, { vel: e.vel }));
      });
      var endT = met.beatTime(0) + bars * mi.beats * 60 / bpm; watchOn();
      autoStop = setTimeout(function () { if (gone()) { killGone(); return; } if (met) { met.stop(); met = null; } status.textContent = '麦克风用不了：这一遍只跟着练了，没有测。'; if (box._onTake) box._onTake({ nomic: true }); }, Math.max(500, (endT - c.currentTime + 0.3) * 1000));
    }
    box._noMicTake = noMicTake;      // tests
    // ---- echo (听后拍回): the book plays one bar, you clap / play it back in the next bar (silent metronome bar)
    var pats = (box.getAttribute('data-patterns') || '4 4 4 4;4 4 8;8 4 4;4 4 4 4').split(';').map(function (x) { return x.trim(); }).filter(Boolean);
    var nItems = +(box.getAttribute('data-n') || pats.length), items = [];
    // without a microphone: play the items only (no recording); afterwards list them for checking against a phone recording
    function patToAbc(pat) {
      var q = pat.replace(/\|/g, ' ').split(/\s+/).filter(Boolean).map(function (tok) { var r = /^r/.test(tok), b0 = tok.replace(/^r/, ''), v = (b0.indexOf('/') >= 0 ? patLen(b0) : parseInt(b0, 10)) / 4; return r ? -v : v; });
      return PN.rhythmAbc ? PN.rhythmAbc(q, meter) : null;
    }
    /* 7z (NP-5): the route without a microphone — the items played, the learner's answers checked against a phone recording — is gone
       (the book takes the iPad's microphone as given): the button is not shown. The code stays, off */
    if (mode === 'echo' && NO_MIC_ROUTES) {
      var poRow = el('div', 'pn-row'), bPO = el('button', 'pn-btn', '没有麦克风：只放题（用手机录下你拍回的，再对照题目自评）');
      poRow.appendChild(bPO); box.insertBefore(poRow, res);
      bPO.onclick = function () {
        if (rec || met) return;
        var c = MT.audio.ensure(); if (!c) return;
        items = []; for (var i = 0; i < nItems; i++) items.push(pats[i % pats.length]);
        if (box.getAttribute('data-shuffle') !== '0') items = PN.shuffle ? PN.shuffle(items) : items;
        met = new PN.Metro({ bpm: bpm, meter: meter, accent: true, countIn: 1, silent: [1, 1], hi: false });
        met.start();
        var beatDur = 60 / bpm, barDur = mi.beats * beatDur, endT = 0;
        introV = [];
        items.forEach(function (pat, i) {
          var playBar = met.beatTime(2 * i * mi.beats);
          patternTimes(pat, beatDur, mi.beatNote).forEach(function (t) { introV.push(MT.audio.perc('wood', playBar + t, 0.9)); });      // E206: kept
          endT = met.beatTime((2 * i + 1) * mi.beats) + barDur;
        });
        status.textContent = '先打开手机录音。先听一小节预备拍；书拍一小节，你在下一小节拍回或弹回。';
        bPO.disabled = true; watchOn();
        setTimeout(function () {
          if (gone()) { killGone(); return; }      // E206
          if (met) { met.stop(); met = null; }
          bPO.disabled = false; status.textContent = '';
          res.style.display = '';
          res.innerHTML = '<div class="pn-head">刚才的 ' + items.length + ' 条（对照手机录音，一条一条听你拍回的对不对）</div>';
          var g = el('div', 'pn-cards');
          items.forEach(function (pat, i) {
            var d = el('div', 'pn-card'), sv = el('div'); d.appendChild(el('div', 'pn-note', '第 ' + (i + 1) + ' 条')); d.appendChild(sv); g.appendChild(d);
            var abc = patToAbc(pat); if (abc && PN.renderAbc) PN.renderAbc(sv, abc, 1.1); else sv.textContent = pat;
          });
          res.appendChild(g);
          res.appendChild(el('div', 'pn-note', '每一条都拍对（不多不少、长音按满、落在拍子上），在过关表这一行点“✓ 自评合格”；有一条不对，点“✗ 自评没合格”。冷启动那一遍的录音要留着。'));
        }, Math.max(500, (endT - c.currentTime + 0.5) * 1000));
      };
    }
    // "8 4 4" (sixteenth units) -> 二、四、四 ; "r4" -> 四分休止 — words the learner already knows
    function patWords(pat) {
      var W = { 16: '全', 12: '附点二分', 8: '二', 6: '附点四分', 4: '四', 3: '附点八分', 2: '八', 1: '十六' };
      return pat.replace(/\|/g, ' ').split(/\s+/).filter(Boolean).map(function (tok) {
        var r = /^r/.test(tok), b0 = tok.replace(/^r/, ''), v = parseInt(b0, 10), w = W[v] || String(v);
        if (b0.indexOf('/') >= 0) w = Math.abs(patLen(b0) - 4 / 3) < 1e-6 ? '三连音八分' : b0;      // "4/3" = an eighth-note triplet (第 53 课)
        return r ? w + (w.length === 1 ? '分休止' : '休止') : w;
      }).join('、');
    }
    function startEcho(c) {
      introV = []; items = []; for (var i = 0; i < nItems; i++) items.push(pats[i % pats.length]);
      if (box.getAttribute('data-shuffle') !== '0') items = PN.shuffle ? PN.shuffle(items) : items;
      met = new PN.Metro({ bpm: bpm, meter: meter, accent: true, countIn: 1, silent: [1, 1], hi: true });
      met.start();
      var beatDur = 60 / bpm, barDur = mi.beats * beatDur;
      plan = { echo: [], from: met.beatTime(0) };
      items.forEach(function (pat, i) {
        var playBar = met.beatTime(2 * i * mi.beats), echoBar = met.beatTime((2 * i + 1) * mi.beats);
        patternTimes(pat, beatDur, mi.beatNote).forEach(function (t) { introV.push(MT.audio.perc('wood', playBar + t, 0.9)); });      // E206: kept, to be stopped
        plan.echo.push({ pat: pat, start: echoBar, expect: patternTimes(pat, beatDur, mi.beatNote).map(function (t) { return echoBar + t; }), end: echoBar + barDur });
      });
      plan.to = plan.echo[plan.echo.length - 1].end;
      status.textContent = '先听一小节预备拍。然后书拍一小节（木鱼声），你在下一小节（节拍器不响）拍回或弹回。';
      autoStop = setTimeout(finish, Math.max(500, (plan.to - c.currentTime + 0.6) * 1000));
    }
    function showEcho(cap, ctx) {
      var lat = ctx.latency, on = D.onsets(cap.x, cap.sr, {}).map(function (o) { return cap.t0 + o.t - lat; });
      var beatDur = 60 / bpm, tol = Math.max(0.09, 0.15 * beatDur), okN = 0, rowsH = '';
      plan.echo.forEach(function (it, i) {
        var mine = on.filter(function (t) { return t >= it.start - 0.15 && t < it.end - 0.08; });
        var g = D.matchGrid(mine, it.expect, tol), ok = g.missing === 0 && g.extra === 0;
        if (ok) okN++;
        rowsH += '<tr><td>第 ' + (i + 1) + ' 条</td><td>' + patWords(it.pat) + '</td><td>' + mine.length + ' / ' + it.expect.length + ' 个</td><td class="' + (ok ? 'pass' : 'fail') + '">' + (ok ? '✓' : '✗') + '</td></tr>';
      });
      var ratio = okN / plan.echo.length, mt = { echo: ratio }, j = judge(mt, th.length ? th : parseThresh('echo>=1'));
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict ' + (j.ok ? 'pass' : 'fail') + '">拍回 ' + okN + ' / ' + plan.echo.length + ' 条正确' + (j.ok ? '：合格' : '') + '</div>' +
        '<table><tr><th>题</th><th>节奏</th><th>你拍了几下</th><th></th></tr>' + rowsH + '</table>' +
        '<div class="pn-note">判定：每一下都落在应有位置的 ±' + Math.round(tol * 1000) + ' 毫秒以内，而且不多拍、不少拍。</div>';
      addPlayback();
      if (recordable()) { PN.records.attempt(passId, j.ok, { echo: Math.round(ratio * 100) / 100 }, { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') }); PN.records.resultBar(res, passId, j.ok); }
      else noteNotRecorded();
      box._last = { metrics: mt, ok: j.ok };
    }
    // ---- improv (即兴核对): the measuring take runs with the metronome only (no band: its notes could not be told apart).
    //      Auto-checked: every bar has at least one note of yours; only the allowed keys (data-keys="black" | "any" | "C D E G A");
    //      your last note starts in the last bar, is the tonic (data-tonic, any octave) and is long (≥ 2 beats); nothing after it.
    var impAllowed = (function () {
      var a = box.getAttribute('data-keys') || (cexpS ? 'any' : 'black');      // E24: with data-cexpect any key, no tonic ending
      if (a === 'black') return [1, 3, 6, 8, 10];
      if (a === 'any') return null;
      try { return a.split(/[\s,]+/).filter(Boolean).map(function (n) { return MT.pc(n.replace('♯', '#').replace('♭', 'b')); }); } catch (e) { return null; }
    })();
    var impTonic = 6; try { impTonic = box.getAttribute('data-tonic') === 'none' || (cexpS && !box.getAttribute('data-tonic')) ? null : MT.pc((box.getAttribute('data-tonic') || 'F#4').replace('♯', '#').replace('♭', 'b')); } catch (e) { }
    var impMin = 0; try { if (box.getAttribute('data-minpitch')) impMin = MT.midi(box.getAttribute('data-minpitch').replace('♯', '#').replace('♭', 'b')); } catch (e) { }
    var impChords = (box.getAttribute('data-chords') || '').split(/\s+/).filter(Boolean).map(function (sym) { var c = PN.parseChord && PN.parseChord(sym); return c ? c.pcs : null; }).filter(Boolean);
    var impCt = box.getAttribute('data-ct') !== null ? +box.getAttribute('data-ct') : undefined;
    var micCt = box.getAttribute('data-mic-ct') !== null && impChords.length ? +box.getAttribute('data-mic-ct') : undefined;      // E39: the microphone judges the strong beats too
    var impStrong = mi.beats === 4 ? [0, 2] : [0];
    /* 7s E204: data-mic-low="1" (with data-minpitch) — on the microphone only: the right hand alone, the notes heard below data-minpitch
       counted as E39 does with data-mic-ct (more than 2, or a tenth of the notes: the left hand played — the take does not pass, play it
       again); without data-chords / data-mic-ct. MIDI leaves the left hand out by itself (the keys below data-minpitch are not counted) */
    var micLow = box.getAttribute('data-mic-low') === '1' && impMin > 0;
    /* 第 5 批 E99 ③ (R2 建议 6: 第 62、63 课“最后一小节以后不再弹”只查得出 0.3 秒以内; 第 6 批 E112): an improv analyzer judging chords
       (data-cexpect) records 2 beats past the last bar (at least 0.8 s) and counts the notes there; before, the microphone dropped every
       onset 0.3 s after the end, MIDI 0.8 s. A stop the “不停” row cannot see (the microphone, eighths that never stop) moves the
       ending on: those notes show it. Other improv analyzers as before. */
    // 7q E203 (W27: 第 73 课即兴，只有麦克风时最后一个音 0.3 秒以后再弹的一个音没数): every improv analyzer listens 2 beats (at least
    // 0.8 s) after its last bar, as E99 did for those with data-cexpect — a note played there is a note after the end (late)
    function afterWin() { return mode === 'improv' ? Math.max(0.8, 2 * 60 / bpm) : null; }
    function showImprov(cap, ctx) {
      var useM = !!(midiEv && midiEv.length), r, aW = afterWin();
      if (useM) {
        var outLat = (MT.audio.ctx && (MT.audio.ctx.outputLatency || 0)) + (MT.audio.ctx && MT.audio.ctx.baseLatency || 0);
        var evI = midiEv.map(function (e) { return { t: e.t - outLat, note: e.note }; }), ceP = cPush && cexpS && !cFree ? cexpList() : null;
        if (ceP && ceP.list.length) evI = pushOnTime(evI, ceP.list, plan.from, 60 / bpm);      // E84b data-push: a pushed chord's bar has it (每一小节都有音)
        r = PN.checkImprovMidi(evI, (midiOff || []).map(function (e) { return { t: e.t - outLat, note: e.note }; }),
          { from: plan.from, bars: bars, beatDur: 60 / bpm, beats: mi.beats, allowed: impAllowed, tonic: impTonic, minPitch: impMin, chords: impChords.length ? impChords : null, strong: impStrong, ctMin: impCt, toT: stopAt !== null ? Math.min(stopAt, (plan.to || plan.from) + (aW || 0.8)) : (plan.to || plan.from) + (aW || 0.8) });
      } else {
        r = PN.checkImprov(cap, aW && ctx.to !== undefined ? Object.assign({}, ctx, { to: ctx.to + aW - 0.3 }) : ctx, { from: plan.from, bars: bars, beatDur: 60 / bpm, beats: mi.beats, allowed: impAllowed, tonic: impTonic,
          chords: micCt !== undefined ? impChords : null, strong: impStrong, minPitch: impMin, lowOnly: micLow });
        // chord tones (data-chords / data-ct) need MIDI; on the microphone they are checked from the recording (the page's checklist)
      }
      var empty = r.empty, known = r.known, wrong = r.wrong, wrongOk = r.wrongOk, last = r.last, lastBeats = r.lastBeats, endOk = r.endOk, late = r.late, ok = r.ok;
      // E39 (data-mic-ct): the strong beats on the microphone. Notes below data-minpitch more than a couple (the left hand playing), or a
      // quarter of the strong-beat notes not heard clearly: the share is not trusted and the take does not pass (play it again)
      var mct = null;
      if (!r.midi && micCt !== undefined && r.ct !== null) {
        mct = { lowBad: r.low.length > Math.max(2, Math.floor(0.1 * r.nIn)), unkBad: r.ctUnk > Math.max(1, 0.25 * (r.strongN + r.ctUnk)) };
        mct.ok = !mct.lowBad && !mct.unkBad && r.strongN > 0 && r.ct >= micCt - 1e-9;
        if (!mct.ok) ok = false;
      }
      var mlow = null;      // E204: data-mic-low without data-mic-ct (with it, the strong-beat row says it)
      if (!r.midi && micLow && !mct) { mlow = { n: r.low.length, bad: r.low.length > Math.max(2, Math.floor(0.1 * r.nIn)) }; if (mlow.bad) ok = false; }
      var lowNm = impMin ? MT.name(MT.fromMidi(impMin), 'zh') : '';
      var lowRow = !mlow ? '' : '<tr><td>只用右手（只有麦克风：比 ' + lowNm + ' 低的音不超过 2 个、也不超过一成，多半是听错了八度）</td><td>' + (mlow.bad ? '听到了 ' + mlow.n + ' 个比 ' + lowNm + ' 低的音：只有麦克风时左手不弹（这一项只听右手），再弹一遍' : mlow.n ? mlow.n + ' 个比 ' + lowNm + ' 低的音（不超过，算听错）' : '没有比 ' + lowNm + ' 低的音') + '</td><td class="' + (mlow.bad ? 'fail' : 'pass') + '">' + (mlow.bad ? '✗' : '✓') + '</td></tr>';
      // 第 5 批 E84: stops (PN.findStops) — judged where the thresholds have stops<=N (data-midi-thresh on MIDI; data-mic-thresh or
      // data-thresh on the microphone), shown where data-maxgap is written; without either the table is as before
      var stTh = (useM ? midiTh : (micTh || parseThresh(box.getAttribute('data-thresh') || ''))).filter(function (t) { return t.k === 'stops'; })[0] || null, stR = null, sRow = '';
      if (stTh || box.hasAttribute('data-maxgap')) {
        var oL0 = (MT.audio.ctx && (MT.audio.ctx.outputLatency || 0)) + (MT.audio.ctx && MT.audio.ctx.baseLatency || 0), ceS = cexpS && !cFree ? cexpList() : null;
        // E84b ①: 按先后判 (data-timing="free", a ritardando or rubato) has no beat grid to be late against: only the gaps (03 §14)
        var offT = (midiOff || []).map(function (e) { return { t: e.t - oL0, note: e.note }; }), usedT = {};      // E111: each key's release
        var tms = useM ? midiEv.map(function (e) { var t0 = e.t - oL0, off = null; for (var q = 0; q < offT.length; q++) if (!usedT[q] && offT[q].note === e.note && offT[q].t > t0) { off = offT[q].t; usedT[q] = 1; break; } return { t: t0, note: e.note, off: off }; }) : (r.times || []);
        var mgA = box.getAttribute('data-maxgap'), maxGap = mgA ? +mgA : (useM ? 1.5 : 2.5);      // the microphone misses a soft onset now and then: one missed quarter is not a stop
        stR = PN.findStops(tms, { from: plan.from, beatDur: 60 / bpm, bars: bars, beats: mi.beats, maxGap: maxGap, sustain: !useM, split: lSplit,
          spans: ceS ? ceS.list.map(function (s0) { return { b0: s0.b0, nb: s0.nb, sym: chordSymZh(s0.sym), pcs: s0.info ? s0.info.pcs : null, bass: s0.info ? s0.info.bass : null }; }) : null });
        var sOk = stTh ? (stTh.op === '<=' ? stR.stops <= stTh.v + 1e-9 : stR.stops >= stTh.v - 1e-9) : null; if (sOk === false) ok = false;
        sRow = '<tr><td>不停（' + (ceS ? '换和弦晚了 0.3 拍以上（推拍算准时），或者' : '') + (ceS ? '一个和弦里' : '') + '两下之间隔了 ' + maxGap + ' 拍以上，算停了一次' + (stTh ? '；允许 ' + stTh.v + ' 次' : '；只显示，不判') + '）</td><td>' +
          (stR.stops ? '停了 ' + stR.stops + ' 次：' + stopsText(stR) : '没有停') + '</td><td class="' + (sOk === null ? '' : sOk ? 'pass' : 'fail') + '">' + (sOk === null ? '' : sOk ? '✓' : '✗') + '</td></tr>';
      }
      // 7q E178: strong>=… (data-mic-thresh / data-thresh on the microphone, data-midi-thresh on MIDI, as stops): the strong beats with a note
      var sgTh = (useM ? midiTh : (micTh || parseThresh(box.getAttribute('data-thresh') || ''))).filter(function (t) { return t.k === 'strong'; })[0] || null, gRow = '', sgOk = null;
      if (sgTh && r.strongCov) {
        var sc = r.strongCov, sgV = sgTh.v > 1 ? sgTh.v / 100 : sgTh.v;
        sgOk = sgTh.op === '<=' ? sc.share <= sgV + 1e-9 : sc.share >= sgV - 1e-9; if (!sgOk) ok = false;
        gRow = '<tr><td>强拍上有音（每小节第 1' + (mi.beats === 4 ? '、3' : '') + ' 拍前后 1/4 拍以内；至少 ' + Math.round(sgV * 100) + '%）</td><td>' + sc.n + ' 个强拍里 ' + sc.hit + ' 个有音（' + Math.round(sc.share * 100) + '%）' +
          (sgOk ? '' : '：多半是停了半拍、后面整体挪开了强拍，回放找一找从哪里开始挪的') + '</td><td class="' + (sgOk ? 'pass' : 'fail') + '">' + (sgOk ? '✓' : '✗') + '</td></tr>';
      }
      // 阶段 7 第 2 批 E24: data-cexpect (e.g. "chart" with data-chart): the chords by the beat grid on MIDI (cerr ≤ data-midi-thresh's
      // cerr, default 0: 和弦错 ≤ 2 处 = cerr<=2); on the microphone they are not judged (the video: say each chord's name softly)
      var crI = null, cLimI = 0, cRow = '';
      // 第 2c 批 / E66: the time the chart took to work out (stopped by this take's "● 开始") — over data-time, the take fails; before
      // 2e only the pattern modes read it, so 第 63 课 ★ (an improv analyzer) never failed on time
      var cTime = box._chartTime || null, cInfo = box._chartInfo0 || null; box._chartTime = null; box._chartInfo0 = null;
      if (cTime && cTime.over) ok = false;
      if (cexpS) {
        var cT = midiTh.filter(function (t) { return t.k === 'cerr'; })[0]; cLimI = cT ? cT.v : 0;
        if (useM) {
          var oLI = (MT.audio.ctx && (MT.audio.ctx.outputLatency || 0)) + (MT.audio.ctx && MT.audio.ctx.baseLatency || 0);
          crI = chordsOf(midiEv, (midiOff || []).map(function (e) { return { t: e.t - oLI, note: e.note }; }), oLI, { from: plan.from, to: plan.to, gridStep: 60 / bpm / 2 });
        }
        var cOk = crI ? crI.err <= cLimI + 1e-9 : null; if (cOk === false) ok = false;
        var cTxt = crI ? chordRowsText(crI.rows, crI.free) : '';
        cRow = '<tr><td>和弦' + (crI ? '（连 MIDI，按小节判' + (cPush && !crI.free ? '，推拍算推到的那个和弦' : '') + '；允许错 ' + cLimI + ' 处）' : '') + '</td><td>' + (crI ? (crI.err ? '错 ' + crI.err + ' 处' : '都对') + (cTxt ? '：' + cTxt : '') : '只有麦克风时不判：弹完回放这一遍听，照谱一个一个和弦核对') + '</td><td class="' + (cOk === null ? '' : cOk ? 'pass' : 'fail') + '">' + (cOk === null ? '—' : cOk ? '✓' : '✗') + '</td></tr>';
        // 阶段 7 第 2e 批 E66: a generated chart played in a key drawn for it — which chart, which key (the wrong chords are named in it)
        var ckI = chartKeyOf();
        if (cInfo && cInfo.gto && ckI) cRow = '<tr><td>谱</td><td>本书生成的谱，原调 ' + cInfo.gkey.replace('#', '♯').replace(/^([A-G])b/, '$1♭') + ' 大调 → 现在弹 ' + ckI.name + '</td><td></td></tr>' + cRow;
      }
      function nm(n) { return n && n.near !== null ? MT.name(MT.fromMidi(n.near), 'zh') : '（没认出）'; }
      function ctRow() {      // the strong beats: MIDI (data-ct); the microphone where data-mic-ct is written (E39), else the recording
        if (!impChords.length) return '';
        var th = r.midi || micCt === undefined ? impCt : micCt, bl = function (a) { return a.filter(function (v, i, z) { return z.indexOf(v) === i; }).join('、'); };
        var head = '<tr><td>强拍上的音是这一小节的和弦音' + (th !== undefined ? '（≥ ' + Math.round(th * 100) + '%）' : '') + (mct ? '（只有麦克风：只听右手的单音）' : '') + '</td><td>';
        if (!r.midi && !mct) return head + '连 MIDI 时才测：回放这一遍听，对照检查表自查</td><td class="">—</td></tr>';
        var txt = mct && mct.lowBad ? '听到了 ' + r.low.length + ' 个比 ' + MT.name(MT.fromMidi(impMin), 'zh') + ' 低的音：只有麦克风时左手不弹（这一项只听右手），再弹一遍' :
          mct && mct.unkBad ? '强拍上 ' + (r.strongN + r.ctUnk) + ' 个音里 ' + r.ctUnk + ' 个没听清：一个音一个音弹清楚（不踩踏板），再弹一遍' :
          r.strongN ? Math.round(r.ct * 100) + '%（强拍上 ' + r.strongN + ' 个音' + (r.ctUnk ? '，另有 ' + r.ctUnk + ' 个没听清，不算' : '') + (r.ctWrong.length ? '，不是和弦音的在第 ' + bl(r.ctWrong) + ' 小节' : '') + '）' : '强拍上没有音';
        var pass = mct ? mct.ok : (impCt === undefined || r.ct >= impCt - 1e-9);
        return head + txt + '</td><td class="' + (pass ? 'pass' : 'fail') + '">' + (pass ? '✓' : '✗') + '</td></tr>';
      }
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict ' + (ok ? 'pass' : 'fail') + '">' + (ok ? '这一遍合格' : '这一遍没有合格') + '</div><table><tr><th>核对</th><th>结果</th><th></th></tr>' +
        '<tr><td>每一小节都有你弹的音（' + bars + ' 小节不停）</td><td>' + (empty.length ? '第 ' + empty.join('、') + ' 小节没有音' : bars + ' / ' + bars) + '</td><td class="' + (empty.length ? 'fail' : 'pass') + '">' + (empty.length ? '✗' : '✓') + '</td></tr>' +
        (impAllowed ? '<tr><td>只弹了' + (box.getAttribute('data-keys') === 'black' || !box.getAttribute('data-keys') ? '黑键' : '规定的键') + '</td><td>' + known.length + ' 个音里 ' + wrong.length + ' 个不对' + (wrong.length ? '（第 ' + wrong.map(function (n) { return n.bar + 1; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join('、') + ' 小节）' : '') +
          (!r.midi && wrong.length === 1 && wrongOk ? '：只有麦克风时，一遍里一个音可能是听错，不算' : '') + '</td><td class="' + (wrongOk ? 'pass' : 'fail') + '">' + (wrongOk ? '✓' : '✗') + '</td></tr>' : '') +
        (impTonic === null ? '' : '<tr><td>结尾：第 ' + bars + ' 小节落在主音的长音上</td><td>' + (last ? '最后一个音 ' + nm(last) + '，在第 ' + (last.bar + 1) + ' 小节，响了约 ' + Math.round(lastBeats * 10) / 10 + ' 拍' : '—') + '</td><td class="' + (endOk ? 'pass' : 'fail') + '">' + (endOk ? '✓' : '✗') + '</td></tr>') +
        '<tr><td>第 ' + bars + ' 小节以后不再弹</td><td>' + (late.length ? '后面还有 ' + late.length + ' 个音' + (stR && !stR.stops ? '（多半是中间停了一下、后面整体往后挪了，回放找一找停在哪里）' : '') : '—') + '</td><td class="' + (late.length ? 'fail' : 'pass') + '">' + (late.length ? '✗' : '✓') + '</td></tr>' + cRow + sRow + gRow +
        ctRow() + lowRow + '</table>' +
        (r.midi && impMin ? '<div class="pn-note">连着 MIDI：只数 ' + MT.name(MT.fromMidi(impMin), 'zh') + ' 和更高的音（右手）。</div>' : '') +
        ((mct || mlow) && impMin ? '<div class="pn-note">只有麦克风：只听 ' + MT.name(MT.fromMidi(impMin), 'zh') + ' 和更高的单音（右手），左手不弹。</div>' : '') +      // E204: mlow
        (cTime ? '<div class="pn-note">换算这份谱用了 ' + Math.floor(Math.round(cTime.used / 1000) / 60) + ':' + ('0' + Math.round(cTime.used / 1000) % 60).slice(-2) + '（限 ' + Math.round(cTime.lim / 60000) + ' 分钟' + (cTime.over ? (cTime.practice ? '，超过了' : '，超过了：这一遍记没合格') : '以内 ✓') + '）。</div>' : '') +
        '<div class="pn-note">机器只核对上面这几件事；好不好听、有没有“一句一句”，回放听一听、对照书里的检查表自己判断。</div>';
      addPlayback();
      // E66: a generated chart's seed / key / the key drawn go with the record (the chart can be made again from them)
      var mImp = { bars: bars - empty.length, wrong: wrong.length, end: endOk ? 1 : 0, ct: r.ct === null || r.ct === undefined ? undefined : Math.round(r.ct * 100) / 100, cerr: crI ? crI.err : undefined, stops: stR ? stR.stops : undefined,
        strong: sgOk !== null ? Math.round(r.strongCov.share * 100) / 100 : undefined, low: mlow ? mlow.n : undefined };      // 7q E178; E204 low
      if (cInfo && cInfo.gid) { mImp.gid = cInfo.gid; if (cInfo.gseed) mImp.gseed = cInfo.gseed; mImp.gkey = cInfo.gkey; if (cInfo.gto) mImp.gto = cInfo.gto; }
      if (cTime) mImp.ctime = Math.round(cTime.used / 1000);
      if (recordable()) { PN.records.attempt(passId, ok, recM(mImp), { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') }); PN.records.resultBar(res, passId, ok); }
      else noteNotRecorded();
      box._last = { metrics: { empty: empty.length, wrong: wrong.length, end: endOk, cerr: crI ? crI.err : undefined, stops: stR ? stR.stops : undefined, strong: r.strongCov ? r.strongCov.share : undefined, _strong: r.strongCov, low: mlow ? mlow.n : undefined, _lowBad: mlow ? mlow.bad : undefined }, ok: ok, chords: crI, stops: stR };
      keyDone();
    }
    /* 第 6 批 E34: the result of a perform take (PN.performStats). Thresholds: MIDI data-midi-thresh (else data-thresh), the microphone
       data-mic-thresh (else data-thresh); metrics stops speed (the mean tempo ÷ data-bpm, e.g. speed>=0.8) drift (%) chorus (dB)
       topv lowdense (MIDI) cerr (data-cexpect, by order). A metric not in the thresholds is shown, not judged. 第 6 批之后 E127
       (毕业 A): lead — the first 4 bars' tempo against this take's tempo (data-bpm; a practice / review tempo when one was chosen),
       % either way, e.g. lead<=5; its row is shown only where it is judged. */
    function perfSections() {
      if (sections.length) return sections.map(function (s0) { return { b0: s0.b0, b1: s0.b1, tag: s0.tag }; });
      if (!perfForm) return null;
      var out = [], b = 1, iN = perfIntro ? Math.max(0, Math.round(+perfIntro.value || 0)) : 0, oN = perfOutro ? Math.max(0, Math.round(+perfOutro.value || 0)) : 0;
      if (iN) { out.push({ b0: 1, b1: iN, tag: '' }); b = iN + 1; }
      perfForm.split(/\s+/).forEach(function (tk) { var m = /^([VC])(\d+)$/.exec(tk); if (!m) return; out.push({ b0: b, b1: b + +m[2] - 1, tag: m[1] }); b += +m[2]; });
      if (oN) out.push({ b0: b, b1: b + oN - 1, tag: '' });
      return out;
    }
    /* 第 6 批之后 E131 (W24, 第 69、70 课 ★、毕业 B): data-mel="score" — the melody of the question's score (the .mt-score before this
       analyzer in the same box; data-mel="ID": that element; one voice) is compared on MIDI with the take's top line (the highest
       right-hand key of each strike — keys within 50 ms — above data-split): in every section of data-form (主歌 V / 副歌 C, the bars
       counted from the intro on, as the sections themselves) each melody note in order is looked for on the beat grid, a key of its
       note name (any octave) from just over half a beat before (an anticipated eighth) to just under half a beat after it. Keys added (octaves, fills, ornaments) cost nothing; a note not found is
       missing, or wrong when another key was struck there. mel = found ÷ the melody's notes; the score's sections are its
       "^主歌" "^副歌" marks (else the order of the form's first V and C), repeats written once. */
    function perfMelody() {
      var sc = null;
      if (perfMelS === 'score') { var cands = box.parentElement ? [].filter.call(box.parentElement.querySelectorAll('.mt-score'), function (x) { return x.compareDocumentPosition(box) & 4; }) : []; sc = cands.length ? cands[cands.length - 1] : null; }
      else if (perfMelS) sc = document.getElementById(perfMelS.replace(/^#/, ''));
      var src = sc ? (sc.__score && sc.__score.abc) || ((sc.querySelector('script[type="text/vnd.abc"]') || {}).textContent || '') : '';
      if (!src || !window.ABCJS) return null;
      var abc = src.replace(/\|:/g, '|').replace(/:\|/g, '|').replace(/::/g, '|'), notes = [], mm = /^M:\s*(\d+)\/(\d+)/m.exec(abc), wpb = mm ? +mm[1] / +mm[2] : 1;
      try {
        var tune = ABCJS.renderAbc(document.createElement('div'), abc)[0], au = tune.setUpAudio({ qpm: 60, chordsOff: true }), byS = {};
        (au.tracks[0] || []).forEach(function (e) { if (e.cmd === 'note' && e.pitch !== undefined) { var k = Math.round(e.start * 1e4); if (!byS[k] || e.pitch > byS[k].m) byS[k] = { b: e.start * mi.beats / wpb, m: e.pitch }; } });
        notes = Object.keys(byS).map(function (k) { return byS[k]; }).sort(function (a, b) { return a.b - b.b; });
      } catch (e) { return null; }
      if (!notes.length) return null;
      var body = abc.split('\n').filter(function (l) { return !/^\s*([A-Za-z]:|%)/.test(l); }).join(' '), bars = body.split(/\|\]|\|\||\|/), wb = 0, start = {};      // one voice
      bars.forEach(function (seg) { if (!/[A-Ga-gz]/.test(seg.replace(/"[^"]*"/g, '').replace(/![^!]*!/g, ''))) return; if (/"\^主歌/.test(seg) && start.V === undefined) start.V = wb; if (/"\^副歌/.test(seg) && start.C === undefined) start.C = wb; wb++; });
      if (start.V === undefined && start.C === undefined) {      // no marks: the form's first V and C in that order from bar 1
        var b0 = 0; perfForm.split(/\s+/).forEach(function (tk) { var m = /^([VC])(\d+)$/.exec(tk); if (m && start[m[1]] === undefined) { start[m[1]] = b0; b0 += +m[2]; } });
      }
      return { notes: notes, start: start, B: mi.beats };
    }
    function perfMelCheck(notesM, st, secs) {
      var ml = perfMelody(); if (!ml || !secs || !st.beatTimes || st.beatTimes.length < 2) return null;
      var bt = st.beatTimes, B = ml.B, sp = lSplit || 60;
      var beatAt = function (x) { var k = Math.floor(x); if (k < 0) k = 0; if (k + 1 < bt.length) return bt[k] + (x - k) * (bt[k + 1] - bt[k]); var P = bt[bt.length - 1] - bt[bt.length - 2]; return bt[bt.length - 1] + (x - (bt.length - 1)) * P; };
      var rh = notesM.filter(function (e) { return e.note >= sp; }).sort(function (a, b) { return a.t - b.t; }), top = [];
      rh.forEach(function (e) { var g = top[top.length - 1]; if (g && e.t - g.t <= 0.05) { if (e.note > g.m) g.m = e.note; } else top.push({ t: e.t, m: e.note }); });      // keys within 50 ms: one strike (a grace note before it is its own)
      var n = 0, hit = 0, miss = [], wrong = [], j0 = 0, cnt = {};
      secs.forEach(function (s0) {
        if (s0.tag !== 'V' && s0.tag !== 'C') return;
        var ws = ml.start[s0.tag]; if (ws === undefined) return;
        cnt[s0.tag] = (cnt[s0.tag] || 0) + 1;
        var len = s0.b1 - s0.b0 + 1, nm = (s0.tag === 'V' ? '主歌' : '副歌') + (cnt[s0.tag] > 1 ? '（第 ' + cnt[s0.tag] + ' 遍）' : '');
        ml.notes.forEach(function (e) {
          var rel = e.b - ws * B; if (rel < -1e-6 || rel >= len * B - 1e-6) return;
          var x = (s0.b0 - 1) * B + rel, T = beatAt(x), P = beatAt(x + 1) - T, lo = T - 0.55 * P, hi = T + 0.45 * P, f = -1;
          n++;
          for (var j = j0; j < top.length && top[j].t <= hi; j++) { if (top[j].t < lo) continue; if (((top[j].m - e.m) % 12 + 12) % 12 === 0) { f = j; break; } }
          var where = '第 ' + (s0.b0 + Math.floor(rel / B)) + ' 小节（' + nm + '第 ' + (Math.floor(rel / B) + 1) + ' 小节）';
          if (f >= 0) { hit++; j0 = f + 1; return; }
          (top.some(function (y) { return Math.abs(y.t - T) <= 0.3 * P; }) ? wrong : miss).push(where);
        });
      });
      if (!n) return null;
      var uq = function (a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); };
      return { n: n, hit: hit, rate: hit / n, miss: uq(miss), wrong: uq(wrong) };
    }
    box._perfMelTest = function (notesM, st, secs) { return perfMelCheck(notesM, st, secs || perfSections()); };      // tests
    /* 7s E210: a take whose tempo cannot be measured (a 4-bar group with fewer than 2 bars that count: data-skip has too many bars) is
       neither judged nor recorded; the bars of data-skip are shown ticked and the same take is measured again with fewer of them
       (only fewer: a bar cannot be added after the take — a stop in it would no longer count). Recordable: the take is kept as a
       practice mark meanwhile (left like that, today's next take is not a first one); measured after all, the mark gives way to it */
    function markHeld() {
      if (heldMark && heldMark.seq === takeSeq) return;
      PN.records.markPractice(passId, box.getAttribute('data-part') || null, box.hasAttribute('data-retest-only'));
      var at = PN.records.get(passId).attempts || [], aL = at[at.length - 1]; heldMark = { seq: takeSeq, ts: aL ? aL.ts : null };
      var mk = box.getAttribute('data-mark'); if (mk && PN.records.markList) PN.records.markList(mk);
    }
    function dropHeld() {
      if (!heldMark || heldMark.seq !== takeSeq || !PN.records.load) { heldMark = null; return; }
      var ts = heldMark.ts, db = PN.records.load(), it = db.items && db.items[passId]; heldMark = null;
      if (!it) return;
      for (var i = it.attempts.length - 1; i >= 0; i--) if (it.attempts[i].practice && it.attempts[i].ts === ts) { it.attempts.splice(i, 1); PN.records.save(db); break; }
    }
    function perfNoGo(cap, ctx, st, skipP) {
      var seq = takeSeq;
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict">量不了速度（第 ' + st.nogo.join('、') + ' 小节）</div><div class="pn-note">这几组里算速度的小节不到 2 个（不算速度的小节填多了），量不出速度：这一遍先不判、不记。下面少勾几个（只留谱上写了渐慢、延长、自由速度记号的小节；每 4 小节——第 1–4、5–8……小节——里至少留 2 小节算速度），点“按勾好的再算一遍”：还是这一遍，不用重弹。只能少勾，不能多勾。</div>';
      var ck = el('div', 'pn-row'), cbs = [];
      skipP.forEach(function (b) { var l = el('label', 'pn-chk', '<input type="checkbox" checked> ' + b); cbs.push({ b: b, i: l.firstChild }); ck.appendChild(l); });
      res.appendChild(ck);
      var rr = el('div', 'pn-row'), again = el('button', 'pn-btn sm', '按勾好的再算一遍'), keep = { ev: midiEv, off: midiOff, cc: midiCC, plan: plan };
      again.onclick = function () {
        if (seq !== takeSeq) { again.disabled = true; return; }      // another take since
        var sv = { ev: midiEv, off: midiOff, cc: midiCC, plan: plan }, t0 = Date.now();
        midiEv = keep.ev; midiOff = keep.off; midiCC = keep.cc; plan = keep.plan;      // this take's keys (a test hook clears them after a take)
        try { showPerform(cap, ctx, cbs.filter(function (x) { return x.i.checked; }).map(function (x) { return x.b; })); }
        finally { midiEv = sv.ev; midiOff = sv.off; midiCC = sv.cc; plan = sv.plan; }
        onceSave(t0);
      };
      rr.appendChild(again); res.appendChild(rr);
      addPlayback();
      if (passId && PN.records) { if (recordable()) { markHeld(); res.appendChild(el('div', 'pn-note', '量不了速度的一遍不记；少勾几个、再算出结果，才记这一遍。')); } else noteNotRecorded(); }
      box._last = { metrics: {}, ok: false, nogo: st.nogo.slice(), stats: st };
    }
    function showPerform(cap, ctx, skipO) {
      var useM = !!(midiEv && midiEv.length), ac = MT.audio && MT.audio.ctx, oL = ac ? (ac.outputLatency || 0) + (ac.baseLatency || 0) : 0, bd = 60 / bpm;
      var gapB = +(box.getAttribute('data-gap') || 1.5) || 1.5, secs = perfSections();
      var skipP = skipO || (box.getAttribute('data-skip') || '').split(/[\s,]+/).filter(Boolean).map(Number).filter(function (v) { return v > 0 && Math.round(v) === v; });      // E143; E210: skipO, re-measured
      var o = { from: plan.from, beatDur: bd, beats: mi.beats, gap: gapB, split: lSplit || 60, sections: secs, skip: skipP, hold: +(box.getAttribute('data-hold') || 0) || 0, metro: !perfOff, endBar: !secs && askBars && ask.bars > 0 ? ask.bars : 0 };      // E176; metro: E182; endBar: E216
      if (useM) {
        var offs = (midiOff || []).map(function (e) { return { t: e.t - oL, note: e.note }; }), used = {};
        o.notes = midiEv.map(function (e) { var t0 = e.t - oL, off = null; for (var k = 0; k < offs.length; k++) if (!used[k] && offs[k].note === e.note && offs[k].t > t0) { off = offs[k].t; used[k] = 1; break; } return { t: t0, note: e.note, vel: e.vel, off: off }; });
        o.pedal = (midiCC || []).map(function (e) { return { t: e.t - oL, down: (e.val !== undefined ? e.val : e.value) >= 64 }; });
      } else if (cap && cap.x) {
        var mt0 = PN.analyzeRec(cap, Object.assign({}, ctx, { gridTimes: null, mode: 'perform' }));
        o.onsets = (mt0._onsets || []).map(function (x) { return { t: x.t, db: x.db }; });
        var lat = ctx.latency || 0, fr = Math.max(1, Math.round(0.05 * cap.sr)), dbs = [];
        for (var k2 = 0; k2 + fr <= cap.x.length; k2 += fr) dbs.push(D.rmsDb(cap.x, k2, k2 + fr));
        o.frames = { t0: cap.t0 - lat, dt: fr / cap.sr, db: dbs };
        o.clicks = (plan.clicks || []).filter(function (c) { return c >= plan.from - 1e-6; });
      }
      var st = PN.performStats(o), thU = useM ? (midiTh.length ? midiTh : th) : (micTh || th), ok = true, rows = '';
      // E130: only the microphone, no stop heard, the final chord two beats or more after the last bar's beat 1 — a stop that the
      // left hand's ringing notes covered (one stop; where it was is not known); two or more beats early is only pointed out.
      // E139 (W24): on MIDI as well, when neither the keys-and-pedal gap nor the beat starting off the grid found a stop (the keys
      // held through a stop of whole beats: it sounds like a long note)
      var lastB = secs && secs.length ? secs[secs.length - 1].b1 : o.endBar, endS = typeof st.endShift === 'number' && lastB ? st.endShift : null;      // E216: o.endBar
      var byWhat = secs ? '照段落图' : '照你填的小节数', fixWhat = secs ? '上面填的前奏、尾奏' : '上面填的小节数';      // E216
      if (endS !== null && endS >= (st.endTol || 1.75) && !st.stops) { st.stops = 1; st.stopList = [{ bar: st.endAt.bar, beats: endS, kind: 'shift', end: true }]; }      // E216: endTol (a ritardando)
      // 第 6 批之后 E135 (W24): a practice analyzer (no data-pass) at a slower step: speed against the step chosen (as lead); with
      // data-pass against data-bpm as before (a practice step is practice there anyway)
      var bpmR = passId ? (officialBpm || bpm) : bpm, mets = { stops: st.stops, speed: st.bpm ? st.bpm / bpmR : null, drift: st.drift, chorus: st.chorus, topv: st.topv, lowdense: st.lowdense };
      var g0G = (st.groups || []).filter(function (x) { return x.bpm !== null; })[0], g0P = g0G ? g0G.bpm : null; if (g0P) mets.lead = Math.abs(g0P - bpm) / bpm * 100;      // E127
      var melP = useM && perfMelS ? perfMelCheck(o.notes, st, secs) : null; if (melP) mets.mel = melP.rate;      // E131
      var crP = null;
      if (cexpS && useM) { crP = chordsOf(midiEv, (midiOff || []).map(function (e) { return { t: e.t - oL, note: e.note }; }), oL, { from: plan.from }, true); if (crP) mets.cerr = crP.err; }
      function judge(k) { var tt = thU.filter(function (x) { return x.k === k; })[0]; if (!tt || mets[k] === null || mets[k] === undefined) return null; var pass = tt.op === '<=' ? mets[k] <= tt.v + 1e-9 : mets[k] >= tt.v - 1e-9; if (!pass) ok = false; return { pass: pass, t: tt }; }
      function row(label, val, k) { var j = k ? judge(k) : null; rows += '<tr><td>' + label + (j ? '（' + (j.t.op === '<=' ? '≤ ' : '≥ ') + (k === 'speed' || k === 'mel' ? Math.round(j.t.v * 100) + '%' : k === 'drift' || k === 'lead' ? j.t.v + '%' : j.t.v) + '）' : '') + '</td><td>' + val + '</td><td class="' + (j ? (j.pass ? 'pass' : 'fail') : '') + '">' + (j ? (j.pass ? '✓' : '✗') : '—') + '</td></tr>'; }
      if (st.empty) {
        res.style.display = ''; res.innerHTML = '<div class="pn-verdict fail">这一遍没有听到' + (useM ? '按键' : '琴声') + '</div>'; addPlayback();
        box._last = { metrics: {}, ok: false, stats: st }; return;
      }
      if (st.nogo && st.nogo.length) { perfNoGo(cap, ctx, st, skipP); return; }      // E210
      row('不停（' + (useM ? '没有键按着、也没踩踏板' : '声音落到房间的底噪附近') + '超过 ' + gapB + ' 拍，算停了一次；结尾的长音不算）',
        st.stops ? '停了 ' + st.stops + ' 次：' + st.stopList.map(function (s0) { return s0.end ? '最后一个和弦晚了约 ' + Math.round(endS) + ' 拍（落在第 ' + st.endAt.bar + ' 小节第 ' + st.endAt.beat + ' 拍，' + byWhat + '该在第 ' + lastB + ' 小节第 1 拍）：' + (useM ? '多半是按着键（或踩着踏板）停了一下，听起来像长音，回放找一找' : '多半是中间停了一下，左手的余音盖住了，听不出停在哪里，回放找一找') + (Math.abs(endS - 4 * Math.round(endS / 4)) < 0.5 ? '；正好晚了整小节的，也可能是' + fixWhat + '比弹的少了' : '') : '第 ' + s0.bar + ' 小节停了约 ' + (Math.round(s0.beats * 2) / 2) + ' 拍' + (s0.kind === 'hold' || s0.kind === 'holdq' ? (!useM ? '（该弹下一个和弦的地方晚了这么多）' : s0.kind === 'holdq' ? '（松开键停了）' : '（按着键没有新的按键）') : ''); }).join('；') : '没有停', 'stops');      // E176; the microphone cannot tell keys held (E182); MIDI let go (E189)
      if (st.metroGrid) row('速度（骨架弹法跟着节拍器弹，照节拍器的速度）', bs + '=' + bpm + (bpm !== bpmR ? '，是' + (!passId && officialBpm && bpm !== officialBpm ? '选的速度 ' : '原速 ') + bs + '=' + bpmR + ' 的 ' + Math.round(bpm / bpmR * 100) + '%' : ''), 'speed');      // E182
      else row('速度（' + (useM ? '照左手的起音找拍子' : '照听到的起音找拍子') + '，最后 2 小节不算）',
        st.bpm ? '平均 ' + bs + '=' + Math.round(st.bpm) + '，是' + (!passId && officialBpm && bpm !== officialBpm ? '选的速度 ' : '原速 ') + bs + '=' + bpmR + ' 的 ' + Math.round(st.bpm / bpmR * 100) + '%' + (st.groups && st.groups.length ? '；每 4 小节：' + st.groups.map(function (g) { return g.bpm === null ? '—' : Math.round(g.bpm); }).join('、') : '') : '弹得太短，算不出（要 3 小节以上）', 'speed');
      if (thU.some(function (x) { return x.k === 'lead'; })) row('开头 4 小节的速度（和目标 ' + bs + '=' + bpm + ' 比）', g0P ? bs + '=' + (Math.round(g0P * 10) / 10) + '，' + (Math.round(mets.lead * 10) / 10 === 0 ? '和目标一样' : (g0P >= bpm ? '快了 ' : '慢了 ') + (Math.round(mets.lead * 10) / 10) + '%') : '弹得太短，算不出（要 6 小节以上）', 'lead');      // E127
      if (st.drift !== undefined && st.drift !== null && !st.metroGrid) row('速度波动（每 4 小节和开头的 4 小节比，最多差多少）', (Math.round(st.drift * 10) / 10) + '%', 'drift');
      if (secs) row('副歌比主歌响多少（dB' + (useM ? '，由力度换算：旋律、伴奏各算一个，取平均' : '') + '）', st.chorus === null || st.chorus === undefined ? '没有弹到主歌、副歌' : (st.chorus >= 0 ? '+' : '') + st.chorus.toFixed(1), 'chorus');
      if (useM) {
        row('旋律比同时按下的其他音响多少（力度值，平均；旋律在最上面）', st.topv === null || st.topv === undefined ? '—' : (st.topv >= 0 ? '+' : '') + Math.round(st.topv), 'topv');
        row('C3 以下三个以上不同音名同时按下（密集和弦）', st.lowdense ? st.lowdense + ' 次（第 ' + st.lowList.filter(function (x, i, a) { return a.indexOf(x) === i; }).join('、') + ' 小节）' : '没有', 'lowdense');
        if (crP) { var cT = thU.filter(function (x) { return x.k === 'cerr'; })[0]; row('和弦（连 MIDI，按先后对）', crP.err ? '错 ' + crP.err + ' 处：' + chordRowsText(crP.rows, true) : '都对', cT ? 'cerr' : null); }
        if (perfMelS) row('旋律（主歌、副歌的旋律音照题面按先后对；加的八度、填充、装饰音不算错）', melP ? '对了 ' + melP.hit + ' / ' + melP.n + '（' + Math.round(melP.rate * 100) + '%）' + (melP.miss.length ? '；漏了：' + melP.miss.join('、') : '') + (melP.wrong.length ? '；弹错：' + melP.wrong.join('、') : '') + (melP.rate < 0.5 ? '（对上的这么少，多半是上面填的前奏小节数和你弹的不一样）' : '') : '对不上（题面的谱或段落图读不出来）', 'mel');      // E131
      }
      var notes = '';
      if (endS !== null && endS <= -1.75) notes += '<div class="pn-note">最后一个和弦比' + byWhat + '该在的地方（第 ' + lastB + ' 小节第 1 拍）早了约 ' + Math.round(-endS) + ' 拍：' + (secs ? '上面填的前奏、尾奏小节数对吗' : '上面填的小节数对吗') + '？还是中间少弹了几拍？</div>';      // E130; E216
      if (endS !== null && !secs && st.endTol && endS >= 1.75 && endS < st.endTol && !(st.stopList || []).some(function (s0) { return s0.end; })) notes += '<div class="pn-note">最后一个和弦比照你填的小节数该在的地方（第 ' + lastB + ' 小节第 1 拍）晚了约 ' + Math.round(endS) + ' 拍：结尾渐慢了（最后两小节慢了约 ' + Math.round((st.endRit - 1) * 100) + '%），晚这么多不算停；中间要是按着键、踩着踏板停过，回放听得出。</div>';      // E216
      var skip0 = skipO ? (box.getAttribute('data-skip') || '').split(/[\s,]+/).filter(Boolean).join('、') : '';      // E210: re-measured with fewer
      if (st.skip && st.skip.length) notes += '<div class="pn-note">第 ' + st.skip.join('、') + ' 小节不算速度（谱上的渐慢、延长、自由速度），那几小节里的停顿也不算' + (skip0 ? '（按勾好的重新算过，原来填的是第 ' + skip0 + ' 小节）' : '') + '。</div>';      // E143
      else if (skip0) notes += '<div class="pn-note">按勾好的重新算过：每一小节都算速度（原来填的第 ' + skip0 + ' 小节都去掉了）。</div>';      // E210
      if (secs) notes += '<div class="pn-note">段落：' + secs.map(function (s0) { return '第 ' + s0.b0 + '–' + s0.b1 + ' 小节' + (s0.tag === 'C' ? '副歌' : s0.tag === 'V' ? '主歌' : (s0.b0 === 1 ? '前奏' : '尾奏')); }).join('，') + '（照拍子数小节；前奏、尾奏写错了，副歌的位置就不对）。</div>';
      if (!useM) notes += '<div class="pn-note">只有麦克风：停顿、速度靠听到的琴声算（钢琴走耳机时测不了）；旋律是不是最响' + (perfMelS ? '、旋律的音弹对没有' : '') + '、C3 以下有没有密集和弦，回放听、对照编配表自评。</div>';      // E131: the melody on MIDI only
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict ' + (ok ? 'pass' : 'fail') + '">' + (ok ? '这一遍合格' : '这一遍没有合格') + '</div><table><tr><th>核对</th><th>结果</th><th></th></tr>' + rows + '</table>' + notes +
        (perfForm ? '<div class="pn-note">机器只核对上面这几件事；检查表里别的几条（前奏、尾奏、两种伴奏型、填充……），回放对照编配表自己核对。</div>' : '');      // 7l E171: only with data-form (编配)
      addPlayback();
      var mP = {}; Object.keys(mets).forEach(function (k) { if (mets[k] !== null && mets[k] !== undefined) mP[k] = Math.round(mets[k] * 1000) / 1000; }); mP.bpm = bpm;
      if (recordable()) { dropHeld(); PN.records.attempt(passId, ok, recM(mP), { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') }); PN.records.resultBar(res, passId, ok); }      // E210: dropHeld
      else noteNotRecorded();
      box._last = { metrics: mP, ok: ok, stats: st };
    }
    function keyDone() { var cbK = cexpS || ckeyS === 'chart' ? chartBoxOf() : null; if (cbK && cbK._keyDone) cbK._keyDone(); }      // E102: 交卷 — the key may be named now
    // ---- qa (书问你答): the book plays a question of data-qbars bars, you answer in the next data-abars bars (the metronome keeps
    //      ticking). Auto-checked for every round: at least data-min notes inside the answer bars, the last one is the tonic
    //      (data-tonic, any octave), and nothing is played after the answer bars (before the next question starts).
    var qaQs = (box.getAttribute('data-questions') || '').split(';').map(function (x) { return x.trim(); }).filter(Boolean);
    var qaQBars = +(box.getAttribute('data-qbars') || 2), qaABars = +(box.getAttribute('data-abars') || 2), qaMin = +(box.getAttribute('data-min') || 2);
    var qaTonicPc = 0; try { qaTonicPc = MT.pc((box.getAttribute('data-tonic') || 'C4').replace('♯', '#').replace('♭', 'b')); } catch (e) { }
    var qaMinPitch = 0; try { if (box.getAttribute('data-minpitch')) qaMinPitch = MT.midi(box.getAttribute('data-minpitch').replace('♯', '#').replace('♭', 'b')); } catch (e) { }
    function startQA(c) {
      if (!qaQs.length) { status.textContent = '（data-questions 没有写问句）'; return; }
      introV = [];
      var beatDur = 60 / bpm, perBar = mi.beats, barDur = perBar * beatDur, roundBars = qaQBars + qaABars;
      met = new PN.Metro({ bpm: bpm, meter: meter, accent: true, countIn: countIn, hi: true });
      met.start();
      plan = { qa: [], from: met.beatTime(0) };
      var bookOn = qaQs.map(function (q, i) {            // when the book's own question notes start (ctx seconds)
        var qStart = met.beatTime(i * roundBars * perBar), ts = [];
        MT.seqParse(q).forEach(function (it) {
          if (it.notes.length) ts.push(qStart + it.t * beatDur);
          it.notes.forEach(function (n) { introV.push(MT.audio.tone(MT.freq(n), qStart + it.t * beatDur, Math.max(0.1, it.beats * beatDur * 0.95), { vel: 0.72, timbre: 'piano' })); });      // E206: kept
        });
        return ts;
      });
      /* 7q E181 (第 75 课审稿: 第 1 轮答完以后第 5 拍又弹一个音——落在下一句问句的第 2 小节——判合格): “答完不再弹” is checked to the end of the
         next question (it was its first bar; the last 0.15 s before the next answer is that answer's — an early first note), and after the
         last answer for one bar (it was 0.6 s: the recording goes on for that bar). The book's own question notes are not the learner's
         (book, ±0.09 s) */
      qaQs.forEach(function (q, i) {
        var aStart = met.beatTime((i * roundBars + qaQBars) * perBar), aEnd = aStart + qaABars * barDur;
        plan.qa.push({ q: q, start: aStart, end: aEnd, lateTo: i + 1 < qaQs.length ? aEnd + qaQBars * barDur - 0.15 : aEnd + barDur, book: bookOn[i].concat(bookOn[i + 1] || []) });
      });
      plan.to = plan.qa[plan.qa.length - 1].end;
      status.textContent = (countIn ? '先听一小节预备拍。' : '') + '书弹 ' + qaQBars + ' 小节问句，你接着弹 ' + qaABars + ' 小节答句，最后落在主音上；答完，手停到书的下一句问句弹完；一共 ' + qaQs.length + ' 轮，节拍器一直响，最后一轮答完再停一小节。';
      autoStop = setTimeout(finish, Math.max(500, (plan.qa[plan.qa.length - 1].lateTo - c.currentTime + 0.3) * 1000));      // E181: one bar after the last answer
    }
    function showQA(cap, ctx) {
      var qaOpt = { min: qaMin, tonicPc: qaTonicPc, minPitch: qaMinPitch, beatDur: 60 / bpm }, useMq = !!(midiEv && midiEv.length);      // 7q E209
      var oLq = useMq ? (MT.audio.ctx && (MT.audio.ctx.outputLatency || 0)) + (MT.audio.ctx && MT.audio.ctx.baseLatency || 0) : 0;
      var rounds = useMq ? PN.qaRoundsMidi(midiEv.map(function (e) { return { t: e.t - oLq, note: e.note }; }), plan.qa, qaOpt) : PN.qaRounds(cap, ctx.latency, plan.qa, qaOpt), okN = 0, rowsH = '';
      rounds.forEach(function (r, i) {
        if (r.ok) okN++;
        rowsH += '<tr><td>第 ' + (i + 1) + ' 轮</td><td>' + r.n + ' 个音</td><td>' + (r.last !== null ? MT.name(MT.fromMidi(r.last), 'zh') : '—') + (r.home ? ' ✓' : '') + '</td><td>' + (r.late ? '答句后还在弹' + (r.lateAt && r.lateAt.length ? '（' + r.lateAt.join('、') + '）' : '') : '—') + '</td><td class="' + (r.ok ? 'pass' : 'fail') + '">' + (r.ok ? '✓' : '✗') + '</td></tr>';
      });
      var need = +(box.getAttribute('data-goal') || plan.qa.length), okAll = okN >= need;
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict ' + (okAll ? 'pass' : 'fail') + '">' + okN + ' / ' + plan.qa.length + ' 轮答句合格' + (okAll ? '：合格' : '') + '</div>' +
        '<table><tr><th>轮</th><th>答句里弹了</th><th>最后一个音</th><th>答句之后</th><th></th></tr>' + rowsH + '</table>' +
        '<div class="pn-note">机器只核对三件事：答句里至少弹了 ' + qaMin + ' 个音；最后一个音是主音（哪个八度都行）；答完不再弹（到书的下一句问句弹完；最后一轮到答完以后一小节）。答句好不好听、像不像在“回答”，用回放和书里的检查表自己判断。</div>' +
        (useMq ? '<div class="pn-note">连着 MIDI：答句照 MIDI 判（一起按下的几个键算一下），书的问句照常从 iPad 放，戴耳机也可以。</div>' : '');      // E209
      addPlayback();
      if (recordable()) { PN.records.attempt(passId, okAll, { qa: okN }, { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') }); PN.records.resultBar(res, passId, okAll); }
      else noteNotRecorded();
      box._last = { metrics: { qa: okN }, ok: okAll };
    }
    // ---- cards (节奏卡测验): one card at a time — 1 bar to read (silent), 1 bar count-in, 1 bar to play; auto-scored
    var cardLesson = +(box.getAttribute('data-lesson') || 3), nCards = +(box.getAttribute('data-n') || 8), cardGoal = +(box.getAttribute('data-goal') || (nCards - 1));
    var cardDev = +(box.getAttribute('data-dev') || 60), cardHost = null;
    function startCards(c) {
      var pats = PN.rhythmPatterns(cardLesson, nCards, meter, { focus: +box.getAttribute('data-focus') || 0 });
      if (!cardHost) { cardHost = el('div', 'pn-card big'); box.insertBefore(cardHost, res); }
      met = new PN.Metro({ bpm: bpm, meter: meter, accent: true, countIn: 0, hi: true, silentFn: function (bar) { return bar % 3 === 0; } });
      met.start();
      var beatDur = 60 / bpm, barDur = mi.beats * beatDur;
      plan = { cards: [], from: met.beatTime(0) };
      pats.forEach(function (pt, i) {
        var readBar = met.beatTime(3 * i * mi.beats), playBar = met.beatTime((3 * i + 2) * mi.beats), times = [], t = 0, exp = [];
        pt.forEach(function (d) { if (d > 0) exp.push(playBar + t * beatDur * (0.25 / mi.beatNote)); t += Math.abs(d); });
        plan.cards.push({ pat: pt, start: playBar, end: playBar + barDur, expect: exp });
        setTimeout(function () { if (!rec) return; cardHost.innerHTML = '<div class="pn-note">第 ' + (i + 1) + ' / ' + pats.length + ' 张：先看一小节，再听一小节预备拍，然后弹</div>'; var d = el('div'); cardHost.appendChild(d); PN.renderAbc(d, PN.rhythmAbc(pt, meter), 1.6); },
          Math.max(0, (readBar - c.currentTime) * 1000));
      });
      plan.to = plan.cards[plan.cards.length - 1].end;
      status.textContent = '每张卡：节拍器不响的那一小节只看谱，接着一小节预备拍，然后在一个键上弹出来。';
      autoStop = setTimeout(finish, Math.max(500, (plan.to - c.currentTime + 0.6) * 1000));
    }
    function showCards(cap, ctx) {
      // MIDI connected: the key presses themselves (keys struck within 50 ms count as one); otherwise the microphone's onsets
      var useM = !!(midiEv && midiEv.length), on;
      if (useM) {
        var ac = MT.audio && MT.audio.ctx, outLatC = ac ? (ac.outputLatency || 0) + (ac.baseLatency || 0) : 0;
        var mo = midiEv.map(function (e) { return { t: e.t - outLatC, vel: e.vel, note: e.note }; }).sort(function (a, b) { return a.t - b.t; });
        on = (PN.midiClusters ? PN.midiClusters(mo, 0.05).ons : mo).map(function (o) { return o.t; });
      } else {
        var xs = D.lowpass(cap.x, cap.sr, 2000);
        on = D.onsets(xs, cap.sr, { maxHz: 1900, extend: 0.03 }).map(function (o) { return cap.t0 + o.t - ctx.latency; });
      }
      var beatDur = 60 / bpm, tol = Math.min(0.2, beatDur / 8), okN = 0, rowsH = '';     // stage rule: no single note more than 1/8 beat off
      plan.cards.forEach(function (cd, i) {
        var mine = on.filter(function (t) { return t >= cd.start - 0.15 && t < cd.end - 0.08; });
        var g = D.matchGrid(mine, cd.expect, tol), ad = g.dev.map(Math.abs), mean = ad.length ? D.stats(ad).mean : 999;
        // a whole-bar-rest card is right when nothing was played in its bar
        var ok = cd.expect.length ? (g.missing === 0 && g.extra === 0 && mean <= cardDev) : mine.length === 0;
        if (ok) okN++;
        rowsH += '<tr><td>第 ' + (i + 1) + ' 张</td><td>' + mine.length + ' / ' + cd.expect.length + '</td><td>' + (ad.length ? Math.round(mean) + ' 毫秒' : '—') + '</td><td class="' + (ok ? 'pass' : 'fail') + '">' + (ok ? '✓' : '✗') + '</td></tr>';
      });
      var okAll = okN >= cardGoal;
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict ' + (okAll ? 'pass' : 'fail') + '">' + okN + ' / ' + plan.cards.length + ' 张弹对（标准 ≥ ' + cardGoal + ' 张）</div><table><tr><th>卡</th><th>弹了几下 / 应有</th><th>平均偏差</th><th></th></tr>' + rowsH + '</table>' +
        '<div class="pn-note">一张算对：不多弹、不漏弹，平均偏差 ≤ ' + cardDev + ' 毫秒，每一下都在 ±' + Math.round(tol * 1000) + ' 毫秒以内。' + (useM ? '（这一遍用 MIDI 的按键时间判。）' : '') + '</div>';
      addPlayback();
      if (recordable()) { PN.records.attempt(passId, okAll, { cards: okN }, { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') }); PN.records.resultBar(res, passId, okAll); }
      else noteNotRecorded();
      box._last = { metrics: { cards: okN }, ok: okAll };
    }
    /* data-prep="10" / "120" (阶段 7 第 1 批 E22; 第 61 课 ★“10 秒内开始弹”、第 62 课和毕业 G“准备 2 分钟”): "● 开始" (in a 题组: the
       question showing) starts a countdown with the prompt in view; at 0 the take starts by itself (the count-in first); "▶ 现在开始"
       starts it earlier. The seconds used are shown with the result and in the 题组's table. */
    var prepS = Math.max(0, +(box.getAttribute('data-prep') || 0) || 0), prepT = null, prepAt = 0;
    box._prepUsed = null; box._prepAuto = false;
    function prepMmss(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
    function prepStop() { if (prepT) { clearInterval(prepT); prepT = null; } }
    function prepGo(auto) { prepStop(); box._prepUsed = Math.min(prepS, Math.round((Date.now() - prepAt) / 1000)); box._prepAuto = !!auto; start(); }
    function beginPrep() {
      prepAt = Date.now(); box._prepUsed = null; bGo.textContent = '▶ 现在开始'; if (box._onPrep) box._onPrep();
      var tick = function () {
        if (gone()) { killGone(); return; }      // E206: the countdown of a box taken off the page stops, the take never starts
        var left = prepS - (Date.now() - prepAt) / 1000;
        if (left <= 0) { prepGo(true); return; }
        status.textContent = '准备：还剩 ' + prepMmss(left) + '。准备好了点“现在开始”；时间到会自己开始（先响预备拍）。';
      };
      tick(); prepT = setInterval(tick, 250); watchOn();
    }
    box._beginPrep = function () { if (!rec && !prepT && prepS) beginPrep(); };
    bGo.onclick = function () {
      if (!rec && !prepT && askMissing()) { status.textContent = askMissing(); return; }      // E148
      if (!rec && !prepT && midiOnly && !midiOk()) {      // E48: nothing is recorded without MIDI
        status.textContent = ''; res.style.display = ''; res.innerHTML = '<div class="pn-note">' + (needMidi ? NEED_MIDI_TXT : '没有连 MIDI：这一项只在连 MIDI 时测，这一遍不录、不记。照图注自评。') + '</div>'; return;      // 7z
      }
      if (!rec && !prepT && chartOn) {      // E24: a measured take is on a chart not seen before; practice: the chart there is (one if none)
        var cb = chartBoxOf();
        box._chartTime = null;
        if (cb && cb._genNew) {
          // 阶段 7 第 2c 批: the hidden guitar chart worked out today (not measured, the answer hidden) is the one measured: its clock
          // stops now (over its data-time = this take fails); after that a measured take gets a new chart again
          if (passId && cb._genReady && cb._genReady()) box._chartTime = cb._genMeasure();
          else if (passId) {
            /* 7q E197 (协调人: 看到谱以后点停、再点“● 开始”，算换谱): the chart of the last measured take, seen and not judged (stopped, or
               the page left), is skipped by a new one — E87: asked first, one fail */
            if (cb._genOpen && cb._genOpen()) {
              if (!window.confirm('上一份谱是测量开始时出的、还没测完：现在重新开始，会另出一份新谱，这一项记一次没合格（看过题再换，等于挑题）。重新开始吗？')) return;
              if (PN.records) PN.records.attempt(passId, false, { swap: 1 }, { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') });
              if (cb._genJudged) cb._genJudged();
            }
            cb._genNew({ measured: true });
          }
          else if (!cb._genHas()) cb._genNew();
          if (!passId && cb._genPracticeTime) box._chartTime = cb._genPracticeTime();      // 第 5 批 E96: practice stops the clock and shows the time too
        }
        box._chartInfo0 = cb && cb._chartInfo ? cb._chartInfo() : null;      // E66: the chart of this take (its seed, its key, the key drawn)
        box._peek0 = !!(cb && cb._drawPeek && cb._drawPeek());      // 7l E169: an exam's drawn key whose answer was looked at before this take
        if (passId && cb && cb._drawMeasured) cb._drawMeasured();      // 7m E169b: this draw has had a measured take
        chartSync();
      }
      if (rec && chartEarly()) return;      // E197: stopped before the end of a measured chart take — asked, one fail, no result
      if (rec) finish(); else if (prepT) prepGo(false); else if (prepS) beginPrep(); else start(); };
    /* 7q E197: “■ 停止” before the last bar of a measured take on a generated chart (data-pass) — like changing the chart (E87): asked
       first; then the take stops with no result, the item one fail, and the next “● 开始” gives a new chart (the whole preparation) */
    function chartEarly() {
      var cbE = chartOn && passId ? chartBoxOf() : null, acE = MT.audio && MT.audio.ctx;
      if (!cbE || !cbE._genOpen || !cbE._genOpen() || !plan || !plan.to || !acE || acE.currentTime > plan.to - 60 / bpm) return false;
      if (!window.confirm('现在停下：这一份谱记一次没合格（看过题再停，等于挑题）；要测，再点“● 开始”，会另出一份新谱。停下吗？')) return true;
      box._abort(); if (bPain) bPain.style.display = 'none';
      if (PN.records) PN.records.attempt(passId, false, { swap: 1 }, { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') });
      if (cbE._genJudged) cbE._genJudged();
      res.style.display = ''; res.innerHTML = '<div class="pn-verdict fail">停下了：这一份谱记了一次没合格</div><div class="pn-note">要测，再点“● 开始”：会另出一份没见过的新谱，' + (prepS ? '满 ' + prepS + ' 秒准备。' : '看到以后开始。') + '</div>';
      return true;
    }
    // 7q E197: the chart changed in the preparation's countdown — the countdown stops, back to not started; changed while the take
    // records — the take stops, not judged (the change is already one fail)
    box._cancelPrep = function () {
      if (prepT) {
        prepStop(); box._prepUsed = null; bGo.textContent = '● 开始';
        status.textContent = '换了谱：倒计时停了，换来的这一份只算练习。要测，再点“● 开始”：会另出一份新谱，满 ' + prepS + ' 秒准备。';
      } else if (rec && box._abort()) {
        if (bPain) bPain.style.display = 'none';
        status.textContent = '换了谱：这一遍停了，不判；换来的这一份只算练习。要测，再点“● 开始”：会另出一份新谱' + (prepS ? '，满 ' + prepS + ' 秒准备。' : '。');
      }
    };
    box._pnSim = function (cap, gridPlan) { plan = gridPlan || null; lastCap = cap; show(cap); return box._last; };   // tests (7z: the take kept, as a real one is, for “回放这一遍”)
    box._plan = function () { return plan; };      // tests (7q E181): the plan start() made
    box._planFor = function (firstBeat) {      // tests (阶段 7 第 2e 批): the plan of a pattern take starting at firstBeat, as start() makes it
      if (!pattern) return null;
      var beatDur = 60 / bpm, perBar = mi.beats, pn = patternNotes(pattern, beatDur, mi.beatNote, swingOn);
      return { grid: pn.map(function (q) { return firstBeat + q.t; }), step: beatDur / 2,
        gridBeat: pn.map(function (q) { var b = q.t / beatDur; return Math.abs(b - Math.round(b)) < 0.02 ? Math.round(b) % perBar : -1; }),
        gridBar: pn.map(function (q) { return Math.floor(q.t / beatDur / perBar + 1e-6); }), gridEighth: mi.compound ? eighthsOf(pn, beatDur, perBar) : null, swing: swingOn ? swingTriples(pn) : null,
        from: firstBeat, to: firstBeat + bars * perBar * beatDur, longNotes: holdBoth ? longNotesFor(pn) : null, clicks: [] };      // E205: as start()
    };
    box._pnSimMidi = function (ons, offs, gridPlan, ccs) {     // tests: a take measured by MIDI (ons: [{t, note, vel}], ctx seconds; ccs: pedal [{t, val}])
      midiEv = ons; midiOff = offs || []; midiCC = ccs || []; plan = gridPlan || null; lastCap = null;
      show({ x: new Float32Array(0), sr: 44100, t0: 0 }); midiEv = null; return box._last;
    };
  }
  PN.register('.pn-rec', initRec);

  function devChart(dev, marks) {      // marks: positions (in dev) of watched notes, drawn in orange with their number below
    var W = 560, H = 120, n = dev.length, mx = Math.max(60, Math.max.apply(null, dev.map(Math.abs)));
    var s = '<svg class="pn-chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="max-width:' + W + 'px"><line x1="30" y1="60" x2="' + (W - 6) + '" y2="60" stroke="#9aa8b8"/>';
    s += '<text x="2" y="14" font-size="11" fill="#667">偏差（毫秒，向上 = 晚）</text>';
    dev.forEach(function (d, i) {
      var x = 34 + i * (W - 44) / Math.max(1, n - 1), y = 60 - d / mx * 50;
      s += '<line x1="' + x + '" y1="60" x2="' + x + '" y2="' + y + '" stroke="' + (Math.abs(d) > 50 ? '#c0392b' : '#2a5db0') + '" stroke-width="3"/>';
      if (marks && marks.indexOf(i) >= 0) s += '<path d="M' + (x - 5) + ' ' + (H - 2) + 'L' + (x + 5) + ' ' + (H - 2) + 'L' + x + ' ' + (H - 10) + 'Z" fill="#d9822b"/>';
    });
    return s + '</svg>';
  }
  function dbChart(dbs, marks) {
    if (!dbs.length) return '';
    var W = 560, H = 100, n = dbs.length, lo = Math.min.apply(null, dbs) - 2, hi = Math.max.apply(null, dbs) + 2;
    var s = '<svg class="pn-chart" viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="max-width:' + W + 'px"><text x="2" y="12" font-size="11" fill="#667">每个音的音量（dB）</text>';
    dbs.forEach(function (d, i) {
      var x = 34 + i * (W - 44) / Math.max(1, n - 1), y = 92 - (d - lo) / Math.max(1, hi - lo) * 72;
      s += '<circle cx="' + x + '" cy="' + y + '" r="4" fill="#2f7d4f"/>';
      if (marks && marks.indexOf(i) >= 0) s += '<circle cx="' + x + '" cy="' + y + '" r="8" fill="none" stroke="#d9822b" stroke-width="2.5"/>';
    });
    return s + '</svg>';
  }

  // ================================================================ .pn-calib : loopback latency calibration
  function initCalib(box) {
    box.classList.add('pn-w'); box.innerHTML = '';
    box.appendChild(el('div', 'pn-head', '▶ 延迟校准（开课准备）'));
    box.appendChild(el('p', 'pn-note', '把 iPad 放在谱架上平时的位置，音量开到一半，周围保持安静。点“开始校准”后，iPad 会响 8 下，麦克风同时录音，书就能算出这台设备“发声 + 收音”的延迟。'));
    var row = el('div', 'pn-row'), b = el('button', 'pn-btn big', '● 开始校准'), out = el('span', 'pn-note', PN.latency() === null ? '还没校准' : '当前延迟：' + Math.round(PN.latency() * 1000) + ' 毫秒');
    row.appendChild(b); row.appendChild(out); box.appendChild(row);
    b.onclick = function () {
      out.textContent = '正在打开麦克风……';
      PN.mic.open().then(function () {
        var c = MT.audio.ensure(), r = PN.mic.record(), t0 = c.currentTime + 0.5, times = [];
        for (var i = 0; i < 8; i++) { times.push(t0 + i * 0.5); MT.audio.perc('wood', t0 + i * 0.5, 1); }
        out.textContent = '正在测……';
        setTimeout(function () {
          if (!box.isConnected) { try { r.stop(); } catch (e) { } return; }      // 7q E206: taken off the page — no latency saved
          var cap = r.stop(), on = D.onsets(cap.x, cap.sr, { gate: 8 }).map(function (o) { return cap.t0 + o.t; });
          var g = D.matchGrid(on, times, 0.35);
          if (g.dev.length < 6) { out.textContent = '没听清（只识别到 ' + g.dev.length + ' 下）。请调大音量、靠近一点，再试一次。'; return; }
          var dv = g.dev.slice().sort(function (a, b) { return a - b; }), med = dv[Math.floor(dv.length / 2)] / 1000;
          var spread = Math.round(dv[dv.length - 1] - dv[0]);      // ms between the earliest and the latest of the clicks
          if (spread > 30) { out.textContent = '这一次 ' + g.dev.length + ' 下之间相差 ' + spread + ' 毫秒，太散了（应在 30 毫秒以内）：关掉附近的声音、iPad 别动，再测一次。没有保存。'; return; }
          var prev = PN.latency();
          PN.setLatency(med);
          out.textContent = '校准完成：本机延迟约 ' + Math.round(med * 1000) + ' 毫秒（' + g.dev.length + ' 下之间最多相差 ' + spread + ' 毫秒；已保存，录音分析器会自动扣除）。' +
            (prev !== null ? ' 上一次是 ' + Math.round(prev * 1000) + ' 毫秒' + (Math.abs(prev - med) * 1000 <= 10 ? '，两次相差不到 10 毫秒：测稳了。' : '，两次相差超过 10 毫秒：再测一次，看哪个数能重复出来。') : ' 建议再测一次：两次相差不到 10 毫秒，就算测稳了。');
        }, (t0 - c.currentTime + 4.5) * 1000);
      }).catch(function (err) { out.textContent = '麦克风用不了：' + String(err.message || err); });
    };
  }
  PN.register('.pn-calib', initCalib);

  // ================================================================ .pn-pitch : singing pitch meter
  function initPitch(box) {
    var targets = parseNotes(box.getAttribute('data-target')), tol = +(box.getAttribute('data-tol') || 100);
    var anyOct = box.getAttribute('data-octave') === 'any', goalA = +(box.getAttribute('data-goal') || 0.8);
    var mode = box.getAttribute('data-mode') || (targets.length ? 'match' : 'free'), passId = box.getAttribute('data-pass') || '';
    // data-noref="1": a test, not practice — no reference tone, no note names, no live cents; a started take is always recorded
    // (stopping half way = not passed); a target not sung within data-maxwait seconds (default 8) counts as missed
    var noref = box.getAttribute('data-noref') === '1', maxWait = +(box.getAttribute('data-maxwait') || 8), tTarget = 0;
    /* 阶段 7 第 2 批 E46 (测验版): the long notes heard are put on the targets at the end (PN._pitchAlign), not strictly one after
       another — a long note left out, or a sound that is none of them (a cough, a notification), no longer shifts all the rest.
       data-bpm="72" + data-at="1 2 4 6 8 9 10 12 14 16" (each target's bar, or bar:beat; data-meter, default 4/4): by time windows,
       the song's time line found from the notes heard. The take ends when as many notes have been heard (or waited for, data-maxwait)
       as there are targets and the last target has its note; until then "■ 停止" with all of them in = the result, not "stopped". */
    var atBpm = +(box.getAttribute('data-bpm') || 0), atS = (box.getAttribute('data-at') || '').trim(), atTimes = null, atBeat = 0;
    if (noref && atBpm > 0 && atS) {
      var atMet = (box.getAttribute('data-meter') || '4/4').split('/'), atNum = +atMet[0] || 4, atDen = +atMet[1] || 4;
      var atPer = atDen === 8 && atNum % 3 === 0 ? atNum / 3 : atNum;      // 6/8: two beats a bar (♩.=)
      atBeat = 60 / atBpm;
      atTimes = atS.split(/\s+/).map(function (tk) { var m0 = /^(\d+)(?::([\d.]+))?$/.exec(tk); return m0 ? ((+m0[1] - 1) * atPer + (m0[2] ? +m0[2] - 1 : 0)) * atBeat : null; });
      if (atTimes.length !== targets.length || atTimes.some(function (v) { return v === null; })) atTimes = null;
    }
    var caps = [], tOuts = 0, tStart = 0, stableM = [], stableT0 = 0, nAl = null;
    // a practice copy of a pass / exam item (data-mark="pass-l27-4", several allowed; no data-pass): singing here warms that
    // item up, so today's next "first attempt" of it is not a cold start / review / exam (once per take)
    var markIds = passId ? [] : (box.getAttribute('data-mark') || '').split(/\s+/).filter(Boolean), marked = false;
    function markIt() { if (marked || !markIds.length || !PN.records || !PN.records.markPractice) return; marked = true; PN.records.markList(markIds.join(' ')); }
    box.classList.add('pn-w'); box.innerHTML = '';
    box.appendChild(el('div', 'pn-head', '▶ 音准检测' + (targets.length ? '（' + targets.length + ' 个目标音，允许 ±' + tol + ' 音分）' : '')));
    var row = el('div', 'pn-row'), bGo = el('button', 'pn-btn big', '● 开始'), bRef = el('button', 'pn-btn', '♪ 听目标音');
    var big = el('div', 'pn-bpm', '—'), info = el('span', 'pn-note', '');
    // 第 7 批 E155 (R1B 必改 7: x7 ② Y 中途停下记了没合格): a measured box (data-pass) has "疼痛，停下" while it listens — no result,
    // the item's day as after a pain stop anywhere else (不算没过; an exam: 不记成绩)
    var isExamP = /^exam-/.test(passId), bPainP = passId ? el('button', 'pn-btn', isExamP ? '疼痛，停下（不记成绩）' : '疼痛，停下（不算没过）') : null;
    if (bPainP) bPainP.style.display = 'none';
    row.appendChild(bGo); if (bPainP) row.appendChild(bPainP); if (targets.length && !noref) row.appendChild(bRef); row.appendChild(big); row.appendChild(info); box.appendChild(row);
    var res = el('div', 'pn-res'); res.style.display = 'none'; box.appendChild(res);
    var idx = 0, got = [], c = null, an = null, buf = null, src = null, run = false, raf = 0, stable = [], longs = [], curSeg = [], segNote = null;
    var freeCand = null, freeCnt = 0, freeShown = null, freeHist = [], hist = el('div', 'pn-note pn-pitchhist', '');
    var waitGap = false, quiet = 0;      // after each target: wait for a short silence, so one long note cannot fill several targets
    if (!targets.length) box.appendChild(hist);
    if (box.getAttribute('data-intro')) box.insertBefore(el('div', 'pn-note', PN.musignHtml ? PN.musignHtml(box.getAttribute('data-intro')) : box.getAttribute('data-intro')), row);
    function name(m) { return MT.name(MT.fromMidi(m), 'zh'); }
    function refTone() { if (targets[idx] !== undefined) MT.playNotes([MT.fromMidi(targets[idx])], { dur: 1 }); }
    bRef.onclick = refTone;
    var fdt = 1000 / 60, lastFrameT = 0;      // measured frame time (ms): 60 Hz and 120 Hz screens give the same seconds below
    function frames(ms, min) { return Math.max(min || 2, Math.round(ms / fdt)); }
    function loop() {
      var nowF = performance.now(); if (lastFrameT && nowF - lastFrameT < 200) fdt = 0.9 * fdt + 0.1 * (nowF - lastFrameT); lastFrameT = nowF;
      if (!run) return;
      if (!box.isConnected) { brkPOff(); run = false; cancelAnimationFrame(raf); try { src.disconnect(); } catch (e) { } return; }      // 7q E206: off the page — stopped, nothing judged
      if (targets.length && noref && tTarget && performance.now() - tTarget > maxWait * 1000) {     // this long note never came: missed
        tOuts++; stable = []; stableM = []; idx = caps.length + tOuts; tTarget = performance.now(); waitGap = false;      // E46
        if (idx >= targets.length) { stop(); report(); return; }
        info.textContent = '第 ' + idx + ' 个没听到，接着唱第 ' + (idx + 1) + ' / ' + targets.length + ' 个长音';
      }
      an.getFloatTimeDomainData(buf);
      var lv = D.rmsDb(buf, 0, buf.length);
      if (PN.input && c.currentTime < (PN.input.muteUntil || 0)) { stable = []; stableM = []; raf = requestAnimationFrame(loop); return; }   // the book's own reference tone
      if (lv > -50) quiet = 0;
      if (lv > -50 && waitGap) { raf = requestAnimationFrame(loop); return; }
      if (lv > -50) {
        // singing targets: voice range 80–1000 Hz; free display (is the piano heard?): the same 60–2400 Hz as the key quizzes
        var r = targets.length ? D.yin(buf, c.sampleRate, 0, buf.length, 80, 1000) : D.yin(buf, c.sampleRate, 0, buf.length, 60, 2400);
        if (r.f0 && r.conf > (targets.length ? 0.75 : 0.82)) {
          var m = D.midiOf(r.f0);
          if (targets.length && noref) {      // E46: keep the note heard (its frames), match it to the targets at the end
            big.textContent = '● 在听'; big.style.color = '';
            if (!stableM.length) stableT0 = performance.now();
            stableM.push(m);
            if (stableM.length >= frames(400, 8)) {
              caps.push({ ms: stableM.slice(), t: (stableT0 - tStart) / 1000 }); stableM = []; stable = []; waitGap = true; tTarget = performance.now();
              idx = caps.length + tOuts;
              if (idx >= targets.length) {
                nAl = PN._pitchAlign(targets, caps, alOpt());
                if (nAl.lastHas || caps.length >= targets.length + 3) { info.textContent = '完成'; stop(); report(); return; }
                info.textContent = '已经收到 ' + caps.length + ' 个音，最后一个长音还没对上：接着唱完；唱完了就点“■ 停止”出结果';
              } else info.textContent = '第 ' + idx + ' 个记下了，接着唱第 ' + (idx + 1) + ' / ' + targets.length + ' 个长音';
            }
          } else if (targets.length && targets[idx] !== undefined) {
            var ce = Math.round((m - targets[idx]) * 100);
            if (anyOct) ce = ((ce + 600) % 1200 + 1200) % 1200 - 600;     // compare with the nearest octave of the target
            if (noref) { big.textContent = '● 在听'; big.style.color = ''; }
            else { big.textContent = (ce > 0 ? '+' : '') + ce + ' 音分'; big.style.color = Math.abs(ce) <= tol ? '#2f7d4f' : '#c0392b'; }
            stable.push(ce);
            if (stable.length >= frames(400, 8)) {           // 0.4 s of steady singing → take the median
              var s = stable.slice().sort(function (a, b) { return a - b; }), med = s[Math.floor(s.length / 2)];
              got.push(med); stable = []; idx++; waitGap = true; tTarget = performance.now();
              info.textContent = idx < targets.length ? (noref ? '第 ' + idx + ' 个记下了，接着唱第 ' + (idx + 1) + ' / ' + targets.length + ' 个长音' : '停一下，再唱下一个：' + name(targets[idx])) : '完成';
              if (idx >= targets.length) { stop(); report(); return; }
            }
          } else {
            var nm = Math.round(m);
            if (nm === freeCand) freeCnt++; else { freeCand = nm; freeCnt = 1; }
            if (freeCnt >= 3) {                       // three frames in a row agree: show it
              big.textContent = name(nm) + ' ' + ((m - nm) * 100 > 0 ? '+' : '') + Math.round((m - nm) * 100);
              if (nm !== freeShown) { freeShown = nm; freeHist.push(name(nm)); if (freeHist.length > 8) freeHist.shift(); hist.textContent = '最近认出的音：' + freeHist.join('　'); }
            }
            if (mode === 'long') {                          // the long note being sung (its own centre is found at the end)
              if (freeCnt >= 3 && nm !== segNote) { if (curSeg.length) longs.push(curSeg); curSeg = []; segNote = nm; }   // a new note (sung without a break)
              curSeg.push(m);
            }
          }
        }
      } else { stable = []; stableM = []; if (lv < -55) freeShown = null; if (++quiet >= frames(100, 3)) waitGap = false; if (mode === 'long' && quiet >= frames(50, 2) && curSeg.length) { longs.push(curSeg); curSeg = []; } }     // silence: the same key may be shown again next time; next target may start
      raf = requestAnimationFrame(loop);
    }
    function alOpt() { return { tol: tol, anyOct: anyOct, at: atTimes, beat: atBeat }; }
    function report() {
      res.style.display = '';
      var extraN = 0;
      if (targets.length && noref) { nAl = PN._pitchAlign(targets, caps, alOpt()); got = nAl.got.slice(); extraN = nAl.extra.length; }      // E46
      if (targets.length) {
        while (got.length < targets.length) got.push(null);          // stopped half way: the rest were not sung
        var okN = got.filter(function (v) { return v !== null && Math.abs(v) <= tol; }).length;
        var ok = okN >= (goalA >= 1 ? goalA : Math.ceil(targets.length * goalA));
        res.innerHTML = '<div class="pn-verdict ' + (ok ? 'pass' : 'fail') + '">' + okN + ' / ' + targets.length + ' 个音在 ±' + tol + ' 音分以内</div>' +
          '<div class="pn-note">' + got.map(function (v, i) { return (noref ? '第 ' + (i + 1) + ' 个（' + name(targets[i]) + '）' : name(targets[i])) + '：' + (v === null ? '没唱' : (v > 0 ? '+' : '') + v); }).join('　') + '</div>' +
          (extraN ? '<div class="pn-note">另外收到 ' + extraN + ' 个对不上任何长音的音（多唱的字、咳嗽、提示音一类），没有算进去。</div>' : '');
        if (passId && PN.records) PN.records.attempt(passId, ok, { hit: okN / targets.length }, { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') });
        if (got.some(function (v) { return v !== null; })) markIt();
      } else if (mode === 'long') {
        // steadiness, not accuracy: how much of each long note stays within ±tol cents of that note's OWN centre (median).
        // (Without target notes nothing can say whether the note is the right one: use data-target for 音准.)
        if (curSeg.length) { longs.push(curSeg); curSeg = []; }
        var segs = longs.filter(function (g) { return g.length >= frames(330, 10); }), inN = 0, allN = 0;      // a long note = at least 0.33 s
        segs.forEach(function (g) { var sg = g.slice().sort(function (a, b) { return a - b; }), med = sg[Math.floor(sg.length / 2)]; g.forEach(function (v) { allN++; if (Math.abs(v - med) * 100 <= tol) inN++; }); });
        if (!allN) { res.innerHTML = '<div class="pn-note">没有唱出足够长的音（每个音至少要唱稳约 0.3 秒）。</div>'; return; }
        var within = inN / allN; markIt();
        res.innerHTML = '<div class="pn-verdict">' + Math.round(within * 100) + '% 的时间离这个音自己的中心不超过 ±' + tol + ' 音分（' + segs.length + ' 个长音）</div><div class="pn-note">量的是长音稳不稳，不是唱得准不准；要量准不准，用带目标音的模唱。</div>';
        if (passId && PN.records) PN.records.attempt(passId, within >= +(box.getAttribute('data-goal') || 0.7), { hit: within }, { part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') });
      }
    }
    /* 7w E228: a measured take (data-pass) interrupted — the page hidden, the sound stopped by the system — stops at once and counts
       neither way (E211's sv mark), as an analyzer's take */
    var brkP = null;
    function brkPOff() { if (brkP) { brkP.stop(); brkP = null; } }
    function onBreakP(why) {
      if (!run) return;
      brkPOff(); run = false; cancelAnimationFrame(raf); try { src.disconnect(); } catch (e) { }
      bGo.textContent = '● 开始'; bGo.classList.remove('rec'); if (bPainP) bPainP.style.display = 'none'; info.textContent = '';
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict">这一遍不算数</div><div class="pn-note">这一遍' + PN.BREAK_TXT +
        '冷启动、复习那天：决定点不点“✗ 自评没合格”，再唱。请再唱一遍。' + PN.BREAK_TIP + '</div>';
      if (PN.records && PN.records.markPractice) PN.records.markPractice(passId, box.getAttribute('data-part') || null, box.hasAttribute('data-retest-only'), false, true);      // E211's sv
      var mkP = box.getAttribute('data-mark'); if (mkP && PN.records && PN.records.markList) PN.records.markList(mkP);
      box._last = { broke: why };
    }
    function start() {
      PN.mic.open().then(function () {
        c = MT.audio.ensure(); src = c.createMediaStreamSource(PN.mic.stream);
        an = c.createAnalyser(); an.fftSize = 2048; buf = new Float32Array(an.fftSize); src.connect(an);
        run = true; idx = 0; got = []; stable = []; longs = []; curSeg = []; segNote = null; res.style.display = 'none'; marked = false;
        brkPOff(); if (passId && PN.breakWatch) brkP = PN.breakWatch(onBreakP);      // E228
        caps = []; tOuts = 0; stableM = []; nAl = null; tStart = performance.now();      // E46
        bGo.textContent = '■ 停止'; bGo.classList.add('rec'); if (bPainP) bPainP.style.display = '';
        info.textContent = targets.length ? (noref ? '开始唱：第 1 / ' + targets.length + ' 个长音（每个长音唱稳约半秒就记下）' : '先点“听目标音”，再唱：' + name(targets[0])) : '唱一个音试试';
        tTarget = performance.now();
        loop();
      }).catch(function (err) { info.textContent = '麦克风用不了：' + String(err.message || err) + '。先只练不测，修好麦克风再测（开课准备里有麦克风的设置）。'; });      // 7z (NP-1): no phone
    }
    function stop(user) {
      brkPOff();      // E228
      run = false; cancelAnimationFrame(raf); try { src.disconnect(); } catch (e) { } bGo.textContent = '● 开始'; bGo.classList.remove('rec'); if (bPainP) bPainP.style.display = 'none';
      if (mode === 'long') report();
      else if (user && targets.length && noref && caps.length + tOuts >= targets.length) report();      // E46: all heard, the last one still awaited
      else if (user && targets.length && passId && noref && idx < targets.length) { report(); res.insertBefore(el('div', 'pn-note', '这一遍中途停下了：没唱的长音按没唱算，记一次没合格（测验开始以后就不能停下重来）。'), res.firstChild); }
      else if (user && got.some(function (v) { return v !== null; })) markIt();      // a practice copy stopped half way still warmed the item up
    }
    bGo.onclick = function () { if (run) stop(true); else start(); };
    if (bPainP) bPainP.onclick = function () {      // E155
      if (!run) return;
      brkPOff();      // E228
      run = false; cancelAnimationFrame(raf); try { src.disconnect(); } catch (e) { } bGo.textContent = '● 开始'; bGo.classList.remove('rec'); bPainP.style.display = 'none'; info.textContent = '';
      if (PN.records) PN.records.attempt(passId, false, null, { pain: true, part: box.getAttribute('data-part') || null, retest: box.hasAttribute('data-retest-only'), warms: box.getAttribute('data-mark') });
      res.style.display = '';
      res.innerHTML = '<div class="pn-verdict">已停下：' + (isExamP ? '这一项今天不再记录成绩，改天再考，不算没过。' : '今天这一项不算冷启动、也不算复习，不算没过；改天再测。') + '</div><div class="pn-note">按第 1 课的疼痛规则处理（表 1.1）：疼的地方第二天还疼，先停 2–3 天。</div>';
    };
    box._pitch = { caps: function () { return caps; }, got: function () { return got; }, at: atTimes, pain: function () { if (bPainP) bPainP.onclick(); }, brk: function () { return brkP; } };      // tests
  }
  /* E46: heard long notes caps [{ms: [midi per frame], t: seconds from the start}] onto the targets [midi], o = {tol, anyOct, at, beat}.
     The cents of a note on a target: the median (upper middle) of its frames' rounded cents, folded to the nearest octave with
     anyOct — what the one-by-one meter computed. Without o.at: an order-keeping alignment (edit distance): a note on a target costs
     0 within ±tol, else 1 (+ a hair for the distance, so a wrong note goes to the nearer target); a target left out 1; a note that is
     none of them 1. With o.at (each target's time on the song's line, seconds) and o.beat: the line's start from a note that matches
     a target, its tempo from the matched notes (0.9–1.1 of data-bpm), and from note to note each target takes a note heard within
     ±1.5 beats of its place (less where two targets are close); the line follows the singer from each matched note on.
     → {got: [cents | null], who: [cap index | -1], extra: [cap indices], lastHas} */
  function pitchCents(cap, T, anyOct) {
    var v = cap.ms.map(function (m) { var ce = Math.round((m - T) * 100); return anyOct ? ((ce + 600) % 1200 + 1200) % 1200 - 600 : ce; }).sort(function (a, b) { return a - b; });
    return v[Math.floor(v.length / 2)];
  }
  PN._pitchAlign = function (T, caps, o) {
    var n = T.length, m = caps.length, tol = o.tol, C = [], i, j;
    for (i = 0; i < n; i++) { C.push([]); for (j = 0; j < m; j++) C[i].push(pitchCents(caps[j], T[i], o.anyOct)); }
    var ok = function (i0, j0) { return Math.abs(C[i0][j0]) <= tol; };
    var who = null;
    if (o.at && o.beat && m) who = alignTimed();
    if (!who) who = alignOrder();
    var used = {}, got = who.map(function (jj, ii) { if (jj < 0) return null; used[jj] = 1; return C[ii][jj]; });
    var extra = []; for (j = 0; j < m; j++) if (!used[j]) extra.push(j);
    return { got: got, who: who, extra: extra, lastHas: n > 0 && who[n - 1] >= 0 };
    function alignOrder() {
      var INF = 1e9, f = [], bk = [], a, b;
      for (a = 0; a <= n; a++) { f.push([]); bk.push([]); for (b = 0; b <= m; b++) { f[a].push(INF); bk[a].push(0); } }
      f[0][0] = 0;
      for (a = 0; a <= n; a++) for (b = 0; b <= m; b++) {
        var v = f[a][b]; if (v >= INF) continue;
        if (a < n && b < m) { var cst = v + (ok(a, b) ? 0 : 1 + 0.001 * Math.min(Math.abs(C[a][b]), 1200) / 1200); if (cst < f[a + 1][b + 1] - 1e-12) { f[a + 1][b + 1] = cst; bk[a + 1][b + 1] = 1; } }
        if (a < n && v + 1 < f[a + 1][b] - 1e-12) { f[a + 1][b] = v + 1; bk[a + 1][b] = 2; }      // target a not heard
        if (b < m && v + 1 < f[a][b + 1] - 1e-12) { f[a][b + 1] = v + 1; bk[a][b + 1] = 3; }      // note b: none of them
      }
      // back from the end; on a tie the later target is the one left out (two equal neighbours sung as one: the first gets it)
      var w = []; for (a = 0; a < n; a++) w.push(-1);
      a = n; b = m;
      while (a > 0 || b > 0) {
        var vv = f[a][b], d = null;
        if (a > 0 && Math.abs(f[a - 1][b] + 1 - vv) < 1e-9) d = 2;
        else if (a > 0 && b > 0 && Math.abs(f[a - 1][b - 1] + (ok(a - 1, b - 1) ? 0 : 1 + 0.001 * Math.min(Math.abs(C[a - 1][b - 1]), 1200) / 1200) - vv) < 1e-9) d = 1;
        else d = 3;
        if (d === 1) { w[a - 1] = b - 1; a--; b--; } else if (d === 2) a--; else b--;
      }
      return w;
    }
    function alignTimed() {
      var at = o.at, bt = o.beat, W = at.map(function (t0, k) {
        var g = Math.min(k > 0 ? t0 - at[k - 1] : 1e9, k < n - 1 ? at[k + 1] - t0 : 1e9);
        return Math.max(0.5 * bt, Math.min(1.5 * bt, 0.45 * g));
      });
      function seq(off, sc) {      // targets in order, each from the notes after the last one taken
        var w = [], last = -1, aT = off, aTau = 0, nOk = 0, nIn = 0, dts = 0;
        for (var k = 0; k < n; k++) {
          var ex = aT + sc * (at[k] - aTau), bestJ = -1, bestS = 1e9;
          for (var jj = last + 1; jj < m; jj++) {
            var dt = caps[jj].t - ex; if (dt > W[k]) break; if (dt < -W[k]) continue;
            var sco = Math.abs(dt) + (ok(k, jj) ? 0 : 100);
            if (sco < bestS) { bestS = sco; bestJ = jj; }
          }
          w.push(bestJ);
          if (bestJ >= 0) { last = bestJ; nIn++; dts += Math.abs(caps[bestJ].t - ex); if (ok(k, bestJ)) { nOk++; aT = caps[bestJ].t; aTau = at[k]; } }
        }
        return { w: w, sc: 2 * nOk + nIn - 0.001 * dts };
      }
      var best = null;
      for (var jj = 0; jj < m; jj++) for (var k = 0; k < n; k++) {
        if (!ok(k, jj)) continue;
        var r = seq(caps[jj].t - at[k], 1); if (!best || r.sc > best.sc + 1e-9) { best = r; best.off = caps[jj].t - at[k]; }
      }
      if (!best) return null;
      // the tempo from the matched notes (least squares), then once more along that line
      var px = [], py = [];
      best.w.forEach(function (jj2, k2) { if (jj2 >= 0 && ok(k2, jj2)) { px.push(at[k2]); py.push(caps[jj2].t); } });
      if (px.length >= 3) {
        var mx = 0, my = 0; px.forEach(function (x, q) { mx += x; my += py[q]; }); mx /= px.length; my /= px.length;
        var sxy = 0, sxx = 0; px.forEach(function (x, q) { sxy += (x - mx) * (py[q] - my); sxx += (x - mx) * (x - mx); });
        var sc = sxx > 0 ? Math.max(0.9, Math.min(1.1, sxy / sxx)) : 1, r2 = seq(my - sc * mx, sc);
        if (r2.sc > best.sc + 1e-9) best = r2;
      }
      return best.w;
    }
  };
  PN.register('.pn-pitch', initPitch);
})();
