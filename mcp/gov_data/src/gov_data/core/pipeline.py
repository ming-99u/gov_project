"""수집(①) → 1차 가공(②) → staging → [Claude 2차 가공(③)] → 저장(④)."""

from __future__ import annotations

from collections import Counter
from datetime import date, timedelta

from . import http, store
from . import normalize as n
from .adapter import NormalizedProgram, SourceAdapter, load_sources

RECRUIT_MODES = {
    "open": {"open", "always", "unknown"},  # 지금 신청 가능 (상시·기간불명 포함)
    "dated": {"open"},  # 신청기간이 명시된 모집중만
    "open_upcoming": {"open", "always", "unknown", "upcoming"},
    "all": {"open", "always", "unknown", "upcoming", "closed"},
}
TEXT_LIMIT = 3000
REFINED_REQUIRED = ("summary", "target", "amount", "apply_method", "deadline", "content_html")

# ── 상세 해설(programs.guide) — 선택 필드. 규격: docs/refine-rules.md 6항, 웹 lib/program-guide.ts
GUIDE_QUICK_KEYS = ("who", "amount", "when", "where")
GUIDE_LIST_LIMITS = {"checklist": (8, 150), "documents": (10, 120), "mistakes": (5, 250)}


def clean_guide(raw) -> tuple[dict | None, list[str]]:
    """guide 를 규격대로 거른다. (정리된 guide 또는 None, 문제 목록)
    모르는 키·빈 값은 버리고, 길이 초과는 오류로 돌려 다시 쓰게 한다 (자르면 문장이 깨진다)."""
    if raw in (None, "", {}):
        return None, []
    if not isinstance(raw, dict):
        return None, ["guide 는 객체여야 함"]
    errs: list[str] = []
    out: dict = {}

    def text(v, limit: int, where: str) -> str | None:
        if not isinstance(v, str) or not v.strip():
            return None
        v = v.strip()
        if len(v) > limit:
            errs.append(f"{where} 가 {limit}자를 넘음({len(v)}자)")
            return None
        if "<" in v or "**" in v:
            errs.append(f"{where} 에 HTML·마크다운 기호 금지")
            return None
        return v

    q = raw.get("quick")
    if q is not None:
        if not isinstance(q, dict):
            errs.append("guide.quick 은 객체여야 함")
        else:
            quick = {k: t for k in GUIDE_QUICK_KEYS if (t := text(q.get(k), 200, f"quick.{k}"))}
            if len(quick) >= 3:
                out["quick"] = quick
            elif quick:
                errs.append("guide.quick 은 who·amount·when·where 중 3개 이상")
    for key, (max_n, each) in GUIDE_LIST_LIMITS.items():
        v = raw.get(key)
        if v is None:
            continue
        if not isinstance(v, list):
            errs.append(f"guide.{key} 는 문자열 배열이어야 함")
            continue
        items = [t for i, x in enumerate(v) if (t := text(x, each, f"{key}[{i}]"))]
        if len(items) > max_n:
            errs.append(f"guide.{key} 는 최대 {max_n}개")
        elif items:
            out[key] = items
    for key, fields, max_n in (("compare", ("name", "diff"), 4), ("faq", ("q", "a"), 10)):
        v = raw.get(key)
        if v is None:
            continue
        if not isinstance(v, list):
            errs.append(f"guide.{key} 는 객체 배열이어야 함")
            continue
        limits = {"name": 60, "diff": 300, "q": 120, "a": 600}
        items = []
        for i, x in enumerate(v):
            if not isinstance(x, dict):
                errs.append(f"{key}[{i}] 는 객체여야 함")
                continue
            vals = {f: text(x.get(f), limits[f], f"{key}[{i}].{f}") for f in fields}
            if all(vals.values()):
                if key == "compare" and isinstance(x.get("slug"), str) and x["slug"].strip():
                    vals["slug"] = x["slug"].strip()[:200]
                items.append(vals)
        if len(items) > max_n:
            errs.append(f"guide.{key} 는 최대 {max_n}개")
        elif items:
            out[key] = items
    return (out or None), errs


def adapters(source: str = "all") -> list[SourceAdapter]:
    reg = load_sources()
    if source in ("all", "", None):
        return [cls() for cls in reg.values() if cls.enabled()]
    names = [s.strip() for s in source.split(",")]
    unknown = [s for s in names if s not in reg]
    if unknown:
        raise ValueError(f"알 수 없는 출처: {unknown}. 사용 가능: {list(reg)}")
    out = []
    for s in names:
        cls = reg[s]
        if not cls.implemented:
            raise ValueError(f"{s} 는 아직 구현 전입니다: {cls.notes}")
        if cls.missing_env():
            raise ValueError(f"{s} 에 필요한 환경변수 없음: {cls.missing_env()}")
        out.append(cls())
    return out


