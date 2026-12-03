// 점수·콤보. Simulation 이벤트(bus)만 듣는다 → 판정 코드와 분리.
// 줄 성공 = pass × 배율(콤보 comboStep마다 +multStep, 최대 maxMult). 피격 시 콤보 0.
(function (JR) {
  'use strict';

  JR.gradeFor = function (cfg, score) {
    const g = cfg.score.grades;
    for (let i = 0; i < g.length; i++) if (score >= g[i].min) return g[i];
    return g[g.length - 1];
  };

  JR.comboMult = function (sc, combo) {
    return Math.min(sc.maxMult, 1 + Math.floor(combo / sc.comboStep) * sc.multStep);
  };

  JR.ScoreSystem = class ScoreSystem {
    constructor(sim) {
      this.sim = sim;
      this.sc = sim.cfg.score;
      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.parts = { rope: 0, bonus: 0, survival: 0 };
      this.bursts = 0;
      this.burstBroken = true; // 연속 줄 안내(×N) 회전을 넘으면 false로 시작
      this.result = null;

      const bus = sim.bus;
      bus.on('ropeClear', (e) => this.onClear(e));
      bus.on('hit', () => this.onHit());
      // 한 번에 떨어진 여러 개를 피하면 점수는 개수만큼, 팝업은 한 번
      this.lastDodgeT = -1;
      bus.on('fallDodged', (e) => {
        if (Math.abs(e.t - this.lastDodgeT) < 1e-6) this.add(this.sc.dodge, 'bonus');
        else this.bonus(this.sc.dodge, 'DODGE!', 'dodge', e.t);
        this.lastDodgeT = e.t;
      });
      bus.on('fakePass', (e) => { if (!e.fooled) this.bonus(this.sc.read, 'READ!', 'read', e.t); });
    }

    get mult() { return JR.comboMult(this.sc, this.combo); }

    add(n, kind) {
      this.score += n;
      this.parts[kind] += n;
      this.sim.bus.emit('scoreChange', { score: this.score, combo: this.combo, mult: this.mult, gain: n });
    }

    pop(text, kind, t) { this.sim.bus.emit('scorePop', { text: text, kind: kind, t: t }); }

    bonus(n, text, kind, t) {
      this.add(n, 'bonus');
      this.pop(text, kind, t);
    }

    onClear(e) {
      const sc = this.sc;
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.add(Math.round(sc.pass * this.mult), 'rope');
      if (this.combo % sc.comboStep === 0) this.pop(this.combo + ' COMBO!', 'combo', e.t);
      if (e.near) this.bonus(sc.near, 'NEAR!', 'near', e.t);

      // 연속 줄: 안내 회전 통과 → 시작, 마지막(count 1)까지 안 맞으면 보너스
      if (e.ropeId === 'main') {
        const m = this.sim.rope.markAt(e.t - 1e-6);
        if (m && m.style === 'consecWarn') this.burstBroken = false;
        else if (m && m.style === 'consec' && m.count === 1 && !this.burstBroken) {
          this.burstBroken = true;
          this.bursts++;
          this.bonus(sc.burst, 'PERFECT!', 'burst', e.t);
        }
      }
    }

    onHit() {
      this.combo = 0;
      this.burstBroken = true;
      this.sim.bus.emit('scoreChange', { score: this.score, combo: 0, mult: this.mult, gain: 0 });
    }

    // 게임 오버: 생존 보너스 더하고 결과 확정
    finalize(t) {
      if (this.result) return this.result;
      const survival = Math.floor(t) * this.sc.survivalPerSec;
      this.score += survival;
      this.parts.survival = survival;
      this.result = {
        score: this.score,
        parts: { rope: this.parts.rope, bonus: this.parts.bonus, survival: survival },
        maxCombo: this.maxCombo,
        bursts: this.bursts,
        grade: JR.gradeFor(this.sim.cfg, this.score)
      };
      return this.result;
    }
  };
})(window.JR);
