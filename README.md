# 복지모아 (bokji-alimi)

정부지원사업(복지·출산·육아·청년·주거·창업)을 공공 API에서 자동 수집해 **읽기 쉬운 형태로 정리**하고,
웹 서비스(복지모아)에 노출하며 회원에게 조건별 알림을 보내는 프로젝트입니다.

- 데이터 저장소: **Supabase** (Postgres + pgvector) — 웹·수집 모두 같은 DB 사용
- 데이터 수집: **GitHub Actions `daily-collect.yml`(매일)** → AI 2차 가공은 **대기열(`tools/queue/queue.sh`, 키 없이 gh 만)** 또는 **Claude Desktop + gov-data MCP**. 어느 에이전트든 시작은 `AGENTS.md`
- 2차 가공(리필)만은 **PC 없이도**: 규칙이 Supabase `refine_rules` 에 있어 클라우드 Claude Code(휴대폰·웹)에서 `gov-refine-cloud` 스킬로 진행 가능
- **키 없는 자동화**: GitHub Actions 가 키를 쥐고 수집·반영을 맡고, 피클은 JSON 대기열로만 2차 가공에 참여 (§7-2, [`docs/github-actions-pipeline.md`](docs/github-actions-pipeline.md))
- 웹: Next.js (Vercel → **Cloudflare Workers 로 이전 중**, [`docs/cloudflare-cutover.md`](docs/cloudflare-cutover.md))

---

## 목차

