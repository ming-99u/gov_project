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

// 2026-12-17 점검 — 지원금액(amount) 문장의 부수 낱말로 계산기가 오매칭됐다.
// 매칭은 제목·요약·대상에서만 보고, 걸리는 게 없으면 복지 자격 진단 하나만 붙인다.
test("외식업체 육성자금 — 금액의 '임차보증금' 때문에 전세대출이 붙지 않는다", () => {
  const tools = calc.recommendCalculators({
    title: "외식업체 육성자금 융자, 운영자금 1년·시설자금 5년",
    target:
      "- 독립음식점을 운영하는 법인·개인사업자\n- 프랜차이즈 가맹본부, 프랜차이즈 직영·가맹 음식점을 운영하는 사업자\n- 집단급식소에서 음식을 조리해 제공하는 단체급식사업자",
    amount:
      "- 시설자금: 음식점 개설·개보수 비용(임차보증금, 매장 신축, 인테리어 공사, 주방시설·설비 설치)\n- 청년창업 외식업체는 대출금리에서 연 1%를 인하해요",
    category: "창업",
  });
  const got = hrefs(tools);
  assert.ok(!got.includes("/calculator/jeonse-loan"), `금액의 임차보증금으로 전세대출이 붙으면 안 된다: ${got}`);
  assert.ok(!got.includes("/calculator/welfare"), `사업자 공고에 개인 자격 진단은 붙지 않는다: ${got}`);
  // 2026-12-22: 시설·자금 규칙은 고용·인건비 문맥이 있을 때만 — 인건비·근로자 문맥이 없는 사업 지원 글에는 계산기를 붙이지 않는다
  assert.deepEqual(got, []);
});

test("가축(오리) 사육제한 보상금 — '고병원성'의 병원이 건강보험료 규칙을 타지 않는다", () => {
  const tools = calc.recommendCalculators({
    title: "가축(오리) 사육제한 보상금, AI 고위험지역 오리농가·종란 공급자",
    target:
      "- 가축업 허가를 받은 오리 사육농가\n- 농식품부가 정하는 중점방역관리지구 중 고병원성 조류인플루엔자 발생 위험도가 높은 고위험지역 내 농가",
    amount: "- 동절기 특별방역기간(11.1.~2.28.)에 고위험지역 내 오리농가의 사육제한과 종란 폐기를 실시하고 보상금을 지급해요",
    category: "기타복지",
  });
  const got = hrefs(tools);
  assert.ok(!got.includes("/calculator/health-insurance"), `고병원성의 병원이 건강보험료 규칙을 타면 안 된다: ${got}`);
  // 2026-12-22: 사업자 문맥 규칙이 없으면 기본값(연봉·주휴)을 붙이지 않는다 — 계산기 카드를 비운다
  assert.deepEqual(got, []);
});

test("농어촌 취약지역 개조 — '노후주택'의 노후가 기초연금 규칙을 타지 않는다", () => {
  const tools = calc.recommendCalculators({
    title: "농어촌 취약지역 생활여건 개조, 마을당 국고보조 15억원 내외",
    target:
      "- 최소 30가구 이상인 마을\n- 30년 이상 노후주택 비율이 40% 이상이거나 슬레이트지붕 주택 비율이 40% 이상인 마을",
    amount:
      "- 안전·위생 등 생활인프라 정비, 노후 주택정비, 주민역량강화를 지원해요\n- 지구별 국고보조금 15억원 내외 지원해요",
    category: "주거",
  });
  assert.deepEqual(hrefs(tools), ["/calculator/welfare"]);
  assert.equal(calc.matchedRule({ title: "농어촌 마을 노후주택 정비", category: "주거" }), "housing");
});

test("matchedRule — 어느 규칙이 걸렸는지 돌려준다", () => {
  assert.equal(calc.matchedRule({ title: "청년통장 적립" }), "asset");
  assert.equal(calc.matchedRule({ title: "기간제교사 채용" }), "hiring");
  assert.equal(calc.matchedRule({ title: "알 수 없는 사업" }), null);
});

