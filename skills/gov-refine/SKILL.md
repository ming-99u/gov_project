---
name: gov-refine
description: 복지모아 2차 가공 규칙. gov-data MCP의 staging에 쌓인 정부지원사업(복지로·정부24·K-Startup·온통청년)을 정부 사이트 원문보다 읽기 쉬운 형식으로 정리해 staging_save_refined로 저장할 때 사용. "2차 가공", "정리해서 저장", "refine" 요청이나 gov-daily 루틴에서 호출. 이미 공개된 사업의 상세 해설(guide) 채우기("해설 채워줘", "guide 백필"), 출처별 몇 건만 골라 리필("출처별 5건씩")에도 사용. 규칙 수정 요청("가공 규칙 바꿔줘")에도 사용.
---

# gov-refine — 2차 가공

규칙 본문은 이 스킬에 없다. **gov-data MCP가 주는 `rules.text`를 그대로 따른다.**
(규칙은 Supabase `refine_rules` 현재 행이고 호출마다 새로 읽히므로, 수정하면 바로 반영된다. `docs/refine-rules.md` 는 참고 사본.)
PC 의 MCP 없이 클라우드 Claude Code 에서 리필할 때는 `gov-refine-cloud` 스킬을 쓴다.

## 진행 방법

1. `staging_next(limit=10)` 로 대기 건과 `rules`를 받는다 (필요하면 `source=` 로 출처 지정).
   - 첫 호출 결과의 `rules.text` 를 끝까지 읽고 그 규격·금지사항대로 정리한다.
   - 같은 작업 중 반복 호출은 `include_rules=False` 로 토큰을 아껴도 된다. 단, 응답의 `rules.version` 이 처음과 다르면 `refine_spec()` 으로 규칙을 다시 읽는다.
2. 각 건을 규칙대로 정리해 `staging_save_refined(items=[...])` 로 저장한다. `errors` 가 있으면 고쳐서 다시 저장.
   원문 근거가 충분하면 규칙 6항의 `guide`(상세 해설)도 함께 넣는다. 근거 없는 칸은 빼는 게 원칙.
   이미 공개된 사업의 해설 채우기 요청("해설 채워줘", "guide 백필")은 `guide_next(limit=10)` → 규칙 6항대로 작성 → `guide_save(items=[{id, guide}])`.
3. `remaining_including_these` 가 0 이 될 때까지, 또는 사용자가 정한 건수만큼 반복한다.

**원문 전문은 끝까지 읽는다** (`source_parts`): 첨부(공고문·시행지침)가 있거나 `original` 의 칸이 8,000자로 잘린(`truncated`) 건은
전문이 item 의 `source_parts` 에 15,000자 조각으로 온다 — 규칙 6-2 의 `attachment_text` 가 이것이다. `source_info` 가 크기(`chars`·`parts`)와 파일별 상태(`files`).
- 조각을 **1번부터 끝까지 전부** 읽는다. 조각마다 자격·제외·금액·일정·서류·절차·주의를 메모하고, 다 읽은 뒤 합쳐서 쓴다. 뒤 조각(별표·붙임·정정)이 앞과 다르면 뒤를 따른다.
- 응답에는 조각 본문이 합계 20,000자까지만 실린다. `text` 없이 `{n}` 만 온 조각은 `refine_source(id=source_info.id, part=n)` 으로 받는다.
- 저장할 때 읽은 조각의 `receipt` 를 **순서대로** 그 item 의 `receipts` 에 넣는다 (`staging_save_refined`·`guide_save` 같다). 하나라도 빠지면 "원문을 끝까지 읽지 않음" 으로 거절된다.
  `guide_save` 는 원문에서 쓰는 칸(steps·documents·faq·eligibility_detail 등)을 고칠 때만 본다 — 후기·팁만 고치는 `guide_patch` 는 `receipts` 없이 저장된다.
- 한 번에 받는 묶음은 건수(`limit`)와 **전문 글자 수**(`budget_chars`, 기본 30만 자) 중 먼저 닿는 쪽에서 끊긴다 — 긴 공고는 한 건만 올 수 있다. 결과의 `source_chars` 가 이번 묶음의 글자 수.
- `source_deferred` 는 첨부를 이번 호출에서 다 내려받지 못해 다음으로 미룬 건수다 — 다시 부르면 이어진다. `source_info.files` 의 `ok=false` 파일은 읽지 못한 것이니 그 내용을 지어내지 않는다.
- 원문을 통째로 옮기지 않는다. 해설 칸·길이 한도는 그대로다 — 더 정확해질 뿐 더 길어지는 게 아니다.

