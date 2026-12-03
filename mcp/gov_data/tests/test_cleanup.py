"""마감 정리(cleanup_expired) — 마감된 글은 **지우지 않고 내린다**(소프트 딜리트).

2026-12-03 부터 영구 삭제는 하지 않는다(PURGE_ENABLED=False) — 마감 글도 상세 주소·해설·서식을 계속 보여 준다.
유예를 명시한 실행(grace_days/--grace-days)만 그 실행에 한해 지운다.

클로드 데스크톱(①의 첫 단계)과 GitHub Actions(`gov-data-pipeline collect`)가 같은 함수를 쓴다.
Actions 쪽은 `collect` 안에서 **수집 앞에** 기본 실행되고(`--no-cleanup` 으로 끌 수 있다),
날짜 판정은 러너가 UTC 여도 KST 로 한다.
"""

import json
from datetime import date, timedelta

from gov_data import pipeline_cli as cli
from gov_data.core import pipeline, store

TODAY = "2026-11-24"
# 마감은 지났지만 아직 내리지 않은 글 — 이번에 내린다(비노출 + 상세 주소는 마감 안내)
FRESH = [
    {"id": "1", "name": "에너지바우처", "source": "bokjiro_national", "application_end": "2026-11-01"},
    {"id": "2", "name": "청년월세", "source": "gov24", "application_end": "2026-10-31"},
]
# 예전에 내려 둔 글 중 유예(기본 30일)가 지난 것 — 이번에 영구 삭제
OLD = [{"id": "9", "name": "작년사업", "source": "gov24", "application_end": "2026-02-01"}]


def _patch(monkeypatch, fresh=FRESH, old=OLD, deleted_at_missing=False):
    """store 를 메모리로 바꾸고 (조회 인자, 내린 id 목록, 지운 id 목록) 을 돌려준다."""
    seen: dict = {}
    soft: list[list[str]] = []
    deleted: list[list[str]] = []

    monkeypatch.setattr(pipeline, "load_sources", lambda: {"gov24": object, "bokjiro_national": object})
    monkeypatch.setattr(store, "soft_delete_columns_missing", lambda: deleted_at_missing)

    def expired(today_iso, sources):
        seen["today_iso"] = today_iso
        seen["sources"] = list(sources)
        return list(fresh)

    def purgeable(purge_before, limit=1000):
        seen["purge_before"] = purge_before
        return list(old)

    monkeypatch.setattr(store, "programs_expired", expired)
    monkeypatch.setattr(store, "programs_purgeable", purgeable)
    monkeypatch.setattr(store, "programs_soft_delete", lambda ids: soft.append(list(ids)))
    monkeypatch.setattr(store, "programs_delete", lambda ids: deleted.append(list(ids)))
    return seen, soft, deleted


def _collect_report():
    return {
        "mode": "증분",
        "recruit": "open",
        "dry_run": False,
        "sources": [{"source": "gov24", "ok": True, "counts": {"inserted": 2}, "api_calls": 11}],
    }


# ── 미리보기 / 반영 ─────────────────────────────────────────


def test_preview_changes_nothing(monkeypatch):
    seen, soft, deleted = _patch(monkeypatch)
    out = pipeline.cleanup_expired(today_iso=TODAY)
    assert out["dry_run"] is True
    assert out["as_of"] == TODAY
    assert out["expired"] == len(FRESH)  # 내릴 건수
    # 2026-12-03 — 마감 글은 지우지 않는다(기본 보관). 미리보기에도 지울 건수가 0 이고 보류 상태를 남긴다
    assert out["purge_hold"] is True
    assert out["purged"] == 0
    assert out["soft_deleted"] == 0 and out["deleted"] == 0
    assert soft == [] and deleted == []
    assert seen["today_iso"] == TODAY
    assert seen["sources"] == ["gov24", "bokjiro_national"]
    assert len(out["examples"]) == 2 and out["purge_examples"] == []
    # 지울 대상 조회 자체를 하지 않는다(요청 한 번 아김)
    assert "purge_before" not in seen


def test_apply_soft_deletes_but_keeps_expired_rows(monkeypatch):
    _seen, soft, deleted = _patch(monkeypatch)
    out = pipeline.cleanup_expired(dry_run=False, today_iso=TODAY)
    # 마감된 글은 지우지 않고 내린다
    assert soft == [[r["id"] for r in FRESH]]
    assert out["soft_deleted"] == len(FRESH)
    # 영구 삭제는 하지 않는다 — 유예가 지난 OLD 도 DB 에 남는다
    assert deleted == []
    assert out["purged"] == 0 and out["deleted"] == 0
    assert out["purge_hold"] is True
    assert out["examples"][0] == {"name": "에너지바우처", "source": "bokjiro_national", "application_end": "2026-11-01"}


