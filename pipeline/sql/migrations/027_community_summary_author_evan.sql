-- ============================================================
-- 027_community_summary_author_evan.sql
-- 후기 게시판에 파이프라인이 채우는 글의 작성자 이름을 '익명(evan)' 으로 바꾼다
--
-- 왜 필요한가
--   그 글은 읽는 사람에게 **회원이 직접 쓴 후기와 똑같이** 보여야 한다. 예전 라벨
--   '익명(웹 후기 요약)' 은 "남의 글을 요약했다" 는 사실을 화면에 드러낸다.
--   글쓴이는 늘 같은 익명 닉네임(익명(evan))이고, 제목·본문에서도 출처·원작성자·요약 문구를 뺀다.
--
-- 무엇을 바꾸나
--   source_type='web_summary' 인 글의 author_label 만 '익명(evan)' 으로 바꾼다. 회원 글(member)은 건드리지 않는다.
--   제목·본문은 파이프라인이 고친다 — merge 뒤 community_summary_seed(limit=50) 를 한 번 돌리면
--   기존 글은 update(제목·본문·라벨), 없는 글은 create 로 맞춰진다. 이 SQL 은 그 전에 라벨만 확실히 맞춘다.
--
-- 안전성
--   · 멱등: 다시 돌려도 같은 결과
--   · 이 파일을 실행하지 않아도 웹·파이프라인은 그대로 돈다(seed 가 라벨까지 함께 고친다).
-- ============================================================

UPDATE community_posts
   SET author_label = '익명(evan)'
 WHERE source_type = 'web_summary'
   AND author_label IS DISTINCT FROM '익명(evan)';

COMMENT ON COLUMN community_posts.source_type IS
  'member = 회원이 직접 쓴 글(기본) / web_summary = 파이프라인이 채운 후기 글(화면에서는 회원 글과 똑같이 보인다)';

-- 확인용 (따로 실행)
-- SELECT author_label, count(*) FROM community_posts WHERE source_type = 'web_summary' GROUP BY 1;
