# 복지모아 수집 MCP + 스킬 설계

Claude Desktop에서 **수집 → 1차 가공 → 2차 가공 → Supabase 저장**을 매일 예약 작업으로 돌리기 위한 설계.
기존 Python 파이프라인(`pipeline/scripts/`)을 이 구성으로 대체했다 (스크립트는 삭제, `pipeline/sql/` 의 DB 스키마만 남았다).

## 1. 전체 흐름

```
[Desktop 예약 작업 09:07] → how_to("daily") 절차 (전체 진행)
   │
   ├─ ① 수집 + ② 1차 가공          ← MCP gov-data (코드, 결정적)
   │     출처 API 호출 → 원본 저장 → 공통 스키마로 정규화 → staging 저장
   │
   ├─ ③ 2차 가공                    ← Claude가 작성 (규칙: Supabase refine_rules 현재 행)
   │     staging에서 N건씩 꺼내 읽기 좋은 형식으로 정리 → staging에 저장
   │
   └─ ④ 저장                        ← MCP gov-data
         정리 끝난 건만 programs에 upsert → 수집 상태 갱신 → 요약 보고
```

| 단계 | 담당 | 성격 | 이유 |
|---|---|---|---|
| ① 수집 | MCP | 코드 | 대량·반복 작업, 매번 같은 결과 필요 |
| ② 1차 가공 | MCP | 코드 | 필드 매핑·날짜 파싱·중복 제거·카테고리 규칙 |
| ③ 2차 가공 | Claude (스킬) | 판단·문장 | 정부 원문을 쉬운 말로 요약·구조화 |
| ④ 저장 | MCP | 코드 | programs 테이블만 다루는 좁은 도구로 안전하게 |

단계 사이에는 **staging 테이블**을 둔다. 대량 데이터가 Claude 대화를 통과하지 않고, 중간에 끊겨도 이어서 진행할 수 있다.

## 2. 구성 요소

```
gov_project/
├─ mcp/gov_data/
│   ├─ server.py              MCP 도구 정의 (MCPServer)
│   ├─ core/
│   │   ├─ adapter.py         SourceAdapter 기본 클래스 + 레지스트리
│   │   ├─ schema.py          NormalizedProgram (1차 가공 결과) / RefinedProgram (2차 가공 결과)
│   │   ├─ normalize.py       공통 정규화 (날짜, 지역, 카테고리, 중복 키, slug)
│   │   ├─ store.py           Supabase 접근 (staging, programs, sync_state)
│   │   └─ http.py            재시도·타임아웃·호출 수 기록
│   └─ sources/               ← 출처 1개 = 파일 1개
│       ├─ bokjiro_local.py   복지로 지자체복지서비스
│       ├─ bokjiro_national.py 복지로 중앙부처복지서비스
│       ├─ gov24.py           정부24 공공서비스(혜택)
│       ├─ kstartup.py        K-Startup 사업공고
│       └─ youth.py           온통청년 청년정책 (목록만, 등록일 내림차순)
├─ mcp/gov_data/src/gov_data/howto/   작업 절차 — 도구 how_to 가 준다 (2026-12-10, 예전 skills/ 의 Desktop 스킬)
│   ├─ refine.md              2차 가공 진행 절차 (규칙 본문은 DB refine_rules)
│   └─ daily.md               전체 진행 절차 (예약 작업이 실행)
├─ .claude/skills/gov-refine-cloud/SKILL.md  PC 없이 클라우드 Claude Code 에서 리필 (Supabase MCP + gov-data-validate)
└─ pipeline/sql/migrations/006_staging_sync.sql
```

## 3. 출처 어댑터 — 새 출처 추가가 쉬운 구조

모든 출처는 같은 인터페이스를 구현한다. `sources/` 폴더의 파일은 자동 등록된다.

```python
class SourceAdapter:
    name: str                    # "youth"
    label: str                   # "온통청년 청년정책"
    env_keys: list[str]          # ["YOUTH_POLICY_API_KEY"] — 없으면 비활성으로 표시
    default_category: str | None # "청년" (규칙 분류 실패 시 기본값)

    def fetch_list(self, page: int, since: date | None) -> ListPage: ...
        # 한 페이지 원본 목록. ListPage(items, has_more, stop_early)
        # since보다 오래된 항목만 남으면 stop_early=True 로 페이지 넘김 중단
    def fetch_detail(self, item: dict) -> dict | None: ...
        # 상세 API가 있으면 호출, 없으면 None
    def updated_at(self, item: dict) -> date | None: ...
        # 증분 수집 기준 날짜 (수정일 > 등록일 순)
    def to_normalized(self, item: dict, detail: dict | None) -> NormalizedProgram: ...
        # 출처 필드 → 공통 스키마 매핑 (1차 가공의 출처별 부분)
```

