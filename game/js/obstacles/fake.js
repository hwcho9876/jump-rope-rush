// 가짜 줄: 진짜 줄보다 lead초 먼저 지나가는 반투명 점선 줄. 충돌 없음.
// 시험 능력: 참기. 가짜에 맞춰 뛰면 착지하는 순간 진짜 줄이 와서 맞는다.
(function (JR) {
  'use strict';

  JR.Obstacles.register({
    key: 'fake',
    kind: 'beat',
    build(ctx) {
      const f = ctx.cfg.obstacles.fake;
      const n = 1 + Math.round(ctx.I * (f.countMax - 1));
      const main = [], extras = [];
      for (let k = 1; k <= n; k++) {
        const real = ctx.t0 + ctx.P * k;
        const ft = real - f.lead;
        const half = ctx.P / 2;
        main.push(real);
        extras.push({
          style: 'fake', solid: false,
          startTime: ft - half, visibleFrom: ft - half, visibleTo: ft + half,
          passes: [ft]
        });
      }
      return { start: extras[0].visibleFrom, main: main, marks: [], extras: extras };
    }
  });
})(window.JR);
