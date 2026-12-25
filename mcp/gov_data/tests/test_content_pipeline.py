"""콘텐츠 보강 파이프라인 (네트워크 없이): 변경 이력, 해설 사례·출처, 고르기 순서, 상세 병합."""

from gov_data.core import normalize as n
from gov_data.core.adapter import NormalizedProgram
from gov_data.core.pipeline import _pick_order, clean_guide, diff_normalized, is_official_url
from gov_data.sources.bokjiro_local import BokjiroLocal
from gov_data.sources.gov24 import Gov24


def test_diff_ignores_whitespace_and_reports_changed_fields():
    old = {"benefit_raw": "월 30만 원", "target_raw": "만 19세  이상", "deadline_text": "상시"}
    new = {"benefit_raw": "월 35만 원", "target_raw": "만 19세 이상", "deadline_text": "상시"}
    assert diff_normalized(old, new) == [{"field": "amount", "before": "월 30만 원", "after": "월 35만 원"}]


def test_examples_and_sources():
    g, errs = clean_guide(
        {
            "examples": [
                {
                    "case": "만 30세, 중증, 혼자 살고 소득인정액 90만 원",
                    "eligible": True,
                    "reason": "기준 140만 원 안이에요.",
                },
                {"case": "경증으로 등록", "eligible": "no", "reason": "x"},
            ],
            "sources": [
                {"label": "장애인연금법", "url": "https://www.law.go.kr/법령/장애인연금법"},
                {"label": "블로그", "url": "https://blog.example.com/a"},
            ],
        }
    )
    assert g["examples"][0]["eligible"] is True and len(g["examples"]) == 1
    assert g["sources"] == [{"label": "장애인연금법", "url": "https://www.law.go.kr/법령/장애인연금법"}]
    assert any("examples[1]" in e for e in errs) and any("sources[1]" in e for e in errs)


def test_official_url():
    assert is_official_url("https://www.bokjiro.go.kr/x")
    assert is_official_url("https://www.nhis.or.kr")
    assert not is_official_url("http://www.law.go.kr")
    assert not is_official_url("https://go.kr.evil.com/")


def test_pick_order_gov24_by_views_and_local_spreads_regions():
    rows = [{"raw": {"조회수": "10"}, "source_id": "a"}, {"raw": {"조회수": "550615"}, "source_id": "b"}]
    assert [r["source_id"] for r in _pick_order(Gov24(), rows)] == ["b", "a"]
    local = [
        {"source_id": "1", "item_date": "2026-11-05", "normalized": {"region": "경남"}},
        {"source_id": "2", "item_date": "2026-11-04", "normalized": {"region": "경남"}},
        {"source_id": "3", "item_date": "2026-11-03", "normalized": {"region": "부산"}},
    ]
    assert [r["source_id"] for r in _pick_order(BokjiroLocal(), local)] == ["1", "3", "2"]


def test_views_read_only_through_adapter():
    """조회수 키는 어댑터만 안다 — 주지 않는 출처는 None (programs.views 가 NULL 이 되게)."""
    assert Gov24().views({"조회수": "550615"}) == 550615
    assert Gov24().views({"조회수": ""}) is None
    assert Gov24().views({}) is None
    assert BokjiroLocal().views({"조회수": "10"}) is None


def test_gov24_views_not_part_of_content_hash():
    ad = Gov24()
    a = {"서비스ID": "1", "서비스명": "장애인연금", "조회수": "100"}
    b = {**a, "조회수": "200"}
    assert n.content_hash(ad.content_key(a)) == n.content_hash(ad.content_key(b))
    assert ad.supports_detail()


def test_gov24_mod_date_not_part_of_content_hash():
    """수정일시만 올라간 원문은 지문이 같아야 한다 — 시흥시 5건 매일 재큐 (2026-12-25)."""
    ad = Gov24()
    a = {"서비스ID": "401000000113", "서비스명": "출생축하금", "조회수": "100", "수정일시": "2026-12-23 10:00:00"}
    b = {**a, "수정일시": "2026-12-24 09:00:00", "조회수": "150"}
    assert n.content_hash(ad.content_key(a)) == n.content_hash(ad.content_key(b))
    # 내용이 바뀌면 지문은 달라진다
    c = {**b, "지원내용": "둘째 300만원"}
    assert n.content_hash(ad.content_key(a)) != n.content_hash(ad.content_key(c))


