// Phase 1: 루프, 점프, 이동, 줄, 충돌, 프레임 독립성
(function (JR) {
  'use strict';
  const T = JR.Test;

  const runScript = (...a) => T.runScript(...a);

  function collect(sim) {
    const log = [];
    sim.bus.on('jump', (e) => log.push('J' + e.t.toFixed(6)));
    sim.bus.on('ropeClear', (e) => log.push('C' + e.index + (e.near ? 'n' : '')));
    sim.bus.on('hit', (e) => log.push('H' + e.t.toFixed(6)));
    return log;
  }

  // ---------- 고정 스텝 ----------
  T.add('stepper: 30/60/144fps 모두 10초 = 1200스텝', () => {
    [30, 60, 144].forEach((fps) => {
      const s = new JR.FixedStepper(1 / 120, 0.25);
      let n = 0;
      for (let i = 0; i < fps * 10; i++) n += s.advance(1 / fps);
      T.eq(n, 1200, fps + 'fps');
    });
  });

  T.add('stepper: 1초 멈춤 프레임은 0.25초로 제한', () => {
    const s = new JR.FixedStepper(1 / 120, 0.25);
    T.eq(s.advance(1.0), 30);
  });

  // ---------- 플레이어 ----------
  T.add('player: 최고점 = jumpHeight, airTime 후 착지', () => {
    const c = T.config();
    const p = new JR.Player(c.player);
    p.jumpStart = 0;
    T.near(p.heightAt(c.player.airTime / 2), c.player.jumpHeight, 1e-9);
    T.eq(p.heightAt(c.player.airTime), 0);
    T.eq(p.heightAt(c.player.airTime + 0.1), 0);
  });

  T.add('player: 공중 추가 입력 무시(무한 점프 없음)', () => {
    const sim = new JR.Simulation(T.config());
    runScript(sim, 1.0, [0.1, 0.3, 0.35]); // 0.3, 0.35는 착지(0.6) 0.1초 전보다 이름
    T.eq(sim.stats.jumps, 1);
  });

  T.add('player: 착지 0.1초 이내 입력은 착지 즉시 점프(버퍼)', () => {
    const sim = new JR.Simulation(T.config());
    const starts = [];
    sim.bus.on('jump', (e) => starts.push(e.t));
    runScript(sim, 1.5, [0.1, 0.55]); // 첫 점프 착지 0.6
    T.eq(starts.length, 2);
    T.near(starts[1], 0.1 + sim.cfg.player.airTime, sim.dt + 1e-9, '두 번째 점프 시각');
  });

  T.add('player: 이동 속도·범위 제한', () => {
    const c = T.config((c) => { c.game.hp = 99; }); // 점프 안 하므로 HP 넉넉히
    const sim = new JR.Simulation(c);
    runScript(sim, 0.25, [], () => 1);
    T.near(sim.player.x, c.player.startX + c.player.moveSpeed * 0.25, 1e-6, '0.25초 이동량');
    runScript(sim, 5, [], () => 1);
    T.eq(sim.player.x, c.player.maxX);
    runScript(sim, 10, [], () => -1);
    T.eq(sim.player.x, c.player.minX);
  });

  // ---------- 줄 ----------
  T.add('rope geometry: 바닥/머리 위/손잡이 위치', () => {
    const rc = JR.CONFIG.rope, G = JR.RopeGeometry;
    const mid = (rc.leftHandX + rc.rightHandX) / 2;
    T.near(G.yAt(rc, mid, 0), rc.handY + rc.swing, 1e-9, '바닥');
    T.near(G.yAt(rc, mid, Math.PI), rc.handY - rc.swing, 1e-9, '머리 위');
    T.near(G.yAt(rc, rc.leftHandX, 0), rc.handY, 1e-9, '손잡이');
    T.ok(G.yAt(rc, mid, 0) < JR.CONFIG.view.groundY, '줄 바닥은 땅 위');
  });

  T.add('rope geometry: 렌더러 베지어 = 판정 곡선', () => {
    const rc = JR.CONFIG.rope, G = JR.RopeGeometry;
    [0, 0.7, 2.0, Math.PI].forEach((th) => {
      const cy = G.controlY(rc, th);
      [0.1, 0.3, 0.5, 0.8].forEach((u) => {
        const bez = (1 - u) * (1 - u) * rc.handY + 2 * u * (1 - u) * cy + u * u * rc.handY;
        const x = rc.leftHandX + u * (rc.rightHandX - rc.leftHandX);
        T.near(G.yAt(rc, x, th), bez, 1e-9);
      });
    });
  });

  T.add('rope angle: 시작=머리 위, 통과 시각=바닥, 통과 사이 중간=머리 위', () => {
    const sim = new JR.Simulation(T.config());
    runScript(sim, 8, []); // 통과 시각을 충분히 생성
    const r = sim.rope, p = r.passes;
    T.near(r.angleAt(0), Math.PI, 1e-9, '시작');
    for (let i = 0; i < 4; i++) {
      const a = r.angleAt(p[i]);
      T.ok(a < 1e-9 || Math.abs(a - 2 * Math.PI) < 1e-9, '통과 ' + i + ' θ=' + a);
      T.near(r.angleAt((p[i] + p[i + 1]) / 2), Math.PI, 1e-9, '중간 ' + i);
    }
  });

  T.add('rope: 준비 회전은 느리고 이후 단계 주기', () => {
    const c = T.config();
    const sim = new JR.Simulation(c);
    runScript(sim, 12, []);
    const p = sim.rope.passes;
    T.near(p[0], c.rope.firstPassDelay, 1e-9);
    c.rope.warmupPeriods.forEach((w, i) => T.near(p[i + 1] - p[i], w, 1e-9));
    const k = c.rope.warmupPeriods.length;
    T.near(p[k + 1] - p[k], sim.difficulty.ropePeriodAt(p[k]), 1e-9);
  });

  // ---------- 충돌 ----------
  T.add('collision: 가만히 서 있으면 첫 통과에서 피격', () => {
    const sim = new JR.Simulation(T.config());
    runScript(sim, 2.0, []);
    T.eq(sim.stats.hits, 1);
    T.eq(sim.stats.clears, 0);
  });

  T.add('collision: 정타이밍(통과 - airTime/2) 점프 성공', () => {
    const sim = new JR.Simulation(T.config());
    const P = sim.rope.passes[0];
    runScript(sim, 2.0, [P - sim.cfg.player.airTime / 2]);
    T.eq(sim.stats.hits, 0);
    T.eq(sim.stats.clears, 1);
    T.eq(sim.stats.near, 0);
  });

  T.add('collision: 너무 일찍 뛰면(착지 후 통과) 피격', () => {
    const sim = new JR.Simulation(T.config());
    const P = sim.rope.passes[0];
    runScript(sim, 2.0, [P - 0.6]);
    T.eq(sim.stats.hits, 1);
  });

  T.add('collision: 너무 늦게 뛰면 피격', () => {
    const sim = new JR.Simulation(T.config());
    const P = sim.rope.passes[0];
    runScript(sim, 2.0, [P - 0.01]);
    T.eq(sim.stats.hits, 1);
  });

  T.add('collision: 아슬아슬하게 넘으면 Near Miss', () => {
    const sim = new JR.Simulation(T.config());
    const P = sim.rope.passes[0];
    runScript(sim, 2.0, [P - 0.05]);
    T.eq(sim.stats.hits, 0, '피격 없음');
    T.eq(sim.stats.near, 1, 'near');
  });

  T.add('collision: 가장자리는 줄이 높아서 같은 점프도 피격(판정=시각)', () => {
    const c = T.config();
    const center = new JR.Simulation(c);
    const P = center.rope.passes[0];
    runScript(center, 2.0, [P - 0.05]);
    T.eq(center.stats.hits, 0, '가운데');

    const edge = new JR.Simulation(c);
    runScript(edge, 2.0, [P - 0.05], () => -1); // 왼쪽 끝까지 이동
    T.eq(edge.player.x, c.player.minX);
    T.eq(edge.stats.hits, 1, '가장자리');
  });

  T.add('collision: 피격 후 무적 동안 지나간 줄은 무시', () => {
    const c = T.config((c) => { c.rope.warmupPeriods = []; T.flatPeriod(c, 0.8); });
    const sim = new JR.Simulation(c); // 통과 1.6, 2.4, 3.2, 4.0
    runScript(sim, 4.1, []);
    T.eq(sim.stats.hits, 2);
    T.eq(sim.stats.ignored, 2);
  });

  // ---------- 프레임 독립성 ----------
  function playWithFrames(frameGen) {
    const sim = new JR.Simulation(T.config((c) => { c.game.hp = 99; }));
    const log = collect(sim);
    // 5번째 통과마다 일부러 일찍 뛰어서 피격도 섞음
    const bot = new JR.Bot(sim, { wander: true, offset: (k) => (k % 5 === 4 ? -0.4 : 0) });
    const st = new JR.FixedStepper(sim.dt, sim.cfg.sim.maxFrameDt);
    let guard = 0;
    while (sim.t < 30 && !sim.finished && guard++ < 100000) {
      const n = st.advance(frameGen());
      for (let i = 0; i < n; i++) sim.step(bot.command());
    }
    log.push('X' + sim.player.x.toFixed(6));
    return log;
  }

  T.add('frame independence: 30/60/144fps·불규칙 프레임 결과 동일', () => {
    const base = playWithFrames(() => 1 / 60);
    T.ok(base.some((s) => s[0] === 'H'), '피격 포함');
    T.ok(base.some((s) => s[0] === 'C'), '성공 포함');
    const b = JSON.stringify(base);
    T.eq(JSON.stringify(playWithFrames(() => 1 / 30)), b, '30fps');
    T.eq(JSON.stringify(playWithFrames(() => 1 / 144)), b, '144fps');
    const rng = new JR.Rng(42);
    T.eq(JSON.stringify(playWithFrames(() => (rng.next() < 0.02 ? 0.4 : (0.5 + rng.next()) / 60))), b, '불규칙');
  });

  T.add('bot: 정확한 타이밍이면 60초 무피격(좌우 이동 포함)', () => {
    const sim = new JR.Simulation(T.config());
    const bot = new JR.Bot(sim, { wander: true });
    while (sim.t < 60) sim.step(bot.command());
    T.eq(sim.stats.hits, 0);
    T.ok(sim.stats.clears >= 45, 'clears=' + sim.stats.clears);
  });
})(window.JR);
