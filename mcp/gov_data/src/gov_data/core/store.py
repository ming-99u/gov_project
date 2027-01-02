"""Supabase(PostgREST) 접근. service_role 키로 programs / program_staging / sync_state 만 다룬다."""

from __future__ import annotations

import re
from datetime import UTC, datetime

import httpx

from . import config

_client: httpx.Client | None = None


def _c() -> httpx.Client:
    global _client
    if _client is None:
        url = config.require("SUPABASE_URL").rstrip("/")
        key = config.require("SUPABASE_SERVICE_KEY")
        _client = httpx.Client(
            base_url=f"{url}/rest/v1",
            timeout=60,
            headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        )
    return _client


class StoreError(RuntimeError):
    pass


def _check(r: httpx.Response) -> httpx.Response:
    if r.status_code >= 400:
        raise StoreError(f"Supabase {r.status_code}: {r.text[:300]}")
    return r


def _in(values) -> str:
    quoted = ",".join('"' + str(v).replace('"', "") + '"' for v in values)
    return f"in.({quoted})"


def now_iso() -> str:
    return datetime.now(UTC).isoformat()


# ── 상세 블록 컬럼 (migration 022) ─────────────────────────
# 아직 022 를 적용하지 않은 DB 에서는 이 컬럼들이 없다. 그때는 **컬럼만 빼고** 저장하고 값은 guide(jsonb)
# 안에 그대로 남긴다 — 웹은 컬럼 → guide 순으로 읽으므로(migration 022 주석) 화면은 그대로 뜬다.
DETAIL_COLUMNS = ("pitfalls", "year_changes", "self_check_items", "checklist_docs")
_detail_columns_missing = False


def detail_columns_missing() -> bool:
    """이번 프로세스에서 상세 블록 컬럼이 없다고 판명됐는지 — 결과(dict)에 남겨 사람이 마이그레이션을 알게 한다."""
    return _detail_columns_missing


# ── 소프트 딜리트 컬럼 (migration 023) ─────────────────────
# 마감 정리는 글을 지우지 않고 status='expired' 로 내린다. deleted_at 은 **언제 내렸는지**로, 영구 삭제
# 유예(기본 30일)를 이 값으로 센다. 023 이전 DB 에는 이 컬럼이 없다 — 그때는 status 만 바꿔 숨기고
# (영구 삭제 기준은 신청 종료일로 대체) 결과에 남겨 사람이 마이그레이션을 실행하게 한다.
SOFT_DELETE_COLUMN = "deleted_at"
_soft_delete_columns_missing = False


def soft_delete_columns_missing() -> bool:
    """이번 프로세스에서 deleted_at 컬럼이 없다고 판명됐는지 (023 마이그레이션 전)."""
    return _soft_delete_columns_missing


# ── 자격 요건의 선택 컬럼 (migration 028) ─────────────────
# 공고문에만 적힌 요건(elig_needs_check). 028 이전 DB 에는 없다 — 그때는 이 칸만 빼고 저장하고
# 결과에 남긴다. 빼고 저장해도 웹·파이프라인은 그대로 돌고, 알림·판정이 '확인 필요'를 놓칠 뿐이다.
ELIG_OPTIONAL_COLUMNS = ("elig_needs_check",)
_needs_check_column_missing = False


def needs_check_column_missing() -> bool:
    """이번 프로세스에서 elig_needs_check 컬럼이 없다고 판명됐는지 (028 마이그레이션 전)."""
    return _needs_check_column_missing


def _is_unknown_column(exc: StoreError, columns: tuple[str, ...] = DETAIL_COLUMNS) -> bool:
    """PostgREST 가 '없는 컬럼' 으로 거절했는지 (PGRST204 / column ... does not exist)."""
    text = str(exc).lower()
    if "pgrst204" in text or "does not exist" in text or "could not find the" in text:
        return any(col in text for col in columns)
    return False


def _without_detail_columns(fields: dict) -> dict:
    """아직 없는 선택 컬럼(상세 블록·elig_needs_check)만 빼고 남긴다."""
    return {k: v for k, v in fields.items() if k not in (*DETAIL_COLUMNS, *ELIG_OPTIONAL_COLUMNS)}


# ── staging ─────────────────────────────────────
def staging_existing(source: str, ids: list[str]) -> dict[str, dict]:
    """수집 대상의 저장 상태. normalized 는 공개 중(published)인 행에만 붙여 온다 — 변경 이력 비교용이고, 전부 가져오면 응답이 너무 크다."""
    out: dict[str, dict] = {}
    for i in range(0, len(ids), 150):
        chunk = ids[i : i + 150]
        r = _check(
            _c().get(
                "/program_staging",
                params={"select": "source_id,content_hash,stage", "source": f"eq.{source}", "source_id": _in(chunk)},
            )
        )
        out.update({row["source_id"]: row for row in r.json()})
    published = [sid for sid, row in out.items() if row.get("stage") == "published"]
    for i in range(0, len(published), 150):
        r = _check(
            _c().get(
                "/program_staging",
                params={
                    "select": "source_id,normalized,raw_detail",
                    "source": f"eq.{source}",
                    "source_id": _in(published[i : i + 150]),
                },
            )
        )
        for row in r.json():
            out[row["source_id"]]["normalized"] = row.get("normalized")
            out[row["source_id"]]["raw_detail"] = row.get("raw_detail")
    return out


def staging_upsert(rows: list[dict]) -> int:
    for i in range(0, len(rows), 200):
        _check(
            _c().post(
                "/program_staging",
                params={"on_conflict": "source,source_id"},
                headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
                json=rows[i : i + 200],
            )
        )
    return len(rows)


def staging_select(
    stage: str,
    source: str | None = None,
    limit: int = 10,
    order: str = "collected_at.asc",
    select: str = "*",
    recruit: list[str] | None = None,
    extra: dict[str, str] | None = None,
) -> list[dict]:
    params = {"select": select, "stage": f"eq.{stage}", "order": order, "limit": str(limit), **(extra or {})}
    if source:
        params["source"] = f"eq.{source}"
    if recruit:
        params["recruit_status"] = _in(recruit)
    return _check(_c().get("/program_staging", params=params)).json()


def staging_get(source: str, source_id: str) -> dict | None:
    r = _check(
        _c().get(
            "/program_staging",
            params={"source": f"eq.{source}", "source_id": f"eq.{source_id}", "limit": "1"},
        )
    )
    rows = r.json()
    return rows[0] if rows else None


