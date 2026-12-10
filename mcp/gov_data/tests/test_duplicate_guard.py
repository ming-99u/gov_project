"""출처 교차 중복 가드 — 같은 제도를 두 포털이 실어도 한 글만 공개한다 (2026-12-10 점검).

실제 사례: 부산형 산후조리비(정부24, 00aa72c5)와 부산 산후조리비(복지로, 1c8a6116)가 나란히 공개돼
/?q=산후조리 결과에 두 글이 붙어 나오고 서로를 추천했다. 반영(④) 단계가 이미 공개된 글과
'같은 지역 + 거의 같은 이름'을 찾으면 새 글을 만들지 않고 스킵 사유와 함께 보류한다.
"""

from __future__ import annotations

from gov_data.core import pipeline, store

GOV24_NAME = "부산형 산후조리비 출생아 1인당 최대 100만원"
BOKJIRO_NAME = "부산 산후조리비 출생아 1인당 최대 100만원"
REP_SLUG = "부산형-산후조리비-출생아-1인당-최대-100만원-00aa72c5"


def _published(**kw) -> dict:
    row = {
        "id": "p1",
        "name": GOV24_NAME,
        "region": "부산",
        "district": "",
        "source": "gov24",
        "source_id": "9",
        "slug": REP_SLUG,
    }
    row.update(kw)
    return row


def _refined(name: str, source: str = "bokjiro_local", source_id: str = "77", region: str = "부산") -> dict:
    return {
        "source": source,
        "source_id": source_id,
        "normalized": {"source": source, "source_id": source_id, "name": name, "region": region},
        "prev_normalized": None,
        "refined": {
            "summary": "부산에서 아이를 낳으면 산후조리비를 최대 100만원 받아요.",
            "target": "부산시에 주민등록을 둔 가구",
            "amount": "출생아 1인당 최대 100만원",
            "apply_method": "정부24에서 온라인 신청",
            "deadline": "상시",
            "content_html": '<p>본문</p><a href="https://www.bokjiro.go.kr/x">원문</a>',
        },
        "raw": {},
    }


# ── 이름 판정 (순수 함수) ─────────────────────────────────────
def test_dup_core_strips_region_and_noise():
    assert pipeline._dup_core(GOV24_NAME, "부산") == "형산후조리비출생아1인당최대100만원"
    assert pipeline._dup_core(BOKJIRO_NAME, "부산") == "산후조리비출생아1인당최대100만원"


def test_same_program_catches_pusan_sanhujori():
    a = pipeline._dup_core(GOV24_NAME, "부산")
    b = pipeline._dup_core(BOKJIRO_NAME, "부산")
    assert pipeline._same_program(a, b)


def test_same_program_keeps_distinct_amounts_and_short_names():
    """"청년 월세" 와 "청년 월세 20만원" 은 다른 제도일 수 있다 — 짧은 이름이 너무 짧으면 판정하지 않는다."""
    a = pipeline._dup_core("부산 청년 월세 지원", "부산")
    b = pipeline._dup_core("부산 청년 월세 20만원 지원", "부산")
    assert not pipeline._same_program(a, b)
    assert not pipeline._same_program("산후조리비", "산후조리비")
    assert not pipeline._same_program("육아수당", "노인일자리")


# ── 색인 ─────────────────────────────────────────────────────
def test_index_finds_other_source_same_region():
    index = pipeline._DuplicateIndex.from_rows([_published()])
    hit = index.find(BOKJIRO_NAME, "부산", "bokjiro_local")
    assert hit and hit["slug"] == REP_SLUG


def test_index_ignores_same_source_and_other_region():
    index = pipeline._DuplicateIndex.from_rows([_published()])
    assert index.find(BOKJIRO_NAME, "부산", "gov24") is None  # 같은 출처는 upsert 가 막는다
    assert index.find(BOKJIRO_NAME, "서울", "bokjiro_local") is None  # 다른 지역은 다른 제도
    assert index.find("부산 청년 월세 20만원 지원", "부산", "bokjiro_local") is None


def test_index_grows_with_this_run_inserts():
    """같은 실행에서 먼저 공개한 글도 다음 글의 중복 판정에 쓰인다."""
    index = pipeline._DuplicateIndex()
    index.add({"name": BOKJIRO_NAME, "region": "부산", "source": "bokjiro_local", "slug": "s1"})
    assert index.find(GOV24_NAME, "부산", "gov24")["slug"] == "s1"


# ── 반영 단계 ─────────────────────────────────────────────────
def _patch_publish(monkeypatch, held: list[tuple], inserted: list[dict], open_rows: list[dict]) -> None:
    monkeypatch.setattr(pipeline, "load_sources", lambda: {})
    monkeypatch.setattr(pipeline, "_rules_version", lambda: None)
    monkeypatch.setattr(store, "programs_existing", lambda src, ids: {})
    monkeypatch.setattr(store, "programs_region_scan", lambda *a, **kw: open_rows)
    monkeypatch.setattr(store, "programs_insert", lambda rows: inserted.extend(rows))
    monkeypatch.setattr(store, "staging_patch", lambda *a, **kw: None)
    monkeypatch.setattr(store, "staging_hold_duplicate", lambda src, sid, reason: held.append((src, sid, reason)) or 1)
    monkeypatch.setattr(store, "detail_columns_missing", lambda: False)
    monkeypatch.setattr(store, "needs_check_column_missing", lambda: False)


def test_publish_holds_cross_source_duplicate(monkeypatch):
    held: list[tuple] = []
    inserted: list[dict] = []
    _patch_publish(monkeypatch, held, inserted, [_published()])

    out = pipeline._publish_rows([_refined(BOKJIRO_NAME)], dry_run=False)

    assert inserted == []  # 새 글을 만들지 않는다
    assert out["counts"]["duplicate_held"] == 1
    assert out["duplicates"][0]["duplicate_of"] == REP_SLUG
    assert held and held[0][1] == "77" and "중복" in held[0][2]
    assert out["paths"] == []  # IndexNow 에도 알리지 않는다


def test_publish_keeps_normal_new_program(monkeypatch):
    held: list[tuple] = []
    inserted: list[dict] = []
    _patch_publish(monkeypatch, held, inserted, [_published()])

    out = pipeline._publish_rows([_refined("부산 청년 월세 20만원 지원")], dry_run=False)

    assert len(inserted) == 1
    assert out["counts"].get("duplicate_held", 0) == 0
    assert held == []
    assert out["paths"]


def test_publish_survives_region_scan_failure(monkeypatch):
    """공개 글 목록을 못 읽어도 공개는 계속된다 — 중복 가드가 발행을 막으면 안 된다."""
    held: list[tuple] = []
    inserted: list[dict] = []
    _patch_publish(monkeypatch, held, inserted, [])
    monkeypatch.setattr(store, "programs_region_scan", lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("db")))

    out = pipeline._publish_rows([_refined(BOKJIRO_NAME)], dry_run=False)

    assert len(inserted) == 1
    assert out["counts"].get("duplicate_held", 0) == 0