// 2026-12-17 보강 — '의료비를 지원하는 글'에 '보험료를 계산하는' 계산기를 붙이지 않는다.
test("아동치과주치의 — 의료비 지원 글에 건강보험료 계산기가 붙지 않는다", () => {
  const tools = calc.recommendCalculators({
    title: "광주 동구 아동치과주치의 초등학생 치과치료 신청방법·대상·내용 (2026)",
    summary: "초등학생 자녀의 치과 진료비 부담을 줄여 주는 사업이에요.",
    target: "광주 동구에 사는 초등학생",
    category: "기타복지",
  });
  assert.deepEqual(hrefs(tools), ["/calculator/welfare"]);
  assert.equal(calc.matchedRule({ title: "아동치과주치의 치과 진료" }), "medical");
});

test("건강보험료를 계산하는 글에는 4대 보험료 계산기가 그대로 붙는다", () => {
  assert.equal(
    hrefs(calc.recommendCalculators({ title: "퇴직 후 건강보험료 임의계속가입", category: "기타복지" }))[0],
    "/calculator/health-insurance",
  );
  assert.equal(calc.matchedRule({ title: "지역가입자 건강보험료 경감" }), "premium");
});

test("무급 고용유지조치 지원 — 고용보험 급여이므로 실업급여 계산기가 붙는다", () => {
  const tools = calc.recommendCalculators({
    title: "무급 고용유지조치 근로자지원, 1일 68,100원·180일 한도",
    target: "고용유지조치를 시행한 사업주와 그 근로자",
    category: "기타복지",
  });
  assert.equal(hrefs(tools)[0], "/calculator/unemployment");
  assert.equal(calc.matchedRule({ title: "고용유지 지원금" }), "job");
});

// 2026-12-18 점검 — 규칙의 **두 번째 계산기**가 자기 문맥 없이 따라붙었다.
// 대상의 "임산부"·"돌봄"·"자산형성" 한 낱말로 교통지원·산부인과·여성회관·가사간병·자활사업 글에
// 육아휴직 급여·근로장려금 계산기가 붙었다. 그 계산기가 맞는 낱말이 있을 때만 붙인다.
test("교통약자 이동지원·산부인과·여성회관 수강료 — 육아휴직 급여 계산기가 붙지 않는다", () => {
  const cases = [
    {
      title: "부천시 교통약자 이동지원, 복지택시·바우처택시",
      summary: "부천시에 사는 보행이 어려운 장애인과 임산부 등은 복지택시·바우처택시 같은 교통약자 이동지원을 받을 수 있어요.",
      target: "- 장애의 정도가 심한 장애인 중 보행상 장애가 있는 사람\n- 부천시 주민으로 등록된 임산부(임신~출산 후 1년)",
    },
    {
      title: "함양군 산부인과 서비스, 산전진찰·여성질환 진료",
      summary: "함양군민이면 함양군 보건소 산부인과에서 산전진찰, 여성질환 상담, 초음파 검사 등을 받을 수 있어요.",
      target: "- 산전진찰이 필요한 임신부\n- 각종 여성질환 상담을 원하는 가임·비가임 여성",
    },
    {
      title: "화성시 여성비전센터 교육, 수강료 최대 50% 감면",
      summary: "화성시 여성비전센터 교육프로그램을 들으면 수급자·장애인·한부모·65세 이상 노인 등은 수강료를 감면받아요.",
      target: "- 화성시 거주 출산여성(출산일로부터 3년)\n- 한부모가족 세대 구성원",
    },
  ];
  for (const seed of cases) {
    const got = hrefs(calc.recommendCalculators({ ...seed, category: "기타복지" }));
    assert.ok(!got.includes("/calculator/parental-leave"), `${seed.title} 에 육아휴직 계산기가 붙었다: ${got}`);
    assert.deepEqual(got, ["/calculator/welfare"], `${seed.title} 은 복지 자격 진단 하나면 된다: ${got}`);
  }
});

