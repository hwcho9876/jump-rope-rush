// 사람 흉내 봇(밸런싱 전용, 배포에 안 들어감). 사람에게 보이는 정보만 쓴다.
// 사람의 실수 모델:
//   - 점프 타이밍 오차 ~ N(0, sigma). 템포가 바뀌는 박자·빠른 줄·연속 줄·파란 줄에서는 오차가 커짐
//   - 가끔 집중력 저하로 아예 안 뜀(lapse)
//   - 가짜 줄에 일정 확률로 속음(한 번 속으면 확률 줄어듦)
//   - 낙하물: 그림자가 보이고 반응 시간 뒤에야 피하기 시작, 피하는 위치에도 오차
(function (JR) {
  'use strict';

  // 실력별 모델 값(추정치. 부스 실측으로 보정 예정)
  JR.HUMAN_PROFILES = {
    novice:  { name: '처음 하는 사람', sigma: 0.105, lapse: 0.006, tempo: 1.7, other: 1.3, fool: 0.6, react: 0.45, posErr: 28, learn: 0.10, floor: 0.6 },
    average: { name: '보통',          sigma: 0.075, lapse: 0.003, tempo: 1.5, other: 1.2, fool: 0.35, react: 0.35, posErr: 18, learn: 0.06, floor: 0.7 },
    expert:  { name: '잘하는 사람',    sigma: 0.052, lapse: 0.001, tempo: 1.3, other: 1.1, fool: 0.12, react: 0.28, posErr: 10, learn: 0.03, floor: 0.8 }
  };

  JR.HumanBot = class HumanBot {
    // runIndex: 같은 손님의 몇 번째 판인지(0부터) → 판이 거듭될수록 오차 감소(학습)
    constructor(sim, prof, seed, runIndex) {
      this.sim = sim;
      this.p = prof;
      this.rng = new JR.Rng((seed >>> 0) ^ 0x9e3779b9);
      const k = Math.max(prof.floor, Math.pow(1 - prof.learn, runIndex || 0));
      this.sigma = prof.sigma * k;
      this.fool = prof.fool * k;
      this.plan = null;          // {beat, jumpAt}
      this.lastTarget = -Infinity;
      this.prevBeat = null;
      this.prevGap = null;
      this.tempoLeft = 0;        // 템포 변화 뒤 오차 큰 박자 수
      this.goal = null;          // 낙하물 피할 목표 x
    }

    gauss() {
      const u = Math.max(1e-9, this.rng.next()), v = this.rng.next();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }

    nextBeat() {
      const s = this.sim, ev = s.timeline.events;
      for (let i = s.timeline.head; i < ev.length; i++) {
        const e = ev[i];
        if (e.type !== 'ropePass' || e.resolved) continue;
        if (e.t > this.lastTarget + 1e-6) return e;
      }
      return null;
    }

    makePlan(e) {
      const s = this.sim, air = s.cfg.player.airTime, p = this.p;
      const beat = e.t;
      let mult = 1;
      if (this.prevBeat !== null) {
        const gap = beat - this.prevBeat;
        if (this.prevGap !== null && Math.abs(gap - this.prevGap) > 0.06) this.tempoLeft = 2;
        this.prevGap = gap;
      }
      this.prevBeat = beat;
      // 템포가 막 바뀐 박자 = 가장 어려움(×tempo). 빠른 템포가 유지되는 구간은 조금 어려움(×√tempo). 중복 곱 안 함
      const m = s.rope.markAt(beat - 1e-6);
      const fast = e.ropeId === 'main' && m && (m.style === 'speed' || m.style === 'consec');
      if (this.tempoLeft > 0) { mult *= p.tempo; this.tempoLeft--; }
      else if (fast) mult *= Math.sqrt(p.tempo);
      if (e.ropeId !== 'main') mult *= p.other;

      if (this.rng.next() < p.lapse) return { beat: beat, jumpAt: null };
      // 가짜 줄: 진짜 바로 앞 가짜에 속을 수 있음
      const ev = s.timeline.events;
      for (let i = s.timeline.head; i < ev.length; i++) {
        const f = ev[i];
        if (f.t > beat) break;
        if (f.type === 'fakePass' && !f.resolved && f.t > beat - 0.5) {
          if (this.rng.next() < this.fool) {
            this.fool *= 0.5; // 한 번 속으면 조심
            return { beat: beat, jumpAt: f.t - air / 2 + this.gauss() * this.sigma };
          }
        }
      }
      return { beat: beat, jumpAt: beat - air / 2 + this.gauss() * this.sigma * mult };
    }

    command() {
      const s = this.sim, pc = s.cfg.player, tNext = s.t + s.dt;
      let jump = false;

      if (!this.plan) {
        const e = this.nextBeat();
        if (e && e.t - tNext < pc.airTime / 2 + 0.45) this.plan = this.makePlan(e);
      }
      if (this.plan) {
        const pl = this.plan;
        if (pl.jumpAt !== null && tNext >= pl.jumpAt) jump = true;
        if (jump || tNext > pl.beat + 0.1) { this.lastTarget = pl.beat; this.plan = null; }
      }

      // 낙하물: 반응 시간이 지난 경고만 보고 피함
      let move = 0;
      const V = JR.FeasibilityValidator;
      const v = this.validator || (this.validator = new V(s.cfg));
      const danger = [];
      for (let i = 0; i < s.falls.length; i++) {
        const o = s.falls[i];
        if (o.warnStart + this.p.react <= s.t && o.impact >= s.t) danger.push(v.dangerOf(o.x));
      }
      if (danger.length) {
        const inside = danger.some((d) => s.player.x > d[0] - 4 && s.player.x < d[1] + 4);
        if (this.goal === null && inside) {
          const near = V.nearestSafe(V.safeSegments(danger, pc.minX, pc.maxX), s.player.x);
          if (near) this.goal = JR.clamp(near.x + this.gauss() * this.p.posErr, pc.minX, pc.maxX);
        }
      } else this.goal = null;
      if (this.goal !== null) {
        const dx = this.goal - s.player.x;
        if (Math.abs(dx) > 4) move = dx > 0 ? 1 : -1;
        else this.goal = null;
      }
      return { move: move, jump: jump };
    }
  };

  // 손님 한 명 = 부스 시간(slot초) 동안 반복 플레이. 판 사이 메뉴 시간 gap초
  JR.simulateVisitor = function (cfg, prof, seed, slot, gap) {
    const runs = [];
    let used = 0, i = 0;
    while (used < slot) {
      const sim = new JR.Simulation(cfg, { seed: (seed * 1000 + i) >>> 0 });
      const bot = new JR.HumanBot(sim, prof, seed * 7919 + i, i);
      const limit = 900;
      while (!sim.finished && sim.t < limit) sim.step(bot.command());
      if (!sim.finished) sim.result = sim.score.finalize(sim.t);
      runs.push({
        t: sim.t, level: sim.level, score: sim.result.score, picks: sim.picks.slice(),
        reasons: sim.hitReasons.slice(), killer: sim.lastHit ? sim.lastHit.reason : null,
        clears: sim.stats.clears, maxCombo: sim.result.maxCombo
      });
      used += sim.t + gap;
      i++;
    }
    return runs;
  };
})(window.JR);
