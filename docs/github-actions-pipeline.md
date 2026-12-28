# GitHub Actions ↔ 피클 2차 가공 파이프라인

키(공공 API·Supabase service_role)를 **GitHub Actions Secrets 에만** 두고, 피클(키가 없는 쪽)은
**JSON 파일 두 개**로만 2차 가공에 참여하는 구조입니다. 클로드 데스크톱이 같은 DB 를 동시에 다뤄도
서로 덮어쓰지 않습니다.

대기열이 다루는 일은 클로드 데스크톱 매일 루틴(`how_to("daily")`)의 ①·②·④ 와 같습니다.

| 대기열 칸 | 클로드 데스크톱 도구 | 하는 일 |
|---|---|---|
| `items` | `staging_next` · `staging_save_refined` · `publish` | 새 수집 건과 원문이 바뀐 공개 글의 2차 가공 (`update_of.reason`: `source` · `rules` · `full_source`) |
| `guides` | `guide_next` · `guide_detail_next` · `community_reviews_next` · `guide_save` | 해설이 없는 글(`missing_guide`)·상세 위젯 칸이 빈 글(`detail_missing`)·후기 재확인(`stale_reviews`)·**사이트 회원 후기가 새로 쌓인 글(`community_reviews`)** |

> 해설을 저장하면(`apply-refined`·`guide_save`) 그 해설의 웹 후기(`guide.reviews`)가 **후기 게시판에 후기 1건 = 글 1건**으로 같이 올라간다
> (`community_posts.source_type='web_summary'`, 화면 표시 **'웹 후기'**). 제목은 후기의 `headline`, 본문은 `summary` 그대로다 —
> 여러 후기를 한 글로 합치거나 도입·마무리 문구를 붙이지 않고, 팁과 원문 링크는 싣지 않는다. 032 이전 DB 에서는
> 이 적재만 건너뛴다. `apply-refined` 는 반영 뒤 `community_summary_seed` 로 글이 없거나 옛 기준인 공개 글을
> 조금씩(기본 20건) 맞춘다 — `--no-summary-seed` 로 끈다.
| `curated` | `curated_stale` · `curated_save` | 상황별 가이드·제도 비교·계산기 법정 수치(`calc_rule`)의 오래된 본문·연결 사업·수치 |
| `skipped` (결과 쪽) | `staging_skip` | 2차 가공에서 빼 영구 스킵한 건 — `stage='skipped'` 로 내려 다음 대기열에 나오지 않는다 |

세 가지 모두 **한 파일(`pending_refine.json`)에 담겨 같은 실행 안에서 나가고**, 반영도 `apply-refined` 한 번에
함께 처리됩니다 — 워크플로 파일(`.github/workflows/*.yml`)은 고칠 필요가 없습니다.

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
 │ ① daily-collect.yml  05:30 KST    │          │                              │
 │   마감 정리(cleanup_expired)        │          │                              │
 │   collect() 수집 + 1차 가공        │          │                              │
 │   source-refill (원문 전문 10건)   │          │                              │
 │   export-pending                  │          │                              │
 │   ├ items  (새 수집·원문 바뀜)      │          │                              │
 │   ├ guides (해설 없음·보강·후기)    │          │                              │
 │   └ curated(가이드·비교·계산기 수치) │          │                              │
 │        │                          │          │                              │
 │        ▼ 커밋                     │          │                              │
 │  pipeline/queue 브랜치             │  ──────▶ │ tools/queue/queue.sh pull    │
 │  pending_refine.json              │          │   규칙(payload.rules)대로 씀   │
 │                                   │  ◀────── │ tools/queue/queue.sh push    │
 │ ③ apply-refined.yml (dispatch)      │          │                              │
 │   건마다 DB 재확인 → 조건부 쓰기     │          └──────────────────────────────┘
 │   items → publish → programs      │
 │   guides → programs.guide(+컬럼)   │
 │   curated → curated_pages         │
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
| `INDEXNOW_KEY` | △ | 반영 뒤 Bing·네이버 즉시 색인 알림 | 코드에 든 기본 키(`DEFAULT_KEY`)를 쓴다 — **Secrets 없이도 동작한다** |

- `GITHUB_TOKEN` 은 Actions 가 자동으로 주므로 따로 만들지 않는다 (`permissions: contents: write` 로 대기열 브랜치에 커밋).
- 시크릿을 바꾸면 다음 실행부터 적용된다. 로그에는 값이 찍히지 않는다(코드가 값을 출력하지 않고, httpx 로그 레벨도 내려 두었다).

## 4. 대기열 파일

### `pipeline/queue/pending_refine.json` (Actions → 피클)