def staging_patch(source: str, source_id: str, fields: dict) -> None:
    _check(
        _c().patch(
            "/program_staging",
            params={"source": f"eq.{source}", "source_id": f"eq.{source_id}"},
            headers={"Prefer": "return=minimal"},
            json=fields,
        )
    )


def staging_apply_refined(source: str, source_id: str, expected_hash: str, refined: dict) -> int:
    """2차 가공 결과를 **조건부로** 쓴다 — 아직 normalized 이고 원문 지문이 그대로일 때만.

    조건을 서버(PATCH 의 filter)에 걸어 한 번에 처리하므로, 확인과 쓰기 사이에 클로드 데스크톱이
    먼저 가져간 건을 덮어쓸 수 없다. 반환값 0 = 누가 먼저 처리했거나 원문이 바뀌었다 → 조용히 건너뛴다.
    """
    if not expected_hash:
        raise StoreError("content_hash 없이 2차 가공 결과를 쓸 수 없습니다 (어느 원문을 고친 것인지 알 수 없음)")
    r = _check(
        _c().patch(
            "/program_staging",
            params={
                "source": f"eq.{source}",
                "source_id": f"eq.{source_id}",
                "stage": "eq.normalized",
                "content_hash": f"eq.{expected_hash}",
            },
            headers={"Prefer": "return=representation"},
            json={"refined": refined, "stage": "refined", "refined_at": now_iso()},
        )
    )
    return len(r.json() or [])


# ── 영구 스킵 (migration 025) ─────────────────────────────
# 2차 가공에서 뺀 건은 `stage='skipped'` 로 내린다 — `filtered`(모집 상태로 걸러진 건)와 구분해야
# 수집의 `_reopen_upcoming` 이나 `staging_requeue` 가 다시 올리지 않는다. 사유·시각은 025 컬럼에 남기고,
# 025 이전 DB 에서는 stage 만 바꾼다(스킵은 마이그레이션 없이도 동작).
SKIP_COLUMNS = ("skipped_at", "skipped_reason")
_skip_columns_missing = False


def skip_columns_missing() -> bool:
    """이번 프로세스에서 스킵 사유 컬럼이 없다고 판명됐는지 (025 마이그레이션 전)."""
    return _skip_columns_missing


def staging_skip(source: str, source_id: str, expected_hash: str, reason: str | None = None) -> int:
    """2차 가공에서 뺀 건을 **조건부로** 영구 스킵한다 — 아직 normalized 이고 원문 지문이 그대로일 때만.

    반환값 0 = 누가 먼저 처리했거나(이미 skipped·refined·published) 원문이 바뀌었다 → 조용히 건너뛴다.
    원문이 바뀌면 `collect` 가 새 지문으로 stage 를 다시 정하므로, 스킵은 '그 원문에 대한 판단' 이 된다.
    """
    global _skip_columns_missing
    if not expected_hash:
        raise StoreError("content_hash 없이 스킵할 수 없습니다 (어느 원문에 대한 판단인지 알 수 없음)")
    params = {
        "source": f"eq.{source}",
        "source_id": f"eq.{source_id}",
        "stage": "eq.normalized",
        "content_hash": f"eq.{expected_hash}",
    }
    fields: dict = {"stage": "skipped", "skipped_at": now_iso(), "skipped_reason": (reason or "")[:500] or None}
    try:
        r = _check(
            _c().patch("/program_staging", params=params, headers={"Prefer": "return=representation"}, json=fields)
        )
    except StoreError as exc:
        if not _is_unknown_column(exc, SKIP_COLUMNS):
            raise
        # 025 이전 DB — stage 만 바꾼다
        _skip_columns_missing = True
        r = _check(
            _c().patch(
                "/program_staging",
                params=params,
                headers={"Prefer": "return=representation"},
                json={"stage": "skipped"},
            )
        )
    return len(r.json() or [])


def staging_unskip(source: str, source_id: str) -> int:
    """스킵을 푼다 — `skipped` 인 행만 `normalized` 로 되돌린다(사유·시각은 지운다). 반환값 0 = 스킵 상태가 아니다."""
    global _skip_columns_missing
    params = {"source": f"eq.{source}", "source_id": f"eq.{source_id}", "stage": "eq.skipped"}
    fields: dict = {"stage": "normalized", "skipped_at": None, "skipped_reason": None}
    try:
        r = _check(
            _c().patch("/program_staging", params=params, headers={"Prefer": "return=representation"}, json=fields)
        )
    except StoreError as exc:
        if not _is_unknown_column(exc, SKIP_COLUMNS):
            raise
        _skip_columns_missing = True
        r = _check(
            _c().patch(
                "/program_staging",
                params=params,
                headers={"Prefer": "return=representation"},
                json={"stage": "normalized"},
            )
        )
    return len(r.json() or [])


def staging_hold_duplicate(source: str, source_id: str, reason: str) -> int:
    """2차 가공을 마친(refined) 건이 다른 출처의 같은 제도로 이미 공개돼 있을 때 — 공개하지 않고 보류한다.

    2026-12-10: 부산형 산후조리비(정부24)와 부산 산후조리비(복지로)가 나란히 공개됐다. 같은 (source,
    source_id) 로 다시 오면 publish 가 upsert 로 덮으므로, 한 번만 stage='skipped' 로 내리고 사유에
    대표 글 주소를 남긴다. `staging_unskip` 으로 되돌릴 수 있다 (대표 글을 내릴 때 쓴다).
    반환값 0 = 이미 누가 처리했다(공개·스킵) — 조용히 넘어간다.
    """
    global _skip_columns_missing
    params = {"source": f"eq.{source}", "source_id": f"eq.{source_id}", "stage": "eq.refined"}
    fields: dict = {"stage": "skipped", "skipped_at": now_iso(), "skipped_reason": (reason or "")[:500] or None}
    try:
        r = _check(
            _c().patch("/program_staging", params=params, headers={"Prefer": "return=representation"}, json=fields)
        )
    except StoreError as exc:
        if not _is_unknown_column(exc, SKIP_COLUMNS):
            raise
        _skip_columns_missing = True
        r = _check(
            _c().patch(
                "/program_staging",
                params=params,
                headers={"Prefer": "return=representation"},
                json={"stage": "skipped"},
            )
        )
    return len(r.json() or [])


