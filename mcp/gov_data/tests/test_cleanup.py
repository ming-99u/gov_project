"""마감 정리(cleanup_expired) — 클로드 데스크톱과 GitHub Actions 가 같은 함수로 돌린다.

Actions 쪽은 `gov-data-pipeline collect` 안에서 **수집 앞에** 기본 실행되고(데스크톱 ①의 첫 단계와 같은 순서),
`--no-cleanup` 으로 끌 수 있다. 날짜 판정은 러너가 UTC 여도 KST 로 한다.
"""

import json

from gov_data import pipeline_cli as cli
from gov_data.core import pipeline, store

ROWS = [
    {"id": "1", "name": "에너지바우처", "source": "bokjiro_national", "application_end": "2026-11-01"},
    {"id": "2", "name": "청년월세", "source": "gov24", "application_end": "2026-10-31"},
    *[{"id": str(i), "name": f"지난사업{i}", "source": "gov24", "application_end": "2026-01-01"} for i in range(3, 10)],
]


def _patch(monkeypatch, rows=ROWS):
    """store 를 메모리로 바꾸고 (조회 인자, 삭제된 id) 를 돌려준다."""
    seen: dict = {}
    deleted: list[list[str]] = []

    monkeypatch.setattr(pipeline, "load_sources", lambda: {"gov24": object, "bokjiro_national": object})

    def expired(today_iso, sources):
        seen["today_iso"] = today_iso
        seen["sources"] = list(sources)
        return list(rows)

    monkeypatch.setattr(store, "programs_expired", expired)
    monkeypatch.setattr(store, "programs_delete", lambda ids: deleted.append(list(ids)))
    return seen, deleted


def _collect_report():
    return {
        "mode": "증분",
        "recruit": "open",
        "dry_run": False,
        "sources": [{"source": "gov24", "ok": True, "counts": {"inserted": 2}, "api_calls": 11}],
    }


def test_preview_does_not_delete(monkeypatch):
    seen, deleted = _patch(monkeypatch)
    out = pipeline.cleanup_expired(today_iso="2026-11-24")
    assert out["dry_run"] is True
    assert out["as_of"] == "2026-11-24"
    assert out["expired"] == len(ROWS)
    assert out["deleted"] == 0
    assert deleted == []
    assert seen["today_iso"] == "2026-11-24"
    assert seen["sources"] == ["gov24", "bokjiro_national"]


def test_apply_deletes_and_reports_examples(monkeypatch):
    _seen, deleted = _patch(monkeypatch)
    out = pipeline.cleanup_expired(dry_run=False, today_iso="2026-11-24")
    assert out["deleted"] == len(ROWS)
    assert deleted == [[r["id"] for r in ROWS]]  # programs·blog_posts 는 store 가 함께 지운다
    assert len(out["examples"]) == 5  # 로그·보고에는 앞 5건만
    assert out["examples"][0] == {"name": "에너지바우처", "source": "bokjiro_national", "application_end": "2026-11-01"}


def test_nothing_expired_skips_delete(monkeypatch):
    _seen, deleted = _patch(monkeypatch, rows=[])
    out = pipeline.cleanup_expired(dry_run=False, today_iso="2026-11-24")
    assert out["expired"] == 0 and out["deleted"] == 0
    assert deleted == []


def test_kst_today_ignores_runner_utc():
    # Actions 러너는 UTC — 22:30 UTC 실행은 KST 로 이미 다음 날이다
    assert cli.kst_today_iso()[:2] == "20"
    assert len(cli.kst_today_iso()) == 10


def test_collect_runs_cleanup_first_and_reports_it(monkeypatch, tmp_path):
    calls: list[str] = []

    def cleanup(**kw):
        calls.append("cleanup")
        return {
            "dry_run": False,
            "as_of": "2026-11-24",
            "expired": 1,
            "deleted": 1,
            "examples": [{"name": "지난사업", "source": "gov24", "application_end": "2026-11-01"}],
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
    assert saved["cleanup"]["deleted"] == 1
    assert saved["sources"][0]["source"] == "gov24"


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
    _seen, deleted = _patch(monkeypatch)
    args = cli.build_parser().parse_args(["cleanup"])
    assert cli.cmd_cleanup(args) == 0
    assert deleted == []  # --apply 없이는 미리보기
    assert json.loads(capsys.readouterr().out)["expired"] == len(ROWS)

    args = cli.build_parser().parse_args(["cleanup", "--apply", "--report", str(tmp_path / "cleanup.json")])
    assert cli.cmd_cleanup(args) == 0
    assert deleted == [[r["id"] for r in ROWS]]
    assert json.loads((tmp_path / "cleanup.json").read_text(encoding="utf-8"))["deleted"] == len(ROWS)