```jsonc
{
  "schema": "gov-data/refine-queue@2",     // @2 = 원문 전문(source_parts) 포함. 반영은 @1 파일도 읽는다
  "generated_at": "2026-11-20T22:30:11+00:00",
  "db": "prod",
  "counts": { "exported": 80, "updates": 2, "guides": 3, "curated": 2, "expired_skipped": 12,
              "source_chars": 212400, "source_deferred": 1,   // 이번 파일에 실은 원문 전문 글자 수 · 첨부를 다 못 받아 미룬 건수
              "pending_normalized": 2612 },   // pending_normalized 는 count=exact — 1,000 으로 잘리지 않는다
  "order": "priority — 최근 등록·수정 공고 먼저, 그 안에서 수요(정부24 조회수) 높은 것 먼저",
  "rules": { "version": "a1b2c3d4", "text": "…2차 가공 규칙 본문(DB 현재 행)…" },
  "source_how": "원문 전문은 source_parts 에 조각으로 온다 — … 1번부터 끝까지 전부 읽는다 …",   // 읽기 지침 (source_parts 가 있을 때)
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
      "priority": { "score": 0.97, "posted_at": "2026-11-23", "age_days": 1, "views": 243000 },  // 왜 이 순서인지
      "original": { "name": "…", "benefit_raw": "…", "target_raw": "…", "truncated": ["select_criteria_raw"] },
      "source_info": { "id": "gov24:15113968-…", "chars": 41200, "parts": 3, "truncated": false,
                       "files": [{ "name": "2026 시행지침.pdf", "chars": 39800, "ok": true, "full": true }] },
      "source_parts": [                    // 원문 전문 — 첨부 본문 + 8,000자로 잘린 칸의 전체. 15,000자 조각, 전부 실린다
        { "n": 1, "receipt": "3fa9c1d20b", "text": "[2026 시행지침.pdf]\n…" },
        { "n": 2, "receipt": "a07e55c2f1", "text": "…" },
        { "n": 3, "receipt": "9c1b0e77aa", "text": "…" }
      ],
      "update_of": {                       // 공개 글의 원문이 바뀐 건(없으면 새 건)
        "reason": "source",                // source | rules | full_source(원문 전문 리필 — 끝까지 읽고 다시 쓴다)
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
      "reason": "missing_guide",           // community_reviews | missing_guide | detail_missing | stale_reviews
      "reasons": ["missing_guide"],        // 한 글이 여러 이유로 걸리면 이유만 덧붙는다 (한 번만 일한다)
      "guide": { "quick": { } },           // stale_reviews·detail_missing 일 때 지금 해설(이어 쓰기). missing_guide 면 null
      "guide_hash": "9a8b…",               // ← 해설 동시성 토큰(null = 아직 해설 없음)
      "refined": { "summary": "…", "target": "…", "amount": "…", "apply_method": "…", "deadline": "…" },
      "original": { "url": "…", "contact": "…" },
      "missing_details": ["pitfalls", "year_changes"],  // detail_missing 일 때 비어 있는 상세 위젯 칸
                                        //   year_changes 는 원문에 전년 값의 근거가 있을 때만 실린다(2026-12-05)
      "site_reviews": [                    // 사이트 회원이 남긴 후기(MCP community_reviews_next 와 같은 모양) — 있으면 어느 이유로 나온 글이든 실린다
        { "title": "신청 후기", "body": "온라인 신청 후 3주 만에 입금", "outcome": "승인", "duration": "3주", "docs": "등본", "date": "2026-11-20" }
      ],
      "community_reviews": { "total": 3, "newest": "2026-11-20", "last_synced": "2026-11-02" },  // 마지막 반영일 뒤에 새 후기가 있으면 다시 올라온다
      "source_info": { }, "source_parts": [ ],   // items 와 같은 모양 — 원문에서 쓰는 칸을 고치면 결과에 receipts 를 단다
      "evidence": { }
    }
  ],
  "curated": [
    {
      "kind": "guide",                     // guide | compare | calc_rule
      "slug": "newlywed-pregnancy",
      "title": "신혼부부·임신 준비 가이드",
      "reason": "verified_old",             // verified_missing | verified_old | linked_missing | linked_closed | no_category | category_empty
      "reasons": ["verified_old"],
      "days_since": 79,
      "page_hash": "c4d5…",                 // ← 본문 동시성 토큰. 반영 전에 지금 DB 본문과 비교한다
      "page": {                            // 지금 DB 본문 — 고칠 칸만 추려 돌려준다
        "title": "…", "short": "…", "description": "…", "keywords": [],
        "payload": { "intro": "…", "steps": [], "documents": [], "faqs": [], "official": {} },
        "linked_program_slugs": ["청년-월세-지원-abc12345"],
        "category_tags": ["출산"], "source_urls": ["https://…"], "status": "published"
      },
      "linked_programs": [                 // 걸어 둔 사업이 아직 있는지·모집 중인지 (slug 로 건 것만)
        { "slug": "청년-월세-지원-abc12345", "found": true, "name": "청년 월세 지원", "status": "published", "application_end": null }
      ]
    },
    {
      "kind": "calc_rule",                 // 계산기 법정 수치 — payload 가 lib/calc-rules.ts 와 같은 모양의 수치다
      "slug": "unemployment",
      "title": "실업급여 계산기",
      "reason": "verified_old", "reasons": ["verified_old"], "days_since": 35,
      "page_hash": "e6f7…",
      "page": { "payload": { "year": 2026, "minWageHourly": 10320, "dailyUpper": 68100, "rate": 0.6, "benefitDays": [] } }
    }
  ]
}
```

- `items[].content_hash`, `guides[].guide_hash`, `curated[].page_hash` 는 **내보낸 그 순간의 버전**입니다.
  결과에 그대로 달아야 "그사이 누가 먼저 고쳤는지"를 반영 단계가 알 수 있습니다.
- **순서** — `items` 는 ① 원문이 바뀐 공개 글이 먼저(사이트에 낡은 글이 남지 않게), ② 그 안에서
  **최근 등록·수정 공고 먼저 + 수요(정부24 조회수) 높은 것 먼저**입니다(`core/priority.py`).
  예전처럼 `collected_at` 오름차순(FIFO)으로 뽑으면 몇 달 전 백로그가 하루 분량을 다 먹고 새 공고가 뒤로 밀립니다.
  MCP `staging_next` 도 같은 함수를 써서 같은 순서를 냅니다. 점수 근거는 항목의 `priority` 에 실립니다.
