/**
 * 지원사업 통계 (분야별·지역별 건수) — /api/stats 와 메인 서버 렌더링이 함께 쓴다.
 *
 * 2026-12-04: program_stats() RPC 대신 /open·목록과 같은 조회(listOpenHubPrograms)로 센다.
 * RPC 는 status 만 보고 세서 마감이 지난 글(그날 마감 정리가 아직 안 돈 글)과 종료일 없는 글의 지난 마감 문구까지
 * 포함했다 — 홈 히어로 "지원 368건" vs /open "366건"이 같은 시점에 갈라진 이유다.
 * 이제 세는 곳과 보여 주는 곳이 같은 함수를 쓰므로 건수가 어긋날 수 없다(둘 다 OPEN_HUB_LIMIT).
 * 조회 URL 이 /open 과 같아 Next Data Cache 도 함께 쓴다 — 배포 때 한 번만 DB 를 읽는다.
 *
 * 2026-12-13: 597 vs 607 불일치의 원인은 이 파일이 아니라 조회 쪽 상한이었다 — 공개 글이 600건을 넘어
 * `listOpenHubPrograms` 가 상시 공고 7건을 잘라 버렸다. 조회를 끝까지 읽게 고쳤으니(db.ts) 여기서는
 * 상한을 따로 두지 않고 받은 행을 그대로 센다. 헤드 카운트로 따로 세면 화면 필터(중복·마감)와 다시
 * 어긋나므로, "같은 목록을 세고 같은 목록을 보여 준다"는 규칙을 그대로 둔다.
 */
import { cache } from "react";
import { listOpenHubPrograms } from "@/lib/db";
import { normalizeSido } from "@/lib/regions";
import { CATEGORIES } from "@/lib/constants";

export interface ProgramStats {
  total: number;
  byCategory: Record<string, number>;
  byRegion: Record<string, number>;
  byRegionByCategory: Record<string, Record<string, number>>;
}

/**
 * 한 요청 안에서 여러 번 불러도(list 등) 조회·집계를 한 번만 한다 — layout·page 가 함께 쓰고,
 * Workers 무료 CPU 10ms 안에서 이 목록 집계가 두 번 돌지 않게 한다(빌드 때는 Data Cache 가 받쳐 준다).
 */
export const getProgramStats = cache(async function getProgramStats(): Promise<ProgramStats> {
  // listOpenHubPrograms 가 상태(공개·draft)·종료일(아직 마감 전)을 거른 목록이다.
  // /open 의 buildOpenHub 는 주소(slug) 없는 행을 세지 않으므로 여기서도 같은 기준으로 뺀다.
  const rows = (await listOpenHubPrograms()).filter((row) => !!row.slug);

  let total = 0;
  const byCategory: Record<string, number> = {};
  const byRegion: Record<string, number> = {};
  const byRegionByCategory: Record<string, Record<string, number>> = {};

  CATEGORIES.forEach((cat) => {
    byCategory[cat] = 0;
    byRegionByCategory[cat] = {};
  });

  rows.forEach((row) => {
    total += 1;

    const cat = row.category ?? "";
    const sido = row.region ? normalizeSido(row.region) : null;

    if (cat && byCategory[cat] !== undefined) byCategory[cat] += 1;
    if (sido) byRegion[sido] = (byRegion[sido] ?? 0) + 1;
    if (cat && sido && byRegionByCategory[cat] !== undefined) {
      byRegionByCategory[cat][sido] = (byRegionByCategory[cat][sido] ?? 0) + 1;
    }
  });

  return { total, byCategory, byRegion, byRegionByCategory };
});
