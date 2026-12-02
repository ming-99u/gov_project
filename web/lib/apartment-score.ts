/**
 * 청약 가점(가점제 84점) 배점 — 계산기 화면(app/calculator/apartment)과 기준표(lib/calc-lookup.ts)가 함께 쓴다.
 *
 * 무주택 기간 32점 + 부양가족 35점 + 청약통장 가입기간 17점 = 84점.
 * 출처: 주택공급에 관한 규칙 별표(무주택세대구성원 가점), 청약홈 안내.
 * 계산기 컴포넌트 밖으로 옮긴 이유 — 서버가 그리는 기준표(JS 없이 읽히는 표)와 화면 점수가
 * 같은 함수에서 나와야 두 곳이 어긋나지 않는다.
 */

/** 무주택 기간 점수 (최대 32점) — 만 30세 미만 미혼은 0점 고정 */
export function noHomePoint(years: number, isUnder30Unmarried: boolean): number {
  if (isUnder30Unmarried) return 0;
  if (years < 1) return 2;
  const pts = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32];
  const idx = Math.min(Math.floor(years), 15);
  return pts[idx];
}

/** 부양가족 수 점수 (최대 35점) — 본인 포함 인원 × 5점 */
export function dependentPoint(count: number): number {
  return Math.min(count + 1, 6) * 5;
}

/** 청약통장 가입기간 점수 (최대 17점) — 6개월 미만 1점, 1년 미만 2점 */
export function savingPoint(years: number): number {
  if (years < 0.5) return 1;
  if (years < 1) return 2;
  return Math.min(Math.floor(years) + 2, 17);
}

/** 점수 등급 — 화면 배지와 문구 */
export function scoreGrade(score: number): { label: string; color: string; desc: string } {
  if (score >= 70) return { label: "매우 높음", color: "#059669", desc: "서울 주요 단지도 도전 가능한 수준입니다" };
  if (score >= 55) return { label: "높음", color: "#0891b2", desc: "수도권 중·대형 단지 당첨 가능성이 있습니다" };
  if (score >= 40) return { label: "보통", color: "#d97706", desc: "지방 또는 비인기 지역 도전을 추천합니다" };
  return { label: "낮음", color: "#dc2626", desc: "가점을 더 쌓은 후 청약을 고려해보세요" };
}