def test_gov24_merge_detail_fills_documents_and_apply():
    p = NormalizedProgram(source="gov24", source_id="1", name="장애인연금", url="", apply_raw="방문신청")
    d = {
        "detail": {
            "구비서류": "신분증, 통장 사본",
            "신청방법": "주민센터 방문 또는 복지로 온라인 신청",
            "접수기관명": "주민센터",
            "온라인신청사이트URL": "https://www.bokjiro.go.kr",
            "법령": "장애인연금법",
        },
        "conditions": {},
    }
    p = Gov24().merge_detail(p, d)
    assert p.documents_raw == "구비서류: 신분증, 통장 사본"
    assert p.apply_raw.startswith("주민센터 방문 또는") and p.extra["apply_url"] == "https://www.bokjiro.go.kr"
    assert p.extra["laws"] == ["장애인연금법"]


def test_bokjiro_extras_collects_laws_forms_homepages():
    extra: dict = {}
    n.bokjiro_extras(
        {
            "baslawList": [{"servSeDetailNm": "장애인복지법", "servSeDetailLink": ""}],
            "basfrmList": {"wlfareInfoReldNm": "신청서", "wlfareInfoReldCn": "https://example.go.kr/f.hwp"},
            "inqplHmpgReldList": "모양이 다름",
        },
        extra,
    )
    assert extra == {"laws": ["장애인복지법"], "forms": ["신청서 https://example.go.kr/f.hwp"]}


def test_reviews():
    g, errs = clean_guide(
        {
            "reviews": [
                {
                    "summary": "주민센터에 방문해서 신청했고 2주쯤 뒤에 첫 지급이 들어왔어요.",
                    "site": "네이버 블로그",
                    "url": "https://blog.naver.com/a/1",
                    "date": "2026-09-14",
                },
                {"summary": "단축 링크", "site": "x", "url": "https://bit.ly/x", "date": "2026-09"},
                {"summary": "날짜 없음", "site": "x", "url": "https://a.tistory.com/1"},
            ]
        }
    )
    assert g["reviews"] == [
        {
            "summary": "주민센터에 방문해서 신청했고 2주쯤 뒤에 첫 지급이 들어왔어요.",
            "site": "네이버 블로그",
            "url": "https://blog.naver.com/a/1",
            "date": "2026-09",
        }
    ]
    assert any("reviews[1].url" in e for e in errs) and any("reviews[2].date" in e for e in errs)


def test_pick_recruit_unknown_only_where_it_makes_sense():
    from gov_data.core.pipeline import PICK_RECRUIT, PICK_RECRUIT_WITH_UNKNOWN

    assert "unknown" not in PICK_RECRUIT
    # 지자체 복지로: 상세조회가 모집 상태를 판정해 준다.
    # 정부24: 대표 제도(근로·자녀장려금, 구직급여, 육아휴직급여…)가 본문에 날짜가 없어 기간 불명으로 잡힌다 —
    # 빼면 가장 많이 찾는 글을 못 고른다 (2026-11-11)
    assert PICK_RECRUIT_WITH_UNKNOWN == {"bokjiro_local", "gov24"}


def test_angle_bracket_in_text_is_allowed_but_tags_are_not():
    g, errs = clean_guide({"mistakes": ["소득인정액 < 140만 원이어야 해요.", "<b>굵게</b>"]})
    assert g["mistakes"] == ["소득인정액 < 140만 원이어야 해요."]
    assert any("HTML" in e for e in errs)


