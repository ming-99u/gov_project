"""법령상 전국 제도의 지역 표기 보정 (2026-12-09).

정부24 는 소관기관이 구청·도청이면 그 지역 사업으로 본다. 그래서 첫만남이용권이 '서울 동작구',
청년 주거급여 분리지급이 '충남' 으로 들어와 지역 필터에서 빠지고 문의처가 엉뚱한 구청으로 보였다.
판정은 보수적으로 — 제도명으로 시작하고, 이름에 지역이 없고, '추가지원' 같은 지자체 표시가 없을 때만.
"""

from gov_data.core import normalize as n
from gov_data.core.pipeline import repair_national_regions
from gov_data.sources.gov24 import Gov24


def _gov24(**item) -> dict:
    base = {
        "서비스ID": "B00000000001",
        "서비스명": "첫만남이용권 첫째 200만원·둘째부터 300만원",
        "소관기관유형": "시군구",
        "소관기관명": "서울특별시 동작구",
        "신청기한유형": "상시신청",
        "신청기한": "상시",
        "지원대상": "2022년 1월 1일 이후 출생아",
        "지원내용": "첫만남이용권 바우처",
        "신청방법": "주민센터 방문",
    }
    base.update(item)
    return base


# ── 판정 ────────────────────────────────────────────────────────
def test_national_scheme_recognizes_statutory_programs():
    assert n.national_scheme("첫만남이용권 첫째 200만원·둘째부터 300만원") == "첫만남이용권"
    assert n.national_scheme("청년 주거급여 분리지급, 부모와 따로 살아도 임차료") == "청년 주거급여 분리지급"
    assert n.national_scheme("부모급여 월 100만원") == "부모급여"
    assert n.national_scheme("아동수당 만 8세 미만 월 10만원") == "아동수당"
    assert n.national_scheme("기초연금 65세 이상 월 최대 349,700원") == "기초연금"
    # 주거급여 분리지급이 주거급여보다 먼저 걸린다
    assert n.national_scheme("주거급여 중위 48% 이하 월세 지원") == "주거급여"


def test_national_scheme_leaves_local_programs_alone():
    # 지자체가 이름 앞에 지역을 붙인 사업
    assert n.national_scheme("서울시 첫만남이용권 추가지원") is None
    assert n.national_scheme("성남시 의료급여 수급자 MRI·PET 촬영비 최대 70만 원") is None
    assert n.national_scheme("경기 청년통장 월 15만원 적립") is None
    # 제도 위에 지자체가 덧붙인 표시
    assert n.national_scheme("첫만남이용권 추가지원") is None
    assert n.national_scheme("부모급여 확대 지원") is None
    # 제도명 뒤에 다른 서비스를 붙인 지자체 사업 — 제도 자체를 올린 글이 아니다
    assert n.national_scheme("주거급여 수급자 집수리 지원") is None
    assert n.national_scheme("기초연금 수급가구 안부 확인") is None
    # 제도명으로 시작하지 않는 글
    assert n.national_scheme("저소득 가구 부모급여 신청 도우미") is None
    assert n.national_scheme("연제구 중·고 신입생 교복구입비 30만원") is None


# ── 정부24 1차 가공 ─────────────────────────────────────────────
def test_gov24_puts_national_scheme_in_nationwide_region():
    p = Gov24().to_normalized(_gov24())
    assert (p.region, p.district) == ("전국", "")
    assert p.provider_name == "서울특별시 동작구"  # 제공 기관은 원문 그대로 (표기만 전국)


def test_gov24_keeps_local_program_region():
    p = Gov24().to_normalized(_gov24(서비스명="동작구 첫만남이용권 추가지원", 소관기관명="서울특별시 동작구"))
    assert p.region == "서울"
    assert p.district == "동작구"


