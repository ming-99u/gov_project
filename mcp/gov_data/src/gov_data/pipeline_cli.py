"""키가 필요한 작업만 GitHub Actions 안에서 돌리는 CLI.

    uv run gov-data-pipeline collect --source all --max-details 40 --report collect.json
    uv run gov-data-pipeline source-refill --limit 10
    uv run gov-data-pipeline export-pending --limit 80 --budget-chars 300000 --out .queue/pending_refine.json
    uv run gov-data-pipeline apply-refined --in .queue/refined_ready.json --report apply.json
    uv run gov-data-pipeline cleanup --apply
    uv run gov-data-pipeline status

collect 는 **마감 정리(cleanup_expired)를 먼저** 돌린 뒤 수집한다 — 클로드 데스크톱 ①(12:00)의 첫 단계와
같은 순서다. 워크플로(`daily-collect.yml`)는 그대로 두고 같은 실행 안에서 같이 돌린다(`--no-cleanup` 으로 끌 수 있다).

**같은 날 두 번 수집하지 않는다** — 증분 모드(dry_run 포함)에서 sync_state.last_success 가 오늘(KST)인 출처는
건너뛴다(보고의 skipped_sources). 06:14 수동 실행 뒤 07:30 크론이 또 돌아 복지로 중앙부처 하루 한도(100회)를
두 번 쓰던 일을 막으려는 것이다(2026-12-06). 정말 한 번 더 받아야 하면 `--force` 를 준다.
워크플로 파일은 고칠 필요가 없다 — 가드는 코드(collect) 안에 있다.
마감 정리는 글을 지우지 않고 status='expired' 로 내리고(웹 비노출), 유예(기본 30일, `--grace-days`)가 지난 건만
영구 삭제한다 — 데스크톱 MCP 도 같은 `cleanup_expired` 를 쓴다.

실행 환경이 UTC 인 Actions 에서도 날짜 판정은 KST 로 한다 — 마감 정리 기준일이 데스크톱과 하루 어긋나지 않게.

export-pending 은 한 파일에 세 가지를 담는다 — 새 수집·원문 변경 items, 기존 공고의 해설 guides(없음·보강·
후기 재확인), 가이드·비교·계산기 법정 수치 curated. apply-refined 가 그 셋을 모두 검증하고
충돌방지(조건부 쓰기·content_hash·guide_hash·page_hash 비교)하여 DB 에 반영한다.
워크플로는 그대로 둔다 — 같은 서브커맨드 안에서 함께 돈다.
워크플로: `.github/workflows/daily-collect.yml`(수집·내보내기) · `apply-refined.yml`(반영).
설계·시크릿 목록: `docs/github-actions-pipeline.md`.

source-refill 은 원문 전문 리필이다(2026-12-08) — 전문 저장본(program_sources)이 없는 공개 글의 첨부를
`--limit` 건·`--budget` 초만큼만 내려받아 저장하고 멈춘다(상태는 DB 에 남아 다음 실행이 이어서 한다).
`--requeue N` 을 주면 전문이 채워진 글 N건을 재가공 대기로 되돌려(requeue_published(reason="full_source"))
같은 실행의 export-pending 이 대기열 맨 앞에 싣는다. export-pending 은 건수(`--limit`)와 원문 글자 수
(`--budget-chars`)로 묶음을 끊는다.

출력은 JSON 한 덩이이고, 키 값은 어떤 경로로도 찍지 않는다(건수·이름만).
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import datetime
from zoneinfo import ZoneInfo

from . import indexnow
from .core import exchange, pipeline

KST = ZoneInfo("Asia/Seoul")


def kst_today_iso() -> str:
    """KST 기준 오늘 (YYYY-MM-DD). Actions 러너(UTC)에서도 데스크톱과 같은 날을 보게 한다."""
    return datetime.now(KST).date().isoformat()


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
    summary = {
        "mode": report.get("mode"),
        "recruit": report.get("recruit"),
        "dry_run": report.get("dry_run"),
        "force": report.get("force"),
        "sources": sources,
        "totals": dict(total),
    }
    if report.get("skipped_sources"):
        # 오늘 이미 수집해 건너뛴 출처 — 로그만 보고 "수집했는데 0건"으로 오해하지 않게 따로 적는다
        summary["skipped_sources"] = report["skipped_sources"]
    if "cleanup" in report:
        summary["cleanup"] = report["cleanup"]
    return summary


def run_cleanup(dry_run: bool, grace_days: int | None = None) -> dict:
    """수집 전 마감 정리 — 데스크톱 ①(12:00)의 첫 단계와 같다.

    마감된 글은 지우지 않고 내린다(status='expired'). 영구 삭제는 2026-12-03 이후 하지 않는다
    (pipeline.PURGE_ENABLED=False — 마감 글도 상세 주소·해설을 계속 보여 준다).
    마감 정리가 실패해도 수집은 계속한다(정리는 부수 작업, 수집이 본 작업). 결과에 오류를 남긴다.
    """
    try:
        return pipeline.cleanup_expired(dry_run=dry_run, today_iso=kst_today_iso(), grace_days=grace_days)
    except Exception as e:  # noqa: BLE001 — 정리 실패로 수집을 멈추지 않는다
        return {"dry_run": dry_run, "as_of": kst_today_iso(), "error": f"{type(e).__name__}: {str(e)[:200]}"}


def cmd_collect(args) -> int:
    cleanup = None if args.no_cleanup else run_cleanup(dry_run=args.dry_run, grace_days=args.grace_days)
    report = pipeline.collect(
        source=args.source,
        since=args.since,
        until=args.until,
        recruit=args.recruit,
        dry_run=args.dry_run,
        max_details=args.max_details,
        force=args.force,
    )
    if cleanup is not None:
        report = {**report, "cleanup": cleanup}
    summary = _collect_summary(report)
    if args.report:
        exchange.write_json(args.report, report)
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    if cleanup is not None:
        if cleanup.get("error"):
            print(f"! 마감 정리 실패 (수집은 계속): {cleanup['error']}", file=sys.stderr)
        elif cleanup.get("expired") or cleanup.get("purged"):
            print(
                f"· 마감 정리: {cleanup.get('expired', 0)}건 내림(비노출) · "
                + (
                    "영구 삭제는 하고 있지 않습니다 (기본 보관)"
                    if cleanup.get("purge_hold")
                    else f"유예 {cleanup.get('grace_days', pipeline.SOFT_DELETE_GRACE_DAYS)}일 지난 {cleanup.get('purged', 0)}건 영구 삭제"
                ),
                file=sys.stderr,
            )
        if cleanup.get("deleted_at_skipped"):
            print(
                "· 마감 정리: deleted_at 컬럼이 없어 status 만 바꿨습니다 — migrations/023_soft_delete_expired.sql 실행 필요",
                file=sys.stderr,
            )
    failed = [s["source"] for s in summary["sources"] if s["ok"] is False]
    if failed:
        print(f"! 출처 실패: {', '.join(str(f) for f in failed)} (나머지는 계속 진행)", file=sys.stderr)
    for s in summary.get("skipped_sources") or []:
        print(
            f"= {s.get('source')} 는 오늘 이미 수집을 마쳤습니다({str(s.get('last_success'))[:16]}) — 건너뜁니다. "
            "정말로 한 번 더 받으려면 --force 로 실행하세요.",
            file=sys.stderr,
        )
    # 한 출처라도 실패했으면 0 이 아닌 값으로 끝낸다 — 예전에는 늘 0 이라 Actions 가 초록으로 보여 실패를 놓쳤다.
    # 워크플로는 이 단계에 continue-on-error 를 걸어 대기열은 그대로 내보내고, 마지막 "수집 실패 알림" 이 빨갛게 드러낸다.
    return 1 if failed else 0


def cmd_cleanup(args) -> int:
    result = pipeline.cleanup_expired(dry_run=not args.apply, today_iso=kst_today_iso(), grace_days=args.grace_days)
    if args.report:
        exchange.write_json(args.report, result)
    print(json.dumps(result, ensure_ascii=False, indent=1))
    if result.get("deleted_at_skipped"):
        print(
            "! deleted_at 컬럼이 없어 status 만 바꿨습니다 — migrations/023_soft_delete_expired.sql 실행 필요",
            file=sys.stderr,
        )
    return 0


def cmd_repair_regions(args) -> int:
    result = pipeline.repair_national_regions(dry_run=not args.apply)
    if args.report:
        exchange.write_json(args.report, result)
    print(json.dumps(result, ensure_ascii=False, indent=1))
    return 0


def cmd_export_pending(args) -> int:
    payload = exchange.build_pending(
        limit=args.limit,
        guides=args.guides,
        with_evidence=not args.no_evidence,
        include_rules=not args.no_rules,
        curated=args.curated,
        curated_days=args.curated_days,
        evidence_workers=args.evidence_workers,
        budget_chars=args.budget_chars,
        skip_unfit=not args.keep_unfit,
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


def cmd_source_refill(args) -> int:
    """원문 전문 리필 — ① 채우기, (--requeue 를 주면) ② AI 다시 쓰기 대상으로 올리기. 한 번에 예산만큼만."""
    result = pipeline.source_refill(args.limit, args.budget, args.dry_run)
    if args.requeue > 0 and not result.get("error"):
        result["requeue"] = pipeline.requeue_published(args.requeue, args.dry_run, "full_source")
    printed = {k: v for k, v in result.items() if k != "items"}
    if isinstance(printed.get("requeue"), dict):
        printed["requeue"] = {k: v for k, v in printed["requeue"].items() if k != "items"}
    print(json.dumps(printed, ensure_ascii=False, indent=1))
    if args.summary:
        requeue = result.get("requeue") or {}
        line = (
            f"- 원문 전문 리필: {result['error']} — 건너뜀\n"
            if result.get("error")
            else f"- 원문 전문 리필: 채움 {result.get('filled', 0)}건 · 못 읽은 파일이 있는 글 {len(result.get('failed') or [])}건"
            f" · 다시 받을 글 {len(result.get('retry') or [])}건"
            f" · 남은 글 {result.get('remaining', 0)}건 · AI 다시 쓰기 대기 {result.get('refill_pending', 0)}건"
            + (f" · 이번에 재가공 대기로 올림 {requeue.get('requeued', 0)}건" if requeue else "")
            + "\n"
        )
        with open(args.summary, "a", encoding="utf-8") as f:
            f.write("### 원문 전문 리필\n\n" + line)
    return 0  # 표가 없거나(036 전) 일부가 실패해도 수집·대기열은 계속한다


def cmd_apply_refined(args) -> int:
    payload = exchange.read_json(args.infile)
    if args.limit:
        payload = {**payload, "items": (payload.get("items") or [])[: args.limit]}
    result = exchange.apply_payload(payload, dry_run=args.dry_run)
    # 색인 알림 — 이번에 공개·갱신한 글 주소를 Bing·네이버 등에 바로 알린다(indexnow.py).
    # 키(web/public/<key>.txt)가 없거나 INDEXNOW_KEY="" 면 조용히 건너뛰고, 실패해도 반영 결과는 그대로 남긴다.
    if not args.no_indexnow:
        try:
            result["indexnow"] = indexnow.submit(result.get("published_paths") or [], dry_run=args.dry_run)
        except Exception as e:  # noqa: BLE001 — 색인 알림 실패로 반영을 되돌리지 않는다
            result["indexnow"] = {"sent": 0, "error": f"{type(e).__name__}: {str(e)[:160]}"}
    # 해설을 쓰면서 후기 게시판 글도 맞췄다. 글이 없거나 옛 기준인 공개 글을 조금씩 더 맞춘다(백필).
    # 032 를 아직 실행하지 않은 DB 면 error 만 남기고 넘어간다.
    if not args.no_summary_seed:
        try:
            result["community_summary_seed"] = pipeline.community_summary_seed(limit=args.summary_seed_limit)
        except Exception as e:  # noqa: BLE001 — 백필이 실패해도 반영 결과는 남긴다
            result["community_summary_seed"] = {"count": 0, "items": [], "error": str(e)[:200]}
    if args.report:
        exchange.write_json(args.report, result)
    if args.summary:
        with open(args.summary, "a", encoding="utf-8") as f:
            f.write(exchange.ready_summary_markdown(result))
    printed = {k: result[k] for k in ("counts", "published", "applied_at", "dry_run")}
    if "indexnow" in result:
        printed["indexnow"] = {
            k: v for k, v in result["indexnow"].items() if k != "sample"
        }  # 보낸 주소 예시는 보고서에만 (로그는 짧게)
    print(json.dumps(printed, ensure_ascii=False, indent=1))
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
    c.add_argument(
        "--force",
        action="store_true",
        help="오늘(KST) 이미 수집했어도 다시 받아 왔다 — 기본은 같은 날 두 번 수집하지 않고 건너뛴다",
    )
    c.add_argument(
        "--no-cleanup", action="store_true", help="수집 전 마감 정리를 건너뛴다 (기본은 데스크톱 ①처럼 먼저 정리)"
    )
    c.add_argument(
        "--grace-days",
        type=int,
        default=None,
        help=f"영구 삭제까지의 유예 일수 — 기본은 지우지 않습니다. 값을 주면 그 실행만 유예를 넘긴 글을 지웁니다 (기준 {pipeline.SOFT_DELETE_GRACE_DAYS}일)",
    )
    c.add_argument("--report", default=None, help="전체 보고서를 남길 파일")
    c.set_defaults(func=cmd_collect)

    e = sub.add_parser("export-pending", help="② 2차 가공 대기열 JSON 내보내기")
    e.add_argument(
        "--limit",
        type=int,
        default=exchange.DEFAULT_LIMIT,
        help=f"하루 분량 — 새 수집·원문 변경 건수 (기본 {exchange.DEFAULT_LIMIT})",
    )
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
    e.add_argument(
        "--evidence-workers",
        type=int,
        default=exchange.EVIDENCE_WORKERS,
        help=f"증거(후기·검색 수요)를 동시에 받는 건수 (기본 {exchange.EVIDENCE_WORKERS}, 1이면 순차)",
    )
    e.add_argument(
        "--budget-chars",
        type=int,
        default=pipeline.BUDGET_CHARS,
        help=f"한 파일에 싣는 원문 전문 글자 수 예산 — 넘으면 거기서 끊는다, 최소 1건 (기본 {pipeline.BUDGET_CHARS:,})",
    )
    e.add_argument("--no-rules", action="store_true", help="규칙 본문을 빼고 버전만")
    e.add_argument("--out", default=".queue/pending_refine.json")
    e.add_argument("--summary", default=None, help="$GITHUB_STEP_SUMMARY 같은 마크다운 요약 파일")
    e.add_argument(
        "--keep-unfit",
        action="store_true",
        help="시설 이용료 안내·원문 부실 건을 대기에서 내리지(stage=skipped) 않고 건너뛰기만 한다",
    )
    e.set_defaults(func=cmd_export_pending)

    f = sub.add_parser("source-refill", help="원문 전문 리필 — 공개 글의 첨부 전문을 조금씩 채운다 (예산만큼만)")
    f.add_argument("--limit", type=int, default=10, help="이번에 채울 최대 건수 (기본 10)")
    f.add_argument("--budget", type=float, default=240.0, help="내려받기에 쓸 시간(초) — 넘으면 멈춘다 (기본 240)")
    f.add_argument(
        "--requeue",
        type=int,
        default=0,
        help="전문이 채워진 공개 글을 이만큼 재가공 대기로 되돌린다 — AI 가 전문을 끝까지 읽고 다시 쓴다 (기본 0 = 안 함)",
    )
    f.add_argument("--dry-run", action="store_true", help="저장·내려받기 없이 대상만")
    f.add_argument("--summary", default=None, help="$GITHUB_STEP_SUMMARY 같은 마크다운 요약 파일")
    f.set_defaults(func=cmd_source_refill)

    a = sub.add_parser("apply-refined", help="③ 2차 가공 결과 반영 (건마다 다시 확인)")
    a.add_argument("--in", dest="infile", default=".queue/refined_ready.json")
    a.add_argument("--dry-run", action="store_true")
    a.add_argument("--limit", type=int, default=0, help="이번에 볼 최대 건수 (0=전부)")
    a.add_argument("--report", default=None)
    a.add_argument("--summary", default=None)
    a.add_argument(
        "--no-summary-seed",
        action="store_true",
        help="반영 뒤 후기 게시판 글 백필을 건너뛴다 (기본은 조금씩 맞춘다)",
    )
    a.add_argument(
        "--summary-seed-limit",
        type=int,
        default=20,
        help="이번에 맞출 후기 게시판 글 수 — 새 글 + 옛 기준 다시 쓰기 (기본 20)",
    )
    a.add_argument(
        "--no-indexnow",
        action="store_true",
        help="새 글 주소를 IndexNow(Bing·네이버 즉시 색인)로 알리지 않는다 — 기본은 알린다",
    )
    a.set_defaults(func=cmd_apply_refined)

    d = sub.add_parser(
        "cleanup", help="마감 정리 — 마감된 글을 내린다(비노출). 영구 삭제는 기본으로 하지 않는다 (기본 미리보기)"
    )
    d.add_argument("--apply", action="store_true", help="실제로 반영한다 (없으면 미리보기만)")
    d.add_argument(
        "--grace-days",
        type=int,
        default=None,
        help=f"영구 삭제까지의 유예 일수 — 기본은 지우지 않습니다. 값을 주면 그 실행만 지웁니다 (기준 {pipeline.SOFT_DELETE_GRACE_DAYS}일)",
    )
    d.add_argument("--report", default=None)
    d.set_defaults(func=cmd_cleanup)

    s = sub.add_parser("status", help="staging 단계별 건수")
    s.set_defaults(func=cmd_status)

    g = sub.add_parser("repair-regions", help="전국 제도의 지역 표기를 '전국' 으로 바로잡기 (기본 미리보기)")
    g.add_argument("--apply", action="store_true", help="실제로 반영한다 (없으면 미리보기만)")
    g.add_argument("--report", default=None)
    g.set_defaults(func=cmd_repair_regions)
    return p


def main() -> None:
    args = build_parser().parse_args()
    sys.exit(args.func(args))


if __name__ == "__main__":
    main()
