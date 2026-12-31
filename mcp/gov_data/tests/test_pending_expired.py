"""마감된 공고가 대기열·발행으로 새지 않게 — 세 곳에서 같은 기준(신청 종료일 < 오늘)으로 막는다.

2026-11-24 실제 사고: K-Startup 12건이 11-09~11-20 마감인데 `recruit_status=open` 인 채로 2차 가공
대기열에 나왔다. 증분 수집은 원문이 안 바뀐 건을 다시 보지 않고, 마감 정리(`cleanup_expired`)는
**공개 글(programs)** 만 보기 때문에, 한 번 대기로 들어간 건은 마감 뒤에도 그대로 남았다.

  ① 수집(`_expire_pending`)  — 대기(normalized·pending_detail)에서 내린다 (stage=filtered)
  ② 내보내기(`deadline_passed`) — 그래도 남아 있으면 대기열에 싣지 않는다
  ③ 발행(`_insert_status`)     — 내보낸 뒤 반영 사이에 마감된 건은 'expired' 로 넣는다
"""

from __future__ import annotations

import threading
from datetime import date

from gov_data.core import exchange, pipeline, store
from gov_data.core import normalize as n
from gov_data.core.adapter import ListPage, SourceAdapter

TODAY = date(2026, 11, 24)


def _norm(**kw) -> dict:
    base = {
        "source": "kstartup",
        "source_id": "1",
        "name": "2026 스타트업 법률상담회",
        "url": "https://example.go.kr/1",
        "application_start": "2026-11-03",
        "application_end": "2026-11-20",
        "recruit_status": "open",
    }
    base.update(kw)
    return base


def _staging_row(sid: str, **kw) -> dict:
    norm = _norm(source_id=sid, **kw)
    return {
        "source": norm["source"],
        "source_id": sid,
        "content_hash": f"h-{sid}",
        "recruit_status": norm["recruit_status"],
        "normalized": norm,
    }


# ── ② 내보내기 ──────────────────────────────────────────────
def test_export_skips_closed_and_still_fills_limit(monkeypatch):
    """마감 지난 건은 대기열에서 빠지고, 빠진 만큼 다른 건으로 limit 을 채운다."""
    fresh = [
        _staging_row("closed1", application_end="2026-11-09"),
        _staging_row("closed2", application_end="2026-11-13"),
        _staging_row("closed3", application_end="2026-11-20"),
        _staging_row("open1", application_end="2026-12-31"),
        _staging_row("always1", source="gov24", application_end=None, recruit_status="always"),
    ]

    def staging_select(stage, source=None, limit=10, select="*", extra=None, **kw):
        return [] if (extra or {}).get("prev_normalized") == "not.is.null" else fresh[:limit]

    monkeypatch.setattr(exchange.store, "staging_select", staging_select)
    monkeypatch.setattr(exchange.store, "programs_live", lambda src, ids: {})

    items, expired, _, _ = exchange._refine_items(2, today=TODAY)

    assert expired == 3
    assert [it["source_id"] for it in items] == ["open1", "always1"]  # 상시는 마감이 없어 남는다


def test_export_survives_unreadable_deadline(monkeypatch):
    """종료일을 못 읽은 건은 걸러내지 않는다 — 잘못 빼면 영영 안 나온다."""
    assert exchange.deadline_passed({"recruit_status": "open", "application_end": None}, TODAY) is False
    assert exchange.deadline_passed({"recruit_status": "unknown"}, TODAY) is False
    assert exchange.deadline_passed({"recruit_status": "always", "application_end": "2026-01-01"}, TODAY) is False
    assert exchange.deadline_passed({"recruit_status": "open", "application_end": "2026-11-23"}, TODAY) is True
    assert exchange.deadline_passed({"recruit_status": "open", "application_end": "2026-11-24"}, TODAY) is False


