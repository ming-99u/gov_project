# pipeline — 복지알리미 데이터 파이프라인

공공API 수집 → Claude 블로그 생성 → Blogger 발행 → 회원 알림 → 임베딩 → 마감 정리.
데이터 저장소는 **Supabase (Postgres + pgvector)** 단일화되어 있습니다.

## 실행 순서

| 스크립트 | 역할 | 결과 상태 |
|----------|------|-----------|
| `01_collect.py` | 복지로 / Gov24 / 아이사랑 / K-Startup 수집 | `programs.status = draft` |
| `02_generate.py` | Claude API로 블로그 HTML 생성 (하루 `DAILY_LIMIT`건) | `blog_posts.status = ready` |
| `03_publish.py` | Blogger 발행 + AdSense 슬롯 주입 | `blog_posts.status = published` |
| `04_notify.py` | 알림 조건 매칭 회원에게 이메일·SMS 발송 | — |
| `05_embed.py` | `embedding IS NULL` 레코드만 증분 임베딩 | `programs.embedding` |
| `06_cleanup.py` | 마감일 지난 `programs` + 연관 `blog_posts` 삭제 | — |

매일 KST 09:00 GitHub Actions(`.github/workflows/pipeline.yml`)에서 자동 실행됩니다.

## 테이블

`programs` · `blog_posts` · `members` · `alert_settings`
벡터 검색 RPC: `match_programs(query_embedding, match_count, match_threshold)`

스키마는 `sql/schema.sql`을 Supabase SQL Editor에서 실행해 생성합니다.
임베딩 모델은 `paraphrase-multilingual-MiniLM-L12-v2` (384차원)입니다.

## 로컬 실행

Python 3.11~3.13 이면 됩니다. pyenv 로 특정 패치버전을 맞출 필요는 없습니다.

```bash
# 자격 추출·수집만 할 거면 무거운 의존성은 건너뛴다 (torch·브라우저 제외)
poetry install --without embed,scrape

# 전체 (05_embed 임베딩까지 돌릴 때)
poetry install

cp ../.env.example ../.env      # 리포 루트의 .env 를 읽습니다
# ../.env 에 실제 값 입력

poetry run python scripts/01_collect.py            # 전체 소스
poetry run python scripts/01_collect.py --kstartup --limit 5
poetry run python scripts/01_collect.py --refill   # 기존 레코드 덮어쓰기

# 공식 5개 출처 통합 수집: 먼저 미리보기, 검토 후 저장
poetry run python -m scripts.source_ingest --pages 1 --output /tmp/gov-programs-preview.json
poetry run python -m scripts.source_ingest --pages 1 --save

poetry run pytest tests/ -v
poetry run ruff check .
```

`source_ingest.py` 출처: `bokjiro` `gov24` `youth` `bizinfo` `kstartup`
기본 실행은 저장하지 않으며, `--save`를 지정해야 Supabase에 upsert합니다.

`01_collect.py` 주요 옵션: `--bokjiro` `--gov24` `--childcare` `--kstartup`
`--start_date` `--end_date` `--limit N` `--refill` `--generate`

## 필요한 환경변수

리포 루트 [`.env.example`](../.env.example) 참고. 파이프라인이 쓰는 키:

`SUPABASE_URL` `SUPABASE_SERVICE_KEY` `GOV_API_KEY` `ANTHROPIC_API_KEY`
`GOOGLE_CLIENT_ID` `GOOGLE_CLIENT_SECRET` `GOOGLE_REFRESH_TOKEN` `BLOGGER_BLOG_ID`
`ADSENSE_CLIENT_ID` `ADSENSE_SLOT_MID` `RESEND_API_KEY` `RESEND_FROM`
`ALIGO_API_KEY` `ALIGO_USER_ID` `ALIGO_SENDER` `SITE_DOMAIN`

운영값은 GitHub Secrets에 같은 이름으로 등록합니다.

## Google Refresh Token 발급 (최초 1회)

```bash
pip install google-auth-oauthlib
python get_google_token.py
# 출력된 refresh_token 을 GOOGLE_REFRESH_TOKEN 으로 등록
```

## 문제 해결

| 증상 | 원인 | 해결 |
|------|------|------|
| `01_collect` 실패 | `GOV_API_KEY` 만료 | data.go.kr 키 재발급 |
| `02_generate` 실패 | Claude API 잔액 부족 | console.anthropic.com 확인 |
| `03_publish` 실패 | `GOOGLE_REFRESH_TOKEN` 만료 | `get_google_token.py` 재실행 |
| `04_notify` 실패 | Resend/알리고 잔액 부족 | 각 서비스 대시보드 확인 |
| Supabase 403 | service_role 키 권한/만료 | Supabase 대시보드에서 키 확인 |

## examples/

`examples/nextjs-search/` — 웹에 붙일 시멘틱 검색 라우트 예제.
`match_programs` RPC를 호출하며, Python 파이프라인과 동일한 임베딩 모델(Xenova 빌드)을 씁니다.
아직 `web/`에 연결되어 있지 않습니다.
