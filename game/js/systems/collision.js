// 충돌 판정: Timeline 이벤트 + 플레이어 상태 → ropeClear / hit / fallDodged / fakePass.
// 장애물 생성 코드와 분리되어 있다(생성 = planner·spawner, 판정 = 여기).
(function (JR) {
  'use strict';

  JR.CollisionSystem = class CollisionSystem {
    constructor(timeline, bus, cfg) {
      this.timeline = timeline;
      this.bus = bus;
      this.cfg = cfg;
      // 이벤트 시각(t)보다 판정이 얼마나 먼저 시작될 수 있나(낙하물은 낙하 시작부터)
      this.maxLead = Math.max(0.1, cfg.obstacles.falling.fallTime + 0.05);
    }

    update(t, player, ropes) {
      const ev = this.timeline.events;
      for (let i = this.timeline.head; i < ev.length; i++) {
        const e = ev[i];
        if (e.t - this.maxLead > t) break;
        if (e.resolved) continue;
        if (e.type === 'ropePass') this.judgeRope(e, t, player, ropes[e.ropeId]);
        else if (e.type === 'fall') this.judgeFall(e, t, player);
        else if (e.type === 'fakePass') this.judgeFake(e, t, player);
      }
      this.timeline.advanceHead();
    }

    hit(e, t, player, cause, extra) {
      e.resolved = true;
      e.result = 'hit';
      player.invUntil = t + this.cfg.hit.invincibleTime;
      const p = { t: t, cause: cause };
      for (const k in extra) p[k] = extra[k];
      this.bus.emit('hit', p);
    }

    // 판정창 안에서 매 스텝: 발이 줄 윗면보다 아래면 피격
    judgeRope(e, t, player, rope) {
      if (t < e.t - e.window - 1e-9) return;
      const rc = this.cfg.rope;

      if (!rope || player.isInvincible(t)) {
        e.ignored = true;
      } else if (!e.ignored) {
        const half = this.cfg.player.width / 2;
        const theta = rope.angleAt(t);
        const ropeTop = JR.RopeGeometry.topYOver(rc, player.x - half, player.x + half, theta) - rc.thickness / 2;
        const feetY = this.cfg.view.groundY - player.heightAt(t);
        const clear = ropeTop - feetY;
        if (clear < e.minClear) e.minClear = clear;
        if (clear < 0) { this.hit(e, t, player, 'rope', { ropeId: e.ropeId, index: e.index }); return; }
      }

      if (t >= e.t + e.window - 1e-9) {
        e.resolved = true;
        if (e.ignored) {
          e.result = 'ignored';
          this.bus.emit('ropeIgnored', { t: e.t, ropeId: e.ropeId, index: e.index });
        } else {
          e.result = 'clear';
          this.bus.emit('ropeClear', {
            t: e.t, ropeId: e.ropeId, index: e.index,
            minClear: e.minClear, near: e.minClear < rc.nearMissMargin
          });
        }
      }
    }

    // 낙하 중 매 스텝: 낙하물 사각형 vs 플레이어 몸 사각형(그려지는 크기와 같음)
    judgeFall(e, t, player) {
      if (t < e.from - 1e-9) return;
      const o = e.fall, pc = this.cfg.player;
      if (player.isInvincible(t)) {
        e.ignored = true;
      } else if (!e.ignored) {
        const bottom = JR.FallingSpawner.bottomY(this.cfg, o, t);
        const top = bottom - 2 * o.r;
        const feetY = this.cfg.view.groundY - player.heightAt(t);
        const headY = feetY - pc.height;
        const overlapX = Math.abs(o.x - player.x) < o.r + pc.width / 2;
        const overlapY = bottom > headY && top < feetY;
        if (overlapX && overlapY) {
          o.hitAt = t;
          this.hit(e, t, player, 'falling', { fallId: o.id });
          return;
        }
      }
      if (t >= e.t - 1e-9) {
        e.resolved = true;
        e.result = e.ignored ? 'ignored' : 'dodged';
        if (!e.ignored) this.bus.emit('fallDodged', { t: e.t, fallId: o.id });
      }
    }

    // 가짜 줄 통과: 충돌 없음. 가짜에 맞춰 미리 뛰었는지만 기록(점수용)
    judgeFake(e, t, player) {
      if (t < e.t - 1e-9) return;
      e.resolved = true;
      const fooled = player.isAirborne(e.t) && e.t - player.jumpStart > 0.1;
      e.result = fooled ? 'fooled' : 'read';
      this.bus.emit('fakePass', { t: e.t, ropeId: e.ropeId, fooled: fooled });
    }
  };
})(window.JR);