def staging_by_keys(pairs: list[tuple[str, str]], stage: str | None = None, select: str = "*") -> list[dict]:
    """(source, source_id) 목록의 행 — 출처별로 묶어 source_id in (…) 으로 받는다."""
    by_src: dict[str, list[str]] = {}
    for src, sid in pairs:
        by_src.setdefault(src, []).append(sid)
    rows: list[dict] = []
    for src, ids in by_src.items():
        params: dict[str, str] = {"select": select, "source": f"eq.{src}", "source_id": _in(ids)}
        if stage:
            params["stage"] = f"eq.{stage}"
        rows.extend(_check(_c().get("/program_staging", params=params)).json())
    return rows


def staging_count(stage: str, source: str | None = None) -> int | None:
    """단계별 **정확한** 건수 — PostgREST 의 count=exact 헤더만 쓴다(본문은 한 행).

    `staging_select(limit=1000)` 의 길이로 세면 그보다 많이 밀렸을 때 늘 1000 으로 잘려
    백로그가 늘어난 것을 알 수 없다(2026-11-24 실제로 1,000건으로 보였지만 2,600건이 넘었다).
    세지 못하면 None — 부르는 쪽이 예전 방식으로 물러선다.
    """
    params = {"select": "source_id", "stage": f"eq.{stage}", "limit": "1"}
    if source:
        params["source"] = f"eq.{source}"
    try:
        r = _check(_c().get("/program_staging", params=params, headers={"Prefer": "count=exact"}))
    except StoreError:
        return None
    total = str(r.headers.get("content-range", "")).rsplit("/", 1)[-1]
    return int(total) if total.isdigit() else None


def staging_counts() -> list[dict]:
    rows = []
    offset = 0
    while True:
        r = _check(
            _c().get(
                "/program_staging",
                params={"select": "source,stage,recruit_status", "limit": "1000", "offset": str(offset)},
            )
        )
        batch = r.json()
        rows.extend(batch)
        if len(batch) < 1000:
            return rows
        offset += 1000


# ── 원문 전문 저장본 (migration 036 — program_sources) ─────────────
# 첨부에서 뽑은 본문(과 8,000자를 넘는 원문 칸)을 자르지 않고, 조각으로 나눠 둔 표. MCP·피클 대기열(Actions)·
# 클라우드 SQL 이 같은 행을 읽는다. 036 을 아직 적용하지 않은 DB 에는 이 표가 없다 — 그때는 "저장본 없음"으로
# 다뤄(읽기는 빈 값, 쓰기는 건너뜀) 수집·가공이 예전처럼 돈다. 결과에 남겨 사람이 마이그레이션을 알게 한다.
SOURCES_MIGRATION_HINT = "036_program_sources.sql 필요"
_SOURCE_META = "source_id,basis,chars,meta,receipts,refill"  # 본문(parts)을 뺀 칸
_sources_missing = False


def sources_missing() -> bool:
    """이번 프로세스에서 program_sources 표가 없다고 판명됐는지 (036 마이그레이션 전)."""
    return _sources_missing


def _sources(method: str, **kwargs) -> httpx.Response | None:
    """program_sources 요청 — 표가 없으면 None (그 뒤로는 묻지 않는다)."""
    global _sources_missing
    if _sources_missing:
        return None
    try:
        return _check(_c().request(method, "/program_sources", **kwargs))
    except StoreError as exc:
        text = str(exc).lower()
        if "program_sources" in text and ("pgrst205" in text or "does not exist" in text or "could not find" in text):
            _sources_missing = True
            return None
        raise


def sources_meta(source: str, ids: list[str]) -> dict[str, dict]:
    """저장본의 표시 칸(본문 제외) — source_id → {basis, chars, meta, receipts, refill}."""
    out: dict[str, dict] = {}
    for i in range(0, len(ids), 150):
        r = _sources(
            "GET", params={"select": _SOURCE_META, "source": f"eq.{source}", "source_id": _in(ids[i : i + 150])}
        )
        if r is None:
            return {}
        out.update({row["source_id"]: row for row in r.json()})
    return out


def source_get(source: str, source_id: str, select: str = "*") -> dict | None:
    r = _sources(
        "GET", params={"select": select, "source": f"eq.{source}", "source_id": f"eq.{source_id}", "limit": "1"}
    )
    rows = r.json() if r is not None else []
    return rows[0] if rows else None


def source_upsert(row: dict) -> None:
    """저장본 한 건 — 본문이 클 수 있어(최대 60만 자) 한 요청에 한 행만 보낸다.

    제어문자(NUL)는 지우고 보낸다 — PostgREST 가 22P05("\\u0000 cannot be converted to text")로
    한 건을 거절하면 대기열 내보내기 전체가 멈춘다(2026-12-10·12-11 수집 실패). 첨부 추출에서 이미
    걸러지지만, 원문 긴 칸·meta 처럼 다른 길로 들어온 값까지 막는 마지막 그물이다.
    """
    payload = _no_control(row)
    body: dict = payload if isinstance(payload, dict) else dict(row)
    body["updated_at"] = now_iso()
    _sources(
        "POST",
        params={"on_conflict": "source,source_id"},
        headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
        json=body,
    )


_CONTROL_CHARS = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _no_control(value: object) -> object:
    """문자열(과 그 안의 목록·dict)에서 NUL 같은 제어문자를 지운다 — 줄바꿈·탭은 남긴다."""
    if isinstance(value, str):
        return _CONTROL_CHARS.sub("", value)
    if isinstance(value, list):
        return [_no_control(v) for v in value]
    if isinstance(value, dict):
        return {k: _no_control(v) for k, v in value.items()}
    return value


def source_refill_done(source: str, source_id: str) -> None:
    """AI 가 이 전문을 끝까지 읽고 다시 썼다 — 리필 대상에서 뺀다 (표시가 켜진 행만 고친다)."""
    _sources(
        "PATCH",
        params={"source": f"eq.{source}", "source_id": f"eq.{source_id}", "refill": "is.true"},
        headers={"Prefer": "return=minimal"},
        json={"refill": False},
    )


def programs_published_keys() -> list[dict]:
    """공개 글의 출처 키 — 조회수 높은 순. 원문 리필이 대상을 고를 때 쓴다 (수백 건 규모라 한 번에 읽는다)."""
    params = {
        "select": "id,name,source,source_id",
        "status": "in.(published,draft)",
        "source_id": "not.is.null",
        "order": "views.desc.nullslast,collected_at.desc",
        "limit": "5000",
    }
    return _check(_c().get("/programs", params=params)).json()


