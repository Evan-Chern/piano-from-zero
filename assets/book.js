/* book.js — page runtime for 《零基础乐理》: scroll spy, breadcrumb, progress, mobile TOC, volume, reading marks.
   Structure (TOC, numbering, roadmap, prev/next, cross references) is generated statically by build_book.py. */
(function () {
  'use strict';
  var main = document.getElementById('main');
  var crumb = document.getElementById('crumb'), bar = document.getElementById('progress'), toc = document.getElementById('toc');
  var chap = main ? main.querySelector('section.chapter') : null;
  var chapLabel = document.body.getAttribute('data-chlabel') || '';
  var chapTitle = document.body.getAttribute('data-chtitle') || '';
  // ---- scroll spy over h3 of the current chapter
  var heads = chap ? Array.prototype.slice.call(chap.querySelectorAll('h3[id]')) : [];
  var links = {};
  if (toc) toc.querySelectorAll('li.l3 > a').forEach(function (a) { links[a.getAttribute('href').replace(/^.*#/, '')] = a; });
  var ticking = false, last;   // undefined so the first update() always paints the breadcrumb
  function update() {
    ticking = false;
    var doc = document.documentElement, max = doc.scrollHeight - doc.clientHeight;
    if (bar) bar.style.width = (max > 0 ? (100 * doc.scrollTop / max) : 0).toFixed(2) + '%';
    var cur = null;
    for (var i = 0; i < heads.length; i++) { if (heads[i].getBoundingClientRect().top < 130) cur = heads[i]; else break; }
    if (cur === last) return;
    last = cur;
    Object.keys(links).forEach(function (k) { links[k].classList.remove('active'); });
    if (crumb) {
      crumb.innerHTML = '';
      if (chapLabel) { var b = document.createElement('b'); b.textContent = chapLabel + (chapTitle ? ' · ' + chapTitle : ''); crumb.appendChild(b); }
      if (cur) crumb.appendChild(document.createTextNode('  ›  ' + cur.textContent.trim()));
    }
    if (cur && links[cur.id]) {
      var a = links[cur.id]; a.classList.add('active');
      if (toc) { var r = a.getBoundingClientRect(), tr = toc.getBoundingClientRect(); if (r.top < tr.top || r.bottom > tr.bottom) toc.scrollTop += (r.top - tr.top) - tr.height / 3; }
    }
  }
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  window.addEventListener('resize', update);
  document.addEventListener('mathjax-done', function () { last = undefined; update(); });
  update();
  // ---- mobile TOC
  var btn = document.getElementById('tocBtn');
  if (btn && toc) {
    btn.addEventListener('click', function () { toc.classList.toggle('show'); });
    toc.addEventListener('click', function (e) { if (e.target.closest('a') && window.innerWidth <= 1000) toc.classList.remove('show'); });
  }
  // ---- open <details> that contain a link target
  /* 7w E229 (RB1 存疑 2: 59 links clicked, 17 targets off the screen after 1.5 s, 10 after 6 s): the scores (abcjs) and the components
     are drawn after the page opens and push the target down. For PIN_MS after a page opens with a hash (or after a hashchange) the
     target's top is checked every 200 ms and put back where the link put it (the scroll padding, at once: scroll-behavior is smooth)
     whenever it moved; the learner's own wheel, touch, key or click ends it, so it never pulls the page back from them. A link on the
     same page keeps its smooth scroll: the check starts when that is over (a target in a closed <details>: at once, as before) */
  var PIN_MS = 15000, PIN_EV = ['wheel', 'touchstart', 'keydown', 'mousedown'], pinT = null;
  function pinStop() { if (!pinT) return; clearInterval(pinT); pinT = null; PIN_EV.forEach(function (e) { window.removeEventListener(e, pinStop, true); }); }
  function jumpTo(t) {
    var h = document.documentElement, sb = h.style.scrollBehavior;
    h.style.scrollBehavior = 'auto'; t.scrollIntoView({ block: 'start' }); h.style.scrollBehavior = sb;
  }
  function pinTo(t, jump, wait) {      // wait: ms before the first check (the learner's input ends it from now on)
    pinStop();
    var want = (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) + (parseFloat(getComputedStyle(t).scrollMarginTop) || 0), t0 = Date.now();
    if (jump) jumpTo(t);
    PIN_EV.forEach(function (e) { window.addEventListener(e, pinStop, true); });
    pinT = setInterval(function () {
      var dt = Date.now() - t0;
      if (!t.isConnected || dt > PIN_MS) { pinStop(); return; }
      if (dt < (wait || 0)) return;
      var top = t.getBoundingClientRect().top, h = document.documentElement;
      if ((top > want + 3 && h.scrollTop + h.clientHeight < h.scrollHeight - 2) || (top < want - 3 && h.scrollTop > 0)) jumpTo(t);      // not past either end of the page
    }, 200);
  }
  function openTarget(e) {
    var id = decodeURIComponent((location.hash || '').slice(1)); if (!id) return;
    var t = document.getElementById(id); if (!t) return;
    var d = t.closest('details'); var opened = false;
    while (d) { if (!d.open) { d.open = true; opened = true; } d = d.parentElement ? d.parentElement.closest('details') : null; }
    var same = e && e.type === 'hashchange' && !opened;      // a link on this page: its own smooth scroll first
    pinStop(); setTimeout(function () { pinTo(t, !same, same ? 700 : 0); }, 30);
  }
  window.addEventListener('hashchange', openTarget);
  setTimeout(openTarget, 50);
  // ---- 7x E231 (WR3 显示 6、7): lesson / figure / table numbers and short table cells are not broken across lines
  //      (the CSS: a.nobr, span.nobr, td.nw, th.nw). A link that is only such a number stays on one line; in any other link the
  //      number itself (“第 48 课”, “图 37.12”, “附录 G”) does (a whole short link would widen a narrow column). A table cell of at most
  //      7 characters, text only (no line break written in it, no button, no list), is not broken: “段落”“C 大调”“检查表”“第几次练琴”
  //      no longer stand one character a line — as long as the table still fits its frame: where it would not (many columns on a
  //      narrow screen) the longest of these cells break again first; checked again when the screen turns and when a <details> opens
  var NUM = /第\s*\d+(?:\s*[–-]\s*\d+)?\s*课|[图表]\s*[A-Z\d前导结考]+(?:\.\d+)+|附录\s*[A-G]|检查点\s*\d+(?:\.\d+)+/g;
  function noBreak(root) {
    if (!root) return;
    root.querySelectorAll('a').forEach(function (a) {
      if (a.classList.contains('nobr')) return;
      var t = (a.textContent || '').replace(/\s+/g, ' ').trim();
      if (!t) return;
      NUM.lastIndex = 0; var w = NUM.exec(t);
      if (w && w.index === 0 && w[0].length === t.length) { a.classList.add('nobr'); return; }
      if (!w) return;
      var tw = document.createTreeWalker(a, NodeFilter.SHOW_TEXT), nodes = [], n;
      while ((n = tw.nextNode())) nodes.push(n);
      nodes.forEach(function (node) {
        if (node.parentNode && node.parentNode.classList && node.parentNode.classList.contains('nobr')) return;      // done in an earlier pass
        var s = node.nodeValue, m, last = 0, frag = null; NUM.lastIndex = 0;
        while ((m = NUM.exec(s))) {
          frag = frag || document.createDocumentFragment();
          if (m.index > last) frag.appendChild(document.createTextNode(s.slice(last, m.index)));
          var sp = document.createElement('span'); sp.className = 'nobr'; sp.textContent = m[0]; frag.appendChild(sp); last = m.index + m[0].length;
        }
        if (frag) { if (last < s.length) frag.appendChild(document.createTextNode(s.slice(last))); node.parentNode.replaceChild(frag, node); }
      });
    });
    root.querySelectorAll('table.tbl td, table.tbl th').forEach(function (c) {
      var t = (c.textContent || '').replace(/\s+/g, ' ').trim();
      if (!t || t.length > 7 || c.querySelector('br, button, select, input, ul, ol, table, div, svg, img')) return;
      c.setAttribute('data-nw', t.length);
    });
    fitTables(root);
  }
  function fitTables(root) {
    (root || main || document).querySelectorAll('table.tbl').forEach(function (tb) {
      var cs = [].slice.call(tb.querySelectorAll('td[data-nw], th[data-nw]')); if (!cs.length) return;
      cs.forEach(function (c) { c.classList.add('nw'); });
      var wrap = tb.closest('.tblwrap') || tb.parentElement;
      if (!wrap || !wrap.clientWidth) return;      // not shown now (a closed <details>): checked when it opens
      for (var n = 7; n >= 1 && tb.offsetWidth > wrap.clientWidth + 1; n--) cs.forEach(function (c) { if (+c.getAttribute('data-nw') >= n) c.classList.remove('nw'); });
    });
  }
  noBreak(main);
  // the components (pn-*, mt-*) build some tables and links of their own when they start (the MIDI self-check's table): once more
  // after the page has loaded
  window.addEventListener('load', function () { setTimeout(function () { noBreak(main); }, 500); });
  var fitT = 0;
  window.addEventListener('resize', function () { clearTimeout(fitT); fitT = setTimeout(function () { fitTables(main); }, 200); });
  document.addEventListener('toggle', function (e) { if (e.target && e.target.open) fitTables(e.target); }, true);
  // ---- volume
  var vol = document.getElementById('volRange');
  if (vol && window.MT && MT.audio) {
    try { var sv = localStorage.getItem('mt-volume'); if (sv !== null) { vol.value = sv; MT.audio.setVolume(parseFloat(sv)); } } catch (e) { }
    vol.addEventListener('input', function () { MT.audio.setVolume(parseFloat(vol.value)); try { localStorage.setItem('mt-volume', vol.value); } catch (e) { } });
  }
  var stopBtn = document.getElementById('stopAll');
  if (stopBtn && window.MT) stopBtn.addEventListener('click', function () { MT.stopAll(); });
  // ---- keyboard: [ and ] = previous / next chapter (ignored while typing)
  document.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    var a = null;
    if (e.key === '[') a = document.querySelector('a[rel="prev"]');
    if (e.key === ']') a = document.querySelector('a[rel="next"]');
    if (a) location.href = a.href;
  });
  // ---- reading mark (shown as ✓ in the TOC / cover)
  try {
    var page = location.pathname.split('/').pop() || 'index.html';
    if (chap) {
      var marked = false;
      window.addEventListener('scroll', function () {
        if (marked) return;
        var doc = document.documentElement;
        if (doc.scrollTop + doc.clientHeight > doc.scrollHeight * 0.85) { marked = true; localStorage.setItem('mt-read:' + page, '1'); }
      }, { passive: true });
    }
    document.querySelectorAll('[data-page]').forEach(function (el) {
      var p = el.getAttribute('data-page');
      if (localStorage.getItem('mt-read:' + p)) { var s = el.querySelector('.rd, .st'); if (s) s.textContent = '✓ 已读'; }
    });
  } catch (e) { }
})();