def test_pending_counts_expired_skipped_and_exact_backlog(monkeypatch):
    """건수 보고 — 마감으로 뺀 건수와, 1,000 으로 잘리지 않은 대기 전체."""
    monkeypatch.setattr(n, "today", lambda: TODAY)  # 실제 날짜면 2027-01-01 부터 open1(12-31 마감)도 빠진다
    fresh = [_staging_row("closed1", application_end="2026-11-09"), _staging_row("open1", application_end="2026-12-31")]
    monkeypatch.setattr(
        exchange.store,
        "staging_select",
        lambda stage, source=None, limit=10, select="*", extra=None, **kw: (
            [] if (extra or {}).get("prev_normalized") == "not.is.null" else fresh[:limit]
        ),
    )
    monkeypatch.setattr(exchange.store, "programs_live", lambda src, ids: {})
    monkeypatch.setattr(exchange.store, "staging_count", lambda stage, source=None: 2612)

    payload = exchange.build_pending(limit=5, guides=0, curated=0, with_evidence=False)

    assert payload["counts"]["exported"] == 1
    assert payload["counts"]["expired_skipped"] == 1
    assert payload["counts"]["pending_normalized"] == 2612  # 예전에는 1000 으로 잘렸다
    assert "신청이 끝나 뺄 건: 1건" in exchange.pending_summary_markdown(payload)


# ── ① 수집: 대기에서 내리기 ─────────────────────────────────
def test_expire_pending_moves_closed_out_of_queue(monkeypatch):
    rows = {
        "normalized": [
            _staging_row("closed1", application_end="2026-11-09"),
            _staging_row("today1", application_end="2026-11-24"),  # 오늘까지 접수 — 그대로
            _staging_row("always1", source="gov24", application_end=None, recruit_status="always"),
            {**_staging_row("done1", application_end="2026-11-01"), "recruit_status": "closed"},
        ],
        "pending_detail": [_staging_row("detail1", application_end="2026-11-13")],
    }
    patched: list[tuple[str, dict]] = []

    monkeypatch.setattr(
        pipeline.store, "staging_select", lambda stage, source=None, **kw: rows.get(stage, [])[: kw.get("limit", 10)]
    )
    monkeypatch.setattr(pipeline.store, "staging_patch", lambda src, sid, fields: patched.append((sid, fields)))
    monkeypatch.setattr(pipeline.n, "today", lambda: TODAY)

    assert pipeline._expire_pending("kstartup") == 2

    assert [sid for sid, _ in patched] == ["closed1", "detail1"]
    for _sid, fields in patched:
        assert fields["stage"] == "filtered"
        assert fields["recruit_status"] == "closed"
        assert fields["normalized"]["recruit_status"] == "closed"  # JSON 과 칸을 같이 맞춘다


class _EmptyAdapter(SourceAdapter):
    """목록이 빈 출처 — collect 가 대기 정리를 거쳐 정상 종료하는지만 본다."""

    name = "kstartup"
    label = "K-Startup 사업공고"
    env_keys: tuple[str, ...] = ()
    implemented = True
    sorted_desc = True
    has_detail = False

    def fetch_list(self, page, recruit):
        return ListPage([], has_more=False, total=0)

    def item_id(self, item):
        return str(item.get("id", ""))

    def item_date(self, item):
        return None

    def to_normalized(self, item):  # pragma: no cover — 목록이 비어 부르지 않는다
        raise AssertionError("목록이 비면 부르지 않는다")

    def content_key(self, item):
        return item


def test_collect_reports_expired_pending(monkeypatch):
    """수집 보고에 이번에 대기에서 내린 건수가 남는다 (양쪽 파이프라인이 같은 함수를 쓴다)."""
    rows = {"normalized": [_staging_row("closed1", application_end="2026-11-09")], "pending_detail": []}
    patched: list[tuple[str, dict]] = []

    monkeypatch.setattr(pipeline, "adapters", lambda source="all": [_EmptyAdapter()])
    monkeypatch.setattr(pipeline.n, "today", lambda: TODAY)
    monkeypatch.setattr(pipeline.store, "sync_get", lambda: {})
    monkeypatch.setattr(pipeline.store, "sync_set", lambda *a, **kw: None)
    monkeypatch.setattr(pipeline.store, "staging_patch", lambda src, sid, fields: patched.append((sid, fields)))
    monkeypatch.setattr(
        pipeline.store, "staging_select", lambda stage, source=None, **kw: rows.get(stage, [])[: kw.get("limit", 10)]
    )
    monkeypatch.setattr(pipeline.store, "staging_existing", lambda src, ids: {})

    report = pipeline.collect(source="kstartup", recruit="open", dry_run=False)

    assert report["sources"][0]["ok"] is True
    assert report["sources"][0]["counts"]["expired_pending"] == 1
    assert patched[0][1]["stage"] == "filtered"