def test_explicit_grace_days_still_purges(monkeypatch):
    """유예를 명시한 실행(운영자가 손으로 돌릴 때)만 예전처럼 영구 삭제한다."""
    _seen, soft, deleted = _patch(monkeypatch)
    out = pipeline.cleanup_expired(dry_run=False, today_iso=TODAY, grace_days=pipeline.SOFT_DELETE_GRACE_DAYS)
    assert soft == [[r["id"] for r in FRESH]]
    assert deleted == [[r["id"] for r in OLD]]
    assert out["purged"] == len(OLD) and out["deleted"] == len(OLD)
    assert out["purge_hold"] is False


def test_nothing_expired_skips_writes(monkeypatch):
    _seen, soft, deleted = _patch(monkeypatch, fresh=[], old=[])
    out = pipeline.cleanup_expired(dry_run=False, today_iso=TODAY)
    assert out["expired"] == 0 and out["purged"] == 0 and out["deleted"] == 0
    assert soft == [] and deleted == []


def test_grace_days_controls_purge_cutoff(monkeypatch):
    seen, _soft, _deleted = _patch(monkeypatch)
    out = pipeline.cleanup_expired(dry_run=False, today_iso=TODAY, grace_days=7)
    assert out["grace_days"] == 7
    assert out["purge_hold"] is False
    assert seen["purge_before"] == (date.fromisoformat(TODAY) - timedelta(days=7)).isoformat() == "2026-11-17"
    # 유예 0일이면 마감일이 지난 소프트 딜리트 건을 바로 지운다
    out = pipeline.cleanup_expired(dry_run=False, today_iso=TODAY, grace_days=0)
    assert seen["purge_before"] == TODAY
    # 기본값은 코드 상수와 같고, 지우지는 않는다
    out = pipeline.cleanup_expired(dry_run=False, today_iso=TODAY)
    assert out["grace_days"] == pipeline.SOFT_DELETE_GRACE_DAYS == 30
    assert out["purge_hold"] is True and out["deleted"] == 0


def test_deleted_at_missing_is_reported(monkeypatch):
    """023 마이그레이션 전 DB — 숨김은 되지만 결과에 남겨 사람이 마이그레이션을 실행하게 한다."""
    _patch(monkeypatch, deleted_at_missing=True)
    out = pipeline.cleanup_expired(dry_run=False, today_iso=TODAY)
    assert out["deleted_at_skipped"] is True
    _patch(monkeypatch, deleted_at_missing=False)
    assert "deleted_at_skipped" not in pipeline.cleanup_expired(dry_run=False, today_iso=TODAY)


# ── 다시 열린 글은 공개로 되돌린다 ─────────────────────────────


def test_publish_restores_program_that_came_back(monkeypatch):
    """마감으로 내려 둔 글의 원문이 다시 열리면(기간 연장·재공고) publish 가 공개로 되돌린다."""
    row = {
        "source": "gov24",
        "source_id": "1",
        "normalized": {"source": "gov24", "source_id": "1", "name": "청년월세", "region": "전국"},
        "refined": {
            "summary": "요약",
            "target": "청년",
            "amount": "월 20만원",
            "apply_method": "온라인",
            "deadline": "2026-12-31",
            "content_html": "<p>본문</p>",
        },
        "raw": {},
    }
    saved: dict = {}
    monkeypatch.setattr(pipeline, "load_sources", lambda: {})
    monkeypatch.setattr(pipeline, "_rules_version", lambda: None)
    monkeypatch.setattr(store, "programs_existing", lambda src, ids: {"1": {"id": "p1", "status": "expired"}})
    monkeypatch.setattr(store, "programs_update", lambda pid, fields: saved.update(fields))
    monkeypatch.setattr(store, "staging_patch", lambda *a, **kw: None)
    monkeypatch.setattr(store, "detail_columns_missing", lambda: False)

    out = pipeline._publish_rows([row], dry_run=False)

    assert out["counts"]["restored"] == 1
    assert saved["status"] == "published"
    assert saved["deleted_at"] is None  # 내린 시각도 비운다 (다음 마감 정리가 다시 내릴 수 있게)
    assert saved["name"] == "청년월세"


