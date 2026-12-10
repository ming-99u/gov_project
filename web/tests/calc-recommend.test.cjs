// 계산기 추천 — 분야 고정 매핑이 아니라 글 내용으로 고르는지 (2026-12-09 점검)
const test = require("node:test");
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const calc = lib("calc-recommend");

const hrefs = (tools) => tools.map((t) => t.href);

test("청년통장 — 실업급여·청약이 아니라 자산형성 계산기가 붙는다", () => {
  const tools = calc.recommendCalculators({
    title: "경기 청년통장 월 15만원 적립, 3년 뒤 2배로",
    summary: "매달 15만원을 저축하면 경기도가 같은 금액을 더 넣어 줘요.",
    target: "경기도에 사는 만 18~34세 청년",
    amount: "3년 만기 1,080만원",
    category: "청년",
  });
  const got = hrefs(tools);
  assert.ok(got.includes("/calculator/welfare"), `복지 자격 진단이 있어야 한다: ${got}`);
  assert.ok(!got.includes("/calculator/unemployment"), `실업급여는 붙지 않아야 한다: ${got}`);
  assert.ok(!got.includes("/calculator/apartment"), `청약 가점은 붙지 않아야 한다: ${got}`);
});

test("창업 지원금(경기 착한기업) — 4대 보험료·퇴직금이 붙지 않는다", () => {
  const tools = calc.recommendCalculators({
    title: "경기 착한기업 인증 1년차 최대 1,000만원",
    summary: "착한기업으로 인증되면 시설·인건비를 지원해요.",
    category: "창업",
  });
  const got = hrefs(tools);
  assert.ok(got.includes("/calculator/welfare"), `복지 자격 진단이 있어야 한다: ${got}`);
  assert.ok(!got.includes("/calculator/health-insurance"), `4대 보험료는 붙지 않아야 한다: ${got}`);
  assert.ok(!got.includes("/calculator/severance"), `퇴직금은 붙지 않아야 한다: ${got}`);
});

test("채용 공고 — 계산기를 붙이지 않고 상황 가이드로 넘긴다", () => {
  const tools = calc.recommendCalculators({
    title: "금성고등학교 기간제교사 채용 공고",
    summary: "전문상담 교사 1명을 채용합니다. 2026.12.8.~12.11. 13:00 접수",
    category: "기타복지",
  });
  assert.deepEqual(tools, []);
});

test("제도 성격이 분명하면 분야보다 먼저 본다 — 기초연금·실업급여·육아휴직·전세", () => {
  assert.deepEqual(hrefs(calc.recommendCalculators({ title: "기초연금 65세 이상 월 최대 349,700원", category: "기타복지" })), [
    "/calculator/basic-pension",
    "/calculator/welfare",
  ]);
  assert.equal(hrefs(calc.recommendCalculators({ title: "실업급여 구직급여 신청", category: "청년" }))[0], "/calculator/unemployment");
  assert.equal(
    hrefs(calc.recommendCalculators({ title: "육아휴직 급여 지원", category: "기타복지" }))[0],
    "/calculator/parental-leave",
  );
  assert.equal(
    hrefs(calc.recommendCalculators({ title: "전세자금 대출이자 지원", category: "기타복지" }))[0],
    "/calculator/jeonse-loan",
  );
  assert.equal(hrefs(calc.recommendCalculators({ title: "청약 가점 낮아도 당첨되는 신혼부부 특공", category: "주거" }))[0], "/calculator/apartment");
});

test("아무 낱말도 걸리지 않으면 분야 기본값 — 청년·창업은 복지 자격 진단만", () => {
  assert.deepEqual(hrefs(calc.recommendCalculators({ title: "청년 지원 안내", category: "청년" })), ["/calculator/welfare"]);
  assert.deepEqual(hrefs(calc.recommendCalculators({ title: "소상공인 경영안정자금", category: "창업" })), ["/calculator/welfare"]);
  // 분야를 모르면 기타복지 기본값
  assert.deepEqual(hrefs(calc.recommendCalculators({ title: "알 수 없는 사업" })), ["/calculator/welfare"]);
});

// 2026-12-10 점검 — 산후·출산 글이 요약의 "병원비·진료비" 때문에 의료 규칙에 먼저 걸려
// 산모에게 건강보험료 계산기가 붙었다. 대상·지원내용이 의료 낱말보다 먼저다.
test("산후조리비 — 건강보험료가 아니라 복지 자격·육아 계산기", () => {
  const tools = calc.recommendCalculators({
    title: "부산형 산후조리비 출생아 1인당 최대 100만원",
    summary: "부산에서 아이를 낳으면 산후조리원·산후도우미·병원비에 쓸 수 있는 산후조리비를 최대 100만원 받아요.",
    target: "부산시에 주민등록을 두고 2026년 1월 1일 이후 아이를 낳은 가구",
    amount: "출생아 1인당 최대 100만원(쌍둥이 200만원), 산후조리원은 최대 50만원",
    category: "출산",
  });
  const got = hrefs(tools);
  assert.equal(got[0], "/calculator/welfare", `복지 자격 진단이 먼저여야 한다: ${got}`);
  assert.ok(!got.includes("/calculator/health-insurance"), `건강보험료 계산기는 붙지 않아야 한다: ${got}`);
  assert.equal(calc.matchedRule({ title: "부산형 산후조리비", summary: "병원비·진료비" }), "birth");
});

// 2026-12-10 점검 — 제천시 청소년 교육비(분야 육아)에 육아휴직 급여 계산기가 붙었다.
// 맞는 계산기가 없는 글은 계산기 추천을 숨긴다(화면은 상황 가이드로 이어 간다).
test("교육비 — 맞는 계산기가 없으면 추천을 숨긴다", () => {
  assert.deepEqual(
    hrefs(
      calc.recommendCalculators({
        title: "제천시 청소년 교육비 월 13만원 바우처",
        summary: "제천시에 사는 13~18세 저소득 청소년은 진로·역량 강화를 위한 교육비 바우처를 매달 13만원 받아요.",
        target: "제천시에 주민등록을 둔 13세~18세 청소년",
        amount: "매달 13만원 교육비 바우처를 지원해요",
        category: "육아",
      })
    ),
    []
  );
  assert.deepEqual(hrefs(calc.recommendCalculators({ title: "연제구 중·고 신입생 교복구입비 30만원", category: "청년" })), []);
});

test("같은 계산기는 한 번만, limit 을 지킨다", () => {
  const tools = calc.recommendCalculators({ title: "출산 축하금과 산모 건강보험료", category: "출산" }, 5);
  const got = hrefs(tools);
  assert.equal(new Set(got).size, got.length);
  assert.ok(got.length <= 5);
  assert.equal(calc.recommendCalculators({ title: "아무 사업", category: "청년" }, 1).length, 1);
});

test("matchedRule — 어느 규칙이 걸렸는지 돌려준다", () => {
  assert.equal(calc.matchedRule({ title: "청년통장 적립" }), "asset");
  assert.equal(calc.matchedRule({ title: "기간제교사 채용" }), "hiring");
  assert.equal(calc.matchedRule({ title: "알 수 없는 사업" }), null);
});
