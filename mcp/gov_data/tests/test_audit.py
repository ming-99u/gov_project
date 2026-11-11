from datetime import date

from gov_data.core import pipeline, store
from gov_data.core.adapter import SourceAdapter

LONG = "<p>" + "가" * 500 + "</p>"


def test_audit_summary_counts_what_is_overdue():
    rows = [
        {
            "name": "새 글",
            "collected_at": "2026-11-10",
            "rules_version": "v2",
            "link_status": "ok",
            "guide": {"reviews_checked": "2026-11-09"},
            "content_html": LONG,
        },
        {
            "name": "오래된 글",
            "collected_at": "2026-09-01",
            "rules_version": "v1",
            "link_status": "dead:404",
            "guide": None,
            "content_html": "<p>짧다</p>",
        },
        {
            "name": "오래된  글",
            "collected_at": None,
            "rules_version": None,
            "link_status": None,
            "guide": {"reviews_checked": "2026-08-01"},
            "content_html": LONG,
        },
    ]
    a = pipeline.audit_summary(rows, date(2026, 11, 11), "v2")
    assert a["total"] == 3
    assert a["source_check_overdue"]["count"] == 2  # 30일 넘긴 글 + 날짜 없는 글
    assert a["reviews_never_checked"]["count"] == 1
    assert a["reviews_check_overdue"]["count"] == 1
    assert a["dead_links"]["count"] == 1
    assert a["old_rules"]["count"] == 2
    assert a["thin_content"]["examples"] == ["오래된 글"]
    assert a["duplicate_names"]["count"] == 1  # 띄어쓰기만 다른 이름


class FakeAdapter(SourceAdapter):
    name = "fake"
    has_detail = True
    detail: dict = {}

    def fetch_detail(self, source_id):
        return self.detail

    def merge_detail(self, prog, d):
        prog.benefit_raw = d.get("benefit", prog.benefit_raw)
        return prog


def _run(monkeypatch, detail):
    """원문이 detail 로 왔을 때 verify_next 가 programs·staging 에 무엇을 쓰는지."""
    norm = {
        "source": "fake",
        "source_id": "1",
        "name": "사업",
        "url": "https://x.go.kr",
        "benefit_raw": "월 10만원",
        "recruit_status": "always",
    }
    FakeAdapter.detail = detail
    patched: dict = {}
    monkeypatch.setattr(pipeline, "load_sources", lambda: {"fake": FakeAdapter})
    monkeypatch.setattr(pipeline, "_link_status", lambda url: "ok")
    monkeypatch.setattr(
        store,
        "programs_verify_due",
        lambda limit: [
            {
                "id": "p1",
                "name": "사업",
                "source": "fake",
                "source_id": "1",
                "url": "https://x.go.kr",
                "collected_at": "2026-09-01",
            }
        ],
    )
    monkeypatch.setattr(store, "staging_get", lambda s, i: {"stage": "published", "normalized": norm})
    monkeypatch.setattr(store, "staging_patch", lambda s, i, f: patched.setdefault("staging", f))
    monkeypatch.setattr(store, "programs_update", lambda pid, f: patched.setdefault("program", f))
    return pipeline.verify_next(1), patched


def test_verify_unchanged_only_bumps_the_date(monkeypatch):
    out, patched = _run(monkeypatch, {"benefit": "월 10만원"})
    assert out["items"][0]["result"] == "unchanged"
    assert "staging" not in patched and patched["program"]["collected_at"]


def test_verify_changed_goes_back_to_the_update_queue(monkeypatch):
    out, patched = _run(monkeypatch, {"benefit": "월 20만원"})
    assert out["items"][0]["result"] == "changed"
    assert patched["staging"]["stage"] == "normalized"
    assert patched["staging"]["prev_normalized"]["benefit_raw"] == "월 10만원"  # 이전 원문을 보관해 변경 이력에 쓴다


def test_verify_missing_source_touches_nothing_but_the_link(monkeypatch):
    out, patched = _run(monkeypatch, {})
    assert out["items"][0]["result"] == "source_missing"
    assert "staging" not in patched and "collected_at" not in patched["program"]
