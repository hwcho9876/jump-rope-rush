// 게임 밸런스 값은 전부 여기서 관리한다. 코드에 하드코딩 금지.
// 단위: 시간 = 초, 거리 = 논리 픽셀(1280x720 기준), 속도 = 픽셀/초
(function (JR) {
  'use strict';

  JR.CONFIG = {
    sim: {
      stepHz: 120,        // 고정 시뮬레이션 주파수
      maxFrameDt: 0.25    // 한 프레임에서 처리할 최대 시간(멈춤 후 폭주 방지)
    },

    // 무한 모드: 시간 제한 없음, HP 0이면 종료
    game: {
      hp: 3,
      levelDuration: 10,        // 레벨 업 간격
      obstaclePickCount: 3,     // 판 시작 시 무작위로 고르는 방해 요소 수
      unlockLevels: [2, 3, 4],  // k번째로 고른 방해 요소가 처음 나오는 레벨
      levelGrace: 0.75,          // 레벨 업 직후 새 장애물 금지 시간
      overtimeLevel: 6,         // 이 레벨(50초)부터 OVERTIME: 방해 요소가 쉬지 않고 이어짐(부스 회전용)
      bannerTime: 1.8,          // 레벨 안내 표시 시간
      picksTime: 2.8,           // 시작 시 "이번 판 방해 요소" 표시 시간
      endInputLock: 0.8         // 게임 오버 직후 입력 무시(연타로 넘어가기 방지)
    },

    view: {
      width: 1280,
      height: 720,
      groundY: 600        // 땅 높이(y)
    },

    player: {
      width: 44,          // 판정 폭 = 그려지는 발 폭
      height: 100,
      startX: 640,
      minX: 470,          // 이동 가능 범위(줄 가운데 구역)
      maxX: 810,
      moveSpeed: 420,
      jumpHeight: 120,    // 점프 최고 높이
      airTime: 0.5,       // 체공 시간(고정)
      jumpBuffer: 0.1     // 착지 직전 입력을 기억하는 시간
    },

    rope: {
      leftHandX: 250,
      rightHandX: 1030,
      handY: 470,         // 손잡이 높이
      swing: 126,         // 줄 가운데가 손잡이에서 벗어나는 최대 거리
      thickness: 6,
      firstPassDelay: 1.6,          // 시작 후 첫 통과까지(카운트다운 대신 준비 시간)
      warmupPeriods: [1.8, 1.6, 1.4], // 처음 몇 회전은 느리게
      startPeriod: 1.2,             // 준비 회전 이후 회전 주기
      minPeriod: 0.7,               // 최대 속도 제한(회전 주기 하한)
      levelSpeedGain: 0.42,        // 레벨당 최대 속도까지 남은 주기 차이 42% 감소(연속 가속)
      minGroundTime: 0.08,          // 검증용: 착지 후 다음 점프까지 최소 지상 시간
      judgeWindow: 0.04,            // 통과 시각 ± 판정창
      nearMissMargin: 22,           // 이보다 적게 여유를 두고 넘으면 Near Miss
      lookahead: 3.0,               // 미리 생성해 두는 시간
      cueCount: 3                   // 처음 N번은 "JUMP!" 안내 표시
    },

    hit: {
      invincibleTime: 1.2
    },

    // 점수: 줄 1개 성공 = pass × 콤보 배율. 피격 시 콤보 0.
    score: {
      pass: 100,
      comboStep: 10,        // 콤보 10마다
      multStep: 0.5,        // 배율 +0.5
      maxMult: 3,
      near: 50,             // 아슬아슬하게 넘음
      dodge: 50,            // 낙하물 회피
      read: 50,             // 가짜 줄에 안 속음
      burst: 200,           // 연속 줄 전부 성공
      survivalPerSec: 10,   // 게임 오버 시 생존 초 × 이 값
      // 높은 것부터. Phase 6 밸런스 시뮬레이션(run-balance.bat) 점수 분포 기준:
      //   SILVER = 처음 하는 사람 상위 ~30% / 보통 사람 하위권
      //   GOLD   = 보통 사람 상위 ~25%
      //   MASTER = 잘하는 사람 평균 이상
      grades: [
        { name: 'MASTER', min: 60000, color: '#ff5dd8' },
        { name: 'GOLD',   min: 25000, color: '#ffd93d' },
        { name: 'SILVER', min: 8000,  color: '#d6e2f0' },
        { name: 'BRONZE', min: 0,     color: '#e09a5a' }
      ]
    },

    records: {
      rankSize: 10,         // 오늘 랭킹 인원
      titleRankSize: 5,     // 타이틀에 보이는 인원
      nameLength: 4,         // 학번 숫자 4자리
      resultIdleTime: 20    // 결과 화면에서 입력 없으면 타이틀로(초)
    },

    // 시각 효과(판정에 영향 없음)
    fx: {
      particlesMax: 400,    // 동시에 존재하는 파티클 상한(성능)
      textMax: 5,           // 떠오르는 글자 상한
      trailCount: 2,        // 진짜 줄 잔상 개수(가짜 줄엔 없음 → 구분 단서)
      trailStep: 0.022,     // 잔상 간격(초)
      trailAlpha: 0.22,
      shakeHit: 12,         // 피격 화면 흔들림(px)
      shakeImpact: 3,       // 낙하물 착지
      shakeDecay: 10,       // 클수록 빨리 멈춤
      deathDelay: 1.0,      // 마지막 피격 후 결과 화면까지(초)
      dangerPulse: 1.6      // HP 1일 때 화면 가장자리 붉은 맥박(Hz)
    },

    // 효과음: 파일 없이 WebAudio로 합성(exe·오프라인에서도 동작). M = 음소거
    sound: {
      volume: 0.6,
      maxVoices: 24,        // 동시 발음 상한
      minGap: 0.03,         // 같은 소리 연속 재생 최소 간격(초)
      slap: 0.35            // 줄이 바닥 치는 소리 크기(리듬 단서). 가짜 줄은 소리 없음
    }
  };
})(window.JR);