- **원문 전문(`source_parts`)은 1번 조각부터 끝까지 전부 읽습니다.** 첨부(공고문·시행지침)를 자르지 않고 실은 것이고,
  규칙 6-2 의 `attachment_text` 가 이것입니다. 조각마다 자격·제외·금액·일정·서류·절차·주의를 메모하고 다 읽은 뒤 합쳐서 씁니다.
  결과 항목에는 읽은 조각의 `receipt` 를 **순서대로** `receipts` 에 답니다 — 하나라도 빠지면 반영이 그 건을 거절합니다
  (`원문을 끝까지 읽지 않음`). MCP `staging_save_refined`·`guide_save` 와 같은 함수(`core/source.receipts_problem`)입니다.
- **하루 분량은 건수(`--limit`)와 전문 글자 수(`--budget-chars`, 기본 30만 자) 중 먼저 닿는 쪽**에서 끊깁니다. 긴 공고 한 건은
  예산을 넘어도 한 건으로 나갑니다. `counts.source_chars` 가 실은 글자 수, `counts.source_deferred` 는 첨부를 다 내려받지 못해
  내일로 미룬 건수입니다(내보내기 한 번에 첨부 200개·300초까지).
- 가공하지 않을 건(원문이 얇음·수요 미달·마감 임박)은 결과에서 빼면 됩니다. 그 건은 `normalized` 로 남아
  다음 실행이 다시 내보내고, 12:00 클로드 데스크톱 작업도 그대로 볼 수 있습니다.
- **다시는 보고 싶지 않은 건은 `skipped[]` 에 담아 보냅니다**(아래 `refined_ready.json`). 빼기만 하면
  다음 대기열에 또 나옵니다 — 2026-11-24 한 배치에서 80건 중 31건을 뺐는데 다음 배치에 그대로 섞여
  실효 처리량이 62%로 떨어졌습니다.
