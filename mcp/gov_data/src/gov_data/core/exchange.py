"""2차 가공 대기열 — GitHub Actions(키 보유)와 피클(키 없음) 사이의 JSON 교환.

키는 GitHub Actions Secrets 에만 있고, 피클은 DB 에 직접 붙지 않는다. 둘이 만나는 곳은 파일 두 개뿐이다.

    Stage 1  export-pending   (Actions · 05:30 KST)
        수집·1차 가공 후 아직 2차 가공 전인 staging(normalized) 건과, 해설이 없거나 보강이 필요한(함정·기준 변경·
        자기진단·서류 칸이 빈) 공개 글, 가이드·비교·계산기 수치 중 오래된 페이지를 pipeline/queue/pending_refine.json
        으로 내보낸다. 후기 후보(규칙 9항)와 수요 값도 여기 담는다 — 피클은 네이버 키가 없으므로 읽을 글을 미리 받아 두어야 한다.

    Stage 2  피클
        규칙(payload.rules)대로 쓰고 pipeline/queue/refined_ready.json 을 커밋한다. 해설은 guides[], 가이드·비교·계산기
        수치는 curated[] 에 고칠 칸만 담는다.

    Stage 3  apply-refined   (Actions · refined_ready.json 이 올라오면)
        반영 직전에 DB 를 다시 확인해 **아직 normalized 이고 content_hash 가 그대로인 건만** 쓴다.
        해설은 guide_hash 가, 큐레이션 페이지는 page_hash 가 같을 때만 쓴다(그사이 누가 먼저 고쳤으면 건너뛴다).
        확인과 쓰기를 한 요청(PATCH 의 filter)으로 합쳐, 클로드 데스크톱이 그 사이에 가져간 건을
        덮어쓸 수 없다. 이미 다른 곳이 처리했으면 조용히 skip 하고 보고에 이유만 남긴다.

수집·1차 가공은 `source + source_id` upsert 라 같은 건을 두 번 수집해도 중복이 생기지 않고,
2차 가공도 위 조건부 쓰기 때문에 몇 번 돌아도 결과가 같다(idempotent).
"""

from __future__ import annotations

import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime
from pathlib import Path
from urllib.parse import quote

from . import config, pipeline, priority, reviews, store
from . import normalize as n

# @2 (2026-12-08): 첨부 본문이 attachment_text(20,000자에서 자름) 대신 source_info·source_parts(전문을 조각으로)로 온다
PENDING_SCHEMA = "gov-data/refine-queue@2"
READY_SCHEMA = "gov-data/refined-ready@1"
QUEUE_FILES = ("pending_refine.json", "refined_ready.json")

# 기본 대기열 크기(새 수집·원문 변경 건수). 2026-11-24 20건·5분 24초 실행을 기준으로 정했다.
#   · 건당 증거 수집(네이버 검색 3회 + 글 열기 약 16회)이 약 12.5초 — 30건이면 순차로 6분이 넘는다.
#   · 그래서 증거 수집을 건 단위로 나눠(EVIDENCE_WORKERS) 동시에 받는다 → 80건도 약 6분.
#   · 워크플로 타임아웃(40분)에 수집·의존성까지 넣고도 7배 여유가 남는다.
DEFAULT_LIMIT = 80
# 한 번에 증거(검색·글 열기)를 받는 건수 — 네이버 API 하루 25,000회 한도와 블로그 서버 부담을 같이 본다
EVIDENCE_WORKERS = 4
# 내보내기 한 번이 첨부 전문을 새로 내려받는 데 쓰는 예산 — MCP 호출(20개·45초)보다 넉넉하다(워크플로 타임아웃 40분 안).
# 넘으면 그 글은 이번 대기열에서 빼고 다음 실행이 이어서 읽는다. 한 번 저장된 전문은 다시 받지 않는다.
EXPORT_ATTACH_FILES = 200
EXPORT_ATTACH_SECONDS = 300.0

# 조회수가 확인된 건(정부24)에 대기열의 이 만큼을 먼저 배정한다 — 소규모 공고가 80칸을 다 차지하지 않게
DEMAND_LANE_SHARE = 0.5
# 이 조회수 이상이면 '수요 있는 건'으로 본다 (정부24 소규모 지자체 공고는 대개 0~수백)
DEMAND_LANE_MIN_VIEWS = 500

# 대기열 행을 고를 때 쓰는 칸 — content_hash 는 '어느 원문을 고쳤는지' 를 잇는 동시성 토큰이고,
# item_date·collected_at 은 순서(최신도) 계산에 쓴다.
_QUEUE_SELECT = "source,source_id,normalized,prev_normalized,refined,content_hash,recruit_status,item_date,collected_at"
# 한 번에 몇 배를 훑어 그 안에서 순서를 매기나 — 넓게 보면 조회수 높은 조금 오래된 공고까지 후보가 된다
PRIORITY_SCAN_FACTOR = 4


def _now_utc() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def fingerprint(obj) -> str | None:
    """JSON 값의 지문 — 비어 있으면 None. guide 처럼 '그새 바뀌었나' 를 보는 값에 쓴다."""
    if obj in (None, {}, []):
        return None
    return n.content_hash(obj)


# ── 큐레이션 페이지(curated_pages) 지문 ─────────────────────────────
# guide_hash 와 같은 역할(그사이 누가 고쳤나)이다. updated_at 은 넣지 않는다 — 확인일만 올린
# 변경(검증)까지 충돌로 보면 매번 skip 되어 확인일 갱신이 영영 반영되지 않는다.
_CURATED_HASH_FIELDS = (
    "title",
    "short",
    "description",
    "keywords",
    "payload",
    "linked_program_slugs",
    "category_tags",
    "source_urls",
    "status",
)


def page_fingerprint(row: dict | None) -> str | None:
    """큐레이션 페이지 내용 지문(없는 페이지면 None) — 대기열에 실어 보낸 그 본문인지 반영 전에 비교한다."""
    if not row:
        return None
    return fingerprint({k: row.get(k) for k in _CURATED_HASH_FIELDS if row.get(k) not in (None, "", [], {})})


# ── Stage 1: 내보내기 ───────────────────────────────────────────
def deadline_passed(norm: dict, today: date | None = None) -> bool:
    """신청이 이미 끝난 원문인가 — '상시'(마감 없음)와 종료일을 못 읽은 건은 False.

    마감 정리(cleanup_expired)는 **공개 글**만 보므로, 대기 단계에서는 이 판정이 따로 필요하다.
    (2026-11-24 K-Startup 12건: 11-09~11-20 마감인데 recruit_status 가 open 인 채로 대기열에 나왔다)
    """
    if (norm.get("recruit_status") or "") == "always":
        return False
    end = n.ymd(norm.get("application_end"))
    return bool(end and end < (today or n.today()))


