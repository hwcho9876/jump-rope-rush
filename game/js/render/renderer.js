// Canvas 렌더러. 판정 데이터를 읽기만 하고 바꾸지 않는다.
(function (JR) {
  'use strict';

  const G = () => JR.RopeGeometry;

  JR.Renderer = class Renderer {
    constructor(canvas, cfg) {
      this.cfg = cfg;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
      this.bg = this.makeBackground();
      this.ropeList = [];   // 매 프레임 재사용(할당 방지)
    }

    // 배경은 한 번만 그려 둔다(매 프레임 drawImage 1회)
    makeBackground() {
      const v = this.cfg.view;
      const c = document.createElement('canvas');
      c.width = v.width; c.height = v.height;
      const g = c.getContext('2d');

      const sky = g.createLinearGradient(0, 0, 0, v.groundY);
      sky.addColorStop(0, '#141033');
      sky.addColorStop(1, '#3b2a6b');
      g.fillStyle = sky;
      g.fillRect(0, 0, v.width, v.groundY);

      // 별(정적, 은은하게)
      let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 70; i++) {
        g.fillStyle = 'rgba(255,255,255,' + (0.15 + 0.35 * rnd()).toFixed(2) + ')';
        const s = rnd() < 0.85 ? 2 : 3;
        g.fillRect(rnd() * v.width, 170 + rnd() * 250, s, s);
      }

      // 축제 전구 줄: HUD(위 170px) 아래로 한 줄만, 흐리게 → HUD 글자와 겹치지 않음
      const colors = ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff', '#c77dff'];
      const y0 = 178, sag = 26;
      g.strokeStyle = 'rgba(255,255,255,0.12)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, y0);
      g.quadraticCurveTo(v.width / 2, y0 + sag * 2, v.width, y0);
      g.stroke();
      for (let i = 0; i <= 20; i++) {
        const u = i / 20;
        const x = u * v.width;
        const y = y0 + sag * 4 * u * (1 - u) + 5;
        g.fillStyle = colors[i % colors.length];
        g.globalAlpha = 0.55;
        g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 0.1;
        g.beginPath(); g.arc(x, y, 11, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
      }

      // HUD 뒤 어둡게(글자 대비)
      const top = g.createLinearGradient(0, 0, 0, 170);
      top.addColorStop(0, 'rgba(5,3,15,0.65)');
      top.addColorStop(1, 'rgba(5,3,15,0)');
      g.fillStyle = top;
      g.fillRect(0, 0, v.width, 170);

      // 땅
      const ground = g.createLinearGradient(0, v.groundY, 0, v.height);
      ground.addColorStop(0, '#2d6a4f');
      ground.addColorStop(1, '#1b4332');
      g.fillStyle = ground;
      g.fillRect(0, v.groundY, v.width, v.height - v.groundY);
      g.fillStyle = '#95d5b2';
      g.fillRect(0, v.groundY, v.width, 3);

      // 이동 가능 구역 표시
      const p = this.cfg.player;
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(p.minX - p.width / 2, v.groundY + 6, p.maxX - p.minX + p.width, 10);
      return c;
    }

    // HP 1 경고용 붉은 가장자리(한 번 만들어 두고 alpha만 바꿈)
    makeVignette() {
      const v = this.cfg.view;
      const c = document.createElement('canvas');
      c.width = v.width; c.height = v.height;
      const g = c.getContext('2d');
      const r = g.createRadialGradient(v.width / 2, v.height / 2, v.height * 0.45, v.width / 2, v.height / 2, v.width * 0.62);
      r.addColorStop(0, 'rgba(255,0,40,0)');
      r.addColorStop(1, 'rgba(255,0,40,0.55)');
      g.fillStyle = r;
      g.fillRect(0, 0, v.width, v.height);
      return c;
    }

    draw(sim, alpha, fx) {
      const ctx = this.ctx, v = this.cfg.view;
      const shaking = fx && (fx.sx || fx.sy);
      if (shaking) {
        ctx.fillStyle = '#141033';
        ctx.fillRect(0, 0, v.width, v.height);
        ctx.save();
        ctx.translate(fx.sx, fx.sy);
      }
      this.drawWorld(sim, alpha, fx);
      if (shaking) ctx.restore();
      if (sim) {
        const rt = Math.max(0, sim.t - (1 - alpha) * sim.dt);
        this.drawDanger(sim, rt);
        this.drawHitFlash(sim, rt);
      }
    }

    drawWorld(sim, alpha, fx) {
      const ctx = this.ctx;
      ctx.drawImage(this.bg, 0, 0);
      if (!sim) { if (fx) { fx.draw(ctx); fx.drawTexts(ctx); } return; }

      const rt = Math.max(0, sim.t - (1 - alpha) * sim.dt); // 보간용 렌더 시각
      const theta = sim.rope.angleAt(rt);
      const pl = sim.player;
      const px = pl.prevX + (pl.x - pl.prevX) * alpha;
      const h = pl.heightAt(rt);
      // 그릴 줄 목록: 메인 + 보이는 추가 줄. sinθ<0(π→2π) = 앞쪽에서 내려오는 중
      const list = this.ropeList;
      list.length = 0;
      const mark = sim.rope.markAt(rt);
      list.push({ rope: sim.rope, theta: theta, style: mark ? mark.style : 'normal', alpha: 1 });
      for (let i = 0; i < sim.extraRopes.length; i++) {
        const r = sim.extraRopes[i];
        if (!r.isVisible(rt)) continue;
        const fade = Math.min(1, r.fadeIn ? (rt - r.visibleFrom) / 0.15 : 1, r.fadeOut ? (r.visibleTo - rt) / 0.15 : 1);
        list.push({ rope: r, theta: r.angleAt(rt), style: r.style, alpha: Math.max(0, fade) });
      }

      this.drawHolders(theta);
      this.drawFallShadows(sim, rt);
      for (let i = 0; i < list.length; i++) if (Math.sin(list[i].theta) >= 0) this.drawRope(list[i], false, rt);
      this.drawAura(sim, px, h, rt);
      this.drawPlayer(px, h, rt, sim);
      for (let i = 0; i < list.length; i++) if (Math.sin(list[i].theta) < 0) this.drawRope(list[i], true, rt);
      this.drawFallObjects(sim, rt);
      if (fx) fx.draw(this.ctx);
      this.drawCue(sim, rt, px, h);
      this.drawMarkLabel(mark, rt, px, h);
      if (fx) fx.drawTexts(this.ctx);
    }

    // 콤보 최대 배율: 플레이어 뒤 보라색 빛
    drawAura(sim, x, h, t) {
      if (!sim.score || sim.score.mult < this.cfg.score.maxMult || sim.finished) return;
      const ctx = this.ctx, cy = this.cfg.view.groundY - h - this.cfg.player.height / 2;
      const a = 0.35 + 0.15 * Math.sin(t * 10);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = '#c77dff';
      ctx.beginPath(); ctx.ellipse(x, cy, 46, 70, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = a * 0.5;
      ctx.beginPath(); ctx.ellipse(x, cy, 64, 92, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // HP 1: 화면 가장자리 붉게 맥박
    drawDanger(sim, t) {
      if (sim.hp !== 1 || sim.finished) return;
      if (!this.vignette) this.vignette = this.makeVignette();
      const a = 0.55 + 0.45 * Math.sin(t * Math.PI * 2 * this.cfg.fx.dangerPulse);
      this.ctx.globalAlpha = 0.4 + 0.6 * a;
      this.ctx.drawImage(this.vignette, 0, 0);
      this.ctx.globalAlpha = 1;
    }

    drawHolders(theta) {
      const ctx = this.ctx, rc = this.cfg.rope, gy = this.cfg.view.groundY;
      const sides = [[rc.leftHandX, -1], [rc.rightHandX, 1]];
      for (let i = 0; i < 2; i++) {
        const hx = sides[i][0], dir = sides[i][1];
        const bx = hx + dir * 46;
        // 몸
        ctx.strokeStyle = '#e0e0ff';
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx - 12, gy); ctx.lineTo(bx, gy - 60); ctx.lineTo(bx + 12, gy);
        ctx.moveTo(bx, gy - 60); ctx.lineTo(bx, gy - 120);
        ctx.stroke();
        // 팔 → 손잡이
        ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(bx, gy - 110); ctx.lineTo(hx, rc.handY); ctx.stroke();
        ctx.fillStyle = '#e0e0ff';
        ctx.beginPath(); ctx.arc(bx, gy - 142, 20, 0, Math.PI * 2); ctx.fill();
        // 손잡이 회전 표시(장식)
        ctx.fillStyle = '#ffb703';
        ctx.beginPath();
        ctx.arc(hx + Math.sin(theta) * 6 * dir, rc.handY + Math.cos(theta) * 6, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 스타일별 줄 색 [앞, 뒤]. 경고 스타일은 깜빡임.
    ropeColor(style, front, t) {
      const blink = Math.floor(t * 8) % 2 === 0;
      const C = {
        normal: ['#fff3b0', '#a8915a'],
        multi: ['#6ea8ff', '#2f5d9e'],
        fake: ['#fff3b0', '#a8915a'],
        speed: ['#ff4d4d', '#a33232'],
        speedWarn: blink ? ['#ff4d4d', '#a33232'] : ['#fff3b0', '#a8915a'],
        consec: ['#6bcb77', '#3c7a44'],
        consecWarn: blink ? ['#6bcb77', '#3c7a44'] : ['#fff3b0', '#a8915a']
      };
      return (C[style] || C.normal)[front ? 0 : 1];
    }

    drawRope(r, front, t) {
      const ctx = this.ctx, rc = this.cfg.rope, fc = this.cfg.fx;
      const midX = (rc.leftHandX + rc.rightHandX) / 2;
      const fake = r.style === 'fake';
      // 진짜 줄만 회전 잔상(움직임 방향 단서). 가짜 줄은 잔상 없음
      if (!fake && r.rope && fc.trailCount > 0) {
        ctx.save();
        ctx.strokeStyle = this.ropeColor(r.style, front, t);
        ctx.lineCap = 'round';
        for (let k = fc.trailCount; k >= 1; k--) {
          const th = r.rope.angleAt(Math.max(0, t - k * fc.trailStep));
          if ((Math.sin(th) < 0) !== front) continue; // 앞/뒤 바뀌는 순간은 생략
          ctx.globalAlpha = r.alpha * fc.trailAlpha * (1 - (k - 1) / fc.trailCount);
          ctx.lineWidth = rc.thickness * (1 - 0.3 * Math.sin(th)) * 1.6;
          ctx.beginPath();
          ctx.moveTo(rc.leftHandX, rc.handY);
          ctx.quadraticCurveTo(midX, G().controlY(rc, th), rc.rightHandX, rc.handY);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.save();
      ctx.globalAlpha = r.alpha * (fake ? this.cfg.obstacles.fake.alpha : 1);
      ctx.strokeStyle = this.ropeColor(r.style, front, t);
      ctx.lineWidth = rc.thickness * (1 - 0.3 * Math.sin(r.theta));
      ctx.lineCap = fake ? 'butt' : 'round';
      if (fake) ctx.setLineDash([16, 12]);
      ctx.beginPath();
      ctx.moveTo(rc.leftHandX, rc.handY);
      ctx.quadraticCurveTo(midX, G().controlY(rc, r.theta), rc.rightHandX, rc.handY);
      ctx.stroke();
      ctx.restore();
    }

    // 연속 줄 "×N"(남은 횟수), 빠른 줄 "FAST!"
    drawMarkLabel(mark, t, x, h) {
      if (!mark) return;
      const ctx = this.ctx;
      let text = null, color = null;
      if (mark.style === 'consecWarn' || mark.style === 'consec') { text = '×' + mark.count; color = '#6bcb77'; }
      else if (mark.style === 'speedWarn') { text = 'FAST!'; color = '#ff4d4d'; }
      if (!text) return;
      ctx.save();
      ctx.font = 'bold 56px "Malgun Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.fillStyle = color;
      const y = this.cfg.view.groundY - h - 160;
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
      ctx.restore();
    }

    // 낙하 경고: 바닥 그림자(점점 커지고 진해짐) + 빨간 테두리
    drawFallShadows(sim, t) {
      const ctx = this.ctx, gy = this.cfg.view.groundY;
      for (let i = 0; i < sim.falls.length; i++) {
        const o = sim.falls[i];
        if (t < o.warnStart || t > o.impact) continue;
        const p = (t - o.warnStart) / (o.impact - o.warnStart);
        const w = o.r * (0.6 + 0.8 * p);
        ctx.fillStyle = 'rgba(0,0,0,' + (0.25 + 0.35 * p).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(o.x, gy + 4, w * 1.3, w * 0.35, 0, 0, Math.PI * 2); ctx.fill();
        if (Math.floor(t * 10) % 2 === 0 || p > 0.6) {
          ctx.strokeStyle = '#ff4d4d';
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(o.x, gy + 4, o.r * 1.9, o.r * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }

    // 낙하물 본체(판정 사각형 = 지름 2r 정사각형 안의 공)
    drawFallObjects(sim, t) {
      const ctx = this.ctx;
      for (let i = 0; i < sim.falls.length; i++) {
        const o = sim.falls[i];
        if (t < o.dropStart || t > o.impact + 0.15) continue;
        if (o.hitAt !== null && t > o.hitAt + 0.15) continue;
        const bottom = JR.FallingSpawner.bottomY(this.cfg, o, Math.min(t, o.impact));
        const cy = bottom - o.r;
        const squash = t > o.impact ? 1 - (t - o.impact) / 0.15 : 1;
        ctx.fillStyle = '#ff6b6b';
        ctx.beginPath(); ctx.ellipse(o.x, bottom - o.r * squash, o.r * (2 - squash), o.r * squash, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath(); ctx.arc(o.x - o.r * 0.35, cy - o.r * 0.35, o.r * 0.28, 0, Math.PI * 2); ctx.fill();
      }
    }

    drawPlayer(x, h, t, sim) {
      const ctx = this.ctx, p = this.cfg.player, gy = this.cfg.view.groundY;
      const feet = gy - h;

      // 그림자: 높이 단서
      const s = Math.max(0.35, 1 - h / 200);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(x, gy + 4, 26 * s, 7 * s, 0, 0, Math.PI * 2); ctx.fill();

      const inv = sim.player.isInvincible(t);
      if (inv && Math.floor(t * 10) % 2 === 0) ctx.globalAlpha = 0.35;

      const air = h > 1;
      const legH = air ? 26 : 34;
      const hipY = feet - legH;
      // 다리
      ctx.strokeStyle = '#1d3557';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (air) {
        ctx.moveTo(x - 8, hipY); ctx.lineTo(x - 14, hipY + 14); ctx.lineTo(x - 10, feet);
        ctx.moveTo(x + 8, hipY); ctx.lineTo(x + 14, hipY + 14); ctx.lineTo(x + 10, feet);
      } else {
        ctx.moveTo(x - 8, hipY); ctx.lineTo(x - 12, feet);
        ctx.moveTo(x + 8, hipY); ctx.lineTo(x + 12, feet);
      }
      ctx.stroke();
      // 신발(판정 폭 표시)
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - p.width / 2, feet - 5, p.width * 0.4, 5);
      ctx.fillRect(x + p.width * 0.1, feet - 5, p.width * 0.4, 5);
      // 몸통
      const top = hipY - 40;
      ctx.fillStyle = '#06d6a0';
      ctx.beginPath();
      ctx.roundRect(x - 17, top, 34, 44, 10);
      ctx.fill();
      // 팔
      ctx.strokeStyle = '#ffd6a5';
      ctx.lineWidth = 7;
      ctx.beginPath();
      const armY = air ? top - 4 : top + 26;
      ctx.moveTo(x - 15, top + 8); ctx.lineTo(x - 30, armY);
      ctx.moveTo(x + 15, top + 8); ctx.lineTo(x + 30, armY);
      ctx.stroke();
      // 머리
      ctx.fillStyle = '#ffd6a5';
      ctx.beginPath(); ctx.arc(x, top - 16, 17, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#222';
      ctx.fillRect(x - 7, top - 19, 4, 4);
      ctx.fillRect(x + 3, top - 19, 4, 4);

      ctx.globalAlpha = 1;
    }

    // 처음 몇 회전은 "JUMP!" 안내
    drawCue(sim, t, x, h) {
      const rc = this.cfg.rope;
      if (sim.finished) return;
      const k = sim.rope.nextPassIndex(t);
      if (k >= rc.cueCount) return;
      const pass = sim.rope.passes[k];
      if (pass === undefined) return;
      const lead = pass - t;
      if (lead > 0.6 || lead < -0.1) return;
      const ctx = this.ctx;
      const a = Math.min(1, (0.6 - lead) / 0.3);
      ctx.globalAlpha = a;
      ctx.fillStyle = '#ffd93d';
      ctx.font = 'bold 40px "Malgun Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('JUMP!', x, this.cfg.view.groundY - h - 190);
      ctx.globalAlpha = 1;
    }

    drawHitFlash(sim, t) {
      const age = t - sim.lastHitT;
      if (age < 0 || age > 0.3) return;
      const ctx = this.ctx, v = this.cfg.view;
      ctx.fillStyle = 'rgba(255,40,40,' + (0.35 * (1 - age / 0.3)).toFixed(3) + ')';
      ctx.fillRect(0, 0, v.width, v.height);
    }
  };
})(window.JR);
