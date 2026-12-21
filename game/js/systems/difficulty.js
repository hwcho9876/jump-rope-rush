// 무한 모드 난이도: 시각 → 레벨, 줄 속도, 방해 요소 등장·강도. 설정 검증도 여기서.
(function (JR) {
  'use strict';

  JR.obstacleDef = function (cfg, key) {
    const list = cfg.obstacles.catalog;
    for (let i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
    return null;
  };

  // 목록에서 n개를 겹치지 않게 무작위 선택(시드 난수 → 재현 가능)
  JR.pickObstacles = function (rng, keys, n) {
    const a = keys.slice();
    for (let i = 0; i < n && i < a.length; i++) {
      const j = i + Math.floor(rng.next() * (a.length - i));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a.slice(0, n);
  };

  JR.DifficultyManager = class DifficultyManager {
    // picks: 이번 판 방해 요소 키(등장 순서)
    constructor(cfg, picks) {
      this.cfg = cfg;
      this.picks = picks;
      this.levelDuration = cfg.game.levelDuration;
      this.unlockT = {};
      picks.forEach((k, i) => { this.unlockT[k] = (cfg.game.unlockLevels[i] - 1) * this.levelDuration; });
    }

    levelAt(t) { return Math.floor(t / this.levelDuration + 1e-9) + 1; }
    levelStart(level) { return (level - 1) * this.levelDuration; }
    levelProgress(t) {
      const p = (t - this.levelStart(this.levelAt(t))) / this.levelDuration;
      return p < 0 ? 0 : p > 1 ? 1 : p;
    }

    // 줄 1회전 시간: 시간이 갈수록 minPeriod에 점점 가까워짐(끝없이 빨라지지 않음)
    ropePeriodAt(t) {
      const r = this.cfg.rope;
      // 레벨 진행률에 따라 연속 보간: 레벨당 남은 주기 차이에 같은 비율을 적용.
      return r.minPeriod + (r.startPeriod - r.minPeriod) * Math.pow(1 - r.levelSpeedGain, Math.max(0, t) / this.levelDuration);
    }
    // 기획서의 ropeRotationSpeed(초당 회전 수)
    ropeSpeedAt(t) { return 1 / this.ropePeriodAt(t); }

    unlockTime(key) { return this.unlockT[key]; }
    isActive(key, t) { const u = this.unlockT[key]; return u !== undefined && t >= u - 1e-9; }
    activeObstacles(t) { return this.picks.filter((k) => this.isActive(k, t)); }

    // 이 레벨에서 처음 나오는 방해 요소 키(없으면 null)
    unlockAtLevel(level) {
      const i = this.cfg.game.unlockLevels.indexOf(level);
      return i >= 0 && i < this.picks.length ? this.picks[i] : null;
    }

    // 0..1: 등장 직후 약하게 → 점점 강하게(Phase 3에서 빈도·개수에 사용)
    obstacleIntensity(key, t) {
      const u = this.unlockT[key];
      if (u === undefined || t < u) return 0;
      return 1 - Math.exp(-(t - u) / this.cfg.obstacles.intensityTime);
    }

    // 레벨 업 직후(레벨 1 제외): 새 장애물 생성 금지 구간
    inGrace(t) {
      const lv = this.levelAt(t);
      return lv > 1 && t - this.levelStart(lv) < this.cfg.game.levelGrace;
    }

    // 후반 가속: 이 레벨부터 방해 요소 사이 쉬는 회전이 0~1번(잘하는 사람도 결국 끝나게)
    isOvertime(t) { return this.levelAt(t) >= this.cfg.game.overtimeLevel; }
  };

  // 설정 오류 목록(빈 배열 = 정상). 밸런스 값을 고치다 생기는 불가능한 조합을 막는다.
  JR.validateConfig = function (cfg) {
    const err = [];
    const g = cfg.game, rc = cfg.rope, pc = cfg.player;
    const catalog = (cfg.obstacles && cfg.obstacles.catalog) || [];

    if (!(g.hp >= 1) || g.hp !== Math.floor(g.hp)) err.push('hp는 1 이상 정수');
    if (!(g.levelDuration > 0)) err.push('levelDuration > 0 필요');

    const keys = catalog.map((c) => c.key);
    if (new Set(keys).size !== keys.length) err.push('방해 요소 키 중복');
    if (g.obstaclePickCount > catalog.length) err.push('obstaclePickCount(' + g.obstaclePickCount + ') > 방해 요소 수(' + catalog.length + ')');
    if (g.unlockLevels.length !== g.obstaclePickCount) err.push('unlockLevels 개수 ≠ obstaclePickCount');
    g.unlockLevels.forEach((lv, i) => {
      if (lv < 2) err.push('unlockLevels[' + i + ']: 레벨 1은 기본 줄만');
      if (i > 0 && lv <= g.unlockLevels[i - 1]) err.push('unlockLevels는 오름차순(한 레벨에 하나씩)');
    });
    if (!(g.overtimeLevel > Math.max.apply(null, g.unlockLevels.concat([1])))) err.push('overtimeLevel은 마지막 방해 요소 등장 레벨보다 커야 함');

    const physMin = pc.airTime + rc.minGroundTime;
    if (rc.minPeriod < physMin) err.push('minPeriod(' + rc.minPeriod + ') < 체공+최소지상(' + physMin + ')');
    if (rc.startPeriod < rc.minPeriod) err.push('startPeriod < minPeriod');
    if (!(rc.levelSpeedGain > 0 && rc.levelSpeedGain < 1)) err.push('levelSpeedGain은 0~1 사이');
    if (!(rc.minGroundTime >= 0)) err.push('minGroundTime ≥ 0 필요');
    rc.warmupPeriods.forEach((p, i) => { if (p < rc.minPeriod) err.push('warmupPeriods[' + i + '] < minPeriod'); });

    // 이동 범위 끝에서도 점프로 넘을 수 있는 줄 높이인지
    const edgeX = pc.minX - pc.width / 2;
    const ropeY = JR.RopeGeometry.yAt(rc, edgeX, 0) - rc.thickness / 2;
    const need = cfg.view.groundY - ropeY;
    if (need > pc.jumpHeight * 0.6) err.push('이동 범위 끝 줄 높이(' + need.toFixed(1) + 'px)가 점프 높이 대비 너무 높음');
    if (pc.minX < rc.leftHandX || pc.maxX > rc.rightHandX) err.push('이동 범위가 줄 밖');

    // 방해 요소: 물리적으로 넘을 수 있는 박자·피할 수 있는 낙하 간격인지
    const o = cfg.obstacles;
    const sep = physMin;
    if (!(o.multi.countMin >= 1 && o.multi.countMax >= o.multi.countMin)) err.push('multi.countMin ≥ 1, countMax ≥ countMin 필요');
    if (!(o.multi.previewTime >= 0)) err.push('multi.previewTime ≥ 0 필요');
    if (!(o.multi.jitterStart > 0 && o.multi.jitterEnd >= o.multi.jitterStart)) err.push('multi.jitterStart > 0, jitterEnd ≥ jitterStart 필요');
    if (!(o.multi.gapReserve > 0 && o.multi.maxGapRatio > 0 && o.multi.maxGapRatio < 1 && rc.minPeriod * o.multi.maxGapRatio > sep + o.multi.gapReserve)) err.push('multi: 기본 최단 주기 안에 엇박 여유 필요');
    if (o.speed.minPeriod < sep - 1e-9) err.push('speed.minPeriod < 연속 점프 최소 간격');
    if (o.consecutive.intervalEnd < sep - 1e-9) err.push('consecutive.intervalEnd < 연속 점프 최소 간격');
    if (o.fake.lead >= pc.airTime) err.push('fake.lead는 체공 시간보다 짧아야 함');
    const f = o.falling;
    if (f.intervalEnd * 0.85 < f.warnStart + f.fallTime) err.push('낙하 간격이 경고+낙하 시간보다 짧음(겹침)');
    if (2 * (f.radius + pc.width / 2 + f.safeMargin) >= pc.maxX - pc.minX) err.push('낙하물이 이동 범위 전체를 덮음');
    catalog.forEach((c) => { if (!JR.Obstacles || !JR.Obstacles.get(c.key)) err.push('방해 요소 모듈 없음: ' + c.key); });

    return err;
  };
})(window.JR);
