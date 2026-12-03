// 연속 줄: "×N" 표시 1회전 → 같은 줄이 짧고 일정한 간격으로 N번 연속 → 쉬는 회전.
// 시험 능력: 빠른 연속 점프(일정한 연타). 다중 줄(불규칙 리듬)과 구분된다.
(function (JR) {
  'use strict';

  JR.Obstacles.register({
    key: 'consecutive',
    kind: 'beat',
    build(ctx) {
      const c = ctx.cfg.obstacles.consecutive;
      const n = Math.round(JR.lerp(c.countMin, c.countMax, ctx.I));
      const iv = Math.max(ctx.sepMin, JR.lerp(c.intervalStart, c.intervalEnd, ctx.I));
      const warnEnd = ctx.t0 + ctx.P;
      const main = [warnEnd];
      const marks = [{ from: ctx.t0, to: warnEnd, style: 'consecWarn', count: n }];
      let prev = warnEnd;
      for (let k = 1; k <= n; k++) {
        const t = warnEnd + iv * k;
        main.push(t);
        marks.push({ from: prev, to: t, style: 'consec', count: n - k + 1 });
        prev = t;
      }
      main.push(prev + ctx.P * c.restFactor); // 쉬는 회전
      return { start: ctx.t0, main: main, marks: marks, extras: [], interval: iv, count: n };
    }
  });
})(window.JR);