# ── programs ────────────────────────────────────
def programs_existing(source: str, ids: list[str]) -> dict[str, dict]:
    """이미 공개된 글 — 있음/없음과 함께 지금 본문도 가져온다.

    본문(summary·target·amount·apply_method·content_html)은 2026-12-04 추가했다 — 갱신할 때
    **원문이 짧아져 생긴 후퇴**를 막으려면 기존 길이와 비교해야 한다(pipeline.guard_regressions).
    실제 응답은 '이미 있는 글'만 오므로(새 건은 빠진다) 하루 대기열(80건)에서는 몇십 건 규모다.
    """
    out: dict[str, dict] = {}
    for i in range(0, len(ids), 150):
        r = _check(
            _c().get(
                "/programs",
                params={
                    "select": "id,source_id,slug,status,summary,target,amount,apply_method,content_html",
                    "source": f"eq.{source}",
                    "source_id": _in(ids[i : i + 150]),
                },
            )
        )
        out.update({row["source_id"]: row for row in r.json()})
    return out


def programs_region_scan(limit: int = 3000) -> list[dict]:
    """지역 표기 보정용 — 공개 글의 id·이름·지역·소관기관명만 읽는다 (pipeline.repair_national_regions).

    2026-12-09: 첫만남이용권이 '서울 동작구', 청년 주거급여 분리지급이 '충남' 으로 들어온 것처럼
    법령상 전국 제도가 지자체 취급 때문에 지역이 붙은 글을 하루 한 번 바로잡는다.
    2026-12-17: 중앙부처(provider_name)의 지역 없는 사업과 전남광주통합특별시(광주) 오분류도 고치려고
    provider_name 을 함께 읽는다. 한 번에 읽는 건수는 /open 목록과 같은 규모(현재 700여 건)라 GET 한 번이면 된다.
    2027-01-01: 사업명이 '광주' 로 시작하지 않아도 지원대상(target)이 광주를 말하면 광주 사업이라
    target 도 함께 읽는다.
    2027-01-02: 문의처(contact)·지원내용(amount)·요약(summary)에만 광주 단서가 있는 글을 고치려고 함께 읽는다.
    """
    r = _check(
        _c().get(
            "/programs",
            params={
                "select": "id,name,target,summary,amount,contact,region,district,provider_name,source,source_id,slug",
                "status": "in.(published,draft)",
                "order": "created_at.desc",
                "limit": str(limit),
            },
        )
    )
    return r.json() or []


def programs_without_guide(limit: int, category: str | None = None) -> list[dict]:
    """해설(guide)이 없는 공개 사업 — 2차 가공된 것(summary 있음) 먼저, 최근 수집 순."""
    params = {
        "select": "id,name,category,source,source_id,summary,target,amount,apply_method,deadline",
        "guide": "is.null",
        "status": "in.(published,draft)",
        # 조회수 높은 순, 조회수 없으면 최근 순 (PostgREST 의 summary.nullslast 는 요약 '가나다순'이라 뜻이 달랐다)
        "order": "views.desc.nullslast,collected_at.desc",
        "limit": str(limit),
    }
    if category:
        params["category"] = f"eq.{category}"
    return _check(_c().get("/programs", params=params)).json()


def programs_with_guide(limit: int, category: str | None = None, order: str | None = None) -> list[dict]:
    """해설(guide)이 있는 공개 글 — 상세 위젯 칸이 빈 글을 골라 보강 대상으로 삼는다.

    해설 본문(guide)까지 읽어 코드에서 빈 칸을 판정한다 (guide_detail_next). 022 이전 DB 처럼
    상세 블록 컬럼이 없어도 돌아가도록 컬럼이 아니라 guide(jsonb)를 본다.
    order 를 넘기면 그 순서로 읽는다 — 후기 게시판 백필(community_summary_seed)은 새 글부터 본다.
    """
    params = {
        "select": "id,name,slug,category,region,district,source,source_id,summary,target,amount,apply_method,deadline,guide",
        "guide": "not.is.null",
        "status": "in.(published,draft)",
        "order": order or "views.desc.nullslast,collected_at.desc",
        "limit": str(limit),
    }
    if category:
        params["category"] = f"eq.{category}"
    return _check(_c().get("/programs", params=params)).json()


def program_guide(program_id: str) -> dict | None:
    r = _check(_c().get("/programs", params={"select": "guide", "id": f"eq.{program_id}", "limit": "1"}))
    rows = r.json()
    return rows[0].get("guide") if rows else None


def program_get(program_id: str, select: str = "id,guide") -> dict | None:
    """글 한 건 — 없으면 None. guide 가 비었는지(None)와 글이 없는지를 구분하려고 쓴다."""
    r = _check(_c().get("/programs", params={"select": select, "id": f"eq.{program_id}", "limit": "1"}))
    rows = r.json()
    return rows[0] if rows else None


def programs_live(source: str, ids: list[str]) -> dict[str, dict]:
    """지금 사이트에 실린 가공본 — 공개 글을 고칠 때 이어 쓸 기준 (source_id → 행)."""
    if not ids:
        return {}
    r = _check(
        _c().get(
            "/programs",
            params={
                "select": "source_id,name,category,summary,target,amount,apply_method,deadline,content_html,guide",
                "source": f"eq.{source}",
                "source_id": _in(ids),
            },
        )
    )
    return {row["source_id"]: row for row in r.json()}


def programs_verify_due(limit: int) -> list[dict]:
    """원문을 확인한 지 가장 오래된 공개 글 (collected_at = 화면의 '정보 확인일')."""
    params = {
        "select": "id,name,source,source_id,url,collected_at,link_checked_at",
        "status": "in.(published,draft)",
        "order": "collected_at.asc.nullsfirst",
        "limit": str(limit),
    }
    return _check(_c().get("/programs", params=params)).json()


def programs_audit_rows() -> list[dict]:
    """점검 현황용 — 공개 글 전부의 점검 날짜·본문 (수백 건 규모라 한 번에 읽는다)."""
    params = {
        "select": "id,name,source,region,collected_at,rules_version,link_status,link_checked_at,guide,content_html",
        "status": "in.(published,draft)",
        "limit": "5000",
    }
    return _check(_c().get("/programs", params=params)).json()


def programs_old_rules(version: str, limit: int) -> list[dict]:
    """지금 규칙이 아닌 버전으로 쓴(또는 버전을 모르는) 공개 글 — 오래 확인 안 한 순."""
    params = {
        "select": "id,name,source,source_id,rules_version",
        "status": "in.(published,draft)",
        "or": f"(rules_version.is.null,rules_version.neq.{version})",
        "order": "collected_at.asc.nullsfirst",
        "limit": str(limit),
    }
    return _check(_c().get("/programs", params=params)).json()


