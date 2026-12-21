// 진입점: 화면 맞춤 + requestAnimationFrame 루프
(function (JR) {
  'use strict';

  const stage = document.getElementById('stage');
  function fit() {
    const s = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    stage.style.transform = 'translate(-50%, -50%) scale(' + s + ')';
  }
  window.addEventListener('resize', fit);
  fit();

  // 설정 오류는 타이틀에 빨간 글씨로 표시(부스 운영 중 값 수정 실수 방지)
  const errors = JR.validateConfig(JR.CONFIG);
  if (errors.length) {
    console.error('CONFIG ERROR', errors);
    const box = document.getElementById('configError');
    box.textContent = '설정 오류: ' + errors.join(' / ');
    box.classList.remove('hidden');
  }

  // 디버그 옵션: ?bot(자동 플레이) &seed=숫자(추첨 고정) &picks=fake,multi,falling(직접 지정)
  const params = new URLSearchParams(location.search);
  const $ = (id) => document.getElementById(id);
  const game = new JR.Game({
    canvas: $('game'), hud: $('hud'), banner: $('banner'), picks: $('picks'),
    title: $('title'), end: $('end'),
    startBtn: $('startBtn'), studentId: $('studentId'), retryBtn: $('retryBtn'), homeBtn: $('homeBtn'),
    titleRank: $('titleRank'), titleRankSize: $('titleRankSize'), myBest: $('myBest'), muted: $('muted'),
    newGuestBtns: Array.prototype.slice.call(document.querySelectorAll('[data-newguest]'))
  }, {
    bot: params.has('bot'),
    seed: params.has('seed') ? parseInt(params.get('seed'), 10) : undefined,
    picks: params.has('picks') ? params.get('picks').split(',') : undefined
  });
  JR.game = game;

  document.addEventListener('contextmenu', (e) => e.preventDefault());

  let last = null;
  function loop(now) {
    const dt = last === null ? 0 : (now - last) / 1000;
    last = now;
    game.frame(dt);
    requestAnimationFrame(loop);
  }
  document.addEventListener('visibilitychange', () => { last = null; });

  if (params.has('autostart')) {
    // 봇 데모는 저장되지 않는 테스트 학번으로 자동 시작한다. 일반 플레이는 학번 필수.
    if (params.has('bot')) game.dom.studentId.value = '0000';
    game.start();
  }
  // 디버그: ?autostart&bot&skip=초 → 해당 시각까지 즉시 진행(스크린샷 확인용)
  const skip = parseFloat(params.get('skip'));
  if (game.sim && skip > 0) {
    if (skip > game.cfg.game.picksTime) game.picks.hide();
    while (game.sim && !game.sim.finished && game.sim.t < skip) {
      game.sim.step(game.bot ? game.bot.command() : { move: 0, jump: false });
      game.fx.update(game.sim.dt); // 효과도 같은 시간만큼 진행(실제 화면과 같게)
    }
  }
  requestAnimationFrame(loop);
})(window.JR);
