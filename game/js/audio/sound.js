// 효과음: 파일 없이 WebAudio로 합성. 판정과 무관(이벤트만 듣는다).
// 줄이 바닥을 칠 때 "탁" 소리 = 리듬 단서. 가짜 줄은 소리가 없다(구분 단서).
(function (JR) {
  'use strict';

  const MUTE_KEY = 'jumprope.muted';
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]; // 콤보 따라 올라가는 음계

  function semi(base, n) { return base * Math.pow(2, n / 12); }

  // 소리 정의: (s, p) → s.tone/s.noise 호출. p = 추가 인자
  const SFX = {
    jump(s) { s.tone(330, 0.09, 'square', 0.10, 620); },
    land(s) { s.noise(0.05, 900, 0.10); },
    clear(s, combo) { s.tone(semi(660, PENTA[(combo || 0) % PENTA.length]), 0.08, 'triangle', 0.16); },
    near(s) { s.tone(1320, 0.07, 'sine', 0.12); s.tone(1760, 0.1, 'sine', 0.10, 0, 0.05); },
    slap(s) { s.noise(0.045, 2400, s.cfg.slap * 0.5, 'bandpass'); },
    hit(s) {
      s.noise(0.18, 500, 0.35);
      s.tone(220, 0.3, 'sawtooth', 0.18, 70);
    },
    warn(s) { s.tone(880, 0.08, 'square', 0.08); s.tone(660, 0.1, 'square', 0.08, 0, 0.1); },
    impact(s) { s.noise(0.12, 300, 0.25); s.tone(110, 0.12, 'sine', 0.2, 50); },
    dodge(s) { s.noise(0.16, 1800, 0.12, 'bandpass', 600); },
    read(s) { s.tone(1568, 0.06, 'sine', 0.09); s.tone(2093, 0.08, 'sine', 0.08, 0, 0.06); },
    combo(s) { [523, 659, 784].forEach((f, i) => s.tone(f, 0.1, 'triangle', 0.14, 0, i * 0.06)); },
    perfect(s) { [523, 659, 784, 1047, 1319].forEach((f, i) => s.tone(f, 0.12, 'square', 0.08, 0, i * 0.05)); },
    best(s) { [784, 988, 1175, 1568].forEach((f, i) => s.tone(f, 0.14, 'triangle', 0.15, 0, i * 0.07)); },
    level(s) { [392, 523, 659].forEach((f, i) => s.tone(f, 0.12, 'triangle', 0.14, 0, i * 0.08)); },
    unlock(s) { [392, 494, 587, 784].forEach((f, i) => s.tone(f, 0.14, 'square', 0.09, 0, i * 0.08)); s.noise(0.3, 3000, 0.05, 'highpass', 0, 0.3); },
    over(s) { [523, 415, 330, 220].forEach((f, i) => s.tone(f, 0.22, 'sawtooth', 0.12, f * 0.9, i * 0.16)); },
    start(s) { s.tone(523, 0.08, 'square', 0.1); s.tone(1047, 0.12, 'square', 0.1, 0, 0.08); },
    type(s) { s.tone(1200, 0.03, 'square', 0.06); },
    toggle(s) { s.tone(880, 0.06, 'sine', 0.12); }
  };
  JR.SFX_NAMES = Object.keys(SFX);

  JR.Sound = class Sound {
    // opts.createContext: AudioContext 생성 함수(테스트용 가짜), opts.storage: 음소거 저장소
    constructor(cfg, opts) {
      opts = opts || {};
      this.cfg = cfg.sound;
      this.createContext = opts.createContext || (() => {
        const AC = window.AudioContext || window.webkitAudioContext;
        return AC ? new AC() : null;
      });
      this.storage = opts.storage !== undefined ? opts.storage : (function () { try { return window.localStorage; } catch (e) { return null; } })();
      this.muted = false;
      try { this.muted = !!this.storage && this.storage.getItem(MUTE_KEY) === '1'; } catch (e) { /* 무시 */ }
      this.ctx = null;
      this.master = null;
      this.noiseBuf = null;
      this.lastAt = {};       // 소리별 마지막 재생 시각
      this.voices = [];       // 발음 중인 소리 종료 시각
      this.played = [];       // 최근 재생 요청(테스트·디버그, 최대 200)
      this.counts = {};       // 소리별 재생 요청 수
    }

    // 첫 키 입력/클릭 때 호출(자동 재생 정책). 실패해도 게임은 계속
    unlock() {
      if (!this.ctx) {
        try {
          this.ctx = this.createContext();
          if (!this.ctx) return;
          this.master = this.ctx.createGain();
          this.master.gain.value = this.muted ? 0 : this.cfg.volume;
          this.master.connect(this.ctx.destination);
          const n = Math.floor(this.ctx.sampleRate * 0.5);
          this.noiseBuf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
          const d = this.noiseBuf.getChannelData(0);
          for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        } catch (e) { this.ctx = null; return; }
      }
      if (this.ctx.state === 'suspended' && this.ctx.resume) { try { this.ctx.resume(); } catch (e) { /* 무시 */ } }
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.master) this.master.gain.value = this.muted ? 0 : this.cfg.volume;
      try { if (this.storage) this.storage.setItem(MUTE_KEY, this.muted ? '1' : '0'); } catch (e) { /* 무시 */ }
    }
    toggleMute() { this.setMuted(!this.muted); if (!this.muted) this.play('toggle'); return this.muted; }

    play(name, p) {
      const fn = SFX[name];
      if (!fn) return false;
      if (this.played.length >= 200) this.played.shift();
      this.played.push(name);
      this.counts[name] = (this.counts[name] || 0) + 1;
      if (this.muted || !this.ctx) return false;
      const now = this.ctx.currentTime;
      if (now - (this.lastAt[name] === undefined ? -1 : this.lastAt[name]) < this.cfg.minGap) return false;
      this.lastAt[name] = now;
      this.voices = this.voices.filter((end) => end > now);
      if (this.voices.length >= this.cfg.maxVoices) return false;
      fn(this, p);
      return true;
    }

    // 음 하나: 주파수 f(→ slide), 길이 dur, 파형, 크기, 시작 지연
    tone(f, dur, type, vol, slide, delay) {
      const c = this.ctx, t0 = c.currentTime + (delay || 0);
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(this.master);
      o.start(t0); o.stop(t0 + dur + 0.02);
      this.voices.push(t0 + dur);
    }

    // 잡음: 필터 주파수 freq(→ sweep), 길이 dur
    noise(dur, freq, vol, ftype, sweep, delay) {
      const c = this.ctx, t0 = c.currentTime + (delay || 0);
      const src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
      src.buffer = this.noiseBuf;
      flt.type = ftype || 'lowpass';
      flt.frequency.setValueAtTime(freq, t0);
      if (sweep) flt.frequency.exponentialRampToValueAtTime(sweep, t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(this.master);
      src.start(t0); src.stop(t0 + dur + 0.02);
      this.voices.push(t0 + dur);
    }

    // 게임 이벤트 → 소리
    bind(sim) {
      const bus = sim.bus;
      this.sim = sim;
      this.slapIdx = {};   // 줄별 다음 "탁" 통과 인덱스
      bus.on('jump', () => this.play('jump'));
      bus.on('land', () => this.play('land'));
      bus.on('ropeClear', (e) => { this.play('clear', sim.score.combo); if (e.near) this.play('near'); });
      bus.on('hit', () => this.play('hit'));
      bus.on('fallVolley', () => this.play('warn'));
      bus.on('fallDodged', () => { this.play('impact'); this.play('dodge'); });
      bus.on('fakePass', (e) => { if (!e.fooled) this.play('read'); });
      bus.on('scorePop', (e) => {
        if (e.kind === 'combo') this.play('combo');
        else if (e.kind === 'burst') this.play('perfect');
      });
      bus.on('levelUp', (e) => { if (e.level > 1) this.play(e.unlock ? 'unlock' : 'level'); });
      bus.on('gameOver', () => this.play('over'));
    }

    bindBest(sim, best) {
      if (!(best > 0)) return;
      let shown = false;
      sim.bus.on('scoreChange', (e) => { if (!shown && e.score > best) { shown = true; this.play('best'); } });
    }

    // 매 프레임: 진짜 줄(메인·추가)이 바닥을 지나는 순간 "탁"
    update(sim) {
      if (!sim || sim.finished) return;
      const t = sim.t;
      const check = (rope) => {
        if (!rope.solid) return;
        const p = rope.passes;
        let k = this.slapIdx[rope.id];
        if (k === undefined) k = rope.nextPassIndex(t - 0.1);
        let fired = false;
        while (k < p.length && p[k] <= t) {
          if (t - p[k] < 0.1 && !fired) { this.play('slap'); fired = true; }
          k++;
        }
        this.slapIdx[rope.id] = k;
      };
      check(sim.rope);
      for (let i = 0; i < sim.extraRopes.length; i++) check(sim.extraRopes[i]);
    }
  };
})(window.JR);
