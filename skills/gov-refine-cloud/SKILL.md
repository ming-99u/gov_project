---
name: gov-refine-cloud
description: 복지모아 2차 가공(리필)을 Claude Code 클라우드 세션에서 — PC 의 gov-data MCP 없이 — 수행할 때 사용. 세션에 Supabase MCP 와 저장소가 붙어 있으면 된다. "리필해줘", "출처별 5건씩 가공해줘", "해설 채워줘"를 휴대폰·웹 Claude Code 에서 요청했을 때. 공공 API 수집(collect)은 하지 않는다 — staging 에 이미 받아 둔 원문만 가공한다.
---

# gov-refine-cloud — MCP 없이 리필하기

PC 가 꺼져 있어도 되는 경로. 규칙은 Supabase `refine_rules` 에, 원문은 `program_staging` 에 있으므로
이 세션의 **Supabase MCP(`execute_sql`)** 와 **검증 CLI(`gov-data-validate`)** 만으로 2차 가공을 끝까지 한다.

## 못 하는 것
- `collect`(공공 API 수집)·정부24 상세조회 — API 키가 PC 에만 있다. 원문이 없으면 "PC 에서 collect 먼저"라고 안내.
- **첨부 내려받기** — 원문 전문은 저장본(`program_sources`)만 읽는다. 저장본이 없는 첨부 건은 넘긴다(진행 순서 3번).
- **후기(9항)는 못 한다** — 클라우드 환경은 네이버 호스트가 네트워크에서 막혀 있고, 웹 검색 도구도 blog.naver.com 의 크롤러 차단을 따른다.
  `refine_notes` 에 "후기 검색 못함(클라우드)" 로 남기고, PC 의 gov-data MCP `reviews_search` 로 나중에 채운다 (`guide_next`/`guide_save`).
  **옛 기준 후기 다시 수집(9항 ⑤)도 여기서는 못 한다** — 원문을 다시 열어야 해서 PC 나 피클 대기열(`evidence.reviews.existing`)에서 한다.
  원문을 읽지 못한 채 지금 후기 문장만 보고 고쳐 쓰지 않는다.

## 진행 순서

1. **규칙 읽기** (호출마다 새로)
   ```sql
   select version, body from refine_rules where is_current;
   ```
   `body` 전체를 읽고 1~9항을 따른다. 버전을 기억해 둔다.

2. **대상 고르기** — 사용자가 말한 범위대로. 기본은 출처별 5건, 모집중·상시만.
   ```sql
   -- 정부24: 조회수 순 / 그 외: 최근 순. filtered 도 후보 (상시 제도가 걸러져 있을 수 있다)
   select source, source_id, stage, recruit_status, normalized, raw_detail, (raw->>'조회수')::int views
   from program_staging
   where source = :source and stage in ('normalized','filtered') and recruit_status in ('open','always')
   order by views desc nulls last, item_date desc limit 5;
   ```
   후보 목록(이름·상태·조회수)을 먼저 보여 주고 확인받는다.

3. **원문 전문 읽기** — 첨부(공고문·시행지침) 본문과 8,000자를 넘는 긴 칸은 `program_sources` 에 15,000자 조각으로 저장돼 있다
   (PC 의 MCP·Actions 대기열이 읽는 것과 **같은 저장본**. 규칙 6-2 의 `attachment_text` 가 이것이다). 건마다 먼저 크기를 본다:
   ```sql
   select chars, jsonb_array_length(parts) parts, receipts, meta
   from program_sources where source = :source and source_id = :source_id;
   ```
   - 행이 있으면 조각을 **1번부터 끝까지 하나씩** 읽는다 (한 쿼리에 한 조각 — 결과가 잘리지 않게):
     ```sql
     select parts->(:n - 1)->>'text' as text, parts->(:n - 1)->>'receipt' as receipt
     from program_sources where source = :source and source_id = :source_id;
     ```
     조각마다 자격·제외·금액·일정·서류·절차·주의를 메모하고, 다 읽은 뒤 합쳐서 쓴다. 뒤 조각(별표·붙임·정정)이 앞과 다르면 뒤를 따른다.
     읽은 조각의 `receipt` 를 순서대로 모아 둔다 — 검증·저장에 쓴다. `meta` 에 `ok=false` 인 파일은 읽지 못한 것이니 그 내용을 지어내지 않는다.
   - 행이 **없는데** `normalized->'extra'->'forms'` 에 첨부가 있으면 그 건은 여기서 가공하지 않는다 — 클라우드에서는 첨부를 내려받지 못한다.
     "원문 전문 없음 — PC `staging_next` 나 Actions 수집이 채운 뒤" 로 보고에 적고 넘어간다. 첨부가 없는 건은 그대로 진행한다.
   - `program_sources` 테이블이 없다는 오류가 나면 `pipeline/sql/migrations/036_program_sources.sql` 이 아직 적용되지 않은 것이다 — 사용자에게 알린다.