def _refine_items(
    limit: int,
    today: date | None = None,
    budget_chars: int = pipeline.BUDGET_CHARS,
    report: dict | None = None,
    unfit_out: list[tuple[dict, str]] | None = None,
) -> tuple[list[dict], int, list[str], int]:
    """2차 가공 대기(normalized) — 공개 글의 원문이 바뀐 건(update_of)이 먼저, 그 다음 새 건.

    각 묶음 안의 순서는 **최근 등록·수정 공고 먼저 + 수요(조회수) 높은 것 먼저**다(core/priority.py).
    예전처럼 collected_at 오름차순(먼저 수집된 것부터)으로 뽑으면 몇 달 전 백로그가 하루 분량을 다 먹고,
    새로 올라온 공고는 큐 뒤로 밀린다. 순서·모양은 MCP `staging_next` 와 같게 맞춘다(같은 대기열을 두 곳에서 쓴다).

    신청이 끝난 건·시설 이용료 감면 안내·**원문 부실 건**은 대기열에 싣지 않는다(가공해도 공개되지 않는다).
    걸러내도 limit 을 채우도록 몇 배를 넉넉히 본다(걸러진 건은 수집의 _expire_pending 이 대기에서 내린다).

    2026-12-04: 두 가지를 바꿨다.
      ① 원문 부실(대상·지원 내용·신청 방법 중 둘 이상이 극단적으로 짧음) 건을 **뽑기 전에** 뺀다.
         12-04 대기열 80건 중 22건이 부실이라 그 자리를 다른 건이 못 채웠다(발행 상한 30건에 4건 모자람).
      ② 조회수(정부24 views)가 확인된 '수요 있는 건'에 대기열의 절반(DEMAND_LANE_SHARE)을 먼저 배정한다.
         소규모 gov24 공고(조회수 0)가 80칸을 다 차지하면 검색 유입이 붙는 글을 못 만든다.
         블로그 검색량(blog_posts)은 네이버 키가 필요한 값이라 **뽑을 때는 못 본다** — 대기열에 실은 뒤
         evidence 로 확인하고, 수요가 모자라면 2차 가공에서 스킵한다(규칙 8항).

    2026-12-08: 첨부 본문을 자르지 않고 전문(source_parts)으로 싣는다 — 그래서 묶음은 건수(limit)와 함께
      원문 글자 수 예산(budget_chars)으로도 끊는다(최소 1건). 남은 건은 대기에 그대로 남아 다음 내보내기에 나온다.

    돌려주는 값: (items, 마감 지난 건수, 시설 안내로 뺀 이름, 원문 부실로 뺀 건수).
    report 를 넘기면 source_chars(실은 원문 글자 수)·source_deferred(첨부를 다 못 읽어 미룬 건수)를 적는다.
    """
    scan = max(limit * PRIORITY_SCAN_FACTOR, limit + 20)
    # 첨부 다운로드 예산은 대기열 한 번 단위다
    pipeline._reset_attachment_budget(EXPORT_ATTACH_FILES, EXPORT_ATTACH_SECONDS)  # noqa: SLF001
    changed = priority.sort(
        store.staging_select(
            "normalized",
            None,
            limit=scan,
            select=_QUEUE_SELECT,
            order="item_date.desc.nullslast,collected_at.desc",
            extra={"prev_normalized": "not.is.null"},
        ),
        today,
    )
    picked: list[dict] = []
    taken: set[int] = set()  # id() — 같은 행을 두 번 넣지 않는다 (딕셔너리 값 비교는 느리고 부정확하다)
    expired = 0
    thin = 0
    notices: list[str] = []
    # 글로 만들 수 없어 뺀 행과 사유 — unfit_out 으로 넘기면 build_pending 이 대기에서 내린다
    unfit: list[tuple[dict, str]] = []
    # 수요 우선 배정 칸 — 조회수가 확인된 건에 먼저 준다(그것도 우선순위 순)
    demand_slots = max(1, round(limit * DEMAND_LANE_SHARE)) if limit > 1 else limit

    def take(r: dict) -> bool:
        """한 건을 넣을 수 있으면 넣고 True. 빼는 건은 이유별로 세고, 시설 안내·원문 부실 건은 unfit 에 모은다."""
        nonlocal expired, thin
        norm = r.get("normalized") or {}
        if deadline_passed(norm, today):
            expired += 1
            return False
        # 체육시설·주차장·문화시설 이용료 감면율만 적은 공고 — 글을 쓸 내용이 없다.
        # collect 가 새로 보는 건은 skipped 로 내리지만, 이미 normalized 인 건은 여기서 빼야 80칸을 안 쓴다.
        if n.is_facility_notice(norm):
            if len(notices) < 20:
                notices.append(norm.get("name") or r["source_id"])
            unfit.append((r, n.FACILITY_NOTICE_REASON))
            return False
        # 원문 부실 — 대상·지원 내용·신청 방법이 비어 있는 수준이면 글로 만들 수 없다.
        # build_pending 이 이 원문 지문(content_hash)에 대해서만 stage='skipped' 로 내린다 — 출처가 원문을
        # 채우면 지문이 바뀌어 collect 가 다시 normalized 로 올린다(2026-12-13, 아래 skip_unfit 참고).
        if n.is_thin_notice(norm):
            thin += 1
            unfit.append((r, n.THIN_NOTICE_REASON))
            return False
        picked.append(r)
        taken.add(id(r))
        return True

    def pick(rows: list[dict]) -> None:
        """순서를 지키며 limit 을 채운다 — 먼저 수요 있는 건으로 절반을, 그다음 우선순위 순으로 전부."""
        if len(picked) < demand_slots:
            for r in rows:
                if len(picked) >= min(demand_slots, limit):
                    break
                if id(r) in taken:
                    continue
                if priority.views_of(r.get("normalized") or {}) < DEMAND_LANE_MIN_VIEWS:
                    continue
                take(r)
        for r in rows:
            if len(picked) >= limit:
                return
            if id(r) in taken:
                continue
            take(r)

    pick(changed)
    if len(picked) < limit:  # 원문이 바뀐 건만으로 못 채우면 새 건을 보태다
        pick(
            priority.sort(
                store.staging_select(
                    "normalized",
                    None,
                    limit=scan,
                    select=_QUEUE_SELECT,
                    order="item_date.desc.nullslast,collected_at.desc",
                    extra={"prev_normalized": "is.null"},
                ),
                today,
            )
        )
    picked_changed = [r for r in picked if r.get("prev_normalized")]
    # 이어 쓸 기준은 지금 사이트에 실린 글(programs)이다 — staging.refined 는 재수집이 비운다
    live: dict[tuple[str, str], dict] = {}
    by_src: dict[str, list[str]] = {}
    for r in picked_changed:
        by_src.setdefault(r["source"], []).append(r["source_id"])
    for src, ids in by_src.items():
        for sid, row in store.programs_live(src, ids).items():
            live[(src, sid)] = {("title" if k == "name" else k): v for k, v in row.items() if k != "source_id"}
    known = pipeline._sources_known([(r["source"], r["source_id"]) for r in picked])  # noqa: SLF001
    budget = pipeline._SourceBudget(budget_chars)  # noqa: SLF001
    deferred = 0
    items: list[dict] = []
    for r in picked:
        norm = r.get("normalized") or {}
        key = (r["source"], r["source_id"])
        # 수집 뒤 규칙이 바뀐 통합특별시(전남광주) 글은 대기열로 내보낼 때 최신 규칙으로 다시 읽는다 (2027-01-02)
        region, district = n.region_for_normalized(norm) or (norm.get("region") or "", norm.get("district") or "")
        original = pipeline._item_for_refine(norm)  # noqa: SLF001 — 같은 패키지, MCP 와 모양을 맞춘다
        if (region, district) != (norm.get("region") or "", norm.get("district") or ""):
            original = {**original, "region": region, "district": district}
        item = {
            "source": r["source"],
            "source_id": r["source_id"],
            "content_hash": r.get("content_hash"),
            "name": norm.get("name"),
            "category": norm.get("category"),
            "region": f"{region} {district}".strip(),
            "recruit_status": r.get("recruit_status"),
            "deadline": norm.get("deadline_text"),
            "url": norm.get("url"),
            "views": (norm.get("extra") or {}).get("views"),
            # 왜 이 순서로 나왔는지 — 점수·등록일·조회수(피클이 '먼저 볼 건'을 판단할 때 참고)
            "priority": priority.reason(r, today),
            "original": original,
        }
        if r.get("prev_normalized"):
            item["update_of"] = {
                # rules(규칙이 바뀜)·full_source(전문을 끝까지 읽고 다시 씀) — requeue_published 가 남긴 표시. 없으면 원문이 바뀐 것
                "reason": (r["prev_normalized"] or {}).get("_requeue") or "source",
                "changes": pipeline.diff_normalized(r["prev_normalized"], norm),
                "previous_refined": live.get(key) or r.get("refined"),
            }
        # 서식·원문 전문도 MCP 와 같은 모양 — 같은 저장본(program_sources)에서 같은 조각·같은 확인표가 나온다
        if not pipeline._with_source(*key, norm, item, known.get(key)):  # noqa: SLF001
            deferred += 1
            continue
        if not budget.take(item):
            break
        items.append(item)
    if report is not None:
        report.update({"source_chars": budget.used, "source_deferred": deferred})
    if unfit_out is not None:
        unfit_out.extend(unfit)
    return items, expired, notices, thin


