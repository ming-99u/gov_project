-- ============================================================
-- 007_bookmarks.sql
-- 찜하기 — 회원이 찜한 지원사업. 마감 임박 알림(D-7, D-1)의 대상이 된다.
-- 웹 서버(service_role)만 접근한다. RLS 를 켜고 정책은 두지 않아 anon 접근을 막는다.
-- ============================================================

CREATE TABLE IF NOT EXISTS bookmarks (
  member_id  TEXT        NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  program_id TEXT        NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, program_id)
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_program ON bookmarks(program_id);

ALTER TABLE bookmarks ENABLE ROW LEVEL SECURITY;