- `curated` 는 `export-pending --curated`(기본 2, 0 이면 안 냄)로 건수를 정합니다. 가이드·비교 페이지와
  계산기 수치가 섞여 나오며, 확인일(`verified_at`)이 없거나 오래된 순입니다.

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
      "receipts": ["3fa9c1d20b", "a07e55c2f1", "9c1b0e77aa"],   // source_parts 가 있던 건만 — 읽은 조각의 receipt, 순서대로 전부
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
    { "program_id": "0b0c…", "guide_hash": "9a8b…", "guide_patch": { "reviews": [ ], "reviews_checked": "2026-11-21" } },
    { "program_id": "1d2e…", "guide_hash": "7f8e…", "guide_patch": {
        "pitfalls": [{ "title": "소득 기준을 총소득으로 오해", "detail": "…" }],
        "year_changes": [{ "item": "최저임금", "before": "10,030원", "after": "10,320원", "note": "2026년 고시" }],
        "self_check_items": ["만 19~34세인가요?", "무주택인가요?"],
        "checklist_docs": ["주민등록등본 1통"]
    } }
  ],
  "skipped": [
    {
      "source": "kstartup",
      "source_id": "178…",
      "content_hash": "6f3c…",             // 대기열에서 받은 값 그대로 — 그사이 원문이 바뀌었으면 스킵하지 않는다
      "reason": "신규신청 불가 — 2015-01-31 기준 기존 수급자만"   // 사람이 읽을 이유 (선택)
    }
  ],
  "curated": [
    { "kind": "calc_rule", "slug": "unemployment", "page_hash": "e6f7…",
      "payload": { "dailyUpper": 70000 }, "verified_at": "2026-11-21" },
    { "kind": "guide", "slug": "newlywed-pregnancy", "page_hash": "c4d5…",
      "payload_patch": { "intro": "2026년 기준으로 다듬은 소개" },
      "linked_program_slugs": ["청년-월세-지원-abc12345", "신혼부부-주거자금-1234abcd"],
      "verified_at": "2026-11-21" }
  ]
}
```

- `guides[]` 는 `reason` 이 `missing_guide` 면 `guide` 전체를, `detail_missing`·`stale_reviews` 면 `guide_patch` 로
  **바꿀 칸만** 보냅니다(후기 재확인은 `reviews`·`tips`·`reviews_checked`, 보강은 `pitfalls`·`year_changes`·
  `self_check_items`·`checklist_docs`). 받은 해설은 같은 검사(`pipeline.clean_guide`)를 통과해야 하며,
  통과한 값은 `programs.guide` 와 상세 위젯 컬럼(`pitfalls`·`year_changes`·`self_check_items`·`checklist_docs`)에
  함께 들어갑니다 — MCP `guide_save` 와 같은 처리입니다.
- `curated[]` 는 `kind`·`slug`·`page_hash` 가 필수입니다. `payload_patch` 는 지금 본문(`page.payload`)에 받은 칸만
  합치고, `payload` 는 통째로 바꿉니다. `calc_rule`(계산기 법정 수치)은 `payload` 에 바뀐 수치만 담아도
  기존 값에 합쳐집니다(웹이 기본값 위에 덮어쓰는 구조라 나머지 수치를 잃지 않게). `verified_at` 을 비우면 오늘로 적습니다.
- 이미 있는 페이지(`kind`·`slug`)만 고칩니다. 새 페이지를 만드는 것은 사람 몫입니다(`curated_save`).
- `skipped[]` 는 `source`·`source_id`·`content_hash` 가 필수입니다. 반영하면 `program_staging.stage` 가
  `skipped` 로 내려가 **다음 `export-pending`·`staging_next` 에 나오지 않습니다**(025 마이그레이션 전에도
  `stage` 만 바뀌어 동작하고 사유만 기록되지 않습니다). `filtered` 와 구분됩니다 — `filtered` 는 모집 상태로
  걸러진 것이라 접수 시작일에 수집이 다시 올리고 `staging_requeue` 로 되살릴 수 있지만, `skipped` 는
  "이 원문은 가공하지 않는다"는 판단이라 **출처가 원문을 고쳐 `content_hash` 가 바뀔 때만** 다시 올라옵니다.
  이미 가공·발행한 글은 스킵할 수 없습니다(공개 글은 `cleanup_expired`·`status` 로 다룹니다).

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
4. **영구 스킵(skipped)** — `source`·`source_id`·`content_hash` 일치를 조건으로 `stage='skipped'` 로 내린다.
   이미 다른 곳이 처리했으면(`stage != normalized`) `already_handled` 로 조용히 건너뛴다. MCP `staging_skip` 과
   같은 `store.staging_skip` 을 쓴다. 스킵은 가공분을 쓴 **뒤에** 처리하므로, 같은 건이 `items` 와 `skipped` 에
   모두 있으면 가공이 이깁니다.
5. **해설(guide)** — `program_get` 으로 지금 해설을 읽어 `guide_hash` 와 비교한다. 다르면 `guide_changed` 로
   건너뛴다(덮어쓰지 않음). 같으면 `guide` 는 통째로, `guide_patch` 는 받은 칸만 합쳐 저장한다 —
   `programs.guide` 와 상세 위젯 컬럼(022)에 함께 쓰고, 022 이전 DB 면 컬럼만 빼고 저장한다
   (`detail_columns_skipped: true` 로 보고).
6. **큐레이션 페이지(curated)** — `curated_get` 으로 지금 본문을 읽어 `page_hash` 와 비교한다. 다르면
   `page_changed` 로 건너뛴다(클로드 데스크톱의 `curated_save` 가 먼저 고쳤을 수 있다). 같으면
   `payload`/`payload_patch` 를 검사(`clean_curated`)해 `curated_pages` 한 행을 고친다.

   | `kind` · `why` | 뜻 |
   |---|---|
   | `page_changed — 그사이 본문이 바뀌었다` | 다른 세션이 먼저 고쳤다. 덮어쓰지 않는다. 정상 |
   | `page_missing — 그 kind/slug 페이지가 없다` | 대기열에 없던 페이지다 — 새로 만들지 않는다(사람 몫) |
   | `page_hash 필수` | 어느 본문을 고친 것인지 알 수 없다 — 대기열에서 받은 값을 그대로 단다 |
   | `규격 오류` | `clean_curated` 검사에 걸렸다 (slug 형식·분야값·https·payload 크기 등). 결과의 이유를 보고 고친다 |

그래서 "클로드 데스크톱과 절대 충돌하지 않는다"는 조건은 **반영 직전 재확인 + 조건부 쓰기**로 만족한다.
반영 워크플로는 `concurrency: gov-data-apply` 로 자기들끼리도 겹치지 않는다.

수집(1차 가공)은 원래 `source + source_id` upsert 라 같은 목록을 두 번 받아도 행이 늘지 않는다.

## 6. 워크플로 두 개

### `.github/workflows/daily-collect.yml` — ① 수집 · ② 대기열

- 트리거: 매일 20:30 UTC(05:30 KST) · 수동 실행(출처·건수·상세 예산 지정 가능)
  - 시각은 2026-12-13 에 07:30 에서 앞당겼다 — 피클의 2차 가공(06:10)이 대기열을 집어 가기 전에 끝나야 그날 수집분이 같은 아침에 공개된다. 정시(:00)는 GitHub 예약 크론이 몇 분씩 밀리므로 30분에 맞춘다.
- 하는 일: **마감 정리**(`collect` 안에서 `cleanup_expired(dry_run=False)` 가 수집 앞에 돈다 — 클로드 데스크톱 ①의 첫 단계와 같은 순서·같은 함수) → `collect()`(증분, `recruit=open`) → `source-refill --limit 10`(원문 전문 리필 ①) → `export-pending --limit 80 --guides 3 --budget-chars 300000` → `pipeline/queue` 브랜치에 커밋
  - 마감 정리는 두 단계다. ① **소프트 딜리트** — 종료일(`application_end`)이 **KST 기준 오늘**보다 이전인 글을 `status='expired'` + `deleted_at` 으로 내린다. 웹은 `published/draft` 만 읽으므로 목록·검색·추천·비교·사이트맵에서 바로 빠지고, 상세 주소는 "마감된 지원사업" 안내로 남는다 (출처가 기간을 연장하면 `publish` 가 다시 올린다). ② **영구 삭제** — 내린 지 유예(기본 30일, `--grace-days`)가 지난 글만 `blog_posts` 와 함께 지운다. Actions 러너가 UTC 라도 판정은 KST 날짜로 해 데스크톱과 하루 어긋나지 않는다.
  - 반영은 미리보기 없이 바로 되지만(데스크톱 ①과 같다) 지우는 기준·함수가 같고 idempotent 다. 한 번에 소프트 딜리트·영구 삭제 각각 최대 1000건. `deleted_at` 컬럼(023)이 없는 DB 에선 `status` 만 바꾸고 결과에 `deleted_at_skipped` 를 남긴다 — 마이그레이션을 실행하면 된다.
  - 정리에서 오류가 나도 수집은 계속하고, 결과(`cleanup`)를 보고서·로그에 남긴다. `--no-cleanup` 으로 건너뛴다.
- **원문 전문 리필 ①(`source-refill`)** — 전문 저장본(`program_sources`)이 없는 공개 글을 조회수 높은 순으로 하루 10건(`refill` 입력)·240초까지
  채운다. 저장해 둔 서식 링크만 내려받고 **출처 API 는 부르지 않는다**(하루 한도와 무관). 남은 수는 실행 요약의 `remaining`.
  못 읽은 파일이 있는 글은 3번까지 다시 받고(`retry`), 그동안 리필 ② 에 오르지 않는다 — 3번째에도 못 읽으면 굳힌다.
  실패해도 수집·내보내기는 계속한다(`continue-on-error`). `036_program_sources.sql` 전 DB 에서는 아무것도 하지 않고 그 사실만 남긴다.
  **리필 ②(다시 쓰기)** 는 기본으로 꺼져 있다 — 레포 변수 `REFILL_REQUEUE`(또는 수동 실행 입력 `refill_requeue`)에 건수를 넣으면
  전문이 채워진 공개 글을 그만큼 재가공 대기로 되돌려 그날 `items` 에 `update_of.reason="full_source"` 로 싣는다. 하루 5건 이하로 둔다.
- `export-pending` 이 `items`·`guides`·`curated` 를 함께 낸다 — `--guides`(기본 3)와 `--curated`(기본 2)로 하루 분량을 정한다.
  워크플로는 `--guides 3` 만 넘기므로 `curated` 는 기본값 2 로 실린다. **워크플로 파일은 그대로 둔다**
  (GitHub App 에 워크플로 쓰기 권한이 없어 푸시가 거절되는 문제도 피한다).
- **하루 분량 `--limit` 기본 80** (2026-11-24 에 20 → 80). 20건 순차 실행이 5분 24초였는데, 그 시간의 대부분은
  건마다 하는 증거 수집(네이버 검색 3회 + 글 열기 10여 회, 건당 약 12.5초)이다. 지금은 증거를 건 단위로
  **4건씩 동시에** 받아(`--evidence-workers`, 기본 4) 80건이 예전 20건과 비슷한 시간에 나간다
  (가짜 DB 로 잰 값: 20건 순차 20.1초 vs 80건 동시 20.0초). 수집·의존성까지 넣어도 워크플로 40분에
  7배 넘게 여유가 있다.
- **시설 이용료 안내·원문 부실 건은 대기에서 내린다** (2026-12-13). 예전에는 뽑을 때 건너뛰기만 해서 같은 건이
  최신순 훑기 창(`--limit` × 4)의 앞자리를 날마다 다시 차지했다 — 부실 건이 12-06 207건 → 12-12 451건으로 늘며
  하루 내보내기가 80건 → 20건으로 줄었다(`pending_refine.json` 의 `counts.exported`·`thin_skipped`).
  지금은 `export-pending` 이 그 건을 **그 원문 지문(content_hash)에 대해서만** `stage='skipped'` 로 내리고
  (`skipped_reason` 에 사유) `counts.unfit_marked_skipped` 로 센다. 출처가 원문을 고치면 지문이 바뀌어 다음 수집이
  다시 `normalized` 로 올린다. 판정 규칙을 고쳐 되돌려야 하면 `staging_unskip`. 예전처럼 건너뛰기만 하려면 `--keep-unfit`.
- **마감된 건은 대기열에 싣지 않는다.** 증분 수집은 원문이 안 바뀐 건을 다시 보지 않아, 한 번 대기로 들어간 건이
  마감 뒤에도 `recruit_status=open` 으로 남는다(2026-11-24 K-Startup 12건: 11-09~11-20 마감).
  네 곳에서 같은 기준(신청 종료일 < 오늘)으로 막는다 — ⓪ 수집이 **마감된 신규 공고를 대기열에 아예 안 넣고**
  `skip_closed` 로 센다(2026-12-04 — 가공·공개되지 않을 글이 대기열 자리와 상세조회 한도를 쓰지 않게).
  이미 공개된 글이 마감됐으면 종료일만 채워 마감 정리가 내리게 한다. ① 수집의 `_expire_pending` 이
  대기(`normalized`·`pending_detail`)를 `filtered`/`closed` 로 내리고(공개 글과 달리 지우지 않는다),
  ② `export-pending` 이 그래도 남은 건을 빼고 `expired_skipped` 로 센다, ③ 반영 중에 마감된 건은
  `_insert_status` 가 `status='expired'` 로 넣는다.
  '상시'(always)와 종료일을 못 읽은 건은 건드리지 않는다. `recruit=all`(마감까지 보는 점검 모드)에서는
  예전처럼 마감된 건도 대기열에 남는다. 양쪽 파이프라인 모두 같은 함수를 쓰므로 클로드 데스크톱(collect)에서도 같이 돈다.
- `pending_normalized` 는 **count=exact** 로 센다 — 예전엔 1,000건에서 잘려 백로그가 늘어난 것을 볼 수 없었다
  (2026-11-24 에 1,000 으로 보였지만 실제는 2,600건이 넘었다).
- **순서** — `export-pending` 은 `collected_at` 오름차순(FIFO)이 아니라 **최근 등록·수정 공고 먼저 + 수요
  (정부24 조회수) 높은 것 먼저**로 뽑는다(`core/priority.py`). 2026-11-24 백로그 10,721건에서 FIFO 는 몇 달 전
  상시 사업이 하루 80건을 다 먹었다. 후보는 넓게(`limit × 4`) 훑어 그 안에서 점수를 매기고, 마감 지난 건은
  예전처럼 빼고 건수를 `expired_skipped` 로 센다. MCP `staging_next` 도 같은 함수를 쓴다.
- 상세조회 예산 `--max-details 40`: 복지로 중앙부처 하루 한도가 100회뿐이라, 05:30 실행이 다 쓰지 않고
  12:00 클로드 데스크톱 작업 몫을 남긴다. 하루 호출 수는 DB(`sync_state`)에 함께 적혀 두 작업이 같은 한도를 나눠 쓴다.
- **같은 날 두 번 수집하지 않는다** (2026-12-06). `collect` 는 증분 모드에서 `sync_state.last_success` 가
  **오늘(KST)** 인 출처를 건너뛰고 `skipped_sources` 로 보고한다. 06:14 수동 실행 뒤 예약 크론이 한 번 더 돌아
  복지로 중앙부처 하루 한도(100회)를 두 번 쓰던 일을 막으려는 것이다. `last_success` 는 UTC 로 적히므로
  날짜 비교는 KST 로 바꿔서 한다(05:30 KST = 20:30 UTC 전날). 실패만 한 출처는 `last_success` 가 없어
  그대로 다시 수집된다. 정말 한 번 더 받아야 하면 `--force`(MCP `collect(force=True)`) 로 지나간다.
  워크플로 파일은 고치지 않았다 — 가드는 코드(`pipeline.collect`) 안에 있다.
- 수집이 일부 실패해도 **이미 쌓인 대기열은 내보낸다.** 실패는 마지막 단계에서 빨간 X 로 드러난다.

### `.github/workflows/apply-refined.yml` — ③ 반영

- 트리거: ① 피클이 결과를 올린 뒤 보내는 `repository_dispatch`(`refined-ready`) · ② 수동 실행 ·
  ③ 매일 09:30 KST 안전망(dispatch 를 못 받았을 때. 대기열이 비었으면 1분 안에 끝난다)
- 워크플로 파일은 **기본 브랜치**에 있어야 돈다(저장소 규칙). 그래서 트리거를 `pipeline/queue` push 로 걸지 않고,
  `tools/queue/queue.sh push` 가 파일을 올린 뒤 dispatch 로 깨운다.
- 하는 일: 반영(items·guides·curated) → `last_apply.json`(피클이 읽는 결과) · `applied/refined_ready-<시각>.json`+`.result.json` 보관
  → `refined_ready.json` 비우기 → 커밋
- **반영분이 있으면 사이트 다시 배포** (2026-12-13). 마지막 단계가 `apply.json` 의 `counts`(`applied`·`guides_applied`·`curated_applied`·`rules_changed`)를 세어 1건이라도 있으면 `gh workflow run cloudflare-deploy.yml --ref main` 를 부른다(권한 `actions: write`). 화면 캐시는 배포 판(build id)으로 갈리고, 공개 직전에 열렸던 상세 주소는 404 로 캐시되므로(`docs/isr-cache.md`) 배포 없이는 새 글이 하루씩 늦게 보였다. 대기열이 비어 반영분이 0건인 실행은 배포를 부르지 않는다.
- 반영이 **실패하면 파일을 그대로 둔다** (다시 push 하거나 수동 실행하면 이어진다 — idempotent).
  반영하는 사이 피클이 새 파일을 올렸으면 비우지 않고 그대로 둔다(다음 실행이 처리).
  보관 파일은 최근 60쌍만 남긴다.
- **IndexNow 색인 알림** — 반영이 끝나면 이번에 공개·갱신한 지원사업 글과 그 글의 지역·총정리 허브
  (`/region/…`·`/summary/…`, 2026-12-28 추가), 가이드·비교 주소를
  `https://api.indexnow.org/indexnow` 로 보낸다(Bing·네이버·Yandex 등 참여 검색엔진이 바로 크롤링 대기열에 넣는다).
  - 코드: `mcp/gov_data/src/gov_data/indexnow.py` (파이프라인 `apply-refined` 끝에서 호출)
  - 키 파일: `web/public/<key>.txt` (내용 = 키). 지금은 `web/public/29342ce88a7f47c168c0fce94c9eadef.txt`.
  - 키를 바꾸려면 새 키로 `web/public/<key>.txt` 를 만들고 `INDEXNOW_KEY` 환경변수(또는 Secret)를 같은 값으로 넣는다.
    `INDEXNOW_KEY=""` 로 두면 알림을 건너뛴다(미리보기·시험 배포).
  - 사이트 주소는 `INDEXNOW_HOST` → `SITE_URL` → `NEXT_PUBLIC_URL` 순으로 읽는다. 없으면 `gov.mmiinngg.com`.
    `gov.mmooaa.com` 으로 옮길 때 환경변수만 바꾸면 된다(키 파일은 그대로).
  - 실패해도 반영은 성공으로 남는다 — 색인 알림은 부수 작업이고 다음 실행이 다시 보낸다.
    `--no-indexnow` 로 끌 수 있다.
