"""2차 가공 대기열 — GitHub Actions(키 보유)와 피클(키 없음) 사이의 JSON 교환.

키는 GitHub Actions Secrets 에만 있고, 피클은 DB 에 직접 붙지 않는다. 둘이 만나는 곳은 파일 두 개뿐이다.

    Stage 1  export-pending   (Actions · 07:30 KST)
        수집·1차 가공 후 아직 2차 가공 전인 staging(normalized) 건과, 해설이 없거나 낡은 공개 글을
        pipeline/queue/pending_refine.json 으로 내보낸다. 후기 후보(규칙 9항)와 수요 값도 여기 담는다 —
        피클은 네이버 키가 없으므로 읽을 글을 미리 받아 두어야 한다.

    Stage 2  피클
        규칙(payload.rules)대로 쓰고 pipeline/queue/refined_ready.json 을 커밋한다.

    Stage 3  apply-refined   (Actions · refined_ready.json 이 올라오면)
        반영 직전에 DB 를 다시 확인해 **아직 normalized 이고 content_hash 가 그대로인 건만** 쓴다.
        확인과 쓰기를 한 요청(PATCH 의 filter)으로 합쳐, 클로드 데스크톱이 그 사이에 가져간 건을
        덮어쓸 수 없다. 이미 다른 곳이 처리했으면 조용히 skip 하고 보고에 이유만 남긴다.

수집·1차 가공은 `source + source_id` upsert 라 같은 건을 두 번 수집해도 중복이 생기지 않고,
2차 가공도 위 조건부 쓰기 때문에 몇 번 돌아도 결과가 같다(idempotent).
"""

from __future__ import annotations

import json
import os
from datetime import UTC, datetime
from pathlib import Path

from . import config, pipeline, reviews, store
from . import normalize as n

PENDING_SCHEMA = "gov-data/refine-queue@1"
READY_SCHEMA = "gov-data/refined-ready@1"
QUEUE_FILES = ("pending_refine.json", "refined_ready.json")

# 대기열 행을 고를 때 쓰는 칸 — content_hash 는 '어느 원문을 고쳤는지' 를 잇는 동시성 토큰이다
_QUEUE_SELECT = "source,source_id,normalized,prev_normalized,refined,content_hash,recruit_status"


def _now_utc() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def fingerprint(obj) -> str | None:
    """JSON 값의 지문 — 비어 있으면 None. guide 처럼 '그새 바뀌었나' 를 보는 값에 쓴다."""
    if obj in (None, {}, []):
        return None
    return n.content_hash(obj)


# ── Stage 1: 내보내기 ───────────────────────────────────────────
def _refine_items(limit: int) -> list[dict]:
    """2차 가공 대기(normalized) — 공개 글의 원문이 바뀐 건(update_of)이 먼저, 그 다음 새 건.
    순서·모양은 MCP `staging_next` 와 같게 맞춘다 (한 대기열을 두 곳에서 쓸 때 헷갈리지 않게)."""
    changed = store.staging_select(
        "normalized", None, limit=limit, select=_QUEUE_SELECT, extra={"prev_normalized": "not.is.null"}
    )
    fresh = (
        store.staging_select(
            "normalized", None, limit=limit - len(changed), select=_QUEUE_SELECT, extra={"prev_normalized": "is.null"}
        )
        if len(changed) < limit
        else []
    )
    # 이어 쓸 기준은 지금 사이트에 실린 글(programs)이다 — staging.refined 는 재수집이 비운다
    live: dict[tuple[str, str], dict] = {}
    by_src: dict[str, list[str]] = {}
    for r in changed:
        by_src.setdefault(r["source"], []).append(r["source_id"])
    for src, ids in by_src.items():
        for sid, row in store.programs_live(src, ids).items():
            live[(src, sid)] = {("title" if k == "name" else k): v for k, v in row.items() if k != "source_id"}
    items: list[dict] = []
    for r in changed + fresh:
        norm = r.get("normalized") or {}
        item = {
            "source": r["source"],
            "source_id": r["source_id"],
            "content_hash": r.get("content_hash"),
            "name": norm.get("name"),
            "category": norm.get("category"),
            "region": f"{norm.get('region') or ''} {norm.get('district') or ''}".strip(),
            "recruit_status": r.get("recruit_status"),
            "deadline": norm.get("deadline_text"),
            "url": norm.get("url"),
            "views": (norm.get("extra") or {}).get("views"),
            "original": pipeline._item_for_refine(norm),  # noqa: SLF001 — 같은 패키지, MCP 와 모양을 맞춘다
        }
        if r.get("prev_normalized"):
            item["update_of"] = {
                "reason": "rules" if (r["prev_normalized"] or {}).get("_requeue") == "rules" else "source",
                "changes": pipeline.diff_normalized(r["prev_normalized"], norm),
                "previous_refined": live.get((r["source"], r["source_id"])) or r.get("refined"),
            }
        items.append(item)
    return items


def _guide_items(limit: int) -> list[dict]:
    """공개 글의 해설 — 해설이 없는 글(missing_guide)과 후기를 확인한 지 오래된 글(stale_reviews).
    guide 가 함께 실리므로 피클은 받은 guide 에 바꿀 칸만 고쳐 guide_patch 로 돌려주면 된다."""
    if limit <= 0:
        return []
    out: list[dict] = []
    seen: set[str] = set()
    for bucket, reason in (
        (pipeline.guide_next(limit), "missing_guide"),
        (pipeline.guide_next(limit, refresh=True), "stale_reviews"),
    ):
        for it in bucket.get("items") or []:
            pid = it.get("id")
            if not pid or pid in seen:
                continue
            seen.add(pid)
            out.append(
                {
                    "program_id": pid,
                    "name": it.get("name"),
                    "reason": reason,
                    "region": it.get("region"),
                    "district": it.get("district"),
                    "guide": it.get("guide"),
                    "guide_hash": fingerprint(it.get("guide")),
                    "refined": it.get("refined"),
                    "original": it.get("original"),
                }
            )
    return out


