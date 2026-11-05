import pytest

from scripts.source_ingest import _params, normalize_item, parse_items, record_key


def test_bokjiro_normalizes_to_program_schema():
    record = normalize_item(
        "bokjiro",
        {
            "servId": "WLF0001",
            "servNm": "청년 월세 지원",
            "servDgst": "월세 부담을 낮춰드립니다.",
            "jurMnofNm": "국토교통부",
            "lifeArray": "청년",
            "tgtrDtlCn": "만 19세 이상 청년",
            "slctCritCn": "중위소득 60% 이하",
            "alwServCn": "월 최대 20만원",
            "aplyMtdCn": "복지로 온라인 신청",
            "servDtlLink": "https://www.bokjiro.go.kr/a",
            "lastModYmd": "20260915",
        },
    )

    assert record["source_id"] == "WLF0001"
    assert record["name"] == "청년 월세 지원"
    assert record["category"] == "청년"
    assert record["provider_name"] == "국토교통부"
    assert "중위소득" in record["eligibility_text"]
    assert record["status"] == "draft"


def test_gov24_preserves_application_dates_and_region():
    record = normalize_item(
        "gov24",
        {
            "서비스ID": "SVC-1",
            "서비스명": "서울 출산 지원",
            "서비스목적요약": "출산 가정 지원",
            "소관기관명": "서울특별시",
            "지원대상": "서울 거주 출산 가정",
            "지원내용": "100만원",
            "신청기한": "2026-09-01~2026-09-30",
            "온라인신청사이트URL": "https://www.gov.kr/x",
        },
    )

    assert record["source_id"] == "SVC-1"
    assert record["region"] == "서울"
    assert record["application_start"] == "2026-09-01"
    assert record["application_end"] == "2026-09-30"


def test_parse_items_handles_common_api_envelopes():
    assert parse_items({"data": [{"id": 1}]}) == [{"id": 1}]
    assert parse_items({"response": {"body": {"items": {"item": {"id": 2}}}}}) == [
        {"id": 2}
    ]


def test_record_key_prefers_stable_source_id_then_url():
    assert record_key({"source": "youth", "source_id": "42", "url": "x"}) == "youth:42"
    assert record_key({"source": "bizinfo", "source_id": "", "url": "https://x"}) == (
        "bizinfo:https://x"
    )


def test_site_specific_keys_are_required(monkeypatch):
    monkeypatch.setenv("GOV_API_KEY", "public-data-key")
    monkeypatch.delenv("YOUTH_POLICY_API_KEY", raising=False)
    monkeypatch.delenv("BIZINFO_API_KEY", raising=False)

    with pytest.raises(RuntimeError, match="YOUTH_POLICY_API_KEY"):
        _params("youth", 1, 10)
    with pytest.raises(RuntimeError, match="BIZINFO_API_KEY"):
        _params("bizinfo", 1, 10)
