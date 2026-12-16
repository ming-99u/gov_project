/**
 * 짧은 수명 캐시 — 한 Worker 인스턴스 안에서만 산다 (lib/db.ts 의 운영자 집계, lib/cf-analytics.ts 의 CF 지표).
 *
 * Workers 무료 플랜 CPU 는 요청당 10ms 다. 운영자 화면처럼 무거운 조회를 매 요청 다시 돌리면
 * 한도를 넘겨 1102(자원 한도 초과)가 난다(2026-12-16 점검: /admin 오늘 4건 — 창고 9천 행을
 * 요청마다 1,000행씩 끝까지 읽었다). 몇 분 늦은 숫자를 보여 주는 편이 화면이 죽는 것보다 낫다.
 * 운영자가 바로 최신 값을 봐야 하면 get(true).
 */

export interface TtlCache<T> {
  /** 아직 신선한 값이면 돌려주고, 아니면 null. fresh=true 면 나이와 상관없이 null(다시 읽으라는 뜻) */
  get(fresh?: boolean): T | null;
  /** 나이와 상관없이 마지막 값 — 다시 읽다 실패했을 때 물러설 곳 */
  peek(): T | null;
  set(value: T): void;
  reset(): void;
  /** 마지막으로 담은 시각(ms). 담은 적이 없으면 null */
  at(): number | null;
}

export function ttlCache<T>(ttlMs: number, now: () => number = Date.now): TtlCache<T> {
  let entry: { at: number; value: T } | null = null;
  return {
    get(fresh = false) {
      if (fresh || !entry) return null;
      return now() - entry.at < ttlMs ? entry.value : null;
    },
    peek() {
      return entry ? entry.value : null;
    },
    set(value: T) {
      entry = { at: now(), value };
    },
    reset() {
      entry = null;
    },
    at() {
      return entry ? entry.at : null;
    },
  };
}
