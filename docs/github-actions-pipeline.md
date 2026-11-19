# GitHub Actions ↔ 피클 2차 가공 파이프라인

키(공공 API·Supabase service_role)를 **GitHub Actions Secrets 에만** 두고, 피클(키가 없는 쪽)은
**JSON 파일 두 개**로만 2차 가공에 참여하는 구조입니다. 클로드 데스크톱이 같은 DB 를 동시에 다뤄도
서로 덮어쓰지 않습니다.

## 1. 왜 이렇게 나눴나

| 제약 | 그래서 |
|---|---|
| 키는 레포·피클 환경에 두면 안 된다 | 수집·DB 쓰기는 **Actions 안에서만** 한다. 피클은 DB 에 붙지 않는다 |
| 클로드 데스크톱이 같은 staging·programs 를 쓴다 | 2차 가공 결과는 **조건부 쓰기**(아직 `normalized` 이고 `content_hash` 가 그대로일 때만)로 반영한다. 먼저 가져간 쪽이 이긴다 |
| 한 작업이 끊겨도 이어져야 한다 | 대기열 파일 자체가 상태다. 반영은 idempotent — 같은 파일을 다시 넣어도 결과가 같다 |
| 레포 이력이 지저분해지면 안 된다 | 대기열은 `main` 이 아니라 **`pipeline/queue` 브랜치**에만 커밋한다 (코드 PR 과 섞이지 않는다) |

> ⚠️ 워크플로는 **기본 브랜치(main)에 있을 때만** 돈다. 이 브랜치를 머지하고 시크릿을 넣은 다음부터 자동으로 돌아간다.
> 그전에 손으로 보려면 `gh workflow run daily-collect.yml` 대신 `mcp/gov_data` 에서 CLI 를 직접 돌린다(§8).

## 2. 흐름

```
        GitHub Actions (Secrets 보유)                    피클 (키 없음)
 ┌───────────────────────────────────┐          ┌──────────────────────────────┐
 │ ① daily-collect.yml  07:30 KST    │          │                              │
 │   collect() 수집 + 1차 가공        │          │                              │
 │   export-pending                  │          │                              │
 │        │                          │          │                              │
 │        ▼ 커밋                     │          │                              │
 │  pipeline/queue 브랜치             │  ──────▶ │ tools/queue/queue.sh pull    │
 │  pending_refine.json              │          │   규칙(payload.rules)대로 씀   │
 │                                   │  ◀────── │ tools/queue/queue.sh push    │
 │ ③ apply-refined.yml (dispatch)      │          │                              │
 │   건마다 DB 재확인 → 조건부 쓰기     │          └──────────────────────────────┘
 │   publish → programs              │
 │        │                          │
 │        ▼                          │
 │  last_apply.json · applied/*.json │
 └───────────────────────────────────┘
```

`pending_refine.json` 은 **매일 덮어쓴다**(대기열은 DB 가 진실). `refined_ready.json` 은 피클이 쓰고,
반영 워크플로가 처리한 뒤 `applied/` 로 옮기고 비운다.

## 3. 필요한 GitHub Secrets

레포 → Settings → Secrets and variables → Actions → **New repository secret**.
값은 로컬 `.env`(`make decrypt`)에서 그대로 복사합니다. **레포 파일·피클 환경에는 두지 않습니다.**

| Secret | 필수 | 쓰는 곳 | 없으면 |
|---|---|---|---|
| `SUPABASE_URL` | ○ | 수집·내보내기·반영 | 아무것도 못 한다 |
| `SUPABASE_SERVICE_KEY` | ○ | 위와 같음 | 위와 같음 |
| `GOV_API_KEY` | ○ | 복지로·정부24·K-Startup 수집 | 수집 단계 실패(대기열은 그대로 내보냄) |
| `YOUTH_POLICY_API_KEY` | ○ | 온통청년 수집 | youth 출처만 실패 |
| `NAVER_SEARCH_CLIENT_ID` | △ | 후기 후보·블로그 수(규칙 9항) | `evidence` 가 비고, 피클은 `guide.reviews` 없이 쓴다 |
| `NAVER_SEARCH_CLIENT_SECRET` | △ | 위와 같음 | 위와 같음 |

- `GITHUB_TOKEN` 은 Actions 가 자동으로 주므로 따로 만들지 않는다 (`permissions: contents: write` 로 대기열 브랜치에 커밋).
- 시크릿을 바꾸면 다음 실행부터 적용된다. 로그에는 값이 찍히지 않는다(코드가 값을 출력하지 않고, httpx 로그 레벨도 내려 두었다).

