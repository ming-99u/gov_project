"""큐레이션 페이지(curated_pages) — 규격 검사·시드·점검·저장 (네트워크 없이)."""

import json

from gov_data.core import pipeline, store


def _row(**kw):
    base = {
        "kind": "guide",
        "slug": "newlywed-pregnancy",
        "title": "신혼·임신 준비",
        "short": "한 줄",
        "description": "설명",
        "keywords": ["신혼"],
        "payload": {"steps": [{"phase": "1", "items": ["a"]}]},
        "linked_program_slugs": ["parental-benefit"],
        "category_tags": ["출산"],
        "source_urls": ["https://www.bokjiro.go.kr"],
        "verified_at": "2026-11-18",
        "status": "published",
    }
    base.update(kw)
    return base


# ── 규격 검사 ────────────────────────────────────────────────
def test_clean_keeps_only_sent_fields_and_valid_values():
    fields, errs = pipeline.clean_curated(
        {"kind": "compare", "slug": "jeonse-loan", "title": "  A vs B ", "category_tags": ["주거", "없는분야"]}
    )
    assert errs and "없는분야" in errs[0]
    assert fields["title"] == "A vs B"
    assert fields["kind"] == "compare" and fields["slug"] == "jeonse-loan"
    assert "payload" not in fields  # 보내지 않은 칸은 돌려주지 않는다 → 패치가 '바꿀 칸만' 이 된다


def test_clean_rejects_bad_kind_slug_and_sizes():
    assert pipeline.clean_curated({"kind": "blog"})[1]
    assert pipeline.clean_curated({"slug": "Bad Slug"})[1]
    assert pipeline.clean_curated({"title": "가" * 200})[1]
    assert pipeline.clean_curated({"payload": ["not", "dict"]})[1]
    assert pipeline.clean_curated({"verified_at": "2026/11/18"})[1]
    assert pipeline.clean_curated({"status": "live"})[1]


def test_clean_requires_https_sources_and_known_categories():
    fields, errs = pipeline.clean_curated({"source_urls": ["http://x.go.kr", "https://ok.go.kr"]})
    assert errs
    assert fields["source_urls"] == ["http://x.go.kr", "https://ok.go.kr"]  # 값은 남기고 오류로 알린다
    fields, errs = pipeline.clean_curated({"category_tags": ["육아", "청년"]})
    assert errs == [] and fields["category_tags"] == ["육아", "청년"]


# ── 시드 ────────────────────────────────────────────────────
def _seed(tmp_path, monkeypatch, rows):
    f = tmp_path / "curated_pages.json"
    f.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setattr(pipeline, "CURATED_SEED_FILE", f)
    existing = [{"kind": "guide", "slug": "childcare"}]
    writes: dict = {"insert": [], "update": []}
    monkeypatch.setattr(store, "curated_rows", lambda *a, **k: existing)
    monkeypatch.setattr(store, "curated_insert", lambda rows: writes["insert"].append(rows))
    monkeypatch.setattr(store, "curated_update", lambda kind, slug, fields: writes["update"].append((kind, slug, fields)))
    return writes


def test_seed_preview_counts_new_and_updated_without_writing(tmp_path, monkeypatch):
    writes = _seed(tmp_path, monkeypatch, [_row(), _row(kind="guide", slug="childcare", title="육아")])
    out = pipeline.curated_seed(dry_run=True)
    assert out["total"] == 2 and out["new"] == 1 and out["updated"] == 1
    assert writes["insert"] == [] and writes["update"] == []


def test_seed_writes_inserts_and_patches(tmp_path, monkeypatch):
    writes = _seed(tmp_path, monkeypatch, [_row(), _row(kind="guide", slug="childcare", title="육아")])
    out = pipeline.curated_seed(dry_run=False)
    assert out["new"] == 1 and out["updated"] == 1
    assert writes["insert"][0][0]["slug"] == "newlywed-pregnancy"
    kind, slug, fields = writes["update"][0]
    assert (kind, slug) == ("guide", "childcare")
    assert "kind" not in fields and "slug" not in fields  # 키 칸은 패치에 넣지 않는다
    assert fields["title"] == "육아"


def test_seed_reports_bad_rows_instead_of_writing_them(tmp_path, monkeypatch):
    _seed(tmp_path, monkeypatch, [_row(kind="blog")])
    out = pipeline.curated_seed(dry_run=True)
    assert out["total"] == 0 and out["errors"]


def test_seed_without_file_says_how_to_make_it(tmp_path, monkeypatch):
    monkeypatch.setattr(pipeline, "CURATED_SEED_FILE", tmp_path / "nope.json")
    assert "시드 파일" in pipeline.curated_seed()["error"]


