-- 출처별 오늘 API 호출 수 — 하루 한도 보호 (mcp/gov_data core/http.py DAILY_LIMIT)
-- 예약 작업이 하루에 여러 번 돌고 앱을 다시 켜면 메모리 집계가 사라지므로 여기에 적어 둔다.
ALTER TABLE sync_state ADD COLUMN IF NOT EXISTS calls_date  DATE;
ALTER TABLE sync_state ADD COLUMN IF NOT EXISTS calls_count INTEGER;
