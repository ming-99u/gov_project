#!/usr/bin/env bash
# Vercel Preview 환경에 DB 키 추가 + 최신 미리보기 재배포
#  - Production 사본(web/.env.vercel.production)의 SUPABASE_URL·SUPABASE_SERVICE_KEY 를 Preview 에도 넣는다
#  - NEXTAUTH_URL 은 넣지 않는다 (미리보기 주소 대신 운영 주소로 로그인이 넘어가므로)
#  - 주의: 별도 개발 DB가 없어 미리보기도 운영 DB를 쓴다
# 값은 화면에 출력하지 않고 stdin 으로만 전달한다.
set -euo pipefail
cd "$(dirname "$0")/.."

command -v vercel >/dev/null || { echo "vercel CLI 없음: npm i -g vercel && vercel login"; exit 1; }
SRC=web/.env.vercel.production
[ -f "$SRC" ] || { echo "$SRC 없음: make decrypt 또는 make vercel-pull 먼저"; exit 1; }

val() {
  local v
  v=$(grep -E "^$1=" "$SRC" | tail -1 | cut -d= -f2-)
  v="${v%\"}"; v="${v#\"}"
  printf '%s' "$v"
}

echo "── Preview 에 추가"
for k in SUPABASE_URL SUPABASE_SERVICE_KEY; do
  v=$(val "$k")
  [ -n "$v" ] || { echo "  [skip] $k (사본에 값 없음)"; continue; }
  printf '%s' "$v" | (cd web && vercel env add "$k" --environment preview --no-sensitive --force --yes >/dev/null) \
    && echo "  [add]  $k"
done

echo "── 최신 미리보기 재배포 (환경변수는 새 배포부터 적용)"
latest=$(cd web && vercel ls 2>/dev/null | grep -m1 -oE 'https://gov-project-[a-z0-9]+-[^ ]+\.vercel\.app' || true)
if [ -n "$latest" ]; then
  (cd web && vercel redeploy "$latest" --environment preview >/dev/null) && echo "  [redeploy] $latest"
  echo "  새 미리보기 주소: cd web && vercel ls 의 맨 위"
else
  echo "  최신 미리보기를 찾지 못했어요 — 다음 git push 때 자동으로 적용됩니다"
fi
