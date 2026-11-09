-- 016: members 동의 기록 — 가입 시 약관·개인정보 수집 동의(필수)와 알림 수신 동의(선택) 시각
-- 가입 화면(이메일)은 체크박스, 소셜은 버튼 위 고지에 동의하고 진행한 시각을 남긴다.
-- 기존 회원은 NULL (동의 기록이 없던 시기) — 다음 로그인 때 받을지는 운영 판단.
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS agreed_at           TIMESTAMPTZ,   -- 이용약관 + 개인정보 수집·이용 (필수)
  ADD COLUMN IF NOT EXISTS marketing_agreed_at TIMESTAMPTZ;   -- 이메일·SMS 알림 수신 (선택). NULL 이면 알림 기본 OFF

COMMENT ON COLUMN members.agreed_at           IS '이용약관·개인정보 수집 이용 동의 시각 (가입 때). NULL = 동의 기록 없음(016 이전 가입)';
COMMENT ON COLUMN members.marketing_agreed_at IS '알림(이메일·SMS) 수신 선택 동의 시각. NULL = 미동의';
