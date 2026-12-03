// 피격 원인 분류 → 결과 화면 팁(JR.TEXTS.tips[원인]). 판정에는 관여하지 않음.
// 원인: falling | multi | fake | speed | consec | early | late | noJump
(function (JR) {
  'use strict';

  JR.HIT_REASONS = ['noJump', 'early', 'late', 'falling', 'fake', 'multi', 'speed', 'consec'];
  // 지상 피격 직후 이 시간 안에 점프가 나오면 '안 뜀'이 아니라 '늦게 뜀'
  // (판정창이 통과 0.04초 전부터라 늦은 입력은 대부분 땅에서 맞는다)
  JR.LATE_PRESS = 0.2;

  JR.classifyHit = function (sim, e) {
    if (e.cause === 'falling') return 'falling';
    if (e.ropeId && e.ropeId !== 'main') return 'multi';
    if (e.t - sim.lastFooledT < 0.8) return 'fake';

    const m = sim.rope.markAt(e.t);
    if (m) {
      if (m.style === 'speed' || m.style === 'speedWarn') return 'speed';
      if (m.style === 'consec' || m.style === 'consecWarn') return 'consec';
    }

    const p = sim.player, air = sim.cfg.player.airTime;
    if (p.isAirborne(e.t)) return e.t - p.jumpStart < air / 2 ? 'late' : 'early';
    if (e.t - p.lastLandT < 0.35) return 'early';
    return 'noJump';
  };

  // 가장 자주 맞은 원인(같으면 최근 것) → 결과 화면 팁
  JR.mainReason = function (reasons) {
    if (!reasons || !reasons.length) return null;
    const cnt = {};
    let best = null, bestN = 0;
    for (let i = 0; i < reasons.length; i++) {
      const r = reasons[i];
      cnt[r] = (cnt[r] || 0) + 1;
      if (cnt[r] >= bestN) { best = r; bestN = cnt[r]; }
    }
    return best;
  };
})(window.JR);