def programs_with_reviews(category: str | None = None, limit: int = 1000) -> list[dict]:
    """해설에 웹 후기(guide.reviews)가 실린 공개 글 — 옛 기준 후기를 다시 수집할 대상을 고르는 데 쓴다. 조회수 순."""
    params = {
        "select": "id,name,category,region,district,source,source_id,summary,target,amount,apply_method,deadline,guide",
        "status": "in.(published,draft)",
        "guide->reviews": "not.is.null",
        "order": "views.desc.nullslast,collected_at.desc",
        "limit": str(limit),
    }
    if category:
        params["category"] = f"eq.{category}"
    return _check(_c().get("/programs", params=params)).json()


def programs_review_due(limit: int, category: str | None = None) -> list[dict]:
    """후기를 찾아본 지 가장 오래된 공개 글 — guide.reviews_checked 가 없는 글 먼저, 그 다음 오래된 날짜 순."""
    params = {
        "select": "id,name,category,region,district,source,source_id,summary,target,amount,apply_method,deadline,guide",
        "status": "in.(published,draft)",
        "order": "guide->>reviews_checked.asc.nullsfirst,views.desc.nullslast",
        "limit": str(limit),
    }
    if category:
        params["category"] = f"eq.{category}"
    return _check(_c().get("/programs", params=params)).json()


def programs_review_due_pool(limit: int, category: str | None = None) -> list[dict]:
    """후기 재확인 **후보 풀** — 넉넉히 읽어 부르는 쪽이 0건 글을 먼저 고르게 한다(2026-12-17).

    예전에는 `reviews_checked` 가 오래된 순서로 필요한 만큼만 받아 왔다. 그래서 한 번 찾아봤지만
    후기가 **0건으로 남은 글**(대부분의 지자체 공고)은 날짜만 지나면 계속 뒤로 밀렸고, 후기가 여러 건
    있는 인기 글만 다시 돌았다. 후기 커버리지를 넓히려면 남은 자리에서도 0건 글을 먼저 집어야 해서,
    조회수(views)까지 함께 읽어 후보를 넉넉히 넘긴다(정렬 규칙은 pipeline.review_candidate_order).
    """
    params = {
        "select": "id,name,category,region,district,source,source_id,summary,target,amount,apply_method,deadline,views,guide",
        "status": "in.(published,draft)",
        "order": "guide->>reviews_checked.asc.nullsfirst,views.desc.nullslast",
        "limit": str(min(max(limit, 1), 200)),
    }
    if category:
        params["category"] = f"eq.{category}"
    return _check(_c().get("/programs", params=params)).json()


# ── community_posts (회원 후기·꿀팁, migration 025) ───────────
# 웹(web/lib/community.ts)이 쓰는 표를 파이프라인이 **읽기만** 한다. 025 를 아직 실행하지 않은 DB 에는
# 이 표가 없으므로, 부르는 쪽(pipeline)이 오류를 잡아 "회원 후기 없음" 으로 다룬다 — 본 수집·가공은 그대로 돈다.
COMMUNITY_POST_COLUMNS = (
    "id,program_id,program_name,program_slug,title,content,tip_outcome,tip_duration,tip_docs,created_at,updated_at"
)


def community_reviews_recent(limit: int = 300) -> list[dict]:
    """최근 회원 후기·꿀팁 — 회원이 쓴 공개(is_hidden=false)·후기(review) 중 사업에 붙은 글만, 최근 수정순.
    파이프라인이 올린 웹 후기 글(source_type=web_summary)은 뺀다 — 해설에서 나온 글이 해설로 되돌아가지 않게.

    사이트에 쌓인 회원 후기가 대기열로 다시 올라오는 출발점이다(선순환).
    """
    params = {
        "select": COMMUNITY_POST_COLUMNS,
        "category": "eq.review",
        "source_type": "neq.web_summary",  # 웹 후기 글은 회원 후기가 아니다 — 해설로 되돌아 들어가면 안 된다
        "is_hidden": "eq.false",
        "program_id": "not.is.null",
        "order": "updated_at.desc.nullslast,created_at.desc",
        "limit": str(min(max(limit, 1), 1000)),
    }
    return _check(_c().get("/community_posts", params=params)).json()


def community_reviews_for(program_ids: list[str], per_program: int = 5) -> dict[str, list[dict]]:
    """지정한 사업들의 회원 후기 — 사업별 최신 per_program 건 (대기열에 실을 site_reviews)."""
    out: dict[str, list[dict]] = {}
    ids = [p for p in dict.fromkeys(program_ids) if p]
    per = max(per_program, 1)
    for i in range(0, len(ids), 100):
        chunk = ids[i : i + 100]
        rows = _check(
            _c().get(
                "/community_posts",
                params={
                    "select": COMMUNITY_POST_COLUMNS,
                    "category": "eq.review",
                    "source_type": "neq.web_summary",
                    "is_hidden": "eq.false",
                    "program_id": _in(chunk),
                    "order": "created_at.desc",
                    "limit": str(len(chunk) * per * 4),
                },
            )
        ).json()
        for r in rows:
            pid = r.get("program_id")
            if not pid or len(out.get(pid) or []) >= per:
                continue
            out.setdefault(pid, []).append(r)
    return out


def programs_guides(ids: list[str]) -> dict[str, dict]:
    """id 로 공개 글의 해설·이름·지역을 읽는다 — 회원 후기를 어느 글에 반영할지 정하는 데 쓴다."""
    out: dict[str, dict] = {}
    clean = [p for p in dict.fromkeys(ids) if p]
    for i in range(0, len(clean), 100):
        rows = _check(
            _c().get(
                "/programs",
                params={
                    "select": (
                        "id,name,category,region,district,source,source_id,status,guide,"
                        "summary,target,amount,apply_method,deadline"
                    ),
                    "id": _in(clean[i : i + 100]),
                },
            )
        ).json()
        out.update({r["id"]: r for r in rows if r.get("id")})
    return out