## 4. 대기열 파일

### `pipeline/queue/pending_refine.json` (Actions → 피클)

```jsonc
{
  "schema": "gov-data/refine-queue@1",
  "generated_at": "2026-11-20T22:30:11+00:00",
  "db": "prod",
  "counts": { "exported": 20, "updates": 2, "guides": 3, "pending_normalized": 132 },
  "rules": { "version": "a1b2c3d4", "text": "…2차 가공 규칙 본문(DB 현재 행)…" },
  "items": [
    {
      "source": "gov24",
      "source_id": "15113968-…",
      "content_hash": "6f3c…",            // ← 동시성 토큰. 결과에 그대로 돌려준다
      "name": "청년 월세 지원",
      "category": "주거",
      "region": "서울",
      "recruit_status": "open",
      "deadline": "상시",
      "url": "https://www.gov.kr/…",
      "views": 243000,
      "original": { "name": "…", "benefit_raw": "…", "target_raw": "…", "truncated": ["select_criteria_raw"] },
      "update_of": {                       // 공개 글의 원문이 바뀐 건(없으면 새 건)
        "reason": "source",                // source | rules
        "changes": [{ "field": "amount", "before": "월 18만 원", "after": "월 20만 원" }],
        "previous_refined": { "title": "…", "guide": { } }   // 지금 사이트에 실린 글 — 이어 쓴다
      },
      "evidence": {
        "reviews": { "queries": [], "candidates": [{ "site": "네이버 블로그", "title": "…", "url": "…", "date": "2026-09", "experience": true, "text": "…" }], "excluded": [] },
        "blog_posts": 1800                 // 규칙 8항 수요 판단용 (네이버 키가 없을 때는 null)
      }
    }
  ],
  "guides": [
    {
      "program_id": "0b0c…",
      "name": "…",
      "reason": "missing_guide",           // missing_guide | stale_reviews
      "guide": { "quick": { } },           // stale_reviews 일 때 지금 해설(이어 쓰기)
      "guide_hash": "9a8b…",               // ← 해설 동시성 토큰(null = 아직 해설 없음)
      "refined": { "summary": "…", "target": "…", "amount": "…", "apply_method": "…", "deadline": "…" },
      "original": { "url": "…", "contact": "…" },
      "evidence": { }
    }
  ]
}
```

- `items[].content_hash` 와 `guides[].guide_hash` 는 **내보낸 그 순간의 버전**입니다. 결과에 그대로 달아야
  "그사이 누가 먼저 고쳤는지"를 반영 단계가 알 수 있습니다.
- 가공하지 않을 건(원문이 얇음·수요 미달·마감 임박)은 결과에서 빼면 됩니다. 그 건은 `normalized` 로 남아
  다음 실행이 다시 내보내고, 12:00 클로드 데스크톱 작업도 그대로 볼 수 있습니다.

### `pipeline/queue/refined_ready.json` (피클 → Actions)

```jsonc
{
  "schema": "gov-data/refined-ready@1",
  "generated_at": "2026-11-21T00:10:00+09:00",
  "items": [
    {
      "source": "gov24",
      "source_id": "15113968-…",
      "content_hash": "6f3c…",             // 대기열에서 받은 값 그대로
      "summary": "70자 이내 한 줄",
      "target": "…", "amount": "…", "apply_method": "…", "deadline": "…",
      "content_html": "<section>…<a href=\"https://…\">정부 사이트 원문 보기</a></section>",
      "category": "주거",
      "title": "…",                        // 선택 — 제목을 다듬었을 때
      "refine_notes": "…",                 // 선택 — 원문이 불명확해 확인이 필요한 점
      "guide": { "quick": { }, "reviews": [ ] },
      "eligibility": { "income_max": 140, "confidence": "high", "basis": "…" }
    }
  ],
  "guides": [
    { "program_id": "0b0c…", "guide_hash": "9a8b…", "guide_patch": { "reviews": [ ], "reviews_checked": "2026-11-21" } }
  ]
}
```

결과의 필수 필드·규격은 MCP `staging_save_refined` 와 **같은 검사**를 통과해야 합니다
(`pipeline.validate_refined_item` — 필수 6칸, 요약 70자, `content_html` 허용 태그·원문 링크, guide·eligibility 규격).
규격에 안 맞는 건은 반영되지 않고 결과의 `errors` 에 이유가 남습니다.