# ── 2026-12-17: 중앙부처의 지역 없는 사업은 전국, 통합특별시 '광주' 사업 ──────────
def test_central_agency_program_without_region_is_nationwide():
    # 국가유산청 안의 '산청' 이 산청군으로 읽혀 경남 산청군으로 들어왔다
    assert n.infer_region("국가유산청", "4대궁, 종묘 및 조선왕릉 무료 관람") is None
    assert n.national_scheme("4대궁, 종묘 및 조선왕릉 무료 관람", provider="국가유산청")
    # 지자체 청·교육청은 중앙부처가 아니다
    assert not n.is_central_agency("성동구청")
    assert not n.is_central_agency("서울특별시교육청")
    assert n.is_central_agency("국가유산청")
    assert n.is_central_agency("농림축산식품부")
    p = Gov24().to_normalized(
        _gov24(
            서비스명="4대궁, 종묘 및 조선왕릉 무료 관람",
            소관기관유형="중앙행정기관",
            소관기관명="국가유산청",
            신청기한유형="상시신청",
        )
    )
    assert (p.region, p.district) == ("전국", "")
    assert p.provider_name == "국가유산청"


def test_integrated_city_uses_leading_gwangju():
    # 전남광주통합특별시 — 시군구가 없으면 대상·요약 맨 앞의 '광주' 로 광주 사업을 가린다
    assert n.region("전남광주통합특별시", "", "독립유공자 의료비", "광주 거주 독립유공자") == ("광주", "")
    assert n.region("전남광주통합특별시", "", "대학생 학자금", "전남광주통합특별시 거주") == ("전남", "")
    assert n.region("전남광주통합특별시", "나주시") == ("전남", "나주시")
    assert n.region("전남광주통합특별시", "동구") == ("광주", "동구")
    p = Gov24().to_normalized(
        _gov24(
            서비스명="독립유공자 의료비 본인부담금 지원",
            소관기관유형="광역시도",
            소관기관명="전남광주통합특별시",
            지원대상="광주 거주 독립유공자(국가보훈부 등록 선순위 유족) 및 배우자 중 건강보험 가입자",
        )
    )
    assert (p.region, p.district) == ("광주", "")


# ── 2027-01-01: 광주다움 통합돌봄·광주 임산부 가사지원이 '전남', 다자녀 수강권이 '전국' ─────────
def test_integrated_city_gwangju_from_target_when_name_has_no_leading_region():
    # 사업명이 '광주' 로 시작하지 않아도 지원대상·요약이 광주를 대상으로 말하면 광주 사업이다
    assert n.region(
        "전남광주통합특별시",
        "",
        "광주다움 통합돌봄",
        "동행정복지센터 사례관리 담당 공무원이 가정방문하여…",
        "기존돌봄을 우선 연계하고 틈새는 광주+ 돌봄 13종 제공",
    ) == ("광주", "")
    assert n.region(
        "전남광주통합특별시",
        "",
        "임신부 가사지원서비스",
        "○ 신청일 기준 광주시 3개월 이상 거주하고, 의료기관의 임신사실이 확인된 출산예정일까지의 임신부",
        "임신부 거주지 가사지원 또는 정리수납 서비스 지원",
    ) == ("광주", "")
    # 소스가 '전남' 으로 오는 경우에도 사업명이 '광주' 로 시작하면 광주 — '광주시 …' 는 경기 광주시로 남긴다
    assert n.region("전라남도", "", "광주다움 통합돌봄") == ("광주", "")
    assert n.region("전남", "", "광주시 산후조리비 지원") == ("전남", "")
    # 경기 광주시를 말하는 글·'전남' 으로 시작하는 글은 광주로 옮기지 않는다
    assert not n._mentions_gwangju("경기도 광주시에 사는 주민")  # noqa: SLF001
    assert n.region("전남광주통합특별시", "", "산후조리비", "경기 광주시 거주") == ("전남", "")
    assert n.region("전남광주통합특별시", "", "대학생 학자금", "전남 거주 대학생") == ("전남", "")
    p = Gov24().to_normalized(
        _gov24(
            서비스명="임신부 가사지원서비스",
            소관기관유형="광역시도",
            소관기관명="전남광주통합특별시",
            지원대상="○ 신청일 기준 광주시 3개월 이상 거주하고, 의료기관의 임신사실이 확인된 임신부",
            지원내용="○ 임신부 거주지 청소, 정리정돈 등 가사지원",
        )
    )
    assert (p.region, p.district) == ("광주", "")