# ── 웹 후기 글 (026·032 — 파이프라인이 후기 게시판을 채운다) ────
# 회원 글과 같은 표를 쓰되 source_type='web_summary' 로 구분한다. **후기 1건이 글 1건**이고(032),
# 어느 후기에서 온 글인지는 source_key(원문 주소의 지문, 화면에 안 나감)로 맞춘다.
# 032 이전 DB 에는 source_key 칸이 없다 — 읽기·쓰기가 StoreError 로 실패하면 부르는 쪽(pipeline)이
# "032 필요" 로 다루고 본 작업은 그대로 진행한다.
#
# 화면에는 '웹 후기' 로 표시된다 — 회원이 쓴 글인 것처럼 꾸미지 않는다. 032 가 이 라벨이 아닌 웹 후기 글을
# 막는 제약을 걸어 두므로, 옛 코드(라벨 '익명(evan)')가 돌아도 글을 옛 모양으로 되돌리지 못한다.
SUMMARY_AUTHOR = "웹 후기"
SUMMARY_COLUMNS = "id,program_id,title,content,is_hidden,author_label,source_key"


def community_summary_rows(program_id: str) -> list[dict]:
    """그 사업의 웹 후기 글 전부 — 먼저 올린 글이 앞에 온다."""
    return _check(
        _c().get(
            "/community_posts",
            params={
                "select": SUMMARY_COLUMNS,
                "program_id": f"eq.{program_id}",
                "source_type": "eq.web_summary",
                "order": "created_at,id",
            },
        )
    ).json()


def community_summary_keys_elsewhere(keys: list[str], program_id: str) -> set[str]:
    """이 원문(source_key)들 가운데 **다른 사업**의 보이는 글이 이미 쓰고 있는 것."""
    clean = [k for k in dict.fromkeys(keys) if k]
    if not clean:
        return set()
    rows = _check(
        _c().get(
            "/community_posts",
            params={
                "select": "source_key",
                "source_type": "eq.web_summary",
                "source_key": _in(clean),
                "program_id": f"neq.{program_id}",
                "is_hidden": "eq.false",
            },
        )
    ).json()
    return {r["source_key"] for r in rows if r.get("source_key")}


def community_summary_all(limit: int = 5000) -> list[dict]:
    """웹 후기 글 전체 [{id,program_id,title,content,is_hidden,author_label,source_key}].

    백필은 이걸로 지금 글과 새로 지을 글을 맞춰 본다. PostgREST 가 한 번에 1000행까지만 주므로 나눠 받는다.
    """
    out: list[dict] = []
    cap = min(max(limit, 1), 5000)
    while len(out) < cap:
        page = min(1000, cap - len(out))
        rows = _check(
            _c().get(
                "/community_posts",
                params={
                    "select": SUMMARY_COLUMNS,
                    "source_type": "eq.web_summary",
                    "program_id": "not.is.null",
                    "order": "created_at,id",
                    "limit": str(page),
                    "offset": str(len(out)),
                },
            )
        ).json()
        out.extend(rows)
        if len(rows) < page:
            break
    return out


def community_summary_insert(
    program_id: str, post: dict, *, program_name: str | None = None, program_slug: str | None = None
) -> None:
    """웹 후기 글 한 건을 새로 올린다. post: {source_key, title, content}"""
    _check(
        _c().post(
            "/community_posts",
            json={
                "program_id": program_id,
                "program_name": program_name,
                "program_slug": program_slug,
                "member_id": None,  # 시스템 글 — 026 에서 NULL 을 허용한다
                "author_label": SUMMARY_AUTHOR,
                "category": "review",
                "source_type": "web_summary",
                "source_key": post["source_key"],
                "title": post["title"],
                "content": post["content"],
            },
            headers={"Prefer": "return=minimal"},
        )
    )


def community_summary_update(post_id: str, post: dict) -> None:
    """있는 글을 지금 후기에 맞춘다 — 숨겨 둔 글이면 다시 보이게 하고 라벨·원문 키도 함께 맞춘다."""
    _check(
        _c().patch(
            "/community_posts",
            params={"id": f"eq.{post_id}"},
            json={
                "title": post["title"],
                "content": post["content"],
                "source_key": post["source_key"],
                "is_hidden": False,
                "author_label": SUMMARY_AUTHOR,
            },
            headers={"Prefer": "return=minimal"},
        )
    )


def community_summary_hide(post_id: str) -> None:
    """해설에서 빠진 후기의 글 — 지우지 않고 숨긴다(회원이 달아 둔 댓글이 있을 수 있다)."""
    _check(
        _c().patch(
            "/community_posts",
            params={"id": f"eq.{post_id}"},
            json={"is_hidden": True},
            headers={"Prefer": "return=minimal"},
        )
    )


def staging_normalized(source: str, ids: list[str]) -> dict[str, dict]:
    """staging 의 1차 가공 원문(normalized) — 해설을 쓸 때 사실 확인용."""
    out: dict[str, dict] = {}
    for i in range(0, len(ids), 150):
        r = _check(
            _c().get(
                "/program_staging",
                params={"select": "source_id,normalized", "source": f"eq.{source}", "source_id": _in(ids[i : i + 150])},
            )
        )
        out.update({row["source_id"]: row.get("normalized") or {} for row in r.json()})
    return out


def staging_normalized_raw(source: str, ids: list[str]) -> dict[str, dict]:
    """해시가 달라진 비공개 대기 행의 비교용 — 1차 가공본과 보관한 상세(raw_detail)를 함께 읽는다.

    수집 때 상세를 부르지 않는 출처(정부24)도 대기열에서 고를 때 상세를 보강해 두므로,
    같은 모양으로 다시 비교하려면 raw_detail 이 있어야 한다(2026-12-26).
    """
    out: dict[str, dict] = {}
    for i in range(0, len(ids), 150):
        r = _check(
            _c().get(
                "/program_staging",
                params={
                    "select": "source_id,normalized,raw_detail",
                    "source": f"eq.{source}",
                    "source_id": _in(ids[i : i + 150]),
                },
            )
        )
        out.update({row["source_id"]: row for row in r.json()})
    return out


def changes_insert(rows: list[dict]) -> None:
    _check(_c().post("/program_changes", headers={"Prefer": "return=minimal"}, json=rows))


