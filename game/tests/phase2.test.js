// Phase 2(무한 모드): 방해 요소 3종 추첨, 레벨, 끝없이 빨라지는 줄, HP 3·게임 오버, 설정 검증
(function (JR) {
  'use strict';
  const T = JR.Test;
  const KEYS = JR.CONFIG.obstacles.catalog.map((c) => c.key);

  // ---------- 설정 ----------
  T.add('config: 기본 설정 검증 통과(HP 3, 방해 요소 5종 중 3종)', () => {
    const errs = JR.validateConfig(JR.CONFIG);
    T.eq(errs.length, 0, errs.join(' / '));
    T.eq(JR.CONFIG.game.hp, 3);
    T.eq(KEYS.length, 5);
    T.eq(JR.CONFIG.game.obstaclePickCount, 3);
    T.ok(KEYS.indexOf('reverse') < 0, '역방향 줄 없음');
  });

  T.add('config: 잘못된 값은 검증에서 걸림', () => {
    const bad = [
      (c) => { c.game.obstaclePickCount = 6; c.game.unlockLevels = [2, 3, 4, 5, 6, 7]; }, // 목록보다 많이 뽑음
      (c) => { c.game.unlockLevels = [2, 3]; },                // 개수 불일치
      (c) => { c.game.unlockLevels = [1, 3, 4]; },             // 레벨 1에 방해 요소
      (c) => { c.game.unlockLevels = [3, 3, 4]; },             // 한 레벨에 두 개
      (c) => { c.rope.minPeriod = 0.55; },                     // 체공+지상 시간보다 짧음
      (c) => { c.rope.startPeriod = c.rope.minPeriod - 0.02; }, // 시작이 최대 속도보다 빠름
      (c) => { c.game.hp = 0; },
      (c) => { c.player.minX = 300; }                          // 이동 범위 끝 줄이 너무 높음
    ];
    bad.forEach((m, i) => T.ok(JR.validateConfig(T.config(m)).length > 0, 'case ' + i));
  });

  // ---------- 방해 요소 추첨 ----------
  T.add('picks: 서로 다른 3종, 같은 시드면 같은 결과', () => {
    for (let s = 0; s < 50; s++) {
      const a = new JR.Simulation(T.config(), { seed: s }).picks;
      T.eq(a.length, 3);
      T.eq(new Set(a).size, 3, 'seed ' + s + ' 중복');
      a.forEach((k) => T.ok(KEYS.indexOf(k) >= 0, 'unknown ' + k));
      T.eq(JSON.stringify(new JR.Simulation(T.config(), { seed: s }).picks), JSON.stringify(a), '재현');
    }
  });

  T.add('picks: 1000판 추첨 시 10가지 조합 전부 등장, 각 방해 요소 고르게(±15%)', () => {
    const combos = {}, count = {};
    KEYS.forEach((k) => { count[k] = 0; });
    for (let s = 0; s < 1000; s++) {
      const p = JR.pickObstacles(new JR.Rng(s * 7919 + 1), KEYS, 3);
      combos[p.slice().sort().join()] = 1;
      p.forEach((k) => count[k]++);
    }
    T.eq(Object.keys(combos).length, 10);
    KEYS.forEach((k) => T.ok(Math.abs(count[k] - 600) < 90, k + '=' + count[k]));
  });

  T.add('picks: 직접 지정(opts.picks) 가능', () => {
    const sim = new JR.Simulation(T.config(), { picks: ['fake', 'multi', 'falling'] });
    T.eq(sim.picks.join(), 'fake,multi,falling');
  });

  // ---------- 레벨·등장 ----------
  T.add('level: 10초마다 +1 (9.99→1, 10→2, 100→11, 무한)', () => {
    const d = new JR.DifficultyManager(JR.CONFIG, ['a', 'b', 'c']);
    T.eq(d.levelAt(0), 1);
    T.eq(d.levelAt(9.99), 1);
    T.eq(d.levelAt(10), 2);
    T.eq(d.levelAt(100), 11);
    T.eq(d.levelAt(1000), 101);
  });

  T.add('unlock: 고른 순서대로 Lv2·Lv3·Lv4에 하나씩 등장, 강도 0→1', () => {
    const d = new JR.DifficultyManager(JR.CONFIG, ['fake', 'multi', 'falling']);
    T.eq(d.activeObstacles(9.9).length, 0, 'Lv1 기본 줄만');
    T.eq(d.activeObstacles(10).join(), 'fake');
    T.eq(d.activeObstacles(20).join(), 'fake,multi');
    T.eq(d.activeObstacles(30).join(), 'fake,multi,falling');
    T.ok(!d.isActive('speed', 999), '안 뽑힌 건 영원히 비활성');
    T.eq(d.obstacleIntensity('fake', 5), 0);
    T.eq(d.obstacleIntensity('fake', 10), 0);
    T.ok(d.obstacleIntensity('fake', 30) > 0.6, '20초 뒤 강해짐');
    let prev = -1;
    for (let t = 10; t < 400; t += 1) { const v = d.obstacleIntensity('fake', t); T.ok(v >= prev && v < 1, 't=' + t); prev = v; }
    T.eq(d.unlockAtLevel(3), 'multi');
    T.eq(d.unlockAtLevel(5), null);
  });

  T.add('unlock: 레벨 업 직후 grace(레벨 1 제외)', () => {
    const d = new JR.DifficultyManager(JR.CONFIG, ['a', 'b', 'c']);
    T.ok(!d.inGrace(0.5), 'Lv1');
    T.ok(d.inGrace(10.5), 'Lv2 초반');
    T.ok(!d.inGrace(10.8), 'Lv2 grace 이후');
    T.ok(d.inGrace(100.3), 'Lv11 초반');
  });

  // ---------- 줄 속도 ----------
  T.add('speed: 계속 빨라지되 minPeriod 아래로 안 내려감, 튀지 않음', () => {
    const c = JR.CONFIG, d = new JR.DifficultyManager(c, []);
    T.near(d.ropePeriodAt(0), c.rope.startPeriod, 1e-12);
    let prev = Infinity;
    for (let t = 0; t <= 900; t += 0.05) {
      const p = d.ropePeriodAt(t);
      T.ok(p <= prev, 't=' + t.toFixed(2) + ' 느려짐');
      T.ok(p >= c.rope.minPeriod, 'min 이하');
      T.ok(prev === Infinity || prev - p < 0.01, '급변');
      prev = p;
    }
    T.ok(d.ropePeriodAt(80) - c.rope.minPeriod < 0.01, '80초 뒤 거의 최고 속도');
    const L = c.game.levelDuration, r = c.rope;
    for (let i = 1; i <= 5; i++) {
      T.near((d.ropePeriodAt(i * L) - r.minPeriod) / (d.ropePeriodAt((i - 1) * L) - r.minPeriod), 1 - r.levelSpeedGain, 1e-9, '레벨당 가속');
    }
    T.near(d.ropeSpeedAt(30), 1 / d.ropePeriodAt(30), 1e-12, 'speed = 1/period');
  });

  // ---------- 한 판 ----------
  function run(sim, bot, maxT) {
    while (!sim.finished && sim.t < maxT) sim.step(bot ? bot.command() : { move: 0, jump: false });
  }

  T.add('levelUp 이벤트: Lv1부터 순서대로, 등장 레벨엔 방해 요소 정보 포함', () => {
    const sim = new JR.Simulation(T.config(), { picks: ['speed', 'fake', 'consecutive'] });
    const ev = [];
    sim.bus.on('levelUp', (e) => ev.push(e));
    run(sim, new JR.Bot(sim, { wander: true }), 50.01);
    T.eq(ev.map((e) => e.level).join(), '1,2,3,4,5,6');
    T.eq(ev.map((e) => (e.unlock ? e.unlock.key : '-')).join(), '-,speed,fake,consecutive,-,-');
    ev.forEach((e) => T.near(e.t, Math.max((e.level - 1) * JR.CONFIG.game.levelDuration, 1 / 120), 1 / 120 + 1e-9, 'Lv' + e.level));
  });

  T.add('HP: 가만히 있으면 3번 맞고 GAME OVER, 무적 중 피격은 HP 안 깎임', () => {
    const sim = new JR.Simulation(T.config());
    const over = [];
    sim.bus.on('gameOver', (e) => over.push(e));
    run(sim, null, 60);
    T.ok(sim.finished, 'finished');
    T.eq(sim.hp, 0);
    T.eq(sim.stats.hits, 3);
    T.eq(over.length, 1);
    T.near(over[0].t, sim.t, 1e-12);
    const steps = sim.stepCount;
    sim.step({ move: 1, jump: true });
    T.eq(sim.stepCount, steps, '종료 후 진행 안 함');
  });

  T.add('HP: 2번 맞으면 HP 1, 게임 계속', () => {
    const sim = new JR.Simulation(T.config());
    const P = () => sim.rope.passes;
    // 첫 두 통과는 맞고 이후 정타이밍
    const bot = new JR.Bot(sim, { offset: (k) => (k < 2 ? -0.45 : 0) });
    run(sim, bot, 30);
    T.eq(sim.stats.hits, 2);
    T.eq(sim.hp, 1);
    T.ok(!sim.finished);
    T.ok(P().length > 20);
  });

  T.add('infinite: 정타이밍 봇은 10분(최고 속도 근처)까지 무피격 = 물리적으로 가능', () => {
    const sim = new JR.Simulation(T.config(), { seed: 7, picks: [] }); // 기본 줄만(방해 요소 포함 검증은 phase3)
    run(sim, new JR.Bot(sim, { wander: true }), 600);
    T.ok(!sim.finished, '안 끝남');
    T.eq(sim.stats.hits, 0);
    T.eq(sim.level, 61);
    const p = sim.rope.passes, n = p.length;
    T.ok(p[n - 1] - p[n - 2] < 0.76, '막판 주기=' + (p[n - 1] - p[n - 2]).toFixed(3));
    T.ok(sim.timeline.events.length < 200, '이벤트 큐가 계속 쌓이지 않음(' + sim.timeline.events.length + ')');
  });

  T.add('rope: 준비 회전 이후 실제 통과 간격 = 그 시각의 주기(방해 요소 없을 때)', () => {
    const sim = new JR.Simulation(T.config(), { picks: [] });
    run(sim, new JR.Bot(sim, {}), 120);
    const p = sim.rope.passes, d = sim.difficulty;
    const w = JR.CONFIG.rope.warmupPeriods.length;
    for (let k = w; k + 1 < p.length; k++) T.near(p[k + 1] - p[k], d.ropePeriodAt(p[k]), 1e-9, 'k=' + k);
  });
})(window.JR);