def skip_unfit_rows(unfit: list[tuple[dict, str]]) -> dict:
    """시설 이용료 안내·원문 부실이라 뺀 대기 건을 `stage='skipped'` 로 내린다 (2026-12-13).

    왜: 뽑을 때 건너뛰기만 하면 같은 건이 최신순 훑기 창(limit × PRIORITY_SCAN_FACTOR)의 앞자리를 계속
    차지한다. 12-06 에 207건이던 부실 건이 12-12 에 451건이 되면서 하루 내보내기가 80건 → 20건으로 줄었다.

    store.staging_skip 은 **지금 원문 지문(content_hash)이 같고 아직 normalized 일 때만** 내린다 —
    출처가 원문을 고치면 지문이 바뀌어 다음 collect 가 다시 normalized 로 올린다. 판정 규칙이 바뀌어
    되돌려야 하면 `staging_unskip`(skipped_reason 으로 골라서) 을 쓴다.
    한 건이 실패해도 대기열 내보내기는 계속한다.
    """
    marked = errors = 0
    for row, reason in unfit:
        h = row.get("content_hash")
        if not h:
            continue
        try:
            marked += 1 if store.staging_skip(row["source"], row["source_id"], h, reason=reason) else 0
        except Exception:  # noqa: BLE001 — 스킵 기록 실패로 대기열 내보내기를 실패로 만들지 않는다
            errors += 1
    return {"marked": marked, "errors": errors}


def _attach_site_reviews(items: list[dict]) -> None:
    """가이드 대기열 항목에 사이트 회원 후기를 붙인다 — 이미 실린 건(community_reviews 이유)은 건드리지 않는다.

    네이버 후기(evidence)만 받은 피클이 회원 후기를 모른 채 옛 후기로 해설을 고치는 일을 막는다.
    표가 없거나(025 전) 실패하면 아무것도 붙지 않고 대기열은 그대로 나간다.
    """
    need = [str(it["program_id"]) for it in items if it.get("program_id") and not it.get("site_reviews")]
    if not need:
        return
    got = pipeline.community_reviews_by_program(need)
    for it in items:
        revs = got.get(str(it.get("program_id") or ""))
        if revs and not it.get("site_reviews"):
            it["site_reviews"] = revs


# 해설 대기열 항목에 함께 싣는 칸 — 같은 글이 여러 이유로 걸리면 먼저 온 항목에 없는 것만 채운다
_GUIDE_EXTRAS = (
    "missing_details",
    "site_reviews",
    "community_reviews",
    "reviews_recollect",
    "forms",
    "source_info",
    "source_parts",
    "attachment_warnings",
)


def _guide_items(limit: int, report: dict | None = None, budget_chars: int = pipeline.BUDGET_CHARS) -> list[dict]:
    """기존 공고의 해설 — 네 가지 이유로 내보낸다.

    community_reviews(회원 후기가 새로 쌓임·바뀜) · missing_guide(해설 없음) · detail_missing(해설은 있지만
    함정·기준 변경·자기진단·서류 칸이 빔 — 보강) · stale_reviews(후기를 찾아본 지 오래됨).
    guide 가 함께 실리므로 피클은 받은 guide 에 바꿀 칸만 고쳐 guide_patch 로 돌려주면 된다.
    같은 글이 여러 이유로 걸리면 reasons 에 이유만 덧붙여 한 번만 일한다.

    회원 후기(community_reviews)가 먼저다 — 사이트에 쌓인 경험이 네이버에서 처음 찾은 것보다 최신이라,
    한 번의 대기열(기본 3건)에서도 그 글이 먼저 반영된다.
    """
    if limit <= 0:
        return []
    out: list[dict] = []
    seen: dict[str, dict] = {}
    community = pipeline.community_review_next(limit)
    if report is not None and community.get("error"):
        # 표가 없거나 읽기 실패 — 사람이 마이그레이션을 볼 수 있게 payload 에 남긴다
        report["community_reviews_error"] = community["error"]
    for bucket, reason in (
        (community, "community_reviews"),
        (pipeline.guide_next(limit), "missing_guide"),
        (pipeline.guide_detail_next(limit), "detail_missing"),
        (pipeline.guide_next(limit, refresh=True), "stale_reviews"),
    ):
        for it in bucket.get("items") or []:
            pid = it.get("id")
            if not pid:
                continue
            if pid in seen:
                if reason not in seen[pid]["reasons"]:
                    seen[pid]["reasons"].append(reason)
                # 다른 이유로 먼저 걸렸어도 그사이 쌓인 회원 후기·원문 전문은 함께 실어 보낸다
                for extra in _GUIDE_EXTRAS:
                    if it.get(extra) and not seen[pid].get(extra):
                        seen[pid][extra] = it[extra]
                continue
            entry = {
                "program_id": pid,
                "name": it.get("name"),
                "reason": reason,
                "reasons": [reason],
                "region": it.get("region"),
                "district": it.get("district"),
                "guide": it.get("guide"),
                "guide_hash": fingerprint(it.get("guide")),
                "refined": it.get("refined"),
                "original": it.get("original"),
            }
            for extra in _GUIDE_EXTRAS:
                if it.get(extra):
                    entry[extra] = it[extra]
            seen[pid] = entry
            out.append(entry)
    # 원문 글자 수 예산 — 실제로 본문이 실린 조각만 센다(후기 재확인 항목은 조각 번호만 온다). 최소 1건은 담는다
    used = 0
    for i, entry in enumerate(out):
        chars = sum(len(p.get("text") or "") for p in entry.get("source_parts") or [])
        if i and used + chars > budget_chars:
            del out[i:]
            break
        used += chars
    # 어느 이유로 나온 글이든 회원 후기가 있으면 함께 실어 보낸다 — 네이버 후기만 보고 옛 경험으로 고치지 않게
    _attach_site_reviews(out)
    return out


def _curated_items(limit: int, days: int = pipeline.CURATED_STALE_DAYS) -> list[dict]:
    """점검이 필요한 curated_pages — 상황별 가이드·제도 비교·계산기 법정 수치.

    확인일이 오래된 페이지와 걸어 둔 사업이 사라졌거나 모두 마감된 페이지를, 지금 DB 본문(payload 포함)과 함께
    내보낸다. 피클은 DB 에 붙지 않으므로 지금 화면의 값을 받아야 고칠 수 있다. page_hash 는 그 본문의 지문이다.
    """
    if limit <= 0:
        return []
    stale = pipeline.curated_stale(days=days, limit=limit)
    items: list[dict] = []
    for s in stale.get("items") or []:
        kind, slug = s.get("kind"), s.get("slug")
        if not kind or not slug:
            continue
        row = store.curated_get(str(kind), str(slug))
        if not row:  # 그사이 지워졌다 — 대기열에 싣지 않는다
            continue
        reasons = [str(x) for x in (s.get("reasons") or [])]
        item: dict = {
            "kind": row["kind"],
            "slug": row["slug"],
            "title": row.get("title"),
            "reason": reasons[0] if reasons else None,
            "reasons": reasons,
            "days_since": s.get("days_since"),
            "page_hash": page_fingerprint(row),
            "page": {k: row.get(k) for k in _CURATED_HASH_FIELDS},
        }
        linked = [str(x) for x in (row.get("linked_program_slugs") or [])]
        if linked:
            live = store.programs_by_slugs(linked)
            item["linked_programs"] = [
                {
                    "slug": x,
                    "found": x in live,
                    "name": (live.get(x) or {}).get("name"),
                    "status": (live.get(x) or {}).get("status"),
                    "application_end": (live.get(x) or {}).get("application_end"),
                }
                for x in linked
            ]
        if s.get("category_programs"):
            item["category_programs"] = s["category_programs"]
        items.append(item)
    return items


def _evidence(item: dict) -> dict:
    """후기 후보·수요 — 피클이 읽을 글을 미리 받아 둔다. 키가 없거나 실패하면 비워 두고 계속한다.

    대기열 파일은 매일 커밋되므로 본문은 2,000자·후보 3건으로 줄인다 (규칙 9항도 최대 3개만 쓴다).
    """
    out: dict = {}
    name = item.get("name")
    if not name:
        return out
    try:
        # 지금 해설에 실린 후기의 원문도 다시 열어 준다 — 옛 기준 후기를 원문에 맞춰 다시 쓰게 (규칙 9항 재수집)
        current = (item.get("guide") or {}).get("reviews") if isinstance(item.get("guide"), dict) else None
        urls = [str(r["url"]) for r in (current or []) if isinstance(r, dict) and r.get("url")]
        found = reviews.reviews_search(name, item.get("region") or None, limit=3, max_chars=2000, urls=urls)
        out["reviews"] = {
            "queries": found.get("queries"),
            "searched": found.get("searched"),
            "candidates": found.get("candidates"),
            "existing": found.get("existing"),
            "excluded": found.get("excluded"),
            "how_to_use": found.get("how_to_use"),
        }
    except Exception as e:  # noqa: BLE001 — 후기 없이도 가공은 진행한다
        out["reviews"] = {"error": str(e)[:200]}
    try:
        out["blog_posts"] = reviews.blog_total(name)
    except Exception:  # noqa: BLE001
        out["blog_posts"] = None
    return out


