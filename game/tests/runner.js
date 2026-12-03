// 초소형 테스트 러너(설치 없이 브라우저/헤드리스 Edge에서 실행)
(function (JR) {
  'use strict';

  function fmt(v) { try { return JSON.stringify(v); } catch (e) { return String(v); } }

  JR.Test = {
    cases: [],
    add(name, fn) { this.cases.push({ name: name, fn: fn }); },
    ok(c, msg) { if (!c) throw new Error(msg || 'assert failed'); },
    eq(a, b, msg) { if (a !== b) throw new Error((msg ? msg + ': ' : '') + 'expected ' + fmt(b) + ', got ' + fmt(a)); },
    near(a, b, eps, msg) {
      if (!(Math.abs(a - b) <= eps)) throw new Error((msg ? msg + ': ' : '') + 'expected ' + b + ' ±' + eps + ', got ' + a);
    },

    // 설정 복사본(테스트가 원본을 바꾸지 않게)
    config(mutate) {
      const c = JSON.parse(JSON.stringify(JR.CONFIG));
      if (mutate) mutate(c);
      return c;
    },

    // 회전 주기를 p로 고정
    flatPeriod(c, p) {
      c.rope.startPeriod = p;
      c.rope.minPeriod = p;
      return c;
    },

    // 지정 시각에 점프하는 스크립트 입력으로 시뮬레이션 실행
    runScript(sim, untilT, jumpTimes, moveFn) {
      const queue = (jumpTimes || []).slice().sort((a, b) => a - b);
      while (sim.t < untilT - 1e-9 && !sim.finished) {
        const tNext = sim.t + sim.dt;
        let jump = false;
        while (queue.length && queue[0] <= tNext + 1e-9) { queue.shift(); jump = true; }
        sim.step({ move: moveFn ? moveFn(sim) : 0, jump: jump });
      }
    },

    run() {
      const out = document.getElementById('out');
      let pass = 0;
      const lines = [];
      for (const tc of this.cases) {
        try { tc.fn(); pass++; lines.push('PASS  ' + tc.name); }
        catch (e) { lines.push('FAIL  ' + tc.name + '\n      ' + (e && e.message)); }
      }
      const summary = 'RESULT ' + pass + '/' + this.cases.length;
      lines.push('', summary);
      out.textContent = lines.join('\n');
      out.className = pass === this.cases.length ? 'ok' : 'bad';
      document.title = summary;
      window.__testResult = { pass: pass, total: this.cases.length };
    }
  };
})(window.JR);