## 5. 반영 단계의 충돌 방지 (핵심)

`apply_payload` 는 건마다 이 순서로 처리합니다.

1. **규격 검사** (`validate_refined_item`) — 틀리면 쓰지 않고 `errors` 에 남긴다.
2. **조건부 쓰기** — PostgREST PATCH 한 번에 필터를 건다:

   ```
   PATCH /program_staging
     ?source=eq.<source>&source_id=eq.<source_id>
     &stage=eq.normalized                 ← 아직 2차 가공 전일 때만
     &content_hash=eq.<content_hash>      ← 내가 본 원문 그대로일 때만
     body: { refined: …, stage: "refined", refined_at: … }
   ```

   확인과 쓰기가 **한 요청**이라, 그 사이에 클로드 데스크톱이 `staging_save_refined` 로 가져가도
   조건이 깨져 0건이 되고 덮어쓰지 않는다. 0건이면 이유를 한 줄로 남기고 건너뛴다:

   | `why` | 뜻 |
   |---|---|
   | `already_handled — 이미 refined/published 단계다` | 클로드 데스크톱·다른 세션이 먼저 처리했다. 정상 |
   | `source_changed — 그사이 원문이 바뀌었다` | 다음 수집이 새 `content_hash` 로 다시 내보낸다 |
   | `row_missing` | 그 건이 staging 에 없다 (정리됐거나 키가 틀렸다) |

3. **공개** — 쓴 건만 `publish_keys` 로 `programs` 에 upsert. 공개도 `(source, source_id)` 기준이라
   두 번 해도 같고, 다른 세션이 같은 건을 먼저 공개했어도 결과가 같다.
4. **해설(guide)** — `program_get` 으로 지금 해설을 읽어 `guide_hash` 와 비교한다. 다르면 `guide_changed` 로
   건너뛴다(덮어쓰지 않음). 같으면 `guide` 는 통째로, `guide_patch` 는 받은 칸만 합쳐 저장한다.

그래서 "클로드 데스크톱과 절대 충돌하지 않는다"는 조건은 **반영 직전 재확인 + 조건부 쓰기**로 만족한다.
반영 워크플로는 `concurrency: gov-data-apply` 로 자기들끼리도 겹치지 않는다.

수집(1차 가공)은 원래 `source + source_id` upsert 라 같은 목록을 두 번 받아도 행이 늘지 않는다.

## 6. 워크플로 두 개

### `.github/workflows/daily-collect.yml` — ① 수집 · ② 대기열

- 트리거: 매일 22:30 UTC(07:30 KST) · 수동 실행(출처·건수·상세 예산 지정 가능)
- 하는 일: `collect()`(증분, `recruit=open`) → `export-pending --limit 20 --guides 3` → `pipeline/queue` 브랜치에 커밋
- 상세조회 예산 `--max-details 40`: 복지로 중앙부처 하루 한도가 100회뿐이라, 07:30 실행이 다 쓰지 않고
  12:00 클로드 데스크톱 작업 몫을 남긴다. 하루 호출 수는 DB(`sync_state`)에 함께 적혀 두 작업이 같은 한도를 나눠 쓴다.
- 수집이 일부 실패해도 **이미 쌓인 대기열은 내보낸다.** 실패는 마지막 단계에서 빨간 X 로 드러난다.

### `.github/workflows/apply-refined.yml` — ③ 반영

- 트리거: ① 피클이 결과를 올린 뒤 보내는 `repository_dispatch`(`refined-ready`) · ② 수동 실행 ·
  ③ 매일 09:30 KST 안전망(dispatch 를 못 받았을 때. 대기열이 비었으면 1분 안에 끝난다)
- 워크플로 파일은 **기본 브랜치**에 있어야 돈다(저장소 규칙). 그래서 트리거를 `pipeline/queue` push 로 걸지 않고,
  `tools/queue/queue.sh push` 가 파일을 올린 뒤 dispatch 로 깨운다.
- 하는 일: 반영 → `last_apply.json`(피클이 읽는 결과) · `applied/refined_ready-<시각>.json`+`.result.json` 보관
  → `refined_ready.json` 비우기 → 커밋
- 반영이 **실패하면 파일을 그대로 둔다** (다시 push 하거나 수동 실행하면 이어진다 — idempotent).
  반영하는 사이 피클이 새 파일을 올렸으면 비우지 않고 그대로 둔다(다음 실행이 처리).
  보관 파일은 최근 60쌍만 남긴다.

