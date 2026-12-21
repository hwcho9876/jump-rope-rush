// 패턴 플래너: 메인 줄 통과 시각을 미리(lookahead) 만들고, 사이사이 방해 요소 청크를 끼운다.
// 청크는 장애물 모듈이 만들고(생성), 검증기가 통과시켜야 확정(적용)된다. 판정은 CollisionSystem.
//
// 청크 형식(모듈 build 반환값):
//   main:   [t]                         메인 줄 통과 시각(오름차순)
//   marks:  [{from,to,style,count}]     메인 줄 표시 스타일 구간
//   extras: [{style, solid, startTime, visibleFrom, visibleTo, passes:[t]}]  추가 줄
(function (JR) {
  'use strict';

  JR.PatternPlanner = class PatternPlanner {
    constructor(sim) {
      this.sim = sim;
      this.cfg = sim.cfg;
      this.rc = sim.cfg.rope;
      this.validator = new JR.FeasibilityValidator(sim.cfg);
      this.lastMain = null;
      this.count = 0;              // 메인 줄 통과 수
      this.lastRequired = -Infinity;
      this.sinceObstacle = 0;
      this.nextGap = this.cfg.obstacles.normalGap.max;
      this.seen = {};
      this.extraSeq = 0;
      this.lastChunk = null;       // {key, end, ropes} 직전 방해 요소 청크
      this.stats = { chunks: {}, rejected: 0 };
    }

    fill(t) {
      const horizon = t + this.rc.lookahead;
      while (this.lastMain === null || this.lastMain <= horizon) this.planNext();
    }

    planNext() {
      const rc = this.rc, w = rc.warmupPeriods;
      if (this.lastMain === null) { this.addMain(rc.firstPassDelay); return; }
      if (this.count <= w.length) { this.addMain(this.lastMain + w[this.count - 1]); return; }

      const t0 = this.lastMain;
      const d = this.sim.difficulty;
      const P = d.ropePeriodAt(t0);

      // 레벨 업 직후 보호 구간과 실제 장애물 예고 시각을 각각 검사한다.
      const clear = !d.inGrace(t0);
      if (this.sinceObstacle >= this.nextGap && clear) {
        const key = this.choose(t0);
        if (key) {
          const mod = JR.Obstacles.get(key);
          const I = this.seen[key] ? d.obstacleIntensity(key, t0) : 0; // 첫 등장은 항상 쉬운 패턴
          // 쉬는 회전 없이 이어지면 직전 청크 정보를 넘김(다중 줄 이어 돌기용)
          const prev = this.sinceObstacle === 0 ? this.lastChunk : null;
          const chunk = mod.build({ t0: t0, P: P, I: I, rng: this.sim.rng, cfg: this.cfg, sepMin: this.validator.sepMin, prev: prev });
          if (chunk) {
            const start = chunk.start !== undefined ? chunk.start : chunk.main[0];
            // 예고가 실제로 보이기 시작하는 시각에도 레벨 보호 구간을 지킨다.
            if (!d.inGrace(start) && start >= d.unlockTime(key) + this.cfg.game.levelGrace - 1e-9) {
              if (this.validator.checkBeats(this.lastRequired, this.requiredOf(chunk))) {
                this.apply(key, chunk);
                return;
              }
              this.stats.rejected++;
            }
          } else this.stats.rejected++;
        }
      }
      this.addMain(Math.max(t0 + P, this.lastRequired + this.validator.sepMin));
      this.sinceObstacle++;
    }

    // 활성 박자형 방해 요소 중 하나. 아직 안 나온 것이 있으면 그것부터(소개)
    choose(t) {
      const active = this.sim.difficulty.activeObstacles(t).filter((k) => {
        const m = JR.Obstacles.get(k);
        return m && m.kind === 'beat';
      });
      if (!active.length) return null;
      for (let i = 0; i < active.length; i++) if (!this.seen[active[i]]) return active[i];
      return active[Math.floor(this.sim.rng.next() * active.length)];
    }

    requiredOf(chunk) {
      const req = chunk.main.slice();
      (chunk.extras || []).forEach((x) => { if (x.solid) req.push.apply(req, x.passes); });
      return req;
    }

    addMain(t) {
      this.sim.rope.addPass(t);
      this.sim.timeline.add({ t: t, type: 'ropePass', ropeId: 'main', window: this.rc.judgeWindow, index: this.count });
      this.lastMain = t;
      this.count++;
      if (t > this.lastRequired) this.lastRequired = t;
    }

    apply(key, chunk) {
      const sim = this.sim, rc = this.rc;
      // 이어 도는 청크면 이전 추가 줄은 사라질 때 페이드하지 않음(끊김 없이 바통 터치)
      if (chunk.continues && this.lastChunk) this.lastChunk.ropes.forEach((r) => { r.fadeOut = false; });
      chunk.main.forEach((t) => this.addMain(t));
      (chunk.marks || []).forEach((m) => sim.rope.addMark(m));
      const ropes = [];
      (chunk.extras || []).forEach((x) => {
        const id = key + '#' + (++this.extraSeq);
        const rope = new JR.Rope(id, {
          startTime: x.startTime, endTime: x.endTime, style: x.style, solid: x.solid,
          visibleFrom: x.visibleFrom, visibleTo: x.visibleTo, fadeIn: x.fadeIn
        });
        ropes.push(rope);
        sim.addExtraRope(rope);
        x.passes.forEach((t) => {
          rope.addPass(t);
          sim.timeline.add(x.solid
            ? { t: t, type: 'ropePass', ropeId: id, window: rc.judgeWindow, index: -1 }
            : { t: t, type: 'fakePass', ropeId: id, window: 0 });
          if (x.solid && t > this.lastRequired) this.lastRequired = t;
        });
      });
      this.lastChunk = { key: key, end: this.lastMain, ropes: ropes };
      this.seen[key] = true;
      this.stats.chunks[key] = (this.stats.chunks[key] || 0) + 1;
      this.sinceObstacle = 0;
      const ng = this.cfg.obstacles.normalGap;
      let I = 0;
      sim.difficulty.activeObstacles(this.lastMain).forEach((k) => { I = Math.max(I, sim.difficulty.obstacleIntensity(k, this.lastMain)); });
      this.nextGap = sim.difficulty.isOvertime(this.lastMain)
        ? Math.floor(sim.rng.next() * 2)  // OVERTIME: 쉬는 회전 0~1번
        : Math.round(JR.lerp(ng.max, ng.min, I)) + Math.floor(sim.rng.next() * 2);
      sim.bus.emit('obstaclePlanned', { key: key, from: chunk.start !== undefined ? chunk.start : chunk.main[0], to: this.lastMain });
    }
  };
})(window.JR);
