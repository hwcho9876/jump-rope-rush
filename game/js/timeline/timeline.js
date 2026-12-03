// 판정 이벤트 큐. 장애물(생성)이 넣고 CollisionSystem(판정)이 꺼내 쓴다.
(function (JR) {
  'use strict';

  JR.Timeline = class Timeline {
    constructor() {
      this.events = [];
      this.head = 0;   // 처음으로 미해결인 이벤트 위치
    }

    add(ev) {
      ev.resolved = false;
      ev.result = null;
      ev.ignored = false;
      ev.minClear = Infinity;
      const a = this.events;
      let i = a.length;
      while (i > this.head && a[i - 1].t > ev.t) i--;
      a.splice(i, 0, ev);
      return ev;
    }

    advanceHead() {
      const a = this.events;
      while (this.head < a.length && a[this.head].resolved) this.head++;
      if (this.head > 128) { a.splice(0, this.head); this.head = 0; }
    }
  };
})(window.JR);
