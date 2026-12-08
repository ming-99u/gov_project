# gov-data MCP

복지모아 정부지원사업 **수집 → 1차 가공 → (Claude 2차 가공) → Supabase 저장** MCP 서버.
설계: `docs/mcp-design.md` · API 키 현황: `docs/api-key-status.md` · 스킬: `skills/gov-daily`, `skills/gov-refine`

## Claude Desktop 연결

`~/Library/Application Support/Claude/claude_desktop_config.json`

```json
"mcpServers": {
  "gov-data": {
    "command": "/Users/1112699/.local/bin/uv",
    "args": ["run", "--directory", "/Users/1112699/project/gov/gov_project/mcp/gov_data", "gov-data-mcp"],
    "env": { "GOV_DATA_ENV_FILE": "/Users/1112699/project/gov/gov_project/.env" }
  }
}
```

필요한 키(`.env`): `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `GOV_API_KEY`, `YOUTH_POLICY_API_KEY` (온통청년 청년정책 API),
`NAVER_SEARCH_CLIENT_ID` / `NAVER_SEARCH_CLIENT_SECRET` (후기 후보 `reviews_search` — 네이버클라우드 **NAVER API HUB** Application 의 Client ID/Secret. 네이버 로그인 키와 별개)

DB 선행: `pipeline/sql/migrations/005_program_sources.sql`, `006_staging_sync.sql`. 원문 전문 저장은 `036_program_sources.sql`(없어도 동작 — 저장만 안 된다)

## 도구

| 도구 | 설명 |
|---|---|
| `list_sources` | 출처 상태 |
| `collect(source, since, until, recruit, dry_run, max_details)` | 수집 + 1차 가공 → staging |
| `staging_status` | 단계별 건수 |
| `staging_next` / `staging_save_refined` | 2차 가공 입출력 (`staging_next` 결과에 규칙 `rules` 포함). 순서는 최근 등록·수정 공고 먼저 + 수요(조회수) 높은 것 먼저 — Actions `export-pending` 과 같다 |
| `staging_skip` / `staging_unskip` | 2차 가공에서 뺀 건을 영구 스킵(`stage='skipped'`) · 되돌리기. 스킵한 건은 다음 `staging_next`·`export-pending` 에 나오지 않는다 (원문이 바뀌면 다시 올라온다) |
| `guide_next` / `guide_detail_next` / `guide_save` | 공개 글 해설 채우기 — 없는 글 · 상세 위젯 칸이 빈 글 · 후기 재확인 |
| `refine_source(id, part)` | 원문 전문의 조각 하나 `{id, n, of, receipt, text}` — 대기열 응답에 `{n}` 만 온 조각을 받는다 |
| `source_refill(limit, budget, dry_run)` | 리필 ① 원문 채우기 — 전문 저장본이 없는 공개 글의 첨부를 받아 저장(조회수 순). 한 번에 limit 건·budget 초, `remaining` 으로 이어 돈다 |
| `requeue_published(limit, dry_run, reason, budget_chars)` | 공개 글을 재가공 대기로 — `rules`(옛 규칙 글) · `full_source`(리필 ② — 전문이 채워진 글, 글자 예산에서 끊는다) |
| `publish` | staging(refined) → programs |
| `cleanup_expired(dry_run, grace_days)` | 마감 정리 — 종료일 지난 글을 지우지 않고 내리고(`status='expired'`, 웹 비노출) 유예(기본 30일) 지난 건만 `blog_posts` 와 함께 삭제 (기본 미리보기). Actions `collect` 도 같은 함수를 먼저 돌린다 |
| `refine_spec` | 2차 가공 규격(상세 위젯 칸 포함) + 규칙 본문 |
| `update_refine_rules` | 2차 가공 규칙 파일 수정 (자동 백업) |

`recruit`: `open`(모집중+상시+기간불명, 기본) · `dated`(기간 명시 모집중) · `open_upcoming` · `all`

staging 단계: `pending_detail` → `normalized` → `refined` → `published`
(모집 조건 미달은 `filtered`, 2차 가공에서 뺀 건은 `skipped` — `filtered` 는 접수 시작일에 수집이 다시 올리지만
`skipped` 는 출처가 원문을 고칠 때만 다시 올라온다)

`staging_skip` 은 **영구**에 가깝다 — 규칙 8항(수요)·7항(원문 근거)·신규신청 불가로 뺄 근거가 있을 때만 쓰고,
사유를 `reason` 에 남긴다. 잘못 스킵했으면 `staging_unskip(source, source_id, dry_run=False)` 로 되돌린다.
025 마이그레이션 전 DB 에서도 `stage` 만 바뀌어 동작한다(사유 컬럼은 없음).

### 원문 전문 (source_parts · receipts)

첨부(공고문·시행지침) 본문과 `original` 에서 8,000자로 잘린 칸은 **자르지 않고** `program_sources` 에 저장한다(`core/source.py`).
폭주 방지 상한만 있다 — 파일 12개 · 파일당 30만 자 · 합계 60만 자(넘으면 `meta[].truncated`).

- 저장할 때 15,000자(`PART_CHARS`) 조각으로 나누고 조각마다 확인표 `receipt = sha256(id, n, text)[:10]` 를 붙여 둔다.
  MCP·Actions 대기열·클라우드 SQL 세 경로가 **같은 조각·같은 확인표**를 읽는다.
- 대기열 항목(`staging_next`·`guide_next`·`guide_detail_next`·`export-pending`)에는 `source_info`{id, chars, parts, files, truncated} 와
  `source_parts`[{n, receipt, text}] 가 실린다(기존 `source` 칸은 출처 이름이라 크기 정보는 `source_info`).
  MCP 응답은 본문을 합계 20,000자(`INLINE_CHARS`)까지만 싣고 나머지는 `{n}` — `refine_source` 로 받는다. 대기열 파일은 전부 싣는다.
- 묶음은 건수와 전문 글자 수(`budget_chars`, 기본 30만) 중 먼저 닿는 쪽에서 끊긴다. 긴 건 하나는 예산을 넘어도 한 건으로 나간다.
- 저장(`staging_save_refined`·`guide_save`·`apply-refined`)은 항목의 `receipts` 가 저장본의 조각 전부와 순서까지 같아야 통과한다
  (`source.receipts_problem` — 세 경로 공통). `guide_save` 는 원문에서 쓰는 칸을 고칠 때만 본다(후기·팁·서식만 고치면 통과).
- 첨부 다운로드는 호출당 20개·45초(내보내기는 200개·300초)까지. 다 못 받은 건은 저장하지 않고 다음 호출로 미룬다(`source_deferred`).
  대기열 호출은 못 읽은 파일을 `ok=false` 로 남기고 그대로 나간다(새 글 가공을 막지 않는다).
- 못 읽은 파일(스캔본·내려받기 실패)이 있는 글은 리필 ①(`source_refill`)이 **3번까지 다시 받는다**(`REFILL_TRIES`, 아직 시도 안 한 글 뒤 차례로) — 그동안은 덜 채워진 글로 남아 리필 ② 에 오르지 않고, 3번째에도 못 읽으면 `ok=false` 로 굳혀 읽힌 부분만으로 ② 대상이 된다.
  굳은 뒤에 다시 받게 하려면 그 행을 지운다.

신청이 이미 끝난 건(종료일 < 오늘)은 가공 단계에 오지 않는다 — 수집의 `_expire_pending` 이 `normalized`·
`pending_detail` 에서 `filtered`/`closed` 로 내리고, `export-pending` 이 한 번 더 거르며(`expired_skipped`),
반영 중에 마감된 건은 `status='expired'` 로 들어간다. '상시'(always)와 종료일이 없는 건은 그대로 둔다.

## GitHub Actions 파이프라인 (키가 없는 환경에서 2차 가공)

키는 Actions Secrets 에만 두고, 피클은 대기열 JSON 으로만 참여한다. 설계: [`docs/github-actions-pipeline.md`](../docs/github-actions-pipeline.md)

```bash
uv run gov-data-pipeline collect --source all --max-details 40 --report /tmp/collect.json
uv run gov-data-pipeline source-refill --limit 10 --dry-run          # 원문 전문이 없는 공개 글 수만 본다
uv run gov-data-pipeline export-pending --limit 80 --guides 3 --budget-chars 300000 --out .queue/pending_refine.json
uv run gov-data-pipeline apply-refined --in .queue/refined_ready.json --dry-run
uv run gov-data-pipeline status
```

- `apply-refined` 는 건마다 `stage = normalized` · `content_hash` 일치를 조건으로 써서, 클로드 데스크톱이
  먼저 처리한 건을 덮어쓰지 않는다(조용히 skip). 같은 파일을 몇 번 넣어도 결과가 같다.
- 코드: `core/exchange.py` (대기열 모양·반영), `pipeline_cli.py` (CLI), 테스트: `tests/test_exchange.py`
- 워크플로: `.github/workflows/daily-collect.yml` · `.github/workflows/apply-refined.yml`

### 후기 후보 `reviews_search(name, region?, limit=5)`
네이버 검색 API(블로그)로 `"{사업명} 후기"` 등 3개 검색어를 돌리고, 글을 **실제로 열어 본문을 받아** 후보로 돌려준다 (`candidates[].text`).
협찬·홍보·대행 표현, 2년 넘은 글, 공식·언론 사이트, 같은 작성자의 두 번째 글은 `excluded` 로 뺀다. 요약은 하지 않는다 — Claude 가 본문을 읽고
규칙 9항대로 `guide.reviews` 를 쓴다. 클라우드 세션에서는 네이버 호스트가 막혀 있어 PC 에서만 동작한다. (`core/reviews.py`)

## 2차 가공 규칙

규칙 본문은 `docs/refine-rules.md` (env `GOV_REFINE_RULES_FILE`로 경로 변경 가능).
`staging_next`·`refine_spec` 호출마다 새로 읽으므로 **파일을 고치면 바로 반영** — Desktop 재시작·스킬 재업로드 불필요.
Desktop 채팅에서 "가공 규칙에서 summary 50자로 바꿔줘"처럼 요청하면 `update_refine_rules`로 수정된다 (백업: `docs/.refine-rules-backup/`, 최근 20개).
필수 필드·허용 카테고리(`pipeline.REFINED_REQUIRED`, `normalize.CATEGORIES`)는 코드 검증이라 변경 시 코드 수정 + Desktop 재시작.

## 새 출처 추가

`src/gov_data/sources/<name>.py` 에 `SourceAdapter` 상속 클래스 + `@register`.
구현: `fetch_list`, `item_id`, `item_date`, `to_normalized` (+ 상세 API 가 있으면 `fetch_detail`, `merge_detail`).
예시는 `kstartup.py`(목록만), `bokjiro_local.py`(목록+상세). `youth.py`(목록만, 코드+날짜로 모집상태 판정). 판정 테스트: `uv run pytest -q tests`.

## 로컬 테스트

```bash
uv run python -c "from gov_data.core import pipeline; print(pipeline.collect('kstartup', since='2026-11-01', dry_run=True))"
```