def test_education_office_region_from_provider():
    # 시·도 교육청은 한 시·도를 관할한다 — 이름에 시·도가 하나만 드러날 때만 읽는다
    assert n.education_office_region("충청북도교육청") == ("충북", "")
    assert n.education_office_region("세종특별자치시교육청") == ("세종", "")
    assert n.education_office_region("대구광역시교육청") == ("대구", "")
    assert n.education_office_region("충청북도교육청 재정복지과") == ("충북", "")
    assert n.education_office_region("교육부") is None
    assert n.education_office_region("한국교육과정평가원") is None
    p = Gov24().to_normalized(
        _gov24(
            서비스ID="800000000020",
            서비스명="다자녀학생 방과후학교자유수강권 지원",
            소관기관유형="교육청",
            소관기관명="충청북도교육청",
            부서명="재정복지과",
            지원대상="○ 다자녀학생",
            지원내용="○ 방과후학교 자유수강권 지원",
        )
    )
    assert (p.region, p.district) == ("충북", "")


def test_repair_national_regions_fixes_education_office_nationwide_rows(monkeypatch):
    rows = [
        {
            "id": "7",
            "name": "다자녀 셋째 방과후학교 자유수강권 연 60만원",
            "region": "전국",
            "district": "",
            "provider_name": "충청북도교육청",
            "slug": "chungbuk-pass",
        },
        {
            "id": "8",
            "name": "아동수당 만 8세 미만 월 10만원",
            "region": "전국",
            "district": "",
            "provider_name": "충청북도교육청",
            "slug": "child-allowance",
        },
        {
            "id": "9",
            "name": "임신부 가사지원서비스",
            "region": "전남",
            "district": "",
            "provider_name": "전남광주통합특별시",
            "target": "○ 신청일 기준 광주시 3개월 이상 거주",
            "slug": "gwangju-housework",
        },
        {
            "id": "10",
            "name": "지역 없는 안내",
            "region": "전국",
            "district": "",
            "provider_name": "서민금융진흥원",
            "slug": "national-ok",
        },
    ]
    patched: list[tuple[str, dict]] = []
    monkeypatch.setattr("gov_data.core.store.programs_region_scan", lambda limit=3000: rows)
    monkeypatch.setattr("gov_data.core.store.programs_update", lambda pid, fields: patched.append((pid, fields)))

    out = repair_national_regions(dry_run=False)
    assert out["fixed"] == 2
    assert dict(patched) == {
        "7": {"region": "충북", "district": ""},
        "9": {"region": "광주", "district": ""},
    }
    assert "8" not in dict(patched), "법령상 전국 제도는 교육청이 올렸어도 전국으로 둔다"
    assert "10" not in dict(patched), "교육청이 아닌 전국 기관은 그대로 둔다"


# ── 기존 발행분 보정 ────────────────────────────────────────────
def test_repair_national_regions_fixes_only_national_schemes(monkeypatch):
    rows = [
        {"id": "1", "name": "첫만남이용권 첫째 200만원·둘째부터 300만원", "region": "서울", "district": "동작구"},
        {"id": "2", "name": "청년 주거급여 분리지급, 부모와 따로 살아도 임차료", "region": "충남", "district": ""},
        {"id": "3", "name": "연제구 중·고 신입생 교복구입비 30만원", "region": "부산", "district": "연제구"},
        {"id": "4", "name": "이미 전국인 글", "region": "전국", "district": ""},
    ]
    patched: list[tuple[str, dict]] = []
    monkeypatch.setattr("gov_data.core.store.programs_region_scan", lambda limit=3000: rows)
    monkeypatch.setattr("gov_data.core.store.programs_update", lambda pid, fields: patched.append((pid, fields)))

    out = repair_national_regions(dry_run=False)
    assert out["fixed"] == 2
    assert sorted(pid for pid, _ in patched) == ["1", "2"]
    assert all(fields == {"region": "전국", "district": ""} for _, fields in patched)
    # 확인일은 올리지 않는다 — 원문을 다시 본 게 아니라 표기만 고친 것
    assert all("collected_at" not in fields for _, fields in patched)


