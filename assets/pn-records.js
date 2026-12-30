/* 《零基础钢琴弹奏》 pn-records: practice & pass records (localStorage), pass/exam table UI, spaced review,
 * dashboard .pn-records (appendix E), per-page due list .pn-due, export / import.
 *
 * The state of an item is always RE-COMPUTED from its attempt log (evaluate*), so overrides and multi-part items stay
 * consistent. Rules (briefs/01_conventions.md §5):
 *   lesson pass items (table.pn-pass)
 *     · the FIRST attempt of an item on a calendar day is its cold-start attempt (automatic);
 *     · "可以申请过关" (ready): on one day, 3 CONSECUTIVE good attempts;
 *     · next day (or later) the cold-start attempt decides: good → "正式过关" (passed); bad → back to not-ready;
 *       core technique rows (data-check3) also need that day's 动作两查 ticked before the pass counts (7z, NP-2: 甩腕、不疼; it was
 *       动作三查 with a video check — a day ticked then counts as before);
 *     · passed → core items reviewed on day +1, +3, +7, +14, +30, then 已稳固; other items once on day +7; on a due day the first attempt decides
 *       (good → next interval, bad → back to +1);
 *     · data-parts="A B C": each part is measured separately; the day's cold-start / streak rules apply to every part;
 *     · data-once="1": a measurement item, done when recorded once.
 *     · data-streak="days": the 3 consecutive good attempts may lie on different days (long timed tasks such as 自编 2/3 级:
 *       one 30–40-minute task per practice session, 阶段 5 第二轮复核); the cold start is still the first attempt of a later day.
 *   exam items (table.pn-exam)
 *     · the first attempt of a day is the official (cold-start) one: good → passed; bad → retake not before +7 days;
 *     · data-retest="30": re-test due that many days after passing ("1" / "" also mean the default 30 days).
 *   attempts carry src: 'auto' (a widget measured it), 'self' (self-assessed: keep a recording), 'override'. */
