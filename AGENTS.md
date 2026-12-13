# AGENTS.md — 복지모아 (gov_project)

어느 에이전트(Claude Code·Claude Duet·피클·사람)든 이 파일 하나로 수집과 AI 2차 가공을 돌릴 수 있게 적었다.
설계·파일 모양은 `docs/github-actions-pipeline.md`, 저장소 규칙은 `CLAUDE.md`.

## 무엇이고, 데이터가 어떻게 흐르나

정부·지자체 복지 사업을 모아 쉬운 해설과 함께 보여 주는 사이트(gov.mmiinngg.com). 웹은 `web/`, 수집·가공은
`mcp/gov_data`(Python, uv) 하나다 — CLI(`gov-data-pipeline`)·MCP 서버(`gov-data-mcp`)·검증기(`gov-data-validate`)가 같은 코드를 쓴다.

```
수집 (GitHub Actions daily-collect.yml, 매일) ← 공공데이터포털·복지로·온통청년 API
  → staging(pending_detail → normalized) → 원문 전문 program_sources
  → AI 가공 대기열 pending_refine.json (pipeline/queue 브랜치)
  → [에이전트] 원문 조각을 끝까지 읽고 해설을 써서 refined_ready.json
  → apply-refined.yml 이 검사(validate_refined_item·확인표 receipts·content_hash) → 통과한 건만 programs 에 공개
```

## 어디서 어떻게 돌리나

### A. 키 없이 gh 만 있는 곳 (피클·Claude Duet·클라우드 Claude Code 등) — 기본

```bash
tools/queue/queue.sh pull       # 대기열 → .queue/pending_refine.json
#   항목마다 source_parts 를 끝까지 읽고 해설을 쓴다
#   결과 항목에는 source · source_id · content_hash · receipts 가 꼭 있어야 한다
uv run --directory mcp/gov_data gov-data-validate < .queue/refined_ready.json   # (선택) 올리기 전 검사 — 반영과 같은 검사(키 필요 없음)
tools/queue/queue.sh push       # .queue/refined_ready.json 을 올리고 반영 워크플로를 깨운다
tools/queue/queue.sh result     # 반영 결과
```

수집은 직접 하지 않는다 — `gh workflow run daily-collect.yml` 로 Actions 에 맡긴다(공공 API 키는 Actions 시크릿·PC `.env` 에만 있다).
클라우드 Claude Code 는 `.claude/skills/gov-refine-cloud` 스킬이 이 순서를 따른다(DB 에 직접 쓰지 않는다).

### B. 키가 있는 컴퓨터 (CLI)

```bash
make decrypt                                            # .env.enc → .env (열쇠가 있을 때) / 또는 cp .env.example .env
uv run --directory mcp/gov_data gov-data-pipeline status
uv run --directory mcp/gov_data gov-data-pipeline collect           # 수집(실패한 출처가 있으면 1로 끝난다)
uv run --directory mcp/gov_data gov-data-pipeline export-pending --out /tmp/pending_refine.json
uv run --directory mcp/gov_data gov-data-pipeline apply-refined --in /tmp/refined.json --dry-run
```

### C. MCP (Claude Desktop·Claude Code)

`uv run --directory mcp/gov_data gov-data-mcp` 가 MCP 서버다. 작업 절차는 MCP 도구 `how_to` 가 준다.
프리뷰 DB 에 쓰려면 같은 서버를 `GOV_DATA_DB=preview` 로 하나 더 등록한다. 설정 예시는 README 4장.

## 환경 변수 (`.env.example` 에 전부 있다)

| 이름 | 설명 |
|---|---|
| `SUPABASE_URL` · `SUPABASE_SERVICE_KEY` | DB(네 사이트 공용 Supabase — 이 저장소는 접두사 없는 표) |
| `GOV_API_KEY` · `YOUTH_POLICY_API_KEY` | 수집 API 키 |
| `NAVER_SEARCH_CLIENT_ID` · `NAVER_SEARCH_CLIENT_SECRET` | 후기 후보 검색 |
| `GOV_DATA_DB` · `PREVIEW_SUPABASE_*` · `GOV_DATA_ENV_FILE` | 대상 DB·읽을 .env 선택 |
| `QUEUE_REPO` · `QUEUE_BRANCH` · `QUEUE_DIR` | queue.sh (기본 ming-99u/gov_project · pipeline/queue · .queue) |

## 지킬 것

- 공개는 `apply-refined`(또는 MCP 저장 도구)의 검사를 통과할 때만. SQL 로 programs 에 직접 UPDATE·publish 하지 않는다.
- 같은 묶음을 두 경로(A 와 C)가 동시에 맡지 않는다.
- `refined_ready.json` 의 `rules_update` 는 DB 가공 규칙을 바꾼다 — 사용자가 요청했을 때만 넣는다.
- 비밀값은 코드·로그·커밋에 넣지 않는다. 워크플로는 `.github/workflows/` 를 고친다.

## 검사

```bash
make check          # web lint·tsc·test + mcp ruff·pyright·pytest
# Python 만: cd mcp/gov_data && uv run ruff check src tests && uv run pyright && uv run pytest -q
```
