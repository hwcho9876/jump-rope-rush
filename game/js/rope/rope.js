// 줄: 형태(RopeGeometry)와 회전(Rope). 통과 시각은 PatternPlanner가 넣는다.
// 렌더러와 충돌 판정이 같은 RopeGeometry를 써서 보이는 위치 = 판정 위치.
(function (JR) {
  'use strict';

  const TAU = Math.PI * 2;

  // 줄 모양: 양 손잡이를 잇는 2차 베지어. 측면에서 본 회전은 가운데 처짐 = swing*cos(θ).
  // θ = 0 → 줄이 바닥(발밑) 통과, θ = π → 머리 위.
  JR.RopeGeometry = {
    shape(rc, x) {
      const u = (x - rc.leftHandX) / (rc.rightHandX - rc.leftHandX);
      if (u <= 0 || u >= 1) return 0;
      return 4 * u * (1 - u);
    },
    yAt(rc, x, theta) {
      return rc.handY + rc.swing * Math.cos(theta) * this.shape(rc, x);
    },
    // 베지어 제어점 y (렌더러용). 곡선 y(u) = handY + 4*swing*cosθ*u(1-u)와 동일.
    controlY(rc, theta) {
      return rc.handY + 2 * rc.swing * Math.cos(theta);
    },
    // 구간 [x0,x1]에서 줄이 가장 높은 곳(y 최소). 아래쪽 반회전(cosθ>0)에서는 양 끝 중 하나.
    topYOver(rc, x0, x1, theta) {
      return Math.min(this.yAt(rc, x0, theta), this.yAt(rc, x1, theta));
    }
  };

  // opts: startTime(이 시각에 머리 위), style('normal'|'multi'|'fake'), solid(충돌 여부),
  //       visibleFrom/visibleTo(추가 줄이 보이는 구간)
  JR.Rope = class Rope {
    constructor(id, opts) {
      opts = opts || {};
      this.id = id;
      this.passes = [];     // 발밑 통과 시각(오름차순)
      this.startTime = opts.startTime || 0;
      this.endTime = opts.endTime; // 지정된 추가 줄은 이 시각에 머리 위로 복귀
      this.style = opts.style || 'normal';
      this.solid = opts.solid !== false;
      this.visibleFrom = opts.visibleFrom !== undefined ? opts.visibleFrom : -Infinity;
      this.visibleTo = opts.visibleTo !== undefined ? opts.visibleTo : Infinity;
      this.fadeIn = opts.fadeIn !== false;   // 나타날 때·사라질 때 흐리게(이어 도는 줄은 끔)
      this.fadeOut = opts.fadeOut !== false;
      this.marks = [];      // 구간별 표시 스타일 {from, to, style, count}
    }

    addPass(t) { this.passes.push(t); }
    addMark(m) { this.marks.push(m); }

    markAt(t) {
      const m = this.marks;
      for (let i = m.length - 1; i >= 0; i--) {
        if (m[i].from <= t && t < m[i].to) return m[i];
        if (m[i].to < t - 10) break;
      }
      return null;
    }

    isVisible(t) { return t >= this.visibleFrom && t <= this.visibleTo; }

    // p[k] <= t 인 가장 큰 k, 없으면 -1
    indexAt(t) {
      const p = this.passes;
      let lo = 0, hi = p.length - 1, k = -1;
      while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (p[m] <= t) { k = m; lo = m + 1; } else hi = m - 1;
      }
      return k;
    }

    angleAt(t) {
      const p = this.passes;
      if (p.length === 0) return Math.PI;
      const k = this.indexAt(t);
      if (k < 0) {
        const f = Math.max(0, (t - this.startTime) / (p[0] - this.startTime));
        return Math.PI * (1 + f);
      }
      let period;
      if (k + 1 < p.length) period = p[k + 1] - p[k];
      else if (this.endTime !== undefined && this.endTime > p[k]) period = 2 * (this.endTime - p[k]);
      else if (k > 0) period = p[k] - p[k - 1];
      else period = 2 * (p[0] - this.startTime); // 통과 1번뿐: 머리 위→바닥이 반 바퀴
      const a = TAU * (t - p[k]) / period;
      return a - TAU * Math.floor(a / TAU);
    }

    // t 이후 첫 통과 시각과 인덱스
    nextPassAfter(t) {
      const k = this.indexAt(t) + 1;
      return k < this.passes.length ? this.passes[k] : null;
    }
    nextPassIndex(t) { return this.indexAt(t) + 1; }
  };
})(window.JR);