def list_sources() -> list[dict]:
    reg = load_sources()
    try:
        state = store.sync_get()
    except Exception as e:  # noqa: BLE001
        state = {"_error": {"last_error": str(e)}}
    out = []
    for name, cls in reg.items():
        st = state.get(name, {})
        out.append(
            {
                "source": name,
                "label": cls.label,
                "enabled": cls.enabled(),
                "implemented": cls.implemented,
                "missing_env": cls.missing_env(),
                "has_detail_api": cls.has_detail,
                "last_success": st.get("last_success"),
                "last_error": st.get("last_error"),
                "notes": cls.notes,
            }
        )
    if "_error" in state:
        out.append({"source": "_sync_state", "error": state["_error"]["last_error"]})
    return out


def _parse_date(v: str | None) -> date | None:
    if not v:
        return None
    d = n.ymd(v)
    if not d:
        raise ValueError(f"날짜 형식 오류: {v} (YYYY-MM-DD)")
    return d


def _staging_row(p: NormalizedProgram, raw: dict, h: str, stage: str, item_date: date | None) -> dict:
    return {
        "source": p.source,
        "source_id": p.source_id,
        "normalized": p.to_json(),
        "raw": raw,
        "content_hash": h,
        "stage": stage,
        "recruit_status": p.recruit_status,
        "item_date": item_date.isoformat() if item_date else None,
        "collected_at": store.now_iso(),
        "error": None,
        "refined": None,
    }


def _sample(p: NormalizedProgram) -> dict:
    return {
        "source_id": p.source_id,
        "name": p.name,
        "category": p.category,
        "region": f"{p.region} {p.district}".strip(),
        "recruit_status": p.recruit_status,
        "deadline": p.deadline_text,
        "updated": (p.source_updated_at or p.registered_at or "").__str__(),
        "url": p.url,
    }


def collect(
    source: str = "all",
    since: str | None = None,
    until: str | None = None,
    recruit: str = "open",
    dry_run: bool = False,
    max_details: int = 300,
    max_pages: int = 100,
) -> dict:
    if recruit not in RECRUIT_MODES:
        raise ValueError(f"recruit 은 {list(RECRUIT_MODES)} 중 하나")
    allowed = RECRUIT_MODES[recruit]
    since_d, until_d = _parse_date(since), _parse_date(until)
    incremental = since_d is None
    state = {} if dry_run and not incremental else store.sync_get()
    report: dict = {
        "mode": "증분" if incremental else "기간지정",
        "recruit": recruit,
        "dry_run": dry_run,
        "sources": [],
    }
    detail_budget = max_details

    for ad in adapters(source):
        res = Counter()
        samples: list[dict] = []
        eff_since = since_d
        if incremental:
            last = (state.get(ad.name) or {}).get("last_success")
            # 저장된 날짜를 못 읽으면(None) 어제부터 — None - timedelta 오류 방지
            eff_since = ((n.ymd(last) if last else None) or n.today()) - timedelta(days=1)
        calls_before = http.CALLS[ad.name]
        entry = {
            "source": ad.name,
            "label": ad.label,
            "since": eff_since.isoformat() if eff_since else None,
            "until": until_d.isoformat() if until_d else None,
        }
        try:
            # 0) 이전 실행에서 상세조회를 못 한 건 먼저 이어서 처리
            if ad.has_detail and not dry_run:
                for row in store.staging_select("pending_detail", ad.name, limit=detail_budget):
                    if detail_budget <= 0:
                        break
                    p = NormalizedProgram(
                        **{
                            **row["normalized"],
                            **{
                                k: n.ymd(row["normalized"].get(k))
                                for k in ("application_start", "application_end", "registered_at", "source_updated_at")
                            },
                        }
                    )
                    detail_budget -= 1
                    p = ad.merge_detail(p, ad.fetch_detail(p.source_id) or {})
                    stage = "normalized" if p.recruit_status in allowed else "filtered"
                    store.staging_patch(
                        ad.name,
                        p.source_id,
                        {"normalized": p.to_json(), "stage": stage, "recruit_status": p.recruit_status},
                    )
                    res["resumed_detail"] += 1
                    res[f"→{stage}"] += 1

            # 1) 목록 수집 + 기간 필터
            items = []
            for item in ad.iter_items(recruit, eff_since, max_pages):
                d = ad.item_date(item)
                if until_d and d and d > until_d:
                    res["skip_after_until"] += 1
                    continue
                items.append((item, d))
            res["listed"] = len(items)

            existing = {} if dry_run else store.staging_existing(ad.name, [ad.item_id(i) for i, _ in items])
            rows = []
            for item, d in items:
                sid = ad.item_id(item)
                h = n.content_hash(item)
                old = existing.get(sid)
                if old and old["content_hash"] == h and old["stage"] != "pending_detail":
                    res["unchanged"] += 1
                    continue
                p = ad.to_normalized(item)
                # 목록 단계에서 모집상태가 확정된 출처는 바로 거른다
                if not p.needs_detail and p.recruit_status not in allowed:
                    res["filtered_recruit"] += 1
                    if not dry_run:
                        rows.append(_staging_row(p, item, h, "filtered", d))
                    continue
                if p.needs_detail:
                    if dry_run:
                        if len(samples) < 3:
                            p = ad.merge_detail(p, ad.fetch_detail(sid) or {})
                        res["would_fetch_detail"] += 1
                    elif detail_budget > 0:
                        detail_budget -= 1
                        p = ad.merge_detail(p, ad.fetch_detail(sid) or {})
                    else:
                        rows.append(_staging_row(p, item, h, "pending_detail", d))
                        res["pending_detail"] += 1
                        continue
                    if not p.needs_detail and p.recruit_status not in allowed:
                        res["filtered_recruit"] += 1
                        if not dry_run:
                            rows.append(_staging_row(p, item, h, "filtered", d))
                        continue
                res["changed" if old else "new"] += 1
                res[f"status:{p.recruit_status}"] += 1
                if len(samples) < 3:
                    samples.append(_sample(p))
                if not dry_run:
                    rows.append(_staging_row(p, item, h, "normalized", d))
            if rows:
                store.staging_upsert(rows)
            if not dry_run and until_d is None:
                store.sync_set(
                    ad.name, {"last_success": store.now_iso(), "last_since": entry["since"], "last_error": None}
                )
            entry["ok"] = True
        except Exception as e:  # noqa: BLE001 — 한 출처 실패해도 나머지 계속
            entry["ok"] = False
            entry["error"] = str(e)
            if not dry_run:
                try:
                    store.sync_set(ad.name, {"last_error": str(e)[:500]})
                except Exception:  # noqa: BLE001
                    pass
        entry["counts"] = dict(res)
        entry["api_calls"] = http.CALLS[ad.name] - calls_before
        entry["samples"] = samples
        report["sources"].append(entry)
    report["detail_budget_left"] = detail_budget
    return report


