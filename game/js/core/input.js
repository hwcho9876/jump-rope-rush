// 키보드 입력. 게임 조작은 키보드만, 마우스는 UI 버튼 전용.
(function (JR) {
  'use strict';

  const LEFT = { ArrowLeft: 1, KeyA: 1 };
  const RIGHT = { ArrowRight: 1, KeyD: 1 };
  const JUMP = { Space: 1, ArrowUp: 1, KeyW: 1 };
  const CONFIRM = { Space: 1, Enter: 1, NumpadEnter: 1 };
  const BLOCK = { Space: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Tab: 1 };

  JR.Input = class Input {
    constructor(target) {
      this.left = false;
      this.right = false;
      this.lastDir = 0;        // 양쪽 동시 입력 시 마지막에 누른 쪽 우선
      this.jumpQueued = false;
      this.actions = { confirm: false, back: false, mute: false };
      this.textHandler = null; // 이름 입력 중일 때만: fn('A'..'Z'|'0'..'9'|'Backspace')
      this.onAnyKey = null;    // 첫 입력 때 소리 켜기(자동 재생 정책)

      target.addEventListener('keydown', (e) => this.onDown(e));
      target.addEventListener('keyup', (e) => this.onUp(e));
      target.addEventListener('blur', () => { this.left = this.right = false; });
    }

    onDown(e) {
      const c = e.code;
      if (this.onAnyKey) this.onAnyKey();
      // 학번 입력창은 브라우저의 텍스트 편집(붙여넣기·Backspace·방향키)을 그대로 사용한다.
      // SPACE/ENTER만 게임 시작 신호로 변환하고, 이동/점프 입력으로는 전달하지 않는다.
      if (e.target && e.target.id === 'studentId') {
        if (e.isComposing) return;
        if (CONFIRM[c] && !e.ctrlKey && !e.altKey && !e.metaKey) {
          e.preventDefault();
          if (!e.repeat) this.actions.confirm = true;
        } else if (c === 'KeyM' && !e.ctrlKey && !e.altKey && !e.metaKey) {
          e.preventDefault();
          if (!e.repeat) this.actions.mute = true;
        }
        return;
      }
      if (BLOCK[c]) e.preventDefault();
      if (this.textHandler) {
        let ch = null;
        if (/^Key[A-Z]$/.test(c)) ch = c.slice(3);
        else if (/^(Digit|Numpad)[0-9]$/.test(c)) ch = c.slice(-1);
        else if (c === 'Backspace') ch = 'Backspace';
        if (ch) { e.preventDefault(); this.textHandler(ch); return; }
      }
      if (LEFT[c]) { this.left = true; this.lastDir = -1; }
      if (RIGHT[c]) { this.right = true; this.lastDir = 1; }
      if (e.repeat) return;                // 꾹 누르기 반복 무시
      if (JUMP[c]) this.jumpQueued = true;
      if (CONFIRM[c]) this.actions.confirm = true;
      if (c === 'Escape') this.actions.back = true;
      if (c === 'KeyM') this.actions.mute = true;
    }

    onUp(e) {
      const c = e.code;
      if (LEFT[c]) { this.left = false; if (this.right) this.lastDir = 1; }
      if (RIGHT[c]) { this.right = false; if (this.left) this.lastDir = -1; }
    }

    moveDir() {
      if (this.left && this.right) return this.lastDir;
      return this.right ? 1 : this.left ? -1 : 0;
    }

    takeJump() { const j = this.jumpQueued; this.jumpQueued = false; return j; }

    takeActions() {
      const a = { confirm: this.actions.confirm, back: this.actions.back, mute: this.actions.mute };
      this.actions.confirm = this.actions.back = this.actions.mute = false;
      return a;
    }

    clearQueued() {
      this.jumpQueued = false;
      this.actions.confirm = this.actions.back = false;
    }
  };
})(window.JR);
