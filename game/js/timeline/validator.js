// 회피 가능성 검증기. 생성된 패턴을 확정하기 전에 사람이 피할 수 있는지 확인한다.
//  - 박자(줄 통과): 연속된 필수 점프 시각은 "동시(한 번에 넘김)" 또는 "≥ sepMin(따로 두 번)"만 허용.
//    그 사이 애매한 간격은 거부(불합리 패턴 방지).
//  - 낙하물: 이동 범위 안에 안전 구역이 남고, 경고를 본 뒤 반응 시간을 빼고도 도착 가능해야 함.
(function (JR) {
  'use strict';

  const SAME = 1e-6;

  JR.FeasibilityValidator = class FeasibilityValidator {
    constructor(cfg) {
      this.cfg = cfg;
      this.sepMin = JR.FeasibilityValidator.sepMin(cfg);
    }

    // 착지 후 다시 뛸 수 있는 최소 박자 간격
    static sepMin(cfg) { return cfg.player.airTime + cfg.rope.minGroundTime; }

    // prev: 직전 필수 점프 시각(-Infinity 가능), times: 새 필수 점프 시각들
    checkBeats(prev, times) {
      const all = times.slice().sort((a, b) => a - b);
      let last = prev;
      for (let i = 0; i < all.length; i++) {
        const d = all[i] - last;
        if (d < -SAME) return false;
        if (d > SAME && d < this.sepMin - 1e-9) return false;
        last = all[i];
      }
      return true;
    }

    // 낙하물 위험 구간(플레이어 중심 x 기준) [lo, hi]
    dangerOf(x) {
      const f = this.cfg.obstacles.falling;
      const half = f.radius + this.cfg.player.width / 2 + f.safeMargin;
      return [x - half, x + half];
    }

    // 이동 범위 [minX, maxX]에서 위험 구간을 뺀 안전 구간 목록
    static safeSegments(intervals, minX, maxX) {
      const iv = intervals.slice().sort((a, b) => a[0] - b[0]);
      const out = [];
      let cur = minX;
      for (let i = 0; i < iv.length; i++) {
        if (iv[i][0] > cur) out.push([cur, Math.min(iv[i][0], maxX)]);
        cur = Math.max(cur, iv[i][1]);
        if (cur >= maxX) break;
      }
      if (cur < maxX) out.push([cur, maxX]);
      return out.filter((s) => s[1] - s[0] >= 4);
    }

    static nearestSafe(segs, x) {
      let best = null, bd = Infinity;
      for (let i = 0; i < segs.length; i++) {
        const p = JR.clamp(x, segs[i][0] + 2, segs[i][1] - 2);
        const d = Math.abs(p - x);
        if (d < bd) { bd = d; best = p; }
      }
      return best === null ? null : { x: best, dist: bd };
    }

    // xs: 동시에 떨어지는 낙하물 x들, availTime: 경고 시작 ~ 머리 높이 도달까지
    checkVolley(xs, playerX, availTime) {
      const pc = this.cfg.player, f = this.cfg.obstacles.falling;
      const segs = JR.FeasibilityValidator.safeSegments(xs.map((x) => this.dangerOf(x)), pc.minX, pc.maxX);
      const near = JR.FeasibilityValidator.nearestSafe(segs, playerX);
      if (!near) return false;
      return near.dist <= pc.moveSpeed * Math.max(0, availTime - f.reaction);
    }
  };
})(window.JR);
