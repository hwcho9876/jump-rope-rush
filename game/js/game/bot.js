// 자동 플레이어: 테스트(회피 가능성 증명), 데모(?bot), 밸런싱 시뮬레이션용.
// 사람과 같은 정보만 사용: 앞으로 올 진짜 줄 통과(가짜는 무시), 경고가 시작된 낙하물.
(function (JR) {
  'use strict';

  JR.Bot = class Bot {
    // opts.offset(k) → k번째 박자에서 이상적 점프 시각과 어긋날 초
    // opts.wander → 낙하물이 없을 때 좌우로 돌아다님, opts.noDodge → 낙하물 회피 안 함
    constructor(sim, opts) {
      this.sim = sim;
      this.opts = opts || {};
      this.lastTarget = -Infinity;
      this.beat = 0;
    }

    // 아직 노리지 않은 다음 진짜 줄 통과 시각(겹친 줄은 한 번에)
    nextBeat() {
      const s = this.sim, ev = s.timeline.events;
      for (let i = s.timeline.head; i < ev.length; i++) {
        const e = ev[i];
        if (e.type !== 'ropePass' || e.resolved) continue;
        if (e.t > this.lastTarget + 1e-6) return e.t;
      }
      return null;
    }

    command() {
      const s = this.sim;
      const pc = s.cfg.player;
      const tNext = s.t + s.dt;

      let jump = false;
      const beat = this.nextBeat();
      if (beat !== null) {
        const off = this.opts.offset ? this.opts.offset(this.beat) : 0;
        if (tNext >= beat - pc.airTime / 2 + off) { jump = true; this.lastTarget = beat; this.beat++; }
      }

      let move = 0, target = null;
      if (!this.opts.noDodge) {
        const V = JR.FeasibilityValidator;
        const v = this.validator || (this.validator = new V(s.cfg));
        const danger = [];
        for (let i = 0; i < s.falls.length; i++) {
          const o = s.falls[i];
          if (o.warnStart <= s.t && o.impact >= s.t) danger.push(v.dangerOf(o.x));
        }
        if (danger.length) {
          const inside = danger.some((d) => s.player.x > d[0] && s.player.x < d[1]);
          if (inside) {
            const near = V.nearestSafe(V.safeSegments(danger, pc.minX, pc.maxX), s.player.x);
            if (near) target = near.x;
          } else target = s.player.x; // 안전하면 가만히
        }
      }
      if (target === null && this.opts.wander) {
        target = (pc.minX + pc.maxX) / 2 + (pc.maxX - pc.minX) * 0.45 * Math.sin(s.t * 0.7);
      }
      if (target !== null) {
        const dx = target - s.player.x;
        if (Math.abs(dx) > 4) move = dx > 0 ? 1 : -1;
      }
      return { move: move, jump: jump };
    }
  };
})(window.JR);