test("가사·간병 방문 지원 — '돌봄'만으로 육아휴직 급여 계산기가 붙지 않는다", () => {
  const got = hrefs(
    calc.recommendCalculators({
      title: "포천시 가사·간병 방문 지원, 기준중위소득 70% 이하",
      summary: "포천시에 사는 만 65세 미만 기준중위소득 70% 이하 계층 중 돌봄이 필요한 분은 가사·간병 방문 서비스를 받을 수 있어요.",
      target: "- 장애정도가 심한 장애인\n- 6개월 이상 치료를 요하는 중증질환자",
      category: "기타복지",
    })
  );
  assert.deepEqual(got, ["/calculator/welfare"]);
  assert.equal(
    calc.matchedRule({ title: "가사·간병 방문 지원", summary: "돌봄이 필요한 분은 가사·간병 방문 서비스를 받을 수 있어요." }),
    "care"
  );
});

test("자산형성 글 — 근로장려금 계산기는 근로장려금을 말할 때만", () => {
  const selfSufficiency = {
    title: "충주시 자활사업 지원, 자활근로 상담·자산형성까지",
    summary: "충주시 자활사업 참여대상자나 자산형성지원 가입자에게 자활근로 상담·의뢰와 자산형성 지원을 해요.",
    target: "- 자산형성지원(희망저축계좌 1·2, 청년내일저축계좌) 가입자",
    category: "기타복지",
  };
  assert.deepEqual(hrefs(calc.recommendCalculators(selfSufficiency)), ["/calculator/welfare"]);
  assert.ok(
    hrefs(
      calc.recommendCalculators({
        title: "저소득 근로자 근로장려금·자녀장려금 신청",
        summary: "일하는 저소득 가구에 근로장려금을 지급해요.",
        category: "기타복지",
      })
    ).includes("/calculator/earned-income"),
    "근로장려금을 말하는 글에는 근로장려금 계산기가 붙어야 한다"
  );
});

test("육아 문맥이 분명하면 육아휴직 급여 계산기는 그대로 붙는다", () => {
  assert.equal(
    hrefs(
      calc.recommendCalculators({
        title: "아이돌봄서비스 이용료 지원",
        summary: "맞벌이 부모가 아이돌봄서비스를 쓰면 정부가 이용료를 지원해요.",
        category: "육아",
      })
    )[0],
    "/calculator/parental-leave"
  );
});

// 2026-12-19 점검 — TOOL_NEED 의 `양육` 낱말이 대상 문장의 "자녀를 양육"에 걸려,
// 장애인 가정에 임신·출산·가사 도우미를 보내 주는 사업에 육아휴직 급여 계산기가 붙었다.
test("영암군 장애인가정 홈헬퍼서비스 — '자녀를 양육'만으로 육아휴직 급여 계산기가 붙지 않는다", () => {
  const got = hrefs(
    calc.recommendCalculators({
      title: "영암군 장애인가정 홈헬퍼서비스, 임신·출산·가사 지원",
      summary: "전남에 사는 등록 여성장애인이 임신·출산을 앞두고 있거나 12세 미만 자녀를 키우고 있다면 홈헬퍼서비스를 받을 수 있어요.",
      target: "- 전남에 거주하는 등록 여성장애인\n- 임신·출산 예정이거나 12세 미만 자녀를 양육하고 있는 분",
      category: "육아",
    })
  );
  assert.ok(!got.includes("/calculator/parental-leave"), `육아휴직 급여 계산기가 붙으면 안 된다: ${got}`);
  assert.deepEqual(got, ["/calculator/welfare"]);
});

test("출산휴가·육아휴직을 말하는 글에는 육아휴직 급여 계산기가 붙는다", () => {
  const got = hrefs(
    calc.recommendCalculators({
      title: "출산휴가·육아휴직 급여 지원 안내",
      summary: "출산휴가 90일과 육아휴직 1년 동안 급여를 지원해요.",
      category: "출산",
    })
  );
  assert.ok(got.includes("/calculator/parental-leave"), `육아휴직 급여 계산기가 붙어야 한다: ${got}`);
});

