"""루트 .env 하나를 원본으로 web/.env.local 과 Vercel(운영·미리보기)을 맞춘다.

사용 (리포 루트에서, 보통은 make 로):
  python3 tools/env_sync.py local    web/.env.local 만 다시 만든다            (make env-local, make decrypt 후 자동)
  python3 tools/env_sync.py check    Vercel 과 .env 가 어디 다른지만 보여준다  (make env-check)
  python3 tools/env_sync.py push     local + 바뀐 키만 Vercel 운영·미리보기에 업로드 (make env-sync)

규칙
  · 값은 절대 화면에 출력하지 않는다 (키 이름과 상태만).
  · MCP_ONLY 키는 Vercel 에 올리지 않는다.
  · LOCAL_OVERRIDES 키는 web/.env.local 에서만 로컬 주소로 바꾼다.
  · PREVIEW_EXCLUDE 키는 미리보기에 올리지 않는다 (NEXTAUTH_URL 이 있으면 미리보기 로그인이 운영으로 넘어감).
  · VERCEL_ONLY 키는 Vercel 에서만 관리한다 (Secret·여러 줄 값). .env 에 없어도 [extra] 로 안 띄우고, 있어도 안 올린다.
  · PREVIEW_OVERRIDES: .env 에 PREVIEW_SUPABASE_URL·PREVIEW_SUPABASE_SERVICE_KEY 가 둘 다 있으면
    Vercel 미리보기와 web/.env.local 의 SUPABASE_URL·SUPABASE_SERVICE_KEY 를 프리뷰 DB 값으로 바꾼다.
    운영(production)과 루트 .env(=gov-data MCP 가 읽는 값)는 그대로 운영 DB 다. PREVIEW_* 키 자체는 어디에도 안 올린다.
  · .env 에서 값이 빈 키는 올리지 않고, Vercel 에만 있는 키도 지우지 않는다 (알려만 줌).

Cloudflare (Workers + GitHub Actions 배포, .github/workflows/cloudflare-deploy.yml)
  python3 tools/env_sync.py cf-check [--prod]   올릴 키 이름만 보여준다                 (make env-cf-check)
  python3 tools/env_sync.py cf [--prod]         Worker 시크릿 + GitHub 시크릿·변수에 올린다 (make env-cf)
  · 기본은 미리보기: Worker gov-project-preview(wrangler --env preview) + GitHub 환경 preview.
    프리뷰 DB + 미리보기 주소, 광고·GA 공개값은 안 넣는다 (Vercel Preview 와 같은 자리).
  · --prod 는 운영: Worker gov-project + GitHub 환경 production. 운영 DB + .env 의 주소 + 광고·GA.
  · Worker 시크릿 = 실행 중 쓰는 서버 키 (NEXT_PUBLIC_* 제외). wrangler secret bulk 로 한 번에.
  · GitHub 환경 = 빌드 때만 쓰는 값: 시크릿 CF_BUILD_SUPABASE_URL·_SERVICE_KEY(미리 렌더용), 변수 NEXT_PUBLIC_*.
    --prod 때만 production 환경 시크릿 CRON_SECRET + 저장소 변수 NOTIFY_CRON_URL → 알림 크론(notify-cron.yml)이 켜진다.
  · 지우지는 않는다 (빈 값·제외 키는 건너뜀).
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / ".env"
LOCAL = ROOT / "web" / ".env.local"
WEB = ROOT / "web"

MCP_ONLY = {
    "GOV_API_KEY",
    "YOUTH_POLICY_API_KEY",
    "YOUTH_CONTENT_API_KEY",
    "GOV_REFINE_RULES_FILE",
    # 네이버 검색(NAVER API HUB) — 후기 후보 수집기(reviews_search) 전용, 웹은 안 쓴다
    "NAVER_SEARCH_CLIENT_ID",
    "NAVER_SEARCH_CLIENT_SECRET",
}
LOCAL_URL = "http://localhost:3001"
LOCAL_OVERRIDES = {"NEXTAUTH_URL": LOCAL_URL, "NEXT_PUBLIC_URL": LOCAL_URL}
PREVIEW_EXCLUDE = {"NEXTAUTH_URL"}
# Secret 은 pull 로 값을 못 받아 매번 diff 로 보이고, 다시 올리면 일반 변수로 바뀐다 → 싱크 대상에서 뺀다
VERCEL_ONLY = {"GA_SERVICE_ACCOUNT_JSON"}
# 프리뷰 DB 분리 — 운영 DB 키 → 대신 쓸 PREVIEW_ 키. 미리보기 배포와 로컬 개발만 프리뷰 DB 를 본다.
PREVIEW_OVERRIDES = {
    "SUPABASE_URL": "PREVIEW_SUPABASE_URL",
    "SUPABASE_SERVICE_KEY": "PREVIEW_SUPABASE_SERVICE_KEY",
}
PREVIEW_ONLY = set(PREVIEW_OVERRIDES.values())  # 원본 .env 에만 둔다
ENVIRONMENTS = ("production", "preview")
SYSTEM_PREFIXES = ("VERCEL", "TURBO_", "NX_")

LINE = re.compile(r"^([A-Za-z_][A-Za-z0-9_]*)=(.*)$")


def parse(path: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8").splitlines():
        m = LINE.match(raw.strip())
        if not m:
            continue
        v = m.group(2).strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
            v = v[1:-1]
        out[m.group(1)] = v
    return out


def quote(v: str) -> str:
    return f'"{v}"' if re.search(r"[\s<>#\"']", v) else v


def preview_db(src: dict[str, str]) -> dict[str, str]:
    """PREVIEW_* 가 전부 채워져 있으면 {운영키: 프리뷰값}, 아니면 {} (= 지금처럼 운영 DB)."""
    vals = {k: src.get(p, "") for k, p in PREVIEW_OVERRIDES.items()}
    if not any(vals.values()):
        return {}
    if not all(vals.values()):
        missing = ", ".join(p for k, p in PREVIEW_OVERRIDES.items() if not vals[k])
        sys.exit(f"  [fail] 프리뷰 DB 값이 일부만 있습니다 — {missing} 도 채우거나 둘 다 비우세요")
    if vals["SUPABASE_URL"].rstrip("/") == src.get("SUPABASE_URL", "").rstrip("/"):
        sys.exit("  [fail] PREVIEW_SUPABASE_URL 이 운영 SUPABASE_URL 과 같습니다 — 분리가 안 됩니다")
    return vals


def write_local(src: dict[str, str]) -> None:
    preview = preview_db(src)
    lines = [
        "# ══════════════════════════════════════════════════════════",
        "#  web/.env.local — 자동 생성 파일. 직접 고치지 마세요 (다음 동기화 때 덮어씀)",
        "#  원본: 루트 .env  →  make env-sync (또는 make env-local)",
        f"#  주소 키는 로컬용({LOCAL_URL})으로 바뀌어 있습니다.",
        "# ══════════════════════════════════════════════════════════",
    ]
    for k, v in src.items():
        if k in MCP_ONLY or k in VERCEL_ONLY or k in PREVIEW_ONLY:
            continue
        lines.append(f"{k}={quote(LOCAL_OVERRIDES.get(k, preview.get(k, v)))}")
    LOCAL.write_text("\n".join(lines) + "\n", encoding="utf-8")
    os.chmod(LOCAL, 0o600)
    db = "프리뷰 DB" if preview else "운영 DB (PREVIEW_SUPABASE_* 없음)"
    print(f"  [local] web/.env.local 생성 ({len(lines) - 5}개 키, DB: {db})")


def vercel(*args: str, stdin: str | None = None) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["vercel", *args], cwd=WEB, input=stdin, text=True, capture_output=True)


def pull(env: str) -> dict[str, str]:
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "pulled.env"
        r = vercel("env", "pull", str(f), f"--environment={env}", "--yes")
        if r.returncode != 0:
            sys.exit(f"  [fail] vercel env pull ({env}) 실패 — vercel login / vercel link 확인")
        return {k: v for k, v in parse(f).items() if not k.startswith(SYSTEM_PREFIXES)}


def wanted(src: dict[str, str], env: str) -> dict[str, str]:
    skip = MCP_ONLY | VERCEL_ONLY | PREVIEW_ONLY | (PREVIEW_EXCLUDE if env == "preview" else set())
    out = {k: v for k, v in src.items() if k not in skip}
    if env == "preview":
        out.update(preview_db(src))
    return out


def compare(src: dict[str, str], push: bool) -> int:
    changed = 0
    for env in ENVIRONMENTS:
        note = " (DB: 프리뷰)" if env == "preview" and preview_db(src) else ""
        print(f"── Vercel {env}{note}")
        remote = pull(env)
        want = wanted(src, env)
        for k, v in want.items():
            if not v:
                note = " (Vercel 에는 값 있음 — 그대로 둠)" if remote.get(k) else ""
                print(f"  [empty] {k}{note}")
                continue
            if remote.get(k) == v:
                print(f"  [same]  {k}")
                continue
            changed += 1
            label = "new " if k not in remote else "diff"
            if not push:
                print(f"  [{label}]  {k}")
                continue
            r = vercel("env", "add", k, "--environment", env, "--no-sensitive", "--force", "--yes", stdin=v)
            print(f"  [set]   {k}" if r.returncode == 0 else f"  [fail]  {k}")
        for k in sorted(set(remote) - set(want) - VERCEL_ONLY):
            print(f"  [extra] {k} — Vercel 에만 있음 (지우지 않음. 필요 없으면: cd web && vercel env rm {k} {env})")
    return changed


GH_REPO = "ming-99u/gov_project"
CF_TEST_URL = "https://gov-project-preview.bokji-alimi.workers.dev"  # 미리보기 Worker
URL_KEYS = ("NEXTAUTH_URL", "NEXT_PUBLIC_URL")
# 없앤 기능의 키 — 어디에도 올리지 않는다
CF_EXCLUDE = {"ANTHROPIC_API_KEY"}
# 시험 단계(workers.dev)에서는 광고·통계를 켜지 않는다
CF_PROD_ONLY_PUBLIC = {"NEXT_PUBLIC_ADSENSE_ID", "NEXT_PUBLIC_GA_ID"}


def cf_plan(src: dict[str, str], prod: bool) -> tuple[dict[str, str], dict[str, str], dict[str, str]]:
    """(Worker 시크릿, GitHub 시크릿, GitHub 변수). 빈 값은 뺀다."""
    base = {k: v for k, v in src.items() if k not in MCP_ONLY | VERCEL_ONLY | PREVIEW_ONLY | CF_EXCLUDE}
    if not prod:
        db = preview_db(src)
        if not db:
            sys.exit("  [fail] 시험 단계는 프리뷰 DB 로만 올린다 — .env 에 PREVIEW_SUPABASE_* 를 채우거나 --prod")
        base.update(db)
        base.update({k: CF_TEST_URL for k in URL_KEYS})
    worker = {k: v for k, v in base.items() if v and not k.startswith("NEXT_PUBLIC_")}
    gh_secrets = {f"CF_BUILD_{k}": base[k] for k in ("SUPABASE_URL", "SUPABASE_SERVICE_KEY") if base.get(k)}
    if prod and base.get("CRON_SECRET"):
        gh_secrets["CRON_SECRET"] = base["CRON_SECRET"]  # 알림 크론(notify-cron.yml)이 운영 Worker 를 부를 때
    gh_vars = {
        k: v for k, v in base.items()
        if k.startswith("NEXT_PUBLIC_") and v and (prod or k not in CF_PROD_ONLY_PUBLIC)
    }
    if prod and base.get("NEXT_PUBLIC_URL"):
        gh_vars["NOTIFY_CRON_URL"] = base["NEXT_PUBLIC_URL"]  # 이 변수가 생기면 알림 크론이 돌기 시작한다
    return worker, gh_secrets, gh_vars


def cf_sync(src: dict[str, str], prod: bool, push: bool) -> None:
    worker, gh_secrets, gh_vars = cf_plan(src, prod)
    stage = "운영 Worker gov-project (운영 DB·.env 주소)" if prod else f"미리보기 Worker gov-project-preview (프리뷰 DB·{CF_TEST_URL})"
    gh_env = "production" if prod else "preview"
    print(f"── Cloudflare 대상: {stage}")
    print(f"── Worker 시크릿 {len(worker)}개: {', '.join(sorted(worker))}")
    print(f"── GitHub 시크릿 {len(gh_secrets)}개: {', '.join(sorted(gh_secrets))}")
    print(f"── GitHub 변수 {len(gh_vars)}개: {', '.join(sorted(gh_vars))}")
    if not push:
        print("── 확인만 함 → make env-cf 로 반영")
        return
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "secrets.json"
        f.write_text(json.dumps(worker), encoding="utf-8")
        os.chmod(f, 0o600)
        cmd = ["npx", "wrangler", "secret", "bulk", str(f)] + ([] if prod else ["--env", "preview"])
        r = subprocess.run(cmd, cwd=WEB, text=True, capture_output=True)
    print("  [set]   Worker 시크릿" if r.returncode == 0 else f"  [fail]  Worker 시크릿 — npx wrangler login 확인\n{r.stderr[-500:]}")
    # GitHub 환경이 없으면 만든다 (있으면 그대로)
    subprocess.run(["gh", "api", "-X", "PUT", f"repos/{GH_REPO}/environments/{gh_env}"], capture_output=True)
    for k, v in gh_secrets.items():
        r = subprocess.run(["gh", "secret", "set", k, "--repo", GH_REPO, "--env", gh_env], input=v, text=True, capture_output=True)
        print(f"  [set]   {gh_env}:{k}" if r.returncode == 0 else f"  [fail]  {gh_env}:{k} — gh auth login 확인")
    for k, v in gh_vars.items():
        # NOTIFY_CRON_URL 은 저장소 변수 — 크론 job 의 if 는 환경 변수를 못 본다
        scope = [] if k == "NOTIFY_CRON_URL" else ["--env", gh_env]
        r = subprocess.run(["gh", "variable", "set", k, "--repo", GH_REPO, "--body", v, *scope], text=True, capture_output=True)
        print(f"  [set]   {k}" if r.returncode == 0 else f"  [fail]  {k}")
    print("── Worker 시크릿은 바로 적용, 빌드 값은 다음 배포부터 (gh workflow run cloudflare-deploy.yml)")


def main() -> None:
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode not in ("local", "check", "push", "cf", "cf-check"):
        sys.exit(__doc__)
    if not SRC.exists():
        sys.exit("  .env 없음 — make decrypt 먼저")
    src = parse(SRC)
    if mode.startswith("cf"):
        cf_sync(src, prod="--prod" in sys.argv, push=(mode == "cf"))
        return
    if mode in ("local", "push"):
        write_local(src)
    if mode == "local":
        return
    if subprocess.run(["which", "vercel"], capture_output=True).returncode != 0:
        sys.exit("  vercel CLI 없음: npm i -g vercel && vercel login")
    if not (WEB / ".vercel" / "project.json").exists():
        vercel("link", "--yes", "--project", "gov-project")
    n = compare(src, push=(mode == "push"))
    if mode == "check":
        print(f"── 다른 키 {n}개" + (" → make env-sync 로 반영" if n else " — 동기화됨"))
    elif n:
        print("── 환경변수는 새 배포부터 적용: 미리보기는 다음 push, 운영은 main 배포 때 (바로: cd web && vercel redeploy <주소>)")
    else:
        print("── Vercel 은 이미 최신")


if __name__ == "__main__":
    main()