- **`curated` 만 담긴 결과 파일도 반영된다** — "반영할 건이 있는지" 단계가 `items`+`guides`+`curated` 를 모두 센다(2026-11-24 고침).
  예전에는 `items`+`guides` 만 세서 `curated` 만 올린 날은 반영이 건너뛰겼다. `tools/queue/queue.sh push` 의 경고도 그에 맞춰 없앴다.
- ⚠️ **`skipped` 만 담긴 파일은 아직 반영되지 않는다.** 위 "반영할 건이 있는지" 단계가 `items`+`guides`+`curated` 만
  세기 때문이다(워크플로 파일은 GitHub App 권한 때문에 이 PR 에서 고칠 수 없다). 스킵은 보통 가공분과 함께 오므로
  실제로는 드물지만, 스킵만 보낸 날은 다음 09:30 안전망도 같은 이유로 건너뛰어 `normalized` 로 남는다.
  고치려면 `.github/workflows/apply-refined.yml` 의 그 단계를 한 줄만 바꾼다 — `github.com` 웹 편집기에서
  `len(data.get("items") or []) + len(data.get("guides") or []) + len(data.get("curated") or [])` 뒤에
  ` + len(data.get("skipped") or [])` 를 붙이면 된다.

## 7. 피클 쪽 절차 (Stage 2)

