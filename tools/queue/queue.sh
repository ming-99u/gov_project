#!/usr/bin/env bash
# 피클(키 없음) 쪽 2차 가공 대기열 도구 — DB·API 키 없이 git·gh 로 대기열 브랜치만 오간다.
#
#   tools/queue/queue.sh pull           # Actions 가 만든 대기열 → .queue/pending_refine.json
#   tools/queue/queue.sh status         # 대기열 건수·생성 시각
#   tools/queue/queue.sh push <file>    # 2차 가공 결과를 pipeline/queue 브랜치에 올리고 반영 워크플로를 깨운다
#   tools/queue/queue.sh apply          # 반영 워크플로를 손으로 한 번 돌린다 (pull 하지 않은 파일도 처리)
#   tools/queue/queue.sh result         # 마지막 반영 결과(.queue/last_apply.json)와 요약
#   tools/queue/queue.sh init           # 대기열 브랜치가 없을 때 만든다 (보통은 이미 있다)
#
# 환경변수: QUEUE_REPO(기본 ming-99u/gov_project) · QUEUE_BRANCH(pipeline/queue) · QUEUE_DIR(.queue)
# 설계·파일 모양: docs/github-actions-pipeline.md
set -euo pipefail

REPO=${QUEUE_REPO:-ming-99u/gov_project}
BRANCH=${QUEUE_BRANCH:-pipeline/queue}
DIR=${QUEUE_DIR:-.queue}
ROOT=$(git rev-parse --show-toplevel 2>/dev/null || pwd)
DIR="$ROOT/$DIR"

die() { echo "✗ $*" >&2; exit 1; }
need_gh() { command -v gh >/dev/null || die "gh 가 필요합니다 (GitHub CLI)"; }

# ── 파일 받아오기 ─────────────────────────────────────────────────────────────
# Contents API 는 1MB 가 넘는 파일의 본문을 주지 않는다(content="", encoding="none").
# 2026-12-02 에 pending_refine.json 이 1.5MB 가 되자 pull 이 0바이트 파일을 받았다.
# 그래서 크기 제한이 없는 git fetch + git show 로 먼저 받고, git 을 못 쓰는 자리에서는
# Git Blobs API(100MB 까지) → Contents API(1MB 미만) 순서로 물러난다.
# 어느 쪽이든 임시 파일에 받아 두었다가 성공했을 때만 제자리로 옮긴다(0바이트 파일이 남지 않게).
QUEUE_REF="refs/pickle-queue/$BRANCH"
GIT_FETCH_TRIED=0
GIT_FETCH_OK=0

fetch_via_git() { # $1 = 저장소 경로, $2 = 받을 파일
  local path=$1 out=$2 url
  if [ "$GIT_FETCH_TRIED" = 0 ]; then
    GIT_FETCH_TRIED=1
    url=$(git -C "$ROOT" remote get-url origin 2>/dev/null || true)
    # origin 이 다른 저장소면(QUEUE_REPO 로 바꿔 쓸 때) git 으로는 받지 않는다.
    if [ -n "$url" ] && printf '%s' "$url" | grep -qiF -- "$REPO" \
       && GIT_TERMINAL_PROMPT=0 git -C "$ROOT" fetch --no-tags --quiet origin \
            "+refs/heads/$BRANCH:$QUEUE_REF" >/dev/null 2>&1; then
      GIT_FETCH_OK=1
    fi
  fi
  [ "$GIT_FETCH_OK" = 1 ] || return 1
  if git -C "$ROOT" show "$QUEUE_REF:$path" > "$out.part" 2>/dev/null && [ -s "$out.part" ]; then
    mv "$out.part" "$out"
    return 0
  fi
  rm -f "$out.part"
  return 1
}

fetch_via_blob() { # $1 = 저장소 경로, $2 = 받을 파일 — Git Blobs API (100MB 까지)
  local path=$1 out=$2 sha
  sha=$(gh api "repos/$REPO/contents/$path?ref=$BRANCH" --jq '.sha // empty' 2>/dev/null || true)
  [ -n "$sha" ] || return 1
  if gh api -H 'Accept: application/vnd.github.raw' "repos/$REPO/git/blobs/$sha" > "$out.part" 2>/dev/null \
     && [ -s "$out.part" ]; then
    mv "$out.part" "$out"
    return 0
  fi
  rm -f "$out.part"
  return 1
}

fetch_via_contents() { # $1 = 저장소 경로, $2 = 받을 파일 — Contents API (base64, 1MB 미만)
  local path=$1 out=$2
  if gh api "repos/$REPO/contents/$path?ref=$BRANCH" --jq .content 2>/dev/null \
     | python3 -c 'import base64,sys; sys.stdout.buffer.write(base64.b64decode(sys.stdin.read()))' > "$out.part" 2>/dev/null \
     && [ -s "$out.part" ]; then
    mv "$out.part" "$out"
    return 0
  fi
  rm -f "$out.part"
  return 1
}

