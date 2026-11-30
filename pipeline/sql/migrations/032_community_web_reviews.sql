-- ============================================================
-- 032_community_web_reviews.sql
-- 후기 게시판의 웹 후기 글 — 후기 1건이 글 1건, 화면 표시는 '웹 후기'
--
-- 왜 필요한가 (2026-11-30 후기 글 점검)
--   026·027 은 사업마다 웹 후기 글을 **한 건**만 두고, 여러 사람의 후기와 팁을 한 글로 합쳐
--   회원이 쓴 글처럼('익명(evan)') 올렸다. 그러다 보니
--   · 한 글 안에서 말투가 바뀌고, 안내문 같은 문단이 후기에 섞이고,
--   · 서로 다른 사람의 경험이 한 사람이 겪은 일처럼 읽혔다.
--   이제 후기 한 건을 글 한 건으로 올리고, 글에는 **'웹 후기'** 라고 표시한다
--   (회원이 쓴 글로 꾸미지 않는다 — 원문 링크·사이트 이름은 글에 싣지 않는다).
--
-- 무엇을 바꾸나
--   1) source_key — 글이 어느 후기에서 왔는지 맞춰 보는 내부 키(원문 주소 sha1 앞 16자).
--      화면·API 로 나가지 않는다(web/lib/community.ts 는 이 칸을 읽지 않는다).
--   2) 사업별 1건 제한(uq_community_posts_web_summary)을 풀고, (사업, source_key) 로 중복을 막는다.
--   3) 웹 후기 글의 author_label 을 '웹 후기' 로 맞추고, **그 라벨이 아닌 웹 후기 글은 못 쓰게** 제약을 건다.
--      새 코드가 배포되기 전에 옛 코드(라벨 '익명(evan)', 사업별 1건으로 합쳐 쓰기)가 돌아도
--      글을 옛 모양으로 되돌리지 못한다 — 옛 코드는 쓰기 실패를 "건너뜀" 으로 넘긴다.
--
-- 안전성
--   · 멱등: IF NOT EXISTS / DROP ... IF EXISTS — 다시 돌려도 무해
--   · 기존 글의 제목·본문은 건드리지 않는다. 글은 파이프라인이 고친다 —
--     gov-data MCP `community_summary_seed`(또는 apply-refined 의 백필)가 옛 글을 후기별 글로 다시 쓴다.
--   · 이 파일을 실행하지 않으면 새 파이프라인은 게시판 글 적재만 건너뛴다(결과에 이 파일 이름 안내).
--     해설 저장·회원 글 작성·열람은 영향이 없다.
-- ============================================================

-- ── 1) 원문 키 ──────────────────────────────────────────────
ALTER TABLE community_posts
  ADD COLUMN IF NOT EXISTS source_key TEXT;

COMMENT ON COLUMN community_posts.source_key IS
  '웹 후기 글이 어느 후기에서 왔는지 맞추는 내부 키(원문 주소 sha1 앞 16자). 화면에 나가지 않는다. 회원 글은 NULL';

-- ── 2) 사업별 1건 → 후기별 1건 ──────────────────────────────
DROP INDEX IF EXISTS uq_community_posts_web_summary;

CREATE UNIQUE INDEX IF NOT EXISTS uq_community_posts_web_review
  ON community_posts (program_id, source_key)
  WHERE source_type = 'web_summary' AND program_id IS NOT NULL AND source_key IS NOT NULL;

-- 같은 원문이 다른 사업에 이미 실렸는지 찾는 조회용
CREATE INDEX IF NOT EXISTS idx_community_posts_source_key
  ON community_posts (source_key)
  WHERE source_type = 'web_summary' AND source_key IS NOT NULL;

-- ── 3) 표시 라벨 ────────────────────────────────────────────
UPDATE community_posts
   SET author_label = '웹 후기'
 WHERE source_type = 'web_summary'
   AND author_label IS DISTINCT FROM '웹 후기';

ALTER TABLE community_posts DROP CONSTRAINT IF EXISTS community_posts_web_review_label;
ALTER TABLE community_posts
  ADD CONSTRAINT community_posts_web_review_label
  CHECK (source_type <> 'web_summary' OR author_label = '웹 후기');

COMMENT ON COLUMN community_posts.source_type IS
  'member = 회원이 직접 쓴 글(기본) / web_summary = 파이프라인이 올린 웹 후기 글(화면에 ''웹 후기'' 로 표시된다)';

-- 확인용 (따로 실행)
-- SELECT author_label, count(*), count(source_key) FROM community_posts WHERE source_type = 'web_summary' GROUP BY 1;