```bash
tools/queue/queue.sh pull                 # .queue/pending_refine.json
tools/queue/queue.sh status               # 건수·생성 시각

# .queue/refined_ready.json 작성 — payload.rules 를 따르고, content_hash 를 그대로 단다

tools/queue/queue.sh push                 # 올리고 반영 워크플로를 깨운다 (repository_dispatch)
tools/queue/queue.sh result               # 반영·건너뜀·오류 요약
```

- `pull`·`status`·`result` 는 파일을 **`git fetch origin pipeline/queue` + `git show`** 로 받는다.
  GitHub Contents API 가 **1MB 가 넘는 파일의 본문을 주지 않기** 때문이다(2026-12-02 `pending_refine.json` 이 1.5MB 가 되자
  `content=""`·`encoding="none"` 이 와서 0바이트 파일을 받았다). git 을 못 쓰는 자리(저장소 밖·origin 이 다른 저장소)에서는
  Git Blobs API(100MB 까지) → Contents API 순서로 물러나고, 받은 파일은 임시 파일에서 성공했을 때만 제자리로 옮긴다.
- `push` 는 파일을 `pipeline/queue` 브랜치에 올린 뒤 `repository_dispatch(refined-ready)` 를 보낸다.
  dispatch 가 실패해도 09:30 안전망 실행이 파일을 집어 가므로 결과는 유실되지 않는다(지연만 생김).