// 2026-12-20 점검 — 오늘 신규 30건 중 5건: 사업자·법인·단체 대상 공고에 개인 자격 계산기가 붙었다.
// 대상 문구(법인·단체·사업주·중소기업)와 eligibility.requires(business·startup)로 차단하고,
// '농지연금'·'노후설계'는 기초연금 규칙에서 뺄 것.
// 2026-12-21 — 차단만 하던 것을 넘어, 사업자 대상 글에는 사업자·고용 문맥 계산기(#183 신설 포함)를 붙인다.
test("2026-12-20 오매칭 5건 — 개인 자격 계산기가 붙지 않고 사업자·고용 문맥 계산기가 붙는다", () => {
  const cases = [
    {
      name: "농번기 돌봄지원 (법인·단체)",
      seed: {
        title: "농번기 돌봄지원, 아이돌봄방 시설비 최대 2,000만원·운영비 3,000만원",
        summary: "농촌지역에서 농번기 주말 동안 영유아 아이돌봄방을 운영하려는 법인·단체라면 시설비와 운영비를 지원받을 수 있어요.",
        target:
          "- 주말 동안 영유아 돌봄수요가 있는 농촌지역\n- 돌봄방 면적이 최소 39.6㎡ 이상(영유아 1인당 2.64㎡ 이상)이고, 최소 5년 이상 사용할 수 있는 시설\n- 어린이집(사립·국공립), 지역농협, 여성농업인센터, 여성농업인종합지원센터, 지역아동센터, 사회복지법인 등 법인·단체",
        category: "육아",
      },
      blocked: "/calculator/parental-leave",
      expected: [],
    },
    {
      name: "일·생활 균형 인프라 구축비 (사업주)",
      seed: {
        title: "일·생활 균형 인프라 구축비, 사업주 투자비의 80% 최대 1,000만원",
        summary: "유연근무·육아휴직 제도를 도입하려는 사업주라면 시스템 설치·사용 비용의 80%, 최대 1,000만원을 지원받아요.",
        target:
          "- 일·생활균형을 위한 제도(유연근무, 근로시간 단축, 시간단위 연차, 육아휴직 및 육아기 근로시간 단축 등)의 도입·개선에 필요한 시스템을 설치·사용하려는 사업주\n- 우선지원 대상기업이나 중견기업",
        category: "기타복지",
      },
      blocked: "/calculator/parental-leave",
      expected: ["/calculator/salary", "/calculator/weekly-holiday-pay"],
    },
    {
      name: "중소기업 장기근속 무주택 근로자 주택 우선공급 (중소기업)",
      seed: {
        title: "중소기업 장기근속 무주택 근로자 주택 우선공급",
        summary: "중소기업에서 5년 이상(같은 회사 3년 이상) 일한 무주택 근로자라면 국민임대·공공주택 우선권을 받을 수 있어요.",
        target:
          "- 중소기업에 재직 중인 근로자\n- 과거 근무경력을 포함해 중소기업 재직기간이 5년 이상이거나, 같은 중소기업에 3년 이상 근무한 분\n- 공고일 기준 무주택 세대구성원\n- 4대보험 가입내역서 등으로 근무 경력을 입증할 수 있어야 해요",
        category: "주거",
      },
      blocked: "/calculator/health-insurance",
      expected: ["/calculator/welfare"],
    },
    {
      name: "산업·일자리전환 지원금 (사업주·eligibility.requires business)",
      seed: {
        title: "산업·일자리전환 지원금, 사업주에 1인당 최대 300만원",
        summary: "저탄소·디지털 전환 기업 사업주가 재직 근로자에게 직무 전환 훈련이나 전직지원서비스를 주면 1인당 최대 300만원을 지원해요.",
        target: "- 저탄소·디지털 전환 관련 사업주\n- 최근 3년 이내 사업재편·사업전환 승인 기업\n- 노동전환 고용안정 컨설팅 참여기업, 산업전환 공동훈련센터 협약기업 등",
        category: "창업",
        eligRequires: ["business"],
      },
      blocked: "/calculator/unemployment",
      expected: ["/calculator/salary", "/calculator/weekly-holiday-pay"],
    },
    {
      name: "농지은행 교육지원 (농지연금·노후설계)",
      seed: {
        title: "농지은행 교육지원, 농지정책·영농기술·경영 컨설팅 교육",
        summary: "농지은행 사업에 참여하는 농업인이나 농지연금 가입자라면 농지정책, 영농기술, 경영 컨설팅 교육을 받을 수 있어요.",
        target:
          "- 농지이용 및 관리과정: 2030세대 등 농업인\n- 노후설계컨설팅: 농지연금 가입자 및 60세 이상 농업인\n- 환매 활성화: 경영 회생 지원농지매입사업 참여 농업인\n- 맞춤형 농지지원, 공공임대 매입비축, 경영 회생 지원농지매입, 농지매입비축, 농지연금 등 농지은행사업 참여자",
        category: "기타복지",
      },
      blocked: "/calculator/basic-pension",
      expected: ["/calculator/welfare"],
    },
  ];
  for (const { name, seed, blocked, expected } of cases) {
    const got = hrefs(calc.recommendCalculators(seed));
    assert.deepEqual(got, expected, `${name} 계산기: ${got}`);
    assert.ok(!got.includes(blocked), `${name} 에 ${blocked} 가 붙었다: ${got}`);
  }
  assert.notEqual(
    calc.matchedRule(cases[4].seed),
    "pension",
    "농지연금·노후설계를 기초연금 규칙으로 읽으면 안 된다"
  );
});

