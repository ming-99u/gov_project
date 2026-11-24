-- 024: 보안 — 운영자 플래그(DB) + 개인정보 테이블 RLS + 가입 동의 기록 보강
--
-- 왜 필요한가
--  ① 운영자 판별이 코드(admin@gmail.com 하드코딩)와 환경변수에만 기대고 있었다. 그 주소가 DB 에 아직
--     없으면 누구든 그 주소로 먼저 가입해 운영자가 될 수 있었다(권한 탈취). DB 플래그를 정식 경로로 둔다.
--  ② members·user_profiles·alert_settings·push_subscriptions·notification_log·curated_pages 는
--     RLS 가 꺼져 있었다. 지금은 서버가 service_role 키로만 접근하지만, anon 키가 노출되거나
--     브라우저에서 supabase-js 를 쓰는 코드가 하나만 생겨도 개인정보가 그대로 읽힌다.
--     정책을 두지 않고 RLS 만 켜서 **service_role 만 통과**하게 닫는다 (007 bookmarks·008 chat_usage 와 같은 방식).
--
-- 안전성
--  - 멱등: ADD COLUMN IF NOT EXISTS / ENABLE ROW LEVEL SECURITY (다시 돌려도 무해)
--  - 이 파일을 실행하지 않아도 웹은 그대로 돈다.
--      · is_admin 이 없으면 lib/admin.ts 가 ADMIN_EMAILS 만 본다 (기본 운영자 계정은 코드에서 없앴다)
--      · overseas_agreed_at·age_confirmed_at 이 없으면 createMember 가 그 두 칸만 빼고 다시 넣는다
--  - RLS 는 service_role 키에는 걸리지 않는다. 웹·MCP·Actions 모두 SUPABASE_SERVICE_KEY 하나만 쓴다.
--
-- 실행 뒤 할 일 (운영자 계정에 플래그 켜기 — 한 번만)
--   UPDATE members SET is_admin = true WHERE email = '본인 운영자 이메일';
--   (017 3단계로 평문 email 칸을 비웠다면) SELECT id FROM members WHERE email_lookup = '<앱이 만든 조회값>';
--   또는 Supabase 표 편집기에서 해당 행의 is_admin 을 직접 true 로 바꾼다.
--   ANON 키로는 이 값을 바꿀 수 없다(앱 코드에도 쓰기 경로가 없다).

-- ── 1) 운영자 플래그 ──────────────────────────────────────
ALTER TABLE members ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN members.is_admin IS
  '운영자(/admin·/api/admin) 접근 권한. 있으면 환경변수 ADMIN_EMAILS 보다 우선한다. 앱 코드로 바꾸는 경로는 없다';

-- 운영자 행만 빠르게 찾기 (운영자는 1~2명)
CREATE INDEX IF NOT EXISTS idx_members_is_admin ON members (id) WHERE is_admin;

-- ── 2) 가입 동의 기록 — 국외 이전 동의 · 만 14세 이상 확인 ──
-- 016 의 agreed_at(약관+수집)과 따로 남긴다. 「개인정보 보호법」 제28조의8 은 국외 이전 동의를
-- 수집 동의와 분리해 받도록 하고, 제22조의2 는 만 14세 미만에 법정대리인 동의를 요구한다.
-- 이 서비스는 만 14세 미만 가입을 받지 않으므로 '확인 시각'만 남긴다.
ALTER TABLE members ADD COLUMN IF NOT EXISTS overseas_agreed_at TIMESTAMPTZ;
ALTER TABLE members ADD COLUMN IF NOT EXISTS age_confirmed_at   TIMESTAMPTZ;

COMMENT ON COLUMN members.overseas_agreed_at IS '개인정보 국외 이전 동의 시각 (가입 화면에서 따로 체크). NULL = 동의 기록 없음';
COMMENT ON COLUMN members.age_confirmed_at   IS '만 14세 이상 확인 시각 (가입 화면에서 따로 체크). NULL = 확인 기록 없음';

-- ── 3) 개인정보·운영 테이블 — 정책 없이 RLS (service_role 전용) ──
-- 정책(policy)을 만들지 않으면 anon·authenticated 역할은 아무 행도 읽고 쓸 수 없다.
-- 웹은 service_role 키로만 접근하므로 화면 동작은 그대로다.
ALTER TABLE members             ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE alert_settings      ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_log    ENABLE ROW LEVEL SECURITY;
ALTER TABLE curated_pages       ENABLE ROW LEVEL SECURITY;