- 워크플로를 손으로 돌리려면 `tools/queue/queue.sh apply` 또는 `gh workflow run apply-refined.yml`.

가공 지침은 기존과 같습니다(`docs/refine-rules.md`·DB `refine_rules`, payload 의 `rules` 가 최신본).

- `update_of` 가 붙은 건은 **바뀐 칸만** 고치고 `previous_refined.guide`(후기·팁)를 이어 씁니다(규칙 13항).
- `evidence.reviews.candidates` 의 `text` 를 실제로 읽고, **그 사업 자체를** 직접 신청·수령한 경험만 최대 3개
  `guide.reviews` 에 넣습니다(규칙 9항, 같은 기준이 `evidence.reviews.how_to_use` 에도 있습니다).
  - `summary` 는 **원문에 있는 경험을 빼거나 보태지 않고** 담되 문장은 옮겨 적지 않고 다시 씁니다(700자까지, 길이를 맞추지 않음).
  - 말투는 **그 글쓴이의 말투**(해요체·반말·음슴체)를 따르고 한 후기 안에서 섞지 않습니다. 신청한 본인의 말로 씁니다 —
    "…다는 후기예요"·"…라고 해요" 같은 전언, 사이트·작성자 이름, 원문 주소는 넣지 않습니다(저장 전에 거절됩니다).
  - `headline` 에 그 후기 내용에서 뽑은 **제목 한 줄**(50자)을 답니다 — 후기 게시판 글의 제목입니다. 결과와 어긋나면 안 됩니다.
  - 한 후기는 한 사업에만 싣습니다. 협찬·2년 초과·공식 재게시는 이미 빠져 있습니다.