def staging_candidates(
    source: str, stages: list[str], recruit: list[str], limit: int = 20000, names: list[str] | None = None
) -> list[dict]:
    """staging_pick 후보 — 아직 가공 안 한 단계의 행 (목록 원본·정규화 결과 포함).
    PostgREST 는 한 번에 1000 행까지만 주므로 나눠 받는다 — 한 번만 받으면 정부24(1만 건)에서
    조회수 높은 대표 사업이 임의로 빠진다. names 를 주면 이름에 그 말이 든 행만 서버에서 거른다."""
    params = {
        "select": "source,source_id,stage,recruit_status,item_date,content_hash,normalized,raw",
        "source": f"eq.{source}",
        "stage": _in(stages),
        "recruit_status": _in(recruit),
        # 공개 중인 글의 원문이 바뀌어 재가공을 기다리는 건은 뺀다 — 그건 '기존 글 점검' 이 update_of 로 고친다.
        # 새 글로 다시 쓰면 붙여 둔 후기·팁이 사라진다 (docs/daily-routine.md)
        "prev_normalized": "is.null",
        "order": "source_id",
    }
    if names:
        cleaned = [re.sub(r'[(),*"]', "", n) for n in names]
        params["or"] = "(" + ",".join(f"normalized->>name.ilike.*{n}*" for n in cleaned if n) + ")"
    rows: list[dict] = []
    while len(rows) < limit:
        page = min(1000, limit - len(rows))
        got = _check(
            _c().get("/program_staging", params={**params, "limit": str(page), "offset": str(len(rows))})
        ).json()
        rows += got
        if len(got) < page:
            break
    return rows


def programs_insert(rows: list[dict]) -> None:
    global _detail_columns_missing, _needs_check_column_missing
    # PostgREST 는 한 요청의 모든 행이 같은 키여야 한다("All object keys must match").
    # guide·elig_* 는 있을 때만 넣으므로(_program_row) 키 모양이 같은 행끼리 묶어 보낸다.
    groups: dict[frozenset, list[dict]] = {}
    for r in rows:
        groups.setdefault(frozenset(r), []).append(r)
    for g in groups.values():
        for i in range(0, len(g), 200):
            chunk = g[i : i + 200]
            try:
                _check(_c().post("/programs", headers={"Prefer": "return=minimal"}, json=chunk))
            except StoreError as exc:
                if not _is_unknown_column(exc, (*DETAIL_COLUMNS, *ELIG_OPTIONAL_COLUMNS)):
                    raise
                # 022·028 이전 DB — 없는 컬럼만 빼고 저장한다 (guide 안에는 상세 블록이 남아 있다)
                if _is_unknown_column(exc, DETAIL_COLUMNS):
                    _detail_columns_missing = True
                if _is_unknown_column(exc, ELIG_OPTIONAL_COLUMNS):
                    _needs_check_column_missing = True
                _check(
                    _c().post(
                        "/programs",
                        headers={"Prefer": "return=minimal"},
                        json=[_without_detail_columns(r) for r in chunk],
                    )
                )


def programs_update(program_id: str, fields: dict) -> None:
    global _detail_columns_missing, _soft_delete_columns_missing, _needs_check_column_missing
    try:
        _check(
            _c().patch(
                "/programs", params={"id": f"eq.{program_id}"}, headers={"Prefer": "return=minimal"}, json=fields
            )
        )
    except StoreError as exc:
        if not _is_unknown_column(exc, (*DETAIL_COLUMNS, *ELIG_OPTIONAL_COLUMNS, SOFT_DELETE_COLUMN)):
            raise
        # 022·023·028 이전 DB — 없는 컬럼만 빼고 같은 값을 쓴다 (guide 안에는 남아 있고, 숨김은 status 로 된다)
        if SOFT_DELETE_COLUMN in fields and not _is_unknown_column(exc, (*DETAIL_COLUMNS, *ELIG_OPTIONAL_COLUMNS)):
            _soft_delete_columns_missing = True
        elif _is_unknown_column(exc, DETAIL_COLUMNS):
            _detail_columns_missing = True
        elif _is_unknown_column(exc, ELIG_OPTIONAL_COLUMNS):
            _needs_check_column_missing = True
        rest = {k: v for k, v in _without_detail_columns(fields).items() if k != SOFT_DELETE_COLUMN}
        _check(
            _c().patch(
                "/programs",
                params={"id": f"eq.{program_id}"},
                headers={"Prefer": "return=minimal"},
                json=rest,
            )
        )


def programs_expired(today_iso: str, sources: list[str]) -> list[dict]:
    """마감 정리가 내릴 글 — 신청 종료일이 지난 글 중 아직 내리지 않은 것(status != 'expired').

    이미 내린 글은 빼야 매일 같은 행을 다시 쓰지 않고, 결과의 건수도 '이번에 내린 건수' 가 된다.
    (status 가 NULL 인 옛 행도 내릴 대상이다 — neq 만 쓰면 NULL 이 빠진다.)
    """
    r = _check(
        _c().get(
            "/programs",
            params={
                "select": "id,name,source,application_end",
                "application_end": f"lt.{today_iso}",
                "source": _in(sources),
                "or": "(status.is.null,status.neq.expired)",
                "limit": "1000",
            },
        )
    )
    return r.json()


def programs_soft_delete(ids: list[str]) -> None:
    """마감된 글을 지우지 않고 내린다 — status='expired' + deleted_at(내린 시각).

    웹은 status 가 published/draft 인 글만 읽으므로 바로 목록·검색·사이트맵에서 빠지고,
    상세 주소는 "마감된 지원사업" 안내로 남는다. 유예가 지나면 programs_purgeable 이 골라 영구 삭제한다.
    deleted_at 컬럼(023)이 없는 DB 에서는 status 만 바꾼다 — 숨는 결과는 같고, 유예 계산만 종료일로 대체된다.
    """
    global _soft_delete_columns_missing
    for i in range(0, len(ids), 100):
        where = {"id": _in(ids[i : i + 100])}
        try:
            _check(
                _c().patch(
                    "/programs",
                    params=where,
                    headers={"Prefer": "return=minimal"},
                    json={"status": "expired", SOFT_DELETE_COLUMN: now_iso()},
                )
            )
        except StoreError as exc:
            if not _is_unknown_column(exc, (SOFT_DELETE_COLUMN,)):
                raise
            _soft_delete_columns_missing = True
            _check(
                _c().patch(
                    "/programs",
                    params=where,
                    headers={"Prefer": "return=minimal"},
                    json={"status": "expired"},
                )
            )