def test_gov24_conditions_appended_to_criteria():
    p = NormalizedProgram(source="gov24", source_id="1", name="x", url="", criteria_raw="기준 A")
    p = Gov24().merge_detail(
        p, {"detail": {}, "conditions": {"서비스ID": "1", "연령시작": "18", "장애여부": "Y", "소득구간": ""}}
    )
    assert p.extra["conditions"] == ["연령시작: 18", "장애여부: Y"]
    assert p.criteria_raw.startswith("기준 A\n지원조건: 연령시작: 18")


def test_program_row_carries_views():
    from gov_data.core.pipeline import _program_row

    row = _program_row(
        {"name": "n", "source": "gov24", "source_id": "1", "extra": {"views": 550615}},
        {"summary": "s", "target": "t", "amount": "a", "apply_method": "m", "deadline": "d", "content_html": "<p/>"},
    )
    assert row["views"] == 550615


def test_program_row_title_override():
    """2차 가공의 title(지자체 사업 앞 지역명)이 있으면 programs.name 이 되고, 없거나 비면 원문 이름."""
    from gov_data.core.pipeline import _program_row

    ref = {"summary": "s", "target": "t", "amount": "a", "apply_method": "m", "deadline": "d", "content_html": "<p/>"}
    norm = {"name": "신혼부부 주택자금 대출이자 지원사업", "source": "bokjiro_local", "source_id": "1"}
    assert (
        _program_row(norm, {**ref, "title": "음성군 신혼부부 주택자금 대출이자 지원"})["name"]
        == "음성군 신혼부부 주택자금 대출이자 지원"
    )
    assert _program_row(norm, {**ref, "title": "  "})["name"] == norm["name"]
    assert _program_row(norm, ref)["name"] == norm["name"]


def test_program_row_falls_back_to_raw_views():
    """1차 가공이 조회수를 담기 전 버전으로 돌았던 행 — normalized 에 없으면 원문에서 다시 꺼낸다.
    (이 안전망이 없으면 그런 행은 공개될 때 programs.views 가 조용히 NULL 이 됐다)"""
    from gov_data.core.pipeline import _program_row

    ref = {"summary": "s", "target": "t", "amount": "a", "apply_method": "m", "deadline": "d", "content_html": "<p/>"}
    stale = {"name": "n", "source": "gov24", "source_id": "1", "extra": {"user_type": "가구"}}

    assert _program_row(stale, ref, {"조회수": "19650"}, Gov24())["views"] == 19650
    # extra.views 가 null 로 들어 있어도 원문으로 떨어진다
    assert _program_row({**stale, "extra": {"views": None}}, ref, {"조회수": "16531"}, Gov24())["views"] == 16531
    # normalized 가 이미 조회수를 담고 있으면 그 값이 이긴다 (원문 조회수는 매일 바뀌므로 덮지 않는다)
    assert _program_row({**stale, "extra": {"views": 7}}, ref, {"조회수": "19650"}, Gov24())["views"] == 7
    # 조회수를 주지 않는 출처·어댑터를 모르는 출처는 NULL 그대로
    assert _program_row(stale, ref, {"조회수": "19650"}, BokjiroLocal())["views"] is None
    assert _program_row(stale, ref)["views"] is None


def test_refined_rules_validator():
    from gov_data.core.pipeline import check_refined_rules

    ok = {
        "summary": "0~1세 아이를 키우면 매달 부모급여를 받아요.",
        "target": "- 0~1세",
        "amount": "월 100만 원",
        "apply_method": "1. 복지로",
        "deadline": "상시",
        "content_html": '<h3>이만큼 받아요</h3><ul><li>월 100만 원</li></ul><p class="source-link"><a href="https://x.go.kr">원문</a></p>',
    }
    assert check_refined_rules(ok) == []
    bad = {**ok, "summary": "가" * 71, "amount": "**월 100만 원**", "content_html": "<div onclick=x>월</div>"}
    errs = check_refined_rules(bad)
    assert any("70자" in e for e in errs) and any("amount" in e for e in errs)
    assert (
        any("허용 태그 밖" in e for e in errs)
        and any("원문 링크" in e for e in errs)
        and any("스크립트" in e for e in errs)
    )


