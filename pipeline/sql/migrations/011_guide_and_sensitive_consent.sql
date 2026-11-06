-- 011: 상세 해설 필드 + 민감정보 별도 동의 기록
-- 둘 다 NULL 허용 컬럼 추가만 한다 (기존 데이터·코드에 영향 없음).

-- 1) programs.guide — 상세 페이지 해설 (2차 가공 때 채움, 없으면 화면에서 해당 칸을 숨김)
--    {
--      "quick":     {"who": "...", "amount": "...", "when": "...", "where": "..."},  -- 상단 4문장
--      "checklist": ["만 19~34세인가요?", ...],        -- 자격 체크리스트 (질문형)
--      "documents": ["신분증", ...],                   -- 필요 서류
--      "mistakes":  ["...", ...],                      -- 자주 하는 실수 (원문 근거 있는 것만)
--      "compare":   [{"name": "아동수당", "diff": "..."}],  -- 유사 제도 비교
--      "faq":       [{"q": "...", "a": "..."}]
--    }
ALTER TABLE programs ADD COLUMN IF NOT EXISTS guide JSONB;
COMMENT ON COLUMN programs.guide IS '상세 해설(quick·checklist·documents·mistakes·compare·faq). docs/refine-rules.md 6항';

-- 2) user_profiles.sensitive_consent_at — '장애'·'임신·출산' 같은 건강 관련 조건 저장에 대한 별도 동의 시각
--    (개인정보 보호법 제23조 민감정보). NULL 이면 해당 조건은 저장하지 않는다.
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS sensitive_consent_at TIMESTAMPTZ;
COMMENT ON COLUMN user_profiles.sensitive_consent_at IS '민감정보(건강 관련 조건) 별도 동의 시각. NULL 이면 해당 조건 미저장';
