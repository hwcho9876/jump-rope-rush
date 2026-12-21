// 다중 줄: 두 줄이 교대로 오지만 매 쌍의 파란 줄 통과 위상을 무작위로 바꾼다.
// 가능한 경우 합친 평균 박자는 기본 주기의 절반. 불가능하면 체공 시간+지상 여유를 우선한다.
(function (JR) {
  'use strict';

  JR.Obstacles.register({
    key: 'multi',
    kind: 'beat',
    build(ctx) {
      const m = ctx.cfg.obstacles.multi;
      const maxGap = ctx.P * m.maxGapRatio;
      const beat = Math.max(ctx.P / 2, ctx.sepMin + m.gapReserve);
      // 앞·뒤 점프 모두 물리 하한 이상이고 기본 주기보다 짧아야 한다.
      const jitter = Math.min(JR.lerp(m.jitterStart, m.jitterEnd, ctx.I),
        beat - ctx.sepMin, maxGap - beat);
      if (!(jitter > 0)) return null;
      const n = Math.round(JR.lerp(m.countMin, m.countMax, ctx.I));
      const main = [], b = [];
      for (let k = 1; k <= n; k++) {
        // 매 회전마다 부호와 크기를 새로 추첨(시드 난수라 재현 가능).
        // 0에 가까운 편차를 제외해 항상 눈에 띄는 엇박을 만든다.
        const shift = (ctx.rng.next() < 0.5 ? -1 : 1) * jitter * (0.45 + 0.55 * ctx.rng.next());
        b.push(ctx.t0 + beat * (2 * k - 1) + shift);
        main.push(ctx.t0 + beat * 2 * k);
      }
      const startTime = ctx.t0;
      const endTime = main[main.length - 1];
      const cont = !!(ctx.prev && ctx.prev.key === 'multi' && Math.abs(ctx.prev.end - ctx.t0) < 1e-9);
      const preview = cont ? 0 : m.previewTime;
      return {
        start: startTime - preview,
        main: main,
        marks: [],
        beat: beat,
        count: n,
        continues: cont,
        extras: [{
          style: 'multi', solid: true,
          startTime: startTime,
          visibleFrom: startTime - preview,
          visibleTo: endTime,
          endTime: endTime, // 마지막 파란 줄 통과 후 이 시각에 머리 위로 복귀
          fadeIn: !cont,
          passes: b
        }]
      };
    }
  });
})(window.JR);
