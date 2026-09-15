-- ============================================================
-- 004_embedding_batch.sql
-- 임베딩 일괄 저장 RPC
-- Supabase SQL Editor에서 1회 실행하세요.
-- ============================================================

-- 05_embed.py 가 건별로 UPDATE 하던 것을 배치 1회로 묶기 위한 함수.
-- programs 한 행 UPDATE 는 행 재작성 + 인덱스 8개(GIN 2개 포함) 갱신을 일으킨다.
-- 전체 동기화를 N번 반복하면 데드 튜플과 WAL 이 그만큼 쌓인다.
--
-- 부분 컬럼만 upsert 하면 INSERT 경로에서 name NOT NULL 에 걸리므로
-- ON CONFLICT 가 아니라 UPDATE ... FROM 을 쓴다.
CREATE OR REPLACE FUNCTION set_embeddings(p_rows JSONB)
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  n INTEGER;
BEGIN
  UPDATE programs p
     SET embedding = (e->>'embedding')::vector
    FROM jsonb_array_elements(p_rows) AS e
   WHERE p.id = e->>'id';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;

-- ============================================================
-- 아래 인덱스는 지금 만들지 마세요.
-- 2026-09-14 기준 programs 는 29행이라 플래너가 전부 무시하고 seq scan 합니다.
-- 인덱스만 늘면 위 UPDATE 의 쓰기 비용이 커져서 역효과입니다.
-- programs 가 5,000행을 넘으면 그때 하나씩 CONCURRENTLY 로 생성하세요.
-- ============================================================

-- 목록 기본 쿼리: WHERE status IN (...) ORDER BY created_at DESC
-- CREATE INDEX CONCURRENTLY idx_programs_status_created
--   ON programs(status, created_at DESC);

-- 검색: name/target/category/region/district/apply_method 에 ilike '%…%'
-- CREATE EXTENSION IF NOT EXISTS pg_trgm;
-- CREATE INDEX CONCURRENTLY idx_programs_name_trgm
--   ON programs USING GIN (name gin_trgm_ops);

-- match_programs 벡터 검색 (schema.sql 의 ivfflat 주석과 택일)
-- CREATE INDEX CONCURRENTLY idx_programs_embedding
--   ON programs USING hnsw (embedding vector_cosine_ops);