def attach_evidence(items: list[dict], workers: int = EVIDENCE_WORKERS) -> None:
    """증거(후기 후보·검색 수요)를 건 단위로 **나누어** 받는다.

    건당 3번의 검색과 글 열기를 순차로 하면 20건에 5분이 넘게 걸렸다(2026-11-24). 건끼리는 서로를
    기다릴 이유가 없어 동시에 받는다 — 한 건 안의 순서는 그대로다(검색 → 중복 제거 → 글 열기 → 거르기).
    한 건이 실패해도(_evidence 가 안에서 잡는다) 나머지는 그대로 간다.
    """
    if not items:
        return
    workers = max(1, min(workers, len(items)))
    if workers == 1:
        for it in items:
            it["evidence"] = _evidence(it)
        return
    with ThreadPoolExecutor(max_workers=workers) as pool:
        results = list(pool.map(_evidence, items))  # map 은 입력 순서대로 돌려준다
    for it, ev in zip(items, results, strict=True):
        it["evidence"] = ev


def build_pending(
    limit: int = DEFAULT_LIMIT,
    guides: int = 3,
    with_evidence: bool = True,
    include_rules: bool = True,
    curated: int = 2,
    curated_days: int = pipeline.CURATED_STALE_DAYS,
    evidence_workers: int = EVIDENCE_WORKERS,
    budget_chars: int = pipeline.BUDGET_CHARS,
    skip_unfit: bool = True,
) -> dict:
    """Stage 1 이 커밋할 대기열. DB 에 쓰는 것은 두 가지뿐이다 — 원문 전문 저장본(program_sources)이 없는 글의
    첨부를 받아 저장하는 것, 그리고 skip_unfit(기본 켜짐)일 때 시설 이용료 안내·원문 부실 건을
    stage='skipped' 로 내리는 것(skip_unfit_rows). 나머지는 읽기만 한다.

    budget_chars: 한 파일에 싣는 원문 전문 글자 수 예산 — items 와 guides 에 각각 적용한다(각 최소 1건).

    items(새 수집·원문이 바뀜) · guides(해설 없음·보강·후기 재확인) · curated(가이드·비교·계산기 수치 점검)를
    한 파일에 담는다 — 워크플로를 고치지 않고 같은 실행 안에서 다 나가게 하려고(설계: docs/github-actions-pipeline.md).
    """
    source_report: dict = {}
    unfit: list[tuple[dict, str]] = []
    items, expired_skipped, notices_skipped, thin_skipped = _refine_items(
        max(1, limit), budget_chars=budget_chars, report=source_report, unfit_out=unfit
    )
    unfit_result = skip_unfit_rows(unfit) if skip_unfit else {"marked": 0, "errors": 0}
    guide_report: dict = {}
    guide_items = _guide_items(max(0, guides), guide_report, budget_chars)
    curated_items: list[dict] = []
    curated_error: str | None = None
    try:
        curated_items = _curated_items(max(0, curated), curated_days)
    except Exception as e:  # noqa: BLE001 — curated_pages 표가 없는 DB(020 전)여도 수집·가공 대기열은 내보낸다
        curated_error = f"curated_pages 를 읽지 못해 이번에는 건너뜀 — {str(e)[:200]} (020·021 마이그레이션 확인)"
    pending_normalized = store.staging_count("normalized")
    if pending_normalized is None:  # count=exact 를 못 쓰는 환경 — 예전처럼 1,000 까지만 센다
        pending_normalized = len(store.staging_select("normalized", None, limit=1000, select="source_id"))
    if with_evidence:
        attach_evidence(items + guide_items, evidence_workers)
    payload: dict = {
        "schema": PENDING_SCHEMA,
        "generated_at": _now_utc(),
        "db": config.db_target(),
        "counts": {
            "exported": len(items),
            "updates": sum(1 for it in items if it.get("update_of")),
            "guides": len(guide_items),
            # 회원 후기가 새로 쌓여 해설을 다시 쓰는 글 — 선순환 대기열
            "community_reviews": sum(1 for it in guide_items if "community_reviews" in (it.get("reasons") or [])),
            "curated": len(curated_items),
            # 마감이 지나 대기열에서 뺀 건수 — 수집의 _expire_pending 이 다음 실행에서 대기에서 내린다
            "expired_skipped": expired_skipped,
            # 시설 이용료 감면 안내라 대기열에서 뺀 건수 — 대기열 자리는 다음 순서의 실제 사업이 채운다
            "facility_notices_skipped": len(notices_skipped),
            # 원문 부실(대상·지원 내용·신청 방법이 비어 있는 수준)이라 대기열에서 뺀 건수
            "thin_skipped": thin_skipped,
            # 위 두 종류(시설 안내·원문 부실) 중 이번에 stage='skipped' 로 내린 건수 — 원문이 바뀌면 다시 올라온다
            "unfit_marked_skipped": unfit_result["marked"],
            "unfit_skip_errors": unfit_result["errors"],
            # 조회수(정부24)가 확인된 '수요 있는 건' — 이 건들에 대기열의 절반을 먼저 배정했다
            "demand_lane": sum(1 for it in items if (it.get("views") or 0) >= DEMAND_LANE_MIN_VIEWS),
            "pending_normalized": pending_normalized,
            # 이번 파일의 items 에 실은 원문 전문 글자 수 (예산 budget_chars 에서 끊긴다)
            "source_chars": source_report.get("source_chars", 0),
            # 첨부를 다 못 읽어 이번 대기열에서 뺀 건수 — 다음 내보내기가 이어서 읽는다
            "source_deferred": source_report.get("source_deferred", 0),
        },
        "items": items,
        "guides": guide_items,
        "curated": curated_items,
        # 이번 대기열의 순서 규칙 — 피클이 순서를 다시 짐작하지 않게 적어 보낸다
        "order": "priority — 최근 등록·수정 공고 먼저, 그 안에서 수요(정부24 조회수) 높은 것 먼저",
        **({"curated_error": curated_error} if curated_error else {}),
        **({"facility_notices_skipped": notices_skipped} if notices_skipped else {}),
        **(
            {"community_reviews_error": guide_report["community_reviews_error"]}
            if guide_report.get("community_reviews_error")
            else {}
        ),
        # 상세 위젯 칸의 모양·상한 — 피클이 규격을 짐작하지 않게 MCP refine_spec 과 같은 값을 실어 보낸다
        "detail_blocks": {
            "keys": list(pipeline.DETAIL_KEYS),
            "max": dict(pipeline.DETAIL_LIMITS),
            "shape": {
                "pitfalls": "[{title(80), detail(220)}] — 탈락·반려 사유 TOP 3",
                "year_changes": "[{item(40), before(80), after(80), note?(200)}] — 무엇이 어떻게 바뀌었는지 하나는 필수",
                "self_check_items": "[{question(150), hint?(120)}] 2~6개 — 예/아니오로 답하는 문항",
                "checklist_docs": '["서류 이름"(120)] 최대 12 — 원문에 적힌 서류만',
            },
        },
        # 원문 전문(source_parts)을 읽는 법 — MCP 대기열·refine_spec 과 같은 문장
        "source_how": pipeline.SOURCE_HOW,
        "how_to": (
            "각 item 의 original·update_of·evidence 를 읽고 규칙(payload.rules)대로 쓴 뒤, "
            "source·source_id·content_hash 를 그대로 달아 pipeline/queue/refined_ready.json 으로 커밋한다. "
            "source_parts 가 있는 item·guide 는 source_how 대로 조각을 끝까지 읽고, 각 조각의 receipt 를 순서대로 "
            "그 항목의 receipts 에 담아 보낸다(items[] 는 항상, guides[] 는 후기·팁·함정·실수 밖의 칸을 고칠 때) — "
            "빠지면 apply-refined 가 '원문을 끝까지 읽지 않음' 으로 거절한다. "
            "update_of.reason 이 full_source 면 원문은 그대로다 — 전문을 끝까지 읽고 본문·해설을 다시 쓴다(후기·팁은 이어 쓴다). "
            "해설은 guides[] 에 {program_id, guide_hash, guide | guide_patch} 로 — reason 이 missing_guide 면 guide 전체를, "
            "detail_missing·stale_reviews·community_reviews 면 guide_patch 로 바꿀 칸만 보낸다(함정 pitfalls·기준 변경 "
            "year_changes·자기진단 self_check_items·서류 checklist_docs·후기 reviews·tips·reviews_checked). 받은 guide_hash 를 그대로 단다. "
            "후기(reviews)는 규칙 9항과 evidence.reviews.how_to_use 대로 쓴다 — 원문에 있는 경험을 그대로 담되 문장은 다시 쓰고, "
            "말투는 그 글쓴이를 따르며, 후기마다 headline(제목 한 줄)을 단다. guides[] 에 reviews_recollect 가 붙은 글은 "
            "옛 기준 후기다 — evidence.reviews.existing(지금 후기의 원문을 다시 연 것)을 읽고 전부 다시 써서 guide_patch.reviews 로 보낸다"
            "(원문이 사라졌거나 이 사업을 신청한 경험이 아니면 뺀다). "
            "guides[] 에 site_reviews(사이트 회원이 남긴 결과·소요기간·막혔던 서류·본문)와 naver 후기(evidence)가 함께 있으면 "
            "**둘을 합쳐** 후기·팁·함정을 지금 경험으로 갱신한다 — 회원 후기는 guide.site_tips(문장만, 최대 4개)와 "
            "함정(pitfalls)·자주 하는 실수(mistakes)에 반영하고, 반영한 회원 후기 중 가장 최근 작성·수정일을 "
            "guide.community_reviews_checked(YYYY-MM-DD) 에 적는다(그 날짜 뒤에 새 후기가 쌓이면 다시 대기열에 온다). "
            "가이드·비교·계산기 수치(curated_pages)는 curated[] 에 {kind, slug, page_hash, payload | payload_patch, verified_at} 로 — "
            "page 는 지금 DB 본문이므로 고칠 칸만 payload_patch 에 담거나 payload 를 통째로 보낸다. "
            "calc_rule(계산기 법정 수치)은 payload 에 바뀐 수치만 담아도 기존 값에 합쳐진다. verified_at 을 비우면 오늘로 적는다. "
            "원문이 얇거나 수요가 모자라 가공하지 않을 건은 빼면 된다 — 대기열에 그대로 남아 다음 실행이 다시 내보낸다. "
            "다시는 보고 싶지 않은 건(원문 부실·수요 미달·신규신청 불가)은 skipped[] 에 "
            "{source, source_id, content_hash, reason} 로 담아 보내면 apply-refined 가 stage='skipped' 로 내려 "
            "다음 대기열에 나오지 않는다(출처가 원문을 고치면 다시 올라온다). "
            "공개된 글의 후기 문장만 고칠 때는 guides[] 에 {program_id, review_patch: [{url, expect, set, headline?} | {url, drop}]}} 로 보낸다 — "
            "guide_hash 없이 오며, 지금 문장이 expect 와 같을 때만 그 후기만 바뀌고 다른 칸은 그대로다(규칙 9항: 한 후기 = 한 사람의 1인칭 경험). "
            "review_patch 로 후기를 바꾸면 guide.reviews_checked 가 그날(없으면 오늘 KST)로 함께 적힌다 — 다른 날로 적으려면 "
            "같은 항목에 reviews_checked: 'YYYY-MM-DD' 를 담는다(미래 날짜는 안 된다). 확인일 뒤에 찾아본 후기에는 headline 이 "
            "있어야 하므로, 제목 없는 후기를 그대로 두고 날짜만 올리는 패치는 거절된다. "
            "reviews_recollect 가 붙은 글(옛 기준 후기)은 guide_patch 로 reviews 전체와 reviews_checked 를 함께 보내야 다시 수집한 것으로 기록된다. "
            "2차 가공 규칙(refine_rules)을 저장소 최신본으로 올릴 때는 rules_update: {text, note, expect_version} 을 담는다."
        ),
    }
    if include_rules:
        from . import rules as r  # 규칙을 못 읽어도 내보내기는 계속한다

        try:
            payload["rules"] = r.load_rules()
        except Exception as e:  # noqa: BLE001
            payload["rules"] = {"error": f"규칙을 읽지 못했습니다: {str(e)[:200]}"}
    return payload


