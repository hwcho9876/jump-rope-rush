// 시각 효과: 파티클·링·떠오르는 글자·화면 흔들림. Simulation 이벤트만 듣고 상태는 바꾸지 않는다.
// 파티클은 미리 만든 풀을 재사용(프레임마다 할당 없음).
(function (JR) {
  'use strict';

  const TAU = Math.PI * 2;
  // 콤보 배율별 성공 불꽃 색(×1, ×1.5, ×2, ×2.5, ×3)
  const MULT_COLORS = ['#fff3b0', '#ffd93d', '#ff9f1c', '#ff5dd8', '#c77dff'];
  const TEXT_STYLE = {
    near: ['#ffd93d', 34], dodge: ['#ff8f8f', 34], read: ['#d9a7ff', 34],
    combo: ['#06d6a0', 42], burst: ['#6bcb77', 46], best: ['#ff5dd8', 46]
  };

  JR.Fx = class Fx {
    constructor(cfg, rand) {
      this.cfg = cfg;
      this.fc = cfg.fx;
      this.rand = rand || Math.random; // 효과 전용 난수(게임 RNG와 분리 → 재현성 영향 없음)
      this.parts = [];
      for (let i = 0; i < this.fc.particlesMax; i++) {
        this.parts.push({ x: 0, y: 0, vx: 0, vy: 0, g: 0, life: 0, age: 0, size: 0, color: '' });
      }
      this.rings = [];
      this.texts = [];
      this.reset();
    }

    reset() {
      this.n = 0;              // 살아 있는 파티클 수(앞쪽 n개)
      this.rings.length = 0;
      this.texts.length = 0;
      this.shake = 0;
      this.sx = 0; this.sy = 0;
      this.sim = null;
    }

    // best = 이번 손님 최고 점수(넘으면 NEW BEST!)
    bind(sim, best) {
      this.reset();
      this.sim = sim;
      const cfg = this.cfg, gy = cfg.view.groundY, bus = sim.bus;
      const px = () => sim.player.x;
      const feet = () => gy - sim.player.heightAt(sim.t);
      let bestShown = !(best > 0);

      bus.on('jump', () => this.dust(px(), gy, 6));
      bus.on('land', () => this.dust(px(), gy, 9));
      bus.on('ropeClear', (e) => {
        const m = sim.score.mult;
        const c = MULT_COLORS[Math.min(MULT_COLORS.length - 1, Math.round((m - 1) / cfg.score.multStep))];
        this.burst(px(), feet(), 6 + Math.round(m * 2), 260, [c, '#ffffff'], { up: true, size: 4, life: 0.45 });
        if (e.near) this.ring(px(), feet() - 10, 20, 70, '#ffd93d', 0.35);
      });
      bus.on('hit', (e) => {
        const p = sim.player, cy = feet() - cfg.player.height / 2;
        this.burst(p.x, cy, 26, 380, ['#ff4d4d', '#ffffff', '#ffb3b3'], { size: 6, life: 0.6, grav: 600 });
        this.addShake(this.fc.shakeHit);
        if (e.cause === 'falling') {
          const o = sim.falls.find((f) => f.id === e.fallId);
          if (o) this.shatter(o.x, JR.FallingSpawner.bottomY(cfg, o, sim.t) - o.r);
        }
      });
      bus.on('fallDodged', (e) => {
        const o = sim.falls.find((f) => f.id === e.fallId);
        if (o) this.shatter(o.x, gy - 6);
        this.addShake(this.fc.shakeImpact);
      });
      bus.on('fakePass', (e) => {
        if (!e.fooled) this.burst(px(), gy - 10, 10, 200, ['#d9a7ff', '#ffffff'], { up: true, size: 3, life: 0.5 });
      });
      bus.on('scorePop', (e) => {
        this.text(e.text, e.kind);
        if (e.kind === 'combo') this.ring(px(), feet() - 50, 30, 150, '#06d6a0', 0.5);
        if (e.kind === 'burst') this.confetti(36, ['#6bcb77', '#ffd93d', '#ffffff']);
      });
      bus.on('scoreChange', (e) => {
        if (!bestShown && e.score > best) { bestShown = true; this.text('NEW BEST!', 'best'); this.confetti(30, ['#ff5dd8', '#ffd93d', '#ffffff']); }
      });
      bus.on('levelUp', (e) => {
        if (e.level > 1) this.confetti(24, e.unlock ? [e.unlock.color, '#ffffff'] : ['#ffd93d', '#ffffff']);
      });
      bus.on('gameOver', () => {
        this.addShake(this.fc.shakeHit * 1.5);
        this.burst(px(), feet() - cfg.player.height / 2, 40, 500, ['#ff4d4d', '#ffd93d', '#ffffff'], { size: 7, life: 0.9, grav: 500 });
      });
    }

    // ---------- 생성 ----------
    spawn(x, y, vx, vy, life, size, color, g) {
      if (this.n >= this.parts.length) return false; // 상한 넘으면 버림(성능 보호)
      const p = this.parts[this.n++];
      p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = life; p.age = 0; p.size = size; p.color = color; p.g = g;
      return true;
    }

    burst(x, y, count, speed, colors, o) {
      o = o || {};
      const r = this.rand;
      for (let i = 0; i < count; i++) {
        const a = o.up ? -Math.PI * (0.1 + 0.8 * r()) : r() * TAU;
        const s = speed * (0.35 + 0.65 * r());
        this.spawn(x, y, Math.cos(a) * s, Math.sin(a) * s, (o.life || 0.5) * (0.7 + 0.6 * r()),
          (o.size || 4) * (0.6 + 0.8 * r()), colors[i % colors.length], o.grav !== undefined ? o.grav : 500);
      }
    }

    dust(x, y, count) {
      const r = this.rand;
      for (let i = 0; i < count; i++) {
        const dir = i % 2 ? 1 : -1;
        this.spawn(x + dir * 10, y - 2, dir * (60 + 120 * r()), -(20 + 60 * r()), 0.35 + 0.2 * r(), 5 + 4 * r(), 'rgba(220,230,255,0.7)', 120);
      }
    }

    shatter(x, y) {
      this.burst(x, y, 14, 320, ['#ff6b6b', '#ffb3b3', '#ffffff'], { up: true, size: 6, life: 0.55, grav: 900 });
    }

    confetti(count, colors) {
      const r = this.rand, w = this.cfg.view.width;
      for (let i = 0; i < count; i++) {
        this.spawn(r() * w, -10 - 40 * r(), (r() - 0.5) * 120, 80 + 160 * r(), 1.4 + 0.6 * r(), 6 + 4 * r(), colors[i % colors.length], 160);
      }
    }

    ring(x, y, r0, r1, color, life) {
      if (this.rings.length >= 8) this.rings.shift();
      this.rings.push({ x: x, y: y, r0: r0, r1: r1, color: color, life: life, age: 0 });
    }

    // 떠오르는 글자: 플레이어 머리 위, 화면 가운데 쪽으로 비켜서(×N 표시와 안 겹치게)
    text(str, kind) {
      const sim = this.sim, cfg = this.cfg;
      const st = TEXT_STYLE[kind] || ['#ffd93d', 34];
      const px = sim ? sim.player.x : cfg.view.width / 2;
      const side = px < cfg.view.width / 2 ? 1 : -1;
      if (this.texts.length >= this.fc.textMax) this.texts.shift();
      // 이미 떠 있는 글자 위로 쌓기
      let slot = 0;
      for (let i = 0; i < this.texts.length; i++) if (this.texts[i].age < 0.35) slot++;
      this.texts.push({
        text: str, color: st[0], size: st[1], age: 0, life: 0.9,
        x: px + side * 130, y: cfg.view.groundY - 230 - slot * (st[1] + 6)
      });
    }

    addShake(a) { if (a > this.shake) this.shake = a; }

    // ---------- 진행 ----------
    update(dt) {
      dt = Math.min(dt, 0.05);
      const P = this.parts;
      for (let i = 0; i < this.n;) {
        const p = P[i];
        p.age += dt;
        if (p.age >= p.life) {
          // 맨 뒤 살아 있는 것과 자리 바꿈(O(1) 삭제)
          const last = P[--this.n];
          P[this.n] = p; P[i] = last;
          continue;
        }
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        i++;
      }
      for (let i = this.rings.length - 1; i >= 0; i--) {
        this.rings[i].age += dt;
        if (this.rings[i].age >= this.rings[i].life) this.rings.splice(i, 1);
      }
      for (let i = this.texts.length - 1; i >= 0; i--) {
        this.texts[i].age += dt;
        if (this.texts[i].age >= this.texts[i].life) this.texts.splice(i, 1);
      }
      this.shake *= Math.exp(-this.fc.shakeDecay * dt);
      if (this.shake < 0.3) this.shake = 0;
      this.sx = this.shake ? (this.rand() * 2 - 1) * this.shake : 0;
      this.sy = this.shake ? (this.rand() * 2 - 1) * this.shake : 0;
    }

    get count() { return this.n; }

    // ---------- 그리기 ----------
    draw(ctx) {
      const P = this.parts;
      for (let i = 0; i < this.n; i++) {
        const p = P[i];
        const k = 1 - p.age / p.life;
        ctx.globalAlpha = k;
        ctx.fillStyle = p.color;
        const s = p.size * (0.5 + 0.5 * k);
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < this.rings.length; i++) {
        const r = this.rings[i], k = r.age / r.life;
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 5 * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * k, 0, TAU); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    drawTexts(ctx) {
      if (!this.texts.length) return;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      for (let i = 0; i < this.texts.length; i++) {
        const t = this.texts[i], k = t.age / t.life;
        const pop = k < 0.15 ? 1.3 - 2 * k : 1; // 처음에 살짝 크게
        ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        ctx.font = '900 ' + Math.round(t.size * pop) + 'px "Malgun Gothic", sans-serif';
        const y = t.y - 45 * k;
        ctx.lineWidth = 6;
        ctx.strokeStyle = 'rgba(0,0,0,0.65)';
        ctx.strokeText(t.text, t.x, y);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, t.x, y);
      }
      ctx.restore();
    }
  };
})(window.JR);