def test_publish_keeps_status_of_live_program(monkeypatch):
    """공개 중인 글은 상태를 건드리지 않는다 (사람이 draft 로 둔 글을 publish 가 올리지 않는다)."""
    row = {
        "source": "gov24",
        "source_id": "2",
        "normalized": {"source": "gov24", "source_id": "2", "name": "월세 지원", "region": "전국"},
        "refined": {
            "summary": "요약",
            "target": "청년",
            "amount": "월 20만원",
            "apply_method": "온라인",
            "deadline": "2026-12-31",
            "content_html": "<p>본문</p>",
        },
        "raw": {},
    }
    saved: dict = {}
    monkeypatch.setattr(pipeline, "load_sources", lambda: {})
    monkeypatch.setattr(pipeline, "_rules_version", lambda: None)
    monkeypatch.setattr(store, "programs_existing", lambda src, ids: {"2": {"id": "p2", "status": "draft"}})
    monkeypatch.setattr(store, "programs_update", lambda pid, fields: saved.update(fields))
    monkeypatch.setattr(store, "staging_patch", lambda *a, **kw: None)
    monkeypatch.setattr(store, "detail_columns_missing", lambda: False)

    pipeline._publish_rows([row], dry_run=False)

    assert "status" not in saved and "deleted_at" not in saved


# ── store: DB 요청 모양 ──────────────────────────────────────


class _Resp:
    status_code = 200

    def __init__(self, rows=None):
        self._rows = rows or []

    def json(self):
        return self._rows


class _Client:
    """deleted_at 이 없는 DB(PGRST204)를 흉내 낸다 — 두 번째 요청은 컬럼 없이 받는다."""

    def __init__(self):
        self.patches: list[dict] = []
        self.gets: list[dict] = []
        self.has_column = False

    def patch(self, path, params=None, headers=None, json=None):
        self.patches.append(json or {})
        if "deleted_at" in (json or {}) and not self.has_column:
            raise store.StoreError(
                'Supabase 400: {"code":"PGRST204","message":"Could not find the \'deleted_at\' column"}'
            )
        return _Resp()

    def get(self, path, params=None):
        self.gets.append(params or {})
        if "deleted_at" in (params or {}).get("or", "") and not self.has_column:
            raise store.StoreError(
                'Supabase 400: {"code":"PGRST204","message":"Could not find the \'deleted_at\' column"}'
            )
        return _Resp([{"id": "9", "name": "작년사업", "source": "gov24", "application_end": "2026-02-01"}])


def _store(monkeypatch, has_column: bool) -> _Client:
    c = _Client()
    c.has_column = has_column
    monkeypatch.setattr(store, "_c", lambda: c)
    monkeypatch.setattr(store, "_check", lambda r: r)
    monkeypatch.setattr(store, "_soft_delete_columns_missing", False)
    return c


def test_store_soft_delete_marks_status_and_time(monkeypatch):
    c = _store(monkeypatch, has_column=True)
    store.programs_soft_delete(["1", "2"])
    assert c.patches[0]["status"] == "expired"
    assert c.patches[0]["deleted_at"]  # 내린 시각(ISO)
    assert store.soft_delete_columns_missing() is False


def test_store_soft_delete_falls_back_without_column(monkeypatch):
    c = _store(monkeypatch, has_column=False)
    store.programs_soft_delete(["1"])
    # 첫 요청은 거절되고, 컬럼을 뺀 같은 변경을 다시 보낸다 — 숨는 결과는 같다
    assert [set(p) for p in c.patches] == [{"status", "deleted_at"}, {"status"}]
    assert store.soft_delete_columns_missing() is True


def test_store_purgeable_uses_deleted_at_and_falls_back(monkeypatch):
    c = _store(monkeypatch, has_column=True)
    rows = store.programs_purgeable("2026-10-25")
    assert [r["id"] for r in rows] == ["9"]
    params = c.gets[0]
    assert params["status"] == "eq.expired"
    # 내린 시각 기준 + (내린 시각이 없으면) 종료일 기준 — 023 이전에 내렸거나 컬럼이 없는 행까지 지운다
    assert "deleted_at.lt.2026-10-25" in params["or"] and "application_end.lt.2026-10-25" in params["or"]

    c = _store(monkeypatch, has_column=False)
    store.programs_purgeable("2026-10-25")
    assert c.gets[-1]["application_end"] == "lt.2026-10-25"
    assert "or" not in c.gets[-1]
    assert store.soft_delete_columns_missing() is True


def test_store_expired_skips_already_hidden(monkeypatch):
    """이미 내린 글은 다시 요청하지 않는다 — 매일 같은 행을 쓰지 않고, 건수가 '이번에 내린 건수' 가 된다."""
    c = _store(monkeypatch, has_column=True)
    monkeypatch.setattr(store, "_c", lambda: c)
    store.programs_expired(TODAY, ["gov24"])
    params = c.gets[0]
    assert params["or"] == "(status.is.null,status.neq.expired)"
    assert params["application_end"] == f"lt.{TODAY}"


