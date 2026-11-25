"""env_sync.cf_plan 자체 점검 — python3 tools/test_env_sync.py (make test 에서 돈다)"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import env_sync as e  # noqa: E402

src = {
    "SUPABASE_URL": "https://prod.example", "SUPABASE_SERVICE_KEY": "prodkey",
    "PREVIEW_SUPABASE_URL": "https://preview.example", "PREVIEW_SUPABASE_SERVICE_KEY": "previewkey",
    "NEXTAUTH_URL": "https://gov.example", "NEXT_PUBLIC_URL": "https://gov.example",
    "AUTH_SECRET": "s", "CRON_SECRET": "c", "GOV_API_KEY": "mcp-only", "ANTHROPIC_API_KEY": "gone", "KAKAO_CLIENT_ID": "",
    "NEXT_PUBLIC_GA_ID": "G-1", "NEXT_PUBLIC_VAPID_PUBLIC_KEY": "v",
}

# 시험 단계: 프리뷰 DB + workers.dev, 광고·GA 없음, 수집기·없앤 기능·빈 값 제외, 공개값은 Worker 에 안 감
w, s, v = e.cf_plan(src, prod=False)
assert w["SUPABASE_URL"] == "https://preview.example" and w["SUPABASE_SERVICE_KEY"] == "previewkey"
assert w["NEXTAUTH_URL"] == e.CF_TEST_URL and v["NEXT_PUBLIC_URL"] == e.CF_TEST_URL
assert not {"GOV_API_KEY", "ANTHROPIC_API_KEY", "KAKAO_CLIENT_ID", "PREVIEW_SUPABASE_URL"} & set(w)
assert not any(k.startswith("NEXT_PUBLIC_") for k in w)
assert "NEXT_PUBLIC_GA_ID" not in v and s["CF_BUILD_SUPABASE_URL"] == "https://preview.example"
assert "CRON_SECRET" not in s and "NOTIFY_CRON_URL" not in v  # 미리보기는 크론 꺼짐

# 운영: .env 값 그대로 + GA
w, s, v = e.cf_plan(src, prod=True)
assert w["SUPABASE_URL"] == "https://prod.example" and w["NEXTAUTH_URL"] == "https://gov.example"
assert v["NEXT_PUBLIC_GA_ID"] == "G-1" and s["CF_BUILD_SUPABASE_SERVICE_KEY"] == "prodkey"
assert v["NOTIFY_CRON_URL"] == "https://gov.example" and s["CRON_SECRET"] == "c"

print("env_sync cf_plan checks passed")