(function () {
  'use strict';
  var PN = window.PN = window.PN || {};
  /* reviews after passing (days from the pass): core items 1, 3, 7, 14, 30, then "已稳固" (kept up by the maintenance blocks,
     the stage exams' spot checks and the 30-day retests); other items one review after 7 days. No endless reviews. */
  var KEY = 'pn-records-v1', SCHED = [1, 3, 7, 14, 30], SCHED_MINOR = [7];
  var R = PN.records = { _parts: {}, _once: {}, _exam: {}, _retest: {}, _retestParts: {}, _check3: {}, _core: {}, _streak: {}, _midi: {} };
  /* 7z (NP-5: 两头的键): an item only MIDI can judge — every component recording it (data-pass) has data-need="midi" (found on its own
     page, or the pass index's midi flag on any page; the row itself may say data-need="midi" too). Not passed and no MIDI connected:
     it holds nobody back — its row says “要连 MIDI 才测（没连不挡着往下学）”, it has no self-grade, and the dashboard leaves it out of
     the counts until it is passed. 7z2 (FX1): passed, its review or retest is left out of the due lists while MIDI is not connected
     (R.due; the row says why), and comes back when it is */
  R.needsMidi = function (id) { return !!(R._midi[id] || ((window.PN_PASSINDEX || {})[id] || {}).midi); };
  function midiOn() { return !!(PN.midi && PN.midi.connected); }
  function today(d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function addDays(s, n) { var d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return today(d); }
  function zh(s) { if (!s) return ''; var p = s.split('-'); return (+p[1]) + ' 月 ' + (+p[2]) + ' 日'; }
  R.today = today; R.addDays = addDays; R.zh = zh;
  R.load = function () {
    try { var d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.items) return d; } catch (e) { }
    return { v: 2, created: today(), items: {}, check3: {} };
  };
  R.save = function (db) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { } };
  function item(db, id) { return db.items[id] || (db.items[id] = { attempts: [] }); }
  function byDay(att) { var m = {}, order = []; att.forEach(function (a) { if (!m[a.d]) { m[a.d] = []; order.push(a.d); } m[a.d].push(a); }); order.sort(); return { m: m, days: order }; }
  function sched(core) { return core ? SCHED : SCHED_MINOR; }
  function isCore(id) { if (R._core[id] !== undefined) return R._core[id]; var x = (window.PN_PASSINDEX || {})[id]; return !!(x && x.core); }
  /* lesson item, possibly in parts */
  /* one part (or a whole item without parts): new -> ready (the day's LAST three attempts good) -> passed (a later day's FIRST
     attempt good, plus that day's 动作三查 for ★ technique rows) */
  /* does attempt a belong to part p? its own part's attempts, and practice marks — every part, except a mark written for one part
     (data-mark="id:part" → po) */
  function appliesTo(a, p) { return !p || a.part === p || (a.practice && !a.po); }
  function partMachine(list, opt, c3) {
    var B = byDay(list), r = { state: 'new', readyOn: null, passedOn: null, coldPending: false }, run = 0;   // run: data-streak="days"
    B.days.forEach(function (d) {
      if (r.state === 'passed') return;
      // practice marks (a take at a practice tempo, a looser time limit, on the screen keyboard …): never count; if the day
      // STARTED with one, that day has no cold start (the item was played before the "first" official attempt)
      var all = B.m[d], warm = !!(all[0] && all[0].practice), L = all.filter(function (a) { return !a.practice; }), skipFirst = false;
      if (!L.length) return;
      if (r.state === 'ready' && d > r.readyOn) {
        if (warm) return;                                                // no cold start today; still ready
        if (L[0].pain) return;                                           // stopped for pain: no cold start today, still ready (阶段 5 R1B)
        if (L[0].ok) {
          if (opt.check3 && !c3[d]) { r.coldPending = d; return; }       // cold start good, waiting for that day's 动作两查
          r.state = 'passed'; r.passedOn = d; r.coldPending = false; return;
        }
        r.state = 'new'; r.readyOn = null; r.coldPending = false; skipFirst = true; run = 0;   // failed cold start: earn "ready" again
      }
      if (r.state === 'new') {
        var y = L.slice(skipFirst ? 1 : 0);
        if (opt.streakDays) {            // consecutive good attempts counted across days; a bad one starts again from 0
          y.forEach(function (a) { if (a.pain) return; run = a.ok ? run + 1 : 0; });   // a pain stop neither counts nor breaks the run (阶段 5 第三轮复查)
          if (run >= 3) { r.state = 'ready'; r.readyOn = d; }
        } else if (y.length >= 3 && y.slice(-3).every(function (a) { return a.ok; })) { r.state = 'ready'; r.readyOn = d; }
      }
    });
    if (r.coldPending && r.state === 'ready' && opt.check3 && c3[r.coldPending]) { r.state = 'passed'; r.passedOn = r.coldPending; r.coldPending = false; }
    return r;
  }
  function evaluate(att, opt) {
    var parts = opt.parts && opt.parts.length ? opt.parts : null, c3 = opt.check3days || {};
    var r = { state: 'new', readyOn: null, passedOn: null, level: 0, due: null, lapses: 0, coldPending: false, steady: false, parts: null, reviewsOk: 0 };
    if (opt.once) { var g = att.filter(function (a) { return a.ok; })[0]; if (g) { r.state = 'passed'; r.passedOn = g.d; r.once = true; } return r; }
    // every part goes through its own new -> ready -> passed; the item is passed when all its parts are
    // a practice mark (from any part, or from a practice copy) counts for EVERY part: playing T at a practice tempo warms up R too;
    // only a mark written for one part (data-mark="pass-l23-2:G", po) warms up that part alone
    function ofPart(list, p) { return parts ? list.filter(function (a) { return appliesTo(a, p); }) : list; }
    var ms = (parts || [null]).map(function (p) { return partMachine(ofPart(att, p), opt, c3); });
    if (parts) { r.parts = {}; parts.forEach(function (p, k) { r.parts[p] = ms[k].state; }); }
    if (ms.every(function (m) { return m.state === 'passed'; })) {
      r.state = 'passed'; r.passedOn = ms.map(function (m) { return m.passedOn; }).sort().pop();
    } else if (ms.every(function (m) { return m.state !== 'new'; })) {
      r.state = 'ready';
      r.readyOn = ms.filter(function (m) { return m.state === 'ready'; }).map(function (m) { return m.readyOn; }).sort().pop() || null;
      var cp = ms.filter(function (m) { return m.coldPending; }).map(function (m) { return m.coldPending; }).sort().pop();
      if (cp) r.coldPending = cp;
    }
    if (r.state !== 'passed') return r;
    // reviews of the whole item, from the day after it passed: that day's first attempt of every part must be good
    var S = sched(opt.core), B = byDay(att);
    r.due = addDays(r.passedOn, S[0]);
    B.days.forEach(function (d) {
      if (d <= r.passedOn || !r.due || d < r.due) return;
      var L = B.m[d], firsts = (parts || [null]).map(function (p) { return ofPart(L, p)[0] || null; }), present = firsts.filter(Boolean);
      if (!present.length) return;
      if (present.some(function (f) { return f.practice || f.pain; })) return;   // played before the review (or a pain stop): not a review day
      // a part whose first attempt of the day failed is a failed review at once, whether or not the other parts were played
      var failed = present.some(function (f) { return !f.ok; });
      if (!failed && !firsts.every(Boolean)) return;                     // so far good, other parts not played yet: no decision today
      if (!failed) {
        r.level++; r.reviewsOk++;                                                    // reviewsOk picks the review tempo (data-review-tempos)
        if (r.level >= S.length) { r.due = null; r.steady = true; }                 // all reviews done: 已稳固
        else r.due = addDays(d, S[r.level] - S[r.level - 1]);
      } else { r.level = 0; r.due = addDays(d, 1); r.lapses++; }                    // failed review: again tomorrow, schedule restarts
    });
    return r;
  }
  function voidDay(f) { return !!(f && (f.pain || f.practice)); }
  /* one exam item (or one part of it): each day only the FIRST attempt counts; a failed one may be retaken 7 days later.
     Attempts from a retest-only component (data-retest-only, a.rt) never count as the exam itself. A day whose first attempt
     was a pain stop or a practice take gives no result at all (retake another day); a pain stop AFTER a recorded result
     changes nothing — it cannot erase a failed exam. */
  function examMachine(att) {
    var r = { state: 'new', passedOn: null, failedOn: null, retakeFrom: null }, B = byDay(att.filter(function (a) { return !a.rt; }));
    B.days.forEach(function (d) {
      if (r.state === 'passed') return;
      var f = B.m[d][0];
      if (voidDay(f)) return;
      if (r.state === 'failed' && d < r.retakeFrom) return;              // too early: practice only
      if (f.ok) { r.state = 'passed'; r.passedOn = d; }
      else { r.state = 'failed'; r.failedOn = d; r.retakeFrom = addDays(d, 7); }
    });
    return r;
  }
  /* the retest, from `due` on: each day the first attempt from a retest-only component if that day has one (so that playing the
     practised exam card first does not become the retest by accident), otherwise the day's first attempt; a day that starts with a
     pain stop or a practice take gives no result; a failed retest may be repeated on a later day — 7w E230 (12-24, WR2 三 B): not
     before 7 days after it (as a failed exam's retake, examMachine): the days in between are practice only. {res, failedOn, from} */
  function retestOf(att, due) {
    var res = null, failedOn = null, from = due, B = byDay(att);
    B.days.forEach(function (d) {
      if (d < from || res === 'ok') return;
      var day = B.m[d], rts = day.filter(function (a) { return a.rt; }), f = (rts.length ? rts : day)[0];
      if (voidDay(f)) return;
      // a practice mark earlier that day (a practice copy of the same item, the maintenance cards …) makes the retest warm: no result
      if (rts.length && day.slice(0, day.indexOf(f)).some(function (a) { return a.practice; })) return;
      res = f.ok ? 'ok' : 'fail';
      if (res === 'fail') { failedOn = d; from = addDays(d, 7); }
    });
    return { res: res, failedOn: failedOn, from: res === 'fail' ? from : null };
  }
  function evaluateExam(att, opt) {
    var parts = opt.parts && opt.parts.length ? opt.parts : null;
    function of(p) { return parts ? att.filter(function (a) { return appliesTo(a, p); }) : att; }   // practice marks: every part (po: its own part only)
    var ms = (parts || [null]).map(function (p) { return examMachine(of(p)); });
    var r = { state: 'new', passedOn: null, failedOn: null, retakeFrom: null, retest: null, retestDue: null, parts: null };
    if (parts) { r.parts = {}; parts.forEach(function (p, k) { r.parts[p] = ms[k].state; }); }
    if (ms.every(function (m) { return m.state === 'passed'; })) {          // every part passed (each on its own first attempt of a day)
      r.state = 'passed'; r.passedOn = ms.map(function (m) { return m.passedOn; }).sort().pop();
      if (opt.retest) {
        r.retestDue = addDays(r.passedOn, opt.retest > 1 ? opt.retest : 30);
        // data-retest-parts="B": only these parts are retested (e.g. the unseen random cards; the public card A is not)
        var rp = parts && opt.retestParts && opt.retestParts.length ? parts.filter(function (p) { return opt.retestParts.indexOf(p) >= 0; }) : parts;
        if (parts && !rp.length) rp = parts;
        r.retestParts = parts && rp.length < parts.length ? rp : null;
        var rs = (rp || [null]).map(function (p) { return retestOf(of(p), r.retestDue); });
        r.retest = rs.every(function (x) { return x.res === 'ok'; }) ? 'ok' : (rs.some(function (x) { return x.res === 'fail'; }) ? 'fail' : null);
        // E230: a failed retest — when (the latest failed part), and from which day it may be taken again
        var rf = rs.filter(function (x) { return x.res === 'fail'; });
        r.retestFailedOn = rf.length ? rf.map(function (x) { return x.failedOn; }).sort().pop() : null;
        r.retestFrom = rf.length ? rf.map(function (x) { return x.from; }).sort().pop() : null;
        if (rp) { r.retestFromParts = {}; rp.forEach(function (p, k) { if (rs[k].res === 'fail') r.retestFromParts[p] = rs[k].from; }); }
      }
    } else {
      var fl = ms.filter(function (m) { return m.state === 'failed'; });        // some part failed: retake only that part
      if (fl.length) { r.state = 'failed'; r.failedOn = fl.map(function (m) { return m.failedOn; }).sort().pop(); r.retakeFrom = fl.map(function (m) { return m.retakeFrom; }).sort().pop(); }
    }
    return r;
  }
  /* how to evaluate an item: what this page registered from its table, else the book-wide pass index (so that the due list,
     the dashboard and other pages evaluate multi-part items, once-items, ★ technique rows and 30-day retests correctly) */
  function metaOf(id) {
    var x = (window.PN_PASSINDEX || {})[id] || {};
    return { parts: R._parts[id] || x.parts || null, once: R._once[id] !== undefined ? R._once[id] : !!x.once,
      check3: R._check3[id] !== undefined ? R._check3[id] : !!x.check3, streakDays: R._streak[id] !== undefined ? R._streak[id] : !!x.streak,
      retest: R._retest[id] !== undefined ? R._retest[id] : (x.retest || 0), retestParts: R._retestParts[id] || x.retestParts || null,
      exam: !!(R._exam[id] || x.exam || /^exam-/.test(id)) };
  }
  R.meta = metaOf;
  R.state = function (id) {
    var db = R.load(), it = db.items[id] || { attempts: [] };
    var M = metaOf(id);
    if (M.exam) return evaluateExam(it.attempts, { retest: M.retest, parts: M.parts, retestParts: M.retestParts });
    return evaluate(it.attempts, { parts: M.parts, once: M.once, check3: M.check3, streakDays: M.streakDays, check3days: (db.check3 || {})[id] || {}, core: isCore(id) });
  };
  R.get = function (id) { var db = R.load(); return db.items[id] || { attempts: [] }; };
  /* 阶段 7 第 6 批 E55: a component with data-review-only (a review's short task writing the same data-pass: 第 69、70 课 60 分钟编配的
     30 分钟复习短题) is recorded only on that item's review days. '' = today is one; otherwise why not (the take is practice). */
  R.reviewOnlyWhy = function (id) {
    var st = R.state(id);
    if (st.state !== 'passed') return '这一项还没正式过关（过关以后，到复习那天才用它）';
    if (st.steady || !st.due) return '这一项的复习都做完了（已稳固）';
    if (st.due > today()) return '今天不是这一项的复习日（下次复习：' + zh(st.due) + '）';
    return '';
  };
  R.firstToday = function (id, part) { var d = today(); return !R.get(id).attempts.some(function (a) { return a.d === d && appliesTo(a, part); }); };
  /* a take that only counts as practice (practice tempo, looser time limit, screen keyboard, not calibrated …): recorded only as a
     mark, so that the next "first attempt" of that day is not taken for a cold start, a review or an exam */
  R.markPractice = function (id, part, rt, partOnly, sv) {      // sv (7s E211): the mark of a take that did not count (“不算数”, E35 / E207)
    if (!id) return;
    var db = R.load(), it = item(db, id);
    it.attempts.push({ d: today(), ts: Date.now(), practice: 1, part: part || null, rt: rt ? 1 : undefined, po: partOnly && part ? 1 : undefined, sv: sv ? 1 : undefined });
    R.save(db); R.refresh(id);
  };
  /* the data-mark list of a practice copy: "pass-l21-1 pass-l23-2:G" — an item, or one part of an item ("id:part": that part only) */
  R.markList = function (s, self) {      // self: the item just recorded — none of its parts is marked (a part-only mark on another
    // part of the same item would turn that day's review of the whole item into "played before the review")
    (s || '').split(/\s+/).filter(Boolean).forEach(function (tok) {
      if (self && (tok === self || tok.indexOf(self + ':') === 0)) return;
      var k = tok.indexOf(':'); if (k > 0) R.markPractice(tok.slice(0, k), tok.slice(k + 1), false, true); else R.markPractice(tok, null, false);
    });
  };
  /* 7s E211 (第 73、74 课复核: 不算数以后点“✗ 自评没合格”，冷启动、复习那天都记不成没过): a self-graded FAIL that follows a take that did
     not count (its mark sv, the latest entry of that item and part today — no recorded take in between) takes that mark's place and
     time: that take was the one that failed (a cold start failed, a review failed, a retest — the mark's rt — failed). A self-graded
     pass never does (what the book could not judge is not passed by oneself) */
  function svMarkFor(it, part) {
    var d = today();
    for (var i = it.attempts.length - 1; i >= 0; i--) {
      var a = it.attempts[i]; if (a.d !== d) return -1;
      if ((a.part || null) !== (part || null)) continue;
      return a.practice && a.sv ? i : -1;
    }
    return -1;
  }
  R.attempt = function (id, ok, metrics, opt) {
    opt = opt || {};
    var db = R.load(), it = item(db, id), iv = !ok && opt.src === 'self' && !opt.pain ? svMarkFor(it, opt.part) : -1;
    if (iv >= 0) { var mk = it.attempts[iv]; it.attempts[iv] = { d: mk.d, ts: mk.ts, ok: false, src: 'self', part: mk.part || null, m: metrics || null, rt: mk.rt ? 1 : (opt.retest ? 1 : undefined), sv: 1 }; }
    else it.attempts.push({ d: today(), ts: Date.now(), ok: !!ok, src: opt.src || 'auto', part: opt.part || null, m: metrics || null, rt: opt.retest ? 1 : undefined, pain: opt.pain ? 1 : undefined });
    askPersist();
    if (it.attempts.length > 400) it.attempts = it.attempts.slice(-400);
    R.save(db); R.refresh(id);
    // an official component with data-mark (the other items of the same action, 01 §5): recording this take warms them up for
    // today too — their first attempt today is no longer a cold start or a review (阶段 4 R2A 跨页 B, 阶段 3 W5)
    if (opt.warms) R.markList(opt.warms, id);
    return R.state(id);
  };
  /* flip the latest attempt after the learner checked the recording (marked as self-check) */
  R.override = function (id, ok, ts, src) {      // ts: the attempt shown in that result bar (default: the latest one); src: 'auto' = the book's own rule
    var db = R.load(), it = db.items[id]; if (!it || !it.attempts.length) return null;
    var a = null;
    if (ts) for (var i = it.attempts.length - 1; i >= 0; i--) if (it.attempts[i].ts === ts && !it.attempts[i].practice) { a = it.attempts[i]; break; }
    if (!a) a = it.attempts.filter(function (x) { return !x.practice; }).pop();
    if (!a) return null;
    a.ok = !!ok; a.src = src || 'override';
    R.save(db); R.refresh(id); return R.state(id);
  };
  R.setCheck3 = function (id, on) {
    var db = R.load(); db.check3 = db.check3 || {}; db.check3[id] = db.check3[id] || {};
    if (on) db.check3[id][today()] = 1; else delete db.check3[id][today()];
    R.save(db); R.refresh(id);
  };
  /* 7s E211: today's first entry of an item (of one part: its own and the marks for every part), when it is a mark or a pain stop */
  function warmFirst(att, d, p) { var f = att.filter(function (a) { return a.d === d && appliesTo(a, p); })[0]; return f && (f.practice || f.pain) ? f : null; }
  /* 7s E219 (R2 建议 8): the ✗ takes that take's place only while nothing of that item and part came after it (E211) — after another
     take the hint is not given */
  function svOpen(att, f) { var i = att.indexOf(f); if (i < 0) return false; for (var j = att.length - 1; j > i; j--) if (att[j].d === f.d && (att[j].part || null) === (f.part || null)) return false; return true; }
  function warmWhy(f, att) { return f.pain ? '疼痛停下' : f.sv ? '“不算数”的一遍' + (svOpen(att, f) ? '（回放听出真有问题，点“✗ 自评没合格”就记成没合格）' : '') : '练习版或练习速度'; }
  R.check3Today = function (id) { var db = R.load(); return !!((db.check3 || {})[id] || {})[today()]; };
  /* due today: a review (after the pass), a retest (an exam item's 30-day retest; a failed one 7 days later at the earliest, E230) */
  function reviewDue(st, d) { return !!(st.state === 'passed' && st.due && st.due <= d && !st.once); }
  function retestDue(st, d) { return !!(st.retestDue && st.retestDue <= d && st.retest !== 'ok' && !(st.retest === 'fail' && d < st.retestFrom)); }
  R.status = function (id) {
    var st = R.state(id), d = today(), it = R.get(id);
    if (R.needsMidi(id) && st.state !== 'passed' && !midiOn()) return { cls: 'new', text: '要连 MIDI 才测（没连不挡着往下学）' };      // 7z
    var todayA = it.attempts.filter(function (a) { return a.d === d && !a.practice; }), M = metaOf(id);
    // 7z2 (FX1): passed, its review or retest due, no MIDI now — left out of the due lists (R.due) until MIDI is connected
    if (R.needsMidi(id) && st.state === 'passed' && !midiOn() && (reviewDue(st, d) || retestDue(st, d))) return { cls: 'passed', text: (M.exam ? '已通过' : '已正式过关') + '（' + zh(st.passedOn) + '）· ' + (retestDue(st, d) ? '复测' : '复习') + '到期了，要连 MIDI 才测：连上 MIDI 的那天再做（没连不挡着往下学）' };
    if (M.exam) {
      if (M.parts && st.parts && st.state !== 'passed') {      // an exam row in parts: each part is examined on its own first attempt of a day
        // 7y E239 (W31: x7 ⑦、x7m ①): a part whose first entry today is a mark (a practice copy, a practice tempo) or a pain stop is not
        // examined today — said as the one-part rows say it (“今天不算考核”), with why and when
        var wps = [], retakeNow = st.state === 'failed' && !(d < st.retakeFrom);
        var desc = M.parts.map(function (p) { var s2 = st.parts[p], tdy = todayA.some(function (a) { return a.part === p; });
          var w = s2 !== 'passed' && (s2 !== 'failed' || retakeNow) ? warmFirst(it.attempts, d, p) : null; if (w) wps.push([p, w, s2 === 'failed']);      // as the one-part rows: a take after the mark does not count either
          return p + ' ' + (s2 === 'passed' ? '已通过' : s2 === 'failed' ? '没过' : (tdy && !w ? '今天已考' : '还没考')); });
        var wF = wps.filter(function (x) { return x[2]; }).length;
        var wTxt = wps.length ? ' · ' + wps.map(function (x) { return x[0]; }).join('、') + ' 今天不算' + (wF === wps.length ? '补考' : wF ? '考核、补考' : '考核') + '（今天的第一遍是' + warmWhy(wps[0][1], it.attempts) + '）：明天热身 5 分钟后的第一遍再考' : '';
        return { cls: 'new', text: desc.join('，') + (st.state === 'failed' ? ' · 没过的部分 ' + (d < st.retakeFrom ? zh(st.retakeFrom) + ' 以后补考，这之间回课里练' : '现在可以补考') : '') + wTxt + '（每一部分当天的第一遍就是它的正式考核）' };
      }
      // 7w E230: a failed retest again 7 days later at the earliest (as a failed exam's retake: “M 月 D 日 以后才能补考，这之间回课里练”)
      if (st.state === 'passed') return { cls: 'passed', text: '已通过（' + zh(st.passedOn) + '）' + (st.retestDue ? (st.retest === 'ok' ? ' · 复测已通过' : st.retest === 'fail' ? ' · 复测没过（' + zh(st.retestFailedOn) + '）' + (d < st.retestFrom ? '：' + zh(st.retestFrom) + ' 以后才能再测，这之间照补救卡练' : '，现在可以再测：今天的第一遍就是复测（先热身 5 分钟，不要先练这一项）') : ' · ' + zh(st.retestDue) + ' 复测' + (st.retestParts ? '（只测 ' + st.retestParts.join('、') + '）' : '')) : '') };
      var exW = warmFirst(it.attempts, d, null);      // E211: today began with a mark — no exam today
      if (st.state === 'failed') return { cls: 'new', text: '这一项没过（' + zh(st.failedOn) + '）· ' + (d < st.retakeFrom ? zh(st.retakeFrom) + ' 以后才能补考，这之间回课里练' : exW ? '可以补考了 · 今天不算补考（今天的第一遍是' + warmWhy(exW, it.attempts) + '）：明天热身 5 分钟后的第一遍再考' : '可以补考了：今天第一遍就是补考') };
      if (exW) return { cls: 'new', text: '还没考 · 今天不算考核（今天的第一遍是' + warmWhy(exW, it.attempts) + '）：明天热身 5 分钟后的第一遍再考' };
      return { cls: 'new', text: todayA.length ? '今天已经考过了；明天第一遍再考' : '还没考：今天的第一遍就是正式考核（先热身 5 分钟，不要先练这一项）' };
    }
    if (st.state === 'passed' && st.once) return { cls: 'passed', text: '已完成（' + zh(st.passedOn) + '）' };
    if (st.state === 'passed' && st.steady) return { cls: 'passed', text: '已正式过关（' + zh(st.passedOn) + '）· 已稳固：该做的复习都过了，以后靠每次练琴的维护块和阶段考核的抽查保持' };
    if (st.state === 'passed' && st.due && st.due <= d) {      // 7s E211: a review day that began with a mark (or a pain stop) is no review, as a cold start day
      var rvW = (M.parts && M.parts.length ? M.parts : [null]).map(function (p) { return warmFirst(it.attempts, d, p); }).filter(Boolean)[0];
      if (rvW) return { cls: 'passed', text: '已正式过关（' + zh(st.passedOn) + '）· 下次复习 ' + zh(st.due) + ' · 今天不算复习（今天的第一遍是' + warmWhy(rvW, it.attempts) + '）：明天热身 5 分钟后的第一遍再复习' };
    }
    if (st.state === 'passed') return { cls: 'passed', text: '已正式过关（' + zh(st.passedOn) + '）· 下次复习 ' + zh(st.due) + (st.due <= d ? '（今天到期：今天第一遍就是复习）' : '') };
    if (st.coldPending) return st.coldPending === d ? { cls: 'ready', text: '冷启动合格：今天勾完下面的动作两查就正式过关' }
      : { cls: 'ready', text: '那天冷启动合格了，但当天没有勾动作两查：今天热身后重新冷启动一遍，两查今天勾上' };
    if (st.state === 'ready' && st.parts) {
      var pp = M.parts || [], pend = pp.filter(function (x) { return st.parts[x] !== 'passed'; });
      return { cls: 'ready', text: '可以申请过关 · 已过关的部分：' + (pp.filter(function (x) { return st.parts[x] === 'passed'; }).join('、') || '还没有') + ' · 还要冷启动的部分：' + pend.join('、') + '（每部分当天的第一遍就是它的冷启动）' };
    }
    if (st.state === 'ready' && st.readyOn !== d) {      // 阶段 5 收尾小核对: today started with a practice mark or a pain stop → no cold start today
      var all0 = it.attempts.filter(function (a) { return a.d === d; });
      if (all0.length && (all0[0].practice || all0[0].pain)) return { cls: 'ready', text: '可以申请过关 · 今天不算冷启动（今天的第一遍是' + warmWhy(all0[0], it.attempts) + '）：明天热身 5 分钟后的第一遍再测，合格就正式过关' };      // E211: warmWhy
    }
    if (st.state === 'ready') return { cls: 'ready', text: st.readyOn === d ? '可以申请过关：' + (M.streakDays ? '最近连续 3 遍合格' : '今天最近连续 3 遍合格') + ' · 今天不要再测这一项（再测一遍没过，就要重新攒 3 遍）；明天或以后热身后的第一遍就是冷启动，合格就正式过关' : '可以申请过关：今天的第一遍就是冷启动（先热身 5 分钟，不要先练这一项），合格就正式过关' };
    var days = {}; it.attempts.forEach(function (a) { if (!a.practice) days[a.d] = 1; });
    var nd = Object.keys(days).length;
    var parts = M.parts;
    var tail = nd >= (M.streakDays ? 6 : 3) ? ' · 已经练了 ' + nd + ' 天还没到“连续 3 遍”：先做这一项的补救卡' : '';
    // 7w E225 (RB3 必改 2): “还没有记录” only when the item was never measured (no attempt but practice marks); measured on other days
    // and not today: “今天还没测过” (the 3 in a row are counted within one day: from 0 again every day, the record is still there)
    var none = nd ? '今天还没测过' : '还没有记录';
    /* 7w E226 (RB3 必改 3): a run of good takes (pain stops break it, as in partMachine) — the takes at the end of today, or with
       data-streak="days" across the days (pain stops left out) — the number the rule asks for, not the count of good takes */
    function runOf(list) { var n = 0; list.forEach(function (a) { if (M.streakDays && a.pain) return; n = a.ok ? n + 1 : 0; }); return n; }
    if (parts && parts.length) {
      var pool = M.streakDays ? it.attempts.filter(function (a) { return !a.practice; }) : todayA;
      var g = parts.map(function (pp) {
        if (st.parts && st.parts[pp] === 'passed') return pp + ' 已过关';
        if (st.parts && st.parts[pp] === 'ready') return pp + ' 可以申请过关';
        var tp = pool.filter(function (a) { return a.part === pp; });
        return pp + (tp.length ? ' ' + runOf(tp) + ' 遍' : ' 还没测');
      });
      var rule = M.streakDays ? '（可以分在几天里做；每一部分连续 3 遍合格，这一部分就可以申请过关）' : '（每一部分同一天最近连续 3 遍合格，这一部分就可以申请过关）';
      if (!nd) return { cls: 'new', text: '还没有记录（分 ' + parts.length + ' 部分测）' + tail };
      if (!pool.length) {      // measured on other days, nothing today: the parts already passed or ready
        var gd = g.filter(function (x) { return / (已过关|可以申请过关)$/.test(x); });
        return { cls: 'new', text: '今天还没测过（分 ' + parts.length + ' 部分测' + (gd.length ? '；' + gd.join('，') : '') + '）' + tail };
      }
      return { cls: 'new', text: (M.streakDays ? '各部分最近连续合格：' : '今天各部分最近连续合格：') + g.join('，') + rule + tail };
    }
    if (M.streakDays) {      // data-streak="days": the run of good attempts across days (a failed cold start starts it again)
      var allA = it.attempts.filter(function (a) { return !a.practice; });
      return { cls: 'new', text: (allA.length ? '最近连续合格 ' + runOf(allA) + ' 遍（可以分在几天里做；连续 3 遍可以申请过关）' : '还没有记录') + tail };
    }
    return { cls: 'new', text: (todayA.length ? '今天连续合格 ' + runOf(todayA) + ' 遍（连续 3 遍可以申请过关）' : none) + tail };
  };
  /* due reviews and retests, in the order to do them: retests and core items first, then the most overdue */
  R.due = function () {
    var db = R.load(), d = today(), out = [];
    Object.keys(db.items).forEach(function (id) {
      if (R.needsMidi(id) && !midiOn()) return;      // 7z2 (FX1): an item only MIDI can judge waits for MIDI — it holds nobody back
      var st = R.state(id);
      if (reviewDue(st, d)) out.push({ id: id, since: st.due, core: isCore(id), rt: false });
      if (retestDue(st, d)) out.push({ id: id, since: st.retest === 'fail' ? st.retestFrom : st.retestDue, core: true, rt: true });      // E230
    });
    out.sort(function (a, b) { return (b.rt - a.rt) || (b.core - a.core) || (a.since < b.since ? -1 : a.since > b.since ? 1 : 0); });
    return out.map(function (x) { return x.id; });
  };
  /* export: the records plus the page check-lists (pn-check:*); latency calibration and MIDI self-check stay on the device */
  R.exportJSON = function () {
    var db = R.load(), extra = {};
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (/^pn-(check:|metro-sound$|x\d+m?-|l\d+-|draw-|drawgrp-)/.test(k)) extra[k] = localStorage.getItem(k); /* page-stored state of lessons (pn-l24-variant, pn-l26-arr …) and exams (pn-x3-draw-v1 …) goes along; calibration and MIDI check belong to the device: not exported */ } } catch (e) { }
    db.extra = extra; db.exported = new Date().toISOString();
    return JSON.stringify(db, null, 1);
  };
  /* import MERGES: every attempt is kept once (same timestamp + result + part = same attempt), so two devices can be combined */
  R.importJSON = function (txt) {
    var d = JSON.parse(txt); if (!d || !d.items) throw new Error('不是本书的练习记录文件');
    var cur = R.load();
    Object.keys(d.items).forEach(function (id) {
      var a = item(cur, id), seen = {};
      a.attempts.forEach(function (x) { seen[x.ts + ':' + x.ok + ':' + (x.part || '')] = 1; });
      ((d.items[id] || {}).attempts || []).forEach(function (x) { var k = x.ts + ':' + x.ok + ':' + (x.part || ''); if (!seen[k]) { seen[k] = 1; a.attempts.push(x); } });
      a.attempts.sort(function (x, y) { return (x.ts || 0) - (y.ts || 0); });
      var real = {}; a.attempts.forEach(function (x) { if (!x.practice) real[x.ts + ':' + (x.part || '')] = 1; });      // 7s E219: an E211 mark replaced on one device
      a.attempts = a.attempts.filter(function (x) { return !(x.practice && x.sv && real[x.ts + ':' + (x.part || '')]); });
    });
    var c3 = cur.check3 || {}; Object.keys(d.check3 || {}).forEach(function (id) { c3[id] = Object.assign({}, c3[id] || {}, d.check3[id]); }); cur.check3 = c3;
    cur.rep = repMerge(cur.rep || [], d.rep || []);      // E37: the repertoire list, merged by entry (the newer edit wins, play dates added up)
    R.save(cur);
    var ex = d.extra || {};
    Object.keys(ex).forEach(function (k) {
      if (!/^pn-/.test(k)) return;
      try {
        if (/^pn-check:/.test(k)) { var a = JSON.parse(localStorage.getItem(k) || '{}'), b = JSON.parse(ex[k] || '{}'); Object.keys(b).forEach(function (i) { if (b[i]) a[i] = true; }); localStorage.setItem(k, JSON.stringify(a)); }
        else if (/^pn-(metro-sound$|x\d+m?-|l\d+-|draw-|drawgrp-)/.test(k) && localStorage.getItem(k) === null) localStorage.setItem(k, ex[k]);      // E218: draw-, drawgrp-; 7y E241: x7m-
      } catch (e) { }
    });
    return Object.keys(d.items).length;
  };
  /* ask the browser to keep the records (WebKit grants it more readily to home-screen web apps) */
  var persistAsked = false;
  function askPersist() {
    if (persistAsked) return; persistAsked = true;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(function (p) { if (!p) navigator.storage.persist(); }).catch(function () { }); } catch (e) { }
  }

  // ---------------------------------------------------------------- table UI
  var rows = {};
  document.addEventListener('pn-midi-state', function () { Object.keys(rows).forEach(function (id) { if (R.needsMidi(id)) R.refresh(id); }); });      // 7z
  R.refresh = function (id) {
    (rows[id] || []).forEach(function (u) { var st = R.status(id); u.st.textContent = st.text; u.st.className = 'pn-st ' + st.cls; if (u.c3) { var on = R.check3Today(id); u.c3.forEach(function (cb) { if (on) cb.checked = true; }); } });
  };
  function initTable(tab, exam) {
    var head = tab.querySelector('thead tr');
    if (head && !head.querySelector('.pn-rcol')) { var th = document.createElement('th'); th.className = 'pn-rcol'; th.textContent = '记录'; head.appendChild(th); }
    tab.querySelectorAll('tbody tr[id]').forEach(function (tr) {
      var id = tr.id, td = document.createElement('td'); td.className = 'pn-rcol';
      if (exam) {
        R._exam[id] = true;
        var rt = tr.getAttribute('data-retest');
        if (rt !== null) { var nd = parseInt(rt, 10); R._retest[id] = nd > 1 ? nd : 30; }
        if (tr.getAttribute('data-retest-parts')) R._retestParts[id] = tr.getAttribute('data-retest-parts').trim().split(/\s+/);
      }
      if (tr.getAttribute('data-once') === '1') R._once[id] = true;
      if (tr.getAttribute('data-streak') === 'days') R._streak[id] = true;
      if (!exam) R._core[id] = tr.getAttribute('data-core') === '1';
      if (tr.getAttribute('data-parts')) R._parts[id] = tr.getAttribute('data-parts').trim().split(/\s+/);
      // 7z5 ② (第十五节第 5 条): a ★ row (data-core="1") with data-check3 has the two ticks and waits for them, whatever its data-kind
      // (第 47、58 课 弹唱 ★); a row without ★ has none (build_book shows only “弹的时候留意：……”)
      var check3 = tr.getAttribute('data-core') === '1' && tr.hasAttribute('data-check3');
      if (check3) R._check3[id] = true;
      var u = { st: document.createElement('div') }; u.st.className = 'pn-st';
      var ok = document.createElement('button'); ok.className = 'pn-btn sm'; ok.textContent = '✓ 自评合格';
      var no = document.createElement('button'); no.className = 'pn-btn sm'; no.textContent = '✗ 自评没合格';
      ok.title = no.title = '只在机器测不了时用：弹完回放听这一遍，再点';      // 7z (NP-4): no archive
      // a multi-part item (data-parts): one self-grade covers every part of it — or only the parts named in data-self-parts
      // (e.g. data-parts="P S" data-self-parts="S": the piano part is measured by the analyzer, only the singing is self-graded)
      var selfParts = tr.getAttribute('data-self-parts') ? tr.getAttribute('data-self-parts').trim().split(/\s+/) : null;
      function quizOnly(p) {      // E242: the components on this page that record part p of this row are all page quizzes
        var cs = [].filter.call(document.querySelectorAll('[data-pass][data-part]'), function (c) { return c.getAttribute('data-pass') === id && c.getAttribute('data-part') === p && !tr.contains(c); });
        return cs.length > 0 && cs.every(function (c) { return c.classList.contains('pn-test'); });
      }
      if (selfParts) { ok.textContent = '✓ 自评合格（' + selfParts.join('、') + '）'; no.textContent = '✗ 自评没合格（' + selfParts.join('、') + '）'; }
      // a multi-part row can also be self-graded one part at a time (no microphone: each part is played, recorded and cold-started
      // on its own, 阶段 4 R2A 建议 1): the selector picks "every part" (default) or one of them
      var partSel = null;
      if (!selfParts && R._parts[id] && R._parts[id].length > 1) {
        partSel = document.createElement('select'); partSel.className = 'pn-partsel'; partSel.title = '自评记到哪一部分';
        [['', '全部部分']].concat(R._parts[id].map(function (p) { return [p, '只记 ' + p]; })).forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; partSel.appendChild(op); });
      } else if (selfParts && R._parts[id] && R._parts[id].some(function (p) { return selfParts.indexOf(p) < 0 && !quizOnly(p); })) {
        // data-self-parts: those parts are the default; the parts an analyzer measures can still be self-graded one at a time when
        // there is no microphone (e.g. 第 47 课 Y 长音 with a tuner app; 阶段 5 W16) — never all of them at once by mistake.
        // 7y E242 (W31: x7m ③ data-self-parts="B"): a part measured on this page only by page quizzes (pn-test: scored on the screen,
        // no microphone needed) is not offered — there is no self-grade for it
        partSel = document.createElement('select'); partSel.className = 'pn-partsel'; partSel.title = '自评记到哪一部分';
        [[selfParts.join(' '), '只记 ' + selfParts.join('、')]].concat(R._parts[id].filter(function (p) { return selfParts.indexOf(p) < 0 && !quizOnly(p); }).map(function (p) { return [p, '只记 ' + p]; }))      // 7z3 ④: no “（没有麦克风时）” (the book takes the iPad's microphone as given)
          .forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; partSel.appendChild(op); });
        partSel.onchange = function () { var lab = partSel.value.split(' ').join('、'); ok.textContent = '✓ 自评合格（' + lab + '）'; no.textContent = '✗ 自评没合格（' + lab + '）'; };
      }
      /* 7z5 ① (第十五节第 4 条): a part recorded by a scoring component — one that judges and not only with MIDI (the pass index's sc, from
         every page: not the recording box, not data-need="midi" / data-midi-only, not a review or retest-only copy) — is not passed by
         one's own word: no “✓ 自评合格” for it. “✗ 自评没合格” stays (it only records a fail; E211's “不算数” take, E228). A flip under an
         analyzer's result stays as it was (标为自查). data-noself="0" keeps both buttons, data-noself="1" none, as before. A row in parts:
         the selector's first choice is the parts not scored (data-self-parts when it names only those), then each part on its own;
         “✓” only while the choice is parts not scored */
      var scP = ((window.PN_PASSINDEX || {})[id] || {}).sc || [], prts = R._parts[id] && R._parts[id].length ? R._parts[id] : null;
      var isSc = function (p) { return scP.indexOf('*') >= 0 || scP.indexOf(p) >= 0; };
      // data-noself="ok" (7z5, 协调人: 抽签以后脚本现做分析器的行 — the index cannot see them): as a row scored by the index — no “✓”,
      // “✗” stays; with data-self-parts, those parts keep “✓” (the others are scored)
      var nsA = tr.getAttribute('data-noself');
      var unsc = nsA === 'ok' ? (prts && selfParts ? prts.filter(function (p) { return selfParts.indexOf(p) >= 0; }) : [])
        : prts ? prts.filter(function (p) { return !isSc(p); }) : (scP.length ? [] : null);      // null: nothing scores the row
      var sc7 = nsA !== '0' && unsc !== null && !(prts && unsc.length === prts.length);
      if (sc7) {
        partSel = null;
        if (prts && prts.length > 1) {
          var grp = unsc.length ? (selfParts && selfParts.length && selfParts.every(function (p) { return unsc.indexOf(p) >= 0; }) ? selfParts : unsc) : prts;
          partSel = document.createElement('select'); partSel.className = 'pn-partsel'; partSel.title = '自评记到哪一部分';
          [[grp.join(' '), (unsc.length ? '只记 ' : '全部部分：') + grp.join('、')]].concat(prts.filter(function (p) { return !(grp.length === 1 && grp[0] === p); }).map(function (p) { return [p, '只记 ' + p]; }))
            .forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; partSel.appendChild(op); });
        }
        var paint7 = function () {
          var cur = partSel ? partSel.value.split(' ') : null;
          ok.style.display = unsc.length && cur && cur.every(function (p) { return unsc.indexOf(p) >= 0; }) ? '' : 'none';
          var lab = cur ? '（' + cur.join('、') + '）' : '';
          ok.textContent = '✓ 自评合格' + lab; no.textContent = '✗ 自评没合格' + lab;
        };
        if (partSel) partSel.onchange = paint7;
        paint7();
      }
      function selfGrade(v) {
        var ps = sc7 ? (partSel ? partSel.value.split(' ').filter(Boolean) : prts) : selfParts ? (partSel ? partSel.value.split(' ').filter(Boolean) : selfParts) : (partSel && partSel.value ? [partSel.value] : R._parts[id]);
        if (ps && ps.length) ps.forEach(function (p) { R.attempt(id, v, null, { src: 'self', part: p }); }); else R.attempt(id, v, null, { src: 'self' });
      }
      // exam rows: a self-grade becomes the official result, so it needs a second tap to confirm
      function guarded(btn, v) {
        var armed = 0, label = btn.textContent;
        return function () {
          if (!exam) return selfGrade(v);
          if (armed && Date.now() - armed < 5000) { armed = 0; btn.textContent = label; selfGrade(v); return; }
          label = btn.textContent;      // the part selector may have changed the label since
          armed = Date.now(); btn.textContent = '再点一次确认（记作正式考核成绩）';
          setTimeout(function () { if (armed) { armed = 0; btn.textContent = label; } }, 5000);
        };
      }
      ok.onclick = guarded(ok, true);
      no.onclick = guarded(no, false);
      // rows whose test is answered and scored on the screen (listening): no self-grading at all
      // data-noself="1" hides the self-grade buttons, data-noself="0" forces them (e.g. an ear row measured by the microphone,
      // whose no-microphone route is "play only + phone recording + self-grade"); by default ear rows (scored on screen) have none
      var ns = tr.getAttribute('data-noself');
      // 7z: an item only MIDI can judge (its components all data-need="midi", or the row's own data-need): no self-grade
      var mcs = [].filter.call(document.querySelectorAll('[data-pass]'), function (c) { return c.getAttribute('data-pass') === id && !tr.contains(c); });
      if (tr.getAttribute('data-need') === 'midi' || (mcs.length && mcs.every(function (c) { return c.getAttribute('data-need') === 'midi'; }))) { R._midi[id] = true; ns = '1'; }
      if (ns === '0' || ns === 'ok' || (ns !== '1' && tr.getAttribute('data-kind') !== 'ear')) { if (partSel) td.appendChild(partSel); td.appendChild(ok); td.appendChild(no); }      // 7z5: "ok" — ✗ only
      if (check3) {
        var box = document.createElement('div'); box.className = 'pn-c3';
        box.innerHTML = '<b>今天的动作两查：</b>';
        u.c3 = [];
        // 7z (NP-2): 动作两查 — the video check is gone; both ticked = that day's check done (stored as before: one mark a day, so a day
        // ticked with the three boxes still counts)
        ['① 甩腕：手腕 3 秒内晃得起来', '② 不疼：申请过关以后到今天早上都不疼'].forEach(function (t) {
          var l = document.createElement('label'); l.className = 'pn-chk sm'; l.innerHTML = '<input type="checkbox"> ' + t;
          u.c3.push(l.firstChild); box.appendChild(l);
        });
        u.c3.forEach(function (cb) { cb.onchange = function () { var all = u.c3.every(function (x) { return x.checked; }); R.setCheck3(id, all); }; });
        td.appendChild(box);
      }
      td.appendChild(u.st);
      tr.appendChild(td);
      (rows[id] = rows[id] || []).push(u);
      R.refresh(id);
    });
  }
  /* small result helper for widgets: lets the learner flip an automatic verdict after checking the recording */
  /* 第 6 批之后 E133: opt.noFlip — a task answered on the screen (配和弦、扒和弦、答题卡): nothing for the microphone to have misheard, so
     no “改判” button (only the book's own rule may still flip it, bar._auto) */
  R.resultBar = function (host, id, ok, opt) {
    if (!id) return;
    var bar = document.createElement('div'); bar.className = 'pn-row';
    if (opt && opt.noFlip) {
      var t0 = document.createElement('span'); t0.className = 'pn-note'; t0.textContent = '已记入练习记录（' + (ok ? '合格' : '没合格') + '）。';
      var last0 = R.get(id).attempts.filter(function (x) { return !x.practice; }).pop(), ts0 = last0 ? last0.ts : null;
      bar._auto = function (ok2, why) { R.override(id, ok2, ts0, 'auto'); t0.textContent = '书已经自动改判为' + (ok2 ? '合格' : '没合格') + (why ? '（' + why + '）' : '') + '。'; };
      bar.appendChild(t0); host.appendChild(bar); return;
    }
    var t = document.createElement('span'); t.className = 'pn-note'; t.textContent = '已记入练习记录（' + (ok ? '合格' : '没合格') + '）。回放核对后觉得判错了，可以改判（会标为自查）：';
    var b = document.createElement('button'); b.className = 'pn-btn sm'; b.textContent = ok ? '改判为没合格' : '改判为合格';
    var last = R.get(id).attempts.filter(function (x) { return !x.practice; }).pop(), ts = last ? last.ts : null;   // the attempt just recorded
    b.onclick = function () { R.override(id, !ok, ts); t.textContent = '已改判为' + (!ok ? '合格' : '没合格') + '（自查）。'; b.remove(); };
    // the book's own rule flips it (e.g. a timed task finished after the limit): not a self-check (阶段 4 修改核对)
    bar._auto = function (ok2, why) { R.override(id, ok2, ts, 'auto'); t.textContent = '书已经自动改判为' + (ok2 ? '合格' : '没合格') + (why ? '（' + why + '）' : '') + '。'; b.remove(); };
    bar.appendChild(t); bar.appendChild(b); host.appendChild(bar);
  };
  R.coldNote = function (id, part) {
    if (!id) return '';
    if (metaOf(id).exam) {      // exam rows (each part of a multi-part row on its own)
      var es = R.state(id), it0 = R.get(id), d0 = today(), ps = part && es.parts ? es.parts[part] : null;
      var todays = it0.attempts.filter(function (a) { return a.d === d0 && appliesTo(a, part); });
      if (todays.length && todays[0].pain) return '今天这一项' + (part ? '（' + part + '）' : '') + '因为疼痛停下了：今天不再记录，改天再考（不算没过）。';
      if (todays.length && todays[0].practice) return '今天这一项' + (part ? '（' + part + '）' : '') + '已经先练过了：今天不算考核，改天热身后的第一遍再考。';
      if (todays.length) return '今天已经考过这一项' + (part ? '的 ' + part : '') + '，这一遍只算练习。';
      if (es.state === 'passed') {
        var rtFrom = es.retest === 'fail' ? (part && es.retestFromParts ? es.retestFromParts[part] : es.retestFrom) : null;      // E230
        if (rtFrom && d0 < rtFrom) return zh(rtFrom) + ' 以后才能再复测：这一遍只算练习。';
        if (es.retestDue && es.retestDue <= d0 && es.retest !== 'ok') return '今天是这一项的复测：这一遍就是复测（先热身 5 分钟，不要先练这一项）。';
        return '这一项已经通过' + (es.retestDue && es.retest !== 'ok' ? '（' + zh(es.retestDue) + ' 复测）' : '') + '：这一遍只算练习。';
      }
      if (ps === 'passed') return '这一部分（' + part + '）已经通过：这一遍只算练习。';
      if ((ps === 'failed' || (!part && es.state === 'failed')) && es.retakeFrom && d0 < es.retakeFrom) return zh(es.retakeFrom) + ' 以后才能补考：这一遍只算练习。';
      return '这是今天这一项' + (part ? '（' + part + '）' : '') + '的第一遍：就是正式考核（先热身 5 分钟，不要先练这一项）。';
    }
    var st = R.state(id), it1 = R.get(id), d1 = today();
    var todays1 = it1.attempts.filter(function (a) { return a.d === d1 && appliesTo(a, part); });
    if (todays1.length && todays1[0].practice && (st.state === 'ready' || (st.state === 'passed' && st.due && st.due <= d1)))
      return todays1[0].sv ? '今天这一项' + (part ? '（' + part + '）' : '') + '的第一遍“不算数”：今天不算冷启动或复习，明天热身后的第一遍再测' + (svOpen(it1.attempts, todays1[0]) ? '。那一遍回放听出真有问题的，先在过关表这一行点“✗ 自评没合格”，再弹（再弹一遍以后，✗ 就记不到那一遍上了）。' : '。')      // E211; E219: svOpen
        : '今天这一项' + (part ? '（' + part + '）' : '') + '已经先练过了（练习版、练习速度、更宽的时限、屏幕键盘，或者同一个动作的另一项）：今天不算冷启动或复习，明天热身后的第一遍再测。';
    if (R.firstToday(id, part)) {
      if (st.state === 'ready') return '这是今天的第一遍，也就是冷启动：先热身 5 分钟（不要先练这一项），这一遍合格就正式过关。';
      if (st.state === 'passed' && st.due && st.due <= today()) return '这是今天的第一遍，也是到期的复习：这一遍合格，复习就过了。';
    }
    return '';
  };

  /* ---------------------------------------------------------------- 曲库清单 (阶段 7 第 2b 批 E37, 第 59 课起)
     db.rep = [{id, title, pass (the book's piece row, or ''), kind 'solo' | 'sing' | 'arr' (独奏 / 弹唱 / 自己编配), feel 'lyric' |
     'groove' | 'triple' (抒情 / 律动 / 三拍子或 12/8), film (影视原声或纯音乐), mem (背谱), cold (the day of the first good take of a
     later day — the book's rows: the day it passed), video (where that video is), added, played: [days], mod}]. In the records'
     export and import. 曲库轮换 (R.repNext): not a piece due today (review, retest), not a second memorized solo on a day one is due
     or was played; solo and singing pieces in turn; then the one not played longest (never played first, in the order added). */
  var REP_KIND = { solo: '独奏', sing: '弹唱', arr: '自己编配' }, REP_FEEL = { lyric: '抒情', groove: '律动', triple: '三拍子或 12/8' };
  function repMerge(a, b) {
    var by = {}; a.concat(b).forEach(function (e) {
      if (!e || !e.id) return; var o = by[e.id];
      if (!o) { by[e.id] = JSON.parse(JSON.stringify(e)); return; }
      var pl = (o.played || []).concat(e.played || []).filter(function (x, i, z) { return z.indexOf(x) === i; }).sort();
      if ((e.mod || 0) > (o.mod || 0)) { by[e.id] = JSON.parse(JSON.stringify(e)); }
      by[e.id].played = pl; if (e.gone || o.gone) by[e.id].gone = 1;
    });
    return Object.keys(by).map(function (k) { return by[k]; }).sort(function (x, y) { return (x.added || '') < (y.added || '') ? -1 : (x.added || '') > (y.added || '') ? 1 : 0; });
  }
  R.repList = function () { return (R.load().rep || []).filter(function (e) { return !e.gone; }); };
  R.repAdd = function (e) {
    var db = R.load(); db.rep = db.rep || [];
    var x = { id: 'rep' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), title: String(e.title || '').trim(), pass: e.pass || '',
      kind: REP_KIND[e.kind] ? e.kind : 'solo', feel: REP_FEEL[e.feel] ? e.feel : 'lyric', film: e.film ? 1 : 0, mem: e.mem ? 1 : 0,
      cold: e.cold || '', video: String(e.video || '').trim(), added: today(), played: [], mod: Date.now() };
    db.rep.push(x); R.save(db); return x;
  };
  R.repUpdate = function (id, patch) { var db = R.load(); (db.rep || []).forEach(function (e) { if (e.id === id) { Object.keys(patch).forEach(function (k) { e[k] = patch[k]; }); e.mod = Date.now(); } }); R.save(db); };
  R.repRemove = function (id) { R.repUpdate(id, { gone: 1 }); };      // kept as removed (an import does not bring it back)
  R.repPlayed = function (id, day) { var db = R.load(), d = day || today(); (db.rep || []).forEach(function (e) { if (e.id === id && (e.played || []).indexOf(d) < 0) { e.played = (e.played || []).concat([d]).sort(); e.mod = Date.now(); } }); R.save(db); };
  function repLast(e) { var p = e.played || []; return p.length ? p[p.length - 1] : ''; }
  R.repNext = function (day, skip) {      // the piece to play in 曲库轮换 today (skip: ids passed over today); null = none
    var d = day || today(), L = R.repList(), due = R.due();
    if (!L.length) return null;
    var playedToday = L.filter(function (e) { return (e.played || []).indexOf(d) >= 0; });
    var memDue = L.some(function (e) { return e.mem && e.kind !== 'sing' && e.pass && due.indexOf(e.pass) >= 0; }) || playedToday.some(function (e) { return e.mem && e.kind !== 'sing'; });
    var cand = L.filter(function (e) { return !(e.pass && due.indexOf(e.pass) >= 0) && (skip || []).indexOf(e.id) < 0 && (e.played || []).indexOf(d) < 0 && !(memDue && e.mem && e.kind !== 'sing'); });
    if (!cand.length) return null;
    var lastE = L.filter(function (e) { return repLast(e) && repLast(e) < d; }).sort(function (x, y) { return repLast(x) < repLast(y) ? -1 : repLast(x) > repLast(y) ? 1 : 0; }).pop();
    var lastSing = lastE ? lastE.kind === 'sing' : null, other = cand.filter(function (e) { return lastSing === null || (e.kind === 'sing') !== lastSing; });
    var pool = other.length ? other : cand;
    pool.sort(function (x, y) { var a = repLast(x), b = repLast(y); if (a !== b) return a < b ? -1 : 1; return (x.added || '') < (y.added || '') ? -1 : (x.added || '') > (y.added || '') ? 1 : 0; });
    return pool[0];
  };
  function repBk(t) { return /《/.test(t) ? t : '《' + t + '》'; }      // a book title already has its 《》
  function repCats(e) { return REP_KIND[e.kind] + ' · ' + REP_FEEL[e.feel] + (e.film ? ' · 影视原声或纯音乐' : '') + (e.mem ? ' · 背谱' : ''); }
  function repSummary(L) {
    var c = function (f) { return L.filter(f).length; };
    return '曲库 ' + L.length + ' 首（毕业时要至少 8 首）：独奏 ' + c(function (e) { return e.kind === 'solo'; }) + '、弹唱 ' + c(function (e) { return e.kind === 'sing'; }) + '、自己编配 ' + c(function (e) { return e.kind === 'arr'; }) +
      '；抒情 ' + c(function (e) { return e.feel === 'lyric'; }) + '、律动 ' + c(function (e) { return e.feel === 'groove'; }) + '、三拍子或 12/8 ' + c(function (e) { return e.feel === 'triple'; }) +
      '；影视原声或纯音乐 ' + c(function (e) { return e.film; }) + '；背谱 ' + c(function (e) { return e.mem; }) + '。';
  }
  /* .pn-replist: the list and the form to put a piece in. The book's pieces: the piece rows passed (正式过关); a piece you learned
     from a 曲目卡: its title, the day of its first good take of a later day (by that lesson's standard) and where its video is */
  PN.register('.pn-replist', function (box) {
    box.classList.add('pn-w');
    var idx = window.PN_PASSINDEX || {};
    function render() {
      box.innerHTML = '';
      var L = R.repList();
      box.appendChild(PN.el('div', 'pn-head', '▶ 我的曲库清单（保存在练习记录里，跟着记录一起导出）'));
      box.appendChild(PN.el('div', 'pn-note', repSummary(L)));
      if (L.length) {
        var t = PN.el('table'); t.appendChild(PN.el('tr', '', '<th>#</th><th>曲子</th><th>类别</th><th>登记</th><th>上次轮到</th><th></th>'));
        L.forEach(function (e, i) {
          var tr = PN.el('tr'), td = PN.el('td');
          tr.appendChild(PN.el('td', '', String(i + 1)));
          var tt = PN.el('td'); tt.textContent = e.title + (e.pass ? '' : '（自己练成' + (e.cold ? '，' + zh(e.cold) + '合格' : '') + '）'); tr.appendChild(tt);      // 7z (NP-4): no video kept
          tr.appendChild(PN.el('td', '', repCats(e)));
          tr.appendChild(PN.el('td', '', zh(e.added)));
          tr.appendChild(PN.el('td', '', repLast(e) ? zh(repLast(e)) : '还没轮到'));
          var bm = PN.el('button', 'pn-btn sm', e.mem ? '改成没背谱' : '改成背谱'); bm.onclick = function () { R.repUpdate(e.id, { mem: e.mem ? 0 : 1 }); render(); };
          var bd = PN.el('button', 'pn-btn sm', '删掉'); bd.onclick = function () { if (window.confirm('把' + repBk(e.title) + '从曲库清单里删掉？')) { R.repRemove(e.id); render(); } };
          td.appendChild(bm); td.appendChild(bd); tr.appendChild(td); t.appendChild(tr);
        });
        var wrap = PN.el('div', 'pn-res'); wrap.appendChild(t); box.appendChild(wrap);
      }
      // the form
      var f = PN.el('div', 'pn-res'); f.appendChild(PN.el('div', 'pn-note', '登记一首：'));
      var r1 = PN.el('div', 'pn-row'), sel = document.createElement('select'); sel.className = 'pn-sel';
      var own = L.map(function (e) { return e.pass; });
      // 阶段 7 第 3 批: only the piece rows of 第 28 课 (阶段 4) on, the newest lesson first; an earlier little piece is put in by hand
      // 阶段 7 第 4 批 E73: the singing rows too (弹唱, data-kind="sing"): put in with their row, 曲库轮换 leaves them out on the day the
      // row is due for review (R.repNext), as the book's solo pieces
      var lesNo = function (id) { var m = /^pass-l(\d+)-(\d+)$/.exec(id); return m ? [+m[1], +m[2]] : null; };
      var ps = Object.keys(idx).filter(function (id) { var n = lesNo(id); return n && n[0] >= 28 && (idx[id].kind === 'piece' || idx[id].kind === 'sing') && own.indexOf(id) < 0 && R.state(id).state === 'passed'; })
        .sort(function (a, b) { var x = lesNo(a), y = lesNo(b); return (y[0] - x[0]) || (x[1] - y[1]); });
      sel.appendChild(new Option('自己练成的曲子（照曲目卡）', ''));
      ps.forEach(function (id) { sel.appendChild(new Option(idx[id].label || id, id)); });
      r1.appendChild(PN.el('span', 'pn-note', '哪一首：')); r1.appendChild(sel); f.appendChild(r1);
      var r2 = PN.el('div', 'pn-row'), title = document.createElement('input'); title.type = 'text'; title.placeholder = '曲名'; title.size = 28;
      var cold = document.createElement('input'); cold.type = 'date'; cold.title = '另一天的第一遍合格的那天';
      r2.appendChild(title); r2.appendChild(PN.el('span', 'pn-note', ' 合格那天 ')); r2.appendChild(cold); f.appendChild(r2);      // 7z (NP-4): the video field is gone
      function radios(name, map) { var r = PN.el('div', 'pn-row'); Object.keys(map).forEach(function (k, i) { var l = PN.el('label', 'pn-chk', '<input type="radio" name="' + name + '"' + (i ? '' : ' checked') + ' value="' + k + '"> ' + map[k]); r.appendChild(l); }); return r; }
      var nm0 = 'rep' + Math.floor(Math.random() * 1e6), rk = radios(nm0 + 'k', REP_KIND), rf = radios(nm0 + 'f', REP_FEEL);
      f.appendChild(rk); f.appendChild(rf);
      var r3 = PN.el('div', 'pn-row'), cf = PN.el('label', 'pn-chk', '<input type="checkbox"> 影视原声或纯音乐'), cm = PN.el('label', 'pn-chk', '<input type="checkbox"> 背谱');
      r3.appendChild(cf); r3.appendChild(cm); f.appendChild(r3);
      var msg = PN.el('div', 'pn-note', ''), r4 = PN.el('div', 'pn-row'), go = PN.el('button', 'pn-btn', '登记');
      r4.appendChild(go); f.appendChild(r4); f.appendChild(msg);
      sel.onchange = function () {
        var id = sel.value; title.value = id ? (idx[id].label || '').replace(/^第 \d+ 课 · /, '') : ''; cold.style.display = id ? 'none' : '';
        if (id) { var want = idx[id].kind === 'sing' ? 'sing' : 'solo', rb = rk.querySelector('input[value="' + want + '"]'); if (rb) rb.checked = true; }      // E73: a singing row is 弹唱
      };
      go.onclick = function () {
        var id = sel.value, val = function (r) { var x = r.querySelector('input:checked'); return x ? x.value : ''; };
        if (!title.value.trim()) { msg.textContent = '先写曲名。'; return; }
        if (!id && !cold.value) { msg.textContent = '自己练成的曲子要写合格的那天（照那一课的标准、另一天的第一遍合格）。'; return; }
        R.repAdd({ title: title.value, pass: id, kind: val(rk), feel: val(rf), film: cf.firstChild.checked, mem: cm.firstChild.checked, cold: id ? (R.state(id).passedOn || '') : cold.value });
        render();
      };
      box.appendChild(f);
      f.appendChild(PN.el('div', 'pn-note', ps.length ? '（下拉框里是第 28 课以后正式过关、还没登记的曲子和弹唱，新学的在前；从这里登记的，到它复习的那天曲库轮换不排它。更早的小曲不进曲库，真要登记，选“自己练成的曲子”手填。）' : '（第 28 课以后的过关表里还没有正式过关、又没登记过的曲子和弹唱。更早的小曲不进曲库，真要登记，选“自己练成的曲子”手填。）'));
    }
    box._render = render;      // tests
    render();
  });
  /* .pn-reprot: 曲库轮换 in a maintenance block — today's piece from the list, “✓ 弹过了” / “换一首” */
  PN.register('.pn-reprot', function (box) {
    box.classList.add('pn-w');
    var skip = [], SK = 'pn-reprot-skip';
    try { var sv = JSON.parse(localStorage.getItem(SK) || 'null'); if (sv && sv.d === today()) skip = sv.s || []; } catch (e) { }
    function render() {
      box.innerHTML = ''; box.appendChild(PN.el('div', 'pn-head', '▶ 曲库轮换'));
      var L = R.repList(), d = today();
      if (!L.length) { box.appendChild(PN.el('div', 'pn-note', '曲库清单还是空的：先在第 59 课登记（练习记录里的“我的曲库清单”）。')); return; }
      var done = L.filter(function (e) { return (e.played || []).indexOf(d) >= 0; });
      if (done.length) box.appendChild(PN.el('div', 'pn-note', '今天已经弹过：' + done.map(function (e) { return repBk(e.title); }).join('、') + '。'));
      var e = R.repNext(d, skip);
      if (!e) { box.appendChild(PN.el('div', 'pn-note', done.length ? '今天的曲库轮换做完了。' : '今天没有可以轮到的（到期复习、复测的那几首今天不弹）。')); return; }
      var last = repLast(e), ago = last ? Math.round((new Date(d + 'T12:00:00') - new Date(last + 'T12:00:00')) / 86400000) : null;
      box.appendChild(PN.el('div', 'pn-big sm', repBk(e.title)));
      box.appendChild(PN.el('div', 'pn-note', repCats(e) + '；' + (last ? '上次是 ' + zh(last) + '（' + ago + ' 天前）' : '还没轮到过') + '。照那一首过关时的速度弹一遍，只算练习。'));
      var r = PN.el('div', 'pn-row'), ok = PN.el('button', 'pn-btn', '✓ 弹过了'), nx = PN.el('button', 'pn-btn sm', '换一首');
      ok.onclick = function () { R.repPlayed(e.id, d); render(); };
      nx.onclick = function () { skip.push(e.id); try { localStorage.setItem(SK, JSON.stringify({ d: d, s: skip })); } catch (er) { } render(); };
      r.appendChild(ok); r.appendChild(nx); box.appendChild(r);
    }
    box._render = render;      // tests
    render();
  });

  /* 阶段 7 第 6 批 E37 的抽签那一半（毕业 A、E 从曲库清单里抽，补考、30 天复测重新抽；x7 抽查项里“9 种里抽 1 种”这一类）:
       <div class="pn-draw" id="demo-x7-drawE" data-pool="rep" data-avoid="demo-x7-drawA" data-min="8" data-label="⑥ E 曲库"></div>
       <div class="pn-draw" id="demo-x7-draw17" data-items="八分柱式|十六分律动|…" data-label="⑰ 伴奏型库"></div>
     data-pool="rep": the learner's 曲库清单 (data-kind="sing" …: only those kinds; data-mem="1": only the pieces marked 背谱, 7g E144);
     data-items: the page's own list ("|" between).
     data-n (default 1) are drawn, no two the same; data-avoid="id …": not what those draws hold now (E 不和 A 抽到的是同一首);
     data-min: the list must have that many to draw from at all (毕业 E: 8). A draw stands: the same day it cannot be drawn again
     (当天锁定; a reload shows the same); on a later day it still stands, with “重新抽” for 补考 and 30 天复测, which leaves out what
     this box has drawn before while enough are left. Kept on this device as page state pn-<x7 | l69 …>-draw-<id> (exported with
     the records). box._draw() → {d, ids, texts, hist, log} or null; a draw fires 'pn-draw' (bubbles; detail = the same). */
  function drawKey(id) { var m = /^[a-z]+-(x\d+m?|l\d+)-/.exec(id || ''); return 'pn-' + (m ? m[1] + '-draw-' : 'draw-') + id; }      // 7y E241: x7m too
  /* 7y E241: before it, an id like demo-x7m-drawA was kept as pn-draw-demo-x7m-drawA (the old pattern did not see x7m) — read from
     there when the new place is empty (a draw made before, an old export imported), and moved over */
  function drawKeyOld(id) { var m = /^[a-z]+-((?:x|l)\d+)-/.exec(id || ''); return 'pn-' + (m ? m[1] + '-draw-' : 'draw-') + id; }
  function drawMove(id) {
    var k = drawKey(id), o = drawKeyOld(id); if (k === o) return;
    try { if (localStorage.getItem(k) === null && localStorage.getItem(o) !== null) { localStorage.setItem(k, localStorage.getItem(o)); localStorage.removeItem(o); } } catch (e) { }
  }
  PN.register('.pn-draw', function (box) {
    box.classList.add('pn-w');
    var KEY = drawKey(box.id || (location.pathname.split('/').pop() || 'page') + '-' + [].indexOf.call(document.querySelectorAll('.pn-draw'), box));
    if (box.id) drawMove(box.id);      // 7y E241
    var useRep = box.getAttribute('data-pool') === 'rep', unit = useRep ? '首' : '项';
    var items = useRep ? [] : (box.getAttribute('data-items') || '').split('|').map(function (x) { return x.trim(); }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
    var kinds = (box.getAttribute('data-kind') || '').split(/\s+/).filter(function (k) { return REP_KIND[k]; });
    var n = Math.max(1, Math.round(+(box.getAttribute('data-n') || 1)) || 1), min = Math.max(0, Math.round(+(box.getAttribute('data-min') || 0)) || 0);
    var avoid = (box.getAttribute('data-avoid') || '').split(/\s+/).filter(Boolean), label = box.getAttribute('data-label') || '';
    var memOnly = useRep && box.getAttribute('data-mem') === '1';      // 7g E144 (W25): only the pieces marked 背谱 in the list
    /* 7s E217 (第 75 课 R2 必改 1): data-fixed="1" — a draw that stands for good: on a later day no “重新抽” (没过、隔 7 天再测的也是这一项).
       E218 (R2 建议 1): data-group="NAME" — the boxes of one group lock each other: once one has drawn, the others have no button and
       say where it was drawn (kept as pn-drawgrp-NAME, exported with the records) */
    var fixed = box.getAttribute('data-fixed') === '1', group = (box.getAttribute('data-group') || '').trim(), GKEY = group ? 'pn-drawgrp-' + group : null;
    function shortLab(lb) { return String(lb || '').split(' · ')[0] || lb; }
    function grpOwner() {      // the box of this group that has drawn: {id, label, d, texts}, or null
      if (!group) return null;
      var g = null; try { g = JSON.parse(localStorage.getItem(GKEY) || 'null'); } catch (e) { }
      if (g && g.id) return g;
      var other = [].filter.call(document.querySelectorAll('.pn-draw'), function (x) { if (x !== box && x.id) drawMove(x.id); return x !== box && (x.getAttribute('data-group') || '').trim() === group && x.id && load(drawKey(x.id)); })[0];      // drawn before groups were kept; E241
      if (!other) return null;
      var so = load(drawKey(other.id)); return { id: other.id, label: other.getAttribute('data-label') || '', d: so.d, texts: so.texts };
    }
    function load(k) { try { var s = JSON.parse(localStorage.getItem(k) || 'null'); return s && s.ids ? s : null; } catch (e) { return null; } }
    function pool() {      // [{key, text}]
      if (useRep) return R.repList().filter(function (e) { return (!kinds.length || kinds.indexOf(e.kind) >= 0) && (!memOnly || e.mem); }).map(function (e) { return { key: e.id, text: repBk(e.title) }; });
      return items.map(function (t) { return { key: 'i:' + t, text: t }; });
    }
    function avoided() { var out = []; avoid.forEach(function (a) { drawMove(a); var s = load(drawKey(a)); if (s) out = out.concat(s.ids); }); return out; }      // E241: drawMove
    box._draw = function () { return load(KEY); };
    function render() {
      var st = load(KEY), d = today(), P = pool(), av = avoided(), P2 = P.filter(function (x) { return av.indexOf(x.key) < 0; });
      var own = grpOwner(), locked = !!(own && own.id !== box.id);      // E218
      box.innerHTML = '';
      box.appendChild(PN.el('div', 'pn-head', '▶ 抽签' + (label ? ' · ' + label : '')));
      var KN = { solo: '独奏曲', sing: '弹唱曲', arr: '自己编配的曲子' }, what = useRep ? '你的曲库清单' + (kinds.length ? '的' + kinds.map(function (k) { return KN[k]; }).join('、') : '') + (memOnly ? '（只抽标了“背谱”的）' : '') : '下面这 ' + P.length + ' 项';
      var avN = avoid.map(function (a) { var o = document.getElementById(a); return o && o.getAttribute('data-label') ? '“' + o.getAttribute('data-label') + '”' : null; });
      box.appendChild(PN.el('div', 'pn-note', '从' + what + '里抽 ' + n + ' ' + unit + (n > 1 ? '，互不相同' : '') + (avoid.length ? '，不和' + (avN.every(Boolean) ? avN.join('、') : '另一处抽签') + '抽到的相同' : '') + '。抽到就定下来：' + (fixed ? '以后都照它' : '当天不能重抽') + '，刷新页面也不变。' + (group ? '同一类的几个签只点一个。' : '') + (useRep ? '现在可以抽的有 ' + P2.length + ' 首。' : '')));      // E217, E218
      if (!useRep) box.appendChild(PN.el('div', 'pn-note', P.map(function (x, i) { return (i + 1) + '. ' + x.text; }).join('　')));
      var res = PN.el('div', 'pn-res'); box.appendChild(res);
      function tail() {
        var lg = st && st.log && st.log.length > 1 ? st.log.slice(-6).reverse() : null;
        if (lg) box.appendChild(PN.el('div', 'pn-note', '抽签记录（最近几次）：' + lg.map(function (x) { return zh(x.d) + (/^《/.test(x.texts[0] || '') ? '' : ' ') + x.texts.join('、'); }).join('；')));
      }
      if (locked) {      // E218: drawn in another box of the group
        if (st) res.appendChild(PN.el('div', 'pn-note', '这里' + zh(st.d) + '抽到过：' + st.texts.join('、') + '（不算）。'));
        res.appendChild(PN.el('div', 'pn-verdict', '这一类已经在“' + shortLab(own.label || own.id) + '”抽过了：' + (own.texts || []).join('、') + '（' + zh(own.d) + '）'));
        res.appendChild(PN.el('div', 'pn-note', '同一类只点一个签，这一个不用抽。' + (fixed ? '这一项做完以前都照它；没过、隔 7 天再测的也是这一项。' : '')));
        tail(); return;
      }
      if (st && st.d === d) { res.appendChild(PN.el('div', 'pn-verdict', '今天抽到：' + st.texts.join('、'))); tail(); return; }
      if (st) {
        res.appendChild(PN.el('div', 'pn-verdict', zh(st.d) + '抽到：' + st.texts.join('、')));
        if (fixed) { res.appendChild(PN.el('div', 'pn-note', '这一项做完以前都照它；没过、隔 7 天再测的也是这一项。')); tail(); return; }      // E217: no “重新抽”
        res.appendChild(PN.el('div', 'pn-note', '这一项做完以前都照它。补考、30 天复测才点“重新抽”：不会再抽到这里抽过的（剩下的不够时才会）。'));
      }
      var mw = memOnly ? '标了“背谱”的' : '', mfix = memOnly ? '先在练习记录的“我的曲库清单”里把背得下来的曲子标成“背谱”。' : '先在练习记录的“我的曲库清单”里登记正式过关的曲子。';      // E144
      var short = P.length < min ? '曲库清单里' + mw + '现在有 ' + P.length + ' 首，这一项要有至少 ' + min + ' 首才能抽：' + mfix :
        P2.length >= n ? '' : useRep ? '曲库清单里' + (mw || '') + '可以抽的只有 ' + P2.length + ' 首，不够 ' + n + ' 首：' + mfix : '可以抽的不够 ' + n + ' 项。';
      if (short) { res.appendChild(PN.el('div', 'pn-warn', short)); tail(); return; }
      var r = PN.el('div', 'pn-row'), b = PN.el('button', 'pn-btn', st ? '重新抽（补考、复测用；抽了今天就不能再换）' : fixed ? '抽签（抽到就定下来，以后都照它）' : '抽签（抽到就定下来，今天不能重抽）');      // E217
      b.onclick = function () {
        var cur = load(KEY), av2 = avoided(); if (cur && cur.d === today()) { render(); return; }
        var ow = grpOwner(); if ((ow && ow.id !== box.id) || (fixed && cur)) { render(); return; }      // E218: another box of the group drew meanwhile; E217
        P2 = pool().filter(function (x) { return av2.indexOf(x.key) < 0; });      // as it is now (the other draw may have changed)
        var hist = (cur && cur.hist) || [], fresh = P2.filter(function (x) { return hist.indexOf(x.key) < 0; }), src = (fresh.length >= n ? fresh : P2).slice(), got = [];
        while (got.length < n && src.length) got.push(src.splice(Math.floor(Math.random() * src.length), 1)[0]);
        var tx = got.map(function (x) { return x.text; }), s = { d: today(), ids: got.map(function (x) { return x.key; }), texts: tx, hist: hist.concat(got.map(function (x) { return x.key; })), log: ((cur && cur.log) || []).concat([{ d: today(), texts: tx }]).slice(-12) };
        try { localStorage.setItem(KEY, JSON.stringify(s)); if (GKEY) localStorage.setItem(GKEY, JSON.stringify({ id: box.id, label: label, d: s.d, texts: s.texts })); } catch (e) { }      // E218: GKEY
        render();
        try { box.dispatchEvent(new CustomEvent('pn-draw', { bubbles: true, detail: s })); } catch (e) { }
      };
      r.appendChild(b); res.appendChild(r); tail();
    }
    document.addEventListener('pn-draw', function (e) { if (e.target !== box && (avoid.indexOf(e.target.id) >= 0 || (group && e.target.getAttribute && (e.target.getAttribute('data-group') || '').trim() === group))) render(); });      // the draw it must not repeat changed; E218: one of its group drew
    render();
  });
  // ---------------------------------------------------------------- dashboard (.pn-records, appendix E)
  function initDash(box) {
    box.classList.add('pn-w'); box.innerHTML = '';
    var idx = window.PN_PASSINDEX || {};
    function render() {
      box.innerHTML = '';
      box.appendChild(PN.el('div', 'pn-head', '▶ 我的练习记录（保存在这台设备的浏览器里）'));
      var due = R.due(), db = R.load(), p = PN.el('div', 'pn-res');
      var h = '<div class="pn-verdict">今天到期：' + (due.length ? due.length + ' 项' : '没有') + '</div>';
      if (due.length) h += '<p class="pn-note">每次练琴最多做 3 项（下面已经按先后排好：复测和核心项 ★ 在前，过期最久的在前），其余顺延到下一次，晚几天不要紧。</p><ul>' + due.map(function (id) { var x = idx[id] || {}; return '<li>' + (x.core ? '★ ' : '') + '<a href="' + (x.page || '#') + '#' + id + '">' + (x.label || id) + '</a> · ' + (x.std || '') + '</li>'; }).join('') + '</ul>';
      var stages = {};
      Object.keys(idx).forEach(function (id) { var x = idx[id]; (stages[x.stage] = stages[x.stage] || []).push(id); });
      h += '<table><tr><th>阶段</th><th>核心项正式过关</th><th>全部项正式过关</th><th>可以申请过关</th><th>考核项通过</th><th>用过自评的项目</th></tr>';
      var mSkip = 0;      // 7z: items only MIDI can judge, not passed — left out of the counts (they hold nobody back)
      Object.keys(stages).sort(function (a, b) { return a - b; }).forEach(function (s) {
        var stt = function (i) { return R.state(i).state; };
        var ids = stages[s].filter(function (i) { var out = (idx[i].midi || R._midi[i]) && stt(i) !== 'passed'; if (out) mSkip++; return !out; });
        var les = ids.filter(function (i) { return !/^exam-/.test(i); }), ex = ids.filter(function (i) { return /^exam-/.test(i); });
        var core = les.filter(function (i) { return idx[i].core; });
        // 7w E224 (RB3 必改 1): a self-graded take or a flip (改判) — a practice mark has no src (it was counted: nearly every item had one)
        var self = ids.filter(function (i) { var it = db.items[i]; return it && it.attempts.some(function (a) { return !a.practice && (a.src === 'self' || a.src === 'override'); }); }).length;
        // 7y E240 (W31): a stage with two exam pages (阶段 7: the mid-stage check x7m and the graduation x7) counts each on its own,
        // named by its rows' label (“毕业考核 · ① …” → 毕业考核; “阶段 7 中途检查 · ① …” → 中途检查), in the order of the page names
        var exP = {}; ex.forEach(function (i) { var pg = idx[i].page || ''; (exP[pg] = exP[pg] || []).push(i); });
        var exPg = Object.keys(exP).sort(), exCnt = function (L) { return L.filter(function (i) { return stt(i) === 'passed'; }).length + ' / ' + L.length; };
        var exCell = exPg.length > 1 ? exPg.map(function (pg) { var L = exP[pg]; return String((idx[L[0]].label || pg).split(' · ')[0]).replace(/^阶段\s*\d+\s*/, '') + ' ' + exCnt(L); }).join(' · ') : exCnt(ex);
        h += '<tr><td>阶段 ' + s + '</td><td>' + core.filter(function (i) { return stt(i) === 'passed'; }).length + ' / ' + core.length + '</td><td>' +
          les.filter(function (i) { return stt(i) === 'passed'; }).length + ' / ' + les.length + '</td><td>' + les.filter(function (i) { return stt(i) === 'ready'; }).length + '</td><td>' +
          exCell + '</td><td>' + self + '</td></tr>';
      });
      h += '</table>';
      if (mSkip) h += '<p class="pn-note">要连 MIDI 才测、还没测过的 ' + mSkip + ' 项（例如两头的键）不算在上面的数里：没连 MIDI 的不用做，不挡着往下学。</p>';      // 7z
      p.innerHTML = h; box.appendChild(p);
      var row = PN.el('div', 'pn-row');
      var exb = PN.el('button', 'pn-btn', '⇩ 导出记录'), im = PN.el('label', 'pn-btn', '⇧ 导入记录<input type="file" accept=".json,application/json" style="display:none">');
      exb.onclick = function () {
        if (navigator.webdriver) return;
        var name = '钢琴练习记录-' + today() + '.json', txt = R.exportJSON();
        // iPad home-screen apps: the share sheet ("存储到文件") is the reliable way; elsewhere a normal download
        try {
          var file = new File([txt], name, { type: 'application/json' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(function () { }); return; }
        } catch (e) { }
        var blob = new Blob([txt], { type: 'application/json' }), a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      };
      im.querySelector('input').onchange = function (e) {
        var f = e.target.files[0]; if (!f) return;
        var rd = new FileReader();
        rd.onload = function () { try { var n = R.importJSON(rd.result); alert('已合并 ' + n + ' 个项目的记录（两边的记录都保留，重复的只算一次）。'); render(); } catch (err) { alert('导入失败：' + err.message); } };
        rd.readAsText(f);
      };
      row.appendChild(exb); row.appendChild(im); box.appendChild(row);
    }
    render();
    document.addEventListener('pn-midi-state', function () { if (box.isConnected) render(); });      // 7z2: the due list follows MIDI (R.due)
  }
  PN.register('.pn-records', initDash);
  /* due list on a lesson page: <div class="pn-due"></div> */
  PN.register('.pn-due', function (box) {
    var idx = window.PN_PASSINDEX || {};
    box.classList.add('pn-w');
    function render() {
      var due = R.due();
      box.innerHTML = '<div class="pn-head">▶ 今天到期的复习</div>' + (due.length ? '<ul>' + due.slice(0, 3).map(function (id) { var x = idx[id] || {}; return '<li>' + (x.core ? '★ ' : '') + '<a href="' + (x.page || '#') + '#' + id + '">' + (x.label || id) + '</a></li>'; }).join('') + '</ul><p class="pn-note">这次练琴就做这 ' + Math.min(3, due.length) + ' 项（热身之后、新内容之前，第一遍就是复习）' + (due.length > 3 ? '；另外还有 ' + (due.length - 3) + ' 项，以后几次再做，晚几天不要紧' : '') + '。全部清单见附录 E。</p>' : '<p class="pn-note">今天没有到期的复习。</p>');
    }
    render();
    document.addEventListener('pn-midi-state', function () { if (box.isConnected) render(); });      // 7z2: R.due leaves out what only MIDI can judge while it is not connected
  });
  R._initTable = initTable;      // for tests
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('table.pn-pass').forEach(function (t) { initTable(t, false); });
    document.querySelectorAll('table.pn-exam').forEach(function (t) { initTable(t, true); });
  });
})();
