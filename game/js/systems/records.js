// 오늘 랭킹(날짜별 localStorage). 저장 실패해도 게임은 계속(메모리로 대체).
(function (JR) {
  'use strict';

  const PREFIX = 'jumprope.rank.';

  function safeStore(s) {
    const mem = {};
    return {
      get(k) {
        if (Object.prototype.hasOwnProperty.call(mem, k)) return mem[k];
        try { return s ? s.getItem(k) : null; } catch (e) { return null; }
      },
      set(k, v) {
        mem[k] = v;
        try { if (s) s.setItem(k, v); } catch (e) { /* 용량·권한 오류 무시 */ }
      }
    };
  }

  function defaultStorage() {
    try { return window.localStorage; } catch (e) { return null; }
  }

  JR.Records = class Records {
    // storage: getItem/setItem 객체(테스트용). 생략 시 localStorage
    constructor(cfg, storage) {
      this.cfg = cfg;
      this.size = cfg.records.rankSize;
      this.store = safeStore(storage === undefined ? defaultStorage() : storage);
      this.seq = 0;
    }

    static dateKey(date) {
      const d = date || new Date();
      const p = (n) => String(n).padStart(2, '0');
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }

    static cleanName(s, len) {
      return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, len || 3);
    }

    // 학번은 문자열로 유지(앞의 0도 보존). 이전 랭킹의 이름은 그대로 둔다.
    static cleanStudentId(s, len) {
      return String(s == null ? '' : s).replace(/[^0-9]/g, '').slice(0, len || 4);
    }

    static validStudentId(s, len) {
      const n = len || 4;
      return typeof s === 'string' && s.length === n && Records.cleanStudentId(s, n) === s;
    }

    key(date) { return PREFIX + Records.dateKey(date); }

    list(date) {
      let arr;
      try { arr = JSON.parse(this.store.get(this.key(date)) || '[]'); } catch (e) { arr = []; }
      if (!Array.isArray(arr)) return [];
      return arr.filter((r) => r && typeof r.score === 'number' && isFinite(r.score));
    }

    save(list, date) { this.store.set(this.key(date), JSON.stringify(list)); }

    static sort(list) {
      // 점수 높은 순, 같으면 먼저 세운 기록이 위
      return list.sort((a, b) => (b.score - a.score) || (a.at - b.at));
    }

    // entry: {name, score, t, level, grade} → {rank(1부터, 순위 밖이면 null), id}
    add(entry, date) {
      const id = Date.now().toString(36) + '-' + (++this.seq);
      const r = {
        id: id,
        name: entry.name || '???',
        score: Math.round(entry.score) || 0,
        t: entry.t || 0,
        level: entry.level || 1,
        grade: entry.grade || '',
        at: (date || new Date()).getTime() + this.seq * 1e-3
      };
      const list = Records.sort(this.list(date).concat([r])).slice(0, this.size);
      const idx = list.findIndex((x) => x.id === id);
      this.save(list, date);
      return { rank: idx >= 0 ? idx + 1 : null, id: idx >= 0 ? id : null };
    }

    rename(id, name, date) {
      const list = this.list(date);
      const r = list.find((x) => x.id === id);
      if (!r) return false;
      r.name = name || '???';
      this.save(list, date);
      return true;
    }

    // 지금 점수라면 오늘 몇 위인지(저장 안 함)
    rankOf(score, date) {
      const list = this.list(date);
      let n = 0;
      while (n < list.length && list[n].score >= score) n++;
      return n < this.size ? n + 1 : null;
    }
  };
})(window.JR);
