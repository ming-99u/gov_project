#!/usr/bin/env bash
# Vercel Preview 환경을 Production 과 같게 맞추고 최신 미리보기 재배포
#  - Production 사본(web/.env.vercel.production)의 키를 Preview 에도 넣는다 (같은 값)
#  - 제외: NEXTAUTH_URL — 운영 주소가 들어가면 미리보기에서 로그인 시 운영 사이트로 넘어간다
#          (없으면 NextAuth 가 접속한 주소를 자동으로 씀, trustHost)
#  - 광고: AdSense 는 승인 도메인(gov.mmiinngg.com)에서만 채워지므로 미리보기(vercel.app)에서는
#          코드·자리는 같지만 광고는 안 나온다 (안 채워진 칸은 자동으로 접힘)
#  - 주의: 별도 개발 DB가 없어 미리보기도 운영 DB를 쓴다
# 값은 화면에 출력하지 않고 stdin 으로만 전달한다.
set -euo pipefail
cd "$(dirname "$0")/.."

command -v vercel >/dev/null || { echo "vercel CLI 없음: npm i -g vercel && vercel login"; exit 1; }
SRC=web/.env.vercel.production
[ -f "$SRC" ] || { echo "$SRC 없음: make decrypt 또는 make vercel-pull 먼저"; exit 1; }

EXCLUDE="NEXTAUTH_URL"

echo "── Preview 를 Production 과 같게"
grep -E '^[A-Z_][A-Z0-9_]*=' "$SRC" | while IFS= read -r line; do
  k="${line%%=*}"; v="${line#*=}"; v="${v%\"}"; v="${v#\"}"
  if [[ " $EXCLUDE " == *" $k "* ]]; then echo "  [skip] $k (미리보기에서는 제외)"; continue; fi
  [ -n "$v" ] || { echo "  [skip] $k (값 없음)"; continue; }
  printf '%s' "$v" | (cd web && vercel env add "$k" --environment preview --no-sensitive --force --yes >/dev/null 2>&1) \
    && echo "  [set]  $k" || echo "  [fail] $k"
done

echo "── 최신 미리보기 재배포 (환경변수는 새 배포부터 적용)"
latest=$(cd web && vercel ls 2>/dev/null | grep -m1 -oE 'https://gov-project-[a-z0-9]+-[^ ]+\.vercel\.app' || true)
if [ -n "$latest" ]; then
  new=$(cd web && vercel redeploy "$latest" --environment preview 2>/dev/null | grep -oE 'https://gov-project-[a-z0-9]+-[^ ]+\.vercel\.app' | tail -1 || true)
  echo "  [redeploy] 새 미리보기: ${new:-cd web && vercel ls 의 맨 위}"
else
  echo "  최신 미리보기를 찾지 못했어요 — 다음 git push 때 자동으로 적용됩니다"
fi
