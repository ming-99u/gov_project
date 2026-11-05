#!/usr/bin/env bash
# Vercel 운영 환경변수 정리 (1회성, 2026-11-05)
#  - 삭제: AIRTABLE_API_KEY, AIRTABLE_BASE_ID (미사용), NEXTAUTH_SECRET (AUTH_SECRET 과 중복)
#  - 추가(Production): 웹푸시·이메일·Cron 키 — 나중에 알림 기능을 켤 때 바로 쓰도록
#      VAPID 3개·RESEND_FROM 은 web/.env.local 값을 그대로 사용
#      CRON_SECRET 은 운영용으로 새로 생성 (로컬과 다른 값)
#      RESEND_API_KEY 는 로컬에도 값이 없어 건너뜀 (발급 후 따로 추가)
#  - 끝나면 make vercel-pull 로 사본(web/.env.vercel.production) 갱신
# 값은 화면에 출력하지 않고 stdin 으로만 전달한다.
set -euo pipefail
cd "$(dirname "$0")/.."

command -v vercel >/dev/null || { echo "vercel CLI 없음: npm i -g vercel && vercel login"; exit 1; }
LOCAL=web/.env.local

val() {  # .env 파일에서 값 추출 (앞뒤 따옴표 제거)
  local v
  v=$(grep -E "^$1=" "$LOCAL" | tail -1 | cut -d= -f2-)
  v="${v%\"}"; v="${v#\"}"
  printf '%s' "$v"
}

echo "── 삭제 (모든 환경)"
for k in AIRTABLE_API_KEY AIRTABLE_BASE_ID NEXTAUTH_SECRET; do
  (cd web && vercel env rm "$k" --yes >/dev/null 2>&1) && echo "  [rm]   $k" || echo "  [skip] $k (없음)"
done

echo "── 추가 (Production)"
add() {  # add <이름> <값>
  [ -n "$2" ] || { echo "  [skip] $1 (값 없음)"; return; }
  printf '%s' "$2" | (cd web && vercel env add "$1" --environment production --no-sensitive --force >/dev/null) \
    && echo "  [add]  $1"
}
add NEXT_PUBLIC_VAPID_PUBLIC_KEY "$(val NEXT_PUBLIC_VAPID_PUBLIC_KEY)"
add VAPID_PRIVATE_KEY            "$(val VAPID_PRIVATE_KEY)"
add VAPID_SUBJECT                "$(val VAPID_SUBJECT)"
add RESEND_FROM                  "$(val RESEND_FROM)"
add CRON_SECRET                  "$(openssl rand -base64 32)"

echo "── 사본 갱신"
make vercel-pull
echo
echo "완료. 다음: make encrypt → 커밋·푸시"
echo "※ Vercel 환경변수는 다음 배포부터 적용됩니다 (알림 기능 만들 때 배포하면 됨)."
