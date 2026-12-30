/* 《零基础钢琴弹奏》 pn-* runtime core: component registry + placeholders + static helpers.
 * Real implementations register themselves with PN.register('.pn-xxx', initFn); anything not implemented yet
 * shows a placeholder box listing its parameters (so writers can see where their tools are). */
(function () {
  'use strict';
  var PN = window.PN = window.PN || {};
  PN.impl = PN.impl || {};
  PN.errors = PN.errors || [];
  PN.register = function (sel, fn) { PN.impl[sel] = fn; };
  var NAMES = {
    'pn-metro': '节拍器', 'pn-rec': '录音分析器', 'pn-test': '页面测验', 'pn-ear': '听辨练习', 'pn-dict': '听写',
    'pn-band': '陪练乐队', 'pn-pitch': '音准检测', 'pn-player': '扒歌播放器', 'pn-sight': '视奏生成器', 'pn-rcards': '节奏卡',
    'pn-chart': '和弦谱', 'pn-calib': '延迟校准', 'pn-midicheck': 'MIDI 自检', 'pn-stretch': '张手计时'
  };
  function args(el) {
    var out = [];
    for (var i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      if (a.name.indexOf('data-') === 0) out.push(a.name.slice(5) + '=' + a.value);
    }
    return out.join('  ');
  }
  function placeholder(el, cls) {
    if (el.getAttribute('data-pn-init')) return;
    el.setAttribute('data-pn-init', 'ph');
    var box = document.createElement('div');
    box.className = 'pn-ph';
    box.innerHTML = '<div class="ph-name">交互工具 · ' + (NAMES[cls] || cls) + '（引擎施工中，正式版会在这里出现可操作的工具）</div>' +
      '<div class="ph-args">' + args(el).replace(/</g, '&lt;') + '</div>';
    if (cls === 'pn-chart') { el.appendChild(box); return; }
    el.appendChild(box);
  }
  function selfcheck(root) {
    (root || document).querySelectorAll('ul.pn-selfcheck').forEach(function (ul) {
      var key = 'pn-check:' + location.pathname.split('/').pop() + ':' + (ul.id || '');
      var st = {};
      try { st = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { st = {}; }
      ul.querySelectorAll('li').forEach(function (li, i) {
        if (st[i]) li.classList.add('done');
        li.addEventListener('click', function () {
          li.classList.toggle('done'); st[i] = li.classList.contains('done');
          try { localStorage.setItem(key, JSON.stringify(st)); } catch (e) { }
        });
      });
    });
  }
  PN.initAll = function (root) {
    root = root || document;
    var all = Object.keys(NAMES);
    Object.keys(PN.impl).forEach(function (sel) { var c = sel.replace(/^\./, ''); if (all.indexOf(c) < 0) all.push(c); });
    all.forEach(function (cls) {
      root.querySelectorAll('.' + cls).forEach(function (el) {
        var fn = PN.impl['.' + cls];
        if (fn) {
          if (el.getAttribute('data-pn-init')) return;
          el.setAttribute('data-pn-init', '1');
          try { fn(el); } catch (err) { PN.errors.push(cls + ': ' + err); if (window.MT && MT.widgetErrors) MT.widgetErrors.push(cls + ': ' + err); }
        } else placeholder(el, cls);
      });
    });
    selfcheck(root);
  };
  document.addEventListener('DOMContentLoaded', function () { PN.initAll(document); });
})();
