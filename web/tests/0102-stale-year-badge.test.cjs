// 복지모아 2027-01-02 점검 — 신청 기간·금액 기준에 작년·재작년 연도가 남은 글 상단 배지
//   군포 학자금 2건("2026년 상반기 예정") · 당진 월동난방비("2023년 12월 기준 12만원 예정") ·
//   부산 작은 결혼식("2026년 1월~예산 범위 내") → 상세 상단 '원문에서 올해 기준 확인 필요'
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { lib } = require("./_load-ts.cjs");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");
const stale = lib("stale-year");
const NOW = new Date("2027-01-02T00:00:00Z"); // KST 2027-01-02

assert.equal(stale.STALE_YEAR_LABEL, "원문에서 올해 기준 확인 필요");

// ① 군포시 학자금 2건 — 신청 기간 "2026년 상반기 예정"
const gunpo = stale.staleYearNotice({ deadline: "2026년 상반기 예정", amount: "- 채무액 범위 안에서 최대 100만원을 지원해요", now: NOW });
assert.ok(gunpo, "2026년 상반기 예정 → 배지");
assert.equal(gunpo.label, "원문에서 올해 기준 확인 필요");
assert.deepEqual(gunpo.fields, ["신청 기간"]);
assert.deepEqual(gunpo.years, [2026]);
assert.match(gunpo.reason, /2026년/);

// ② 당진시 월동난방비 — 금액 "원문에는 2023년 12월 기준 12만원 예정으로 적혀 있어요"
const dangjin = stale.staleYearNotice({
  deadline: "상시",
  amount: "- 1년에 한 번 월동난방비를 지원해요\n- 원문에는 2023년 12월 기준 12만원 예정으로 적혀 있어요. 해마다 금액이 달라질 수 있어요",
  now: NOW,
});
assert.ok(dangjin, "2023년 12월 기준 → 배지");
assert.deepEqual(dangjin.fields, ["금액 기준"]);
assert.deepEqual(dangjin.years, [2023]);

// ③ 부산 공공예식장 작은 결혼식 — "2026년 1월~예산 범위 내"
const busan = stale.staleYearNotice({ deadline: "2026년 1월~예산 범위 내", amount: "1쌍당 최대 100만원", now: NOW });
assert.ok(busan, "2026년 1월~ → 배지");
assert.deepEqual(busan.fields, ["신청 기간"]);
assert.deepEqual(busan.years, [2026]);

// 해설 quick 에만 기준이 있는 경우
const quick = stale.staleYearNotice({ quickWhen: "2026년 하반기 예정", now: NOW });
assert.ok(quick && quick.fields.includes("신청 기간"));

// ④ 이미 갱신된 글·조건 문구는 배지를 띄우지 않는다
const negatives = [
  { deadline: "2026-12-10 ~ 2027-01-05" }, // 올해까지 이어지는 기간
  { deadline: "2026년 7월 말~8월 말, 2027년 2월~3월(예정)" },
  { deadline: "합천군 2026. 12 ~ 2027. 1" },
  { deadline: "상시(2025. 11. 3. ~ 계속)" },
  { deadline: "상시(보험기간 2026. 2. 23. ~ 2027. 2. 22.)" },
  // 2027년 기준으로 이미 개편된 금액 — 2026년은 옛 출생아 조건일 뿐
  { amount: "- 2027년 1월 1일 이후 태어난 아이는 100만원\n- 2026년 12월 31일 이전에 태어난 아이는 50만원" },
  // 출생연도·가입기간 조건은 금액 '기준' 이 아니다
  { amount: "- 2025년 3월 30일 이전에 가입한 분은 최대 30만원" },
  { amount: "- 2023년 1월 1일 이후 태어난 아이부터 해당돼요" },
  { deadline: "상시", amount: "- 월 20만원" },
];
for (const input of negatives) {
  assert.equal(stale.staleYearNotice({ ...input, now: NOW }), null, `배지가 뜨면 안 된다: ${JSON.stringify(input)}`);
}

// 마감으로 내려간 글은 마감 안내가 이미 있다
assert.equal(stale.staleYearNotice({ deadline: "2026년 상반기 예정", expired: true, now: NOW }), null);

// 해가 바뀌면 기준 연도도 함께 움직인다 — 2027년에 2027년 기준은 배지가 아니다
assert.equal(stale.staleYearNotice({ deadline: "2027년 상반기 예정", now: NOW }), null);

// ⑤ 상세 화면 상단에 배지·사유를 그린다
const page = read("app/post/[slug]/page.tsx");
assert.match(page, /import \{ staleYearNotice \} from "@\/lib\/stale-year";/);
assert.match(page, /const yearCheck = staleYearNotice\(\{/);
assert.match(page, /deadline: post\.마감일/);
assert.match(page, /amount: post\.지원금액/);
assert.match(page, /expired: post\.마감/);
assert.match(page, /\{yearCheck && <Badge variant="warning" label=\{yearCheck\.label\} \/>\}/, "제목 위 배지 줄에 경고 배지");
assert.match(page, /\{yearCheck\.reason\}/, "배지 아래 이유 한 줄");

console.log("0102 stale year badge: ok");
