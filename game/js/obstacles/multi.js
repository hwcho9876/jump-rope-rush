// 다중 줄: 노란 메인 줄과 파란 줄이 반 바퀴 차이로 번갈아 바닥을 지난다.
// 두 줄 모두 주기 2P로 천천히 돌고, 합친 박자는 지금 템포 P 그대로 → 점프 간격이 처음부터 끝까지 일정.
// 시험 능력: 번갈아 오는 두 줄 읽기(어느 줄이 다음인지). 연속 줄(빠른 연타·×N)과 템포로 구분된다.
//
//   메인 ... t0 ─────────── t0+2P ─────────── t0+4P ... (마지막 = t0+2P·n)
//   파랑          t0+P ─────────── t0+3P ─────────── ... (마지막 = t0+2P·n − P)
//   파란 줄은 t0 직전 머리 위에 나타나고, 마지막 통과 뒤 머리 위로 올라간 순간(= 메인 마지막 통과) 사라짐
(function (JR) {
  'use strict';

  JR.Obstacles.register({
    key: 'multi',
    kind: 'beat',
    build(ctx) {
      const m = ctx.cfg.obstacles.multi;
      const beat = Math.max(ctx.P, ctx.sepMin);  // 합친 박자 = 평소 템포
      const n = Math.round(JR.lerp(m.countMin, m.countMax, ctx.I)); // 파란 줄 통과 수
      const main = [], b = [];
      for (let k = 1; k <= n; k++) {
        b.push(ctx.t0 + beat * (2 * k - 1));
        main.push(ctx.t0 + beat * 2 * k);
      }
      const startTime = ctx.t0;  // 파란 줄이 머리 위에서 출발(메인은 바닥)
      // 바로 앞 청크도 다중 줄(쉬는 회전 0)이면: 이전 파란 줄이 머리 위에서 사라지는 그 순간·자리에서
      // 새 파란 줄이 이어 돈다 → 예고·페이드 없이 한 줄처럼 보임(두 줄 겹침 방지)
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
          visibleFrom: startTime - preview,  // 잠깐 머리 위에 떠서 예고
          visibleTo: b[b.length - 1] + beat, // 머리 위로 올라간 순간(메인 마지막 통과) 사라짐
          fadeIn: !cont,
          passes: b
        }]
      };
    }
  });
})(window.JR);
