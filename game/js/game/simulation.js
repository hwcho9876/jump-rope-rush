// 한 판(무한 모드)의 순수 게임 상태. DOM·프레임과 무관 → 테스트에서 그대로 돌린다.
// opts.seed: 방해 요소 추첨·패턴 시드, opts.picks: 방해 요소 직접 지정(테스트·디버그)
(function (JR) {
  'use strict';

  JR.Simulation = class Simulation {
    constructor(cfg, opts) {
      opts = opts || {};
      this.cfg = cfg;
      this.dt = 1 / cfg.sim.stepHz;
      this.stepCount = 0;
      this.t = 0;
      this.finished = false;
      this.level = 0;
      this.hp = cfg.game.hp;

      this.seed = opts.seed !== undefined ? opts.seed >>> 0 : 1;
      this.rng = new JR.Rng(this.seed);
      const keys = cfg.obstacles.catalog.map((c) => c.key);
      this.picks = opts.picks ? opts.picks.slice() : JR.pickObstacles(this.rng, keys, cfg.game.obstaclePickCount);

      this.bus = new JR.EventBus();
      this.timeline = new JR.Timeline();
      this.difficulty = new JR.DifficultyManager(cfg, this.picks);
      this.player = new JR.Player(cfg.player);
      this.rope = new JR.Rope('main');
      this.ropes = { main: this.rope };
      this.extraRopes = [];
      this.falls = [];
      this.collision = new JR.CollisionSystem(this.timeline, this.bus, cfg);
      this.planner = new JR.PatternPlanner(this);

      // 공간형 방해 요소(낙하물 등)는 뽑혔을 때만 생성기 준비
      this.spawners = [];
      this.picks.forEach((k) => {
        const m = JR.Obstacles.get(k);
        if (m && m.kind === 'spatial') this.spawners.push(m.createSpawner(this));
      });

      this.stats = { clears: 0, near: 0, hits: 0, jumps: 0, ignored: 0, dodges: 0, reads: 0, fooled: 0 };
      this.lastHitT = -10;
      this.lastHit = null;
      this.lastFooledT = -10;
      this.hitReasons = [];
      this.result = null;
      this.bus.on('ropeClear', (e) => { this.stats.clears++; if (e.near) this.stats.near++; });
      this.bus.on('ropeIgnored', () => { this.stats.ignored++; });
      this.bus.on('fallDodged', () => { this.stats.dodges++; });
      this.bus.on('fakePass', (e) => {
        if (e.fooled) { this.stats.fooled++; this.lastFooledT = e.t; } else this.stats.reads++;
      });
      // 첫 hit 리스너: 원인(reason)을 붙여서 뒤의 리스너(HUD·결과)가 쓰게 한다
      this.bus.on('hit', (e) => {
        e.reason = JR.classifyHit(this, e);
        this.hitReasons.push(e.reason);
        this.stats.hits++; this.lastHitT = e.t; this.lastHit = e; this.hp = Math.max(0, this.hp - 1);
      });
      this.bus.on('jump', (e) => {
        this.stats.jumps++;
        const h = this.lastHit;
        if (h && h.reason === 'noJump' && e.t - h.t <= JR.LATE_PRESS) {
          h.reason = 'late';
          this.hitReasons[this.hitReasons.length - 1] = 'late';
        }
      });
      this.score = new JR.ScoreSystem(this);

      this.planner.fill(0);
    }

    get elapsed() { return this.t; }
    pickDefs() { return this.picks.map((k) => JR.obstacleDef(this.cfg, k)); }

    addExtraRope(rope) {
      this.extraRopes.push(rope);
      this.ropes[rope.id] = rope;
    }

    // 다 지나간 추가 줄·낙하물 정리(메모리 일정 유지)
    prune() {
      const t = this.t;
      if (this.extraRopes.length) {
        this.extraRopes = this.extraRopes.filter((r) => {
          const keep = r.visibleTo + 1 > t;
          if (!keep) delete this.ropes[r.id];
          return keep;
        });
      }
      if (this.falls.length) this.falls = this.falls.filter((o) => o.impact + 1 > t);
    }

    // cmd = { move, jump }
    step(cmd) {
      if (this.finished) return;
      this.stepCount++;
      this.t = this.stepCount * this.dt;  // 누적 오차 없는 시각

      const lv = this.difficulty.levelAt(this.t);
      if (lv !== this.level) {
        this.level = lv;
        const key = this.difficulty.unlockAtLevel(lv);
        this.bus.emit('levelUp', { level: lv, t: this.t, unlock: key ? JR.obstacleDef(this.cfg, key) : null });
      }

      const landed = this.player.lastLandT;
      if (this.player.update(this.dt, this.t, cmd)) this.bus.emit('jump', { t: this.t });
      if (this.player.lastLandT !== landed) this.bus.emit('land', { t: this.player.lastLandT }); // 효과·소리용
      this.planner.fill(this.t);
      for (let i = 0; i < this.spawners.length; i++) this.spawners[i].update(this.t);
      this.collision.update(this.t, this.player, this.ropes);
      if (this.stepCount % 60 === 0) this.prune();

      if (this.hp <= 0) {
        this.finished = true;
        this.result = this.score.finalize(this.t);
        this.bus.emit('gameOver', {
          t: this.t, level: this.level, stats: this.stats, cause: this.lastHit,
          reason: this.lastHit ? this.lastHit.reason : null, result: this.result
        });
      }
    }
  };
})(window.JR);