# 저장소의 파일 하나를 그대로 받아 온다 (git → Blobs API → Contents API)
fetch_file() { # $1 = 저장소 경로, $2 = 받을 파일
  local path=$1 out=$2
  mkdir -p "$(dirname "$out")"
  fetch_via_git "$path" "$out" \
    || fetch_via_blob "$path" "$out" \
    || fetch_via_contents "$path" "$out" \
    || { echo "✗ 받지 못했습니다: $BRANCH:$path" >&2; return 1; }
}

file_size() { wc -c < "$1" | tr -d ' '; }

# 저장소의 파일 하나를 커밋한다 (있으면 덮어쓰기 — sha 자동)
put_file() { # $1 = 저장소 경로, $2 = 올릴 파일, $3 = 커밋 메시지
  local path=$1 src=$2 msg=$3
  python3 - "$REPO" "$BRANCH" "$path" "$src" "$msg" <<'PY' | gh api -X PUT "repos/$REPO/contents/$path" --input - >/dev/null
import base64, json, subprocess, sys
repo, branch, path, src, msg = sys.argv[1:6]
raw = open(src, "rb").read()
sha = subprocess.run(
    ["gh", "api", f"repos/{repo}/contents/{path}?ref={branch}", "--jq", ".sha"],
    capture_output=True, text=True,
).stdout.strip()
body = {"message": msg, "content": base64.b64encode(raw).decode(), "branch": branch}
if sha:
    body["sha"] = sha
print(json.dumps(body))
PY
}

counts() { # $1 = json 파일
  python3 - "$1" <<'PY'
import json, sys
p = sys.argv[1]
try:
    d = json.load(open(p, encoding="utf-8"))
except Exception:
    print("(읽지 못함)"); raise SystemExit
items, guides = len(d.get("items") or []), len(d.get("guides") or [])
curated = len(d.get("curated") or [])
c = d.get("counts") or {}
print(f"items={items} guides={guides} curated={curated} generated_at={d.get('generated_at', '-')} "
      f"pending={c.get('pending_normalized', '-')}")
PY
}

cmd=${1:-pull}
case "$cmd" in
  pull)
    need_gh
    fetch_file "pipeline/queue/pending_refine.json" "$DIR/pending_refine.json"
    echo "✓ $DIR/pending_refine.json ($(file_size "$DIR/pending_refine.json") bytes)"
    counts "$DIR/pending_refine.json"
    ;;
  status)
    need_gh
    fetch_file "pipeline/queue/pending_refine.json" "$DIR/pending_refine.json"
    echo "대기열: $(counts "$DIR/pending_refine.json")"
    fetch_file "pipeline/queue/refined_ready.json" "$DIR/refined_ready.json" || true
    echo "내가 올린 결과: $(counts "$DIR/refined_ready.json" 2>/dev/null || echo '(없음)')"
    ;;
  push)
    need_gh
    src=${2:-$DIR/refined_ready.json}
    [ -f "$src" ] || die "파일이 없습니다: $src"
    python3 - "$src" <<'PY' || exit 1
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8"))
n = sum(len(d.get(k) or []) for k in ("items", "guides", "curated", "skipped"))
if n == 0:
    print("✗ 반영할 건이 없습니다 (items·guides·curated·skipped 가 비었습니다)", file=sys.stderr); raise SystemExit(1)
if any(not (it.get("source") and it.get("source_id") and it.get("content_hash")) for it in d.get("skipped") or []):
    print("✗ skipped 항목에 source·source_id·content_hash 중 빠진 것이 있습니다 — 대기열의 값을 그대로 달아야 합니다",
          file=sys.stderr)
    raise SystemExit(1)
if any(not it.get("content_hash") for it in d.get("items") or []):
    print("✗ content_hash 가 없는 항목이 있습니다 — 대기열에서 받은 값을 그대로 달아야 동시 처리와 겹치지 않습니다", file=sys.stderr)
    raise SystemExit(1)
if any(not it.get("page_hash") for it in d.get("curated") or []):
    print("✗ page_hash 가 없는 curated 항목이 있습니다 — 대기열의 page_hash 를 그대로 달아야 본문 충돌을 피합니다", file=sys.stderr)
    raise SystemExit(1)
if d.get("curated") and not (d.get("items") or d.get("guides")):
    print("· curated 만 담겨 있습니다 — apply-refined.yml 이 items+guides+curated 건수로 반영 여부를 정하므로 그대로 처리됩니다")
