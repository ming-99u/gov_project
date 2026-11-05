"""온통청년 모집상태·지역·분야 판정 (네트워크 없이)."""

from datetime import date

from gov_data.sources.youth import apply_periods, category_of, judge, region_of

T = date(2026, 11, 5)


def it(**kw):
    base = {"aplyPrdSeCd": "0057001", "aplyYmd": "", "bizPrdEndYmd": "        ", "zipCd": ""}
    base.update(kw)
    return base


def test_closed_code_wins_over_dates():
    assert judge(it(aplyPrdSeCd="0057003", aplyYmd="20261101 ~ 20261130"), T)[0] == "closed"


def test_always_and_expired_business_period():
    assert judge(it(aplyPrdSeCd="0057002"), T)[0] == "always"
    assert judge(it(aplyPrdSeCd="0057002", bizPrdEndYmd="20261231"), T)[0] == "always"
    assert judge(it(aplyPrdSeCd="0057002", bizPrdEndYmd="20261031"), T)[0] == "closed"


def test_fixed_period_open_upcoming_closed():
    assert judge(it(aplyYmd="20261101 ~ 20261130"), T) == ("open", date(2026, 11, 1), date(2026, 11, 30))
    assert judge(it(aplyYmd="20261105 ~ 20261105"), T)[0] == "open"  # 당일 마감도 모집중
    assert judge(it(aplyYmd="20261201 ~ 20261231"), T)[0] == "upcoming"
    assert judge(it(aplyYmd="20260320 ~ 20260324"), T)[0] == "closed"


def test_multi_period_picks_current_then_future():
    multi = "20260101 ~ 20260331\\N20261101 ~ 20261130\\N20270101 ~ 20270131"
    assert judge(it(aplyYmd=multi), T) == ("open", date(2026, 11, 1), date(2026, 11, 30))
    assert judge(it(aplyYmd="20260101 ~ 20260331\\N20270101 ~ 20270131"), T)[0] == "upcoming"
    assert len(apply_periods(multi)) == 3


def test_open_but_business_over_is_closed():
    assert judge(it(aplyYmd="20260101 ~ 20261231", bizPrdEndYmd="20261031"), T)[0] == "closed"


def test_invalid_or_empty_dates_unknown():
    assert judge(it(aplyYmd="00010101 ~ 00010101"), T)[0] == "unknown"
    assert judge(it(aplyYmd=""), T)[0] == "unknown"


def test_region():
    assert region_of(it(zipCd="27110,27140,27170")) == ("대구", "")
    assert region_of(it(zipCd="12830", sprvsnInstCdNm="전남광주통합특별시 영광군")) == ("전남", "영광군")
    assert region_of(it(zipCd="12110", rgtrInstCdNm="전남광주통합특별시 광산구 청년정책과")) == ("광주", "광산구")
    assert region_of(it(zipCd="41110", sprvsnInstCdNm="경기도 수원시 청년정책관")) == ("경기", "수원시")
    assert region_of(it(zipCd="11110,26110")) == ("전국", "")
    assert region_of(it(zipCd="")) == ("전국", "")


def test_category():
    assert category_of({"lclsfNm": "주거", "mclsfNm": "전월세 및 주거급여 지원"}) == "주거"
    assert category_of({"lclsfNm": "일자리", "mclsfNm": "창업"}) == "창업"
    assert category_of({"lclsfNm": "일자리", "mclsfNm": "취업"}) == "청년"