# ── 점검 (오래된 확인일 · 연결 사업 변경) ─────────────────────────
def test_stale_finds_old_missing_and_broken_links(monkeypatch):
    rows = [
        _row(slug="old", verified_at="2026-01-01", linked_program_slugs=["gone"]),
        _row(slug="fresh", verified_at=pipeline.n.today().isoformat(), linked_program_slugs=["ok"]),
        _row(slug="never", verified_at=None, category_tags=[]),
        _row(slug="closed", verified_at=pipeline.n.today().isoformat(), linked_program_slugs=["ended"]),
    ]
    monkeypatch.setattr(store, "curated_rows", lambda *a, **k: rows)
    monkeypatch.setattr(store, "programs_count_by_category", lambda cats: {c: 5 for c in cats})
    monkeypatch.setattr(
        store,
        "programs_by_slugs",
        lambda slugs: {
            "ok": {"slug": "ok", "status": "published", "application_end": "2999-01-01"},
            "ended": {"slug": "ended", "status": "published", "application_end": "2026-01-01"},
        },
    )
    out = pipeline.curated_stale(30)
    by_slug = {i["slug"]: i for i in out["items"]}
    assert out["total"] == 4 and out["stale"] == 3
    assert set(by_slug) == {"old", "never", "closed"}
    assert "verified_old" in by_slug["old"]["reasons"] and "linked_missing" in by_slug["old"]["reasons"]
    assert by_slug["old"]["linked_missing"] == ["gone"]
    assert "verified_missing" in by_slug["never"]["reasons"] and "no_category" in by_slug["never"]["reasons"]
    assert by_slug["closed"]["reasons"] == ["linked_closed"]
    assert out["items"][0]["slug"] == "never"  # 확인일이 없는 페이지가 가장 급하다
    assert out["items"][1]["slug"] == "old"  # 그다음 오래된 순
    assert "payload" not in out["items"][0]


def test_stale_skips_unpublished_and_caps_items(monkeypatch):
    rows = [_row(slug=f"g{i}", verified_at="2026-01-01") for i in range(5)]
    monkeypatch.setattr(store, "curated_rows", lambda *a, **k: rows)
    monkeypatch.setattr(store, "programs_by_slugs", lambda slugs: {})
    monkeypatch.setattr(store, "programs_count_by_category", lambda cats: {c: 3 for c in cats})
    out = pipeline.curated_stale(30, limit=2)
    assert out["stale"] == 5 and len(out["items"]) == 2


# ── 저장 ────────────────────────────────────────────────────
def _save_env(monkeypatch, existing):
    calls: dict = {"insert": [], "update": []}
    monkeypatch.setattr(store, "curated_rows", lambda *a, **k: [{"kind": k, "slug": s} for k, s in existing])
    monkeypatch.setattr(store, "curated_insert", lambda rows: calls["insert"].extend(rows))
    monkeypatch.setattr(store, "curated_update", lambda kind, slug, fields: calls["update"].append((kind, slug, fields)))
    return calls


def test_save_patches_only_the_fields_sent(monkeypatch):
    calls = _save_env(monkeypatch, [("guide", "childcare")])
    out = pipeline.curated_save([{"kind": "guide", "slug": "childcare", "verified_at": "2026-11-18"}])
    assert out["updated"] == 1 and out["saved"] == 1
    assert calls["update"] == [("guide", "childcare", {"verified_at": "2026-11-18"})]
    assert calls["insert"] == []


def test_save_creates_new_page_and_needs_title(monkeypatch):
    calls = _save_env(monkeypatch, [])
    out = pipeline.curated_save(
        [
            {"kind": "compare", "slug": "new-one", "title": "새 비교", "status": "draft"},
            {"kind": "compare", "slug": "no-title", "short": "한 줄"},
        ]
    )
    assert out["created"] == 1 and out["saved"] == 1
    assert calls["insert"][0]["slug"] == "new-one" and calls["insert"][0]["status"] == "draft"
    assert out["errors"][0]["item"].endswith("no-title")


def test_save_needs_kind_and_slug_and_something_to_change(monkeypatch):
    _save_env(monkeypatch, [("guide", "childcare")])
    out = pipeline.curated_save(
        [{"slug": "childcare", "title": "제목만"}, {"kind": "guide", "slug": "childcare"}]
    )
    assert out["saved"] == 0 and len(out["errors"]) == 2


# ── 목록 ────────────────────────────────────────────────────
def test_list_counts_by_kind(monkeypatch):
    monkeypatch.setattr(
        store, "curated_rows", lambda *a, **k: [_row(), _row(kind="compare", slug="jeonse-loan")]
    )
    out = pipeline.curated_list()
    assert out["count"] == 2 and out["by_kind"] == {"guide": 1, "compare": 1}
    assert pipeline.curated_list(kind="blog")["error"]
    assert pipeline.curated_list(status="live")["error"]