if d.get("skipped") and not (d.get("items") or d.get("guides") or d.get("curated")):
    print("! skipped 만 담겨 있습니다 — apply-refined.yml 의 '반영할 건이 있는지' 단계가 아직 skipped 를 세지 않아"
          " 이 파일로는 반영이 시작되지 않습니다. 스킵은 가공분과 함께 보내거나, 워크플로에 skipped 를 더해야 합니다"
          " (docs/github-actions-pipeline.md 6절).", file=sys.stderr)
print(f"· 올릴 건 {n}개")
PY
    put_file "pipeline/queue/refined_ready.json" "$src" "chore(queue): 피클 2차 가공 결과 $(date -u +%Y-%m-%dT%H:%MZ)"
    echo "✓ 올렸습니다 — 반영 워크플로를 깨웁니다"
    # 파일을 올리는 것만으로는 워크플로가 돌지 않는다(워크플로 파일은 기본 브랜치에 있다).
    # repository_dispatch 로 바로 깨우고, 실패해도 09:30 안전망 실행이 집어 간다.
    if gh api -X POST "repos/$REPO/dispatches" -f event_type=refined-ready >/dev/null 2>&1; then
      echo "✓ 반영 워크플로 시작 (gh run list --workflow=apply-refined.yml 로 확인)"
    else
      echo "! 반영 워크플로를 깨우지 못했습니다 — 09:30 안전망 실행이 처리하거나, gh workflow run apply-refined.yml 로 직접 돌리세요" >&2
    fi
    ;;
  apply)
    need_gh
    gh workflow run apply-refined.yml --repo "$REPO"
    echo "✓ apply-refined 워크플로를 직접 시작했습니다"
    ;;
  result)
    need_gh
    fetch_file "pipeline/queue/last_apply.json" "$DIR/last_apply.json" || die "아직 반영 결과가 없습니다"
    python3 - "$DIR/last_apply.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8"))
c = d.get("counts") or {}
print(f"반영 {c.get('applied', 0)} · 건너뜀 {c.get('skipped', 0)} · 오류 {c.get('errors', 0)} "
      f"· 해설 {c.get('guides_applied', 0)} · 페이지 {c.get('curated_applied', 0)} "
      f"· 영구 스킵 {c.get('skips_applied', 0)} · 공개 {d.get('published', {})} · {d.get('applied_at')}")
if d.get("detail_columns_skipped"):
    print("  ! 상세 위젯 컬럼이 없는 DB 입니다 — 022_detail_blocks.sql 을 적용하세요")
for s in (d.get("skipped") or [])[:10]:
    print(f"  skip {s.get('source')}/{s.get('source_id')}: {s.get('why')}")
for e in (d.get("errors") or [])[:10]:
    print(f"  error {e.get('source')}/{e.get('source_id')}: {e.get('error')}")
for s in ((d.get("skips") or {}).get("skipped") or [])[:10]:
    print(f"  skip {s.get('source')}/{s.get('source_id')}: {s.get('why')}")
for s in ((d.get("curated") or {}).get("skipped") or [])[:10]:
    print(f"  skip page {s.get('kind')}/{s.get('slug')}: {s.get('why')}")
for e in ((d.get("curated") or {}).get("errors") or [])[:10]:
    print(f"  error page {e.get('kind')}/{e.get('slug')}: {e.get('error')}")
PY
    ;;
  init)
    need_gh
    if gh api "repos/$REPO/branches/$BRANCH" >/dev/null 2>&1; then
      echo "✓ 대기열 브랜치가 이미 있습니다: $BRANCH"
      exit 0
    fi
    default=$(gh repo view "$REPO" --json defaultBranchRef --jq .defaultBranchRef.name)
    sha=$(gh api "repos/$REPO/git/ref/heads/$default" --jq .object.sha)
    gh api -X POST "repos/$REPO/git/refs" -f ref="refs/heads/$BRANCH" -f sha="$sha" >/dev/null
    mkdir -p "$DIR"
    python3 - "$DIR" <<'PY'
import json, sys, pathlib
d = pathlib.Path(sys.argv[1])
for name, payload in (
    ("pending_refine.json", {"schema": "gov-data/refine-queue@1", "items": [], "guides": [], "curated": [],
                             "note": "gov-data ① 워크플로가 매일 갱신합니다."}),
    ("refined_ready.json", {"schema": "gov-data/refined-ready@1", "items": [], "guides": [], "curated": [],
                            "note": "피클이 2차 가공 결과를 커밋하는 파일입니다."}),
):
    (d / name).write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
PY
    put_file "pipeline/queue/pending_refine.json" "$DIR/pending_refine.json" "chore(queue): 대기열 브랜치 초기화"
    put_file "pipeline/queue/refined_ready.json" "$DIR/refined_ready.json" "chore(queue): 대기열 브랜치 초기화"
    echo "✓ 대기열 브랜치를 만들었습니다: $BRANCH"
    ;;
  *)
    tail -n +2 "$0" | sed -n '2,12p'
    exit 2
    ;;
esac
