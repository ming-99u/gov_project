---
name: gov-daily
description: 복지알리미 데이터 루틴. gov-data MCP로 정부지원사업을 수집(증분 또는 기간 지정, 모집중 필터)하고 gov-refine 규칙으로 2차 가공한 뒤 Supabase programs에 저장하고 결과를 보고한다. Claude Desktop 예약 작업의 매일 루틴, "오늘 데이터 수집해줘", "기간 지정해서 넣어줘", "모집중인 것만 수집" 같은 요청에 사용.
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

출처명: `bokjiro_local`(지자체복지) · `bokjiro_national`(중앙부처복지) · `gov24`(정부24) · `kstartup`(K-Startup) · `youth`(온통청년 청년정책 — 처음 넣을 때는 `since="2024-01-01"`처럼 기간 지정, 이후 매일 증분)

## 매일 루틴 (예약 작업, 매일 12시) — 사람 확인 없이 끝까지

설계 이유와 예약 프롬프트는 `docs/daily-routine.md`. **순서가 곧 우선순위다** — 시간이 모자라면 뒤 단계부터 줄인다.

| # | 단계 | 도구 | 하루 상한 |
|---|---|---|---|
| 0 | 상태 확인 | `list_sources()` · `staging_status()` | — |
| 1 | 수집 (증분) | `collect()` — `recruit="open"`. **월요일만** 추가로 `collect(source="bokjiro_national", since="2020-01-01")` (수정일이 없는 출처의 변경 감지) | — |
| 2 | 마감 정리 | `cleanup_expired(dry_run=False)` | — |
| 3 | **공개 글 갱신** | `staging_next(limit=10)` 에서 `update_of` 가 붙은 건만 → 규칙 13항대로 고쳐 `staging_save_refined` | 10건 |
| 4 | **새 글** | `staging_pick(per_source=2)` → 규칙 8항(얇은 원문 보류)·마감 여부를 보고 고른 건만 가공. 건마다 `reviews_search` → `reviews`·`tips`(12항)·`reviews_checked` | 8건 |
| 5 | 공개 | `publish()` | — |
| 6 | **후기 재확인** | `guide_next(refresh=True, limit=3)` → `reviews_search` → `guide_save` (13항 끝 문단) | 3건 |
| 7 | 해설 없는 글 | `guide_next(limit=2)` → `guide_save` (대상이 있을 때만) | 2건 |
| 8 | 보고 | 아래 형식 | — |

- 3단계에서 `updates` 가 10을 넘으면 10건만 하고 남은 수를 보고한다 (다음 날 이어서).
- 4단계는 **분야가 적은 것**(창업·주거·청년)과 **전국 단위·검색 수요가 큰 제도**를 먼저. 원문이 "조기 마감·예산 소진" 이면 가공하지 않는다.
- '곧 바뀌는 점'(11항) 이 있는 글은 `refine_notes` 의 시행일이 지났는지 본다 — 지났는데 3단계에 안 올라왔으면 보고의 '확인 필요' 에 적는다.
- 규칙은 `staging_next`/`staging_pick`/`refine_spec` 결과의 `rules` 가 최신이다 (DB). 이 문서와 다르면 `rules` 를 따른다.

## 기간 지정 대량 적재 — 단계마다 확인

1. `collect(since=…, until=…, recruit=…, dry_run=True)` 로 미리보기 → 출처별 건수·샘플·예상 상세조회 수를 보여주고 진행 여부를 묻는다
2. 승인되면 `dry_run=False` 로 실행. 지자체(`bokjiro_local`)·중앙부처는 상세조회가 건마다 1회라 `max_details`(기본 300) 를 넘는 건은 `pending_detail` 로 남는다 → 사용자에게 남은 건수를 알리고, 다음 `collect` 때 이어서 처리됨을 안내
3. 2차 가공은 사용자가 지정한 건수·출처만큼 진행 (`staging_next(source=…)`)
4. `publish(dry_run=True)` → 신규/갱신 건수 확인 후 `publish()`

## 보고 형식

```
[복지알리미 수집 YYYY-MM-DD]
출처별: 지자체 신규 N / 갱신 M · 중앙부처 … · 정부24 … · K-Startup …
2차 가공: N건 저장 / 저장 실패 K건
programs 반영: 신규 N · 갱신 M(무엇이 바뀌었는지 한 줄씩) · 마감 정리 K
후기 재확인: N건 (후기 추가 a · 팁 추가 b · 변동 없음 c)
남은 작업: pending_detail N건, 2차 가공 대기 N건
확인 필요: (refine_notes 가 있는 건 이름 + 메모)
오류: (실패한 출처와 메시지 — 다음 실행 때 자동 재시도됨)
```

## 주의

- 한 출처가 실패해도 나머지는 계속한다. 실패 출처는 sync_state 가 갱신되지 않아 다음 실행 때 다시 수집된다.
- 공공데이터포털 개발계정은 API별 일일 호출 한도가 있다. 결과의 `api_calls` 를 보고에 포함하고, 한도 오류(코드 22 등)가 나면 그 출처는 다음 날로 넘긴다.
- 인증키 값은 대화·보고에 절대 쓰지 않는다.
