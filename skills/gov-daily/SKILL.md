---
name: gov-daily
description: 복지모아 데이터 루틴. gov-data MCP로 정부지원사업을 수집(증분 또는 기간 지정, 모집중 필터)하고 gov-refine 규칙으로 2차 가공한 뒤 Supabase programs에 저장하고, 상세 페이지의 함정·전년 대비 바뀐 기준·자가진단 문항·서류 체크리스트(pitfalls·year_changes·self_check_items·checklist_docs)를 점검·갱신하며, 상황별 가이드·제도 비교 페이지와 계산기 법정 수치(curated_pages)의 오래된 본문·연결 사업·수치를 점검해 갱신하고 결과를 보고한다. Claude Desktop 예약 작업의 매일 루틴, "오늘 데이터 수집해줘", "기간 지정해서 넣어줘", "모집중인 것만 수집", "가이드 페이지 갱신해줘" 같은 요청에 사용.
---

# gov-daily — 수집 → 1차 가공 → 2차 가공 → 저장

gov-data MCP 도구로 진행한다. 2차 가공 규칙은 **gov-refine** 스킬을 따른다.

## 요청 해석

| 사용자 표현 | collect 인자 |
|---|---|
| (예약 루틴) / "오늘 최신 데이터" | `since` 비움 → 증분 모드 (출처별 마지막 성공 이후) |
| "2026-01-01부터 넣어줘", "10월 한 달" | `since="2026-01-01"`, 필요하면 `until=` |
| "모집중인 것만" (기본) | `recruit="open"` — 모집중 + 상시 + 기간 불명 |
| "기간이 명시된 모집중만", "마감일 있는 것만" | `recruit="dated"` |
| "접수 예정도 포함" | `recruit="open_upcoming"` |
| "마감된 것도 전부" | `recruit="all"` |
| "복지로 지자체만", "K-Startup이랑 정부24" | `source="bokjiro_local"`, `source="kstartup,gov24"` |

출처명: `bokjiro_local`(지자체복지) · `bokjiro_national`(중앙부처복지) · `gov24`(정부24) · `kstartup`(K-Startup) · `youth`(온통청년 청년정책)

`since` 없이 부르면 출처별 기준 날짜(정부24 수정일 · 복지로 지자체 최종 수정일 · 중앙부처 최초 등록일 · K-Startup 접수 시작일 · 온통청년 최초 등록일)가 **어제 이후**인 것만 온다. 처음 채울 때·전체를 다시 볼 때는 `since="2015-01-01"`.

## 예약 작업 — 셋으로 나뉜다 (사람 확인 없이 끝까지) + ②에서 가이드·비교 페이지 2건

설계 이유·프롬프트·만들 것은 `docs/daily-routine.md`. **한 글은 한 작업만 손댄다**: 새 수집은 공개 글을 고치지 않고, 공개 글은 점검만 고친다.

### ① 새 수집 (매일 12:00) — 아직 안 올린 글만

1. `list_sources()` · `staging_status()`
2. `cleanup_expired(dry_run=False)`
3. `collect()` — 증분, `recruit="open"`
4. `staging_pick(per_source=3, min_views=10000)` → 얇은 원문은 도구가 거른다(`skipped_thin`). 후보의 `demand` 가 **8항 수요 기준(정부24 조회수 1만 이상 또는 블로그 글 500건 이상)** 에 못 미치는 건, 마감 7일 안, 조기 마감은 빼고 **최대 8건** 가공. 건마다 `reviews_search` → `reviews`·`tips`(12항)·`reviews_checked`
5. `publish()`
6. 보고 — 수집이 알린 `changed_published` 는 고치지 않고 건수만 적는다 (점검이 처리)

### ② 기존 글 점검 (매일 15:00) — 이미 올린 글만

1. `staging_next(limit=10)` 에서 **`update_of` 가 붙은 건만** 규칙 13항대로 고쳐 `staging_save_refined` (최대 10건)
2. `verify_next(limit=5)` 두 번 → `changed` 가 있으면 `staging_next` 를 다시 불러 1번처럼 고친다. `source_missing`·`error`·죽은 링크는 보고에 적는다(자동으로 내리지 않는다)
3. `publish()`
4. `guide_next(refresh=True, limit=3)` → `reviews_search` → `guide_save` 에 `{id, guide_patch: {reviews, tips, reviews_checked}}` (바꿀 칸만. 못 찾았으면 `reviews_checked` 만).
   item 에 **`reviews_recollect`** 가 붙은 글(옛 기준 후기 — 맨 앞에 나온다)은 `reviews_search(name, region, urls=[지금 후기의 url])` 로 원문을 다시 열어(`existing`)
   9항대로 `summary` 를 처음부터 다시 쓰고 후기마다 `headline`(제목 한 줄)을 단다. 원문이 사라졌거나 그 사업을 신청한 경험이 아니면 뺀다.
   "후기 다시 수집해줘" 요청이면 이 단계만 `limit=10` 으로 `reviews_recollect` 가 안 나올 때까지 되풀이한다
