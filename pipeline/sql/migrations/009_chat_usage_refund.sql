-- ============================================================
-- 009_chat_usage_refund.sql
-- AI 채팅 — 답변을 못 만든 질문(API 오류·빈 답변)은 하루 사용량에서 되돌린다.
-- ============================================================

-- 1 내린 값을 돌려준다 (0 밑으로는 안 내려감). 행이 없으면 NULL.
CREATE OR REPLACE FUNCTION chat_usage_refund(p_member TEXT, p_day DATE)
RETURNS INTEGER
LANGUAGE SQL
SET search_path = public
AS $$
  UPDATE chat_usage SET count = GREATEST(count - 1, 0)
  WHERE member_id = p_member AND day = p_day
  RETURNING count;
$$;

REVOKE EXECUTE ON FUNCTION chat_usage_refund(TEXT, DATE) FROM PUBLIC, anon, authenticated;