def _evidence(item: dict) -> dict:
    """후기 후보·수요 — 피클이 읽을 글을 미리 받아 둔다. 키가 없거나 실패하면 비워 두고 계속한다.

    대기열 파일은 매일 커밋되므로 본문은 2,000자·후보 3건으로 줄인다 (규칙 9항도 최대 3개만 쓴다).
    """
    out: dict = {}
    name = item.get("name")
    if not name:
        return out
    try:
        found = reviews.reviews_search(name, item.get("region") or None, limit=3, max_chars=2000)
        out["reviews"] = {
            "queries": found.get("queries"),
            "searched": found.get("searched"),
            "candidates": found.get("candidates"),
            "excluded": found.get("excluded"),
        }
    except Exception as e:  # noqa: BLE001 — 후기 없이도 가공은 진행한다
        out["reviews"] = {"error": str(e)[:200]}
    try:
        out["blog_posts"] = reviews.blog_total(name)
    except Exception:  # noqa: BLE001
        out["blog_posts"] = None
    return out


def build_pending(limit: int = 20, guides: int = 3, with_evidence: bool = True, include_rules: bool = True) -> dict:
    """Stage 1 이 커밋할 대기열. DB 를 읽기만 한다."""
    items = _refine_items(max(1, limit))
    guide_items = _guide_items(max(0, guides))
    if with_evidence:
        for it in items + guide_items:
            it["evidence"] = _evidence(it)
    payload: dict = {
        "schema": PENDING_SCHEMA,
        "generated_at": _now_utc(),
        "db": config.db_target(),
        "counts": {
            "exported": len(items),
            "updates": sum(1 for it in items if it.get("update_of")),
            "guides": len(guide_items),
            "pending_normalized": len(store.staging_select("normalized", None, limit=1000, select="source_id")),
        },
        "items": items,
        "guides": guide_items,
        "how_to": (
            "각 item 의 original·update_of·evidence 를 읽고 규칙(payload.rules)대로 쓴 뒤, "
            "source·source_id·content_hash 를 그대로 달아 pipeline/queue/refined_ready.json 으로 커밋한다. "
            "해설은 guides[] 에 {program_id, guide_hash, guide | guide_patch} 로. "
            "원문이 얇거나 수요가 모자라 가공하지 않을 건은 빼면 된다 — 대기열에 그대로 남아 다음 실행이 다시 내보낸다."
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
    if data.get("schema") not in (None, PENDING_SCHEMA, READY_SCHEMA):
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
        row = store.program_get(pid)
        if row is None:
            errors.append({**label, "error": "그 id 의 글이 없다"})
            continue
        current = row.get("guide")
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
        if not dry_run:
            store.programs_update(pid, {"guide": guide})
        applied.append({**label, "dry_run": dry_run})
    return {"applied": applied, "skipped": skipped, "errors": errors}


def apply_payload(payload: dict, dry_run: bool = False) -> dict:
    """Stage 3 — refined_ready.json 을 DB 에 반영한다. 건마다 다시 확인하므로 몇 번 돌려도 안전하다."""
    items = payload.get("items") or []
    guides = payload.get("guides") or []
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
        if dry_run:
            row = store.staging_get(src, sid)
            ok = bool(row) and row.get("stage") == "normalized" and row.get("content_hash") == h
            (applied if ok else skipped).append({**label, "why": "would_apply" if ok else _skip_reason(src, sid, h)})
            continue
        if store.staging_apply_refined(src, sid, h, refined):
            applied.append(label)
        else:
            skipped.append({**label, "why": _skip_reason(src, sid, h)})

    published: dict = {}
    if applied:
        keys = [(a["source"], a["source_id"]) for a in applied]
        published = pipeline.publish_keys(keys, dry_run=dry_run)
    guide_result = _apply_guides(guides, dry_run)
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
        },
        "published": published.get("counts", {}),
        "applied": applied,
        "skipped": skipped,
        "errors": errors,
        "guides": guide_result,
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
    ]
    if result.get("skipped"):
        lines += ["", "**건너뛴 건**", ""]
        for s in result["skipped"][:20]:
            lines.append(f"- `{s.get('source')}/{s.get('source_id')}` — {s.get('why')}")
    if result.get("errors"):
        lines += ["", "**오류**", ""]
        for e in result["errors"][:20]:
            lines.append(f"- `{e.get('source')}/{e.get('source_id') or e.get('program_id')}` — {e.get('error')}")
    return "\n".join(lines) + "\n"


def pending_summary_markdown(payload: dict) -> str:
    c = payload.get("counts", {})
    lines = [
        "### 2차 가공 대기열",
        "",
        f"- 내보냄: **{c.get('exported', 0)}건** (원문이 바뀐 건 {c.get('updates', 0)})",
        f"- 해설 대상: {c.get('guides', 0)}건",
        f"- 대기 전체(normalized): {c.get('pending_normalized', 0)}건",
    ]
    for it in (payload.get("items") or [])[:10]:
        flag = " · 갱신" if it.get("update_of") else ""
        lines.append(f"- `{it.get('source')}/{it.get('source_id')}` {it.get('name')}{flag}")
    if c.get("exported", 0) > 10:
        lines.append(f"- … 외 {c['exported'] - 10}건 (파일 참고)")
    return "\n".join(lines) + "\n"
