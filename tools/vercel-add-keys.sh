#!/usr/bin/env bash
# web/.env.local 에 적은 키를 Vercel Production + Preview 에 그대로 등록 (값은 화면에 출력하지 않음)
#   사용: tools/vercel-add-keys.sh ANTHROPIC_API_KEY RESEND_API_KEY ...
#   그다음: make vercel-pull && make encrypt
set -euo pipefail
cd "$(dirname "$0")/.."

command -v vercel >/dev/null || { echo "vercel CLI 없음: npm i -g vercel && vercel login"; exit 1; }
SRC=web/.env.local
[ -f "$SRC" ] || { echo "$SRC 없음"; exit 1; }
[ $# -gt 0 ] || { echo "사용: $0 키이름 [키이름 ...]"; exit 1; }

for k in "$@"; do
  line=$(grep -E "^$k=" "$SRC" | tail -1 || true)
  v="${line#*=}"; v="${v%\"}"; v="${v#\"}"
  if [ -z "$line" ] || [ -z "$v" ]; then echo "  [skip] $k ($SRC 에 값이 없음)"; continue; fi
  for env in production preview; do
    printf '%s' "$v" | (cd web && vercel env add "$k" --environment "$env" --no-sensitive --force --yes >/dev/null 2>&1) \
      && echo "  [set]  $k → $env" || echo "  [fail] $k → $env"
  done
done
echo "── 새 배포부터 적용돼요. 다음 git push 때 자동 반영 (바로 하려면 vercel redeploy)"
echo "── 사본·암호화: make vercel-pull && make encrypt"