# ── 파일 ───────────────────────────────────────────────────────
def write_json(path: str | Path, data: dict) -> Path:
    """임시 파일에 쓰고 바꿔치기 — 중간에 끊겨도 반쯤 쓴 JSON 이 남지 않는다."""
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(p.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(tmp, p)
    return p


def read_json(path: str | Path) -> dict:
    p = Path(path)
    data = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    if not isinstance(data, dict):
        raise ValueError(f"{p} 는 JSON 객체여야 합니다")
    if data.get("schema") not in (None, PENDING_SCHEMA, READY_SCHEMA, "gov-data/refine-queue@1"):
        raise ValueError(f"{p} 의 schema 가 다릅니다: {data.get('schema')!r}")
    return data


# ── Stage 3: 반영 ──────────────────────────────────────────────
def _skip_reason(source: str, source_id: str, expected_hash: str) -> str:
    """왜 못 썼는지 — 사람이 읽을 한 줄. 쓰지는 않는다."""
    row = store.staging_get(source, source_id)
    if not row:
        return "row_missing — 그 건이 staging 에 없다"
    stage = row.get("stage")
    if stage != "normalized":
        return f"already_handled — 이미 {stage} 단계다 (클로드 데스크톱·다른 세션이 먼저 처리)"
    if row.get("content_hash") != expected_hash:
        return "source_changed — 그사이 원문이 바뀌었다 (다음 수집이 새 대기열로 다시 내보낸다)"
    return "conditional_write_refused — 조건부 쓰기가 거절됐다 (다시 시도해도 같은 결과)"


def _apply_guides(items: list[dict], dry_run: bool) -> dict:
    applied: list[dict] = []
    skipped: list[dict] = []
    errors: list[dict] = []
    for g in items:
        pid = g.get("program_id") or g.get("id")
        label = {"program_id": pid, "name": g.get("name"), "reason": g.get("reason")}
        if not pid:
            errors.append({**label, "error": "program_id 필수"})
            continue
        row = store.program_get(pid, "id,guide,name,slug,source,source_id")
        if row is None:
            errors.append({**label, "error": "그 id 의 글이 없다"})
            continue
        current = row.get("guide")
        # 후기 문장만 바꾸는 항목 (review_patch) — guide_hash 없이 온다.
        #   다른 칸(forms·faq·quick·tips …)은 DB에서 읽은 그대로 두고 후기만 갈아 끼운다.
        if isinstance(g.get("review_patch"), list):
            out = _apply_review_patch(row, g["review_patch"], dry_run, checked=g.get("reviews_checked"))
            if out.get("ok"):
                applied.append(
                    {
                        **label,
                        "reviews_changed": out.get("changed", 0),
                        # 후기를 다시 찾아본 날 — 이 날짜가 있어야 재확인 대기열에서 빠진다
                        "reviews_checked": out.get("reviews_checked"),
                        "community_summary": out.get("community_summary"),
                        "dry_run": dry_run,
                    }
                )
            else:
                skipped.append({**label, "why": out.get("why")})
            continue
        if fingerprint(current) != g.get("guide_hash"):
            skipped.append({**label, "why": "guide_changed — 그사이 해설이 바뀌었다 (덮어쓰지 않는다)"})
            continue
        raw = g.get("guide")
        if isinstance(g.get("guide_patch"), dict):
            merged = {**(current or {}), **g["guide_patch"]}
            raw = {k: v for k, v in merged.items() if v is not None}  # None 인 칸은 지운다
        guide, errs = pipeline.clean_guide(raw)
        if errs:
            errors.append({**label, "error": f"guide 규격 오류: {errs}"})
            continue
        if not guide:
            errors.append({**label, "error": "guide 가 비어 있음"})
            continue
        # 원문을 보고 쓰는 칸을 고쳤으면 전문을 끝까지 읽었어야 한다 — MCP guide_save 와 같은 검사
        problem = pipeline.guide_receipts_problem(row, guide, g.get("guide_patch"), g.get("receipts"))
        if problem:
            errors.append({**label, "error": problem})
            continue
        if not dry_run:
            # 해설과 함께 상세 위젯 칸(pitfalls·year_changes·self_check_items·checklist_docs)도 컬럼으로 나눈다
            # (MCP guide_save 와 같은 처리). 022 이전 DB 면 store 가 컬럼만 빼고 저장한다.
            store.programs_update(
                pid, {"guide": guide, **pipeline.detail_columns(guide), "collected_at": n.today().isoformat()}
            )
            # 해설의 웹 후기를 후기 게시판에도 후기별로 올린다(032 전 DB 면 건너뜀) — MCP guide_save 와 같은 흐름
            label["community_summary"] = (
                pipeline.sync_community_summary(pid, guide, row.get("name"), row.get("slug")).get("action") or "skipped"
            )
        applied.append({**label, "dry_run": dry_run})
    return {"applied": applied, "skipped": skipped, "errors": errors}


def _reviews_checked_value(raw: object) -> tuple[str | None, str | None]:
    """review_patch 가 함께 적을 '후기를 마지막으로 찾아본 날'(YYYY-MM-DD) — 없으면 오늘(KST).

    돌려주는 값: (날짜, 오류). 오류가 있으면 아무것도 쓰지 않는다.
    이 날짜를 함께 적지 않으면 오늘 후기를 다시 써 둔 글이 `reviews_checked` 가 옛 날짜 그대로라
    재확인 대기열(`guide_next(refresh=True)` — reviews_checked 오래된 순)의 맨 앞에 계속 남는다.
    """
    today = n.today().isoformat()
    text = str(raw or "").strip()
    if not text:
        return today, None
    if not re.match(r"^20\d{2}-\d{2}-\d{2}$", text):
        return None, f"reviews_checked_invalid — YYYY-MM-DD 로 적는다: {text[:20]}"
    if text > today:  # 찾아본 날이 미래일 수는 없다 — 오타로 재확인에서 오래 빠지는 것을 막는다
        return None, f"reviews_checked_future — 오늘({today})보다 뒤 날짜는 적을 수 없다: {text}"
    return text, None


def _apply_review_patch(row: dict, patch: list[dict], dry_run: bool, checked: object = None) -> dict:
    """기존 글의 **후기 문장만** 바꾸고, 바꾼 날을 guide.reviews_checked 에 적는다.

    patch 항목: {url, expect(지금 문장), set(새 문장), headline?(제목 한 줄)} 또는 {url, drop: true}(후기 빼기).
    checked: 후기를 찾아본 날 YYYY-MM-DD — 없으면 오늘(KST).
    guide 의 다른 칸은 건드리지 않고, 바뀐 뒤에는 후기 게시판 글도 새 문장으로 맞춘다
    (후기 1건이 글 1건이라 후기가 바뀌면 그 글이 바뀌고, 빠지면 그 글이 숨는다).
    """
    checked_text, checked_err = _reviews_checked_value(checked)
    if checked_err:
        return {"ok": False, "why": checked_err}
    guide = row.get("guide") or {}
    reviews = [r for r in (guide.get("reviews") or []) if isinstance(r, dict)]
    by_url = {str(r.get("url") or "").strip(): r for r in reviews}
    ops: dict[str, dict] = {}
    for p in patch:
        if not isinstance(p, dict):
            return {"ok": False, "why": "review_patch 항목은 객체여야 한다"}
        url = str(p.get("url") or "").strip()
        if not url or url not in by_url:
            return {"ok": False, "why": f"review_missing — 그 주소의 후기가 없다: {url[:80]}"}
        ops[url] = p
    # 먼저 전부 확인 — 하나라도 다르면 아무것도 쓰지 않는다
    for url, p in ops.items():
        if p.get("drop"):
            continue
        now = re.sub(r"\s+", " ", str(by_url[url].get("summary") or "")).strip()
        expect = re.sub(r"\s+", " ", str(p.get("expect") or "")).strip()
        if expect and now != expect:
            return {"ok": False, "why": "reviews_changed — 그사이 후기 문장이 바뀌었다 (덮어쓰지 않는다)"}
        new_text = str(p.get("set") or "").strip()
        if not new_text:
            return {"ok": False, "why": "review_patch 에 set(새 문장) 또는 drop 이 있어야 한다"}
        if len(new_text) > pipeline.REVIEW_SUMMARY_MAX:  # 규칙 9항 — 원문의 경험을 빼지 않고 담되 700자까지
            return {
                "ok": False,
                "why": f"reviews_too_long — {len(new_text)}자 ({pipeline.REVIEW_SUMMARY_MAX}자까지)",
            }
        problem = pipeline.review_text_problem(new_text)
        if problem:
            return {"ok": False, "why": f"review_voice — {problem}"}
        # 제목(headline)도 함께 바꿀 수 있다 — 후기 게시판 글의 제목이 된다
        headline = str(p.get("headline") or "").strip()
        if headline:
            if len(headline) > pipeline.REVIEW_HEADLINE_MAX:
                return {
                    "ok": False,
                    "why": f"headline_too_long — {len(headline)}자 ({pipeline.REVIEW_HEADLINE_MAX}자까지)",
                }
            problem = pipeline.review_text_problem(headline)
            if problem:
                return {"ok": False, "why": f"review_voice — headline: {problem}"}
    changed = 0
    new_reviews: list[dict] = []
    for r in reviews:
        url = str(r.get("url") or "").strip()
        p = ops.get(url)
        if p and p.get("drop"):
            changed += 1
            continue
        if p and str(p.get("set") or "").strip():
            r = {**r, "summary": str(p["set"]).strip()}
            if str(p.get("headline") or "").strip():
                r["headline"] = str(p["headline"]).strip()
            changed += 1
        new_reviews.append(r)
    if not changed:
        return {"ok": True, "changed": 0}
    # 9항 개편(2026-11-30) 뒤에 찾아본 후기에는 제목(headline)이 있어야 한다(clean_guide 와 같은 기준).
    # 제목 없는 후기를 그대로 두고 확인일만 올리면 reviews_need_recollect 가 계속 참이라 대기열에 다시 오고,
    # 다음 guide_save 도 규격 오류로 막힌다 — 그래서 그런 패치는 쓰지 않는다.
    if checked_text and checked_text > pipeline.REVIEWS_RULE_SINCE:
        missing = [i for i, r in enumerate(new_reviews) if not str(r.get("headline") or "").strip()]
        if missing:
            return {
                "ok": False,
                "why": f"reviews_headline_missing — reviews{missing} 에 headline 이 없다 "
                f"({checked_text} 이후에 찾아본 후기에는 제목 한 줄이 필요하다)",
            }
    if dry_run:
        return {"ok": True, "changed": changed, "reviews_checked": checked_text, "dry_run": True}
    updated = {**guide, "reviews": new_reviews} if new_reviews else {**guide}
    if not new_reviews:
        updated.pop("reviews", None)
    # 후기를 다시 써 둔 날을 함께 적는다 — 재확인 대기열은 reviews_checked 가 오래된 순이라, 빠뜨리면 같은 글이 또 온다
    updated["reviews_checked"] = checked_text
    store.programs_update(str(row["id"]), {"guide": updated})
    sync = pipeline.sync_community_summary(str(row["id"]), updated, row.get("name"), row.get("slug"))
    return {
        "ok": True,
        "changed": changed,
        "reviews_checked": checked_text,
        "community_summary": sync.get("action") or "skipped",
    }


def _apply_rules(spec: object, dry_run: bool) -> dict:
    """2차 가공 규칙(refine_rules)을 저장소 최신본으로 올린다 — 문서와 DB 를 같은 버전으로 맞출 때 쓴다.

    spec: {text: 전체 규칙 본문, note: 사유, expect_version: 지금 버전(다르면 건너뛴다)}.
    """
    if not isinstance(spec, dict) or not spec:
        return {"changed": False, "note": "rules_update 없음"}
    text = str(spec.get("text") or "")
    if not text.strip():
        return {"changed": False, "error": "rules_update.text 가 비어 있음"}
    from . import rules as rules_mod

    current = rules_mod.load_rules()
    expect = str(spec.get("expect_version") or "")
    if expect and current.get("version") != expect:
        return {"changed": False, "error": f"rules_changed — 지금 버전 {current.get('version')} (보낸 기준 {expect})"}
    if text == current.get("text"):
        return {"changed": False, "note": f"이미 같은 내용 (버전 {current.get('version')})"}
    if dry_run:
        return {"changed": True, "dry_run": True, "previous_version": current.get("version")}
    out = rules_mod.update_rules(new_text=text, note=str(spec.get("note") or "pipeline"))
    return {
        "changed": bool(out.get("changed")),
        "version": out.get("version"),
        "previous_version": out.get("previous_version"),
    }


def _apply_curated(items: list[dict], dry_run: bool) -> dict:
    """큐레이션 페이지 갱신 반영 — 오래된 가이드·비교·계산기 수치를 검증해 DB 에 쓴다.

    건마다 다시 읽어 본문 지문(page_hash)이 그대로일 때만 쓴다 — 그사이 클로드 데스크톱이 고쳤으면 덮어쓰지 않는다.
    payload 는 통째로, payload_patch 는 받은 칸만 지금 본문에 합친다(None 은 지운다).
    calc_rule(계산기 법정 수치)은 웹이 기본값 위에 덮어쓸 구조라 기존 payload 에 합쳐 나머지 수치를 잃지 않게 한다.
    이미 있는 페이지만 고친다 — 없는 페이지를 새로 만드는 것은 사람 몫이다.
    """
    applied: list[dict] = []
    skipped: list[dict] = []
    errors: list[dict] = []
    today = n.today().isoformat()
    for it in items:
        kind, slug = it.get("kind"), it.get("slug")
        label = {"kind": kind, "slug": slug, "title": it.get("title")}
        if kind not in pipeline.CURATED_KINDS or not slug:
            errors.append({**label, "error": f"kind({'|'.join(pipeline.CURATED_KINDS)}) 와 slug 는 필수"})
            continue
        row = store.curated_get(str(kind), str(slug))
        if row is None:
            errors.append(
                {**label, "error": "page_missing — 그 kind/slug 페이지가 없다 (대기열에 없던 페이지는 만들지 않는다)"}
            )
            continue
        expected = it.get("page_hash")
        if not expected:
            errors.append({**label, "error": "page_hash 필수 — 어느 본문을 고친 것인지 알 수 없다"})
            continue
        if page_fingerprint(row) != expected:
            skipped.append({**label, "why": "page_changed — 그사이 본문이 바뀌었다 (덮어쓰지 않는다)"})
            continue
        work = dict(it)
        patch = it.get("payload_patch")
        if isinstance(patch, dict):
            merged = {**(row.get("payload") or {}), **patch}
            work["payload"] = {k: v for k, v in merged.items() if v is not None}  # None 인 칸은 지운다
        fields, errs = pipeline.clean_curated(work)
        if errs:
            errors.append({**label, "error": f"규격 오류: {errs}"})
            continue
        rest = {k: v for k, v in fields.items() if k not in ("kind", "slug")}
        if not rest:
            errors.append({**label, "error": "바꿀 칸이 없습니다"})
            continue
        if kind == "calc_rule" and "payload" in rest:
            merged = {**(row.get("payload") or {}), **rest["payload"]}
            rest["payload"] = {k: v for k, v in merged.items() if v is not None}
        if "verified_at" not in rest:
            # 내용을 확인해 고친 것이므로 확인일을 오늘로 — 안 적으면 다음 실행이 같은 페이지를 또 내보낸다
            rest["verified_at"] = today
            label["verified_at_defaulted"] = True
        if not dry_run:
            store.curated_update(str(kind), str(slug), rest)
        applied.append({**label, "fields": sorted(rest)})
    return {"applied": applied, "skipped": skipped, "errors": errors}


def _apply_skips(items: list[dict], dry_run: bool) -> dict:
    """영구 스킵 반영 — 2차 가공에서 뺀 건을 `stage='skipped'` 로 내려 다음 대기열에 다시 나오지 않게 한다.

    items 에는 `{source, source_id, content_hash, reason?}` 가 온다. content_hash 는 대기열에서 받은 그대로다 —
    그사이 원문이 바뀌었으면 스킵하지 않는다(바뀐 원문은 다시 봐야 할 수 있다). 이미 다른 곳이 처리했으면
    (stage != normalized) 결과의 skipped 에 이유만 남기고 넘긴다 — 같은 파일을 다시 넣어도 결과가 같다.

    025 마이그레이션을 아직 실행하지 않은 DB 에서는 stage 만 바꾸고 사유는 남기지 않는다(결과에
    skip_columns_skipped=true). 스킵 자체는 마이그레이션 없이도 동작한다.
    """
    applied: list[dict] = []
    skipped: list[dict] = []
    errors: list[dict] = []
    for it in items:
        label = {
            "source": it.get("source"),
            "source_id": it.get("source_id"),
            "name": it.get("name"),
            "reason": it.get("reason"),
        }
        src, sid, h = it.get("source"), it.get("source_id"), it.get("content_hash")
        if not (src and sid and h):
            errors.append({**label, "error": "source·source_id·content_hash 필수 — 어느 원문을 스킵하는지 알 수 없다"})
            continue
        if dry_run:
            row = store.staging_get(src, sid)
            ok = bool(row) and row.get("stage") == "normalized" and row.get("content_hash") == h
            (applied if ok else skipped).append({**label, "why": "would_skip" if ok else _skip_reason(src, sid, h)})
            continue
        if store.staging_skip(src, sid, h, reason=it.get("reason")):
            applied.append(label)
        else:
            skipped.append({**label, "why": _skip_reason(src, sid, h)})
    return {"applied": applied, "skipped": skipped, "errors": errors}


def apply_payload(payload: dict, dry_run: bool = False) -> dict:
    """Stage 3 — refined_ready.json 을 DB 에 반영한다. 건마다 다시 확인하므로 몇 번 돌려도 안전하다."""
    items = payload.get("items") or []
    guides = payload.get("guides") or []
    curated = payload.get("curated") or []
    skips = payload.get("skipped") or []
    rules_version = pipeline._rules_version()  # noqa: SLF001 — 한 번만 읽어 건마다 다시 묻지 않는다
    applied: list[dict] = []
    skipped: list[dict] = []
    errors: list[dict] = []
    for it in items:
        label = {"source": it.get("source"), "source_id": it.get("source_id"), "name": it.get("name")}
        src, sid, h = it.get("source"), it.get("source_id"), it.get("content_hash")
        if not (src and sid and h):
            errors.append({**label, "error": "source·source_id·content_hash 필수 — 어느 원문을 고친 것인지 알 수 없다"})
            continue
        refined, err = pipeline.validate_refined_item(it, rules_version)
        if err or refined is None:
            errors.append({**label, "error": err or "가공 결과를 읽지 못했다"})
            continue
        # 원문 전문을 끝까지 읽었는가 — MCP staging_save_refined 와 같은 검사.
        # 그사이 다른 곳이 처리했거나 원문이 바뀐 건은 오류가 아니라 평소처럼 조용히 건너뛴다
        problem = pipeline.receipts_problem(src, sid, it.get("receipts"))
        if problem:
            row = store.staging_get(src, sid)
            if row and row.get("stage") == "normalized" and row.get("content_hash") == h:
                errors.append({**label, "error": problem})
            else:
                skipped.append({**label, "why": _skip_reason(src, sid, h)})
            continue
        if dry_run:
            row = store.staging_get(src, sid)
            ok = bool(row) and row.get("stage") == "normalized" and row.get("content_hash") == h
            (applied if ok else skipped).append({**label, "why": "would_apply" if ok else _skip_reason(src, sid, h)})
            continue
        if store.staging_apply_refined(src, sid, h, refined):
            applied.append(label)
            store.source_refill_done(src, sid)  # 전문을 읽고 다시 썼다 — 리필 대상에서 뺀다
        else:
            skipped.append({**label, "why": _skip_reason(src, sid, h)})

    published: dict = {}
    if applied:
        keys = [(a["source"], a["source_id"]) for a in applied]
        published = pipeline.publish_keys(keys, dry_run=dry_run)
    # 스킵은 가공분을 쓴 뒤에 — 같은 건이 양쪽에 있으면 가공이 이기고 스킵은 already_handled 로 남는다
    skip_result = _apply_skips(skips, dry_run)
    guide_result = _apply_guides(guides, dry_run)
    curated_result = _apply_curated(curated, dry_run)
    # 규칙 본문도 같은 파일로 올릴 수 있다 — docs/refine-rules.md 와 DB(refine_rules)의 현재 행을 같은 버전으로
    rules_result = _apply_rules(payload.get("rules_update"), dry_run)
    # 색인 알림(IndexNow)용 주소 — 이번에 공개·갱신한 지원사업 글 + 그 글의 지역·총정리 허브
    # + 가이드·비교 페이지. calc_rule(계산기 법정 수치)은 별도 주소가 없어 계산기 페이지가 만료되기를 기다린다.
    index_paths = list(published.get("paths") or [])
    index_paths.extend(published.get("hub_paths") or [])
    for a in curated_result["applied"]:
        kind, slug = a.get("kind"), a.get("slug")
        if kind == "guide" and slug:
            index_paths.append(f"/guide/{quote(str(slug), safe='')}")
        elif kind == "compare" and slug:
            index_paths.append(f"/compare/{quote(str(slug), safe='')}")
    index_paths = list(dict.fromkeys(index_paths))  # 같은 허브를 여러 글이 함께 바꾼 날 한 번만 보낸다
    return {
        "schema": READY_SCHEMA,
        "applied_at": _now_utc(),
        "dry_run": dry_run,
        "counts": {
            "applied": len(applied),
            "skipped": len(skipped),
            "errors": len(errors),
            "guides_applied": len(guide_result["applied"]),
            "guides_skipped": len(guide_result["skipped"]),
            "guides_errors": len(guide_result["errors"]),
            "curated_applied": len(curated_result["applied"]),
            "curated_skipped": len(curated_result["skipped"]),
            "curated_errors": len(curated_result["errors"]),
            "skips_applied": len(skip_result["applied"]),
            "skips_skipped": len(skip_result["skipped"]),
            "skips_errors": len(skip_result["errors"]),
            "rules_changed": 1 if rules_result.get("changed") else 0,
        },
        "published": published.get("counts", {}),
        "published_paths": index_paths,
        # 022(상세 위젯 컬럼)를 아직 적용하지 않은 DB — 값은 guide 안에 있고 화면은 뜬다
        "detail_columns_skipped": store.detail_columns_missing(),
        # 025(스킵 사유 컬럼) 이전 DB — stage 만 바꾸고 사유는 남기지 않는다
        "skip_columns_skipped": store.skip_columns_missing(),
        "applied": applied,
        "skipped": skipped,
        "errors": errors,
        "guides": guide_result,
        "curated": curated_result,
        "skips": skip_result,
        "rules": rules_result,
    }


def ready_summary_markdown(result: dict) -> str:
    """GitHub Actions 화면($GITHUB_STEP_SUMMARY)에 남길 요약 — 키 값은 어디에도 쓰지 않는다."""
    c = result.get("counts", {})
    lines = [
        "### 2차 가공 결과 반영",
        "",
        f"- 반영: **{c.get('applied', 0)}건** (공개 {result.get('published', {})})",
        f"- 건너뜀: {c.get('skipped', 0)}건",
        f"- 오류: {c.get('errors', 0)}건",
        f"- 해설: 반영 {c.get('guides_applied', 0)} · 건너뜀 {c.get('guides_skipped', 0)} · 오류 {c.get('guides_errors', 0)}",
        f"- 가이드·비교·계산기 수치: 반영 {c.get('curated_applied', 0)} · 건너뜀 {c.get('curated_skipped', 0)}"
        f" · 오류 {c.get('curated_errors', 0)}",
        f"- 영구 스킵: 반영 {c.get('skips_applied', 0)} · 건너뜀 {c.get('skips_skipped', 0)}"
        f" · 오류 {c.get('skips_errors', 0)}",
    ]
    ix = result.get("indexnow") or {}
    if ix.get("sent"):
        lines.append(
            f"- IndexNow 색인 알림: {ix.get('sent')}건 (성공 배치 {ix.get('ok', 0)} · 실패 {ix.get('failed', 0)})"
        )
    elif ix.get("skipped") == "no_key":
        lines.append("- IndexNow: 키가 없어 건너뜀 (`INDEXNOW_KEY` 또는 web/public/<key>.txt 확인)")
    elif ix.get("error"):
        lines.append(f"- IndexNow 실패(반영은 완료): {ix.get('error')}")
    ru = result.get("rules") or {}
    if ru.get("changed"):
        lines.append(f"- 2차 가공 규칙: 새 버전 **{ru.get('version')}** 로 저장 (이전 {ru.get('previous_version')})")
    elif ru.get("error"):
        lines.append(f"- 2차 가공 규칙: 저장하지 못함 — {ru.get('error')}")
    if result.get("skip_columns_skipped"):
        lines.append(
            "- ⚠️ skipped_at·skipped_reason 컬럼이 없는 DB 입니다 — 스킵은 됐고 사유만 기록되지 않았습니다"
            " (`025_staging_skip.sql` 을 적용하면 사유가 남습니다)"
        )
    if result.get("detail_columns_skipped"):
        lines.append(
            "- ⚠️ 상세 위젯 컬럼이 없는 DB 입니다 — `022_detail_blocks.sql` 을 적용하면 함정·기준 변경이 컬럼에도 채워집니다"
        )
    if result.get("skipped"):
        lines += ["", "**건너뛴 건**", ""]
        for s in result["skipped"][:20]:
            lines.append(f"- `{s.get('source')}/{s.get('source_id')}` — {s.get('why')}")
    if result.get("errors"):
        lines += ["", "**오류**", ""]
        for e in result["errors"][:20]:
            lines.append(f"- `{e.get('source')}/{e.get('source_id') or e.get('program_id')}` — {e.get('error')}")
    cur = result.get("curated") or {}
    if cur.get("skipped"):
        lines += ["", "**건너뛴 가이드·비교·계산기 수치**", ""]
        for s in cur["skipped"][:20]:
            lines.append(f"- `{s.get('kind')}/{s.get('slug')}` — {s.get('why')}")
    if cur.get("errors"):
        lines += ["", "**가이드·비교·계산기 수치 오류**", ""]
        for e in cur["errors"][:20]:
            lines.append(f"- `{e.get('kind')}/{e.get('slug')}` — {e.get('error')}")
    sk = result.get("skips") or {}
    if sk.get("applied"):
        lines += ["", "**영구 스킵(다음 대기열에 나오지 않음)**", ""]
        for s in sk["applied"][:20]:
            lines.append(
                f"- `{s.get('source')}/{s.get('source_id')}` {s.get('name') or ''} — {s.get('reason') or '이유 미기재'}"
            )
    return "\n".join(lines) + "\n"


def pending_summary_markdown(payload: dict) -> str:
    c = payload.get("counts", {})
    lines = [
        "### 2차 가공 대기열",
        "",
        f"- 내보냄: **{c.get('exported', 0)}건** (원문이 바뀐 건 {c.get('updates', 0)})",
        "- 순서: 최근 등록·수정 공고 먼저, 그 안에서 수요(정부24 조회수) 높은 것 먼저",
        f"- 해설 대상: {c.get('guides', 0)}건 (없음·보강·후기 재확인)",
        f"- 가이드·비교·계산기 수치 점검: {c.get('curated', 0)}건",
        f"- 대기 전체(normalized): {c.get('pending_normalized', 0)}건",
        f"- 원문 전문: {c.get('source_chars', 0):,}자 실음"
        + (f" · 첨부를 다 못 읽어 미룬 건 {c['source_deferred']}건" if c.get("source_deferred") else ""),
    ]
    if c.get("expired_skipped"):
        lines.append(f"- 신청이 끝나 뺄 건: {c['expired_skipped']}건 (다음 수집의 마감 정리가 대기에서 내린다)")
    if c.get("thin_skipped"):
        lines.append(f"- 원문이 비어 있어 뺄 건: {c['thin_skipped']}건 (원문이 채워지면 다시 본다)")
    if c.get("unfit_marked_skipped") or c.get("unfit_skip_errors"):
        lines.append(
            f"- 대기에서 내림(stage=skipped): {c.get('unfit_marked_skipped', 0)}건"
            + (f" · 내리지 못함 {c['unfit_skip_errors']}건" if c.get("unfit_skip_errors") else "")
            + " — 시설 이용료 안내·원문 부실. 출처가 원문을 고치면 다음 수집이 다시 올린다"
        )
    for it in (payload.get("items") or [])[:10]:
        flag = " · 갱신" if it.get("update_of") else ""
        lines.append(f"- `{it.get('source')}/{it.get('source_id')}` {it.get('name')}{flag}")
    if c.get("exported", 0) > 10:
        lines.append(f"- … 외 {c['exported'] - 10}건 (파일 참고)")
    for g in (payload.get("guides") or [])[:5]:
        lines.append(
            f"- 해설 `{g.get('program_id')}` {g.get('name')} — {', '.join(g.get('reasons') or [g.get('reason')])}"
        )
    for p in (payload.get("curated") or [])[:5]:
        lines.append(
            f"- 페이지 `{p.get('kind')}/{p.get('slug')}` {p.get('title')} — {', '.join(p.get('reasons') or [])}"
        )
    if payload.get("curated_error"):
        lines.append(f"- ⚠️ {payload['curated_error']}")
    return "\n".join(lines) + "\n"
