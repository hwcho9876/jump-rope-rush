// 결과 화면(점수·등급·통계·팁·이름 입력·오늘 랭킹) + 타이틀 랭킹 공용 렌더.
(function (JR) {
  'use strict';

  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function num(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  JR.formatScore = num;

  // ol에 랭킹 그리기. highlightId 행은 강조, 빈 자리는 '-'로 채움
  JR.renderRanking = function (ol, list, size, highlightId) {
    let h = '';
    for (let i = 0; i < size; i++) {
      const r = list[i];
      if (r) {
        h += '<li class="' + (r.id === highlightId ? 'me' : '') + '"><span class="rk">' + (i + 1) + '</span>' +
          '<span class="nm">' + esc(r.name) + '</span><span class="sc">' + num(r.score) + '</span></li>';
      } else {
        h += '<li class="empty"><span class="rk">' + (i + 1) + '</span><span class="nm">-</span><span class="sc"></span></li>';
      }
    }
    ol.innerHTML = h;
  };

  JR.ResultScreen = class ResultScreen {
    constructor(root, cfg) {
      this.root = root;
      this.cfg = cfg;
      const q = (k) => root.querySelector('[data-r=' + k + ']');
      this.el = {
        score: q('score'), grade: q('grade'), newbest: q('newbest'), rank: q('rank'),
        stats: q('stats'), parts: q('parts'), tip: q('tip'), tipText: q('tiptext'),
        namebox: q('namebox'), name: q('name'), ranking: q('ranking')
      };
    }

    // d = {result, t, level, stats, reason, newBest, rank, list, id}
    show(d) {
      const r = d.result, el = this.el;
      el.score.textContent = num(r.score);
      el.grade.textContent = r.grade.name;
      el.grade.style.setProperty('--c', r.grade.color);
      el.newbest.classList.toggle('hidden', !d.newBest);
      el.rank.classList.toggle('hidden', !d.rank);
      el.rank.textContent = d.rank ? '오늘 ' + d.rank + '위' : '';

      const s = d.stats;
      el.stats.innerHTML = [
        ['생존', JR.formatTime(d.t)], ['LEVEL', d.level], ['성공', s.clears],
        ['최대 콤보', r.maxCombo], ['NEAR', s.near]
      ].map((x) => '<div><small>' + x[0] + '</small><b>' + esc(x[1]) + '</b></div>').join('');
      el.parts.textContent = '줄 ' + num(r.parts.rope) + '  +  보너스 ' + num(r.parts.bonus) + '  +  생존 ' + num(r.parts.survival);

      const tip = d.reason && JR.TEXTS.tips[d.reason];
      el.tip.classList.toggle('hidden', !tip);
      el.tipText.textContent = tip || '';

      el.namebox.classList.toggle('hidden', !d.rank);
      this.setName('');
      this.list = d.list;
      this.id = d.id;
      this.renderRanking();
    }

    setName(name) {
      const n = this.cfg.records.nameLength;
      let h = '';
      for (let i = 0; i < n; i++) {
        const ch = name[i];
        h += '<span class="' + (ch ? 'ch' : (i === name.length ? 'ch cur' : 'ch empty')) + '">' + (ch ? esc(ch) : '_') + '</span>';
      }
      this.el.name.innerHTML = h;
    }

    renderRanking(list) {
      if (list) this.list = list;
      JR.renderRanking(this.el.ranking, this.list || [], this.cfg.records.rankSize, this.id);
    }
  };
})(window.JR);