5. `guide_next(limit=2)` 에 대상이 있으면 해설을 써서 `guide_save` — `pitfalls`(함정 TOP 3)·`year_changes`(전년 대비 바뀐 기준)·`self_check_items`(예/아니오 문항)·`checklist_docs`(서류 체크리스트)까지 규칙 6항대로 함께 채운다
6. `curated_stale(limit=5)` → **가이드·비교 페이지·계산기 법정 수치 합쳐 2건**까지. 이유(`verified_old`·`linked_missing`·`linked_closed`·`no_category`·`category_empty`)대로 지금 화면·programs·법령 고시 값을 대조해 달라진 숫자·기한·연결 사업만 고쳐 `curated_save`. 가이드·비교는 본문(payload)을 통째로, 계산기 수치(`kind="calc_rule"`)는 바뀐 칸만 보낸다 — 내용이 그대로면 `verified_at`(오늘)만 올린다
7. 월요일: `collect(source="gov24,bokjiro_national,kstartup,youth", since="2015-01-01")` (등록일·접수 시작일 기준이라 매일 수집이 못 잡는 변경을 지문으로 잡는다 → 생긴 갱신 건은 1번처럼), `audit_status()` 를 점검 현황으로 보고에
8. **매년 1월 첫 실행**에는 `guide_next(refresh=True, limit=5)` 로 받은 글의 `year_changes` 를 지금 법령·고시와 대조한다 — 작년 값이 그대로 적혀 있으면 `guide_patch` 로 `year_changes` 만 보내 고치고(같은 숫자가 `target`·`amount`·`quick`·`faq` 에도 있으면 그 글은 `staging_next` 로 다시 가공), 확인일을 갱신한다
9. 보고 — 고친 글마다 무엇이 바뀌었는지 한 줄, 고친 가이드·비교 페이지·계산기 수치와 무엇이 달라졌는지. 함정·기준 변경을 새로 채웠거나 고쳤으면 그 건수도 적는다

### ③ 리필 (세션을 여러 번) — 기준일·목표 건수

`staging_status` 로 목표에 닿았는지 본 뒤, `staging_pick(per_source=10, source=…, min_views=10000)` 을 `gov24`(조회수 순 — 대표 제도) → `bokjiro_national` → `kstartup,youth` → `bokjiro_local` 순으로 받아 **세션당 최대 12건**. 빼는 기준은 ① 과 같고(수요 미달·얇은 원문·마감 임박), 이미 공개된 글과 같은 사업도 뺀다. 특정 제도를 지정해 고르려면 `name="부모급여,아동수당"`.

**재가공**(규칙을 크게 바꿨을 때·매년 1월): `requeue_published(limit=10, dry_run=False)` → `staging_next` 의 `update_of.reason="rules"` 건을 지금 규칙으로 다시 쓰되 `guide.reviews`·`tips`·`reviews_checked` 는 이어 쓴다.

**원문 전문 리필**("전문 리필해줘" — 첨부를 끝까지 읽고 공개 글을 다시 쓴다. 두 단계, 둘 다 나눠 돈다):
1. **① 원문 채우기** — 매일 Actions 수집이 10건씩 채운다. 급하면 `source_refill(limit=10)` 을 `remaining` 이 0 이 될 때까지 되풀이(한 번에 limit 건·240초에서 멈춘다. 출처 API 는 부르지 않는다. 못 읽은 파일이 있는 글은 `retry` 에 남아 3번까지 다시 받는다 — 그래서 `remaining` 이 바로 0 이 되지 않을 수 있다. `filled` 가 0 이고 `retry` 만 남으면 그 세션은 거기서 멈춘다).
2. **② 다시 쓰기** — `requeue_published(limit=5, dry_run=False, reason="full_source")` → `staging_next` 의 `update_of.reason="full_source"` 건을 `source_parts` 끝까지 읽고 다시 쓴다(후기·팁은 이어 쓴다) → `staging_save_refined`(`receipts` 포함) → `publish()`.
   **세션당 5건 이하.** 진행 상태는 `requeue_published(reason="full_source")`(미리보기)의 `remaining`(아직 다시 쓰지 않은 글)·`source_pending`(전문을 아직 못 채운 글).