def test_record_changes_uses_prev_normalized(monkeypatch):
    from gov_data.core import pipeline, store

    captured = []
    monkeypatch.setattr(store, "changes_insert", lambda rows: captured.extend(rows))
    n_rows = pipeline._record_changes("p1", {"benefit_raw": "월 30만 원"}, {"benefit_raw": "월 35만 원"})
    assert n_rows == 1 and captured[0] == {
        "program_id": "p1",
        "field": "amount",
        "before": "월 30만 원",
        "after": "월 35만 원",
    }
    assert pipeline._record_changes("p1", None, {"benefit_raw": "x"}) == 0


def test_validate_cli_items():
    from gov_data.validate_cli import validate_items

    good = {
        "source": "gov24",
        "source_id": "1",
        "summary": "18세 이상 중증장애인이라면 매달 장애인연금을 받을 수 있어요.",
        "target": "- 18세 이상 등록 중증장애인",
        "amount": "기초급여 월 349,700원",
        "apply_method": "1. 주민센터에 가서 신청하면 돼요.",
        "deadline": "상시",
        "category": "기타복지",
        "content_html": '<h3>이만큼 받아요</h3><ul><li>월 349,700원</li></ul><p class="source-link"><a href="https://www.gov.kr/x">정부 사이트 원문 보기</a></p>',
        "guide": {"checklist": ["만 18세 이상인가요?"]},
    }
    bad = {**good, "source_id": "2", "summary": "**굵게**"}
    r = validate_items([good, bad])
    assert r["ok"] == ["1"] and r["clean"]["1"]["guide"] == {"checklist": ["만 18세 이상인가요?"]}
    assert r["errors"][0]["source_id"] == "2" and "summary" in r["errors"][0]["error"]


def test_dump_guard_rejects_attachment_text_as_body():
    """첨부 글자를 그대로 옮긴 본문은 거절한다 — 한 문단 800자·목차 점선·쪽 번호·파일명 머리 (2026-12-05)."""
    from gov_data.core.pipeline import dump_problems

    ok = "<h3>이만큼 받아요</h3><p>월 100만 원을 매달 받아요.</p>"
    assert dump_problems(ok) == []

    long = "<p>" + "아주 긴 문장입니다. " * 200 + "</p>"
    assert any("한 문단" in problem for problem in dump_problems(long))

    marks = "<p>Ⅰ. 적용 대상 ············· 1</p><p>- 12 -</p><p>[공고문.hwp]</p>"
    problems = dump_problems(marks)
    assert any("목차 점선" in p for p in problems)
    assert any("쪽 번호" in p for p in problems)
    assert any("파일명" in p for p in problems)


def test_refined_rules_reject_dump_body():
    from gov_data.core.pipeline import check_refined_rules

    item = {
        "summary": "월 100만 원을 매달 받아요.",
        "target": "- 0~1세",
        "amount": "월 100만 원",
        "apply_method": "1. 복지로",
        "deadline": "상시",
        "content_html": (
            "<h3>본문</h3><p>[공고문.hwp]</p>"
            '<p class="source-link"><a href="https://x.go.kr">원문</a></p>'
        ),
    }
    errs = check_refined_rules(item)
    assert any("파일명" in e for e in errs), errs


def test_coerce_text_fields_decodes_json_array_string():
    """목록이 문자열(`["…"]`)로 감싸 와도 화면에 대괄호·따옴표가 나가지 않게 저장 전에 편다 (2026-12-05)."""
    from gov_data.core.pipeline import coerce_text_fields

    out = coerce_text_fields({"target": '["인천 2자녀 가정", "막내 만 18세 이하"]', "amount": "연회비 1만 원"})
    assert out["target"] == "- 인천 2자녀 가정\n- 막내 만 18세 이하"
    assert out["amount"] == "연회비 1만 원"

    # JSON 이 아닌 대괄호 글은 건드리지 않는다
    plain = coerce_text_fields({"target": "[인천] 2자녀 가정"})
    assert plain["target"] == "[인천] 2자녀 가정"
