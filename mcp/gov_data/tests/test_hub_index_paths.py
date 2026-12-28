"""IndexNow 허브 주소 — 새 글·갱신 글이 바꾸는 지역 허브·총정리 허브도 함께 알린다 (2026-12-28 점검).

실제 누락: 2026-12-28 새 허브 3개(`/region/전남/곡성군` · `/region/전남/진도군` · `/summary/충남-창업`)가
IndexNow 에서 빠졌다 — `index_paths` 가 발행 글 주소(`/post/…`)만 담았기 때문이다.
웹 허브 주소는 `web/lib/summary-hubs.ts`(상황 키·분류)·`web/lib/regions.ts`(시도)·`web/lib/sigungu.ts`(시군구)와
같은 목록을 써야 하므로, 그 목록이 어긋나지 않는지도 여기서 대조한다.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from gov_data.core import normalize as n
from gov_data.core import pipeline, store

REPO = Path(__file__).resolve().parents[3]


# ── 주소 만들기 (순수 함수) ─────────────────────────────────────
def test_hub_paths_region_district_and_summary():
    assert pipeline.hub_paths("전남", "곡성군", "청년") == [
        "/region/%EC%A0%84%EB%82%A8",
        "/region/%EC%A0%84%EB%82%A8/%EA%B3%A1%EC%84%B1%EA%B5%B0",
        "/summary/%EC%A0%84%EB%82%A8-%EC%B2%AD%EB%85%84",
    ]


def test_hub_paths_sido_wide_has_no_district_url():
    assert pipeline.hub_paths("충남", "", "창업") == [
        "/region/%EC%B6%A9%EB%82%A8",
        "/summary/%EC%B6%A9%EB%82%A8-%EC%B0%BD%EC%97%85",
    ]


def test_hub_paths_maps_other_welfare_to_living_summary():
    assert pipeline.hub_paths("전남", "곡성군", "기타복지") == [
        "/region/%EC%A0%84%EB%82%A8",
        "/region/%EC%A0%84%EB%82%A8/%EA%B3%A1%EC%84%B1%EA%B5%B0",
        "/summary/%EC%A0%84%EB%82%A8-%EC%83%9D%ED%99%9C",
    ]


def test_hub_paths_제주도_uses_url_key_제주():
    assert pipeline.hub_paths("제주도", "제주시", "주거") == [
        "/region/%EC%A0%9C%EC%A3%BC",
        "/region/%EC%A0%9C%EC%A3%BC/%EC%A0%9C%EC%A3%BC%EC%8B%9C",
        "/summary/%EC%A0%9C%EC%A3%BC-%EC%A3%BC%EA%B1%B0",
    ]


def test_hub_paths_national_and_unknown_region_have_no_hub_pages():
    # /region/전국·/summary/전국-… 페이지는 없다(웹 SIDO_LIST 밖 → 404) — 보내지 않는다
    assert pipeline.hub_paths("전국", "", "출산") == []
    assert pipeline.hub_paths("", "", "청년") == []
    assert pipeline.hub_paths("수도권", "", "청년") == []


def test_hub_paths_skips_district_not_in_sigungu_list():
    assert pipeline.hub_paths("전남", "없는군", "청년") == [
        "/region/%EC%A0%84%EB%82%A8",
        "/summary/%EC%A0%84%EB%82%A8-%EC%B2%AD%EB%85%84",
    ]
    # "창원시 의창구" 처럼 목록에 없는 하위 구 이름은 시군구 허브 주소가 없다
    assert pipeline.hub_paths("경남", "창원시 의창구", "창업") == [
        "/region/%EA%B2%BD%EB%82%A8",
        "/summary/%EA%B2%BD%EB%82%A8-%EC%B0%BD%EC%97%85",
    ]


def test_hub_paths_unknown_category_keeps_region_hubs_only():
    assert pipeline.hub_paths("서울", "광진구", "") == [
        "/region/%EC%84%9C%EC%9A%B8",
        "/region/%EC%84%9C%EC%9A%B8/%EA%B4%91%EC%A7%84%EA%B5%AC",
    ]


# ── 웹 허브 목록과 같은가 (어긋나면 404 주소를 IndexNow 에 보낸다) ──
def test_summary_category_keys_match_web():
    ts = REPO / "web" / "lib" / "summary-hubs.ts"
    if not ts.exists():  # 다른 트리에서 돌 때(패키지만 배포)는 건너뛴다
        pytest.skip("web/lib/summary-hubs.ts 없음")
    text = ts.read_text(encoding="utf-8")
    block = text.split("export const SITUATIONS", 1)[1].split("\n];", 1)[0]
    keys = re.findall(r'^\s+key:\s*"([^"]+)"', block, flags=re.M)
    categories = re.findall(r'^\s+category:\s*"([^"]+)"', block, flags=re.M)
    assert len(keys) == len(categories) == len(pipeline.SUMMARY_KEY_BY_CATEGORY)
    assert dict(zip(categories, keys, strict=True)) == pipeline.SUMMARY_KEY_BY_CATEGORY


def test_site_sido_keys_match_web():
    ts = REPO / "web" / "lib" / "regions.ts"
    if not ts.exists():
        pytest.skip("web/lib/regions.ts 없음")
    text = ts.read_text(encoding="utf-8")
    block = re.search(r"export const SIDO_LIST[^=]*=\s*\[(.*?)\];", text, re.S)
    assert block, "SIDO_LIST 를 찾지 못했다"
    assert set(re.findall(r'"([^"]+)"', block.group(1))) == set(pipeline.SITE_SIDO_KEYS)


def test_sigungu_lists_match_web():
    ts = REPO / "web" / "lib" / "sigungu.ts"
    if not ts.exists():
        pytest.skip("web/lib/sigungu.ts 없음")
    text = ts.read_text(encoding="utf-8")
    block = re.search(r"export const SIGUNGU_MAP[^=]*=\s*\{(.*?)\n\};", text, re.S)
    assert block, "SIGUNGU_MAP 을 찾지 못했다"
    entries = re.findall(r'^\s{2}([가-힣]+):\s*\[(.*?)\],\s*$', block.group(1), flags=re.M)
    web = {sido: tuple(re.findall(r'"([^"]+)"', body)) for sido, body in entries}
    assert web == {sido: tuple(names) for sido, names in n.SIGUNGU_BY_SIDO.items()}


# ── 발행 결과에 실리는가 ───────────────────────────────────────
def _item(region: str = "전남", district: str = "곡성군", category: str = "청년", source_id: str = "486000000139") -> dict:
    return {
        "source": "gov24",
        "source_id": source_id,
        "normalized": {
            "source": "gov24",
            "source_id": source_id,
            "name": "곡성군 청년창업 지원 최대 2,000만원",
            "region": region,
            "district": district,
        },
        "prev_normalized": None,
        "refined": {
            "summary": "곡성군에서 창업을 준비하는 청년에게 최대 2,000만원을 지원해요.",
            "target": "곡성군에 사는 만 19~49세 청년",
            "amount": "최대 2,000만원",
            "apply_method": "곡성군청 방문 신청",
            "deadline": "2027-01-31",
            "content_html": '<p>본문</p><a href="https://example.go.kr/1">원문</a>',
            "category": category,
        },
        "raw": {},
    }


def _patch_publish(monkeypatch, inserted: list[dict]) -> None:
    monkeypatch.setattr(pipeline, "load_sources", lambda: {})
    monkeypatch.setattr(pipeline, "_rules_version", lambda: None)
    monkeypatch.setattr(store, "programs_existing", lambda src, ids: {})
    monkeypatch.setattr(store, "programs_region_scan", lambda *a, **kw: [])
    monkeypatch.setattr(store, "programs_insert", lambda rows: inserted.extend(rows))
    monkeypatch.setattr(store, "staging_patch", lambda *a, **kw: None)
    monkeypatch.setattr(store, "detail_columns_missing", lambda: False)
    monkeypatch.setattr(store, "needs_check_column_missing", lambda: False)


def test_publish_rows_returns_post_and_hub_paths(monkeypatch):
    inserted: list[dict] = []
    _patch_publish(monkeypatch, inserted)

    out = pipeline._publish_rows([_item()], dry_run=False)

    assert len(inserted) == 1
    assert len(out["paths"]) == 1 and out["paths"][0].startswith("/post/")
    assert out["hub_paths"] == [
        "/region/%EC%A0%84%EB%82%A8",
        "/region/%EC%A0%84%EB%82%A8/%EA%B3%A1%EC%84%B1%EA%B5%B0",
        "/summary/%EC%A0%84%EB%82%A8-%EC%B2%AD%EB%85%84",
    ]


def test_publish_rows_dedupes_hub_paths_of_same_region(monkeypatch):
    inserted: list[dict] = []
    _patch_publish(monkeypatch, inserted)
    other = _item(category="주거", source_id="486000000133")
    other["normalized"]["name"] = "곡성군 신혼부부·다자녀 보금자리 대출이자 월 25만원"

    out = pipeline._publish_rows([_item(), other], dry_run=False)

    assert len(inserted) == 2
    assert out["hub_paths"] == [
        "/region/%EC%A0%84%EB%82%A8",
        "/region/%EC%A0%84%EB%82%A8/%EA%B3%A1%EC%84%B1%EA%B5%B0",
        "/summary/%EC%A0%84%EB%82%A8-%EC%B2%AD%EB%85%84",
        "/summary/%EC%A0%84%EB%82%A8-%EC%A3%BC%EA%B1%B0",
    ]


def test_publish_rows_expired_insert_has_no_hub_paths(monkeypatch):
    """이미 끝난 새 글은 목록에 뜨지 않는다 — 허브 목록이 바뀌지 않으니 알리지 않는다."""
    inserted: list[dict] = []
    _patch_publish(monkeypatch, inserted)
    item = _item()
    item["normalized"]["application_end"] = "2026-01-01"

    out = pipeline._publish_rows([item], dry_run=False)

    assert len(inserted) == 1 and inserted[0]["status"] == "expired"
    assert out["hub_paths"] == []


def test_publish_rows_dry_run_has_no_hub_paths(monkeypatch):
    inserted: list[dict] = []
    _patch_publish(monkeypatch, inserted)

    out = pipeline._publish_rows([_item()], dry_run=True)

    assert inserted == []
    assert out["hub_paths"] == []