- 규칙은 `staging_next`/`staging_pick`/`refine_spec` 결과의 `rules` 가 최신이다 (DB). 이 문서와 다르면 `rules` 를 따른다.
- 세 작업을 동시에 돌리지 않는다.

### ④ 가이드·비교 페이지 + 계산기 법정 수치 (curated_pages) — ② 의 6번에서 하루 2건

웹의 `/guide`(상황별 가이드)·`/compare`(제도 비교) 본문과 `/calculator` 계산기의 **법정 수치**는 이제 Supabase `curated_pages` 에서 읽는다.
웹은 DB 를 먼저 보고, 비어 있거나 못 붙으면 `web/lib/guides.ts`·`lib/compares.ts`·`lib/calc-rules.ts` 기본값으로 돌아간다.
그래서 **DB 에 넣은 값이 있으면 그쪽이 화면에 뜬다** — 고치면 배포 없이 5분(캐시) 뒤 반영된다.

- 점검: `curated_stale()` — ① 확인일(`verified_at`)이 30일 넘은 페이지 ② 걸어 둔 사업(`linked_program_slugs`)이 사라졌거나 모두 마감된 페이지
- 갱신: `curated_save([{kind, slug, ...바꿀 칸}])` — 있는 페이지는 **보낸 칸만** 바뀐다. 본문은 `payload` 를 통째로 보낸다(일부만 고치려면 `curated_get` 으로 받은 payload 에 고칠 칸만 합쳐서)
- 연결 사업: `linked_program_slugs` 에 사업 slug 를 직접 걸면 그 사업이 먼저 나오고, 비어 있으면 `category_tags`(출산·육아·청년·주거·창업·기타복지) 분야에서 채운다. 페이지의 '지금 신청할 수 있는 지원사업' 칸은 이 값으로 programs 를 그때그때 읽는다 — 마감·모집 상태는 따로 손대지 않아도 수집 결과를 따라간다
- 시드(처음 한 번): Supabase SQL Editor 에서 `pipeline/sql/migrations/020_curated_pages.sql`(+ 계산기 수치까지 쓰려면 `021_calc_rule.sql`)을 실행한 뒤 `curated_seed(dry_run=True)` 로 건수를 보고 `curated_seed(dry_run=False)`. 시드는 `pipeline/sql/seed/curated_pages.json` 이고, 정적 데이터를 고쳤으면 `node tools/export_curated_seed.mjs` 로 다시 만든 뒤 시드한다

**계산기 법정 수치** — `kind="calc_rule"`, `slug` 는 계산기 주소 그대로다.

| slug | 계산기 | payload |
|---|---|---|
| `unemployment` | 실업급여 | 최저시급·하루 상한·지급률·하한률·피보험기간별 수급일수(`benefitDays`) |
| `parental-leave` | 육아휴직 급여 | 구간별 지급률·상한·하한(`standard`), 6+6 상한(`both`), 최대 기간 |
| `health-insurance` | 4대 보험료 | 건강보험·장기요양·고용보험·국민연금 요율, 기준소득월액 상·하한 |
| `earned-income` | 근로장려금 | 가구유형별 소득·재산 기준, 최대 지급액, 구간, 감액률 |
| `basic-pension` | 기초연금 | 기준연금액·선정기준액·공제·소득환산율·지역별 기본재산액 |
| `welfare` | 복지 자격 진단 | 가구원수별 기준 중위소득(`baseMonthlyIncome`)·8인 이상 증가분·급여별 선정기준(`benefitThresholds`)·건강보험료 역산 요율 |
| `jeonse-loan` | 전세대출 | 상품별 조건·한도·LTV, 소득·보증금 구간별 금리 |
| `severance` | 퇴직금 | 기준연도만 (세율표는 코드) |

- 법령·고시가 바뀐 것만 `curated_save([{kind: "calc_rule", slug: "unemployment", payload: {"dailyUpper": 70000}, verified_at: "오늘"}])` 처럼 **바뀐 칸만** 보낸다. 웹은 기본값 위에 보낸 칸만 덮어쓴다(모양이 틀린 칸은 무시).
- 상한이 없는 구간은 `null`. `curated_stale` 은 이 kind 에 대해 확인일만 본다.

### ⑤ 상세 페이지 인터랙티브 칸 — 함정 · 기준 변경 · 자가진단 · 서류

