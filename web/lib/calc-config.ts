/**
 * 계산기 법정 수치의 DB 판 — Supabase `curated_pages`(kind = 'calc_rule') 를 읽어 기본값에 병합한다.
 *
 * 원칙
 *  - **코드가 기본값**(lib/calc-rules.ts 의 DEFAULT_CALC_RULES), DB 는 덮어쓰기만 한다.
 *    마이그레이션 전·시드 전·DB 미연결(빌드)·일시 장애에서는 기본값 그대로 계산기가 뜬다.
 *  - 캐시: 화면은 `revalidate = false` 라 배포 때 만든 HTML 을 그대로 쓴다(docs/isr-cache.md).
 *    DB 규칙 값은 `publicDb()` 의 Data Cache 에 PUBLIC_REVALIDATE(배포 전까지) 동안 남는다.
 *    **DB 를 고쳐도 다음 배포 전에는 화면이 바뀌지 않는다** — 시드·수정은 배포와 함께 넣는다.
 *  - 잘못된 값이 들어와도 계산이 깨지지 않는다 — 병합은 모양(mergeCalcRule)이 맞는 칸만 반영한다.
 *
 * 이 파일은 서버에서만 쓴다(service_role 키). 클라이언트 컴포넌트는 값을 prop 으로 받는다.
 */
import { DEFAULT_CALC_RULES, isStaleCalcPayload, mergeCalcRules, verifiedDate, type CalcRuleSlug, type CalcRules } from "./calc-rules";
import { listCuratedRows } from "./curated";

/** DB 에 있는 계산기 규칙을 모두 읽어 기본값에 덮어쓴다 (없으면 기본값 그대로) */
export async function loadCalcRules(): Promise<CalcRules> {
  const rows = await listCuratedRows("calc_rule");
  const overrides: Record<string, unknown> = {};
  for (const row of rows) {
    if (!row.slug || !(row.slug in DEFAULT_CALC_RULES)) continue;
    if (row.payload && typeof row.payload === "object") overrides[row.slug] = row.payload;
  }
  return mergeCalcRules(overrides);
}

/** 계산기 하나의 규칙 — /calculator/<slug> 의 서버 컴포넌트가 읽어 클라이언트에 넘긴다 */
export async function loadCalcRule<S extends CalcRuleSlug>(slug: S): Promise<CalcRules[S]> {
  const all = await loadCalcRules();
  return all[slug];
}

/**
 * 계산기별 **마지막 확인일** — DB `curated_pages`(kind='calc_rule')의 `verified_at`.
 *
 * 왜: 수치는 DB 로 바꾸면서 확인일만 코드 상수(`RULES_CHECKED_AT = 2026-11-05`)로 남아 있어,
 * 매일 재확인해도 화면·`llms.txt`·사이트맵이 11-05 로 굳어 보였다(2026-12-06 지적).
 * 규칙을 다시 확인해 `verified_at` 을 올리면 다음 배포부터 그 날짜가 그대로 나간다.
 * DB 에 못 붙거나 그 slug 의 행이 없으면 빈 맵/빠진 칸 — 부르는 쪽이 `pickVerifiedAt()` 으로 코드 값에 넘긴다.
 */
export async function loadCalcVerifiedDates(): Promise<Record<string, string>> {
  const rows = await listCuratedRows("calc_rule");
  const out: Record<string, string> = {};
  for (const row of rows) {
    if (!row.slug || !(row.slug in DEFAULT_CALC_RULES)) continue;
    // 지난 해 값이 든 행의 확인일은 지금 화면 숫자의 확인일이 아니다 — 코드 확인일로 넘긴다
    if (isStaleCalcPayload(row.slug as CalcRuleSlug, row.payload)) continue;
    const at = verifiedDate(row.verified_at);
    if (at) out[row.slug] = at;
  }
  return out;
}