test("eligibility.requires 의 business·startup 만으로도 개인 자격 계산기를 막는다", () => {
  assert.deepEqual(
    hrefs(calc.recommendCalculators({ title: "육아휴직 급여 지원", summary: "육아휴직 1년 급여", eligRequires: ["business"] })),
    [],
    "사업자 대상이고 고용·인건비 문맥이 없으면 기본 계산기를 붙이지 않는다(2026-12-22)"
  );
  assert.deepEqual(
    hrefs(calc.recommendCalculators({ title: "창업 지원금", summary: "실업급여 신청", eligRequires: ["startup"] })),
    []
  );
  // 사업자 대상이 아닌 보통 글은 그대로
  assert.equal(
    hrefs(calc.recommendCalculators({ title: "육아휴직 급여 지원", summary: "육아휴직 1년 급여", eligRequires: ["worker"] }))[0],
    "/calculator/parental-leave"
  );
});

// 2026-12-21 — 사업자·고용 글에 #183 신설 계산기(연봉 실수령액·주휴수당·연말정산)와 퇴직금을 연결한다.
// 지키려는 것
//  1) 사업자 글에는 개인용 `복지 자격 진단`·개인 자격 계산기(육아휴직·실업급여·건강보험·기초연금)가 붙지 않는다
//  2) 고용·산재 글 → 연봉 실수령액·주휴수당, 인건비 글 → 연봉 실수령액·연말정산, 시설·장비 글 → 주휴수당·퇴직금
//  3) "근로자를 고용한 사업주"도 사업자 공고다 — 산재예방시설 융자(근로자·사업주·기업)가 개인 글로 빠지지 않는다
test("2026-12-21 사업자·고용 글 — 신설 계산기가 문맥에 맞게 붙는다", () => {
  const sanjaeBokgwi = {
    title: "산재근로자 직장 복귀 지원, 사업주에 최대 월 80만원",
    target:
      "- 산재장해등급 제1급~제12급인 산재장해인을 원직장에 복귀시켜 고용을 유지한 사업주\n- 요양 종결일부터 6개월 이상 고용을 유지하고 임금을 지급해야 해요",
    category: "기타복지",
  };
  assert.deepEqual(hrefs(calc.recommendCalculators(sanjaeBokgwi)), ["/calculator/salary", "/calculator/weekly-holiday-pay"]);

  const sanjaeYungja = {
    title: "산재예방시설 융자, 사업장당 최대 15억원 연 1.5%",
    target:
      "- 근로자를 고용하고 산업재해보상보험에 가입한 사업주로, 산업재해예방 시설·장비를 설치·제조·사용하려는 분\n- 산업재해예방을 목적으로 설립된 법인",
    category: "기타복지",
  };
  assert.equal(calc.isBusinessTarget(sanjaeYungja), true, "근로자를 고용한 사업주 — 사업자 공고");
  assert.deepEqual(hrefs(calc.recommendCalculators(sanjaeYungja)), ["/calculator/salary", "/calculator/weekly-holiday-pay"]);

  const facility = {
    title: "소규모 사업장 방지시설 설치지원, 노후 방지시설 개선비",
    target: "- 대기환경보전법 시행령 제13조에 따른 4·5종 사업장\n- 악취배출시설을 운영하는 중소기업",
    category: "기타복지",
  };
  // 2026-12-22: 고용·인건비 문맥이 없는 사업 지원 글은 계산기를 붙이지 않는다
  assert.deepEqual(hrefs(calc.recommendCalculators(facility)), []);

  const payroll = {
    title: "공공연 연구인력 파견지원, 인건비 50% 지원",
    target: "- 지원기업: 기업부설연구소 또는 연구전담부서를 보유한 기술혁신형·경영혁신형 중소기업, 벤처기업",
    category: "창업",
  };
  assert.deepEqual(hrefs(calc.recommendCalculators(payroll)), ["/calculator/salary", "/calculator/weekly-holiday-pay"]);

  // 사업자 글에는 개인 자격 계산기가 어느 경우에도 붙지 않는다
  const individual = ["/calculator/welfare", "/calculator/parental-leave", "/calculator/unemployment", "/calculator/health-insurance", "/calculator/basic-pension"];
  for (const seed of [sanjaeBokgwi, sanjaeYungja, facility, payroll]) {
    const got = hrefs(calc.recommendCalculators(seed));
    for (const href of individual) assert.ok(!got.includes(href), `${seed.title} 에 ${href} 가 붙었다: ${got}`);
  }

  // 사업자라도 채용 공고(빈 규칙)는 계산기를 붙이지 않는다
  assert.deepEqual(
    hrefs(calc.recommendCalculators({ title: "기간제교사 채용 공고", target: "사립학교법인", category: "기타복지" })),
    []
  );
  // 개인 대상 글은 그대로
  assert.equal(
    hrefs(calc.recommendCalculators({ title: "무급 고용유지조치 근로자지원", target: "고용유지조치를 시행한 사업주와 그 근로자", category: "기타복지" }))[0],
    "/calculator/unemployment"
  );
});

