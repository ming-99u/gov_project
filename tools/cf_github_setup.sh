#!/bin/bash
# Cloudflare 배포용 GitHub 설정 — 한 번만 직접 실행한다 (.github/workflows/cloudflare-deploy.yml 이 쓰는 값).
#  1) 배포 전용 Cloudflare 토큰 생성 (Workers 스크립트·R2 쓰기, 계정 읽기만)
#  2) 토큰·계정 ID·빌드용 DB 값(web/.env.local = 미리보기 DB)을 저장소 시크릿에
#  3) 화면에 박히는 공개값을 저장소 변수에
# 비밀값은 화면에 찍지 않는다. 필요: cf auth login, gh auth login
set -euo pipefail
REPO=ming-99u/gov_project
ACC=85f3233a755ca20261742bdf3a5302b6
ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/web/.env.local"
get() { grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2- | sed -E 's/^"(.*)"$/\1/'; }

POL='[{"effect":"allow","permission_groups":[{"id":"e086da7e2179491d91ee5f35b3ca210a"},{"id":"bf7481a1826f439697cb59a20b22293e"},{"id":"c1fde68c7bcc44588cbb6ddbc16d6480"}],"resources":{"com.cloudflare.api.account.'"$ACC"'":"*"}}]'
# cf 가 PATH 에 없으면(nvm 의 다른 Node 버전 등) npx 로 받아 쓴다
if command -v cf >/dev/null; then CF=(cf); else CF=(npx --yes cf@1.0.0-rc.5); fi
OUT=$(cd /tmp && "${CF[@]}" accounts tokens create --name "gov-project-github-deploy" --policies "$POL")
# 출력 형식(JSON/키: 값)에 상관없이 value 칸만 뽑는다
TOKEN=$(printf '%s' "$OUT" | python3 -c 'import re,sys;m=re.search(r"\bvalue\"?\s*[:=]\s*\"?([A-Za-z0-9_.-]{30,})",sys.stdin.read());print(m.group(1) if m else "")')
[ -n "$TOKEN" ] || { echo "토큰 값을 못 읽었다 — 대시보드 API 토큰 목록에서 gov-project-github-deploy 를 지우고 다시 실행"; exit 1; }

printf '%s' "$TOKEN" | gh secret set CLOUDFLARE_API_TOKEN --repo "$REPO"
printf '%s' "$ACC" | gh secret set CLOUDFLARE_ACCOUNT_ID --repo "$REPO"
get SUPABASE_URL | gh secret set CF_BUILD_SUPABASE_URL --repo "$REPO"
get SUPABASE_SERVICE_KEY | gh secret set CF_BUILD_SUPABASE_SERVICE_KEY --repo "$REPO"
for v in NEXT_PUBLIC_VAPID_PUBLIC_KEY NEXT_PUBLIC_OPERATOR_NAME NEXT_PUBLIC_CONTACT_EMAIL; do
  val=$(get "$v"); [ -n "$val" ] && gh variable set "$v" --repo "$REPO" --body "$val"
done
echo "완료: 시크릿 4개·변수 설정. 토큰 길이 ${#TOKEN}"
