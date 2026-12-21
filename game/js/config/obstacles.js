// 방해 요소 설정. 판마다 catalog에서 game.obstaclePickCount개를 무작위로 고른다.
// ability: 이 방해 요소가 시험하는 능력(설계 기준)
// 강도(I, 0..1): 처음 등장은 항상 0(같은 쉬운 패턴), 이후 1 - e^(-경과/intensityTime)
(function (JR) {
  'use strict';

  JR.CONFIG.obstacles = {
    intensityTime: 20,     // 장애물 해금 뒤 강도 상승 시간 상수

    // 방해 요소 사이에 끼는 일반 회전 수(강도에 따라 max → min, +0~1 무작위)
    normalGap: { max: 3, min: 1 },

    // 다중 줄: 평소 반 주기 목표, 물리적 하한으로 보정하고 매 쌍마다 무작위 엇박
    multi: {
      countMin: 3,         // 파란 줄 통과 수(강도 0 → 1). 총 점프 = 2 × 이 값
      countMax: 6,
      previewTime: 0.5,    // 파란 줄이 돌기 전 머리 위에 먼저 보이는 시간
      jitterStart: 0.06,  // 처음 엇박 목표 편차(초)
      jitterEnd: 0.11,    // 후반 엇박 목표 편차(초)
      gapReserve: 0.05,   // 최단 점프 간격 위에 남겨 두는 엇박용 여유
      maxGapRatio: 0.99   // 어떤 엇박도 기본 주기보다 길어지지 않게 제한
    },

    // 가짜 줄: 진짜 줄 lead초 앞에서 지나가는 반투명 점선 줄(충돌 없음)
    fake: {
      lead: 0.25,          // 가짜에 맞춰 뛰면 착지 순간 진짜 줄이 옴
      countMax: 3,
      alpha: 0.35
    },

    // 빠른 줄: 경고(빨간 깜빡임) 1회전 뒤 N회전 동안 빨라짐
    speed: {
      factor: 0.8,         // 주기 배율(작을수록 빠름). Phase 6: 0.72 → 0.8(다른 요소보다 2배 치명적이었음)
      minPeriod: 0.60,
      rotationsMin: 3,
      rotationsMax: 6
    },

    // 연속 줄: "×N" 표시 1회전 뒤 짧고 일정한 간격으로 N번, 그다음 쉬는 회전
    consecutive: {
      countMin: 3,
      countMax: 6,
      intervalStart: 0.72,
      intervalEnd: 0.60,
      restFactor: 1.4
    },

    // 낙하물: 경고(그림자) → 낙하. 적을 땐 머리 근처, 많아지면 무작위
    falling: {
      radius: 26,
      startY: -40,
      warnStart: 1.1,      // 경고 시간(강도 0 → 1)
      warnEnd: 0.8,
      fallTime: 0.55,
      intervalStart: 6.0,  // 낙하 간격(강도 0 → 1)
      intervalEnd: 2.2,
      countMax: 4,
      targetJitter: 24,    // 머리 근처 모드: 플레이어 위치 ± 이 값
      randomFrom: 0.35,    // 강도가 이 이상이면 무작위 위치
      reaction: 0.3,       // 검증용 사람 반응 시간
      safeMargin: 8        // 안전 구역 여유(px)
    },

    catalog: [
      { key: 'falling',     name: '낙하물',  desc: '그림자를 피해 좌우로!',  color: '#ff6b6b', ability: '위치 판단(좌우 회피)' },
      { key: 'multi',       name: '다중 줄', desc: '두 줄이 엇박으로 온다!', color: '#4d96ff', ability: '빠르고 불규칙한 두 줄 읽기' },
      { key: 'fake',        name: '가짜 줄', desc: '반투명한 줄은 무시!',    color: '#c77dff', ability: '참기(판단 후 안 뛰기)' },
      { key: 'speed',       name: '빠른 줄', desc: '빨간 줄은 빨라진다!',    color: '#ff9f1c', ability: '템포 변화 적응' },
      { key: 'consecutive', name: '연속 줄', desc: '숫자만큼 연속 점프!',    color: '#6bcb77', ability: '빠른 연속 점프' }
    ]
  };
})(window.JR);