def staging_status() -> dict:
    rows = store.staging_counts()
    by = Counter((r["source"], r["stage"]) for r in rows)
    out: dict = {}
    for (src, stage), c in sorted(by.items()):
        out.setdefault(src, {})[stage] = c
    return {"total": len(rows), "by_source": out}


def _trim(v):
    if isinstance(v, str) and len(v) > TEXT_LIMIT:
        return v[:TEXT_LIMIT] + " …(이하 생략)"
    return v


def staging_next(limit: int = 10, source: str | None = None, recruit: str = "all") -> dict:
    limit = max(1, min(limit, 30))
    rows = store.staging_select(
        "normalized",
        source,
        limit=limit,
        recruit=None if recruit == "all" else sorted(RECRUIT_MODES[recruit]),
        select="source,source_id,normalized",
    )
    items = []
    for r in rows:
        p = r["normalized"]
        items.append({k: _trim(v) for k, v in p.items() if k not in ("needs_detail",)})
    remaining = len(store.staging_select("normalized", source, limit=1000, select="source_id"))
    return {"count": len(items), "remaining_including_these": remaining, "items": items}


def staging_save_refined(items: list[dict]) -> dict:
    ok, errors = 0, []
    for it in items:
        src, sid = it.get("source"), it.get("source_id")
        missing = [k for k in REFINED_REQUIRED if not str(it.get(k) or "").strip()]
        if not src or not sid:
            errors.append({"item": it.get("name"), "error": "source, source_id 필수"})
            continue
        if missing:
            errors.append({"source_id": sid, "error": f"필수 항목 누락: {missing}"})
            continue
        cat = it.get("category")
        if cat and cat not in n.CATEGORIES:
            errors.append({"source_id": sid, "error": f"category 는 {n.CATEGORIES} 중 하나"})
            continue
        refined = {k: it.get(k) for k in (*REFINED_REQUIRED, "category", "refine_notes")}
        guide, guide_errs = clean_guide(it.get("guide"))
        if guide_errs:
            errors.append({"source_id": sid, "error": f"guide 규격 오류: {guide_errs}"})
            continue
        if guide:
            refined["guide"] = guide
        store.staging_patch(src, sid, {"refined": refined, "stage": "refined", "refined_at": store.now_iso()})
        ok += 1
    return {"saved": ok, "errors": errors}