def test_get_says_found_and_rejects_bad_kind(monkeypatch):
    monkeypatch.setattr(store, "curated_get", lambda kind, slug: {"kind": kind, "slug": slug, "payload": {}})
    out = pipeline.curated_get("guide", "childcare")
    assert out["found"] is True and out["page"]["slug"] == "childcare"
    monkeypatch.setattr(store, "curated_get", lambda kind, slug: None)
    assert pipeline.curated_get("compare", "nope")["found"] is False
    assert pipeline.curated_get("blog", "x")["error"]


def test_stale_flags_a_category_with_no_programs(monkeypatch):
    rows = [_row(slug="cat-only", verified_at=pipeline.n.today().isoformat(), linked_program_slugs=[])]
    monkeypatch.setattr(store, "curated_rows", lambda *a, **k: rows)
    monkeypatch.setattr(store, "programs_by_slugs", lambda slugs: {})
    monkeypatch.setattr(store, "programs_count_by_category", lambda cats: {c: 0 for c in cats})
    out = pipeline.curated_stale(30)
    assert out["items"][0]["reasons"] == ["category_empty"]
    assert out["items"][0]["category_programs"] == {"출산": 0}


# ── 계산기 법정 수치 (kind='calc_rule') ─────────────────────────
def _rule_row(**kw):
    base = {
        "kind": "calc_rule",
        "slug": "unemployment",
        "title": "실업급여(구직급여) 법정 수치",
        "short": "최저임금·상한·하한·수급일수",
        "description": "계산기가 쓰는 법정 수치",
        "payload": {"year": 2026, "minWageHourly": 10320, "dailyUpper": 68100},
        "linked_program_slugs": [],
        "category_tags": [],
        "source_urls": ["https://www.work24.go.kr"],
        "verified_at": "2026-11-05",
        "status": "published",
    }
    base.update(kw)
    return base


def test_clean_accepts_calc_rule_kind():
    fields, errs = pipeline.clean_curated(
        {"kind": "calc_rule", "slug": "health-insurance", "payload": {"health": 0.0719}}
    )
    assert errs == [] and fields["kind"] == "calc_rule" and fields["payload"] == {"health": 0.0719}
    # 모르는 kind 는 여전히 막는다 (세 칸이 허용 목록)
    assert pipeline.clean_curated({"kind": "blog"})[1]


def test_seed_includes_calc_rule_rows(tmp_path, monkeypatch):
    writes = _seed(tmp_path, monkeypatch, [_rule_row(), _row(kind="guide", slug="childcare", title="육아")])
    out = pipeline.curated_seed(dry_run=True)
    assert out["total"] == 2 and out["new"] == 1 and out["updated"] == 1 and out["errors"] == []
    assert writes["insert"] == []
    assert {i["kind"] for i in out["items"]} == {"calc_rule", "guide"}


def test_stale_checks_only_verified_date_for_calc_rule(monkeypatch):
    rows = [
        _rule_row(slug="unemployment", verified_at="2026-01-01"),  # 오래됨
        _rule_row(slug="basic-pension", verified_at=pipeline.n.today().isoformat()),  # 최근 확인
    ]
    monkeypatch.setattr(store, "curated_rows", lambda *a, **k: rows)
    monkeypatch.setattr(store, "programs_by_slugs", lambda slugs: {})
    monkeypatch.setattr(store, "programs_count_by_category", lambda cats: {c: 0 for c in cats})
    out = pipeline.curated_stale(30)
    by_slug = {i["slug"]: i for i in out["items"]}
    assert set(by_slug) == {"unemployment"}
    # 분야·연결 사업이 없는 것이 정상 — no_category·category_empty·linked_* 를 붙이지 않는다
    assert by_slug["unemployment"]["reasons"] == ["verified_old"]
    assert "linked_missing" not in by_slug["unemployment"]
    assert "category_programs" not in by_slug["unemployment"]


def test_stale_flags_calc_rule_without_verified_date(monkeypatch):
    monkeypatch.setattr(store, "curated_rows", lambda *a, **k: [_rule_row(verified_at=None)])
    monkeypatch.setattr(store, "programs_by_slugs", lambda slugs: {})
    monkeypatch.setattr(store, "programs_count_by_category", lambda cats: {c: 0 for c in cats})
    out = pipeline.curated_stale(30)
    assert out["items"][0]["reasons"] == ["verified_missing"]


def test_list_counts_calc_rule(monkeypatch):
    monkeypatch.setattr(store, "curated_rows", lambda *a, **k: [_rule_row(), _row()])
    out = pipeline.curated_list(kind="calc_rule")
    assert out["by_kind"] == {"calc_rule": 1, "guide": 1}