4. **가공** — `normalized`(+`raw_detail`)와 위에서 읽은 전문을 근거로, 규칙대로 item 을 만든다. 출력 모양은 `staging_save_refined` 와 같다:
   `source, source_id, summary, target, amount, apply_method, deadline, category, content_html, refine_notes, guide{...}`.
   후기(9항)는 **원문 글을 실제로 열어 읽을 수 있을 때만** `guide.reviews` 에 — 형식은 PC 와 같다:
   `{summary, headline, site, url, date}`. `summary` 는 원문의 경험을 빼거나 보태지 않고 다시 쓴 글(700자까지, 그 글쓴이의 말투·1인칭),
   `headline` 은 그 후기 내용에서 뽑은 제목 한 줄(50자). 이어 쓰는 기존 `guide.reviews` 는 손대지 않고 그대로 둔다.

5. **검증** — 저장 전에 반드시. 저장소 루트에서:
   ```bash
   echo '<{"items":[...]} JSON>' | uv run --directory mcp/gov_data gov-data-validate
   ```
   전문이 있는 건은 item 에 `source_receipts`(3번 첫 쿼리의 `receipts` 그대로)와 `receipts`(읽은 조각의 receipt, 순서대로)를 함께 넣는다 —
   MCP 저장 도구와 같은 함수가 "끝까지 읽었는가"를 본다. `errors` 가 비어야 한다. 있으면 고쳐서 다시. `clean[source_id]` 가 저장할 `refined` 값이다.

6. **저장 (staging → refined)** — 검증을 통과한 `clean` 값으로. 확인표 조건이 붙어 있어 **조각을 다 읽지 않았으면 0행**이 바뀐다:
   ```sql
   update program_staging
   set refined = :clean_json::jsonb, stage = 'refined', refined_at = now()
   where source = :source and source_id = :source_id
     and coalesce((select s.receipts from program_sources s
                   where s.source = :source and s.source_id = :source_id), '[]'::jsonb) = :receipts_json::jsonb
   returning source_id;
   ```
   (`:receipts_json` 은 읽은 receipt 배열, 전문이 없는 건은 `'[]'`.) 0행이면 저장되지 않은 것이다 — 빠진 조각을 읽고 다시 한다.
   저장됐으면 리필 표시를 내린다: `update program_sources set refill = false where source = :source and source_id = :source_id and refill;`

7. **공개 (programs)** — MCP `publish` 와 같은 규칙으로 한 건씩.
   (`guide.reviews` 를 새로 넣었다면 후기 게시판 글은 여기서 만들지 않는다 — 다음 `apply-refined` 의 백필이나 PC 의
   `community_summary_seed` 가 후기 1건 = 글 1건, '웹 후기' 표시로 올린다. `community_posts` 에 직접 insert 하지 않는다.)
   - `(source, source_id)` 가 `programs` 에 **있으면** `update` (status·slug·elig_* 는 건드리지 않음, `guide` 는 있을 때만, `views` 는 `normalized.extra.views`).
     `program_staging.prev_normalized` 가 있으면 바뀐 칸(benefit_raw→amount, target_raw/criteria_raw→target, deadline_text→deadline, apply_raw→apply_method)을 `program_changes` 에 넣고 `prev_normalized` 를 NULL 로.
   - **없으면** `insert` — `status='published'`, `slug` = 이름을 `[^가-힣a-zA-Z0-9\s-]` 제거·공백→`-`·소문자 48자 + `-` + sha1(`source:source_id`) 앞 8자리.
     컬럼은 MCP `_program_row` 와 같다: name, category, target, amount, apply_method, deadline, url, content_html, registered_at, collected_at(오늘), region, district, source, source_id, summary, provider_name, managing_agency, contact, benefit_type, eligibility_text, application_start, application_end, source_updated_at, views, guide.
   - 끝나면 `program_staging.stage='published', published_at=now()`.

8. **보고** — 처리 건수, 저장한 사업 이름·주소(`/post/{slug}`), 검증에서 걸린 것, 후기를 못 찾은 건, 원문 전문이 없어 넘긴 건.

## 규칙 수정 요청을 받았을 때
새 버전 행을 넣고 이전 행을 내린다 (MCP·웹 관리 화면과 같은 방식):
```sql
update refine_rules set is_current = false where is_current;
insert into refine_rules (body, version, note, is_current, created_by)
values (:body, left(encode(sha256(convert_to(:body,'UTF8')),'hex'),8), :note, true, 'claude-code');
```
바꿀 부분(전/후)을 먼저 보여 주고 확인받는다. 저장소의 `docs/refine-rules.md` 는 참고 사본이라 같이 고쳐서 커밋하면 좋다.
