// 낙하물: 바닥 그림자 경고 → 위에서 떨어짐. 좌우 이동으로 피한다(점프로는 못 피함).
// 시험 능력: 위치 판단. 적을 땐 머리 근처 1개, 강해지면 여러 개가 무작위 위치에.
(function (JR) {
  'use strict';

  class FallingSpawner {
    constructor(sim) {
      this.sim = sim;
      this.cfg = sim.cfg;
      this.validator = new JR.FeasibilityValidator(sim.cfg);
      this.nextAt = null;
      this.volleys = 0;
      this.seq = 0;
    }

    // 낙하물 아래쪽 y(시각 t)
    static bottomY(cfg, obj, t) {
      const f = cfg.obstacles.falling, gy = cfg.view.groundY;
      if (t <= obj.dropStart) return f.startY;
      const s = Math.min(1, (t - obj.dropStart) / (obj.impact - obj.dropStart));
      return f.startY + (gy - f.startY) * s * s;
    }

    update(t) {
      const sim = this.sim, d = sim.difficulty, f = this.cfg.obstacles.falling, pc = this.cfg.player;
      if (!d.isActive('falling', t)) return;
      if (this.nextAt === null) this.nextAt = d.unlockTime('falling') + this.cfg.game.levelGrace;
      if (t < this.nextAt || d.inGrace(t)) return;

      const I = this.volleys === 0 ? 0 : d.obstacleIntensity('falling', t);
      const warn = JR.lerp(f.warnStart, f.warnEnd, I);
      const fall = f.fallTime;
      let count = Math.min(f.countMax, 1 + Math.floor(I * f.countMax));
      const targeted = count === 1 && I < f.randomFrom;

      // 머리 높이까지 떨어지는 시각 = 이때까지 피해야 함
      const gy = this.cfg.view.groundY;
      const headFrac = Math.sqrt(Math.max(0, (gy - pc.height - f.startY) / (gy - f.startY)));
      const avail = warn + fall * headFrac;

      let xs = null;
      for (let tries = 0; tries < 24 && !xs; tries++) {
        const cand = [];
        if (targeted) {
          cand.push(JR.clamp(sim.player.x + (sim.rng.next() * 2 - 1) * f.targetJitter, pc.minX, pc.maxX));
        } else {
          for (let i = 0; i < count; i++) cand.push(pc.minX + sim.rng.next() * (pc.maxX - pc.minX));
        }
        if (this.validator.checkVolley(cand, sim.player.x, avail)) xs = cand;
        else if (tries % 6 === 5 && count > 1) count--; // 계속 안 되면 개수 줄임
      }
      if (xs) {
        xs.forEach((x) => {
          const obj = { id: ++this.seq, x: x, r: f.radius, warnStart: t, dropStart: t + warn, impact: t + warn + fall, hitAt: null };
          sim.falls.push(obj);
          sim.timeline.add({ t: obj.impact, from: obj.dropStart, type: 'fall', window: 0, fall: obj });
        });
        this.volleys++;
        sim.bus.emit('fallVolley', { t: t, count: xs.length, targeted: targeted, xs: xs });
      } else {
        sim.bus.emit('fallRejected', { t: t });
      }
      this.nextAt = t + JR.lerp(f.intervalStart, f.intervalEnd, I) * (0.85 + 0.3 * sim.rng.next());
    }
  }

  JR.FallingSpawner = FallingSpawner;
  JR.Obstacles.register({
    key: 'falling',
    kind: 'spatial',
    createSpawner(sim) { return new FallingSpawner(sim); }
  });
})(window.JR);
