-- ============================================================
-- 025_community_reviews.sql
-- 회원 후기·꿀팁 & 질문·건의 게시판
--
-- 무엇을 담나
--   community_posts    — 회원이 쓴 후기·꿀팁(review)·질문(question)·건의·제보(suggestion)
--   community_comments — 글에 달린 댓글과 한 단계 답글(parent_id)
--
-- 왜 이렇게
--   · program_id 가 있으면 지원사업 상세(/post/[slug])의 "실제 후기·꿀팁 & 질문" 칸에 붙고,
--     없으면 전체 게시판(/community)에만 보인다. 사업이 정리되어 내려가도(ON DELETE SET NULL)
--     회원이 쓴 글은 지워지지 않게 program_name·program_slug 스냅샷을 함께 남긴다.
--   · author_label — 작성자 이름을 글마다 **가린 형태**(김○○)로 복사해 둔다.
--     members.name 은 암호문(017)이라 목록마다 복호화하지 않으려는 것도 있고,
--     게시판에 실명을 그대로 쌓지 않으려는 것이기도 하다. members 를 조인하지 않는다.
--   · tip_outcome(결과)·tip_duration(소요기간)·tip_docs(막혔던 서류·꿀팁) — 후기 카드에만 쓰인다.
--     질문·건의에는 비어 있다.
--   · is_hidden — 운영자가 가리는 글. 지우지 않고 숨기기만 해 처리 흔적을 남긴다.
--   · comment_count — 목록에서 댓글 수를 세려고 글마다 조인하지 않도록 캐시한 값.
--     댓글을 넣고 지울 때 서버가 다시 세어 맞춘다(lib/community.ts).
--
-- 접근
--   RLS 를 켜고 **정책은 두지 않는다** → service_role(웹 서버)만 읽고 쓴다.
--   007 bookmarks·008 chat_usage·024 와 같은 방식이다. anon 키가 노출되어도 회원 글은 읽히지 않는다.
--
-- 안전성
--   · 멱등: IF NOT EXISTS / ADD COLUMN IF NOT EXISTS — 다시 돌려도 무해
--   · 이 파일을 실행하지 않아도 웹은 그대로 돈다. lib/community.ts 가 "테이블 없음"을
--     빈 목록으로 받아 상세·게시판에 "아직 글이 없어요" 칸만 보여 준다(500 없음).
-- ============================================================

-- ── 1) 글 ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS community_posts (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id    TEXT        REFERENCES programs(id) ON DELETE SET NULL,
  program_name  TEXT,
  program_slug  TEXT,
  member_id     TEXT        NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  -- 작성자 표시 이름 — 가린 형태로 저장한다(실명 아님). 예: 김○○
  author_label  TEXT        NOT NULL DEFAULT '회원',
  category      TEXT        NOT NULL DEFAULT 'review'
                            CHECK (category IN ('review', 'question', 'suggestion')),
  title         TEXT        NOT NULL,
  content       TEXT        NOT NULL,
  tip_outcome   TEXT,
  tip_duration  TEXT,
  tip_docs      TEXT,
  is_hidden     BOOLEAN     NOT NULL DEFAULT false,
  comment_count INTEGER     NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE  community_posts IS '회원 후기·꿀팁 / 질문 / 건의·제보 글. 웹 서버(service_role)만 접근';
COMMENT ON COLUMN community_posts.program_id   IS '지원사업 상세에 붙는 글. NULL 이면 전체 게시판에만 보인다';
COMMENT ON COLUMN community_posts.program_name IS '글을 쓸 때의 사업명 스냅샷 — 사업이 내려가도 목록에 남긴다';
COMMENT ON COLUMN community_posts.author_label IS '가린 작성자 표시 이름(김○○). members.name 실명은 저장하지 않는다';
COMMENT ON COLUMN community_posts.tip_outcome  IS '후기 결과 — 승인/진행중/보류/탈락 등 자유 입력';
COMMENT ON COLUMN community_posts.tip_duration IS '후기 소요기간 — 예: 신청부터 입금까지 3주';
COMMENT ON COLUMN community_posts.tip_docs     IS '후기 막혔던 서류·실전 팁 — 자유 입력';
COMMENT ON COLUMN community_posts.is_hidden    IS '운영자가 가린 글. 목록·상세에서 빠진다(작성자·운영자만 보인다)';
COMMENT ON COLUMN community_posts.comment_count IS '댓글 수 캐시 — 댓글 넣고 지울 때 서버가 다시 센다';

-- 상세 페이지: 사업별 최신순
CREATE INDEX IF NOT EXISTS idx_community_posts_program
  ON community_posts (program_id, created_at DESC) WHERE program_id IS NOT NULL;
-- 전체 게시판: 분류별 최신순 (숨긴 글은 인덱스에서 뺀다)
CREATE INDEX IF NOT EXISTS idx_community_posts_board
  ON community_posts (category, created_at DESC) WHERE is_hidden = false;
-- 내 글 모아보기·수정 권한 확인
CREATE INDEX IF NOT EXISTS idx_community_posts_member
  ON community_posts (member_id, created_at DESC);

-- ── 2) 댓글·답글 ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS community_comments (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id    UUID        NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  -- 한 단계 답글 — 답글의 답글은 만들지 않는다(lib/community.ts 가 부모의 parent_id 를 확인한다)
  parent_id  UUID        REFERENCES community_comments(id) ON DELETE CASCADE,
  member_id  TEXT        NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  author_label TEXT      NOT NULL DEFAULT '회원',
  content    TEXT        NOT NULL,
  is_hidden  BOOLEAN     NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE  community_comments IS '글에 달린 댓글·한 단계 답글. 웹 서버(service_role)만 접근';
COMMENT ON COLUMN community_comments.parent_id IS '답글이면 부모 댓글 id. NULL 이면 일반 댓글';

CREATE INDEX IF NOT EXISTS idx_community_comments_post
  ON community_comments (post_id, created_at);

-- ── 3) 접근 통제 — 정책 없이 RLS (service_role 전용) ─────────
ALTER TABLE community_posts    ENABLE ROW LEVEL SECURITY;
ALTER TABLE community_comments ENABLE ROW LEVEL SECURITY;