`/post/[slug]` 의 위젯은 `programs` 의 네 칸을 읽는다 (migration `022_detail_blocks.sql`, 규격 6항).
값은 2차 가공(`staging_save_refined`)이나 해설 보충(`guide_save`)에서 `guide` 안에 같이 보내면 저장된다 —
MCP 가 guide 에도 남기고 같은 이름 컬럼에도 나눠 넣는다. 컬럼이 없는 DB(022 이전)에서는 컬럼만 빼고 저장하고
결과에 `detail_columns_skipped: true` 를 남기므로, 그때는 보고에 "022 마이그레이션 필요" 를 적는다.

| 칸 | 채우는 때 | 화면 |
|---|---|---|
| `pitfalls` (최대 3) | 새 글·갱신 글의 해설을 쓸 때. 원문의 제외 조건·중복 불가·"신청일 현재" 요건 | 자주 막히는 함정 · 탈락 사유 TOP 3 |
| `year_changes` (최대 5) | 매년 1월, 그리고 금액·기준이 바뀐 원문을 다시 가공할 때 | 전년 대비 바뀐 기준 표 |
| `self_check_items` (2~6) | `checklist` 와 같은 조건으로 예/아니오 문항을 따로 둘 때 | 내 조건 3초 자가진단 |
| `checklist_docs` (최대 12) | `documents` 의 서류를 실제로 챙기는 단위(사본 수·순서)로 적을 때 | 서류 준비 체크리스트(진행률) |

- 비어 있으면 웹이 `guide.mistakes`·`guide.documents`·`elig_*`·원문 요약으로 대체하므로, 억지로 채우지 않는다.
- 작년 값을 모르면 `year_changes` 를 넣지 않는다 (짐작한 값은 표를 거짓말로 만든다).
- 후기 재확인 때는 건드리지 않는다 — `guide_patch` 로 `reviews`·`tips`·`reviews_checked` 만 보낸다.

## 기간 지정 대량 적재 — 단계마다 확인

1. `collect(since=…, until=…, recruit=…, dry_run=True)` 로 미리보기 → 출처별 건수·샘플·예상 상세조회 수를 보여주고 진행 여부를 묻는다
2. 승인되면 `dry_run=False` 로 실행. 지자체(`bokjiro_local`)·중앙부처는 상세조회가 건마다 1회라 `max_details`(기본 300) 를 넘는 건은 `pending_detail` 로 남는다 → 사용자에게 남은 건수를 알리고, 다음 `collect` 때 이어서 처리됨을 안내
3. 2차 가공은 사용자가 지정한 건수·출처만큼 진행 (`staging_next(source=…)`)
4. `publish(dry_run=True)` → 신규/갱신 건수 확인 후 `publish()`

## 보고 형식

```
[복지모아 수집 YYYY-MM-DD]
출처별: 지자체 신규 N / 갱신 M · 중앙부처 … · 정부24 … · K-Startup …
2차 가공: N건 저장 / 저장 실패 K건
programs 반영: 신규 N · 갱신 M(무엇이 바뀌었는지 한 줄씩) · 마감으로 내림 K(유예 지나 지운 건 L)
후기 재확인: N건 (후기 추가 a · 팁 추가 b · 변동 없음 c)
가이드·비교 점검: N건 고침 (페이지 이름 + 달라진 것) / 남은 오래된 페이지 M건
상세 위젯: 함정 N · 기준 변경 M · 자가진단 K · 서류 L건 채움 (022 미적용이면 '마이그레이션 필요')
남은 작업: pending_detail N건, 2차 가공 대기 N건
확인 필요: (refine_notes 가 있는 건 이름 + 메모)
오류: (실패한 출처와 메시지 — 다음 실행 때 자동 재시도됨)
```

## 주의

- 한 출처가 실패해도 나머지는 계속한다. 실패 출처는 sync_state 가 갱신되지 않아 다음 실행 때 다시 수집된다.
- **API 하루 한도**(개발계정): 정부24 10,000 · K-Startup 10,000 · 복지로 지자체 1,000 · **복지로 중앙부처 100** · 온통청년 미확인. 도구가 한도의 90% 에서 스스로 멈춘다 — `list_sources()` 의 `remaining_today` 로 남은 횟수를 보고, "한도 보호" 오류가 나면 그 출처는 다음 날로 넘긴다(고장 아님). 보고에 출처별 `used_today / daily_limit` 를 적는다.
- 인증키 값은 대화·보고에 절대 쓰지 않는다.
