// Phase 3: 방해 요소 5종, 회피 가능성 검증기, 생성/판정 분리
(function (JR) {
  'use strict';
  const T = JR.Test;
  const V = JR.FeasibilityValidator;
  const KEYS = JR.CONFIG.obstacles.catalog.map((c) => c.key);

  // 봇으로 maxT초까지(또는 게임 오버까지) 플레이. 피격 원인 기록.
  function play(opts, maxT, botOpts, mut) {
    const sim = new JR.Simulation(T.config(mut), opts);
    const log = { hits: [], volleys: [], fakes: [], planned: [] };
    sim.bus.on('hit', (e) => log.hits.push(e));
    sim.bus.on('fallVolley', (e) => log.volleys.push(e));
    sim.bus.on('fakePass', (e) => log.fakes.push(e));
    sim.bus.on('obstaclePlanned', (e) => log.planned.push(e));
    const bot = new JR.Bot(sim, botOpts || { wander: true });
    while (!sim.finished && sim.t < maxT) sim.step(bot.command());
    return { sim: sim, log: log };
  }
  const hitText = (hits) => hits.slice(0, 3).map((h) => h.cause + '@' + h.t.toFixed(2)).join(', ');

  // 메인+추가 줄의 진짜 통과 시각 전부(정렬)
  function requiredTimes(sim) {
    return sim.timeline.events.filter((e) => e.type === 'ropePass').map((e) => e.t).sort((a, b) => a - b);
  }

  // ---------- 검증기 ----------
  T.add('validator: 박자 간격은 0(동시) 또는 ≥ sepMin만 허용', () => {
    const v = new V(JR.CONFIG), s = v.sepMin;
    T.near(s, 0.58, 1e-9);
    T.ok(v.checkBeats(0, [s, 2 * s]), '딱 sepMin');
    T.ok(v.checkBeats(0, [1, 1, 2]), '동시(한 번에)');
    T.ok(!v.checkBeats(0, [s - 0.01]), 'sepMin 미만');
    T.ok(!v.checkBeats(0, [1, 1.2]), '애매한 간격');
    T.ok(!v.checkBeats(1, [0.9]), '과거');
  });

  T.add('validator: 낙하물 — 안전 구역 없음/도달 불가면 거부', () => {
    const v = new V(JR.CONFIG), pc = JR.CONFIG.player;
    T.ok(v.checkVolley([640], 640, 1.2), '머리 위 1개: 피할 수 있음');
    T.ok(!v.checkVolley([500, 600, 700, 790], 640, 1.2), '범위 전체 덮음');
    T.ok(!v.checkVolley([560, 640, 720], 640, 0.35), '시간 부족(반응 0.3초)');
    const segs = V.safeSegments([[400, 520], [700, 900]], pc.minX, pc.maxX);
    T.eq(JSON.stringify(segs), JSON.stringify([[520, 700]]));
  });

  T.add('config: 방해 요소 검증 항목(박자 하한·낙하 겹침·모듈 존재)', () => {
    T.eq(JR.validateConfig(JR.CONFIG).length, 0);
    T.ok(JR.validateConfig(T.config((c) => { c.obstacles.multi.countMin = 0; })).length > 0, 'multi');
    T.ok(JR.validateConfig(T.config((c) => { c.obstacles.consecutive.intervalEnd = 0.5; })).length > 0, 'consec');
    T.ok(JR.validateConfig(T.config((c) => { c.obstacles.falling.intervalEnd = 1.0; })).length > 0, 'falling');
    T.ok(JR.validateConfig(T.config((c) => { c.obstacles.catalog.push({ key: 'reverse', name: 'x' }); })).length > 0, '모듈 없는 키');
    KEYS.forEach((k) => T.ok(JR.Obstacles.get(k), k + ' 모듈'));
  });

  // ---------- 종류별: 등장 시점·회피 가능 ----------
  KEYS.forEach((key) => {
    T.add(key + ': Lv2 전엔 없음, 이후 등장, 정타이밍 봇 300초 무피격(시드 3개)', () => {
      [1, 2, 3].forEach((seed) => {
        const r = play({ seed: seed, picks: [key] }, 300);
        T.eq(r.log.hits.length, 0, 'seed ' + seed + ' 피격: ' + hitText(r.log.hits));
        const appear = key === 'falling' ? r.log.volleys.map((v) => v.t) : r.log.planned.map((p) => p.from);
        T.ok(appear.length >= 5, 'seed ' + seed + ' 등장 ' + appear.length + '회');
        T.ok(Math.min.apply(null, appear) >= JR.CONFIG.game.levelDuration + JR.CONFIG.game.levelGrace - 1e-9, '첫 등장 ' + Math.min.apply(null, appear).toFixed(2));
        T.eq(r.sim.planner.stats.rejected, 0, '검증 거부');
      });
    });
  });

  T.add('조합: 10가지 3종 조합 × 시드 2개 × 200초 — 봇 무피격, 회피 불가 패턴 0', () => {
    const combos = [];
    for (let a = 0; a < 5; a++) for (let b = a + 1; b < 5; b++) for (let c = b + 1; c < 5; c++) combos.push([KEYS[a], KEYS[b], KEYS[c]]);
    T.eq(combos.length, 10);
    combos.forEach((picks) => [11, 12].forEach((seed) => {
      const r = play({ seed: seed, picks: picks }, 200);
      T.eq(r.log.hits.length, 0, picks.join('+') + ' seed ' + seed + ': ' + hitText(r.log.hits));
      // 전체 박자 재검증: 0 또는 ≥ sepMin
      const v = new V(JR.CONFIG);
      T.ok(v.checkBeats(-Infinity, requiredTimes(r.sim)), picks.join('+') + ' 박자 위반');
    }));
  });

  T.add('grace: 레벨 업 직후 보호 시간 안에는 새 방해 요소가 시작되지 않음', () => {
    const r = play({ seed: 5, picks: ['multi', 'fake', 'falling'] }, 240);
    const g = JR.CONFIG.game.levelGrace, L = JR.CONFIG.game.levelDuration;
    const inGrace = (t) => { const s = Math.floor(t / L) * L; return s > 0 && t - s < g; };
    r.log.planned.forEach((p) => T.ok(!inGrace(p.from), p.key + ' @' + p.from.toFixed(2)));
    r.log.volleys.forEach((v) => T.ok(!inGrace(v.t), 'falling @' + v.t.toFixed(2)));
  });

  T.add('determinism: 같은 시드 = 같은 패턴(박자·낙하 위치)', () => {
    const sig = (seed) => {
      const r = play({ seed: seed, picks: ['falling', 'multi', 'consecutive'] }, 120);
      return JSON.stringify([requiredTimes(r.sim).map((t) => t.toFixed(6)), r.log.volleys.map((v) => v.xs.map((x) => x.toFixed(3)))]);
    };
    T.eq(sig(9), sig(9));
    T.ok(sig(9) !== sig(10), '다른 시드면 다름');
  });

  // ---------- 다중 줄 ----------
  T.add('multi: 다양한 주기·강도·시드에서 반 주기 목표와 물리적 하한 보장', () => {
    const cfg = JR.CONFIG, m = cfg.obstacles.multi, sep = new V(cfg).sepMin;
    const mod = JR.Obstacles.get('multi');
    const sig = (P, I, seed) => {
      const c = mod.build({ t0: 30, P: P, I: I, rng: new JR.Rng(seed), cfg: cfg, sepMin: sep });
      T.ok(c, '청크 생성');
      const seq = [30].concat(c.main, c.extras[0].passes).sort((a,b) => a-b);
      T.ok(new V(cfg).checkBeats(-Infinity, seq), '최소 점프 간격');
      const target = Math.max(P / 2, sep + m.gapReserve);
      const gaps = seq.slice(1).map((t,i) => t-seq[i]);
      gaps.forEach(g => T.ok(g >= sep-1e-9 && g < P, '안전 엇박'));
      T.near((seq[seq.length-1]-seq[0])/gaps.length, target, 1e-9);
      return JSON.stringify(gaps);
    };
    for (const P of [0.7, 0.8, 1, 1.26, 1.5, 1.8]) for (const I of [0, 0.5, 1]) {
      for (let seed=0; seed<100; seed++) T.eq(sig(P,I,seed),sig(P,I,seed));
      T.ok(sig(P,I,1) !== sig(P,I,2), '시드별 엇박 변화');
    }
  });

  // 다중 줄 청크마다: 파란 줄 + 그 구간 메인 통과 + 직전·직후 메인 통과
  function multiChunks(seed, maxT) {
    const sim = new JR.Simulation(T.config(), { seed: seed, picks: ['multi'] });
    const ropes = [];
    const add = sim.addExtraRope.bind(sim);
    sim.addExtraRope = (r) => { ropes.push(r); add(r); };
    const bot = new JR.Bot(sim, { wander: true });
    while (!sim.finished && sim.t < maxT) sim.step(bot.command());
    const mp = sim.rope.passes;
    return {
      sim: sim,
      chunks: ropes.filter((r) => r.passes[r.passes.length - 1] + 3 < sim.t).map((r) => {
        const b = r.passes;
        const i0 = sim.rope.indexAt(b[0]);                 // 직전 메인(t0)
        const iEnd = sim.rope.indexAt(r.visibleTo + 1e-9); // 마지막 메인
        const last = mp[iEnd];
        // 다음 박자 = 메인이든 다음 다중 줄의 파란 줄이든 가장 먼저 오는 통과
        let next = mp[iEnd + 1], prev = mp[i0 - 1];
        ropes.forEach((o) => o.passes.forEach((t) => {
          if (t > last + 1e-9 && t < next) next = t;
          if (t < mp[i0] - 1e-9 && t > prev) prev = t;
        }));
        return { rope: r, b: b, t0: mp[i0], prev: prev, main: mp.slice(i0 + 1, iEnd + 1), next: next };
      }),
      ropes: ropes
    };
  }

  T.add('multi: 빠른 무작위 엇박, 물리적 하한·기본 주기 상한 지킴', () => {
    const d = new JR.DifficultyManager(JR.CONFIG, ['multi']);
    let maxN = 0;
    [1, 2, 3].forEach((seed) => {
      const r = multiChunks(seed, 300);
      T.ok(r.chunks.length >= 5, 'seed ' + seed + ' chunks ' + r.chunks.length);
      T.eq(r.sim.stats.hits, 0);
      T.ok(Math.abs(r.sim.stats.clears - r.sim.stats.jumps) <= 1, '줄 하나에 점프 하나(끝 순간 공중 1개 차이 허용)');
      r.chunks.forEach((c, ci) => {
        const tag = 'seed ' + seed + ' #' + ci + ' ';
        const P = d.ropePeriodAt(c.t0), cfg = JR.CONFIG, m = cfg.obstacles.multi;
        const sep = new V(cfg).sepMin, beat = Math.max(P / 2, sep + m.gapReserve);
        T.eq(c.main.length, c.b.length, tag + '메인·파랑 같은 수');
        maxN = Math.max(maxN, c.b.length);
        // 메인(t0) → 파랑 → 메인 → 파랑 … → 메인: 교대, 개별 간격은 엇박
        const seq = [c.t0];
        for (let i = 0; i < c.b.length; i++) { seq.push(c.b[i]); seq.push(c.main[i]); }
        const gaps = seq.slice(1).map((t, i) => t - seq[i]);
        gaps.forEach((g, i) => {
          T.ok(g >= sep - 1e-9 && g <= P * m.maxGapRatio + 1e-9, tag + 'gap ' + i + ': ' + g);
          T.ok(Math.abs(g - beat) > 0.001, tag + '정박 금지');
        });
        T.ok(new Set(gaps.map((g) => Math.round(g * 10000))).size > 2, tag + '매 회전 엇박 변화');
        for (let i = 0; i < gaps.length; i += 2) T.near(gaps[i] + gaps[i+1], 2 * beat, 1e-9, tag + '한 회전 평균');
        T.ok(c.t0 - c.prev >= sep - 1e-9 && c.next - seq[seq.length - 1] >= sep - 1e-9, tag + '전환 안전');
        // 파란 줄: 머리 위에서 나타나 머리 위에서 사라짐(사라질 때 메인과 안 겹침)
        const rope = c.rope, rc = JR.CONFIG.rope, head = JR.CONFIG.view.groundY - JR.CONFIG.player.height;
        T.near(rope.visibleTo, c.main[c.main.length - 1], 1e-9, tag + '메인 마지막 통과 때 사라짐');
        T.near(rope.angleAt(rope.visibleTo), Math.PI, 1e-6, tag + '사라질 때 머리 위');
        if (rope.fadeIn) T.near(rope.visibleFrom, c.t0 - JR.CONFIG.obstacles.multi.previewTime, 1e-9, tag + '예고');
        else {
          // 이어 돌기: 직전 파란 줄이 머리 위에서 사라지는 순간 그 자리에서 시작
          const before = r.ropes.find((o) => Math.abs(o.visibleTo - rope.visibleFrom) < 1e-9 && o !== rope);
          T.ok(before && !before.fadeOut, tag + '이어 돌기 짝');
          T.near(rope.visibleFrom, c.t0, 1e-9);
          T.near(before.angleAt(c.t0), rope.angleAt(c.t0), 1e-6, tag + '같은 자리');
        }
        const fadeWin = [[rope.visibleFrom, c.t0], [rope.visibleTo - 0.15, rope.visibleTo]];
        fadeWin.forEach((w) => {
          for (let t = w[0]; t <= w[1] + 1e-9; t += 0.01) {
            const y = JR.RopeGeometry.yAt(rc, 640, rope.angleAt(t));
            T.ok(y < head, tag + '나타남/사라짐 중 머리 위 @' + t.toFixed(2) + ' y=' + y.toFixed(1));
          }
        });
      });
    });
    T.eq(maxN, JR.CONFIG.obstacles.multi.countMax, '강해지면 최대 길이');
  });

  T.add('multi: 파란 줄은 언제나 1개만 보임(연달아 나와도 안 겹침), 이어 돌기도 실제로 나옴', () => {
    let conts = 0;
    [1, 2, 3].forEach((seed) => {
      const r = multiChunks(seed, 400); // OVERTIME(쉬는 회전 0) 포함
      conts += r.ropes.filter((o) => !o.fadeIn).length;
      for (let t = 20; t < r.sim.t; t += 0.02) {
        const vis = r.ropes.filter((o) => t > o.visibleFrom + 1e-9 && t < o.visibleTo - 1e-9).length;
        T.ok(vis <= 1, 'seed ' + seed + ' @' + t.toFixed(2) + ' 파란 줄 ' + vis + '개');
      }
    });
    T.ok(conts > 0, '이어 돌기 ' + conts);
  });

  T.add('multi: 첫 등장 = 가장 짧은 패턴, 파란 줄은 메인 사이 엇박', () => {
    const r = multiChunks(1, 60);
    const c = r.chunks[0];
    T.eq(c.b.length, JR.CONFIG.obstacles.multi.countMin);
    T.ok(c.b[0] > c.t0 && c.b[0] < c.main[0]);
    T.near(c.rope.startTime, c.t0, 1e-12);
  });

  // ---------- 가짜 줄 ----------
  T.add('fake: 충돌 없음 — 가짜에 속아 뛰면 진짜 줄에 맞고, 무시하면 무사', () => {
    // 속는 플레이어: 진짜 줄 대신 가짜 통과에 맞춰 점프
    const c = T.config((c) => { c.game.hp = 99; });
    const sim = new JR.Simulation(c, { seed: 4, picks: ['fake'] });
    const hits = [], fakes = [];
    sim.bus.on('hit', (e) => hits.push(e));
    sim.bus.on('fakePass', (e) => fakes.push(e));
    const real = new JR.Bot(sim, {});
    while (sim.t < 90) {
      const tNext = sim.t + sim.dt, T2 = c.player.airTime / 2;
      const fk = sim.timeline.events.find((e) => e.type === 'fakePass' && !e.resolved && e.t > tNext);
      let cmd = real.command();
      if (fk && fk.t - T2 <= tNext + 1e-9 && fk.t - T2 > tNext - sim.dt - 1e-9) cmd = { move: 0, jump: true };
      sim.step(cmd);
    }
    T.ok(fakes.length >= 5, 'fake ' + fakes.length);
    T.ok(fakes.some((f) => f.fooled), '속은 기록');
    T.ok(hits.length > 0, '속으면 맞음');
    T.ok(hits.every((h) => h.ropeId === 'main'), '맞은 건 전부 진짜 줄(가짜는 충돌 없음)');

    const ok = play({ seed: 4, picks: ['fake'] }, 90);
    T.eq(ok.log.hits.length, 0, '무시하면 무사');
    T.ok(ok.log.fakes.length >= 5 && ok.log.fakes.every((f) => !f.fooled), '전부 read');
  });

  // ---------- 빠른 줄 ----------
  T.add('speed: 빨간 경고 1회전 후, 그 시각 기본 주기보다 빠른 회전이 연속', () => {
    const r = play({ seed: 2, picks: ['speed'] }, 90);
    const rope = r.sim.rope, d = r.sim.difficulty;
    const sp = rope.marks.filter((m) => m.style === 'speed');
    T.ok(sp.length >= 3, 'speed 구간 ' + sp.length);
    sp.forEach((m) => {
      T.ok(rope.marks.some((w) => w.style === 'speedWarn' && Math.abs(w.to - m.from) < 1e-9), '앞에 경고');
      const inside = rope.passes.filter((p) => p > m.from + 1e-9 && p <= m.to + 1e-9);
      T.ok(inside.length >= 3, '빠른 회전 ' + inside.length);
      const P = d.ropePeriodAt(m.from);
      for (let i = 1; i < inside.length; i++) T.ok(inside[i] - inside[i - 1] < P - 0.05, '더 빠름');
    });
  });

  // ---------- 연속 줄 ----------
  T.add('consecutive: ×N 표시 → N번 같은 간격 → 쉬는 회전, 카운트 감소', () => {
    const r = play({ seed: 3, picks: ['consecutive'] }, 90);
    const marks = r.sim.rope.marks;
    const warns = marks.filter((m) => m.style === 'consecWarn');
    T.ok(warns.length >= 3, 'burst ' + warns.length);
    warns.forEach((w) => {
      const burst = marks.slice(marks.indexOf(w) + 1, marks.indexOf(w) + 1 + w.count);
      T.ok(burst.every((m) => m.style === 'consec'), '연속 구간');
      T.eq(burst.length, w.count, '횟수');
      const lens = burst.map((m) => Math.round((m.to - m.from) * 1e6));
      T.ok(lens.every((l) => l === lens[0]), '간격 일정');
      T.eq(burst.map((m) => m.count).join(), Array.from({ length: w.count }, (_, i) => w.count - i).join(), '카운트');
      T.ok(lens[0] / 1e6 >= new V(JR.CONFIG).sepMin - 1e-9, '물리적으로 가능');
    });
    T.eq(warns[0].count, JR.CONFIG.obstacles.consecutive.countMin, '첫 등장 = 가장 쉬운 ×3');
  });

  T.add('구분: 다중 줄 = 두 줄·무작위 엇박 / 연속 줄 = 한 줄·×N·일정한 연타', () => {
    const d = new JR.DifficultyManager(JR.CONFIG, []);
    const m = multiChunks(1, 60).chunks[0];
    const c = play({ seed: 1, picks: ['consecutive'] }, 45);
    const w = c.sim.rope.marks.find((x) => x.style === 'consecWarn');
    const cp = c.sim.rope.marks.slice(c.sim.rope.marks.indexOf(w) + 1, c.sim.rope.marks.indexOf(w) + 1 + w.count); // 첫 묶음
    T.ok(m.rope.id.indexOf('multi') === 0, '다중: 추가 줄');
    T.ok(m.b[0] - m.t0 < d.ropePeriodAt(m.t0), '다중: 더 빠름');
    T.ok(Math.abs((m.b[0] - m.t0) - (m.main[0] - m.b[0])) > 0.01, '다중: 엇박');
    T.ok(!c.sim.timeline.events.some((e) => e.ropeId && e.ropeId !== 'main'), '연속: 줄 하나');
    const iv = cp[0].to - cp[0].from;
    T.ok(iv < d.ropePeriodAt(w.from) - 0.05, '연속: 평소보다 빠름 ' + iv.toFixed(3) + ' vs ' + d.ropePeriodAt(w.from).toFixed(3));
    cp.forEach((x) => T.near(x.to - x.from, iv, 1e-9, '연속: 간격 일정'));
  });

  // ---------- 낙하물 ----------
  T.add('falling: 처음엔 1개가 머리 근처, 강해지면 여러 개 무작위', () => {
    const r = play({ seed: 6, picks: ['falling'] }, 400);
    const f = JR.CONFIG.obstacles.falling;
    const first = r.log.volleys[0];
    T.ok(first.targeted && first.count === 1, '첫 낙하 = 머리 근처 1개');
    T.ok(r.log.volleys.slice(-10).some((v) => v.count >= 2 && !v.targeted), '나중엔 여러 개 무작위');
    const gaps = [];
    for (let i = 1; i < r.log.volleys.length; i++) gaps.push(r.log.volleys[i].t - r.log.volleys[i - 1].t);
    T.ok(gaps[gaps.length - 1] < gaps[0], '간격이 짧아짐');
    T.ok(gaps.every((g) => g >= f.warnStart + f.fallTime - 1e-9), '낙하끼리 안 겹침');
  });

  T.add('falling: 안 움직이면 머리 근처 낙하물에 맞음(점프로는 못 피함), 판정 = 낙하물 크기', () => {
    // 줄은 정확히 넘지만 좌우 이동은 안 하는 봇
    const r = play({ seed: 6, picks: ['falling'] }, 60, { noDodge: true });
    T.ok(r.log.hits.length > 0 && r.log.hits.every((h) => h.cause === 'falling'), hitText(r.log.hits));
    // 피격 순간 낙하물과 플레이어가 실제로 겹쳐 있었는지(그려진 크기 기준)
    const o = r.sim.falls.concat([]).find((x) => x.hitAt !== null) || null;
    if (o) {
      const pc = JR.CONFIG.player;
      T.ok(Math.abs(o.x - 640) < o.r + pc.width / 2 + JR.CONFIG.obstacles.falling.targetJitter + 1, '머리 근처');
    }
  });
})(window.JR);
