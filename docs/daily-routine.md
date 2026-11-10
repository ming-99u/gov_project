# 매일 12시 데이터 루틴 — 설계와 예약 프롬프트

Claude Desktop 예약 작업이 gov-data MCP 로 돈다. 단계별 도구·상한은 `skills/gov-daily/SKILL.md`, 가공 규칙은 DB `refine_rules`(사본 `docs/refine-rules.md`).

## 무엇을 지키려는 설계인가

1. **이미 올린 글이 틀려지지 않게** — 새 글보다 먼저다. 틀린 글 하나가 새 글 열 개보다 손해가 크다.
2. **하루 분량을 정해 품질을 지킨다** — 대기 중인 원문(140건 안팎)을 한 번에 털지 않는다. 새 글 하루 8건.
3. **후기는 한 번 찾고 끝내지 않는다** — 글마다 2주쯤에 한 번 다시 찾는다.

## 이미 올린 글을 고치는 네 가지 길

| 무엇이 바뀌나 | 어떻게 알아채나 | 처리 |
|---|---|---|
| 원문(금액·기간·대상) | `collect` 가 원문 지문(content_hash)을 비교 → 공개 글이면 재가공 대기로 되돌리고 이전 원문을 보관 | `staging_next` 가 `update_of`(바뀐 칸 + 지금 가공본)를 붙여 **맨 먼저** 준다 → 바뀐 칸만 고쳐 `publish`. 상세 페이지 '변경 이력' 에 남는다 |
| 신청 마감 | `application_end` 가 지남 | `cleanup_expired` 가 내린다 |
| 예고된 변경('곧 바뀌는 점') | `refine_notes` 의 시행일 | 시행일 뒤 원문이 바뀌면 위 첫 줄로 처리. 안 바뀌면 보고에 '확인 필요' |
| 후기 | `guide.reviews_checked`(마지막으로 찾아본 날)가 오래된 순 | `guide_next(refresh=True)` → 하루 3건, 후기·팁만 갱신 |

출처마다 변경을 알아채는 방식이 다르다 (`list_sources` 의 notes):

- **정부24** — 매번 전체를 훑어 지문을 비교한다. 매일 수집으로 충분.
- **복지로 중앙부처** — 증분 기준이 최초 등록일이라 **고쳐진 글은 매일 수집에 안 잡힌다** → 월요일마다 전체 기간으로 한 번 더.
- **복지로 지자체** — 목록에 본문이 없어 상세조회가 필요하다(하루 한도 300건). 변경 감지는 목록 지문까지만 — 본문만 바뀐 경우는 못 잡는다. 한계로 둔다.
- **K-Startup** — 접수 시작일 기준. 공고는 기간이 짧아 마감 정리가 주로 처리한다.
- **온통청년** — 아직 한 번도 수집하지 않았다. 처음 한 번은 사람이 `collect(source="youth", since="2024-01-01")` 로 넣는다.

## 하루 순서

0 상태 확인 → 1 수집 → 2 마감 정리 → 3 공개 글 갱신(≤10) → 4 새 글(≤8) → 5 공개 → 6 후기 재확인(3) → 7 해설 없는 글(≤2) → 8 보고

새 글 8건 + 후기 재확인 3건이면 후기 검색이 하루 11번쯤이다. 글이 38건일 때 후기는 13일에 한 바퀴 돈다.

## 예약 프롬프트 (Claude Desktop → 예약 작업, 매일 12:00)

```
복지알리미 매일 데이터 루틴을 gov-daily 스킬의 "매일 루틴" 순서대로 끝까지 실행해줘. 확인 질문 없이 진행하고 마지막에 보고만 해.

순서와 상한:
0. list_sources, staging_status 로 상태 확인
1. collect() 증분 수집 (recruit="open"). 오늘이 월요일이면 collect(source="bokjiro_national", since="2020-01-01") 도 실행
2. cleanup_expired(dry_run=False)
3. staging_next(limit=10) 에서 update_of 가 붙은 건(공개 글의 원문 변경)만 먼저 고쳐서 staging_save_refined — 규칙 13항, 최대 10건
4. staging_pick(per_source=2) 로 새 글 후보를 받아, 원문이 얇거나(규칙 8항) 마감·예산 소진인 건은 빼고 최대 8건 가공. 건마다 reviews_search 로 후기를 찾아 reviews·tips(규칙 12항)·reviews_checked 를 채워 staging_save_refined
5. publish()
6. guide_next(refresh=True, limit=3) 으로 받은 공개 글 3건의 후기를 reviews_search 로 다시 찾아 guide_save
7. guide_next(limit=2) 에 대상이 있으면 해설을 써서 guide_save
8. gov-daily 스킬의 보고 형식으로 보고 (갱신한 글은 무엇이 바뀌었는지 한 줄씩, 확인 필요 항목 포함)

규칙은 도구 결과의 rules(DB 최신)를 따르고, 원문에 없는 사실은 쓰지 않는다. 한 출처가 실패해도 나머지는 계속한다. 인증키 값은 보고에 쓰지 않는다.
```

## 걸기 전에 한 번 할 일

- Claude Desktop 을 다시 시작한다 — MCP 코드가 바뀌었다(`update_of`, `guide_next(refresh)`, `guide.tips`).
- `skills/gov-daily.zip` 을 Claude Desktop 스킬에 다시 올린다 (스킬 안의 매일 루틴이 바뀌었다). 안 올려도 위 프롬프트만으로 돈다.
- 첫 실행은 직접 한 번 돌려 보고(프롬프트 그대로 붙여 넣기) 보고 내용을 확인한 뒤 예약한다.