def test_repair_national_regions_dry_run_writes_nothing(monkeypatch):
    rows = [{"id": "1", "name": "부모급여 월 100만원", "region": "경기", "district": "성남시"}]
    patched: list[tuple[str, dict]] = []
    monkeypatch.setattr("gov_data.core.store.programs_region_scan", lambda limit=3000: rows)
    monkeypatch.setattr("gov_data.core.store.programs_update", lambda pid, fields: patched.append((pid, fields)))

    out = repair_national_regions(dry_run=True)
    assert out["fixed"] == 1 and out["dry_run"] is True
    assert patched == []


def test_repair_national_regions_fixes_central_agency_and_gwangju(monkeypatch):
    rows = [
        {
            "id": "4",
            "name": "4대궁·종묘·조선왕릉 무료 관람, 만 24세 이하·만 65세 이상 등",
            "region": "경남",
            "district": "산청군",
            "provider_name": "국가유산청",
            "slug": "4palace",
        },
        {
            "id": "5",
            "name": "광주 독립유공자 의료비 본인부담금 지원, 연 100만원 이내",
            "region": "전남",
            "district": "",
            "provider_name": "전남광주통합특별시",
            "slug": "gwangju",
        },
        {
            "id": "6",
            "name": "대학생 등 학자금 대출이자 지원",
            "region": "전남",
            "district": "",
            "provider_name": "전남광주통합특별시",
            "slug": "jeonnam-ok",
        },
    ]
    patched: list[tuple[str, dict]] = []
    monkeypatch.setattr("gov_data.core.store.programs_region_scan", lambda limit=3000: rows)
    monkeypatch.setattr("gov_data.core.store.programs_update", lambda pid, fields: patched.append((pid, fields)))

    out = repair_national_regions(dry_run=False)
    assert out["fixed"] == 2
    assert dict(patched) == {"4": {"region": "전국", "district": ""}, "5": {"region": "광주", "district": ""}}
    assert "6" not in dict(patched), "광주로 시작하지 않는 전남 사업은 그대로 둔다"


# ── 2027-01-02: 오늘 신규 광주 8건이 전남으로 실린 원인 ──────────────────────
#  ① 수집 당시 사업명·지원대상·요약에 '광주' 가 없는 글이 7건 — 문의처(광주 5개 자치구·062)·
#     지원내용('광주 관내')에만 단서가 있었다.
#  ② 1건(광주청년구직활동수당)은 사업명 맨 앞이 '광주' 라 지금 규칙이면 광주인데, 규칙을 고치기 전에
#     staging 에 쌓인 행이 옛 region('전남')을 그대로 들고 공개됐다 — 공개·대기열 내보낼 때 다시 읽어야 한다.
def test_integrated_city_gwangju_from_contact_and_benefit_details():
    # 아동치과 주치의 — 사업명·요약에 '광주' 가 없고 지원내용 '광주 관내' + 문의처 5개 보건소(광산구·062)
    assert n.region(
        "전남광주통합특별시",
        "",
        "아동치과 주치의 지원",
        "○ 지원대상 : 관내 저소득층 초등학생 1~6학년 1,300여명",
        "저소득층 초등학생을 대상으로 구강 예방진료 및 구강질환 치료 지원",
        details=(
            "○ 대 상 : 광주 관내 저소득층 초등학생 1~6학년",
            "방문신청",
            "동구보건소/062-608-3326||광산구보건소/062-960-3813",
        ),
    ) == ("광주", "")
    # 어린이집 차액보육료 — 문의처가 '광주 동구청/062-…'. 사업명·대상·요약은 광주를 말하지 않는다
    assert n.region(
        "전남광주통합특별시",
        "",
        "어린이집차액보육료지원",
        "○ 정부미지원시설(민간/가정어린이집) 어린이집에 재원중인 만3~5세 아동",
        "정부미지원시설 이용아동에게 차액 보육료를 지원",
        details=("○ 시비(70%) 구비(30%)", "신청불필요", "광주 동구청/062-608-2664||광주 광산구청/062-960-8367"),
    ) == ("광주", "")
    # 최중증 발달장애인 통합돌봄 — 문의처에 지역번호 062 만 있다
    assert n.region(
        "전남광주통합특별시",
        "",
        "최중증발달장애인 통합돌봄서비스 지원",
        "18세 이상 65세 미만의 등록된 지적 및 자폐성 장애인",
        "주간활동 및 야간돌봄 서비스 제공",
        details=("1:1 맞춤형 서비스 제공", "방문신청", "전남광주통합특별시발달장애인지원센터/062-714-3352"),
    ) == ("광주", "")
    # 한부모가족 가사서비스 — 문의처가 '광주남구가족센터'
    assert n.region(
        "전남광주통합특별시",
        "",
        "한부모가족 가사서비스지원",
        "○ 전남광주통합특별시 거주 중위소득 120%이하 한부모가족",
        "중위소득 120% 이하 한부모가족에게 가사서비스 이용요금 지원",
        details=("주 1회, 연간 135만원 이내", "기타 온라인신청||방문신청", "광주남구가족센터/070-4204-6314"),
    ) == ("광주", "")