// 2026-12-22 — 사업자·법인 대상이지만 고용·인건비 문맥이 없는 지원 글(자동차 구매보조금·수출·제조·방호장치)에
// 연봉·주휴·퇴직금·연말정산 계산기가 붙던 오매칭을 막는다. 시설·자금 규칙은 LABOR_CONTEXT 가 있을 때만 발동.
test("2026-12-22 사업자 지원 글 오매칭 4건 — 고용·인건비 문맥이 없으면 계산기를 붙이지 않는다", () => {
  const dongjak = {
    title: "동작구 환경친화적 자동차 구매보조금, 50만원",
    summary: "동작구민이나 사업자가 신규 환경친화적 자동차를 동작구에 처음 등록하면 구매보조금 50만원을 받을 수 있어요.",
    target:
      "- 환경친화적 자동차를 구매한 동작구민(신청일 기준 90일 전부터 신청일 현재까지)이나 법인 등 사업자\n- 신규 구매 환경친화적 자동차를 동작구에 최초로 등록한 자",
    category: "기타복지",
  };
  const farmExport = {
    title: "농기자재 수출기업 육성지원, 업체당 3,000만원",
    summary: "농기자재 수출을 위해 현지 인허가 취득이나 소비 시장 검증이 필요한 업체라면 업체당 3,000만원을 지원받아요.",
    target:
      "- 농기자재 수출업체 등 농기자재 수출을 위해 현지 인허가를 취득하거나 소비 시장 검증이 필요한 업체\n- 동일한 건으로 중기부, 지자체 등 유관기관으로부터 지원받은 경우는 지원할 수 없어요",
    category: "기타복지",
    eligRequires: ["business"],
  };
  const animalDrug = {
    title: "동물용의약품산업 종합지원, 해외수출·GMP 컨설팅·시설 융자",
    summary: "동물용 의약(외)품이나 의료기기 제조(수출)업체라면 해외수출, GMP 컨설팅, 시설 융자 등 지원을 받을 수 있어요.",
    target:
      "- 「동물용 의약품등 취급규칙」 제4조에 따른 동물용 의약(외)품 또는 동물용의료기기 제조(수출)업체\n- 「동물용 의약품등 취급규칙」 제4조의2에 따른 동물용의약품 위탁제조판매업체",
    category: "기타복지",
    eligRequires: ["business"],
  };
  const guardDevice = {
    title: "방호장치·보호구 제조업체 지원, 설계·연구개발·시험비",
    summary: "안전인증·자율안전확인신고 대상 기계·기구 등을 제조하는 사업자라면 연구개발·시험 비용을 지원받아요.",
    target:
      "- 안전인증 및 자율안전확인신고 대상 기계·기구 등을 제조하는 자\n- 산업재해가 자주 발생하는 기계·기구 및 설비를 제조하는 자",
    category: "기타복지",
    eligRequires: ["business"],
  };
  for (const [name, seed] of Object.entries({ 동작구: dongjak, 농기자재: farmExport, 동물용의약품: animalDrug, 방호장치: guardDevice })) {
    assert.deepEqual(hrefs(calc.recommendCalculators(seed)), [], `${name} 글에 계산기가 붙었다`);
  }
});

