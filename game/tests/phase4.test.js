// Phase 4: 점수·콤보·보너스, 등급, 피격 원인(팁), 오늘 랭킹
(function (JR) {
  'use strict';
  const T = JR.Test;
  const SC = JR.CONFIG.score;

  function play(opts, maxT, bot, mut) {
    const sim = new JR.Simulation(T.config(mut), opts);
    const log = { hits: [], pops: [], clears: [], dodged: [] };
    sim.bus.on('fallDodged', (e) => log.dodged.push(e.t));
    sim.bus.on('hit', (e) => log.hits.push(e));
    sim.bus.on('scorePop', (e) => log.pops.push(e));
    sim.bus.on('ropeClear', (e) => log.clears.push(e));
    const b = bot ? bot(sim) : new JR.Bot(sim, { wander: true });
    while (!sim.finished && sim.t < maxT) sim.step(b.command());
    return { sim: sim, log: log };
  }
  // 콤보 1..n 줄 점수 합(피격 없을 때)
  function ropeSum(n) {
    let s = 0;
    for (let k = 1; k <= n; k++) s += Math.round(SC.pass * JR.comboMult(SC, k));
    return s;
  }

  // ---------- 콤보·배율 ----------
  T.add('combo: 배율 = 10콤보마다 +0.5, 최대 3배', () => {
    const m = (c) => JR.comboMult(SC, c);
    T.eq(m(0), 1); T.eq(m(9), 1); T.eq(m(10), 1.5); T.eq(m(19), 1.5);
    T.eq(m(20), 2); T.eq(m(39), 2.5); T.eq(m(40), 3); T.eq(m(500), 3);
  });

  T.add('score: 무피격 60초 — 줄 점수 = Σ pass×배율, 콤보 = 성공 수, 보너스 = NEAR×50', () => {
    const r = play({ seed: 1, picks: [] }, 60);
    const s = r.sim.score, st = r.sim.stats;
    T.eq(st.hits, 0);
    T.ok(st.clears > 30, 'clears ' + st.clears);
    T.eq(s.combo, st.clears);
    T.eq(s.maxCombo, st.clears);
    T.eq(s.parts.rope, ropeSum(st.clears));
    T.eq(s.parts.bonus, st.near * SC.near);
    T.eq(s.score, s.parts.rope + s.parts.bonus);
    T.eq(r.log.pops.filter((p) => p.kind === 'combo').length, Math.floor(st.clears / SC.comboStep), 'N COMBO! 팝업');
  });

  T.add('score: 피격하면 콤보 0부터 다시, maxCombo 유지', () => {
    const r = play({ seed: 2, picks: [] }, 50, (sim) => new JR.Bot(sim, { offset: (k) => (k === 25 ? -0.45 : 0) }));
    const s = r.sim.score;
    T.eq(r.log.hits.length, 1);
    const tHit = r.log.hits[0].t;
    const before = r.log.clears.filter((c) => c.t < tHit).length;
    const after = r.log.clears.filter((c) => c.t > tHit).length;
    T.eq(s.maxCombo, Math.max(before, after));
    T.eq(s.combo, after);
    T.eq(s.parts.rope, ropeSum(before) + ropeSum(after));
  });

  T.add('score: 다중 줄 = 파란 줄도 1개당 1콤보', () => {
    const r = play({ seed: 1, picks: ['multi'] }, 90);
    const st = r.sim.stats;
    T.eq(st.hits, 0);
    T.ok(r.log.clears.filter((c) => c.ropeId !== 'main').length >= 3, '파란 줄 성공');
    T.eq(st.clears, st.jumps);
    T.eq(r.sim.score.combo, st.clears);
  });

  T.add('bonus: 낙하물 회피·가짜 줄 간파·연속 줄 완주·NEAR 전부 정확히 가산', () => {
    const r = play({ seed: 3, picks: ['falling', 'fake', 'consecutive'] }, 200);
    const s = r.sim.score, st = r.sim.stats;
    T.eq(st.hits, 0);
    T.ok(st.dodges > 0 && st.reads > 0 && s.bursts > 0, 'dodge ' + st.dodges + ' read ' + st.reads + ' burst ' + s.bursts);
    T.eq(s.parts.bonus, st.near * SC.near + st.dodges * SC.dodge + st.reads * SC.read + s.bursts * SC.burst);
    // 끝난 연속 줄 묶음 수 = 완주 보너스 수
    const done = r.sim.rope.marks.filter((m) => m.style === 'consec' && m.count === 1 && m.to < r.sim.t - 0.1).length;
    T.eq(s.bursts, done);
    T.eq(r.log.pops.filter((p) => p.kind === 'burst').length, s.bursts);
    // 한 번에 떨어진 낙하물 여러 개 = DODGE! 팝업 1번
    const volleys = new Set(r.log.dodged.map((t) => t.toFixed(6))).size;
    T.ok(volleys < st.dodges, '여러 개 낙하 있음 ' + volleys + '/' + st.dodges);
    T.eq(r.log.pops.filter((p) => p.kind === 'dodge').length, volleys);
  });

  T.add('bonus: 연속 줄 도중 맞으면 완주 보너스 없음', () => {
    const r = play({ seed: 3, picks: ['consecutive'] }, 150, (sim) => {
      const bot = new JR.Bot(sim, {});
      return {
        command() {
          const cmd = bot.command();
          if (cmd.jump) {
            const m = sim.rope.markAt(bot.lastTarget - 1e-6);
            if (m && m.style === 'consec' && m.count === 2) cmd.jump = false; // 끝에서 두 번째 일부러 놓침
          }
          return cmd;
        }
      };
    }, (c) => { c.game.hp = 99; });
    const warns = r.sim.rope.marks.filter((m) => m.style === 'consecWarn' && m.to < 140).length;
    T.ok(warns >= 3, 'bursts ' + warns);
    T.ok(r.log.hits.length >= warns, 'hits ' + r.log.hits.length);
    T.eq(r.sim.score.bursts, 0);
  });

  // ---------- 결과 확정·등급 ----------
  T.add('finalize: 생존 초 × 10 더함, 등급 결정, gameOver에 결과 포함', () => {
    const sim = new JR.Simulation(T.config(), { seed: 5 });
    let over = null, before = 0;
    sim.bus.on('hit', () => { before = sim.score.score; });
    sim.bus.on('gameOver', (e) => { over = e; });
    while (!sim.finished && sim.t < 120) sim.step({ move: 0, jump: false });
    T.ok(over, 'gameOver');
    const r = over.result;
    T.eq(r.parts.survival, Math.floor(over.t) * SC.survivalPerSec);
    T.eq(r.score, before + r.parts.survival);
    T.eq(r.grade.name, JR.gradeFor(JR.CONFIG, r.score).name);
    T.ok(sim.result === r && sim.score.finalize(999) === r, '한 번만 확정');
  });

  T.add('grade: 점수 구간', () => {
    const g = (s) => JR.gradeFor(JR.CONFIG, s).name;
    const G = JR.CONFIG.score.grades;
    for (let i = 1; i < G.length; i++) T.ok(G[i].min < G[i - 1].min, '내림차순');
    T.eq(G[G.length - 1].min, 0, '최하 등급은 0점부터');
    G.forEach((x) => { T.eq(g(x.min), x.name); if (x.min > 0) T.ok(g(x.min - 1) !== x.name); });
    T.eq(g(1e9), G[0].name);
  });

  T.add('determinism: 같은 시드·같은 입력 = 같은 점수', () => {
    const a = play({ seed: 8, picks: ['multi', 'speed', 'falling'] }, 120).sim.score;
    const b = play({ seed: 8, picks: ['multi', 'speed', 'falling'] }, 120).sim.score;
    T.eq(a.score, b.score);
    T.eq(a.maxCombo, b.maxCombo);
  });

  // ---------- 피격 원인 ----------
  function firstReason(opts, botFn, maxT, mut) {
    const r = play(opts, maxT || 40, botFn, mut);
    T.ok(r.log.hits.length > 0, '피격 없음');
    return r.log.hits[0].reason;
  }

  T.add('reason: 안 뜀 → noJump / 일찍(착지 후·하강 끝) → early / 늦게 → late', () => {
    const one = (jumps) => {
      const sim = new JR.Simulation(T.config(), { picks: [] });
      const P = sim.rope.passes[0];
      T.runScript(sim, 2.2, jumps.map((d) => P + d));
      T.eq(sim.stats.hits, 1, 'jumps ' + jumps);
      return sim.hitReasons[0];
    };
    T.eq(one([]), 'noJump');
    T.eq(one([-0.6]), 'early');   // 착지한 뒤 줄이 옴
    T.eq(one([-0.49]), 'early');  // 내려오다 발에 걸림
    T.eq(one([-0.01]), 'late');   // 줄이 이미 발밑
    T.eq(one([0.15]), 'late');
    T.eq(one([0.4]), 'noJump');   // 한참 뒤 점프 = 그냥 안 뜀
    // 봇 경로에서도 hit 이벤트에 reason이 붙음
    T.eq(firstReason({ seed: 1, picks: [] }, (sim) => new JR.Bot(sim, { offset: (k) => (k === 4 ? -0.36 : 0) })), 'early');
  });

  T.add('reason: 낙하물 → falling, 가짜 줄에 속음 → fake', () => {
    T.eq(firstReason({ seed: 6, picks: ['falling'] }, (sim) => new JR.Bot(sim, { noDodge: true }), 60), 'falling');

    const c = T.config((c) => { c.game.hp = 99; });
    const sim = new JR.Simulation(c, { seed: 4, picks: ['fake'] });
    const hits = [], fooled = [];
    sim.bus.on('hit', (e) => hits.push(e));
    sim.bus.on('fakePass', (e) => { if (e.fooled) fooled.push(e.t); });
    const real = new JR.Bot(sim, {});
    while (sim.t < 90) {
      const tNext = sim.t + sim.dt, T2 = c.player.airTime / 2;
      const fk = sim.timeline.events.find((e) => e.type === 'fakePass' && !e.resolved && e.t > tNext);
      let cmd = real.command();
      if (fk && fk.t - T2 <= tNext + 1e-9 && fk.t - T2 > tNext - sim.dt - 1e-9) cmd = { move: 0, jump: true };
      sim.step(cmd);
    }
    const afterFool = hits.filter((h) => fooled.some((f) => h.t - f >= 0 && h.t - f < 0.8));
    T.ok(afterFool.length > 0, '속은 뒤 피격');
    afterFool.forEach((h) => T.eq(h.reason, 'fake', '@' + h.t.toFixed(2)));
  });

  T.add('reason: 추가 줄 → multi, 빨간 구간 → speed, ×N 구간 → consec', () => {
    const sim = new JR.Simulation(T.config(), { seed: 2, picks: ['speed', 'consecutive'] });
    const bot = new JR.Bot(sim, {});
    while (sim.t < 120) sim.step(bot.command());
    const at = (style) => { const m = sim.rope.marks.find((x) => x.style === style); T.ok(m, style); return (m.from + m.to) / 2; };
    T.eq(JR.classifyHit(sim, { cause: 'rope', ropeId: 'multi#3', t: 10 }), 'multi');
    T.eq(JR.classifyHit(sim, { cause: 'rope', ropeId: 'main', t: at('speed') }), 'speed');
    T.eq(JR.classifyHit(sim, { cause: 'rope', ropeId: 'main', t: at('speedWarn') }), 'speed');
    T.eq(JR.classifyHit(sim, { cause: 'rope', ropeId: 'main', t: at('consec') }), 'consec');
    T.eq(JR.classifyHit(sim, { cause: 'falling', t: at('consec') }), 'falling');
  });

  T.add('reason: 팁 문구 전부 있음, 가장 많이 맞은 원인(동률이면 최근)', () => {
    JR.HIT_REASONS.forEach((k) => T.ok(typeof JR.TEXTS.tips[k] === 'string' && JR.TEXTS.tips[k].length > 0, k));
    T.eq(JR.mainReason(['early', 'noJump', 'early']), 'early');
    T.eq(JR.mainReason(['early', 'noJump']), 'noJump');
    T.eq(JR.mainReason([]), null);
  });

  // ---------- 오늘 랭킹 ----------
  function memStorage() {
    const m = {};
    return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m: m };
  }
  const DAY = new Date(2026, 11, 3, 14, 0, 0);

  T.add('records: 점수순 TOP 10, 순위 밖이면 null, 동점은 먼저 세운 기록이 위', () => {
    const rec = new JR.Records(JR.CONFIG, memStorage());
    const ranks = [];
    for (let i = 0; i < 12; i++) ranks.push(rec.add({ score: (i + 1) * 1000, t: 30, level: 2 }, DAY).rank);
    const list = rec.list(DAY);
    T.eq(list.length, 10);
    T.eq(list.map((r) => r.score / 1000).join(), '12,11,10,9,8,7,6,5,4,3');
    T.eq(ranks[11], 1);
    T.eq(rec.add({ score: 500 }, DAY).rank, null, '꼴찌보다 낮음');
    T.eq(rec.rankOf(5500, DAY), 8);
    const a = rec.add({ score: 8000 }, DAY), b = rec.add({ score: 8000 }, DAY);
    T.ok(a.rank < b.rank, '동점: 먼저 ' + a.rank + ' < 나중 ' + b.rank);
    T.eq(list[0].name, '???', '기본 이름');
  });

  T.add('records: 날짜별로 따로, 이름 변경, 이름 정리(영문 대문자·숫자 3자)', () => {
    const st = memStorage();
    const rec = new JR.Records(JR.CONFIG, st);
    const r = rec.add({ score: 3000 }, DAY);
    rec.add({ score: 9000 }, new Date(2026, 11, 4, 10, 0, 0));
    T.eq(rec.list(DAY).length, 1);
    T.ok('jumprope.rank.2026-12-03' in st.m && 'jumprope.rank.2026-12-04' in st.m, Object.keys(st.m).join());
    T.ok(rec.rename(r.id, 'KIM', DAY));
    T.eq(rec.list(DAY)[0].name, 'KIM');
    T.ok(!rec.rename('nope', 'X', DAY));
    T.eq(JR.Records.cleanName('ab-c9z!', 3), 'ABC');
    T.eq(JR.Records.cleanName('한글x1', 3), 'X1');
    T.eq(JR.Records.dateKey(DAY), '2026-12-03');
    // 다시 열어도(새 인스턴스) 남아 있음
    T.eq(new JR.Records(JR.CONFIG, st).list(DAY)[0].name, 'KIM');
  });

  T.add('records: 저장소 오류·깨진 데이터에도 게임은 계속(메모리로 대체)', () => {
    const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
    const rec = new JR.Records(JR.CONFIG, broken);
    T.eq(rec.add({ score: 100 }, DAY).rank, 1);
    T.eq(rec.add({ score: 200 }, DAY).rank, 1);
    T.eq(rec.list(DAY).length, 2);
    const none = new JR.Records(JR.CONFIG, null);
    T.eq(none.add({ score: 1 }, DAY).rank, 1);
    const st = memStorage();
    st.m['jumprope.rank.2026-12-03'] = '{not json';
    T.eq(new JR.Records(JR.CONFIG, st).list(DAY).length, 0);
    st.m['jumprope.rank.2026-12-03'] = '[{"score":"x"},null,{"score":5,"name":"A","id":"1","at":1}]';
    T.eq(new JR.Records(JR.CONFIG, st).list(DAY).length, 1);
  });
})(window.JR);
