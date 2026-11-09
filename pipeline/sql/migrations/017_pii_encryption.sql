-- 017: 회원 개인정보 암호화 — 1단계 (칸 추가만)
--
-- 설계는 docs/pii-encryption.md. 여기는 **칸을 더하기만** 한다.
-- 기존 평문 칸은 그대로 두고, 코드가 양쪽에 다 쓰는 기간을 거친 뒤(2단계 백필),
-- 3단계에서 읽기를 암호문으로 돌리고 평문을 비운다. 평문 칸 DROP 은 그 다음 배포다.
-- 그래서 이 마이그레이션만 돌려도 **아무것도 깨지지 않고 롤백도 된다**.
--
-- 암호문 형식: v1.<base64url(iv)>.<base64url(authTag)>.<base64url(암호문)>  (AES-256-GCM)
-- AAD 로 '<테이블>.<칸>.<member_id>' 를 묶어서, 암호문을 다른 행·다른 칸에 옮겨 붙이면 복호화가 깨진다.

-- ── members ───────────────────────────────────────────────
ALTER TABLE members
  ADD COLUMN IF NOT EXISTS email_enc    TEXT,   -- 암호화된 이메일
  ADD COLUMN IF NOT EXISTS email_lookup TEXT,   -- 조회칸: base64url(HMAC-SHA256(PII_INDEX_KEY, 소문자·trim 한 이메일))
  ADD COLUMN IF NOT EXISTS name_enc     TEXT,
  ADD COLUMN IF NOT EXISTS phone_enc    TEXT;

COMMENT ON COLUMN members.email_enc    IS '암호화된 이메일 (AES-256-GCM). 전환기엔 NULL 일 수 있다';
COMMENT ON COLUMN members.email_lookup IS '이메일 조회칸(HMAC). 로그인·중복가입 차단이 이걸로 찾는다. 2단계 백필 뒤 UNIQUE';
COMMENT ON COLUMN members.name_enc     IS '암호화된 이름';
COMMENT ON COLUMN members.phone_enc    IS '암호화된 전화번호. 지금은 쓰는 코드가 없다 (문자 알림을 붙일 때 푼다)';

-- 조회칸 인덱스 — UNIQUE 는 아직 걸지 않는다. 백필 전이라 전부 NULL 이고,
-- 중복이 있으면 백필 때 걸러야 하기 때문. UNIQUE 는 2단계에서 건다.
CREATE INDEX IF NOT EXISTS idx_members_email_lookup ON members(email_lookup);

-- ── user_profiles ─────────────────────────────────────────
-- 숫자 칸들이 TEXT(암호문)로 바뀌므로 칸 이름을 따로 둔다.
-- birth_year(INTEGER) → birth_date: 만 나이를 정확히 계산하려면 생년월일이 필요하다.
-- 자격이 '만 나이' 로 적힌 사업과 '출생연도 구간' 으로 적힌 사업이 섞여 있어서
-- 둘 다 계산해 3단(충족·확인 필요·미해당)으로 판정한다. lib/age.ts 참고.
ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS birth_date_enc     TEXT,  -- 'YYYY-MM-DD' 를 암호화
  ADD COLUMN IF NOT EXISTS monthly_income_enc TEXT,
  ADD COLUMN IF NOT EXISTS household_size_enc TEXT,
  ADD COLUMN IF NOT EXISTS region_enc         TEXT,
  ADD COLUMN IF NOT EXISTS district_enc       TEXT,
  ADD COLUMN IF NOT EXISTS conditions_enc     TEXT;  -- 문자열 배열을 JSON 으로 말아서 한 칸에

COMMENT ON COLUMN user_profiles.birth_date_enc     IS '암호화된 생년월일 YYYY-MM-DD. 기존 birth_year 는 YYYY-12-31 로 옮긴다(docs/pii-encryption.md)';
COMMENT ON COLUMN user_profiles.monthly_income_enc IS '암호화된 월 소득(원)';
COMMENT ON COLUMN user_profiles.household_size_enc IS '암호화된 가구원 수';
COMMENT ON COLUMN user_profiles.region_enc         IS '암호화된 시도';
COMMENT ON COLUMN user_profiles.district_enc       IS '암호화된 시군구';
COMMENT ON COLUMN user_profiles.conditions_enc     IS '암호화된 자격 조건 JSON 배열. 장애·임신 등 민감정보(법 제23조)가 들어간다';