def test_integrated_city_keeps_jeonnam_when_jeonnam_clue_is_present():
    # 문의처에 062 와 061 이 섞인 노란우산 희망장려금(646000000204) — 구 전라남도 사업이다
    assert n.region(
        "전남광주통합특별시",
        "",
        "소상공인공제(노란우산공제) 가입(희망)장려금 지원",
        "(지원대상) 연매출 3억원 이하 구 전라남도 소상공인 중 노란우산 공제 신규 가입자",
        "월 장려금 지원",
        details=("월 3만원", "방문신청", "중소기업중앙회 광주전남지역본부/062-955-9966||전남광주통합특별시/061-286-3783"),
    ) == ("전남", "")
    # 전남 시군을 말하거나 061 만 있는 글은 그대로 전남
    assert n.region("전남광주통합특별시", "", "청년 지원", "나주시 거주 청년", details=("061-330-1234",)) == ("전남", "")
    assert n.region("전남광주통합특별시", "", "청년 지원", "전남 거주 청년", details=("광산구",)) == ("전남", "")
    # 경기 광주시는 광주광역시가 아니다
    assert n.region("전남광주통합특별시", "", "청년 지원", "경기 광주시 거주", details=("경기 광주시청/031-760-0000",)) == ("전남", "")


def test_gov24_gwangju_from_contact_and_benefit():
    p = Gov24().to_normalized(
        _gov24(
            서비스ID="629000000194",
            서비스명="아동치과 주치의 지원",
            소관기관유형="광역시도",
            소관기관명="전남광주통합특별시",
            부서명="건강증진과",
            지원대상="○ 지원대상 : 관내 저소득층 초등학생 1~6학년 1,300여명",
            서비스목적요약="저소득층 초등학생을 대상으로 구강 예방진료 및 구강질환 치료 지원",
            지원내용="○ 대 상 : 광주 관내 저소득층 초등학생 1~6학년",
            전화문의="동구보건소/062-608-3326||광산구보건소/062-960-3813",
        )
    )
    assert (p.region, p.district) == ("광주", "")
    # 문의처에 광주 단서가 없는 전남 글(646000000199 학교밖청소년 — 061)은 전남 그대로
    jeonnam = Gov24().to_normalized(
        _gov24(
            서비스ID="646000000199",
            서비스명="학교밖청소년 교육참여수당",
            소관기관유형="광역시도",
            소관기관명="전남광주통합특별시",
            지원대상="○ 학교 밖 청소년 지원센터에 등록 후 월 6회 이상 참여한 만9세~24세 학교 밖 청소년",
            서비스목적요약="학교 밖 청소년에게 교육참여수당 지급",
            지원내용="월 5만~20만원",
            전화문의="희망인재육성과/061-286-3432",
        )
    )
    assert (jeonnam.region, jeonnam.district) == ("전남", "")


