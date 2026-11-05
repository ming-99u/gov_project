"""vercel env pull 결과를 설명 주석이 달린 web/.env.vercel.production 으로 변환.

사용: python3 tools/vercel_env_annotate.py <pull 결과 파일> <출력 파일>
- Vercel 시스템 변수(VERCEL_*, TURBO_*, NX_DAEMON)는 제외
- 아래 DESCRIPTIONS 순서대로 그룹·설명을 붙이고, 모르는 키는 맨 끝 '기타'에 둔다
- 값은 출력하지 않는다
"""
from __future__ import annotations

import re
import sys

HEADER = """\
# ══════════════════════════════════════════════════════════
#  web/.env.vercel.production — Vercel 운영(Production) 환경변수 사본
#  프로젝트: gov-project (https://gov.mmiinngg.com)
#  ※ 백업·참고용 사본입니다. 이 파일을 고쳐도 Vercel 에 반영되지 않습니다.
#  갱신:  Vercel 값 변경 → make vercel-pull → make encrypt → 커밋·푸시
#  값 변경: Vercel 대시보드 또는  cd web && vercel env add <이름> --environment production --force
#  이 파일은 make vercel-pull 때마다 다시 만들어집니다 (설명은 tools/vercel_env_annotate.py)
# ══════════════════════════════════════════════════════════
"""

# (그룹 제목, [(키, 설명)])
DESCRIPTIONS: list[tuple[str, list[tuple[str, str]]]] = [
    ("Supabase (DB)", [
        ("SUPABASE_URL", "Supabase 프로젝트 주소. 대시보드 → Settings → API → Project URL"),
        ("SUPABASE_SERVICE_KEY", "Supabase service_role(secret) 키. RLS 를 우회하는 마스터 키 — 서버 라우트 전용, 절대 NEXT_PUBLIC_ 금지"),
    ]),
    ("인증 (NextAuth v5)", [
        ("AUTH_SECRET", "세션·JWT 암호화 비밀값. 코드에 이름이 없어도 NextAuth 가 자동으로 읽음. 바꾸면 모든 사용자 로그아웃. 재발급: openssl rand -base64 32"),
        ("NEXTAUTH_URL", "운영 사이트 주소 (로그인 콜백 기준 URL). NextAuth 가 자동으로 읽음"),
    ]),
    ("사이트", [
        ("NEXT_PUBLIC_URL", "운영 사이트 주소. 공유 링크·사이트맵·알림 링크 생성에 사용 (브라우저에도 노출되는 공개값)"),
    ]),
    ("소셜 로그인 (두 값이 모두 있어야 버튼 표시)", [
        ("KAKAO_CLIENT_ID", "카카오 REST API 키 (developers.kakao.com)"),
        ("KAKAO_CLIENT_SECRET", "카카오 로그인 Client Secret"),
        ("NAVER_CLIENT_ID", "네이버 로그인 Client ID (developers.naver.com)"),
        ("NAVER_CLIENT_SECRET", "네이버 로그인 Client Secret"),
        ("GOOGLE_CLIENT_ID", "구글 OAuth 클라이언트 ID (console.cloud.google.com)"),
        ("GOOGLE_CLIENT_SECRET", "구글 OAuth 클라이언트 보안 비밀"),
    ]),
    ("광고", [
        ("NEXT_PUBLIC_ADSENSE_ID", "AdSense 게시자 ID (ca-pub-…). 비우면 광고 미표시 (공개값)"),
    ]),
    ("알림 — 웹푸시 (VAPID)", [
        ("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "웹푸시 공개키 (브라우저 구독용 공개값). 바꾸면 기존 구독 전부 무효"),
        ("VAPID_PRIVATE_KEY", "웹푸시 개인키 (서버에서 푸시 서명). 공개키와 한 쌍"),
        ("VAPID_SUBJECT", "푸시 서비스에 알리는 연락처. mailto: 로 시작해야 함"),
    ]),
    ("알림 — 이메일 (Resend)", [
        ("RESEND_API_KEY", "Resend API 키 (resend.com → API Keys). 비우면 메일 발송 안 함"),
        ("RESEND_FROM", "발신자 표시. 예: 복지알리미 <noreply@도메인>. 도메인 인증 필요"),
    ]),
    ("알림 — Cron", [
        ("CRON_SECRET", "/api/cron/notify 호출 인증값. Vercel Cron 이 Bearer 헤더로 자동 전송. 없으면 항상 401 (vercel.json 에 crons 설정 시 사용)"),
    ]),
    ("AI 상담", [
        ("ANTHROPIC_API_KEY", "Claude API 키 (console.anthropic.com → API Keys, 개인 계정). /ask 채팅에 사용. 비우면 '준비 중' 화면"),
    ]),
]

SYSTEM = re.compile(r"^(VERCEL|VERCEL_[A-Z0-9_]+|TURBO_[A-Z0-9_]+|NX_DAEMON)$")


def parse(path: str) -> dict[str, str]:
    """키 → 원본 줄 (값은 손대지 않음)."""
    out: dict[str, str] = {}
    for line in open(path, encoding="utf-8"):
        line = line.rstrip("\n")
        if not line.strip() or line.lstrip().startswith("#") or "=" not in line:
            continue
        key = line.split("=", 1)[0].strip()
        if not SYSTEM.match(key):
            out[key] = line
    return out


def render(lines: dict[str, str]) -> str:
    parts = [HEADER]
    used: set[str] = set()
    for title, items in DESCRIPTIONS:
        present = [(k, d) for k, d in items if k in lines]
        if not present:
            continue
        parts.append(f"\n# ── {title} " + "─" * max(4, 50 - len(title)) + "\n")
        for k, d in present:
            parts.append(f"# {d}\n{lines[k]}\n")
            used.add(k)
    rest = [k for k in lines if k not in used]
    if rest:
        parts.append("\n# ── 기타 (설명 없음: tools/vercel_env_annotate.py 에 추가하세요) ──\n")
        parts.extend(f"{lines[k]}\n" for k in rest)
    return "".join(parts)


def main() -> None:
    src, dst = sys.argv[1], sys.argv[2]
    lines = parse(src)
    with open(dst, "w", encoding="utf-8") as f:
        f.write(render(lines))
    print(f"[pull]    {dst} ({len(lines)}개 키) — make encrypt 로 암호화하세요")


if __name__ == "__main__":
    main()
