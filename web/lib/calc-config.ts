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
import { DEFAULT_CALC_RULES, mergeCalcRules, type CalcRuleSlug, type CalcRules } from "./calc-rules";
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
