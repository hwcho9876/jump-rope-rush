// Phase 5: 시각 효과·효과음. 판정·점수에 영향 없음, 성능 상한, 소리 매핑, 음소거
(function (JR) {
  'use strict';
  const T = JR.Test;

  // 가짜 AudioContext: 노드 생성 수만 센다. currentTime = 시뮬레이션 시각
  function fakeAudio(clock) {
    const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
    const node = (extra) => Object.assign({ connect() {}, start() {}, stop() {} }, extra || {});
    const ctx = {
      made: { osc: 0, noise: 0 },
      state: 'running', sampleRate: 8000, destination: {},
      get currentTime() { return clock(); },
      createGain: () => node({ gain: param() }),
      createOscillator: () => { ctx.made.osc++; return node({ type: '', frequency: param() }); },
      createBiquadFilter: () => node({ type: '', frequency: param() }),
      createBufferSource: () => { ctx.made.noise++; return node({ buffer: null }); },
      createBuffer: (ch, n) => ({ getChannelData: () => new Float32Array(n) })
    };
    return ctx;
  }
  function memStorage() {
    const m = {};
    return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, m: m };
  }
  function newSound(clock, storage) {
    let ctx = null;
    const s = new JR.Sound(JR.CONFIG, { createContext: () => (ctx = fakeAudio(clock)), storage: storage || memStorage() });
    s.unlock();
    s.fake = ctx;
    return s;
  }

  // 봇 플레이 + (선택) 효과·소리 연결
  function play(opts, maxT, withFxSound, mut) {
    const sim = new JR.Simulation(T.config(mut), opts);
    let fx = null, snd = null;
    if (withFxSound) {
      fx = new JR.Fx(sim.cfg);
      fx.bind(sim, withFxSound.best || 0);
      snd = newSound(() => sim.t);
      snd.bind(sim);
      snd.bindBest(sim, withFxSound.best || 0);
    }
    const bot = new JR.Bot(sim, { wander: true });
    let maxParts = 0, maxTexts = 0;
    while (!sim.finished && sim.t < maxT) {
      sim.step(bot.command());
      if (fx && sim.stepCount % 2 === 0) { // 60fps 화면 갱신 흉내
        fx.update(sim.dt * 2);
        snd.update(sim);
        maxParts = Math.max(maxParts, fx.count);
        maxTexts = Math.max(maxTexts, fx.texts.length);
      }
    }
    return { sim: sim, fx: fx, snd: snd, maxParts: maxParts, maxTexts: maxTexts };
  }
  const sig = (sim) => JSON.stringify([sim.score.score, sim.stats, sim.rope.passes.length, sim.hp, sim.player.x.toFixed(6)]);

  T.add('land 이벤트: 착지마다 1번, 시각 = 점프 시작 + 체공 시간', () => {
    const sim = new JR.Simulation(T.config(), { seed: 1, picks: [] });
    const jumps = [], lands = [];
    sim.bus.on('jump', (e) => jumps.push(e.t));
    sim.bus.on('land', (e) => lands.push(e.t));
    const bot = new JR.Bot(sim, {});
    while (sim.t < 30) sim.step(bot.command());
    T.ok(jumps.length > 15);
    T.ok(lands.length === jumps.length || lands.length === jumps.length - 1, jumps.length + '/' + lands.length);
    lands.forEach((t, i) => T.near(t, jumps[i] + JR.CONFIG.player.airTime, 1e-9));
  });

  T.add('효과·소리는 판정/점수에 영향 없음(붙인 판 = 안 붙인 판)', () => {
    const o = { seed: 21, picks: ['falling', 'fake', 'consecutive'] };
    const a = play(o, 150, null), b = play(o, 150, { best: 100 });
    T.eq(sig(b.sim), sig(a.sim));
  });

  T.add('fx: 파티클·글자 상한 유지, 시간이 지나면 전부 사라짐', () => {
    const fc = JR.CONFIG.fx;
    const r = play({ seed: 3, picks: ['falling', 'fake', 'consecutive'] }, 200, { best: 0 });
    T.ok(r.maxParts > 20, '효과 나옴 ' + r.maxParts);
    T.ok(r.maxParts <= fc.particlesMax, 'parts ' + r.maxParts);
    T.ok(r.maxTexts <= fc.textMax, 'texts ' + r.maxTexts);
    const fx = new JR.Fx(JR.CONFIG);
    for (let i = 0; i < 100; i++) fx.burst(640, 400, 30, 300, ['#fff']);
    T.eq(fx.count, fc.particlesMax, '상한에서 멈춤');
    for (let i = 0; i < 20; i++) fx.text('X', 'near');
    T.eq(fx.texts.length, fc.textMax);
    fx.addShake(12);
    for (let i = 0; i < 180; i++) fx.update(1 / 60);
    T.eq(fx.count, 0); T.eq(fx.texts.length, 0); T.eq(fx.rings.length, 0); T.eq(fx.shake, 0);
    T.eq(fx.sx, 0);
  });

  T.add('fx: 점수 팝업 = 떠오르는 글자, NEW BEST!는 최고 기록 넘을 때 1번만', () => {
    const sim = new JR.Simulation(T.config(), { seed: 1, picks: [] });
    const fx = new JR.Fx(sim.cfg);
    fx.bind(sim, 1500);
    const seen = [];
    const orig = fx.text.bind(fx);
    fx.text = (s, k) => { seen.push(s); orig(s, k); };
    const bot = new JR.Bot(sim, {});
    while (sim.t < 60) { sim.step(bot.command()); if (sim.stepCount % 2 === 0) fx.update(1 / 60); }
    T.ok(sim.score.score > 1500);
    T.eq(seen.filter((s) => s === 'NEW BEST!').length, 1);
    T.ok(seen.some((s) => /COMBO!$/.test(s)), seen.slice(0, 5).join());
    // best 0(새 손님) → NEW BEST 없음
    const sim2 = new JR.Simulation(T.config(), { seed: 1, picks: [] });
    const fx2 = new JR.Fx(sim2.cfg), seen2 = [];
    fx2.bind(sim2, 0);
    const o2 = fx2.text.bind(fx2);
    fx2.text = (s, k) => { seen2.push(s); o2(s, k); };
    const bot2 = new JR.Bot(sim2, {});
    while (sim2.t < 30) sim2.step(bot2.command());
    T.eq(seen2.indexOf('NEW BEST!'), -1);
  });

  T.add('fx: 피격하면 화면 흔들림, 결과 화면 전 게임 오버 연출', () => {
    const sim = new JR.Simulation(T.config(), { seed: 1, picks: [] });
    const fx = new JR.Fx(sim.cfg);
    fx.bind(sim, 0);
    let shook = 0;
    sim.bus.on('hit', () => { shook = Math.max(shook, fx.shake); });
    while (!sim.finished && sim.t < 60) sim.step({ move: 0, jump: false });
    T.ok(shook >= JR.CONFIG.fx.shakeHit, 'shake ' + shook);
    T.ok(fx.count > 30, '게임 오버 파티클 ' + fx.count);
    T.ok(JR.CONFIG.fx.deathDelay > 0 && JR.CONFIG.fx.deathDelay < JR.CONFIG.game.endInputLock + 1.5);
  });

  T.add('sound: 이벤트 → 소리 매핑(점프·착지·성공·탁·경고·회피·간파·레벨·콤보·완주)', () => {
    const r = play({ seed: 3, picks: ['falling', 'fake', 'consecutive'] }, 200, { best: 0 });
    const c = r.snd.counts;
    ['jump', 'land', 'clear', 'slap', 'warn', 'impact', 'dodge', 'read', 'unlock', 'level', 'combo', 'perfect']
      .forEach((k) => T.ok(c[k] > 0, k + ' 없음'));
    T.ok(!c.hit, '무피격인데 hit 소리');
    T.eq(c.clear, r.sim.stats.clears);
    Object.keys(c).forEach((k) => T.ok(JR.SFX_NAMES.indexOf(k) >= 0, k));
    T.ok(r.snd.fake.made.osc > 100, '실제로 합성됨 ' + r.snd.fake.made.osc);
  });

  T.add('sound: "탁"은 진짜 줄 통과마다 1번, 가짜 줄은 소리 없음', () => {
    const r = play({ seed: 4, picks: ['fake'] }, 90, { best: 0 });
    const passed = r.sim.rope.passes.filter((p) => p <= r.sim.t).length;
    T.ok(r.sim.stats.reads >= 5, 'fake ' + r.sim.stats.reads);
    T.near(r.snd.counts.slap, passed, 1, 'slap ' + r.snd.counts.slap + ' / pass ' + passed);
  });

  T.add('sound: 음소거 = 합성 안 함, 저장되어 다음 실행에도 유지, 동시 발음 상한', () => {
    const st = memStorage();
    let now = 0;
    const s = newSound(() => now, st);
    T.ok(!s.muted);
    T.ok(s.play('jump'));
    s.setMuted(true);
    const before = s.fake.made.osc;
    now = 1;
    T.ok(!s.play('jump'));
    T.eq(s.fake.made.osc, before, '음소거 중 합성 없음');
    T.eq(st.m['jumprope.muted'], '1');
    T.ok(new JR.Sound(JR.CONFIG, { storage: st, createContext: () => null }).muted, '다시 켜도 음소거');
    T.eq(s.toggleMute(), false);
    // 같은 소리 연타는 minGap 안에서 1번
    now = 2;
    T.ok(s.play('clear', 1));
    T.ok(!s.play('clear', 2));
    // 모든 소리 합성 OK + 상한
    now = 3;
    JR.SFX_NAMES.forEach((k) => s.play(k, 3));
    T.ok(s.voices.length <= JR.CONFIG.sound.maxVoices + 6, 'voices ' + s.voices.length);
  });

  T.add('sound: AudioContext 없음/실패해도 게임 진행(무음)', () => {
    const s = new JR.Sound(JR.CONFIG, { createContext: () => { throw new Error('no audio'); }, storage: null });
    s.unlock();
    T.eq(s.ctx, null);
    T.ok(!s.play('jump'));
    const sim = new JR.Simulation(T.config(), { seed: 1, picks: [] });
    s.bind(sim);
    const bot = new JR.Bot(sim, {});
    while (sim.t < 10) { sim.step(bot.command()); s.update(sim); }
    T.ok(s.counts.jump > 0);
  });

  T.add('input: M = 음소거, 이름 입력 중엔 M도 글자', () => {
    const inp = new JR.Input(new EventTarget());
    const key = (code) => inp.onDown({ code: code, repeat: false, preventDefault() {} });
    let any = 0;
    inp.onAnyKey = () => any++;
    key('KeyM');
    T.ok(inp.takeActions().mute);
    const typed = [];
    inp.textHandler = (ch) => typed.push(ch);
    key('KeyM'); key('Digit7'); key('Backspace'); key('Space');
    T.eq(typed.join(), 'M,7,Backspace');
    const a = inp.takeActions();
    T.ok(!a.mute && a.confirm, 'Space는 그대로 확인');
    T.eq(any, 5, '모든 키에서 소리 켜기 시도');
  });

  T.add('renderer: 모든 상태(낙하·가짜·다중·흔들림·HP1·게임 오버)를 오류 없이 그림', () => {
    const cv = document.createElement('canvas');
    cv.width = 1280; cv.height = 720;
    const rd = new JR.Renderer(cv, JR.CONFIG);
    rd.draw(null, 1, null);
    const sim = new JR.Simulation(T.config((c) => { c.game.hp = 99; }), { seed: 5, picks: ['multi', 'fake', 'falling'] });
    const fx = new JR.Fx(sim.cfg);
    fx.bind(sim, 10);
    const bot = new JR.Bot(sim, { wander: true });
    let drawn = 0;
    while (sim.t < 120) {
      sim.step(bot.command());
      if (sim.stepCount % 6 === 0) { fx.update(0.05); rd.draw(sim, 0.5, fx); drawn++; }
    }
    sim.hp = 1;
    fx.addShake(10); fx.update(0.016);
    rd.draw(sim, 1, fx);
    while (!sim.finished && sim.t < 200) sim.step({ move: 0, jump: false });
    rd.draw(sim, 1, fx);
    T.ok(drawn > 1000);
  });
})(window.JR);
