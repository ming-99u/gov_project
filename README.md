# 복지알리미 (bokji-alimi)

정부지원사업을 자동 수집해 블로그로 발행하고, 회원에게 조건별 알림을 보내는 서비스.

```
gov_project/
├── pipeline/   Python 수집·생성·발행·알림 파이프라인 (Supabase)
└── web/        Next.js 14 웹 서비스 (Vercel)
```

## 구성

| 영역 | 스택 | 데이터 저장소 |
|------|------|----------------|
| `pipeline/` | Python 3.11 · Poetry · GitHub Actions | Supabase (Postgres + pgvector) |
| `web/` | Next.js 14 · TypeScript · Tailwind · NextAuth v5 | Airtable *(Supabase 이전 예정)* |

> ⚠️ 현재 웹과 파이프라인의 데이터 저장소가 분리돼 있습니다. 파이프라인은 Supabase로 이전을
> 마쳤고 웹은 아직 Airtable을 바라봅니다. 웹 데이터 레이어의 Supabase 이전이 다음 과제입니다.

## 파이프라인 흐름 (매일 KST 09:00)

```
01_collect  복지로 / Gov24 / 아이사랑 / K-Startup   → programs(draft)
02_generate Claude API 블로그 HTML 생성             → blog_posts(ready)
03_publish  Blogger 발행 + AdSense 슬롯 주입        → blog_posts(published)
04_notify   조건 매칭 회원에게 이메일·SMS 발송
05_embed    sentence-transformers → pgvector
06_cleanup  마감된 지원사업·연관 포스트 삭제
```

상세 실행법은 [`pipeline/README.md`](pipeline/README.md) 참고.

## 로컬 개발

```bash
# 환경변수 준비
cp .env.example .env              # 파이프라인용
cp .env.example web/.env.local    # 웹용

# 파이프라인
cd pipeline && poetry install && poetry run python scripts/01_collect.py

# 웹 (http://localhost:3001)
cd web && npm install && npm run dev
```

## 시크릿 관리

시크릿은 **절대 리포에 커밋하지 않습니다.** `.env.example`은 플레이스홀더만 담습니다.

- 파이프라인 운영값 → GitHub 리포 Settings → Secrets and variables → Actions
- 웹 운영값 → Vercel 프로젝트 Environment Variables

필요한 키 목록은 `.env.example`을 그대로 따릅니다.

## 시크릿 관리 (SOPS + age)

`.env`는 git에 커밋하지 않습니다. 대신 SOPS(age 키)로 암호화한 `.env.enc`를 커밋합니다.

```bash
make encrypt   # .env -> .env.enc (키를 바꾼 뒤 git push 전)
make decrypt   # .env.enc -> .env (git pull 후. 기존 .env가 다르면 .env.bak.* 로 백업)
```

새 컴퓨터 준비 (1회):
1. `brew install sops age`
2. 기존 컴퓨터의 비밀키 `~/.config/sops/age/keys.txt`를 같은 경로로 복사 (`chmod 600`). **이 파일은 git·메신저에 올리지 말 것** — 비밀번호 관리자 보관 권장
3. `make decrypt`

비밀키를 잃어버리면 `.env.enc`를 복호화할 수 없으니 반드시 따로 보관하세요.
