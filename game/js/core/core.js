// 공용 코어: 이벤트 버스, 시드 난수, 고정 스텝 누산기
(function (JR) {
  'use strict';

  JR.lerp = (a, b, u) => a + (b - a) * u;
  JR.clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  JR.EventBus = class EventBus {
    constructor() { this.handlers = Object.create(null); }
    on(type, fn) { (this.handlers[type] || (this.handlers[type] = [])).push(fn); }
    emit(type, payload) {
      const list = this.handlers[type];
      if (!list) return;
      for (let i = 0; i < list.length; i++) list[i](payload);
    }
  };

  // mulberry32: 같은 시드면 같은 패턴(테스트·재현용)
  JR.Rng = class Rng {
    constructor(seed) { this.s = seed >>> 0; }
    next() {
      let t = (this.s += 0x6D2B79F5) >>> 0;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
  };

  // 프레임 시간 → 고정 스텝 개수. 시뮬레이션은 프레임 속도를 모른다.
  JR.FixedStepper = class FixedStepper {
    constructor(stepDt, maxFrameDt) {
      this.stepDt = stepDt;
      this.maxFrameDt = maxFrameDt;
      this.acc = 0;
      this.alpha = 0;
    }
    advance(frameDt) {
      if (!(frameDt > 0)) frameDt = 0;
      if (frameDt > this.maxFrameDt) frameDt = this.maxFrameDt;
      this.acc += frameDt;
      const n = Math.floor(this.acc / this.stepDt + 1e-9);
      this.acc -= n * this.stepDt;
      if (this.acc < 0) this.acc = 0;
      this.alpha = this.acc / this.stepDt;
      return n;
    }
    reset() { this.acc = 0; this.alpha = 0; }
  };
})(window.JR);
