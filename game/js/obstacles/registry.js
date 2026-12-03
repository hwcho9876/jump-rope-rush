// 방해 요소 모듈 등록소. 각 모듈은 독립 파일에서 register()로 등록한다.
//  kind 'beat'   : 줄 통과 박자를 만드는 모듈 → build(ctx) → 청크(PatternPlanner가 검증·적용)
//  kind 'spatial': 시간에 따라 스스로 생성하는 모듈 → createSpawner(sim) → { update(t) }
(function (JR) {
  'use strict';

  const modules = {};
  JR.Obstacles = {
    register(m) { modules[m.key] = m; },
    get(key) { return modules[key] || null; },
    keys() { return Object.keys(modules); }
  };
})(window.JR);
