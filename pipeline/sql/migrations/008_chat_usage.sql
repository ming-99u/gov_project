-- ============================================================
-- 008_chat_usage.sql
-- AI 채팅 하루 사용량 — 회원별·날짜별 질문 수. 비용 상한을 지키기 위한 카운터.
-- 웹 서버(service_role)만 접근한다. RLS 켜고 정책 없음 → anon 차단.
-- ============================================================

CREATE TABLE IF NOT EXISTS chat_usage (
  member_id TEXT    NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  day       DATE    NOT NULL,
  count     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (member_id, day)
);

ALTER TABLE chat_usage ENABLE ROW LEVEL SECURITY;

-- 한도 안이면 1 올리고 올린 값을, 한도에 닿았으면 NULL 을 돌려준다 (동시 요청에도 안전)
CREATE OR REPLACE FUNCTION chat_usage_take(p_member TEXT, p_day DATE, p_limit INTEGER)
RETURNS INTEGER
LANGUAGE SQL
SET search_path = public
AS $$
  INSERT INTO chat_usage AS u (member_id, day, count)
  VALUES (p_member, p_day, 1)
  ON CONFLICT (member_id, day) DO UPDATE SET count = u.count + 1
    WHERE u.count < p_limit
  RETURNING count;
$$;

REVOKE EXECUTE ON FUNCTION chat_usage_take(TEXT, DATE, INTEGER) FROM PUBLIC, anon, authenticated;
