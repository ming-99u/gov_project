/**
 * 바닥글 '지역별' 링크 — **DB 를 읽지 않고** 배포 때 뽑아 둔 지역별 공개 글 수(lib/footer-regions.json)만 본다.
 *
 * 왜 (2026-12-18 점검)
 *  `app/layout.tsx` 가 모든 페이지 렌더마다 `getProgramStats()` 로 공개 글 747건을 조회·집계했다. 그 값은
 *  바닥글 지역 링크 8곳을 고르는 데만 쓰이는데, 요청 중에 페이지를 다시 그리는 경우(배포 뒤 캐시 미스·
 *  새 글 상세 프리페치)마다 그 조회가 얹혀 Workers 무료 CPU 10ms 를 넘겼다(하루 503 188건, 원인
 *  `Worker exceeded CPU time limit`). 배포 때 정해지면 그만인 값이라 JSON 으로 미리 만들어 둔다.
 *
 * 값이 없거나 비면 예전 고정 목록으로 물러난다 — 바닥글이 비는 일은 없어야 한다.
 * JSON 은 scripts/footer-regions.mjs 가 배포 전(prebuild)에 갱신한다.
 */
import snapshot from "./footer-regions.json";
import { normalizeSido } from "./regions";

/** 통계를 못 읽던 시절의 고정 목록 — 지금도 마지막 안전판이다 */
export const DEFAULT_FOOTER_REGIONS = ["서울", "경기", "부산", "인천", "대구", "대전", "광주", "제주"];

interface FooterSnapshot {
  as_of?: string;
  regions?: Record<string, number>;
}

/** 배포 때 뽑아 둔 파일의 기준일 — 화면·테스트에서 "언제 값인지" 확인용 */
export const FOOTER_REGIONS_AS_OF: string | null = (snapshot as FooterSnapshot).as_of ?? null;

/**
 * 바닥글에 걸 지역 이름 — 글이 있는 시도만, 글 많은 순 상위 limit 곳.
 * DB 표기("서울특별시"·"제주도")는 lib/regions.ts 의 normalizeSido 로 약칭("서울"·"제주")에 모은다.
 */
export function footerRegions(limit = 8, snapshotData: FooterSnapshot = snapshot as FooterSnapshot): string[] {
  const counts: Record<string, number> = {};
  for (const [raw, n] of Object.entries(snapshotData.regions ?? {})) {
    const sido = normalizeSido(raw);
    if (!sido || sido === "전국" || !(typeof n === "number" && n > 0)) continue;
    counts[sido] = (counts[sido] ?? 0) + n;
  }
  const ranked = Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, Math.max(0, limit))
    .map(([name]) => name);
  return ranked.length ? ranked : DEFAULT_FOOTER_REGIONS.slice(0, Math.max(0, limit));
}