**온통청년** (2026-11-05 구현): `getPlcy` 목록에 모든 내용이 있어 상세조회 없음. 모집상태는 `aplyPrdSeCd`(0057001 특정기간 / 0057002 상시 / 0057003 마감) → `aplyYmd` 기간(여러 줄 가능) → `bizPrdEndYmd`(사업 종료) 순으로 판정. 지역은 `zipCd` 앞 2자리(12 = 전남광주통합특별시). 담당자 이름·조회수는 원문 저장에서 제외. 판정 테스트: `mcp/gov_data/tests/test_youth.py`.
**첫 수집은 기간 지정**으로 해야 전체를 훑는다 (`collect(source="youth", since="2024-01-01")`). 증분 모드는 마지막 성공 이후 *새로 등록된* 정책만 잡고, 기간 연장 같은 수정분은 기간 지정 재수집으로 갱신.

출처별 증분 기준(초안):

| 출처 | 목록 API | 증분 기준 | 상세 API |
|---|---|---|---|
| bokjiro_local | `LcgvWelfarelist` | `lastModYmd` | `LcgvWelfaredetailed` |
| bokjiro_national | `NationalWelfarelistV001` | 수정일 | `NationalWelfaredetailedV001` |
| gov24 | `gov24/v3/serviceList` | `수정일시` / `등록일시` | `serviceDetail`, `supportConditions` |
| kstartup | `getAnnouncementInformation01` | 공고 등록일 (모집중만) | 목록에 상세 포함 |
| youth | `go/ythip/getPlcy` | `frstRegDt` 등록일 (내림차순) | 없음 (목록에 상세 포함) |

## 4. 데이터 형식

### NormalizedProgram (1차 가공, 코드)
원문을 바꾸지 않고 **위치만 맞춘** 값.

| 필드 | 설명 |
|---|---|
| source, source_id | 출처 + 출처 내 ID (중복 판단 키) |
| name, url | 서비스·공고명, 원문 상세 링크 |
| category | 규칙 분류 (육아/출산/청년/주거/창업/기타복지) |
| region, district | 시도, 시군구 (전국이면 "전국") |
| provider_name, managing_agency, contact | 소관기관, 담당부서, 문의처 |
| target_raw, criteria_raw, benefit_raw, apply_raw | 원문 텍스트 (지원대상, 선정기준, 지원내용, 신청방법) |
| application_start, application_end, deadline_text | 신청기간 (날짜 파싱 + 원문) |
| registered_at, source_updated_at | 등록일, 수정일 |
| raw | 원본 응답 JSON (재가공용) |

### RefinedProgram (2차 가공, Claude)
사람이 읽기 좋은 형식. **원문에 없는 사실은 만들지 않는다.**

| 필드 | 작성 규칙 |
|---|---|
| summary | 한 줄 요약 (60자 이내, "누가 / 무엇을 받는지") |
| target | 지원대상 bullet 3~5개, 쉬운 말 (나이·소득·지역 조건 명확히) |
| amount | 지원 금액·내용. 숫자·단위는 원문 그대로 |
| apply_method | 신청 단계 1→2→3, 온라인 경로 포함 |
| deadline | "상시" 또는 "YYYY-MM-DD ~ YYYY-MM-DD" |
| content_html | 정해진 템플릿 (요약 / 이런 분께 / 지원 내용 / 신청 방법 / 문의 / 원문 링크) |
| category | 1차 분류가 애매하면 재분류 (허용 목록 안에서만) |
| refine_notes | 원문이 불명확해 확인이 필요한 점 (없으면 비움) |

## 5. MCP 도구 (gov-data)

