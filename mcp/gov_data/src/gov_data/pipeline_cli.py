"""키가 필요한 작업만 GitHub Actions 안에서 돌리는 CLI.

    uv run gov-data-pipeline collect --source all --max-details 40 --report collect.json
    uv run gov-data-pipeline export-pending --limit 20 --out .queue/pending_refine.json
    uv run gov-data-pipeline apply-refined --in .queue/refined_ready.json --report apply.json
    uv run gov-data-pipeline status

export-pending 은 한 파일에 세 가지를 담는다 — 새 수집·원문 변경 items, 기존 공고의 해설 guides(없음·보강·
후기 재확인), 가이드·비교·계산기 법정 수치 curated. apply-refined 가 그 셋을 모두 검증하고
충돌방지(조건부 쓰기·content_hash·guide_hash·page_hash 비교)하여 DB 에 반영한다.
워크플로는 그대로 둔다 — 같은 서브커맨드 안에서 함께 돈다.
워크플로: `.github/workflows/daily-collect.yml`(수집·내보내기) · `apply-refined.yml`(반영).
설계·시크릿 목록: `docs/github-actions-pipeline.md`.

출력은 JSON 한 덩이이고, 키 값은 어떤 경로로도 찍지 않는다(건수·이름만).
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter

from .core import exchange, pipeline


def _collect_summary(report: dict) -> dict:
    """collect() 결과는 샘플·건수가 많다 — 로그에는 출처별 건수만 남긴다."""
    total: Counter = Counter()
    sources = []
    for s in report.get("sources", []):
        counts = s.get("counts") or {}
        total.update(counts)
        sources.append(
            {
                "source": s.get("source"),
                "ok": s.get("ok"),
                "error": s.get("error"),
                "named": s.get("label"),
                "counts": counts,
                "api_calls": s.get("api_calls"),
                "remaining_today": s.get("remaining_today"),
            }
        )
    return {
        "mode": report.get("mode"),
        "recruit": report.get("recruit"),
        "dry_run": report.get("dry_run"),
        "sources": sources,
        "totals": dict(total),
    }


def cmd_collect(args) -> int:
    report = pipeline.collect(
        source=args.source,
        since=args.since,
        until=args.until,
        recruit=args.recruit,
        dry_run=args.dry_run,
        max_details=args.max_details,
    )
    summary = _collect_summary(report)
    if args.report:
        exchange.write_json(args.report, report)
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    failed = [s["source"] for s in summary["sources"] if s["ok"] is False]
    if failed:
        print(f"! 출처 실패: {', '.join(str(f) for f in failed)} (나머지는 계속 진행)", file=sys.stderr)
    return 0


def cmd_export_pending(args) -> int:
    payload = exchange.build_pending(
        limit=args.limit,
        guides=args.guides,
        with_evidence=not args.no_evidence,
        include_rules=not args.no_rules,
        curated=args.curated,
        curated_days=args.curated_days,
    )
    path = exchange.write_json(args.out, payload)
    summary = exchange.pending_summary_markdown(payload)
    if args.summary:
        with open(args.summary, "a", encoding="utf-8") as f:
            f.write(summary)
    printed = {"out": str(path), **payload["counts"], "generated_at": payload["generated_at"]}
    if payload.get("curated_error"):
        printed["curated_error"] = payload["curated_error"]
    print(json.dumps(printed, ensure_ascii=False, indent=1))
    return 0


def cmd_apply_refined(args) -> int:
    payload = exchange.read_json(args.infile)
    if args.limit:
        payload = {**payload, "items": (payload.get("items") or [])[: args.limit]}
    result = exchange.apply_payload(payload, dry_run=args.dry_run)
    if args.report:
        exchange.write_json(args.report, result)
    if args.summary:
        with open(args.summary, "a", encoding="utf-8") as f:
            f.write(exchange.ready_summary_markdown(result))
    print(
        json.dumps(
            {k: result[k] for k in ("counts", "published", "applied_at", "dry_run")}, ensure_ascii=False, indent=1
        )
    )
    return 0


def cmd_status(_args) -> int:
    status = pipeline.staging_status()
    print(json.dumps(status, ensure_ascii=False, indent=1))
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="gov-data-pipeline", description="gov-data 키 보유 작업 CLI (GitHub Actions)")
    sub = p.add_subparsers(dest="command", required=True)

    c = sub.add_parser("collect", help="① 수집 + 1차 가공 → staging")
    c.add_argument("--source", default="all", help="all 또는 출처명(쉼표 구분)")
    c.add_argument("--since", default=None, help="YYYY-MM-DD (비우면 증분)")
    c.add_argument("--until", default=None)
    c.add_argument("--recruit", default="open", choices=["open", "dated", "open_upcoming", "all"])
    c.add_argument(
        "--max-details", type=int, default=40, help="출처별 상세조회 상한 — 남은 하루 한도를 피클용으로 나눈다"
    )
    c.add_argument("--dry-run", action="store_true")
    c.add_argument("--report", default=None, help="전체 보고서를 남길 파일")
    c.set_defaults(func=cmd_collect)

    e = sub.add_parser("export-pending", help="② 2차 가공 대기열 JSON 내보내기")
    e.add_argument("--limit", type=int, default=20)
    e.add_argument("--guides", type=int, default=3, help="해설 대상 건수 (0 이면 해설 없이)")
    e.add_argument(
        "--curated",
        type=int,
        default=2,
        help="가이드·비교·계산기 법정 수치(curated_pages) 점검 대상 건수 (0 이면 내보내지 않음)",
    )
    e.add_argument(
        "--curated-days",
        type=int,
        default=pipeline.CURATED_STALE_DAYS,
        help="확인일이 이보다 오래된 큐레이션 페이지를 점검 대상으로",
    )
    e.add_argument("--no-evidence", action="store_true", help="후기 후보·블로그 수집을 건너뛴다 (네이버 키 없이)")
    e.add_argument("--no-rules", action="store_true", help="규칙 본문을 빼고 버전만")
    e.add_argument("--out", default=".queue/pending_refine.json")
    e.add_argument("--summary", default=None, help="$GITHUB_STEP_SUMMARY 같은 마크다운 요약 파일")
    e.set_defaults(func=cmd_export_pending)

    a = sub.add_parser("apply-refined", help="③ 2차 가공 결과 반영 (건마다 다시 확인)")
    a.add_argument("--in", dest="infile", default=".queue/refined_ready.json")
    a.add_argument("--dry-run", action="store_true")
    a.add_argument("--limit", type=int, default=0, help="이번에 볼 최대 건수 (0=전부)")
    a.add_argument("--report", default=None)
    a.add_argument("--summary", default=None)
    a.set_defaults(func=cmd_apply_refined)

    s = sub.add_parser("status", help="staging 단계별 건수")
    s.set_defaults(func=cmd_status)
    return p


def main() -> None:
    args = build_parser().parse_args()
    sys.exit(args.func(args))


if __name__ == "__main__":
    main()