1. [저장소 구조](#1-저장소-구조)
2. [데이터 수집 흐름](#2-데이터-수집-흐름)
3. [수집 출처](#3-수집-출처)
4. [Claude Desktop 설정 (MCP·예약 작업)](#4-claude-desktop-설정)
5. [gov-data MCP 도구](#5-gov-data-mcp-도구)
6. [채팅으로 시키는 법 (매일 루틴·2차 가공)](#6-채팅으로-시키는-법)
7. [2차 가공 규칙 수정](#7-2차-가공-규칙-수정)
8. [웹 (web/)](#8-웹-web)
9. [DB 마이그레이션 (pipeline/sql/)](#9-db-마이그레이션-pipelinesql)
10. [환경변수 관리 — .env 하나로 동기화·암호화](#10-환경변수-관리--env-하나로-동기화암호화)
11. [새 컴퓨터 세팅 체크리스트](#11-새-컴퓨터-세팅-체크리스트)
12. [문서](#12-문서)

---

## 1. 저장소 구조

```
gov_project/
├── mcp/gov_data/          gov-data MCP 서버 (Python · uv) — 수집·1차 가공·staging·저장
│   └── src/gov_data/
│       ├── server.py      MCP 도구 정의
│       ├── howto/         작업 절차 — refine.md(2차 가공) · daily.md(매일 루틴). how_to 도구가 준다
│       ├── core/          pipeline(흐름) · normalize(1차 가공) · store(Supabase) · rules(2차 가공 규칙 로딩)
│       └── sources/       출처별 어댑터 (bokjiro_local, bokjiro_national, gov24, kstartup, youth)
├── docs/
│   ├── refine-rules.md    2차 가공 규칙 **참고 사본** (실제 규칙은 Supabase refine_rules → 7장)
│   ├── mcp-design.md      MCP·스킬 설계
│   └── api-key-status.md  출처별 API 신청·키 현황 (키 값은 없음)
├── .github/workflows/     daily-collect(수집·대기열) · apply-refined(2차 가공 반영) · ci
├── tools/queue/queue.sh   피클 쪽 대기열 도구 — 키 없이 pull·push (7-2장)
├── web/                   Next.js 14 웹 서비스
├── pipeline/sql/          DB 스키마 — schema.sql + migrations/ (… 020_curated_pages, 021_calc_rule) + seed/
├── Makefile               make env-sync / env-check / encrypt / decrypt (환경변수) · check (코드 검사)
├── tools/env_sync.py      .env → web/.env.local + Vercel 운영·미리보기 동기화
├── tools/export_curated_seed.mjs  web/lib/guides.ts·lib/compares.ts·lib/calc-rules.ts → pipeline/sql/seed/curated_pages.json
├── .env                   ★ 환경변수 원본 — 이것만 관리 (git 제외)
├── .env.enc               .env 암호화본 — git에 커밋됨
└── .env.example           .env 템플릿 (키 이름·설명, 값 없음)
```

---

## 2. 데이터 수집 흐름

```
[Claude Desktop 예약 작업 / 채팅 요청]
        │  how_to("daily") 절차대로 진행
        ▼
① 수집 + ② 1차 가공   ── gov-data MCP (코드)
   공공 API 호출 → 공통 스키마로 정규화(날짜·지역·카테고리·중복 제거)
   → 모집 상태 필터 → Supabase staging 테이블 저장
        ▼
③ 2차 가공            ── Claude (규칙: Supabase refine_rules 현재 행)
   staging에서 10건씩 꺼냄 → 원문을 쉬운 말로 요약·구조화 → staging에 저장
        ▼
④ 저장(publish)       ── gov-data MCP (코드)
   정리 끝난 건만 programs 테이블에 upsert (신규는 status=published) → 웹에 바로 공개
        ▼
   마감 정리(cleanup_expired) · 결과 보고
```

마감 정리는 이제 **양쪽이 같은 함수로** 돌립니다 — 클로드 데스크톱은 ①의 첫 단계, GitHub Actions 는
`gov-data-pipeline collect` 안에서(05:30) 수집 앞에. '종료일이 KST 기준 오늘보다 이전'인 공개 사업을
마감 상태로 내리고(행은 지우지 않는다), 한 쪽이 먼저 내리면 다른 쪽은 0건입니다(같은 조건·idempotent).

- 대량 원문은 Claude 대화를 거치지 않고 **staging 테이블**에 저장됩니다. 중간에 끊겨도 이어서 진행됩니다.
- staging 단계: `pending_detail`(상세조회 대기) → `normalized`(2차 가공 대기) → `refined` → `published`
  · 모집 조건에 안 맞는 건은 `filtered`
- **증분 수집**: 출처별 마지막 성공 시점(`sync_state`) 이후만 수집. 실패한 출처는 갱신되지 않아 다음 실행 때 자동 재시도.
- 공공데이터포털 개발계정은 API별 일일 호출 한도가 있어 상세조회는 `max_details`(기본 300)건까지만 하고 나머지는 다음 실행으로 넘깁니다.

모집 상태 필터 `recruit`:

| 값 | 의미 |
|---|---|
| `open` (기본) | 지금 신청 가능 — 모집중 + 상시 + 기간 불명 |
| `dated` | 신청기간이 명시된 모집중만 |
| `open_upcoming` | open + 접수 예정 |
| `all` | 마감 포함 전부 |

---

## 3. 수집 출처

| 출처명 (`source`) | 내용 | API | 키 | 상태 |
|---|---|---|---|---|
| `bokjiro_local` | 복지로 지자체복지서비스 | 공공데이터포털 (목록+상세) | `GOV_API_KEY` | 사용 중 |
| `bokjiro_national` | 복지로 중앙부처복지서비스 | 공공데이터포털 (목록+상세) | `GOV_API_KEY` | 사용 중 |
| `gov24` | 정부24 공공서비스(혜택) | odcloud | `GOV_API_KEY` | 사용 중 |
| `kstartup` | K-Startup 사업공고 | 공공데이터포털 (목록만) | `GOV_API_KEY` | 사용 중 |
| `youth` | 온통청년 청년정책 | 온통청년 OpenAPI (목록만, 500건×8회) | `YOUTH_POLICY_API_KEY` | 구현 완료 (아직 수집 안 함). 모집상태는 신청기간구분 코드 + 신청기간 + 사업기간으로 판정. 콘텐츠 API(`YOUTH_CONTENT_API_KEY`)는 게시판 글이라 미사용 |

4개 공공데이터포털 API는 **같은 인증키 하나**(`GOV_API_KEY`)를 씁니다. 신청 현황은 `docs/api-key-status.md`.

새 출처 추가 방법: `mcp/gov_data/README.md` → "새 출처 추가".

---

## 4. Claude Desktop 설정

### 4-1. MCP 서버 등록 (컴퓨터마다 1회)

Claude Desktop 은 이 저장소의 `mcp/gov_data` 코드를 **그 자리에서 바로 실행**합니다 (사본 업로드 아님).
그래서 컴퓨터마다 "저장소를 어디에 받았는지"를 Desktop 설정에 한 번 적어줘야 합니다.

- 설정 파일 `claude_desktop_config.json` 은 **컴퓨터마다 따로** 있고 git 에 올라가지 않습니다.
- 회사·집 컴퓨터의 저장소 경로가 **달라도 됩니다.** 각 컴퓨터 설정에 그 컴퓨터 경로만 적으면 됩니다.
- 코드 안에는 고정 경로가 없습니다. MCP 가 자기 위치에서 저장소 루트를 찾아 `.env` 를 읽습니다. 가공 규칙은 DB 에서 읽습니다.

**순서**

1. 저장소 받기 + 키 복원 → [11장](#11-새-컴퓨터-세팅-체크리스트) (`make decrypt` 로 `.env` 생성)
2. 경로 두 개 확인
   ```bash
   which uv                              # 예: /Users/<나>/.local/bin/uv
   cd <받은 저장소> && pwd                  # 예: /Users/<나>/project/gov_project
   ```
3. 설정 파일 열기 — Desktop → 설정 → 개발자 → "설정 편집", 또는
   ```bash
   open -e ~/Library/Application\ Support/Claude/claude_desktop_config.json
   ```
   파일이 없으면 새로 만들고, 이미 다른 서버가 있으면 `mcpServers` 안에 `gov-data` 항목만 추가합니다.
4. 2번에서 확인한 경로로 채우기

   ```json
   {
     "mcpServers": {
       "gov-data": {
         "command": "/Users/<나>/.local/bin/uv",
         "args": ["run", "--directory", "/Users/<나>/project/gov_project/mcp/gov_data", "gov-data-mcp"],
         "env": { "GOV_DATA_ENV_FILE": "/Users/<나>/project/gov_project/.env" }
       }
     }
   }
   ```

   - `GOV_DATA_ENV_FILE` 은 생략 가능 — 없으면 저장소 루트의 `.env` 를 씁니다.
   - 선택: `GOV_REFINE_RULES_FILE` — 규칙을 DB 대신 파일에서 읽는 비상·테스트 모드 (지정하면 그 파일이 기준)
   - 선택: **프리뷰 DB 용 서버를 하나 더** — 같은 항목을 `gov-data-preview` 이름으로 복사하고 `env` 에 `"GOV_DATA_DB": "preview"` 만 추가합니다.
     그러면 그 서버는 `.env` 의 `PREVIEW_SUPABASE_URL`·`PREVIEW_SUPABASE_SERVICE_KEY` 로 접속합니다(비밀값은 `.env` 한 곳에만).
     대화에서 "프리뷰에 수집해줘" 라고 하면 Claude 가 `gov-data-preview` 쪽 도구를 고르고, 아무 말 없으면 운영 `gov-data` 를 씁니다.
     스킬은 그대로 — 서버 instructions 가 어느 DB 인지 알려 주고, 모든 도구 응답에 `db: prod|preview` 가 붙습니다.
5. **Claude Desktop 완전 종료(Cmd+Q) 후 재실행**
6. 확인 — 새 대화에서 "staging 현황 알려줘" → `staging_status` 도구가 응답하면 성공.
   안 뜨면 Desktop → 설정 → 개발자에서 gov-data 로그 확인 (대부분 경로 오타 또는 `.env` 없음).

**필요한 키(`.env`)**: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `GOV_API_KEY`, `YOUTH_POLICY_API_KEY` (온통청년). 웹 키도 같은 `.env`에 있지만 MCP는 무시합니다.

**DB 선행 조건**: `pipeline/sql/migrations/005_program_sources.sql`, `006_staging_sync.sql` 적용 (한 번만, 이미 적용됨)

**평소 반영 방법**

| 바뀐 것 | 할 일 |
|---|---|
| MCP 코드 (`mcp/gov_data/src`) | `git pull` → Desktop 재시작 (Cmd+Q) |
| 2차 가공 규칙 | 할 일 없음 — DB(`refine_rules`)에서 호출마다 새로 읽음. `/admin/rules` 또는 `update_refine_rules` 로 수정 |
| 작업 절차 (`mcp/gov_data/src/gov_data/howto/*.md`) | `git pull` — 호출마다 새로 읽는다 |
| 키 (`.env.enc`) | `git pull` → `make decrypt` → Desktop 재시작 |

### 4-2. 작업 절차 — 올릴 스킬 없음 (2026-12-10)

예전에는 `gov-daily`·`gov-refine` 스킬 zip 을 Desktop 에 올렸지만, 이제 **절차를 gov-data 도구가 내려줍니다**(교원·공공임대·비즈모아와 같은 방식).

- 본문: `mcp/gov_data/src/gov_data/howto/refine.md`(2차 가공) · `daily.md`(매일 루틴). 도구 `how_to("refine" | "daily")` 가 호출마다 파일에서 읽어 줍니다
- `staging_next`·`staging_pick` 응답에는 `rules` 와 함께 `how_to`(2차 가공 절차)가 실려 옵니다
- 고치면 `git pull` 만 하면 됩니다(재업로드·재시작 불필요). Desktop 에 예전에 올린 `gov-daily`·`gov-refine` 스킬은 **지웁니다** — 남아 있으면 옛 절차가 끼어듭니다
- `gov-refine-cloud` 는 MCP 가 없는 클라우드 Claude Code 용이라 저장소 `.claude/skills/` 에 그대로 있습니다(세션이 자동으로 읽음, 올릴 것 없음)

### 4-3. 예약 작업 (매일 자동 수집)

Claude Desktop 예약 작업에 매일 실행(예: 09:07)으로 아래 프롬프트를 등록합니다.

> gov-data 의 how_to("daily") 를 읽고 매일 루틴 실행해줘

사람 확인 없이 수집 → 2차 가공 → publish → 마감 정리 → 보고까지 진행합니다.

---

## 5. gov-data MCP 도구

| 도구 | 설명 |
|---|---|
| `list_sources()` | 출처별 활성 여부·필요한 키·마지막 성공 시점·최근 오류 |
| `collect(source, since, until, recruit, dry_run, max_details)` | ① 수집 + ② 1차 가공 → staging. `since` 비우면 증분 모드 |
| `how_to(topic)` | **작업 절차** — `"refine"`(2차 가공·해설·후기·규칙 수정) · `"daily"`(매일 루틴·리필·적재·보고 형식). 예전 스킬 본문 |
| `staging_status()` | staging 출처별·단계별 건수 |
| `staging_next(limit, source, recruit, include_rules, budget_chars)` | 2차 가공 대기 건 + **`rules`(규칙 본문, 호출마다 파일에서 새로 읽음)**. 첨부·긴 칸의 **원문 전문**은 `source_parts`(15,000자 조각)로 — 묶음은 건수와 전문 글자 수(`budget_chars`, 기본 30만) 중 먼저 닿는 쪽에서 끊긴다 |
| `refine_source(id, part)` | 원문 전문의 조각 하나 — 대기열 응답에 본문 없이 `{n}` 만 온 조각(응답당 본문 20,000자까지만 실린다)을 받는다 |
| `staging_save_refined(items)` | 2차 가공 결과 저장 (필수 필드·카테고리 검증 + **`receipts` — 원문 조각을 다 읽었는지** 검사) |
| `source_refill(limit, budget, dry_run)` | 리필 ① — 전문 저장본이 없는 공개 글의 첨부를 받아 `program_sources` 에 저장. 한 번에 limit 건·budget 초만, `remaining` 으로 이어 돈다 |
| `requeue_published(limit, dry_run, reason, budget_chars)` | 공개 글을 재가공 대기로 — `reason="rules"`(옛 규칙 글) · `"full_source"`(리필 ② — 전문이 채워진 글을 끝까지 읽고 다시 쓰기) |
| `staging_pick(per_source, source, dry_run)` | 품질 시험용 — 출처마다 N건 골라 상세로 보강 후 가공 대상으로 (정부24 조회수 순 등) |
| `staging_requeue(source, recruit, limit, dry_run)` | filtered 로 걸러진 건을 가공 대기로 되돌림 (예: 상시 제도) |
| `staging_inspect(source, source_id)` | 한 건의 raw·raw_detail 키와 값 — 상세 API 필드 확인 |
| `publish(source, limit, dry_run)` | refined → programs upsert (신규 `published`, 기존은 내용 갱신 + 변경 이력 `program_changes`) |
| `guide_next(limit, category, refresh)` / `guide_save(items)` | 공개된 사업의 상세 해설(`programs.guide`) 채우기 — 조회수 높은 순. `pitfalls`·`year_changes`·`self_check_items`·`checklist_docs` 도 같은 payload 로 검증해 guide·컬럼에 함께 저장 |
| `curated_list(kind, status)` | 가이드·비교 페이지·계산기 법정 수치(`curated_pages`) 목록 — 본문 제외 |
| `curated_get(kind, slug)` | 페이지 하나의 지금 본문(payload 포함) — 고칠 칸만 합칠 때 (`calc_rule` 은 slug=/calculator/<slug>) |
| `curated_stale(days, kind, limit)` | 점검할 페이지 — 확인일 30일 경과 · 걸어 둔 사업이 사라짐/모두 마감 · 분야에 사업이 없음 (계산기 수치는 확인일만) |
| `curated_save(items)` | 페이지 저장 — 있는 페이지는 **보낸 칸만**, 없으면 새로 (규격 검증) |
| `curated_seed(dry_run, kind)` | `pipeline/sql/seed/curated_pages.json` → DB (처음 한 번, 기본 미리보기) |
| `cleanup_expired(dry_run, grace_days)` | 마감 정리 — 종료일 지난 글을 **지우지 않고 내리고**(`status='expired'`, 웹 비노출), 유예(기본 30일)가 지난 건만 `blog_posts` 와 함께 영구 삭제 (기본 미리보기). Actions `collect` 도 같은 함수를 먼저 돌린다 |
| `refine_spec()` | 필수 필드·허용 카테고리 + 규칙 본문 |
| `update_refine_rules(old_str, new_str \| new_text, note)` | 규칙 수정 → DB 에 새 버전 행 (이전 버전은 이력) |
| `refine_rules_history(limit)` | 규칙 버전 이력 (버전·메모·시각) |

터미널에서 직접 테스트:

```bash
cd mcp/gov_data
uv run python -c "from gov_data.core import pipeline; print(pipeline.staging_status())"
uv run python -c "from gov_data.core import pipeline; print(pipeline.collect('kstartup', since='2026-11-01', dry_run=True))"
```

---

## 6. 채팅으로 시키는 법

절차는 `how_to` 도구가 줍니다(4-2). 아래는 자주 쓰는 요청입니다.

### 매일 루틴 — 수집·저장 전체 진행 (`how_to("daily")`)

Claude Desktop 채팅에서 이렇게 요청합니다.

| 하고 싶은 것 | 채팅 예시 | 실제 동작 |
|---|---|---|
| 매일 최신분 | "오늘 데이터 수집해줘" | 증분 수집 → 가공 → publish → 보고 (확인 없이 끝까지) |
| 기간 지정 대량 적재 | "2026-10-01부터 10월 한 달 넣어줘" | `dry_run` 미리보기 → 건수 보고 → 승인 후 실행 (단계마다 확인) |
| 모집 상태 | "마감일 있는 것만", "접수 예정도 포함", "마감된 것도 전부" | `recruit` = `dated` / `open_upcoming` / `all` |
| 출처 지정 | "K-Startup이랑 정부24만" | `source="kstartup,gov24"` |
| 상태 확인 | "staging 상태 알려줘" | `staging_status()` |

보고 형식: 출처별 신규/갱신, 2차 가공 저장 건수, programs 반영 건수, 남은 작업(상세조회·가공 대기), 확인 필요(`refine_notes`), 가이드·비교 점검 결과, 오류.

"기존 글 점검" 루틴(②)은 `curated_stale` 로 **가이드·비교 페이지 2건**까지 같이 본다 — 확인일이 30일 넘었거나 걸어 둔 지원사업이 사라졌·모두 마감된 페이지를 지금 값으로 고쳐 `curated_save` 로 저장합니다(본문은 DB, 마감·모집 상태는 렌더할 때 programs 를 읽음). 절차는 `docs/daily-routine.md` ④. 같은 점검에서 **계산기 법정 수치**(`kind=calc_rule` — 최저임금·보험료율·지원금 상한·전세대출 금리)도 확인일 순으로 다시 보고, 바뀐 칸만 `curated_save` 로 고칩니다.

### 2차 가공 (`how_to("refine")`)

- "2차 가공 20건만 해줘", "K-Startup 대기분 정리해서 저장해줘"
- `staging_next` 결과의 `rules`를 따라 summary·target·amount·apply_method·deadline·category·content_html을 작성해 저장합니다.
- 원문에 없는 사실은 만들지 않고, 애매한 점은 `refine_notes`에 남깁니다 (보고서 "확인 필요"에 표시).

---

## 7. 2차 가공 규칙 수정

규칙 본문은 **Supabase `refine_rules` 테이블의 현재 행(`is_current`)** 입니다 (마이그레이션 `015_refine_rules.sql`).
MCP·웹·클라우드 세션이 모두 호출마다 DB 에서 새로 읽으므로 **고치면 바로 반영**되고, 어느 컴퓨터에서든 같은 규칙을 봅니다.
저장할 때마다 새 버전 행이 생기고 이전 행은 이력으로 남아 되돌릴 수 있습니다. `docs/refine-rules.md` 는 참고 사본이라 자동으로 바뀌지 않습니다.

수정 방법 (셋 중 편한 것):

1. **사이트 운영자 화면** `https://gov.mmiinngg.com/admin/rules` — 휴대폰에서도 가능. `members.is_admin` 이 켜졌거나 `ADMIN_EMAILS` 에 있는 계정으로 로그인해야 열림
2. Desktop 채팅: "가공 규칙에서 summary 70자를 60자로 바꿔줘" → `update_refine_rules` (바꿀 부분 확인 후, `note` 에 이유)
3. 클라우드 Claude Code: `gov-refine-cloud` 스킬의 "규칙 수정" 절차

예외 — 코드 수정 + Desktop 재시작이 필요한 것:
- 필수 필드 목록: `mcp/gov_data/src/gov_data/core/pipeline.py` 의 `REFINED_REQUIRED`
- 허용 카테고리(육아/출산/청년/주거/창업/기타복지): `core/normalize.py` 의 `CATEGORIES`

### 7-1. PC 없이 리필하기 (클라우드 Claude Code)

Claude Code(웹·휴대폰 앱)에서 이 저장소와 Supabase 커넥터가 붙은 세션을 열고 "출처별 5건씩 리필해줘"라고 하면
`gov-refine-cloud` 스킬이 DB 규칙을 읽어 staging 원문을 가공하고 검증(`gov-data-validate`, MCP 저장과 같은 검사)한 뒤
결과를 `.queue/refined_ready.json` 에 담아 `tools/queue/queue.sh push` 로 올립니다 — DB 에 직접 쓰지 않고, 반영·공개는 `apply-refined.yml` 이 합니다.
**수집(collect)은 이 세션에서 직접 하지 않습니다** — 공공 API 키는 PC `.env` 와 Actions 시크릿에만 있으므로 `gh workflow run daily-collect.yml` 로 Actions 에 맡깁니다.
첨부 원문 전문은 `program_sources` 저장본을 조각씩 읽고, 항목마다 확인표(`receipts`)를 붙입니다 — 다 읽지 않은 항목은 반영 때 거절됩니다.

검증만 따로 돌리기 (DB·네트워크 불필요):
```bash
echo '{"items":[...]}' | uv run --directory mcp/gov_data gov-data-validate
```

### 7-2. GitHub Actions ↔ 피클 2차 가공 파이프라인 (키 노출 없이)

키는 **GitHub Actions Secrets 에만** 두고, 피클은 DB 에 붙지 않고 대기열 JSON 만 주고받는다.
설계·파일 모양·장애 대응: [`docs/github-actions-pipeline.md`](docs/github-actions-pipeline.md)

| 단계 | 어디서 | 무엇을 |
|---|---|---|
| ① 수집·1차 가공·대기열 내보내기 | `.github/workflows/daily-collect.yml` (매일 05:30 KST) | **마감 정리**(`cleanup_expired` — 데스크톱 ①과 같은 함수·같은 기준일) → `collect()` → `source-refill`(공개 글 원문 전문 채우기, 하루 10건) → `export-pending`(기본 80건 또는 원문 전문 30만 자, 증거는 4건씩 동시 수집) → `pipeline/queue` 브랜치에 `pending_refine.json` 커밋 — `items`(새 수집·원문 바뀜) · `guides`(해설 없음·보강·후기 재확인) · `curated`(가이드·비교·계산기 법정 수치) 세 칸. 마감일이 지난 건은 수집이 대기에서 내리고 내보내기에서도 뺀다 |
| ② 2차 가공 | 피클 (05:30 이후 아무 때나 — 예약 실행은 06:10) | `tools/queue/queue.sh pull` → 규칙대로 작성 → `push` |
| ③ 반영 | `.github/workflows/apply-refined.yml` (피클이 올린 뒤 dispatch) | 건마다 DB 재확인 → **아직 `normalized` 이고 `content_hash` 가 같을 때만** 쓰고 공개. 해설은 `guide_hash`, 큐레이션 페이지는 `page_hash` 가 같을 때만 쓴다. 원문 전문(`source_parts`)이 있는 건은 `receipts` 가 조각 전부여야 쓴다. 먼저 처리한 쪽(클로드 데스크톱)이 있으면 조용히 skip. 반영분이 1건 이상이면 마지막 단계에서 `cloudflare-deploy` 를 불러 화면에 바로 반영 |

필요한 시크릿(레포 → Settings → Secrets and variables → Actions): `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`,
`GOV_API_KEY`, `YOUTH_POLICY_API_KEY`, 그리고 후기 후보까지 쓰려면 `NAVER_SEARCH_CLIENT_ID`·`NAVER_SEARCH_CLIENT_SECRET`.
값은 로컬 `.env` 에서 복사하며 레포 파일·피클 환경에는 두지 않는다. 대기열은 `main` 이 아니라 `pipeline/queue` 브랜치에만 쌓인다.

터미널에서 그대로 돌려보기:

```bash
cd mcp/gov_data
uv run gov-data-pipeline status
uv run gov-data-pipeline cleanup            # 마감 정리 미리보기 (내릴 건수·유예 지나 지울 건수만 보여 준다)
uv run gov-data-pipeline cleanup --apply    # 실제로 반영 (내리기 + 유예 지난 건만 삭제)
uv run gov-data-pipeline export-pending --limit 3 --curated 1 --out /tmp/pending.json
uv run gov-data-pipeline export-pending --limit 80 --no-evidence --out /tmp/pending.json  # 증거 없이 빠르게
uv run gov-data-pipeline apply-refined --in /tmp/refined.json --dry-run
```

---

## 8. 웹 (web/)

Next.js 14 · TypeScript · Tailwind · NextAuth v5 · Supabase (`web/lib/supabase.ts`, `web/lib/db.ts`)

```bash
npm --prefix web install
npm run dev            # http://localhost:3001
```

- 키는 루트 `.env` 하나에서 관리합니다. `make env-sync`가 `web/.env.local`(로컬, localhost 주소로 자동 변환)과 Vercel 프로젝트 `gov-project`(운영·미리보기)에 넣어 줍니다 ([10장](#10-환경변수-관리--env-하나로-동기화암호화))
- `web/lib/db.ts`는 Airtable 시절 한글 키 형태로 UI에 데이터를 넘기는 매퍼를 포함합니다.

**수익형 콘텐츠 페이지 (2026-11-18 추가)**

| 주소 | 내용 | 데이터 |
|---|---|---|
| `/calculator` (9종) | 복지 자격·실업급여·퇴직금·4대보험·청약가점·육아휴직 + **이번에 추가한 근로장려금·기초연금·전세대출** — 법정 기준으로 계산 | 기본값 `web/lib/calc-rules.ts` ← Supabase `curated_pages`(kind=`calc_rule`)가 덮어씀 |
| `/post/[slug]` (지원사업 상세) | 본문 + **내 조건 3초 자가진단**(예/아니오 → 신청 가능성 높음·일부 확인 필요·대상 외) · **서류 준비 체크리스트**(진행률, 브라우저 localStorage) · **자주 막히는 함정 TOP 3** · **전년 대비 바뀐 기준** | `programs.pitfalls`·`year_changes`·`self_check_items`·`checklist_docs` ← 없으면 `guide.*`(mistakes·documents·checklist)·`elig_*`·원문 |
| `/guide`, `/guide/[slug]` | 상황별 지원 가이드 5종 — 준비서류 → 신청 순서 체크리스트 → 계산기·비교로 연결 | Supabase `curated_pages`(kind=`guide`) → 없으면 `web/lib/guides.ts` |
| `/compare`, `/compare/[slug]` | 제도 비교 3종 — 조건·금액·중복 수혜 표 + 상황별 선택 | Supabase `curated_pages`(kind=`compare`) → 없으면 `web/lib/compares.ts` |

- 상단 탭(모바일 하단 메뉴)에 `상황별 가이드`·`제도 비교`를 넣고, 홈에도 "상황으로 찾아보세요" 카드를 두었습니다.
- 가이드·비교 상세의 **"지금 신청할 수 있는 지원사업"** 은 `programs` 를 그때그때 읽어 제목·모집상태(D-day)·마감일·링크를 보여줍니다. 어떤 사업을 걸지는 `curated_pages.linked_program_slugs`(직접 지정) → `category_tags`(분야) 순으로 정합니다.
- 본문은 ISR 5분(`revalidate = 300`) — DB 를 고치면 배포 없이 최대 5분 뒤 반영되고, DB 가 없으면 정적 데이터로 그대로 뜹니다(`web/lib/curated.ts`).
- **계산 결과 → 지원사업·서류로 연결** — 모든 계산기(`/calculator/*` 9종)는 결과를 보여 준 바로 아래에 **"방금 조건으로 확인해 볼 만한 지원사업 · 준비서류"** 카드를 붙입니다(`web/lib/calc-next-steps.ts`, `components/CalcNextSteps.tsx`). 계산기마다 `lib/calc-guides.ts` 의 분야(`relatedCategories`)에서 `programs` 를 읽어 **지금 접수 중인**(마감이 지났거나 마감 문구가 지난 건 제외) 사업을 마감 임박 순으로 최대 3건 보여 주고, 카드마다 핵심 준비서류 3개를 함께 적습니다. 값은 서버 컴포넌트가 읽어 클라이언트 계산기에 prop 으로 넘기므로 계산기 번들에 DB 코드가 들어가지 않습니다.
- **계산기 구조화 데이터** — 계산기 페이지마다 `CalcGuide` 가 `WebApplication` + `FAQPage`(화면에 보이는 FAQ 만) + `BreadcrumbList` JSON-LD 를 내고, `/calculator` 모음은 `CollectionPage` + `ItemList`(계산기 9종) 를 냅니다(`tests/calculators.test.cjs` 가 모든 계산기에 이 두 가지가 있는지 확인).
- **계산기 법정 수치도 DB 로** — `/calculator/*` 7종(실업급여·육아휴직·4대보험·퇴직금·근로장려금·기초연금·전세대출)은 `curated_pages`(kind=`calc_rule`, slug=`unemployment`… )를 5분 캐시로 읽어 **기본값 위에 덮어쓴** 수치로 계산합니다(`web/lib/calc-config.ts`, 기본값 `web/lib/calc-rules.ts`). 페이지는 서버 컴포넌트(`page.tsx`, `revalidate = 300`)가 수치를 읽어 클라이언트 계산기에 prop 으로 넘깁니다 — 최저임금·보험료율·지원금 상한이 바뀌어도 배포 없이 고칠 수 있고, DB 가 비면 기본값으로 그대로 계산합니다.

**캐시** — 공개 데이터는 `publicDb()`로 캐시합니다. 지원사업 공고·상세·통계는 30분(`PUBLIC_REVALIDATE`) — 공고는 하루 한 번(05:30) 수집하므로 충분하고, 상세 30분 캐시가 5분마다 재생성되며 무료 플랜 CPU 한도를 넘기던 문제를 막습니다. 회원 후기·게시판(`community_*`)만 5분(`REVIEW_REVALIDATE`)이라 새 후기가 목록·개수 배지에 최대 5분 뒤 보입니다(지원사업 상세 본문은 페이지 캐시를 지키려고 후기 개수도 30분으로 셉니다). 개인 데이터(회원·프로필·찜·알림)는 `db()`로 캐시 없이 조회합니다.

**운영자 화면** (`/admin`) — 운영자로 로그인하면 상단 메뉴에 `운영자` 배지가 보입니다. 일반 회원·비로그인은 로그인 화면으로 보내고, 색인·광고 없음.

| 주소 | 내용 |
|---|---|
| `/admin` | 공개 사업·가공 완료·해설·7일 내 마감 수, 분야별 건수(5건 미만 경고), staging 출처별 단계, 마지막 수집, 회원 수, 규칙 버전, 최근 원문 변경 |
| `/admin/rules` | 2차 가공 규칙 편집·버전 이력 ([7장](#7-2차-가공-규칙-수정)) |

**운영자 판별은 두 곳만 봅니다** — ① DB `members.is_admin = true`(권장, `024_security_rls_and_admin.sql` 실행 뒤 Supabase 표에서 켬) ② 서버 환경변수 `ADMIN_EMAILS`(쉼표 구분 — **이미 본인 계정으로 가입해 둔 주소만** 넣습니다. 아직 가입 안 된 주소를 넣으면 그 주소를 먼저 선점한 사람이 운영자가 됩니다).
판별은 `web/lib/admin-email.ts`·`web/lib/admin.ts`, 접근 제어는 서버의 `currentAdmin()` 이 하고, **코드에 기본 운영자 계정은 두지 않습니다.** 예전 운영자 이메일 하드코딩은 없앴습니다 — 그 주소가 DB 에 없으면 누구든 먼저 가입해 운영자가 될 수 있었습니다. `is_admin`·`ADMIN_EMAILS` 가 모두 비어 있으면 아무도 `/admin` 에 들어가지 못합니다(닫힌 쪽으로 실패).
켜는 법: `UPDATE members SET is_admin = true WHERE email = '운영자 이메일';` 또는 `ADMIN_EMAILS` 에 주소를 넣고 재배포. 상단 `운영자` 배지는 로그인할 때 한 번 판정하므로, 바꾼 뒤에는 다시 로그인해야 보입니다.
비밀번호를 바꾸려면 `bcrypt.hash(새비밀번호, 12)` 값을 `members.password_hash` 에 넣습니다 (`node -e "console.log(require('bcryptjs').hashSync(process.argv[1],12))" '새비밀번호'` 를 `web/` 에서).

**찜·알림**

| 기능 | 내용 |
|---|---|
| 찜하기 | 카드·상세의 ♡. 로그인하면 DB(`bookmarks`), 비로그인이면 브라우저에 저장 → 로그인 시 DB로 옮김. 목록은 마이페이지 |
| 마감 임박 알림 | 찜한 사업 마감 2~7일 전에 한 번(D-7), 당일~하루 전에 한 번(D-1). 상시 모집은 제외 |
| 새 지원사업 알림 | 저장한 조건(나이·소득·지역)에 확실히 맞는 최근 3일 신규, 하루 최대 3건 |
| 실행 | `vercel.json` 크론 — 매일 09:00(한국) `/api/cron/notify` (운영 배포에서만 동작, `CRON_SECRET` 필요) |
| 채널 | 웹 푸시(VAPID) + 이메일(Resend — `RESEND_API_KEY`·`RESEND_FROM` 있을 때만) |

시험 실행 (실제로 보내지 않고 대상만 확인):

```bash
curl -H "Authorization: Bearer $CRON_SECRET" "https://gov.mmiinngg.com/api/cron/notify?dry=1"
```

---

### 도메인·DNS

| 구분 | 어디 | 메모 |
|---|---|---|
| 도메인 등록(소유·갱신·결제) | **가비아** | `mmiinngg.com`. 등록 이전(Cloudflare Registrar)은 **나중에 따로 검토** — 원가라 갱신비가 싸지만, 옮기면 DNS 도 Cloudflare 만 써야 한다. 조건: 등록·이전 후 60일 경과, 가비아에서 잠금 해제 + 인증(EPP) 코드 |
| DNS(주소록) | **Cloudflare** (2026-11-25 가비아에서 옮김) | 네임서버 `melnicoff.ns.cloudflare.com`·`wanda.ns.cloudflare.com`. **레코드 추가·수정은 Cloudflare 대시보드에서** — 가비아 DNS 관리 화면은 더 안 쓰인다 |

DNS 레코드(2026-11-25 기준 15개, 전부 DNS only): 루트 A×4·`www`(Google), `gov`(웹), `2hkuv65liyu2`(Google 인증),
`ming1`~`ming4`(티스토리), `send.gov`·`rsend.gov`·`resend._domainkey.gov`·`_dmarc`(Resend 메일 — 빠지면 메일이 안 나감).
되돌리기: 가비아에서 네임서버를 `ns.gabia.co.kr`·`ns1.gabia.co.kr`·`ns.gabia.net` 으로.

## 9. DB 마이그레이션 (pipeline/sql/)

`pipeline/` 에는 이제 **DB 스키마만** 있습니다.

```
pipeline/sql/schema.sql       현재 스키마 전체
pipeline/sql/migrations/      001 … 022, 번호순으로 적용
pipeline/sql/seed/            시드 데이터 — curated_pages.json (가이드·비교 본문 + 계산기 법정 수치)
```

**020_curated_pages.sql / 021_calc_rule.sql** — `/guide`·`/compare` 본문과 계산기 법정 수치 표(`curated_pages`: kind `guide|compare|calc_rule`·slug·payload jsonb·linked_program_slugs·category_tags·source_urls·verified_at·status). 적용 순서:

1. Supabase SQL Editor 에서 `020_curated_pages.sql` 실행 → 이어서 `021_calc_rule.sql`(kind 에 `calc_rule` 을 허용하는 제약. 020 을 이미 적용한 DB 는 이것만 실행해도 됩니다 — 두 번 실행해도 안전)
2. `node tools/export_curated_seed.mjs` — 정적 데이터에서 시드 JSON 생성(이미 커밋돼 있음, 정적 데이터를 고쳤을 때만). 가이드 5 · 비교 3 · 계산기 수치 7건
3. Claude Desktop 에서 `curated_seed(dry_run=True)` → 건수 확인 → `curated_seed(dry_run=False)`
4. 적용 전·DB 미연결이어도 사이트는 정적 데이터·기본 수치로 정상 동작합니다.
5. 수치 갱신은 `curated_save([{kind: "calc_rule", slug: "unemployment", payload: {바뀐 칸}, verified_at: "오늘"}])` — 웹이 기본값 위에 덮어쓰고 5분 뒤 반영됩니다.

**022_detail_blocks.sql** — 상세 페이지 인터랙티브 칸 네 개를 `programs` 에 추가합니다 (`pitfalls`·`year_changes`·`self_check_items`·`checklist_docs`, 모두 JSONB 배열 + 배열만 허용하는 CHECK). Supabase SQL Editor 에서 **이 파일 하나만 실행**하면 되고(두 번 실행해도 안전), 적용 전에도 웹·MCP 는 그대로 동작합니다 — 웹은 컬럼 → `guide`(jsonb) → 원문 순으로 읽고(`web/lib/detail-blocks.ts`), MCP 는 컬럼이 없다는 오류를 만나면 컬럼만 빼고 저장한 뒤 결과에 `detail_columns_skipped: true` 를 남깁니다. 값은 `guide` 안에도 남으므로, 마이그레이션을 나중에 적용해도 화면은 이미 그대로이고 새 글부터 컬럼에도 채워집니다.

**036_program_sources.sql** — 원문 전문 저장본 표 `program_sources`(`source`·`source_id` 키, `parts` = 15,000자 조각 `[{n, receipt, text}]`, `receipts`, `meta` 파일별 상태, `chars`, `basis`, `refill`). 첨부(공고문·시행지침) 본문을 **자르지 않고** 한 번 저장해 두고 MCP(`staging_next`·`guide_next`)·Actions 대기열(`export-pending`)·클라우드 SQL 이 같은 조각을 읽습니다. SQL Editor 에서 이 파일 하나만 실행하면 되고(두 번 실행해도 안전), 적용 전에는 저장만 안 될 뿐 가공은 그대로 돕니다 — 호출마다 첨부를 다시 받고, `source_refill`·`refine_source` 는 `036_program_sources.sql 필요` 를 돌려줍니다. RLS 를 켜고 정책을 두지 않아 서비스 키만 읽고 씁니다(웹은 이 표를 읽지 않습니다).

Supabase 대시보드의 SQL Editor 에 붙여 실행합니다. 새 마이그레이션은 다음 번호로 파일을 추가합니다.

**기존 Python 파이프라인(`pipeline/scripts/`·`lib/`)과 `.github/workflows/pipeline.yml` 은 삭제했습니다.**
데이터 수집·가공은 **Claude Desktop + gov-data MCP + 스킬**로 완전히 대체되었습니다. 파이프라인 전용 키(Anthropic, Blogger, 알리고 등)는 `.env`에서 이미 제외돼 있습니다.

같이 사라진 것 — 다시 필요하면 삭제 전 커밋에서 꺼내 쓰거나 MCP 도구로 새로 만들어야 합니다:

| 없어진 스크립트 | 하던 일 | 지금 상태 |
|---|---|---|
| `05_embed.py` | `programs.embedding` 생성 (pgvector) | 대체 없음 — 새 사업은 임베딩이 비어 있음 |
| `07_extract_eligibility.py` | `programs.elig_*` 구조화 추출 | 대체 없음 — 웹의 맞춤 추천이 새 사업엔 안 걸림 |
| `04_notify.py` | 회원 이메일·SMS 알림 | 대체 없음 |
| `01_collect.py`·`source_ingest.py` | 공공 API 수집 | gov-data MCP `collect` 가 대체 |
| `06_cleanup.py` | 마감 사업 정리 | gov-data MCP `cleanup_expired` 가 대체 |
| `02_generate.py`·`03_publish.py` | Blogger 글 생성·발행 | 웹(`web/`)으로 대체 |

---

## 10. 환경변수 관리 — `.env` 하나로 동기화·암호화

**원본은 루트 `.env` 하나뿐입니다.** 여기에만 값을 적고 명령을 치면 나머지는 자동으로 맞춰집니다.

```
.env  (직접 고치는 유일한 파일 — 수집기 키 + 웹 키 전부)
  │  make env-sync
  ├─▶ web/.env.local      로컬 웹(npm run dev)용 자동 생성. 주소 키는 http://localhost:3001 로 바뀜
  ├─▶ Vercel Production   웹 키만 (수집기 전용 키 제외)
  └─▶ Vercel Preview      위와 같음, 단 NEXTAUTH_URL 제외 (미리보기 로그인이 운영으로 넘어가지 않게)
  │  make encrypt
  └─▶ .env.enc            암호화본 — 이것만 git 에 커밋
```

### 평소 쓰는 법 (키 추가·변경)

```bash
vi .env            # 1. 값 적기 (새 키면 알맞은 구역에 줄 추가)
make env-sync      # 2. web/.env.local 재생성 + Vercel 운영·미리보기에 바뀐 키만 업로드
make encrypt       # 3. .env.enc 갱신 (비밀번호 2번)
git add .env.enc && git commit -m "chore: 시크릿 갱신" && git push
```

- Claude Code 에서는 `! make env-sync`처럼 앞에 `!`를 붙여 실행할 수 있습니다. 단 **`make encrypt`·`make decrypt`는 비밀번호를 입력해야 해서 별도 터미널 창에서** 실행하세요 (`!`로 하면 `/dev/tty is not available` 오류).
- Vercel 환경변수는 **새 배포부터** 적용됩니다. 미리보기는 다음 push, 운영은 main 배포 때 반영됩니다 (바로 하려면 `cd web && vercel redeploy <배포 주소>`).
- 수집기(MCP) 키를 바꿨다면 Claude Desktop 도 재시작(Cmd+Q)하세요.

### 명령 모음

| 명령 | 하는 일 | Vercel 변경 |
|---|---|---|
| `make env-sync` | `web/.env.local` 재생성 + Vercel 운영·미리보기에 **값이 다른 키만** 업로드 | ○ |
| `make env-check` | `.env`와 Vercel 이 다른 키만 보여줌 (`[same]` `[diff]` `[new]` `[empty]` `[extra]`) | ✕ |
| `make env-cf` | Cloudflare 미리보기 Worker(`gov-project-preview`, 프리뷰 DB) 시크릿 + GitHub `preview` 환경 빌드 값. `PROD=1` 이면 운영 Worker(`gov-project`, 운영 DB) + `production` 환경. `make env-cf-check` 는 키 이름만 | ✕ |
| `make env-local` | `web/.env.local`만 재생성 | ✕ |
| `make encrypt` | `.env` → `.env.enc` | ✕ |
| `make decrypt` | `.env.enc` → `.env` 복원 + `web/.env.local` 자동 생성 | ✕ |

동기화 규칙 (`tools/env_sync.py`)

- 값은 화면에 출력하지 않습니다 (키 이름과 상태만).
- **수집기 전용 키**(`GOV_API_KEY`, `YOUTH_POLICY_API_KEY`, `YOUTH_CONTENT_API_KEY`)는 Vercel 에 올리지 않습니다.
- `.env`에서 **값이 빈 키는 올리지 않고**, Vercel 에 있던 값도 지우지 않습니다.
- **Vercel 에만 있는 키**는 지우지 않고 `[extra]`로 알려만 줍니다. 필요 없으면 `cd web && vercel env rm <이름> <production|preview>`.
- 주소 키(`NEXTAUTH_URL`, `NEXT_PUBLIC_URL`)는 `.env`에 **운영 주소**로 적습니다. 로컬 파일에만 localhost 로 바뀌어 들어갑니다.
- 수집기 전용 키를 새로 만들면 `tools/env_sync.py`의 `MCP_ONLY`에 이름을 추가하세요 (안 하면 Vercel 에도 올라갑니다).

### 어떤 파일이 git 에 올라가나

| 파일 | git | 암호화(`.env.enc`)에 포함 | 비고 |
|---|---|---|---|
| `.env` | ✕ | **○ (유일)** | 원본. 직접 관리 |
| `.env.enc` | **○** | — | `.env` 암호화본 |
| `.env.example` | **○** | ✕ | 키 이름·설명만 (값 없음). 새 키를 만들면 여기도 이름 추가 |
| `web/.env.local` | ✕ | ✕ | 자동 생성 — 직접 고치지 마세요 (다음 동기화 때 덮어씀) |
| `.env.enc.sha256` | ✕ | ✕ | 변경 감지용 (내용이 같으면 `make encrypt`가 `[no-op]`) |
| `*.bak.*` | ✕ | ✕ | `make decrypt`가 덮어쓰기 전에 남기는 백업 (평문 — 확인 후 지우세요) |

### 다른 컴퓨터에서

```bash
brew install age                     # 처음 1회
npm i -g vercel && vercel login      # 처음 1회 (env-sync·env-check 를 쓸 때만)
git pull
make decrypt                         # 비밀번호 1번 → .env 복원 + web/.env.local 생성
```

- `make decrypt`는 **Vercel 을 건드리지 않습니다.** 그 컴퓨터에서 키를 바꿨을 때만 `make env-sync`.
- 기존 `.env`와 내용이 다르면 덮어쓰기 전에 `.env.bak.<시각>`으로 백업합니다. 비밀번호가 틀리면 `[fail]`만 출력하고 아무것도 바꾸지 않습니다.
- 두 컴퓨터에서 각각 키를 바꾸면 나중에 `make encrypt` 한 쪽이 이깁니다. 바꾸기 전에 `git pull && make decrypt` 먼저.

### 비밀번호

- 도구: [age](https://github.com/FiloSottile/age) 비밀번호 모드 (무료·오픈소스, 회사 계정·클라우드 키 불필요)
- **비밀번호는 본인이 정하고 비밀번호 관리자에 보관합니다.** 잊어버리면 `.env.enc`는 복구할 수 없습니다 (각 사이트에서 키를 다시 발급받아야 함).
- 암호화할 때마다 같은 비밀번호를 쓰세요 (다른 비밀번호를 넣으면 그 비밀번호로 바뀝니다). 권장: 16자 이상, 단어 4~5개를 이어 붙인 문구.
- `.env.enc`는 공개돼도 비밀번호 없이는 열 수 없지만, 비밀번호가 약하면 대입 공격에 취약합니다.

---

## 코드 검사 (린트·타입)

polaris 와 같은 구성입니다. push 전에 `make check` 를 돌리거나, 훅을 설치해 자동으로 검사하세요.

| 명령 | 내용 |
|---|---|
| `make lint` | 웹 ESLint(`next lint`) + MCP ruff(check·format) |
| `make typecheck` | 웹 `tsc --noEmit` + MCP pyright |
| `make check` | 위 두 가지 전부 |
| `make mcp-format` | MCP 코드 자동 정리 (ruff fix + format) |
| `make install-hooks` | `git push` 할 때 **바뀐 부분만** 자동 검사, 실패하면 push 차단 (`.githooks/pre-push`) |

- 급할 때 훅 건너뛰기: `git push --no-verify`
- GitHub Actions(`.github/workflows/ci.yml`)도 PR·main push 때 같은 검사를 돌립니다.
- 설정 위치: 웹 `web/.eslintrc.json`, MCP `mcp/gov_data/pyproject.toml` (`[tool.ruff]`, `[tool.pyright]`)

---

## 11. 새 컴퓨터 세팅 체크리스트

```bash
# 1) 도구
brew install age uv node
# 2) 코드
git clone https://github.com/ming-99u/gov_project.git
cd gov_project && git checkout feature/ui-redesign
# 3) 시크릿 복원 (비밀번호 입력)
make decrypt
# 4) 검사 훅 설치 + MCP 의존성 확인
make install-hooks
cd mcp/gov_data && uv sync && uv run python -c "from gov_data.core import pipeline; print(pipeline.staging_status())"
```

5. Claude Desktop 설정 파일에 gov-data MCP 등록 ([4-1](#4-1-mcp-서버-등록-컴퓨터마다-1회), 경로를 이 컴퓨터에 맞게) → Desktop 재시작
6. 스킬 zip 2개 업로드 ([4-2](#4-2-스킬-업로드)) — 같은 claude.ai 계정이면 이미 올라가 있으니 생략
7. 확인: Desktop 채팅에서 "refine_spec 보여줘" → `rules`가 나오면 정상
8. (선택) 예약 작업 등록 ([4-3](#4-3-예약-작업-매일-자동-수집)) — **예약 작업은 한 컴퓨터에서만** 켜두세요 (중복 수집 방지)

---

## 12. 문서

| 문서 | 내용 |
|---|---|
| [`docs/todo-2026-11-07.md`](docs/todo-2026-11-07.md) | **남은 일** — 환경변수·애드센스·검색엔진 등록·자격 추출 복원·규칙 수정 후 리필 (점검 반영 후) |
| [`docs/refine-rules.md`](docs/refine-rules.md) | 2차 가공 규칙 참고 사본 (실제 규칙은 DB `refine_rules`) |
| [`docs/compare-calendar-guards.md`](docs/compare-calendar-guards.md) | 마감일 캘린더 저장 · 지역 비교 허브 · 옛 기준 금액·본문 후퇴 가드 · 대기열 구성 (2026-12-04) |
| [`docs/daily-routine.md`](docs/daily-routine.md) | **매일 12시 데이터 루틴** — 수집·갱신·후기 재확인 순서와 예약 프롬프트 |
| [`docs/setup-resend-and-preview-db.md`](docs/setup-resend-and-preview-db.md) | **직접 해야 하는 설정** — Resend 메일 키, 프리뷰 DB 분리 절차 |
| [`docs/pii-encryption.md`](docs/pii-encryption.md) | 회원 개인정보 암호화 설계 (AES-GCM·이메일 조회칸·3단계 전환) |
| [`docs/mcp-design.md`](docs/mcp-design.md) | MCP·스킬 설계, 스키마, DB |
| [`docs/api-key-status.md`](docs/api-key-status.md) | 출처별 API 신청·키 현황 |
| [`mcp/gov_data/README.md`](mcp/gov_data/README.md) | MCP 상세, 새 출처 추가 |
| [`docs/cloudflare-cutover.md`](docs/cloudflare-cutover.md) | **Vercel → Cloudflare Workers 전환 계획·진행 기록** — DNS 이동, 운영 값, 전환·되돌리기 |
| [`docs/github-actions-pipeline.md`](docs/github-actions-pipeline.md) | **GitHub Actions ↔ 피클 2차 가공 파이프라인** — 시크릿 목록, 대기열 파일 모양, 충돌 방지 규칙 |
| [`tools/queue/queue.sh`](tools/queue/queue.sh) | 피클 쪽 대기열 도구 (pull·push·result·init) |