def _program_row(norm: dict, ref: dict) -> dict:
    eligibility = "\n".join(filter(None, [norm.get("target_raw"), norm.get("criteria_raw")]))
    return {
        "name": norm["name"],
        "category": ref.get("category") or norm.get("category") or "기타복지",
        "target": ref["target"],
        "amount": ref["amount"],
        "apply_method": ref["apply_method"],
        "deadline": ref["deadline"],
        "url": norm.get("url"),
        "content_html": ref["content_html"],
        "registered_at": norm.get("registered_at") or "",
        "collected_at": n.today().isoformat(),
        "region": norm.get("region") or "전국",
        "district": norm.get("district") or "",
        "source": norm["source"],
        "source_id": norm["source_id"],
        "summary": ref["summary"],
        "provider_name": norm.get("provider_name"),
        "managing_agency": norm.get("managing_agency"),
        "contact": norm.get("contact"),
        "benefit_type": norm.get("benefit_type"),
        "eligibility_text": eligibility or None,
        "application_start": norm.get("application_start"),
        "application_end": norm.get("application_end"),
        "source_updated_at": norm.get("source_updated_at"),
        # guide 는 있을 때만 — 없으면 키를 빼서 이미 채운 해설을 지우지 않는다
        **({"guide": ref["guide"]} if ref.get("guide") else {}),
    }


def publish(source: str | None = None, limit: int = 500, dry_run: bool = False) -> dict:
    rows = store.staging_select("refined", source, limit=limit, select="source,source_id,normalized,refined")
    by_src: dict[str, list[dict]] = {}
    for r in rows:
        by_src.setdefault(r["source"], []).append(r)
    result = Counter()
    preview = []
    for src, group in by_src.items():
        existing = store.programs_existing(src, [g["source_id"] for g in group])
        inserts = []
        for g in group:
            row = _program_row(g["normalized"], g["refined"])
            old = existing.get(g["source_id"])
            if len(preview) < 3:
                preview.append(
                    {"action": "update" if old else "insert", "name": row["name"], "summary": row["summary"]}
                )
            if dry_run:
                result["would_update" if old else "would_insert"] += 1
                continue
            if old:
                store.programs_update(old["id"], row)  # status·slug·elig_* 는 건드리지 않음
                result["updated"] += 1
            else:
                inserts.append({**row, "status": "published", "slug": n.slug(row["name"], src, g["source_id"])})
        if inserts:
            store.programs_insert(inserts)
            result["inserted"] += len(inserts)
        if not dry_run:
            for g in group:
                store.staging_patch(src, g["source_id"], {"stage": "published", "published_at": store.now_iso()})
    return {"dry_run": dry_run, "counts": dict(result), "preview": preview}


def cleanup_expired(dry_run: bool = True) -> dict:
    sources = list(load_sources())
    rows = store.programs_expired(n.today().isoformat(), sources)
    if not dry_run and rows:
        store.programs_delete([r["id"] for r in rows])
    return {
        "dry_run": dry_run,
        "expired": len(rows),
        "examples": [
            {"name": r["name"], "source": r["source"], "application_end": r["application_end"]} for r in rows[:5]
        ],
    }


# ── 이미 공개된 사업의 상세 해설 채우기 (guide 백필) ─────────────
def guide_next(limit: int = 10, category: str | None = None) -> dict:
    """해설(guide)이 없는 공개 사업을, 해설을 쓸 근거(2차 가공 필드 + 원문)와 함께 돌려준다.
    2차 가공이 끝난(summary 있는) 사업부터, 같은 조건이면 최근 수집 순."""
    rows = store.programs_without_guide(min(max(limit, 1), 20), category)
    by_src: dict[str, list[str]] = {}
    for r in rows:
        if r.get("source") and r.get("source_id"):
            by_src.setdefault(r["source"], []).append(r["source_id"])
    originals: dict[tuple[str, str], dict] = {}
    for src, ids in by_src.items():
        for sid, norm in store.staging_normalized(src, ids).items():
            originals[(src, sid)] = norm
    items = []
    for r in rows:
        norm = originals.get((r.get("source"), r.get("source_id"))) or {}
        items.append(
            {
                "id": r["id"],
                "name": r["name"],
                "category": r.get("category"),
                "refined": {k: r.get(k) for k in ("summary", "target", "amount", "apply_method", "deadline")},
                "original": {
                    k: v for k, v in norm.items() if k.endswith("_raw") or k in ("url", "contact", "managing_agency")
                },
            }
        )
    return {"count": len(items), "items": items}


def guide_save(items: list[dict]) -> dict:
    """guide_next 로 받은 사업의 해설 저장. 각 item: {id, guide}. 규격 오류가 있으면 저장하지 않는다."""
    ok, errors = 0, []
    for it in items:
        pid = it.get("id")
        guide, errs = clean_guide(it.get("guide"))
        if not pid:
            errors.append({"item": it.get("name"), "error": "id 필수"})
        elif errs:
            errors.append({"id": pid, "error": errs})
        elif not guide:
            errors.append({"id": pid, "error": "guide 가 비어 있음"})
        else:
            store.programs_update(pid, {"guide": guide})
            ok += 1
    return {"saved": ok, "errors": errors}