test("2026-12-22 제주 학자금 대출이자 — '미취업'의 취업이 실업급여 규칙을 타지 않는다", () => {
  const seed = {
    title: "제주 학자금 대출이자 지원, 직전 학기 이자 전액",
    summary: "제주 출신이거나 제주에 6개월 이상 산 대학(원)생·미취업 졸업생이라면 학자금 대출이자를 지원받아요.",
    target:
      "- 공고일 기준 국내 대학(원) 재학·휴학 중이거나, 졸업(중퇴·자퇴·수료 포함)한 날부터 10년 이내인 미취업자\n- 제주도내 고등학교를 졸업했거나, 공고일 6개월 전부터 최종 대상자 확정일까지 계속 제주도에 주민등록을 둔 사람",
    category: "육아",
  };
  assert.equal(calc.matchedRule(seed), "student-finance");
  assert.deepEqual(hrefs(calc.recommendCalculators(seed)), ["/calculator/welfare"]);
  // 진짜 취업 지원 글에는 실업급여 계산기가 그대로 붙는다
  assert.equal(
    hrefs(calc.recommendCalculators({ title: "청년취업 지원금", summary: "취업을 준비하는 청년", category: "청년" }))[0],
    "/calculator/unemployment"
  );
});

test("2026-12-22 biz-facility·biz-finance 규칙은 고용·인건비 문맥(LABOR_CONTEXT) 가드를 가진다", () => {
  for (const key of ["biz-facility", "biz-finance"]) {
    const rule = calc.BUSINESS_RULES.find((r) => r.key === key);
    assert.ok(rule, `${key} 규칙이 있어야 한다`);
    assert.ok(rule.require instanceof RegExp, `${key} 에 require 가드가 있어야 한다`);
    assert.equal(rule.require.test("악취배출시설을 운영하는 중소기업"), false);
    assert.equal(rule.require.test("근로자 휴게시설을 설치하는 사업장"), true);
    assert.equal(rule.require.test("수출 시장 검증이 필요한 업체"), false);
    assert.equal(rule.require.test("인건비를 지원하는 기업"), true);
  }
});

// 2026-12-23 점검 — 전북 취약계층 에너지 홈닥터(보일러 수리·배관청소)의 대상에 "기초연금수급자"가 있다는
// 이유만으로 기초연금 모의계산기가 붙었다. 에너지·보일러·배관·홈닥터 문맥은 기초연금 규칙에서 뺀다.
test("2026-12-23 전북 에너지 홈닥터 — 기초연금 계산기가 붙지 않는다", () => {
  const seed = {
    title: "전북 취약계층 에너지 홈닥터, 보일러 수리·배관청소 지원",
    summary: "전북에 사는 수급자, 독거노인, 중증장애인 등 취약계층은 보일러 수리와 노후 부품 교체를 지원받아요.",
    target: "- 국민기초생활수급자, 차상위계층\n- 독거노인, 중증장애인, 소년소녀가장, 기초연금수급자, 한부모가족 등",
    category: "기타복지",
  };
  assert.notEqual(calc.matchedRule(seed), "pension");
  assert.deepEqual(hrefs(calc.recommendCalculators(seed)), ["/calculator/welfare"]);
  // 진짜 기초연금 글에는 기초연금 계산기가 그대로 붙는다
  assert.deepEqual(
    hrefs(calc.recommendCalculators({ title: "기초연금 65세 이상 월 최대 349,700원", category: "기타복지" })),
    ["/calculator/basic-pension", "/calculator/welfare"]
  );
});
