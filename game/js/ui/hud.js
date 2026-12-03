// HUD, 레벨 배너, 시작 시 방해 요소 안내. 값이 바뀔 때만 DOM 갱신.
(function (JR) {
  'use strict';

  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  JR.formatTime = function (sec) {
    const s = Math.floor(sec);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };

  JR.Hud = class Hud {
    constructor(root, cfg) {
      this.root = root;
      this.cfg = cfg;
      const q = (k) => root.querySelector('[data-hud=' + k + ']');
      this.el = {
        level: q('level'), hearts: q('hearts'), chips: q('chips'),
        score: q('score'), combo: q('combo'), comboBox: q('combobox'), mult: q('mult'), best: q('best'),
        fill: q('fill'), bestBox: q('bestbox')
      };
      this.lastFill = -1;
    }

    // best = 이번 손님의 최고 점수(새 손님이면 0)
    bind(sim, best) {
      this.lastFill = -1;
      best = best || 0;
      let bestShown = false;
      this.el.best.textContent = best > 0 ? JR.formatScore(best) : '-';

      // 하트
      let h = '';
      for (let i = 0; i < sim.cfg.game.hp; i++) h += '<i class="heart"></i>';
      this.el.hearts.innerHTML = h;
      this.hearts = this.el.hearts.children;

      // 이번 판 방해 요소 칩(등장 전엔 흐리게)
      const unlock = sim.cfg.game.unlockLevels;
      this.el.chips.innerHTML = sim.pickDefs().map((d, i) =>
        '<span class="chip" style="--c:' + d.color + '"><b>Lv' + unlock[i] + '</b>' + esc(d.name) + '</span>'
      ).join('');
      this.chips = this.el.chips.children;

      const hearts = () => {
        for (let i = 0; i < this.hearts.length; i++) this.hearts[i].classList.toggle('lost', i >= sim.hp);
      };
      let prevCombo = 0;
      const score = (e) => {
        this.el.score.textContent = JR.formatScore(e.score);
        if (e.combo !== prevCombo) {
          this.el.combo.textContent = e.combo;
          if (e.combo > prevCombo) { // 콤보 숫자 톡 튀기
            const c = this.el.combo;
            c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
          }
          prevCombo = e.combo;
        }
        this.el.mult.textContent = '×' + e.mult;
        this.el.comboBox.classList.toggle('hot', e.mult > 1);
        if (best > 0 && e.score > best) {
          this.el.best.textContent = JR.formatScore(e.score);
          if (!bestShown) { bestShown = true; this.el.bestBox.classList.add('beat'); }
        }
      };
      this.el.bestBox.classList.remove('beat');
      sim.bus.on('scoreChange', score);
      sim.bus.on('hit', () => {
        hearts();
        this.root.classList.remove('shake'); void this.root.offsetWidth; this.root.classList.add('shake');
      });
      sim.bus.on('levelUp', (e) => {
        this.el.level.textContent = e.level;
        for (let i = 0; i < this.chips.length; i++) {
          this.chips[i].classList.toggle('on', e.level >= unlock[i]);
        }
      });
      this.el.level.textContent = '1';
      hearts();
      score({ score: sim.score.score, combo: sim.score.combo, mult: sim.score.mult });
      this.update(sim);
    }

    // 매 프레임 호출. 다음 레벨까지 진행률만 갱신
    update(sim) {
      const f = Math.round(1000 * sim.difficulty.levelProgress(sim.t)) / 1000;
      if (f !== this.lastFill) {
        this.lastFill = f;
        this.el.fill.style.transform = 'scaleX(' + f + ')';
      }
    }

    show(on) { this.root.classList.toggle('hidden', !on); }
  };

  // 레벨 업 안내: 새 방해 요소면 이름 + 설명, 아니면 SPEED UP
  JR.LevelBanner = class LevelBanner {
    constructor(root, cfg) {
      this.root = root;
      this.no = root.querySelector('.no');
      this.name = root.querySelector('.name');
      this.desc = root.querySelector('.desc');
      root.style.animationDuration = cfg.game.bannerTime + 's';
      this.cfg = cfg;
    }
    bind(sim) {
      this.hide();
      sim.bus.on('levelUp', (e) => { if (e.level > 1) this.show(e); });
    }
    show(e) {
      const r = this.root;
      if (e.unlock) {
        this.no.textContent = 'LEVEL ' + e.level + ' · 새 방해 요소';
        this.name.textContent = e.unlock.name;
        this.desc.textContent = e.unlock.desc;
        r.style.setProperty('--c', e.unlock.color);
      } else if (e.level === this.cfg.game.overtimeLevel) {
        this.no.textContent = 'LEVEL ' + e.level;
        this.name.textContent = 'OVERTIME!';
        this.desc.textContent = '이제 쉴 틈 없이 몰아친다!';
        r.style.setProperty('--c', '#ff4d6d');
      } else {
        this.no.textContent = 'LEVEL ' + e.level;
        this.name.textContent = 'SPEED UP!';
        this.desc.textContent = '더 빠르게, 더 많이!';
        r.style.setProperty('--c', '#ffd93d');
      }
      r.classList.remove('show');
      void r.offsetWidth;
      r.classList.add('show');
    }
    hide() { this.root.classList.remove('show'); }
  };

  // 시작 직후: 이번 판에 뽑힌 방해 요소 3개 카드
  JR.PicksIntro = class PicksIntro {
    constructor(root, cfg) {
      this.root = root;
      this.cfg = cfg;
      this.cards = root.querySelector('.cards');
      root.style.animationDuration = cfg.game.picksTime + 's';
    }
    show(sim) {
      const unlock = this.cfg.game.unlockLevels;
      this.cards.innerHTML = sim.pickDefs().map((d, i) =>
        '<div class="card" style="--c:' + d.color + '"><small>LEVEL ' + unlock[i] + '</small><b>' + esc(d.name) + '</b><span>' + esc(d.desc) + '</span></div>'
      ).join('');
      const r = this.root;
      r.classList.remove('show');
      void r.offsetWidth;
      r.classList.add('show');
    }
    hide() { this.root.classList.remove('show'); }
  };
})(window.JR);