| 도구 | 설명 |
|---|---|
| `list_sources()` | 출처별 활성 여부(키 유무), 마지막 성공 시점, 최근 오류 |
| `collect(source="all", since=None, until=None, dry_run=False)` | ①+② 실행. `since=None`이면 sync_state의 마지막 성공 시점 사용. 반환: 출처별 수집/신규/변경/스킵 건수 + 샘플 3건 |
| `staging_next(limit=10, source=None, include_rules=True)` | 2차 가공 대기 건을 1차 가공 결과 + `rules`(규칙 파일, 호출마다 새로 읽음)와 함께 반환 |
| `staging_save_refined(items)` | 2차 가공 결과 저장 (스키마·허용 카테고리 검증) |
| `publish(dry_run=False)` | 2차 가공 끝난 건을 programs에 upsert (source+source_id 기준), 신규/갱신 건수 반환 |
| `cleanup_expired(dry_run=True, grace_days)` | 마감 정리 — 마감된 글을 내리고(비노출), 유예 지난 건만 영구 삭제 |
| `refine_spec()` | 필수 필드·허용 카테고리 + 규칙 본문 |
| `update_refine_rules(old_str, new_str \| new_text)` | 규칙 파일 수정 (수정 전 `docs/.refine-rules-backup/` 백업) |

## 6. DB 변경 (006_staging_sync.sql 초안)

```sql
-- 005_program_sources.sql 먼저 적용 (source_id, summary 등 컬럼 + (source, source_id) 유니크)
CREATE TABLE IF NOT EXISTS program_staging (
  source        TEXT NOT NULL,
  source_id     TEXT NOT NULL,
  normalized    JSONB NOT NULL,          -- 1차 가공 결과
  refined       JSONB,                   -- 2차 가공 결과
  stage         TEXT NOT NULL DEFAULT 'normalized',  -- normalized | refined | published | error
  content_hash  TEXT NOT NULL,           -- 원문 변경 감지 (변경 없으면 재가공 생략)
  error         TEXT,
  collected_at  TIMESTAMPTZ DEFAULT NOW(),
  refined_at    TIMESTAMPTZ,
  published_at  TIMESTAMPTZ,
  PRIMARY KEY (source, source_id)
);

CREATE TABLE IF NOT EXISTS sync_state (
  source        TEXT PRIMARY KEY,
  last_success  TIMESTAMPTZ,
  last_since    DATE,
  last_error    TEXT,
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);
```

## 7. 스킬

**매일 루틴 — `howto/daily.md`** (예약 작업이 실행. 2026-12-10 스킬에서 MCP 도구 `how_to` 로 옮김)
1. `list_sources()` → 비활성·오류 출처 확인
2. `collect()` → 출처별 증분 수집
3. `staging_next(10)` → 결과의 `rules`대로 정리 → `staging_save_refined()` 반복 (대기 건이 없을 때까지, 하루 상한 N건)
4. `publish()` → `cleanup_expired(dry_run=false)`
5. 요약 보고: 출처별 신규/갱신, 실패 출처, 확인 필요(refine_notes) 목록

**2차 가공 규칙**: `docs/refine-rules.md` (4장 RefinedProgram 규칙 + 출처별 주의사항 + 좋은 예/나쁜 예). MCP가 호출마다 새로 읽으므로 수정 즉시 반영되고, 스킬 재업로드·재시작이 필요 없다. 경로는 env `GOV_REFINE_RULES_FILE`로 변경 가능. 필수 필드·카테고리 검증(`REFINED_REQUIRED`, `CATEGORIES`)은 코드에 있어 변경 시 코드 수정 + 재시작 필요.
**2차 가공 절차 — `howto/refine.md`**(`how_to("refine")`): 진행 절차와 규칙 수정 절차만 담는다.

## 8. 운영 정책

- **매일 루틴:** 사람 확인 없이 자동 저장. 실패한 출처는 sync_state를 갱신하지 않아 다음 날 재시도.
- **초기 대량 적재:** `collect(since=기간, dry_run=true)` → 건수 확인 → 실제 수집. 2차 가공은 하루 상한(예: 100건)으로 나눠 며칠에 걸쳐 진행하거나, 초기분은 1차 가공 결과로 먼저 publish 후 순차 정리 (결정 필요).
- **원문 변경 감지:** content_hash가 같으면 2차 가공을 다시 하지 않음 (Claude 사용량 절약).
- **키:** `.env` 또는 Desktop MCP 설정의 환경변수. 코드·대화·로그에 남기지 않음.
- **호출 한도:** `core/http.py`에서 출처별 일일 호출 수를 기록하고 한도 근처면 중단.

## 9. 결정 필요

- [ ] 초기 적재 기간 (예: 2026-01-01부터 / 현재 모집중인 것만)
- [ ] 초기 대량분 2차 가공 방식 (나눠서 정리 vs 1차 결과 먼저 공개)
- [ ] 2차 가공 하루 상한 건수
- [ ] 예약 시각 (기본 매일 09:07)
