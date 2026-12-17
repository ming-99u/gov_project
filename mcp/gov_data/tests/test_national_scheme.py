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