# ── ③ 발행: 이미 마감된 건은 내린 상태로 넣는다 ────────────────────
def test_publish_inserts_closed_as_expired(monkeypatch):
    inserted: list[dict] = []
    row = {
        "source": "kstartup",
        "source_id": "1",
        "normalized": _norm(),
        "refined": {
            "summary": "요약",
            "target": "예비창업자",
            "amount": "상담 지원",
            "apply_method": "온라인",
            "deadline": "2026-11-20",
            "content_html": "<p>본문</p>",
        },
        "raw": {},
    }
    monkeypatch.setattr(pipeline, "load_sources", lambda: {})
    monkeypatch.setattr(pipeline, "_rules_version", lambda: None)
    monkeypatch.setattr(pipeline.n, "today", lambda: TODAY)
    monkeypatch.setattr(store, "programs_existing", lambda src, ids: {})
    monkeypatch.setattr(store, "programs_insert", lambda rows: inserted.extend(rows))
    monkeypatch.setattr(store, "staging_patch", lambda *a, **kw: None)
    monkeypatch.setattr(store, "detail_columns_missing", lambda: False)

    pipeline._publish_rows([row], dry_run=False)

    assert inserted[0]["status"] == "expired"  # 마감 글이 목록에 뜨지 않는다


def test_publish_keeps_open_items_published(monkeypatch):
    monkeypatch.setattr(n, "today", lambda: TODAY)  # 실제 날짜면 2027-01-01 부터 12-31 마감 글이 expired 가 된다
    assert pipeline._insert_status(_norm(application_end="2026-12-31")) == "published"
    assert pipeline._insert_status(_norm(application_end=None)) == "published"
    assert pipeline._insert_status(_norm(recruit_status="always", application_end="2026-01-01")) == "published"


# ── 증거 수집은 건 단위로 동시에 ────────────────────────────────
def test_evidence_is_collected_concurrently(monkeypatch):
    """3건이 동시에 들어와야 풀리는 장벽 — 순차로 돌면 풀리지 않아 실패한다."""
    barrier = threading.Barrier(3, timeout=5)

    def evidence(item):
        barrier.wait()
        return {"name": item["name"]}

    monkeypatch.setattr(exchange, "_evidence", evidence)
    items = [{"name": f"n{i}"} for i in range(3)]

    exchange.attach_evidence(items, workers=3)

    assert [it["evidence"]["name"] for it in items] == ["n0", "n1", "n2"]  # 순서는 그대로


def test_evidence_workers_one_is_sequential(monkeypatch):
    calls: list[str] = []
    monkeypatch.setattr(exchange, "_evidence", lambda item: calls.append(item["name"]) or {})
    items = [{"name": "a"}, {"name": "b"}]

    exchange.attach_evidence(items, workers=1)

    assert calls == ["a", "b"] and all("evidence" in it for it in items)


# ── 날짜 판정은 KST ─────────────────────────────────────────
def test_today_is_kst_regardless_of_runner_timezone(monkeypatch):
    """Actions 러너(UTC)에서도 데스크톱과 같은 날을 본다 — 07:30 KST 실행이 하루 어긋나지 않게."""
    import time
    from datetime import datetime

    monkeypatch.setenv("TZ", "UTC")
    time.tzset()
    try:
        assert n.today() == datetime.now(n.KST).date()
    finally:
        monkeypatch.delenv("TZ", raising=False)
        time.tzset()
