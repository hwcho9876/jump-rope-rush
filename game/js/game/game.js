// 화면 상태 머신: title → playing → ended(결과) → playing(재도전) / title.
// 프레임 → 고정 스텝 변환, 점수 기록(오늘 랭킹·손님별 최고) 담당.
(function (JR) {
  'use strict';

  JR.Game = class Game {
    constructor(dom, opts) {
      this.cfg = JR.CONFIG;
      this.dom = dom;
      this.opts = opts || {};
      this.input = new JR.Input(window);
      this.renderer = new JR.Renderer(dom.canvas, this.cfg);
      this.hud = new JR.Hud(dom.hud, this.cfg);
      this.banner = new JR.LevelBanner(dom.banner, this.cfg);
      this.picks = new JR.PicksIntro(dom.picks, this.cfg);
      this.result = new JR.ResultScreen(dom.end, this.cfg);
      this.fx = new JR.Fx(this.cfg);
      this.sound = new JR.Sound(this.cfg);
      this.input.onAnyKey = () => this.sound.unlock();
      window.addEventListener('pointerdown', () => this.sound.unlock());
      this.pending = null;    // 마지막 피격 연출 중 보여줄 결과
      // 봇(데모·디버그) 기록은 저장하지 않음
      this.records = new JR.Records(this.cfg, this.opts.bot ? null : undefined);
      this.stepper = new JR.FixedStepper(1 / this.cfg.sim.stepHz, this.cfg.sim.maxFrameDt);
      this.state = 'title';
      this.stateTime = 0;
      this.idleTime = 0;
      this.sim = null;
      this.bot = null;
      this.sessionBest = 0;   // 지금 손님의 최고 점수
      this.entry = null;      // 방금 랭킹에 들어간 기록 {id}
      this.studentId = '';   // 현재 손님의 확정된 학번(재도전 시 유지)
      this.runStudentId = ''; // 이번 판 시작 시 확정된 학번

      // 마우스는 UI 버튼에만
      const btn = (el, fn) => {
        el.addEventListener('click', fn);
        el.addEventListener('keydown', (e) => e.preventDefault()); // 포커스된 버튼이 Space를 가로채지 않게
      };
      btn(dom.startBtn, () => { if (this.state === 'title') this.start(); });
      btn(dom.retryBtn, () => { if (this.state === 'ended') this.start(); });
      btn(dom.homeBtn, () => { if (this.state === 'ended') this.toTitle(); });
      dom.newGuestBtns.forEach((b) => btn(b, () => this.newGuest()));

      dom.studentId.maxLength = this.cfg.records.nameLength;
      dom.studentId.addEventListener('input', () => this.syncStudentInput());
      dom.titleRankSize.textContent = this.cfg.records.titleRankSize;
      this.syncStudentInput();
      dom.studentId.focus();
      this.refreshMute();
    }

    refreshMute() { this.dom.muted.classList.toggle('hidden', !this.sound.muted); }

    // playing → dying(마지막 피격 연출, 입력 무시) → ended(결과)
    setState(s) {
      this.state = s;
      this.stateTime = 0;
      this.idleTime = 0;
      this.dom.title.classList.toggle('hidden', s !== 'title');
      this.dom.end.classList.toggle('hidden', s !== 'ended');
      this.hud.show(s === 'playing' || s === 'dying');
      if (s !== 'playing') { this.banner.hide(); this.picks.hide(); }
      this.input.textHandler = null; // 결과 화면에서는 이름을 편집하지 않는다.
    }

    syncStudentInput() {
      const field = this.dom.studentId, n = this.cfg.records.nameLength;
      const value = JR.Records.cleanStudentId(field.value, n);
      if (field.value !== value) field.value = value;
      const valid = JR.Records.validStudentId(value, n);
      this.dom.startBtn.disabled = !valid;
      this.refreshTitle();
      return valid;
    }

    start() {
      if (this.state === 'title') {
        if (!this.syncStudentInput()) { this.dom.studentId.focus(); return false; }
        const id = this.dom.studentId.value;
        // 다른 학생의 세션 BEST가 섞이지 않도록 변경 시 초기화한다.
        if (id !== this.studentId) { this.sessionBest = 0; this.entry = null; }
        this.studentId = id;
      } else if (this.state !== 'ended') return false;
      if (!JR.Records.validStudentId(this.studentId, this.cfg.records.nameLength)) {
        this.toTitle(true); return false;
      }
      this.runStudentId = this.studentId;
      this.dom.studentId.blur();
      const seed = this.opts.seed !== undefined ? this.opts.seed : (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
      this.sim = new JR.Simulation(this.cfg, { seed: seed, picks: this.opts.picks });
      this.hud.bind(this.sim, this.sessionBest);
      this.banner.bind(this.sim);
      this.fx.bind(this.sim, this.sessionBest);
      this.sound.bind(this.sim);
      this.sound.bindBest(this.sim, this.sessionBest);
      this.sound.play('start');
      this.sim.bus.on('gameOver', (e) => this.onGameOver(e));
      this.input.clearQueued();
      this.stepper.reset();
      this.bot = this.opts.bot ? new JR.Bot(this.sim, { wander: true }) : null;
      this.entry = null;
      this.setState('playing');
      this.picks.show(this.sim);
      return true;
    }

    onGameOver(e) {
      const r = e.result;
      const newBest = this.sessionBest > 0 && r.score > this.sessionBest;
      this.sessionBest = Math.max(this.sessionBest, r.score);

      // 기록은 바로 저장, 화면은 마지막 피격 연출 뒤에
      const added = this.records.add({ name: this.runStudentId, score: r.score, t: e.t, level: e.level, grade: r.grade.name });
      this.entry = added.rank ? { id: added.id } : null;
      this.pending = {
        result: r, t: e.t, level: e.level, stats: e.stats,
        reason: JR.mainReason(this.sim.hitReasons),
        newBest: newBest, rank: added.rank, id: added.id, studentId: this.runStudentId
      };
      this.setState('dying');
    }

    showResult() {
      const d = this.pending;
      d.list = this.records.list();
      this.setState('ended');
      this.result.show(d);
    }

    resetGuest() {
      this.sessionBest = 0;
      this.studentId = '';
      this.runStudentId = '';
      this.entry = null;
      this.dom.studentId.value = '';
    }

    newGuest() {
      if (this.state === 'ended' || this.state === 'title') this.toTitle(true);
    }

    refreshTitle() {
      const sameStudent = this.studentId !== '' && this.dom.studentId.value === this.studentId;
      JR.renderRanking(this.dom.titleRank, this.records.list(), this.cfg.records.titleRankSize, sameStudent && this.entry ? this.entry.id : null);
      const mb = this.dom.myBest;
      mb.classList.toggle('hidden', !sameStudent || !(this.sessionBest > 0));
      mb.textContent = '내 최고 ' + JR.formatScore(this.sessionBest);
    }

    toTitle(clearGuest) {
      this.sim = null;
      this.pending = null;
      if (clearGuest) this.resetGuest();
      this.setState('title');
      this.input.clearQueued();
      this.syncStudentInput();
      this.dom.studentId.focus();
    }

    frame(frameDt) {
      this.stateTime += frameDt;
      this.idleTime += frameDt;
      const act = this.input.takeActions();
      if (act.confirm || act.back) this.idleTime = 0;
      if (act.mute) { this.sound.toggleMute(); this.refreshMute(); }

      if (this.state === 'title') {
        if (act.confirm) this.start();
      } else if (this.state === 'dying') {
        if (act.back) this.toTitle();
        else if (this.stateTime >= this.cfg.fx.deathDelay) this.showResult();
      } else if (this.state === 'playing') {
        if (act.back) this.toTitle();
        else {
          const n = this.stepper.advance(frameDt);
          for (let i = 0; i < n && !this.sim.finished; i++) {
            const cmd = this.bot
              ? this.bot.command()
              : { move: this.input.moveDir(), jump: this.input.takeJump() };
            this.sim.step(cmd);
          }
        }
      } else if (this.state === 'ended') {
        if (act.back) this.toTitle();
        else if (act.confirm && this.stateTime >= this.cfg.game.endInputLock) this.start(); // 바로 재도전
        else if (this.idleTime >= this.cfg.records.resultIdleTime) this.toTitle(true);     // 손님이 떠남: 학번 제거
      }

      const live = this.state === 'playing' || this.state === 'dying';
      if (this.sim && live) {
        this.hud.update(this.sim);
        this.sound.update(this.sim);
        this.fx.update(frameDt);
      }
      this.renderer.draw(this.sim, this.state === 'playing' ? this.stepper.alpha : 1, live ? this.fx : null);
    }
  };
})(window.JR);
