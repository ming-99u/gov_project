# lib/db.py
"""Supabase 클라이언트 — Airtable + Upstash Vector 통합 대체.

테이블 매핑 (Python API명 → Supabase 테이블명):
  programs      → programs
  blog_posts    → blog_posts
  members       → members
  alert_settings→ alert_settings

환경변수:
  SUPABASE_URL          - 프로젝트 URL
  SUPABASE_SERVICE_KEY  - service_role(Secret) 키 (파이프라인용)
"""
import os
from supabase import create_client, Client

_TABLE_MAP = {
    "programs":       "programs",
    "blog_posts":     "blog_posts",
    "members":        "members",
    "alert_settings": "alert_settings",
}

_model = None  # sentence-transformers 모델 (지연 로딩)


# ── 클라이언트 ────────────────────────────────────────────────

def _client() -> Client:
    return create_client(
        os.environ["SUPABASE_URL"],
        os.environ["SUPABASE_SERVICE_KEY"],
    )


def _tbl(name: str) -> str:
    return _TABLE_MAP.get(name, name)


# ── CRUD ─────────────────────────────────────────────────────

def select(
    table: str,
    filters: dict | None = None,
    columns: list[str] | None = None,
    limit: int | None = None,
    order_by: str | None = None,
    ascending: bool = True,
) -> list[dict]:
    """레코드 조회. 반환: [{"id": ..., "name": ..., ...}]

    filters 예시:
      {"status": "draft"}
      {"status": "published", "published_at": "2026-03-27"}
      {"active": True}
    """
    cols = ",".join(columns) if columns else "*"
    q = _client().table(_tbl(table)).select(cols)

    for key, val in (filters or {}).items():
        if val is None:
            q = q.is_(key, "null")
        elif isinstance(val, bool):
            q = q.eq(key, val)
        else:
            q = q.eq(key, str(val))

    if order_by:
        q = q.order(order_by, desc=not ascending)
    if limit:
        q = q.limit(limit)

    return q.execute().data or []


def insert(table: str, data: dict) -> dict:
    """단건 삽입. 삽입된 레코드 반환."""
    result = _client().table(_tbl(table)).insert(data).execute()
    return result.data[0] if result.data else {}


def insert_many(table: str, records: list[dict]) -> None:
    """배치 삽입 (100건씩 자동 분할)."""
    if not records:
        return
    sb = _client()
    for i in range(0, len(records), 100):
        sb.table(_tbl(table)).insert(records[i : i + 100]).execute()


def update(table: str, record_id: str, data: dict) -> dict:
    """id 기준 단건 업데이트."""
    result = (
        _client()
        .table(_tbl(table))
        .update(data)
        .eq("id", record_id)
        .execute()
    )
    return result.data[0] if result.data else {}


def exists_set(table: str, column: str) -> set[str]:
    """중복 방지용 — 특정 컬럼의 기존 값 집합 반환."""
    rows = select(table, columns=[column])
    return {r.get(column, "") for r in rows if r.get(column)}


def exists_map(table: str, column: str) -> dict[str, str]:
    """리필용 — {컬럼값: id} 딕셔너리 반환."""
    rows = select(table, columns=["id", column])
    return {r[column]: r["id"] for r in rows if r.get(column)}


# ── 벡터 (sentence-transformers + pgvector) ──────────────────

def _get_model():
    """paraphrase-multilingual-MiniLM-L12-v2 모델 지연 로딩."""
    global _model
    if _model is None:
        from sentence_transformers import SentenceTransformer
        _model = SentenceTransformer("paraphrase-multilingual-MiniLM-L12-v2")
    return _model


def embed(text: str) -> list[float]:
    """텍스트 → 384차원 임베딩 벡터."""
    return _get_model().encode(text, normalize_embeddings=True).tolist()


def upsert_embedding(record_id: str, text: str) -> None:
    """programs 테이블의 embedding 컬럼 업데이트."""
    update("programs", record_id, {"embedding": embed(text)})


def set_embeddings(pairs: list[tuple[str, list[float]]], batch: int = 200) -> int:
    """임베딩 일괄 저장 — 배치당 UPDATE 1회. set_embeddings RPC(004) 필요.

    건별 UPDATE 는 매번 행 재작성 + 인덱스 8개 갱신이라 전체 동기화를
    돌릴 때마다 데드 튜플과 WAL 이 행 수만큼 쌓인다. 배치로 묶는다.
    """
    if not pairs:
        return 0
    sb = _client()
    total = 0
    for i in range(0, len(pairs), batch):
        rows = [{"id": rid, "embedding": emb} for rid, emb in pairs[i : i + batch]]
        res = sb.rpc("set_embeddings", {"p_rows": rows}).execute()
        total += res.data or 0
    return total


def vector_search(query: str, top_k: int = 10) -> list[dict]:
    """자연어 쿼리로 유사 지원사업 검색.

    Returns:
        [{"id", "name", "category", "target", "amount",
          "url", "deadline", "region", "district", "apply_method", "similarity"}, ...]
    """
    result = (
        _client()
        .rpc("match_programs", {
            "query_embedding": embed(query),
            "match_count":     top_k,
        })
        .execute()
    )
    return result.data or []
