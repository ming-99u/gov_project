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
"""

from __future__ import annotations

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


def main() -> None:
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode not in ("local", "check", "push"):
        sys.exit(__doc__)
    if not SRC.exists():
        sys.exit("  .env 없음 — make decrypt 먼저")
    src = parse(SRC)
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
