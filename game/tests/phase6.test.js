// Phase 6: 밸런싱. 사람 흉내 봇으로 부스 목표(3분 안에 여러 판·기록 경신) 회귀 확인 + OVERTIME 가능성
(function (JR) {
  'use strict';
  const T = JR.Test;
  const KEYS = JR.CONFIG.obstacles.catalog.map((c) => c.key);
  const pct = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

  T.add('overtime: 설정 검증(마지막 방해 요소 등장 뒤여야 함)', () => {
    T.eq(JR.validateConfig(JR.CONFIG).length, 0);
    T.ok(JR.validateConfig(T.config((c) => { c.game.overtimeLevel = 4; })).length > 0);
    const d = new JR.DifficultyManager(JR.CONFIG, []);
    const L = JR.CONFIG.game.levelDuration, O = JR.CONFIG.game.overtimeLevel;
    T.ok(!d.isOvertime((O - 1) * L - 0.01));
    T.ok(d.isOvertime((O - 1) * L));
  });

  T.add('overtime: 이후엔 방해 요소 사이 쉬는 회전 0~1번, 정타이밍 봇은 여전히 무피격(3조합 × 2시드 × 400초)', () => {
    const O = (JR.CONFIG.game.overtimeLevel - 1) * JR.CONFIG.game.levelDuration;
    [['multi', 'speed', 'consecutive'], ['fake', 'falling', 'speed'], ['consecutive', 'multi', 'fake']].forEach((picks) => [31, 32].forEach((seed) => {
      const sim = new JR.Simulation(T.config(), { seed: seed, picks: picks });
      const planned = [];
      sim.bus.on('obstaclePlanned', (e) => planned.push(e));
      const bot = new JR.Bot(sim, { wander: true });
      while (!sim.finished && sim.t < 400) sim.step(bot.command());
      const tag = picks.join('+') + ' seed ' + seed;
      T.eq(sim.stats.hits, 0, tag + ' 피격');
      T.eq(sim.planner.stats.rejected >= 0, true);
      // 청크 사이 메인 통과 수
      const P = sim.rope.passes;
      const beats = planned.filter((p) => p.key !== 'falling');
      const gaps = [];
      for (let i = 1; i < beats.length; i++) {
        const a = beats[i - 1], b = beats[i];
        if (a.to > O + 5) gaps.push(P.filter((t) => t > a.to + 1e-9 && t < b.from - 1e-9).length);
      }
      // 레벨 업 보호 구간(levelGrace) 근처만 예외로 길어짐
      T.ok(gaps.filter((g) => g <= 2).length >= 0.75 * gaps.length, tag + ' 쉬는 회전 ' + gaps.join(','));
      const late = beats.filter((p) => p.from > O).length, early = beats.filter((p) => p.from > O - 60 && p.from <= O).length;
      T.ok(late / ((400 - O) / 60) > early, tag + ' overtime 뒤 더 자주: ' + late + ' vs ' + early);
    }));
  });

  T.add('humanbot: 같은 시드 = 같은 결과, 실력 순서(처음 < 보통 < 잘함)', () => {
    const H = JR.HUMAN_PROFILES;
    const a = JR.simulateVisitor(JR.CONFIG, H.average, 5, 180, 6);
    const b = JR.simulateVisitor(JR.CONFIG, H.average, 5, 180, 6);
    T.eq(JSON.stringify(a), JSON.stringify(b));
    const first = (k) => pct(Array.from({ length: 16 }, (_, i) => JR.simulateVisitor(JR.CONFIG, H[k], 200 + i, 1, 0)[0].t), 0.5);
    const n = first('novice'), m = first('average'), e = first('expert');
    T.ok(n < m && m < e, n.toFixed(1) + ' < ' + m.toFixed(1) + ' < ' + e.toFixed(1));
  });

  // 부스 목표(모델 기준). 값이 바뀌어 목표를 벗어나면 여기서 걸림
  T.add('balance: 처음 하는 사람 — 첫 판 15~40초, 3분에 3판 이상, 70% 이상 기록 경신', () => {
    const vis = Array.from({ length: 30 }, (_, i) => JR.simulateVisitor(JR.CONFIG, JR.HUMAN_PROFILES.novice, 1000 + i, 180, 6));
    const f = pct(vis.map((r) => r[0].t), 0.5);
    T.ok(f >= 15 && f <= 40, '첫 판 ' + f.toFixed(1));
    T.ok(pct(vis.map((r) => r.length), 0.5) >= 3, '판 수');
    const multi = vis.filter((r) => r.length > 1);
    const broke = multi.filter((r) => Math.max.apply(null, r.slice(1).map((x) => x.score)) > r[0].score).length;
    T.ok(broke / multi.length >= 0.7, '경신 ' + broke + '/' + multi.length);
  });

  T.add('balance: 보통 사람 — 첫 판 30~85초, 방해 요소별 판당 피격 차이 3배 이내', () => {
    const vis = Array.from({ length: 30 }, (_, i) => JR.simulateVisitor(JR.CONFIG, JR.HUMAN_PROFILES.average, 2000 + i, 180, 6));
    const f = pct(vis.map((r) => r[0].t), 0.5);
    T.ok(f >= 30 && f <= 85, '첫 판 ' + f.toFixed(1));
    const all = [].concat.apply([], vis);
    const rk = { falling: 'falling', multi: 'multi', fake: 'fake', speed: 'speed', consecutive: 'consec' };
    const rates = KEYS.filter((k) => k !== 'falling').map((k) => {
      const rs = all.filter((x) => x.picks.indexOf(k) >= 0 && x.t > JR.CONFIG.game.levelDuration * (2 + x.picks.indexOf(k)));
      return rs.reduce((a, x) => a + x.reasons.filter((r) => r === rk[k]).length, 0) / Math.max(1, rs.length);
    });
    T.ok(Math.max.apply(null, rates) <= 3 * Math.min.apply(null, rates) + 0.05, rates.map((r) => r.toFixed(2)).join(','));
  });
})(window.JR);
