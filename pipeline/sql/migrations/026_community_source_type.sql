-- ============================================================
-- 026_community_source_type.sql
-- 후기 게시판 글의 출처 구분 — 회원이 직접 쓴 글 / 웹 후기 요약(파이프라인이 채운 글)
--
-- 왜 필요한가
--   2차 가공은 네이버 블로그·커뮤니티에서 찾은 실제 신청 후기를 **원문 복붙이 아니라 새로 요약**해
--   해설(guide.reviews·tips)에 넣는다. 그 요약을 후기 게시판에도 한 건 올려 두면
--   · 카드의 `💬 후기 N` 배지가 네이버 후기까지 세고
--   · 게시판·상세 후기 칸이 처음부터 비어 보이지 않으며
--   · 검색엔진이 후기 텍스트를 읽을 수 있다.
--   다만 회원이 쓴 글과 섞이면 "내가 쓴 글"·수정·삭제 권한 판정이 흐려지므로 출처를 칸으로 나눈다.
--
-- 무엇을 바꾸나
--   1) member_id 를 NULL 허용 — 웹 후기 요약 글에는 회원이 없다(시스템이 쓴 글).
--      ON DELETE CASCADE 는 그대로라 회원이 탈퇴하면 그 회원 글만 지워진다.
--   2) source_type — 'member'(기본, 회원 작성) | 'web_summary'(파이프라인 요약)
--   3) 사업별 웹 후기 요약은 **한 건**만 — 부분 유니크 인덱스로 중복을 막는다.
--
-- 안전성
--   · 멱등: IF NOT EXISTS / DROP CONSTRAINT IF EXISTS — 다시 돌려도 무해
--   · 이 파일을 실행하지 않아도 웹·파이프라인은 그대로 돈다.
--     웹은 source_type 칸이 없으면 그 칸만 빼고 읽고(lib/community.ts), 파이프라인은 요약 글 적재를
--     건너뛴다(결과에 026_community_source_type.sql 안내). 회원 글 작성·열람은 영향이 없다.
-- ============================================================

-- ── 1) 시스템(파이프라인) 글은 회원이 없다 ──────────────────
ALTER TABLE community_posts ALTER COLUMN member_id DROP NOT NULL;

COMMENT ON COLUMN community_posts.member_id IS
  '글쓴 회원. NULL 이면 시스템(파이프라인)이 채운 웹 후기 요약 글';

-- ── 2) 출처 구분 ────────────────────────────────────────────
ALTER TABLE community_posts
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'member';

COMMENT ON COLUMN community_posts.source_type IS
  'member = 회원이 직접 쓴 글(기본) / web_summary = 블로그·커뮤니티 후기를 요약해 파이프라인이 채운 글';

-- 기존 글은 모두 회원 글이다(member_id 가 NOT NULL 이었다) — NOT VALID 로 기존 행 검사를 건너뛴다
ALTER TABLE community_posts DROP CONSTRAINT IF EXISTS community_posts_source_type_check;
ALTER TABLE community_posts
  ADD CONSTRAINT community_posts_source_type_check
  CHECK (source_type IN ('member', 'web_summary')) NOT VALID;

-- 회원 글은 반드시 회원이 있어야 한다(요약 글만 NULL)
ALTER TABLE community_posts DROP CONSTRAINT IF EXISTS community_posts_member_or_summary;
ALTER TABLE community_posts
  ADD CONSTRAINT community_posts_member_or_summary
  CHECK (source_type <> 'member' OR member_id IS NOT NULL) NOT VALID;

-- ── 3) 사업별 웹 후기 요약은 한 건 ───────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS uq_community_posts_web_summary
  ON community_posts (program_id)
  WHERE source_type = 'web_summary' AND program_id IS NOT NULL;

-- 게시판 목록은 출처 구분 없이 최신순이라 기존 인덱스로 충분하다.
-- 파이프라인이 "요약이 이미 있는 사업"을 빨리 찾도록 보조 인덱스를 둔다.
CREATE INDEX IF NOT EXISTS idx_community_posts_web_summary
  ON community_posts (updated_at DESC)
  WHERE source_type = 'web_summary';
