// 플레이어: 좌우 이동 + 고정 궤적 점프. 높이는 해석식이라 프레임과 무관.
(function (JR) {
  'use strict';

  const EPS = 1e-9;

  JR.Player = class Player {
    constructor(cfg) {
      this.cfg = cfg;
      this.x = cfg.startX;
      this.prevX = cfg.startX;
      this.jumpStart = null;   // 점프 시작 시각(지상이면 null)
      this.bufferedAt = null;  // 공중에서 받은 점프 입력 시각
      this.invUntil = -1;      // 무적 종료 시각
      this.lastLandT = -10;    // 마지막 착지 시각(피격 원인 분류용)
    }

    // 시각 t의 발 높이(땅 기준, 위로 +)
    heightAt(t) {
      if (this.jumpStart === null || t < this.jumpStart) return 0;
      const u = (t - this.jumpStart) / this.cfg.airTime;
      if (u >= 1) return 0;
      return 4 * this.cfg.jumpHeight * u * (1 - u);
    }

    isAirborne(t) {
      return this.jumpStart !== null && t >= this.jumpStart && t < this.jumpStart + this.cfg.airTime - EPS;
    }

    isInvincible(t) { return t < this.invUntil; }

    // cmd = { move: -1|0|1, jump: bool }. 점프를 시작했으면 true.
    update(dt, t, cmd) {
      const c = this.cfg;
      this.prevX = this.x;
      if (cmd.move) {
        this.x += cmd.move * c.moveSpeed * dt;
        if (this.x < c.minX) this.x = c.minX;
        if (this.x > c.maxX) this.x = c.maxX;
      }

      if (this.jumpStart !== null && t >= this.jumpStart + c.airTime - EPS) {
        this.lastLandT = this.jumpStart + c.airTime;
        this.jumpStart = null;
      }
      if (cmd.jump) this.bufferedAt = t;

      if (this.bufferedAt !== null && this.jumpStart === null) {
        const fresh = t - this.bufferedAt <= c.jumpBuffer + EPS;
        this.bufferedAt = null;
        if (fresh) { this.jumpStart = t; return true; }
      } else if (this.bufferedAt !== null && t - this.bufferedAt > c.jumpBuffer + EPS) {
        this.bufferedAt = null; // 너무 일찍 누른 공중 입력은 버림(무한 점프 방지)
      }
      return false;
    }
  };
})(window.JR);