- `evidence.blog_posts`·`views` 로 규칙 8항 수요를 판단해, 못 미치는 건은 결과에서 뺍니다.
- `guides[]` 는 `reason` 별로:
  - `missing_guide` — `guide_next` 와 같은 근거(`refined`·`original`·`evidence`)로 해설을 새로 쓰고 `guide` 전체를 보낸다.
    `pitfalls`(떨어지는 이유 TOP 3)·`year_changes`·`self_check_items`(2~6)·`checklist_docs` 도 함께 채운다(규칙 6항).
  - `detail_missing` — 받은 `guide` 를 이어 쓰되 `missing_details` 에 적힌 칸만 채워 `guide_patch` 로 보낸다.
  - `stale_reviews` — `reviews_search`(evidence) 로 후기를 다시 찾아 `reviews`·`tips`·`reviews_checked` 만 고친다.
    받은 `guide` 의 다른 칸은 그대로 두려면 `guide_patch` 를 쓴다. 기준이 바뀐 해(예: 1월)에는 `year_changes` 만 고쳐 보낸다.
    **`reviews_recollect` 가 붙은 글은 옛 기준(2026-11-30 이전) 후기다** — 이 글들이 대기열 맨 앞에 온다.
    `evidence.reviews.existing`(지금 후기의 원문을 다시 연 것)을 읽고 9항대로 `summary` 를 처음부터 다시 쓰고 `headline` 을 달아
    `guide_patch` 로 `reviews`(전체)·`tips`·`reviews_checked` 를 보낸다. 원문이 사라졌거나(`existing[].error`)
    그 사업을 신청한 경험이 아니면 뺀다(규칙 9항 ⑤).
  - `community_reviews` — 사이트 게시판(community_posts)의 회원 후기가 마지막 반영일(`guide.community_reviews_checked`) 뒤에
    쌓인 글이다. `site_reviews`(회원이 남긴 결과·소요기간·막혔던 서류·본문)와 `evidence`(네이버 후기)를 **함께** 읽고
    `reviews`·`tips`·`site_tips`(회원 후기에서 확인한 점, 문장만 최대 4개)·`pitfalls`·`mistakes` 를 지금 경험으로 갱신한다.
    반영한 회원 후기 중 가장 최근 작성·수정일을 `community_reviews_checked` 에 적는다 — 그 뒤에 새 후기가 쌓이면 다시 대기열에 온다(선순환).
    클로드 데스크톱은 같은 도구 `community_reviews_next` 를 불러 같은 일을 한다.
- 어떤 이유로든 **해설을 저장하면**(`apply-refined`·`guide_save`) 그 해설의 `reviews` 가
  후기 게시판에 **후기 1건 = 글 1건**으로 자동으로 올라간다(`032_community_web_reviews.sql`).
  화면에는 **'웹 후기'** 로 표시된다 — 회원이 쓴 글처럼 꾸미지 않는다. 원문 링크·사이트 이름은 싣지 않는다.
  제목은 `headline`(없으면 본문 첫 문장), 본문은 `summary` 그대로다. 도입·마무리 문구를 붙이거나 여러 후기를 합치지 않고,
  팁(`tips`·`site_tips`)은 싣지 않는다(2026-11-30 개편 — 합쳐 쓴 글에서 말투가 섞이고 안내문이 후기에 끼었다).
  같은 원문이 이미 다른 사업의 글로 올라가 있으면 건너뛰고, 해설에서 빠진 후기의 글은 지우지 않고 숨긴다(회원 댓글이 달릴 수 있다).
- 백필(`community_summary_seed`)은 글이 없는 사업을 만들고, **옛 라벨·옛 문체로 들어간 글도 다시 쓴다** —
  반영 결과의 `community_summary_seed.updated`·`created` 로 확인한다.
- `curated[]` 는 `reasons` 대로 지금 화면·`programs`·법령 고시 값을 대조해 달라진 것만 고친다.
  - `kind: guide` · `kind: compare` — `payload_patch` 로 바꿀 칸만(문단 하나·faq 하나·연결 사업) 보낸다. 구조가 많이 바뀌면 `payload` 전체를.
  - `kind: calc_rule` — `page.payload` 의 지금 수치 중 법령·고시와 다른 칸만 `payload` 에 담는다(기존 값에 합쳐진다).
  - `linked_missing`·`linked_closed` — `linked_program_slugs` 대신 지금 공개된 사업 slug 를 `linked_program_slugs` 로 보내고
    `category_tags` 를 유지한다. 내용이 그대로면 `verified_at`(오늘)만 보낸다.
- 스케줄 예시: 05:30 Actions → 06:10 피클(가공·push) → 반영 완료. 12:00·15:00 클로드 데스크톱 작업과
  대기열을 공유하지만, 조건부 쓰기 덕분에 같은 건을 두 번 써도 나중 것이 조용히 skip 된다.

## 8. 손으로 돌려보기

```bash
# 로컬 .env 를 그대로 쓰면 (키를 이미 가진 PC) — 같은 코드가 그대로 돈다
cd mcp/gov_data
uv run gov-data-pipeline status
uv run gov-data-pipeline collect --source kstartup --dry-run
uv run gov-data-pipeline cleanup              # 마감 정리 미리보기 (내릴 글·유예 지난 글)
uv run gov-data-pipeline cleanup --apply      # 실제로 반영 (내리기 + 유예 지난 건만 영구 삭제)
uv run gov-data-pipeline export-pending --limit 3 --guides 1 --curated 1 --out /tmp/pending.json --no-evidence
uv run gov-data-pipeline apply-refined --in /tmp/pending.json --dry-run   # 규격 검사만 (아직 결과 파일이 아님)

# 워크플로를 Actions 에서 수동 실행
gh workflow run daily-collect.yml -f sources=gov24 -f limit=5 -f max_details=0
gh run watch
```

## 9. 장애 대응

| 증상 | 원인·대처 |
|---|---|
| `pull` 이 0바이트 `pending_refine.json` 을 받는다 | Contents API 는 1MB 초과 파일 본문을 주지 않는다 → 2026-12-02 부터 `git fetch`+`git show` 로 받는다(워크스페이스 클론을 최신 `queue.sh` 로 갱신) |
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
`already_handled`/`source_changed` skip, 두 번 넣어도 한 번만 반영(idempotent), `guide_hash` 불일치 skip,
해설 보강(`detail_missing`)과 상세 위젯 컬럼 동시 저장, 큐레이션 페이지(`page_hash` 불일치 skip·`calc_rule` 수치 합치기).