def programs_purgeable(purge_before: str, limit: int = 1000) -> list[dict]:
    """유예가 지나 영구 삭제할 글 — status='expired' 이면서 내린 지 purge_before 를 넘긴 것.

    기준은 deleted_at(내린 시각)이다. 값이 비어 있는 행(023 이전에 내렸거나 컬럼이 없는 DB)은
    신청 종료일(application_end)로 같은 유예를 센다 — 마감 직후 정리가 돌면 두 값은 사실상 같은 날이다.
    """
    global _soft_delete_columns_missing
    params = {
        "select": "id,name,source,application_end",
        "status": "eq.expired",
        "or": f"(deleted_at.lt.{purge_before},and(deleted_at.is.null,application_end.lt.{purge_before}))",
        "limit": str(limit),
    }
    try:
        return _check(_c().get("/programs", params=params)).json()
    except StoreError as exc:
        if not _is_unknown_column(exc, (SOFT_DELETE_COLUMN,)):
            raise
        _soft_delete_columns_missing = True
        fallback = {k: v for k, v in params.items() if k != "or"}
        fallback["application_end"] = f"lt.{purge_before}"
        return _check(_c().get("/programs", params=fallback)).json()


def programs_delete(ids: list[str]) -> None:
    for i in range(0, len(ids), 100):
        chunk = _in(ids[i : i + 100])
        _check(_c().delete("/blog_posts", params={"program_id": chunk}, headers={"Prefer": "return=minimal"}))
        _check(_c().delete("/programs", params={"id": chunk}, headers={"Prefer": "return=minimal"}))


# ── sync_state ──────────────────────────────────
def sync_get() -> dict[str, dict]:
    r = _check(_c().get("/sync_state", params={"select": "*"}))
    return {row["source"]: row for row in r.json()}


def sync_set(source: str, fields: dict) -> None:
    _check(
        _c().post(
            "/sync_state",
            params={"on_conflict": "source"},
            headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
            json=[{"source": source, "updated_at": now_iso(), **fields}],
        )
    )


# ── refine_rules (2차 가공 규칙 — 현재 행 하나 + 이력) ─────────────
def rules_current() -> dict | None:
    r = _check(
        _c().get(
            "/refine_rules",
            params={"select": "id,body,version,note,created_at", "is_current": "is.true", "limit": "1"},
        )
    )
    rows = r.json()
    return rows[0] if rows else None


def rules_insert(body: str, version: str, note: str, created_by: str) -> dict:
    """새 버전을 현재로. 이전 현재 행은 is_current=false 로 (유니크 인덱스 때문에 먼저 내린다)."""
    _check(
        _c().patch(
            "/refine_rules",
            params={"is_current": "is.true"},
            headers={"Prefer": "return=minimal"},
            json={"is_current": False},
        )
    )
    r = _check(
        _c().post(
            "/refine_rules",
            headers={"Prefer": "return=representation"},
            json={"body": body, "version": version, "note": note, "is_current": True, "created_by": created_by},
        )
    )
    return r.json()[0]


def rules_history(limit: int = 10) -> list[dict]:
    r = _check(
        _c().get(
            "/refine_rules",
            params={
                "select": "id,version,note,is_current,created_by,created_at",
                "order": "created_at.desc",
                "limit": str(limit),
            },
        )
    )
    return r.json()


# ── curated_pages (상황별 가이드 · 제도 비교) ───────────────────
# 본문(payload)은 무거워서 목록 조회에서 뺀다 — curated_list·curated_stale 은 필요한 칸만 읽는다.
CURATED_COLUMNS = "kind,slug,title,short,description,keywords,linked_program_slugs,category_tags,source_urls,verified_at,status,updated_at"


def curated_rows(kind: str | None = None, statuses: list[str] | None = None, limit: int = 500) -> list[dict]:
    """큐레이션 페이지 목록 (payload 제외). kind/statuses 로 좁힌다."""
    params: dict[str, str] = {"select": CURATED_COLUMNS, "order": "kind.asc,slug.asc", "limit": str(limit)}
    if kind:
        params["kind"] = f"eq.{kind}"
    if statuses:
        params["status"] = _in(statuses)
    return _check(_c().get("/curated_pages", params=params)).json()


def curated_get(kind: str, slug: str) -> dict | None:
    """한 페이지 전체 (payload 포함) — 저장 전 현재 본문을 보거나 갱신분을 합칠 때."""
    r = _check(
        _c().get(
            "/curated_pages",
            params={"select": f"{CURATED_COLUMNS},payload", "kind": f"eq.{kind}", "slug": f"eq.{slug}", "limit": "1"},
        )
    )
    rows = r.json()
    return rows[0] if rows else None


def curated_insert(rows: list[dict]) -> int:
    if not rows:
        return 0
    # PostgREST 는 한 요청의 모든 행이 같은 키여야 한다 → 키 모양이 같은 행끼리 묶는다 (programs_insert 와 같은 이유)
    groups: dict[frozenset, list[dict]] = {}
    for r in rows:
        groups.setdefault(frozenset(r), []).append(r)
    for g in groups.values():
        for i in range(0, len(g), 100):
            _check(
                _c().post(
                    "/curated_pages",
                    params={"on_conflict": "kind,slug"},
                    headers={"Prefer": "resolution=merge-duplicates,return=minimal"},
                    json=g[i : i + 100],
                )
            )
    return len(rows)


def curated_update(kind: str, slug: str, fields: dict) -> None:
    _check(
        _c().patch(
            "/curated_pages",
            params={"kind": f"eq.{kind}", "slug": f"eq.{slug}"},
            headers={"Prefer": "return=minimal"},
            json=fields,
        )
    )


def programs_by_slugs(slugs: list[str]) -> dict[str, dict]:
    """연결 사업이 아직 있는지·모집 중인지 — slug → {name,status,application_end,deadline}."""
    out: dict[str, dict] = {}
    clean = [s for s in {str(x).strip() for x in slugs} if s]
    for i in range(0, len(clean), 150):
        r = _check(
            _c().get(
                "/programs",
                params={
                    "select": "slug,name,status,application_end,deadline",
                    "slug": _in(clean[i : i + 150]),
                },
            )
        )
        out.update({row["slug"]: row for row in r.json() if row.get("slug")})
    return out


def programs_count_by_category(categories: list[str]) -> dict[str, int]:
    """분야별 공개 사업 수 — 연결 사업이 분야로 충분한지 볼 때 (head 요청이라 본문은 안 받는다)."""
    out: dict[str, int] = {}
    for cat in categories:
        r = _check(
            _c().get(
                "/programs",
                params={"select": "id", "category": f"eq.{cat}", "status": "in.(published,draft)", "limit": "1"},
                headers={"Prefer": "count=exact"},
            )
        )
        total = str(r.headers.get("content-range", "")).rsplit("/", 1)[-1]
        out[cat] = int(total) if total.isdigit() else 0
    return out