**출처마다 몇 건만 골라 가공** ("출처별 5건씩 리필해줘", "품질 시험용으로 몇 개만"):
`staging_pick(per_source=5)` 로 고르면(정부24 조회수 순 등) 상세조회로 원문이 보강된 items 와 rules 가 함께 온다.
먼저 `dry_run=True` 로 후보를 보여 주고, 진행하면 각 건을 규칙대로 정리해 `staging_save_refined` 로 저장한다.
원문 밖 정보 보강은 사용자가 "보강해서" 라고 요청했을 때만 규칙 7항대로 (공식 출처 URL 필수).

**걸러진 건 되살리기** ("상시 제도 되살려줘", "필터된 거 다시 넣어줘"): `staging_requeue(recruit="open", dry_run=True)` 로 건수를 보여 준 뒤,
확인받고 `dry_run=False`. **응답 원본 확인** ("정부24 상세 필드 뭐 있어?"): `staging_inspect(source, source_id)`.

**신청 후기는 기본으로 찾는다** (규칙 9항): 건마다 MCP `reviews_search(name, region)` 을 부른다 — 네이버 블로그 검색으로 글을 찾아
**본문(`candidates[].text`)까지 가져오므로** 그걸 읽고, **그 사업 자체를** 직접 신청·수령한 경험만 담은 글을 서로 다른 작성자에서 최대 3개 골라
**그 사람이 자기 일을 말하듯 1인칭으로** 다시 써서 `guide.reviews` 에 넣는다 (`site`·`title`·`url`·`date` 는 후보 값 그대로).
- `summary`: **원문에 있는 경험(순서·기간·서류·막힌 점·결과)을 빼거나 보태지 않고** 담는다. 문장은 옮겨 적지 않고 다시 쓴다. 700자까지, 길이는 원문이 정한다.
- 말투는 **그 글쓴이의 말투**(해요체·반말·음슴체)를 따른다 — 무작위로 입히지 않는다. 한 후기 안에서는 한 말투만.
- `headline`: 그 후기 내용에서 뽑은 **제목 한 줄**(50자). 후기 게시판 글의 제목이 된다. 결과와 어긋나지 않게(못 받은 사연에 "받았어요" 금지), "{사업명} 후기" 같은 틀을 돌려 쓰지 않는다.
- 한 후기에는 **원문 한 사람의 경험만** 담고(다른 글 사례를 이어 붙이지 않는다), "…의 이야기예요"·"…라고 해요" 같은 3인칭·전언,
  사이트·작성자 이름, 원문 주소는 쓰지 않는다(저장할 때 `clean_guide` 가 거절한다). 한 후기는 한 사업에만 싣는다.
- 저장하면 후기 1건이 후기 게시판 글 1건으로 올라간다(화면 표시 **'웹 후기'**, 원문 링크 없음). 따로 할 일은 없다.
- **옛 기준 후기 다시 수집**: `guide_next(refresh=True)` item 에 `reviews_recollect` 가 붙어 있으면 지금 후기를 이어 쓰지 않는다.
  `reviews_search(name, region, urls=[지금 후기의 url])` 로 원문을 다시 열어(`existing[].text`) `summary` 를 처음부터 다시 쓰고 `headline` 을 단다.
  원문이 사라졌거나(`existing[].error`) 그 사업을 신청한 경험이 아니면 뺀다. `guide_patch` 로 `reviews`·`tips`·`reviews_checked` 를 보낸다.

협찬·2년 넘은 글·공식 재게시는 도구가 `excluded` 로 미리 빼 둔다. 금액·자격은 후기에서 가져오지 않는다. 키(.env `NAVER_SEARCH_CLIENT_ID/_SECRET`)가 없어 도구가
실패하면 건너뛰고 refine_notes 에 "후기 검색 못함: 네이버 검색 API 키 없음" 으로 남긴다 (키는 네이버클라우드 NAVER API HUB 에서 받는다).
4. `publish()` 는 사용자가 요청했거나 gov-daily 루틴일 때만 실행한다.

`staging_next` 가 규칙 파일 오류(파일 없음 등)를 내면 가공하지 말고 오류 내용을 사용자에게 알린다.

## 규칙 수정 요청을 받았을 때

1. `refine_spec()` 으로 현재 규칙을 읽는다.
2. 바꿀 부분(전/후)을 사용자에게 보여주고 확인받는다.
3. `update_refine_rules(old_str=..., new_str=..., note="왜 바꿨는지")` 로 부분 수정한다 (전체를 다시 쓸 때만 `new_text`). 이전 버전은 DB 이력으로 남는다 (`refine_rules_history`).
   운영자는 사이트 `/admin/rules` 에서도 같은 규칙을 고칠 수 있다.
4. 필수 필드·허용 카테고리 변경은 MCP 코드 수정 + Desktop 재시작이 필요하다고 안내한다.