def test_repair_national_regions_fixes_gwangju_from_contact(monkeypatch):
    rows = [
        {
            "id": "11",
            "name": "아동치과 주치의 지원",
            "region": "전남",
            "district": "",
            "provider_name": "전남광주통합특별시",
            "target": "관내 저소득층 초등학생 1~6학년",
            "summary": "저소득층 초등학생 구강 예방진료 지원",
            "amount": "예방진료·구강질환치료",
            "contact": "동구보건소/062-608-3326||광산구보건소/062-960-3813",
            "slug": "gwangju-dental",
        },
        {
            "id": "12",
            "name": "학교밖청소년 교육참여수당",
            "region": "전남",
            "district": "",
            "provider_name": "전남광주통합특별시",
            "target": "학교 밖 청소년",
            "summary": "교육참여수당 지급",
            "amount": "월 5만~20만원",
            "contact": "희망인재육성과/061-286-3432",
            "slug": "jeonnam-out-of-school",
        },
    ]
    patched: list[tuple[str, dict]] = []
    monkeypatch.setattr("gov_data.core.store.programs_region_scan", lambda limit=3000: rows)
    monkeypatch.setattr("gov_data.core.store.programs_update", lambda pid, fields: patched.append((pid, fields)))

    out = repair_national_regions(dry_run=False)
    assert out["fixed"] == 1
    assert dict(patched) == {"11": {"region": "광주", "district": ""}}
    assert "12" not in dict(patched), "061 문의처만 있는 전남 글은 그대로 둔다"


def test_region_for_normalized_repairs_stale_staging_row():
    # 규칙을 고치기 전에 staging 에 쌓인 '광주청년구직활동수당'(629000000149) — 저장된 region 은 전남
    stale = {
        "source": "gov24",
        "source_id": "629000000149",
        "name": "광주청년구직활동수당 지원사업",
        "region": "전남",
        "district": "",
        "provider_name": "전남광주통합특별시",
        "target_raw": "○ 광주 거주하는 19~39세 미취업 청년",
        "summary_raw": "미취업 구직청년 대상 수당 지급",
        "benefit_raw": "월 50만원, 6개월간 최대 300만원 지원",
        "apply_raw": "기타 온라인신청",
        "contact": "국제커리어센터/070-8708-7356||(사)인재육성아카데미/062-224-7733",
    }
    assert n.region_for_normalized(stale) == ("광주", "")
    # 다른 지역 글·시군구가 있는 글은 건드리지 않는다
    assert n.region_for_normalized({**stale, "provider_name": "서울특별시 강남구", "region": "서울"}) is None
    assert n.region_for_normalized({**stale, "district": "동구", "region": "광주"}) is None


def test_program_row_rechecks_stale_integrated_city_region():
    from gov_data.core.pipeline import _program_row

    stale = {
        "source": "gov24",
        "source_id": "629000000149",
        "name": "광주청년구직활동수당 지원사업",
        "region": "전남",
        "district": "",
        "provider_name": "전남광주통합특별시",
        "target_raw": "○ 광주 거주하는 19~39세 미취업 청년",
        "summary_raw": "미취업 구직청년 대상 수당 지급",
        "benefit_raw": "월 50만원, 6개월간 최대 300만원 지원",
        "apply_raw": "기타 온라인신청",
        "contact": "국제커리어센터/070-8708-7356||(사)인재육성아카데미/062-224-7733",
    }
    ref = {
        "target": "광주에 사는 19~39세 미취업 청년",
        "amount": "월 50만원·최대 300만원",
        "apply_method": "온라인 신청",
        "deadline": "대상자 선정 공고 접수 기간",
        "content_html": "<p>광주 청년 구직활동수당</p>",
        "summary": "광주 청년 구직활동수당",
    }
    row = _program_row(stale, ref)
    assert (row["region"], row["district"]) == ("광주", "")
