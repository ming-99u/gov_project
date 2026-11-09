/**
 * 나이 계산 — 한국 복지사업은 만 나이와 연 나이가 섞여 있다. 설계는 docs/pii-encryption.md
 *
 * - **원칙은 만 나이다.** 만 나이 통일법(2023) 이후 행정·민사상 나이는 만 나이이고,
 *   복지 제도는 원래부터 만 나이였다 (기초연금 만 65세, 아동수당 만 8세 미만).
 * - **그런데 청년정책은 공고를 출생연도 구간으로 적는 일이 흔하다.** 청년기본법이
 *   "다른 법령·조례에서 달리 정하면 그에 따를 수 있다" 고 열어 뒀기 때문이다.
 *   실제로 「제주 청년 이사비 지원」 공고가 `19~39세 청년 (1986년~2007년 출생)` 이라고 적는다.
 *
 * 그래서 한 가지로 통일하지 않고 **둘 다 계산해서 3단으로 판정**한다.
 * 안내 사이트에서는 '자격 있는 걸 안 보여주는 것' 이 '경계라고 알려주는 것' 보다 나쁘다.
 */

/** 만 나이 — 생일이 지났으면 올해−출생연도, 아직이면 거기서 1을 뺀다 */
export function koreanAge(birthDate: string | null, today: Date = new Date()): number | null {
  const born = parseBirthDate(birthDate);
  if (!born) return null;
  let age = today.getFullYear() - born.year;
  const monthDiff = today.getMonth() + 1 - born.month;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < born.day)) age -= 1;
  return age >= 0 && age <= 120 ? age : null;
}

/** 연 나이 — 올해 − 출생연도. 공고가 출생연도 구간으로 적혔을 때의 기준 */
export function yearAge(birthDate: string | null, today: Date = new Date()): number | null {
  const born = parseBirthDate(birthDate);
  if (!born) return null;
  const age = today.getFullYear() - born.year;
  return age >= 0 && age <= 120 ? age : null;
}

/** `YYYY-MM-DD` 를 읽는다. 형식이 아니거나 달력에 없는 날이면 null */
function parseBirthDate(value: string | null): { year: number; month: number; day: number } | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  // 2월 30일 같은 날을 거른다 — Date 가 조용히 3월로 넘겨 버리기 때문
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() + 1 !== month || d.getUTCDate() !== day) return null;
  return { year, month, day };
}

export type AgeVerdict = "pass" | "unknown" | "fail";

/**
 * 사업의 나이 범위에 맞는지 판정한다.
 *
 * - `pass`    — **만 나이**가 범위 안 (만 나이가 법 원칙)
 * - `unknown` — 만 나이는 벗어났는데 **연 나이**가 범위 안 → 공고가 출생연도 기준일 수 있다. '확인 필요'
 * - `fail`    — 둘 다 벗어남
 *
 * 범위가 아예 없으면(둘 다 null) 따질 게 없으므로 `pass`.
 * 생년월일을 입력하지 않았으면 `unknown` — 모르는 것을 '미해당' 으로 처리하면 안 된다.
 */
export function ageVerdict(
  birthDate: string | null,
  min: number | null,
  max: number | null,
  today: Date = new Date()
): AgeVerdict {
  if (min === null && max === null) return "pass";

  const full = koreanAge(birthDate, today);
  if (full === null) return "unknown";

  const lo = min ?? 0;
  const hi = max ?? 200;
  if (full >= lo && full <= hi) return "pass";

  const yr = yearAge(birthDate, today);
  if (yr !== null && yr >= lo && yr <= hi) return "unknown";

  return "fail";
}

/**
 * 출생연도만 있던 기존 행을 생년월일로 옮길 때 쓴다 (017 마이그레이션).
 *
 * **12월 31일로 둔다.** 1월 1일이 아니다 — 이유가 있다.
 *
 * 출생연도만 알면 그 사람의 진짜 만 나이는 `올해−출생연도` 이거나 거기서 1을 뺀 값, 둘 중 하나다.
 * 12월 31일로 가정하면 `koreanAge` 가 **낮은 쪽**을, `yearAge` 가 **높은 쪽**을 돌려줘서
 * 위 `ageVerdict` 의 3단 판정이 **가능한 두 나이를 정확히 다 훑는다.**
 *
 * 1월 1일로 두면 둘 다 높은 쪽(`올해−출생연도`)이 되어, 상한이 있는 사업(청년 만 34세 이하)에서
 * 실제로는 자격이 있는 사람을 `fail` 로 걸러 버린다 — 연 나이 보정은 위로만 작동하기 때문에 구제되지 않는다.
 *
 * 사용자가 `/me` 에서 실제 생년월일을 넣으면 정확해진다.
 */
export function birthYearToDate(birthYear: number | null): string | null {
  if (!birthYear || birthYear < 1900 || birthYear > 2200) return null;
  return `${birthYear}-12-31`;
}