## 7. 피클 쪽 절차 (Stage 2)

```bash
tools/queue/queue.sh pull                 # .queue/pending_refine.json
tools/queue/queue.sh status               # 건수·생성 시각

# .queue/refined_ready.json 작성 — payload.rules 를 따르고, content_hash 를 그대로 단다

tools/queue/queue.sh push                 # 올리고 반영 워크플로를 깨운다 (repository_dispatch)
tools/queue/queue.sh result               # 반영·건너뜀·오류 요약
```

- `push` 는 파일을 `pipeline/queue` 브랜치에 올린 뒤 `repository_dispatch(refined-ready)` 를 보낸다.
  dispatch 가 실패해도 09:30 안전망 실행이 파일을 집어 가므로 결과는 유실되지 않는다(지연만 생김).
- 워크플로를 손으로 돌리려면 `tools/queue/queue.sh apply` 또는 `gh workflow run apply-refined.yml`.

가공 지침은 기존과 같습니다(`docs/refine-rules.md`·DB `refine_rules`, payload 의 `rules` 가 최신본).

- `update_of` 가 붙은 건은 **바뀐 칸만** 고치고 `previous_refined.guide`(후기·팁)를 이어 씁니다(규칙 13항).
- `evidence.reviews.candidates` 의 `text` 를 실제로 읽고, 직접 신청·수령한 경험만 최대 3개 요약해
  `guide.reviews` 에 넣습니다(규칙 9항). 협찬·2년 초과·공식 재게시는 이미 빠져 있습니다.
- `evidence.blog_posts`·`views` 로 규칙 8항 수요를 판단해, 못 미치는 건은 결과에서 뺍니다.
- 스케줄 예시: 07:30 Actions → 08:10 피클(가공·push) → 반영 완료. 12:00·15:00 클로드 데스크톱 작업과
  대기열을 공유하지만, 조건부 쓰기 덕분에 같은 건을 두 번 써도 나중 것이 조용히 skip 된다.

## 8. 손으로 돌려보기

```bash
# 로컬 .env 를 그대로 쓰면 (키를 이미 가진 PC) — 같은 코드가 그대로 돈다
cd mcp/gov_data
uv run gov-data-pipeline status
uv run gov-data-pipeline collect --source kstartup --dry-run
uv run gov-data-pipeline export-pending --limit 3 --guides 1 --out /tmp/pending.json --no-evidence
uv run gov-data-pipeline apply-refined --in /tmp/pending.json --dry-run   # 규격 검사만 (아직 결과 파일이 아님)

# 워크플로를 Actions 에서 수동 실행
gh workflow run daily-collect.yml -f sources=gov24 -f limit=5 -f max_details=0
gh run watch
```

## 9. 장애 대응

| 증상 | 원인·대처 |
|---|---|
| `pipeline/queue` 체크아웃 실패 | 브랜치가 지워졌다 → `tools/queue/queue.sh init` |
| push 했는데 반영이 안 된다 | dispatch 가 막혔다 → `tools/queue/queue.sh apply` 로 직접 실행. 워크플로 파일이 기본 브랜치(main)에 있는지 확인 |
| 반영은 됐는데 `applied/` 가 계속 늘어난다 | 정상(최근 60쌍 유지). 더 줄이려면 워크플로의 `tail -n +61` 값 조정 |
| `errors` 가 계속 쌓인다 | 결과 JSON 이 규격 밖이다 — `docs/refine-rules.md` 2항, 또는 `uv run gov-data-validate` 로 미리 검사 |
| `skip(already_handled)` 만 보인다 | 클로드 데스크톱이 먼저 처리한 것 — 정상. 같은 건을 두 번 가공하지 않는다는 뜻 |
| 수집이 `하루 호출 한도 보호` 로 끝난다 | 정상 동작(내일 이어짐). `--max-details` 를 줄이거나 12:00 작업에 맡긴다 |
| 시크릿을 바꿨다 | Actions → 해당 워크플로 → Run workflow 로 한 번 수동 실행해 확인 |

## 10. 검증

```bash
cd mcp/gov_data
uv run ruff check src && uv run ruff format --check src && uv run pyright && uv run pytest -q
```

`tests/test_exchange.py` 가 이 문서의 약속을 고정한다 — 대기열 토큰, 조건부 쓰기 파라미터,
`already_handled`/`source_changed` skip, 두 번 넣어도 한 번만 반영(idempotent), `guide_hash` 불일치 skip.
