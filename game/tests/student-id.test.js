// 학번 입력/게임 시작/결과 저장/재도전 테스트(실제 Game 상태 머신, UI 어댑터는 스텁).
(function (JR) {
  'use strict';
  const T = JR.Test;
  const empty = () => {};
  const el = () => ({ classList: { toggle: empty }, textContent: '', innerHTML: '', value: '', disabled: false, focus: empty, blur: empty });
  function game() {
    const g = Object.create(JR.Game.prototype);
    Object.assign(g, {
      cfg: T.config(), opts: { seed: 8, picks: [] },
      dom: { studentId: el(), startBtn: el(), title: el(), end: el(), myBest: el(), titleRank: el() },
      input: new JR.Input(new EventTarget()),
      records: new JR.Records(JR.CONFIG, null),
      hud: { bind: empty, show: empty, update: empty }, banner: { bind: empty, hide: empty },
      fx: { bind: empty, update: empty }, sound: { bind: empty, bindBest: empty, play: empty, update: empty },
      picks: { hide: empty, show: empty }, stepper: new JR.FixedStepper(1/JR.CONFIG.sim.stepHz, JR.CONFIG.sim.maxFrameDt),
      result: { show: (data) => { g.shownResult = data; } }, renderer: { draw: empty },
      state: 'title', sessionBest: 0, studentId: '', runStudentId: '', entry: null, sim: null,
      stateTime: 0, idleTime: 0
    });
    return g;
  }
  function finish(g) {
    while (!g.sim.finished && g.sim.t < 60) g.sim.step({ move: 0, jump: false });
    T.eq(g.state, 'dying');
    g.showResult();
    T.eq(g.state, 'ended');
  }
  T.add('학번: 숫자만 최대 4자리, 정확히 4자리 검증, 앞자리 0 보존', () => {
    T.eq(JR.CONFIG.records.nameLength, 4);
    T.eq(JR.Records.cleanStudentId('a0-318b5'), '0318');
    for (const id of ['', '123', '12345', '12A4', '１２３４', '12 3', 1234]) T.ok(!JR.Records.validStudentId(id), String(id));
    T.ok(JR.Records.validStudentId('0318'));
    T.ok(JR.Records.validStudentId('1318'));
  });
  T.add('학번: 잘못된 입력은 시작 금지, 정상 학번으로만 시작', () => {
    const g = game();
    T.eq(g.start(), false);
    T.ok(g.dom.startBtn.disabled);
    T.eq(g.sim, null);
    g.dom.studentId.value = 'A12B3';
    T.eq(g.syncStudentInput(), false);
    T.eq(g.dom.studentId.value, '123');
    T.eq(g.start(), false);
    g.dom.studentId.value = '0318';
    T.eq(g.syncStudentInput(), true);
    T.ok(!g.dom.startBtn.disabled);
    T.eq(g.start(), true);
    T.eq(g.state, 'playing');
    T.eq(g.runStudentId, '0318');
  });
  T.add('학번: 게임 종료 즉시 학번으로 기록 저장, 재도전 연속 같은 학번', () => {
    const g = game();
    g.dom.studentId.value = '1318';
    T.ok(g.start());
    finish(g);
    T.eq(g.records.list()[0].name, '1318');
    T.eq(g.shownResult.studentId, '1318');
    T.eq(g.input.textHandler, null);
    const best = g.sessionBest;
    T.ok(best > 0);
    g.dom.studentId.value = '9999'; // 결과 화면에서 외부 값이 바뀌어도 시작 시 확정한 학번 유지
    T.ok(g.start());
    T.eq(g.runStudentId, '1318');
    T.eq(g.sessionBest, best);
    finish(g);
    T.eq(g.records.list().length, 2);
    T.ok(g.records.list().every(r => r.name === '1318'));
    g.newGuest();
    T.eq(g.state, 'title');
    T.eq(g.dom.studentId.value, '');
    T.eq(g.sessionBest, 0);
    T.ok(g.dom.startBtn.disabled);
    T.eq(g.records.list().length, 2);
  });
  T.add('학번: 다른 학생은 BEST 공유 않음, 결과 시간 초과 시 학번 초기화', () => {
    const g = game();
    g.dom.studentId.value = '1318';
    g.start(); finish(g); g.toTitle();
    T.ok(g.sessionBest > 0);
    g.dom.studentId.value = '1420';
    T.ok(g.start());
    T.eq(g.sessionBest, 0);
    T.eq(g.runStudentId, '1420');
    finish(g);
    g.frame(g.cfg.records.resultIdleTime + 1);
    T.eq(g.state, 'title');
    T.eq(g.studentId, '');
    T.eq(g.dom.studentId.value, '');
    T.ok(g.dom.startBtn.disabled);
    T.ok(g.records.list().some(r => r.name === '1420'));
  });
  T.add('학번: 입력창 SPACE/ENTER만 시작, 문자 편집·이동·점프 분리', () => {
    const i = new JR.Input(new EventTarget());
    let blocked = 0;
    const key = (code, options) => i.onDown(Object.assign({ code, target: { id: 'studentId' }, repeat: false, preventDefault: () => blocked++ }, options));
    key('Digit1'); key('Numpad2'); key('Backspace'); key('ArrowLeft');
    T.eq(blocked, 0); T.eq(i.moveDir(), 0); T.ok(!i.takeJump());
    T.ok(!i.takeActions().confirm);
    key('Enter', { isComposing: true }); T.ok(!i.takeActions().confirm);
    key('Enter'); T.ok(i.takeActions().confirm);
    key('Space'); T.ok(i.takeActions().confirm); T.ok(!i.takeJump());
    key('KeyM'); T.ok(i.takeActions().mute);
  });
})(window.JR);
