// 빠른 줄: 1회전 동안 빨간 깜빡임 경고 → N회전 동안 빨간 줄로 빨라짐 → 원래 속도.
// 시험 능력: 템포 변화 적응(지속되는 속도 변화).
(function (JR) {
  'use strict';

  JR.Obstacles.register({
    key: 'speed',
    kind: 'beat',
    build(ctx) {
      const s = ctx.cfg.obstacles.speed;
      const rot = Math.round(JR.lerp(s.rotationsMin, s.rotationsMax, ctx.I));
      const Pf = Math.max(s.minPeriod, ctx.P * s.factor, ctx.sepMin);
      const warnEnd = ctx.t0 + ctx.P;
      const main = [warnEnd];
      for (let k = 1; k <= rot; k++) main.push(warnEnd + Pf * k);
      return {
        start: ctx.t0,
        main: main,
        marks: [
          { from: ctx.t0, to: warnEnd, style: 'speedWarn' },
          { from: warnEnd, to: main[main.length - 1], style: 'speed' }
        ],
        extras: []
      };
    }
  });
})(window.JR);