# ── CLI (Actions 경로) ──────────────────────────────────────


def test_kst_today_ignores_runner_utc():
    # Actions 러너는 UTC — 22:30 UTC 실행은 KST 로 이미 다음 날이다
    assert cli.kst_today_iso()[:2] == "20"
    assert len(cli.kst_today_iso()) == 10


def test_collect_runs_cleanup_first_and_reports_it(monkeypatch, tmp_path):
    calls: list[str] = []

    def cleanup(**kw):
        calls.append("cleanup")
        assert kw["dry_run"] is False
        return {
            "dry_run": False,
            "as_of": TODAY,
            "grace_days": 30,
            "expired": 1,
            "soft_deleted": 1,
            "purged": 2,
            "deleted": 2,
            "examples": [],
        }

    def collect(**kw):
        calls.append("collect")
        assert kw["max_details"] == 40
        return _collect_report()

    monkeypatch.setattr(pipeline, "cleanup_expired", cleanup)
    monkeypatch.setattr(pipeline, "collect", collect)
    report = tmp_path / "collect.json"
    args = cli.build_parser().parse_args(["collect", "--report", str(report)])
    assert cli.cmd_collect(args) == 0
    assert calls == ["cleanup", "collect"]  # 데스크톱 ①처럼 정리가 먼저
    saved = json.loads(report.read_text(encoding="utf-8"))
    assert saved["cleanup"]["soft_deleted"] == 1 and saved["cleanup"]["purged"] == 2
    assert saved["sources"][0]["source"] == "gov24"


def test_collect_passes_grace_days(monkeypatch, tmp_path):
    seen: dict = {}

    def cleanup(**kw):
        seen.update(kw)
        return {"dry_run": False, "as_of": TODAY, "expired": 0, "purged": 0}

    monkeypatch.setattr(pipeline, "cleanup_expired", cleanup)
    monkeypatch.setattr(pipeline, "collect", lambda **kw: _collect_report())
    args = cli.build_parser().parse_args(["collect", "--grace-days", "7", "--report", str(tmp_path / "c.json")])
    assert cli.cmd_collect(args) == 0
    assert seen["grace_days"] == 7


def test_collect_keeps_going_when_cleanup_fails(monkeypatch, tmp_path):
    def boom(**kw):
        raise RuntimeError("Supabase 503")

    monkeypatch.setattr(pipeline, "cleanup_expired", boom)
    monkeypatch.setattr(pipeline, "collect", lambda **kw: _collect_report())
    args = cli.build_parser().parse_args(["collect", "--report", str(tmp_path / "collect.json")])
    assert cli.cmd_collect(args) == 0
    saved = json.loads((tmp_path / "collect.json").read_text(encoding="utf-8"))
    assert "Supabase 503" in saved["cleanup"]["error"]


def test_collect_can_skip_cleanup(monkeypatch, tmp_path):
    def unexpected(**kw):
        raise AssertionError("--no-cleanup 인데 마감 정리를 불렀다")

    monkeypatch.setattr(pipeline, "cleanup_expired", unexpected)
    monkeypatch.setattr(pipeline, "collect", lambda **kw: _collect_report())
    args = cli.build_parser().parse_args(["collect", "--no-cleanup", "--report", str(tmp_path / "collect.json")])
    assert cli.cmd_collect(args) == 0
    assert "cleanup" not in json.loads((tmp_path / "collect.json").read_text(encoding="utf-8"))


def test_cleanup_command_is_preview_unless_apply(monkeypatch, capsys, tmp_path):
    _seen, soft, deleted = _patch(monkeypatch)
    args = cli.build_parser().parse_args(["cleanup"])
    assert cli.cmd_cleanup(args) == 0
    assert soft == [] and deleted == []  # --apply 없이는 미리보기
    preview = json.loads(capsys.readouterr().out)
    assert preview["expired"] == len(FRESH) and preview["purged"] == 0 and preview["purge_hold"] is True

    args = cli.build_parser().parse_args(["cleanup", "--apply", "--report", str(tmp_path / "cleanup.json")])
    assert cli.cmd_cleanup(args) == 0
    assert soft == [[r["id"] for r in FRESH]]
    assert deleted == []  # 기본은 영구 삭제하지 않는다
    saved = json.loads((tmp_path / "cleanup.json").read_text(encoding="utf-8"))
    assert saved["soft_deleted"] == len(FRESH) and saved["deleted"] == 0 and saved["purge_hold"] is True

    # 유예를 명시한 실행만 지운다
    args = cli.build_parser().parse_args(["cleanup", "--apply", "--grace-days", "30"])
    assert cli.cmd_cleanup(args) == 0
    assert deleted == [[r["id"] for r in OLD]]
