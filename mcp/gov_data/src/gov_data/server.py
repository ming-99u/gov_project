"""gov-data MCP 서버 (stdio). Claude Desktop 에서 실행된다."""

from __future__ import annotations

import functools
import logging
from pathlib import Path

from mcp.server.mcpserver import MCPServer

# httpx/httpcore 는 요청 URL(쿼리의 serviceKey 포함)을 INFO 로 찍는다 → 키 유출 방지
for _name in ("httpx", "httpcore"):
    logging.getLogger(_name).setLevel(logging.WARNING)

from .core import config, pipeline
from .core import normalize as n
from .core import rules as r
from .core import source as full

DB = config.db_target()  # 'prod' | 'preview' — 프로세스 시작 때 고정. 도구 응답마다 db 로 표시한다.

_FLOW = (
    "복지모아 정부지원사업 수집 도구. 흐름: collect(수집+1차가공) → staging_next/staging_save_refined(2차가공) "
    "→ publish(Supabase programs 저장). 대량 원문은 Claude를 거치지 않고 staging 테이블에 저장된다. "
    "2차 가공 규칙은 staging_next 결과의 rules(Supabase refine_rules 현재 행, 호출마다 새로 읽음)를 따른다. "
    "첨부 공고문 등 원문 전문은 대기열 항목의 source_parts 에 조각으로 온다 — 끝까지 읽고(본문 없이 번호만 온 조각은 "
    "refine_source) 각 조각의 receipt 를 저장 항목의 receipts 에 순서대로 넣는다. "
    "웹의 상황별 가이드(/guide)·제도 비교(/compare) 본문과 계산기 법정 수치(/calculator, kind='calc_rule')는 "
    "curated_pages 에 있고, curated_list·curated_stale 로 점검하고 curated_save 로 고친다(처음 채울 때만 curated_seed). "
    "**작업 절차는 how_to 가 준다(따로 올리는 스킬은 없다) — 시작하기 전에 먼저 읽는다**: "
    "2차 가공·해설 채우기·후기 쓰기·출처별 리필·규칙 수정은 how_to('refine'), "
    "매일 루틴(수집→가공→저장→보고)·기존 글 점검·리필·전문 리필·기간 지정 적재·가이드/계산기 점검은 how_to('daily'). "
)
_DB_NOTE = {
    "prod": (
        "이 서버(gov-data)는 **운영 DB** 에 쓴다 — 기본 대상. "
        "사용자가 '프리뷰에' 라고 명시하면 이 서버가 아니라 gov-data-preview 서버의 도구를 쓴다."
    ),
    "preview": (
        "이 서버(gov-data-preview)는 **프리뷰 DB** 에만 쓴다. "
        "사용자가 '프리뷰에' 라고 명시한 요청에만 쓰고, 한 작업 안에서 gov-data(운영) 도구와 섞지 않는다."
    ),
}

mcp = MCPServer("gov-data" if DB == "prod" else "gov-data-preview", instructions=_FLOW + _DB_NOTE[DB])


_HOWTO = Path(__file__).parent / "howto"  # 작업 절차 — 예전 Desktop 스킬(gov-refine·gov-daily) 본문


def _how_to(topic: str) -> str:
    return (_HOWTO / f"{topic}.md").read_text(encoding="utf-8")


def tool(fn):
    """mcp.tool() + dict 응답 맨 앞에 db('prod'|'preview') 를 붙인다 — 결과만 봐도 어느 DB 인지 보이게."""

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        out = fn(*args, **kwargs)
        if isinstance(out, dict) and "db" not in out:
            return {"db": DB, **out}
        return out

    return mcp.tool()(wrapper)


@tool
def list_sources() -> list[dict]:
    """출처 목록과 상태(활성 여부, 필요한 키, 마지막 성공 시점, 최근 오류, 출처별 주의사항)."""
    return pipeline.list_sources()


@tool
def collect(
    source: str = "all",
    since: str | None = None,
    until: str | None = None,
    recruit: str = "open",
    dry_run: bool = False,
    max_details: int = 300,
    force: bool = False,
) -> dict:
    """① 수집 + ② 1차 가공 → staging 저장.

    source: "all" 또는 출처명(쉼표로 여러 개). 예: "bokjiro_local,kstartup"
    since/until: 등록·수정일 기준 기간 (YYYY-MM-DD).
      - since 를 비우면 '증분 모드': 출처별 마지막 성공 시점(하루 여유) 이후만 수집 — 매일 루틴용
      - since 를 주면 '기간 모드': 초기 대량 적재용. until 을 주면 sync_state 는 갱신하지 않음
    recruit: 모집 상태 필터
      - "open"(기본): 지금 신청 가능한 것 (모집중 + 상시 + 기간 불명)
      - "dated": 신청기간이 명시된 모집중만
      - "open_upcoming": open + 접수 예정
      - "all": 마감 포함 전부
    dry_run: True 면 저장하지 않고 건수·샘플만 (대량 적재 전 미리보기 권장)
    max_details: 이번 실행에서 상세조회 API 호출 상한 (공공데이터포털 개발계정 일일 한도 보호).
      남은 건은 pending_detail 로 남고 다음 collect 때 이어서 처리된다.
    force: True 면 오늘(KST) 이미 정상 수집한 출처도 다시 받는다. 기본(False)은 그 출처를 건너뛴다 —
      같은 날 수동 실행과 예약 실행이 갈며 일일 호출 한도를 두 번 쓰던 일을 막는다(2026-12-06).
      건너뛴 출처는 결과의 skipped_sources 에 나온다.
    """
    return pipeline.collect(source, since, until, recruit, dry_run, max_details, force=force)


@tool
def how_to(topic: str = "refine") -> dict:
    """작업 절차 안내 — 그 작업을 시작하기 전에 먼저 읽는다 (호출마다 파일에서 새로 읽는다. 따로 올리는 스킬은 없다).
    topic="refine": 2차 가공·해설(guide) 채우기·신청 후기 쓰는 법·출처별 몇 건 리필·걸러진 건 되살리기·규칙 수정.
    topic="daily": 매일 루틴 ① 새 수집 ② 기존 글 점검 ③ 리필·전문 리필 ④ 가이드·비교·계산기 수치 ⑤ 상세 위젯,
    요청 해석(collect 인자), 기간 지정 대량 적재, 보고 형식, API 하루 한도."""
    topics = sorted(p.stem for p in _HOWTO.glob("*.md"))
    if topic not in topics:
        return {"error": f"topic 은 {topics} 중 하나여야 한다", "topics": topics}
    return {"topic": topic, "text": _how_to(topic)}


@tool
def staging_status() -> dict:
    """staging 테이블의 출처별·단계별 건수 (pending_detail / normalized / filtered / skipped / refined / published)."""
    return pipeline.staging_status()


@tool
def staging_next(
    limit: int = 10,
    source: str | None = None,
    recruit: str = "all",
    include_rules: bool = True,
    budget_chars: int = pipeline.BUDGET_CHARS,
) -> dict:
    """③ 2차 가공 대기(normalized) 건을 1차 가공 결과와 함께 최대 30건 반환.
    **원문 전문** — 첨부 본문 전체(와 8,000자로 잘린 원문 칸 전체)가 item.source_parts 에 조각으로 온다(item.source_info 에 크기·파일).
    결과의 source_how 대로 1번부터 끝까지 읽는다. 응답에는 앞쪽 조각만 본문이 실리고, {n} 만 온 조각은
    refine_source(source_info.id, n) 으로 받는다. 읽은 조각의 receipt 를 순서대로 저장 항목의 receipts 에 넣는다.
    한 번에 나오는 묶음은 건수(limit)와 원문 글자 수(budget_chars, 기본 30만 자)로 끊긴다 — 긴 공고는 한 건씩 나온다.
    공개 중인 글의 원문이 바뀐 건이 먼저 나온다 — item.update_of 에 바뀐 칸(changes)과 지금 사이트에 실린 가공본(previous_refined).
    바뀐 부분만 고치고 guide(후기·팁)는 이어 쓴다. 결과의 updates 가 그런 건의 수.
    순서: 최근 등록·수정 공고 먼저, 그 안에서 수요(정부24 조회수) 높은 것 먼저 — Actions export-pending 과 같다.
    결과의 rules.text(2차 가공 규칙, 호출마다 새로 읽음)와 how_to(진행 절차 — how_to('refine') 와 같다)를 따라 정리한 뒤 staging_save_refined 로 저장.
    규칙상 가공하지 않을 건은 staging_skip 으로 영구 스킵한다(빼기만 하면 다음 호출에 또 나온다).
    include_rules: 같은 작업 중 반복 호출할 때 False 로 주면 rules 본문과 how_to 를 생략(rules.version 만 반환)해 토큰을 아낀다."""
    result = pipeline.staging_next(limit, source, recruit, budget_chars, pipeline.INLINE_CHARS)
    rules = r.load_rules()
    if not include_rules:
        rules = {k: v for k, v in rules.items() if k != "text"}
    else:
        result["how_to"] = _how_to("refine")
    result["rules"] = rules
    return result


@tool
def staging_pick(
    per_source: int = 5,
    source: str | None = None,
    dry_run: bool = False,
    include_rules: bool = True,
    name: str | None = None,
    min_views: int = 0,
    skip_thin: bool = True,
) -> dict:
    """새 글 후보 고르기 — 출처마다 per_source 건(기본 5, 최대 10)을 골라 상세로 원문을 보강하고 2차 가공 대상으로 만든다.
    고르는 순서 — 정부24: 모집중·상시 중 조회수 순 / 복지로: 최근 수정 순(지자체는 다른 시도 먼저) /
    K-Startup: 마감이 넉넉한 순 / 온통청년: 최근 순.
    **선별** — skip_thin(기본 켬): 원문이 얇은 건(대상·지원 내용·신청 방법 중 둘 이상이 한 문장 이하)은 고르지 않고 skipped_thin 에 적는다.
    min_views: 정부24 조회수가 이보다 적은 건은 건너뛴다. name: 이름에 이 말이 든 건만 (쉼표로 여러 개 — 대표 제도를 지정해 고를 때).
    name 을 주면 정부24 의 '기간 불명' 건도 고른다(기초연금·구직급여처럼 기한이 문장인 상시 제도) — 그런 건은 recruit_status 가 unknown 으로 오니
    deadline_text 를 읽고, 접수가 끝난 건은 가공하지 않는다.
    고른 건마다 demand {views(정부24 조회수), blog_posts(네이버 블로그에 사업명으로 걸리는 글 수)} 가 붙는다 —
    규칙 8항의 수요 기준에 못 미치면 가공하지 않는다.
    dry_run=True 면 API 호출·저장 없이 고를 후보만 보여 준다. source 로 출처를 좁힐 수 있다(쉼표로 여러 개)."""
    result = pipeline.staging_pick(per_source, source, dry_run, name, min_views, skip_thin)
    if not dry_run:
        rules = r.load_rules()
        result["rules"] = rules if include_rules else {k: v for k, v in rules.items() if k != "text"}
        if include_rules:
            result["how_to"] = _how_to("refine")
    return result


@tool
def staging_save_refined(items: list[dict]) -> dict:
    """③ 2차 가공 결과 저장. 각 item 필수: source, source_id, summary, target, amount, apply_method, deadline, content_html.
    대기열에서 source_parts 가 온 건은 **receipts**(읽은 조각의 receipt 를 1번부터 순서대로)도 필수 —
    조각을 하나라도 안 읽었으면 "원문을 끝까지 읽지 않음" 으로 거절된다.
    선택: category(육아/출산/청년/주거/창업/기타복지), refine_notes(원문이 불명확해 확인 필요한 점),
    guide(상세 해설 — quick·checklist·documents·mistakes·compare·faq·examples·sources, 규칙 6·7항. 원문에 근거가 있는 칸만.
    reviews 는 실제로 읽은 후기의 경험을 신청자 본인 말로 1~2문장 (출처·"요약" 표현 없이, 규칙 9항),
    eligibility(자격 요건 — 맞춤 혜택(/me) 판정에 쓰는 구조화 값, 규칙 10항. 원문에 근거가 있는 칸만)."""
    return pipeline.staging_save_refined(items)


@tool
def publish(source: str | None = None, limit: int = 500, dry_run: bool = False) -> dict:
    """④ 2차 가공 완료(refined) 건을 Supabase programs 에 저장. (source, source_id) 기준으로 신규는 insert(status=published, 바로 웹 공개), 기존은 내용만 갱신.
    마감 정리가 내려 둔 글(status='expired')의 원문이 다시 열렸으면 status='published' 로 되돌린다 (counts.restored)."""
    return pipeline.publish(source, limit, dry_run)


@tool
def cleanup_expired(dry_run: bool = True, grace_days: int | None = None) -> dict:
    """마감 정리 — 신청 종료일(application_end)이 지난 글을 **지우지 않고 내린다**(status='expired', 웹 비노출).

    2026-12-03 부터 영구 삭제는 하지 않는다(PURGE_ENABLED=False) — 마감 글도 상세 주소·해설·서식을 계속 보여 준다.
    grace_days 를 직접 주면 그 실행만 예전처럼 유예를 넘긴 글을 지운다.
    기본은 미리보기(dry_run=True) — 결과의 expired(내릴 건수)를 보고 dry_run=False 로 실행한다.
    deleted_at_skipped=true 면 023 마이그레이션 전 DB 라 status 만 바뀌었다 (마이그레이션 실행 필요)."""
    return pipeline.cleanup_expired(dry_run, grace_days=grace_days)


@tool
def refine_spec() -> dict:
    """2차 가공 규격: 규칙 본문(DB refine_rules 현재 행, 호출마다 새로 읽음) + 코드에서 검증하는 필수 필드·허용 카테고리."""
    return {
        "required": list(pipeline.REFINED_REQUIRED),
        "optional": ["category", "refine_notes", "guide", "eligibility"],
        "guide": {
            "quick": "{who, amount, when, where} 중 3개 이상, 각 200자",
            "checklist": "질문형 문자열 최대 8개, 각 150자",
            "checklist_mode": 'checklist 의 관계 — "all"(모두 해당, 기본) | "any"(이 중 하나). 서로 다른 대상을 나열한 사업은 any',
            "documents": "문자열 최대 10개, 각 120자",
            "mistakes": "문자열 최대 5개, 각 250자",
            "compare": "[{name ≤60, diff ≤300, slug?}] 최대 4개",
            "faq": "[{q ≤120, a ≤600}] 최대 10개",
            "examples": "[{case ≤150, eligible: true/false, reason ≤200}] 최대 4개 — 원문 조건 적용 결과만",
            "sources": "[{label ≤60, url}] 최대 6개 — https 공공기관(go.kr·or.kr) 주소만, 원문 밖 사실을 보강할 때",
            "reviews": (
                "[{summary ≤700, headline ≤50, site ≤30, url, date YYYY-MM, title? ≤80}] 최대 3개 — 경험 정보만(규칙 9항). "
                "summary 는 원문에 있는 경험을 빼거나 보태지 않고 담되 문장은 다시 쓴다. 신청한 본인의 말로, "
                "말투는 그 글쓴이의 말투(해요체·반말·음슴체)를 따르고 한 후기 안에서 섞지 않는다. "
                "headline 은 그 후기 내용에서 뽑은 제목 한 줄 — 후기 게시판 글의 제목이 된다. "
                "사이트·작성자 이름·주소·'…다는 후기예요' 같은 전언은 넣지 않는다. 한 후기는 한 사업에만"
            ),
            "tips": "[{text ≤200, url}] 최대 5개 — 후기에서 확인한 실무 정보(규칙 12항). url 은 guide.reviews 에 실린 후기 주소만. '…했다고 해요' 전언 대신 신청자가 직접 해 본 것처럼 '…하면 돼요' 말투로",
            "reviews_checked": "후기를 마지막으로 찾아본 날 YYYY-MM-DD — 후기가 없어도 적는다",
            "site_tips": "[{text ≤200}] 최대 4개 — **사이트 회원 후기**에서 확인한 실전 팁(출처 주소 없음). 회원 후기는 community_reviews_next 로 받는다",
            "community_reviews_checked": "사이트 회원 후기를 마지막으로 반영한 기준일 YYYY-MM-DD — 반영한 후기 중 가장 최근 작성·수정일",
            # 상세 페이지 인터랙티브 칸 — 저장하면 programs 컬럼(pitfalls·year_changes·self_check_items·
            # checklist_docs)에도 함께 들어간다. 022 이전 DB 에서도 guide 안에는 남는다
            "pitfalls": "[{title ≤80, detail ≤220}] 최대 3개 — 탈락·반려 사유 TOP 3",
            "year_changes": "[{item ≤40, before ≤80, after ≤80, note? ≤200}] 최대 5개 — 무엇이 어떻게 바뀌었는지(before·after·note) 하나는 필수",
            "self_check_items": "[{question ≤150, hint? ≤120}] 최대 6개 — 예/아니오로 답하는 자가진단 문항",
            "checklist_docs": "문자열(서류 이름) 최대 12개, 각 120자 — 원문에 적힌 서류만",
        },
        "community_reviews": (
            "사이트 회원 후기·꿀팁(community_posts, category=review, 공개)이 쌓인 글은 community_reviews_next 가 "
            "site_reviews 와 함께 준다. 네이버 후기(evidence)와 함께 읽고 후기(reviews)·팁(tips·site_tips)·함정(pitfalls)을 "
            "지금 경험으로 갱신한 뒤 community_reviews_checked 에 반영한 후기의 가장 최근 날짜를 적는다 "
            "(그 날짜 뒤에 새 후기가 쌓이면 다시 대기열에 온다 — 선순환)"
        ),
        "community_summary": (
            "guide_save 로 해설을 저장하면 그 해설의 웹 후기(guide.reviews)가 후기 게시판에 **후기 1건 = 글 1건**으로 자동 올라간다"
            "(source_type='web_summary', 화면 표시 '웹 후기'). 제목은 headline, 본문은 summary 그대로다 — "
            "도입·마무리 문구를 붙이거나 여러 후기를 한 글로 합치지 않고, 팁(tips·site_tips)과 원문 링크는 싣지 않는다. "
            "같은 원문이 이미 다른 사업의 글로 실려 있으면 건너뛴다. 글이 없거나 옛 기준이면 community_summary_seed 로 맞춘다."
        ),
        "detail_blocks": {
            "keys": list(pipeline.DETAIL_KEYS),
            "max": dict(pipeline.DETAIL_LIMITS),
        },
        "eligibility": {
            "income_max / income_min": "기준 중위소득 대비 % (예: 140). 소득 무관이면 비운다",
            "age_min / age_max": "만 나이 0~120",
            "household_min / household_max": "가구원 수 1~15",
            "regions": f"거주 시도 약칭 배열 — {list(pipeline.ELIG_SIDO)}. 전국이면 비운다",
            "requires": f"모두 충족해야 하는 조건 — {list(pipeline.ELIG_CONDITIONS)}",
            "excludes": "하나라도 해당하면 대상 제외 — requires 와 같은 키",
            "confidence": "high/medium/low — 칸을 하나라도 채웠으면 필수",
            "basis": "판단 근거가 된 원문 조각 ≤300자, 사용자에게 그대로 보인다 — 칸을 채웠으면 필수",
        },
        "categories": list(n.CATEGORIES),
        "skip": (
            "규칙으로 뺄 건(수요 미달·원문 부실·신규신청 불가)은 staging_skip([{source, source_id, reason}]) — "
            "빼기만 하면 다음 호출·다음 대기열에 또 나온다. 원문이 바뀌면 스킵은 풀린다."
        ),
        "source": {
            "how": pipeline.SOURCE_HOW,
            "part_chars": full.PART_CHARS,
            "budget_chars": pipeline.BUDGET_CHARS,
            "inline_chars": pipeline.INLINE_CHARS,
            "receipts": (
                "staging_save_refined 항목에는 항상, guide_save 항목에는 후기·팁·함정·실수(reviews·tips·site_tips·pitfalls·mistakes·"
                "확인일) 밖의 칸을 고칠 때 — 저장본의 모든 조각 receipt 를 순서대로. 조각이 없는 글은 필요 없다"
            ),
        },
        "rules": r.load_rules(),
    }


@tool
def refine_source(id: str, part: int) -> dict:  # noqa: A002 — 자매 저장소와 같은 인자 이름
    """원문 전문의 조각 하나 — {id, n, of, receipt, text}. 대기열 응답에 본문 없이 {n} 만 온 조각을 받는다.
    id 는 대기열 항목의 source_info.id("출처:원문ID"), part 는 조각 번호(1부터 source_info.parts 까지).
    받은 receipt 를 조각 순서대로 모아 저장 항목(staging_save_refined·guide_save)의 receipts 에 넣는다."""
    return pipeline.source_part(id, part)


@tool
def source_refill(limit: int = 10, budget: float = 240.0, dry_run: bool = False) -> dict:
    """리필 ① 원문 채우기 — 전문 저장본이 없는 공개 글의 첨부를 내려받아 자르지 않고 저장한다(조회수 높은 글부터).
    한 번 실행은 limit 건(최대 100)·budget 초만큼만 하고 멈춘다. 결과의 remaining(남은 글)이 0 이 될 때까지 나눠 돌린다 —
    매일 Actions ① 수집이 10건씩 돌리므로 급하지 않으면 부를 필요가 없다. 출처 API 는 부르지 않는다(하루 한도와 무관).
    본문이 채워진 글은 리필 ②(requeue_published(reason="full_source"))의 대상이 된다 — refill_pending 이 그 수.
    못 읽은 파일(스캔본·용량 초과·내려받기 실패)이 있는 글은 3번까지 다시 받는다 — 그동안 retry 에 남고 리필 ② 에 오르지 않는다.
    3번째에도 못 읽으면 못 읽는 파일로 굳히고(failed) 읽힌 부분만으로 리필 ② 대상이 된다."""
    return pipeline.source_refill(limit, budget, dry_run)


@tool
def staging_requeue(source: str | None = None, recruit: str = "open", limit: int = 100, dry_run: bool = True) -> dict:
    """filtered 로 걸러진 건을 2차 가공 대기로 되돌린다 (예: 모집중만 수집했을 때 빠진 상시 제도).
    영구 스킵(skipped)한 건은 여기서 살아나지 않는다 — 그건 staging_unskip 으로 푼다.
    recruit: open(모집중·상시·기간불명, 기본) | dated | open_upcoming | all. 기본 미리보기(dry_run=True) → 확인 후 False 로 실행.
    정부24는 조회수 높은 순으로 limit 만큼."""
    return pipeline.staging_requeue(source, recruit, limit, dry_run)


@tool
def reviews_search(name: str, region: str | None = None, limit: int = 5, urls: list[str] | None = None) -> dict:
    """신청 후기 후보 (규칙 9항) — 네이버 블로그 검색으로 "{사업명} 후기" 글을 찾아 **실제로 열어 본문을 가져온다.**

    name: 사업명 (2차 가공 중인 건의 이름). region: 지자체 사업이면 시·군·구 이름 (검색어에 붙인다).
    urls: 지금 해설에 실려 있는 후기의 원문 주소(최대 3개) — 그 글을 다시 열어 existing[].text 로 준다(후기 재수집용).
    돌려주는 candidates[].text 를 읽고, **이 사업 자체를** 직접 신청·수령한 경험만 담은 글을 서로 다른 작성자에서 최대 3개 고른다.
    summary 는 원문에 있는 경험(순서·기간·서류·막힌 점·결과)을 빼거나 보태지 않고 담되 문장은 옮겨 적지 않고 다시 쓴다(700자까지).
    말투는 그 글쓴이의 말투(해요체·반말·음슴체)를 따르고, 신청한 본인의 말로 쓴다 — "…다는 후기예요" 같은 전언,
    사이트·작성자 이름·주소는 넣지 않는다. headline 에 그 후기 내용에서 뽑은 제목 한 줄을 단다(후기 게시판 글 제목).
    협찬·2년 넘은 글·공식 사이트 재게시는 excluded 에 사유와 함께 빠져 있다. 결과의 how_to_use 에 같은 기준이 있다.
    키: .env 의 NAVER_SEARCH_CLIENT_ID / NAVER_SEARCH_CLIENT_SECRET — NAVER API HUB(네이버클라우드 콘솔) Application 의 Client ID / Secret.
    """
    from .core import reviews

    return reviews.reviews_search(name, region, limit, urls=urls)


@tool
def staging_skip(items: list[dict], reason: str | None = None, dry_run: bool = False) -> dict:
    """2차 가공에서 뺀 건을 **영구 스킵** — 다음 staging_next·export-pending 에 다시 나오지 않는다.

    items: [{source, source_id, content_hash?, name?, reason?}] — content_hash 를 비우면 지금 DB 값을 쓴다.
    2차 가공 규칙(8항 수요 기준·7항 원문 근거·신규신청 불가)으로 뺄 근거가 있는 건에만 쓴다 — 영구 스킵은 되돌리기 어렵다.
    reason 에 왜 뺐는지 한 줄(예: "블로그 500건 미만 · 원문 양식": 건별 reason 이 있으면 그쪽이 우선).
    지금 normalized 인 건만 스킵된다 — 이미 가공·발행한 글은 스킵 대신 공개 글 관리(cleanup_expired·status)로 다룬다.
    원문이 바뀌면 다음 수집이 다시 normalized 로 올리므로, 스킵은 '그 원문에 대한 판단' 이다.
    되돌리려면 staging_unskip. 결과: skipped(건수) · already(이미 스킵됐거나 원문이 바뀜) · errors.
    """
    return pipeline.staging_skip_items(items, reason, dry_run)


@tool
def staging_unskip(source: str, source_id: str | None = None, limit: int = 100, dry_run: bool = True) -> dict:
    """영구 스킵을 풀어 2차 가공 대기(normalized)로 되돌린다 — 기본은 미리보기(dry_run=True).
    source_id 를 주면 그 한 건, 비우면 그 출처의 스킵된 건을 limit 만큼. 규칙이 바뀌거나 잘못 스킵했을 때 쓴다.
    """
    return pipeline.staging_unskip(source, source_id, limit, dry_run)


@tool
def staging_inspect(source: str, source_id: str) -> dict:
    """한 건의 저장 상태와 출처 응답 원본(raw·raw_detail)의 키·값 앞부분. 상세 API 필드 이름을 실제 응답으로 확인할 때 쓴다."""
    return pipeline.staging_inspect(source, source_id)


@tool
def community_summary_seed(limit: int = 20, dry_run: bool = True) -> dict:
    """해설의 웹 후기로 **후기 게시판 글을 맞춘다** — 없는 글은 만들고, 옛 기준으로 들어간 글은 다시 쓴다 (기본은 미리보기).

    해설에 적어 둔 웹 후기(guide.reviews)를 **후기 1건 = 글 1건**으로 올린다 — 제목은 headline(없으면 본문 첫 문장),
    본문은 summary 그대로. 도입·마무리 문구를 붙이거나 여러 후기를 합치지 않고, 팁과 원문 링크는 싣지 않는다.
    화면에는 '웹 후기' 로 표시된다(회원이 쓴 글로 꾸미지 않는다).
    같은 원문이 이미 다른 사업의 글로 실려 있으면 건너뛰고(duplicate), 해설에서 빠진 후기의 글은 지우지 않고 숨긴다(hidden).
    옛 기준(사업별 1건으로 합쳐 쓴 글)도 update 로 잡혀 후기별 글로 바뀐다 — 결과의 created·updated·hidden 으로 확인한다.
    limit 은 손댈 사업 수. 미리보기로 무엇이 올라갈지 확인한 뒤 dry_run=False 로 실행한다.
    032_community_web_reviews.sql 을 아직 실행하지 않은 DB 에서는 error 로 알리고 아무것도 쓰지 않는다."""
    return pipeline.community_summary_seed(limit, dry_run)


@tool
def guide_next(
    limit: int = 10, category: str | None = None, refresh: bool = False, budget_chars: int = pipeline.BUDGET_CHARS
) -> dict:
    """이미 공개된 사업 중 상세 해설(guide)이 없는 것을 최대 20건, 해설 근거(2차 가공 필드 + 원문)와 함께 반환.
    규칙 6항(docs/refine-rules.md)대로 해설을 쓴 뒤 guide_save 로 저장. category 로 분야를 좁힐 수 있다.
    원문 전문은 items[].source_parts 에 조각으로 온다 — staging_next 와 같다(끝까지 읽고 receipts 를 guide_save 항목에 넣는다).
    묶음은 원문 글자 수(budget_chars)로도 끊긴다. refresh=True 는 원문을 읽는 일이 아니라 조각 번호만 온다.
    refresh=True: 후기를 찾아본 지 가장 오래된 공개 글을 지금 해설(guide)과 함께 반환 — 매일 루틴의 '후기 재확인' 용.
    reviews_search 로 다시 찾아 guide.reviews·guide.tips 를 고치고 guide.reviews_checked 에 오늘 날짜를 적어
    guide_save 로 저장한다 (guide 는 통째로 바뀌므로 받은 guide 의 다른 칸은 그대로 다시 보낸다).
    **옛 기준으로 적힌 후기가 있는 글이 먼저 나온다**(item 에 reviews_recollect 가 붙는다) — 그 글은
    reviews_search(name, region, urls=[지금 후기의 url]) 로 원문을 다시 열어(existing) 9항대로 summary 를 다시 쓰고
    headline 을 단다. 원문이 사라졌거나 이 사업을 신청한 경험이 아니면 그 후기는 뺀다."""
    return pipeline.guide_next(limit, category, refresh, budget_chars, pipeline.INLINE_CHARS)


@tool
def community_reviews_next(limit: int = 10) -> dict:
    """사이트에 회원 후기·꿀팁이 새로 쌓였거나 바뀐 공개 글 — 해설을 지금 경험으로 갱신할 대상(최대 20건).

    네이버에서 처음 채운 후기·팁은 시간이 지나면 낡는다. 이 대기열은 사이트 게시판(community_posts)의
    후기(review, 공개)가 마지막 반영일(guide.community_reviews_checked) 뒤에 쌓인 글만 골라,
    items[].site_reviews(회원이 남긴 결과·소요기간·막혔던 서류·본문)와 community_reviews(건수·최근 작성일)를 준다.
    reviews_search 로 네이버 후기도 다시 찾아 guide_save 에 guide_patch 로 후기(reviews)·팁(tips)·회원 후기 팁(site_tips),
    함정(pitfalls)을 함께 고치고, 반영한 회원 후기의 가장 최근 날짜를 guide.community_reviews_checked 에 적는다.
    025 마이그레이션 전 DB(표 없음)에서는 빈 목록과 error 를 돌려준다."""
    return pipeline.community_review_next(limit)


@tool
def guide_detail_next(limit: int = 10, category: str | None = None, budget_chars: int = pipeline.BUDGET_CHARS) -> dict:
    """해설(guide)은 있지만 상세 위젯 칸(pitfalls·year_changes·self_check_items·checklist_docs)이 빈 공개 글.
    guide_next 와 같은 모양에 items[].missing_details(비어 있는 칸)를 더한다 — 빈 칸이 있는 글만 골라 준다.
    원문 근거(original)와 원문 전문(items[].source_parts — 있으면 끝까지 읽는다)을 보고 근거가 있는 칸만 채운 뒤
    guide_save 에 {"id", "guide_patch": {그 칸들}, "receipts": [읽은 조각의 receipt]} 로 보낸다.
    """
    return pipeline.guide_detail_next(limit, category, budget_chars, pipeline.INLINE_CHARS)


@tool
def guide_save(items: list[dict]) -> dict:
    """guide_next 로 받은 사업의 상세 해설 저장. 규격에 맞지 않으면 그 건은 저장하지 않고 오류를 돌려준다.
    각 item: {id, guide} — guide 전체를 바꾼다. 또는 {id, guide_patch} — **바꿀 칸만** 보내면 지금 guide 에 합쳐 저장한다
    (후기 재확인은 이쪽: {"reviews": [...], "tips": [...], "site_tips": [...], "reviews_checked": "YYYY-MM-DD",
    "community_reviews_checked": "YYYY-MM-DD"}. 칸을 지우려면 값을 null 로).
    저장과 함께 그 사업의 후기 게시판 글도 맞춘다 — 결과의 community_summaries 에 created/updated/skipped 가 적힌다.
    원문 전문(source_parts)이 있는 글에서 후기·팁·함정·실수 밖의 칸(quick·checklist·documents·faq·year_changes 등)을 고치면
    item 에 **receipts**(모든 조각의 receipt 를 순서대로)가 있어야 한다 — 없으면 "원문을 끝까지 읽지 않음" 으로 거절된다."""
    return pipeline.guide_save(items)


@tool
def verify_next(limit: int = 10, dry_run: bool = False) -> dict:
    """기존 글 점검 — 원문을 확인한 지 가장 오래된 공개 글을 최대 30건, 원문을 다시 받아 비교하고 원문 링크가 열리는지 본다.
    결과 items[].result: unchanged(정보 확인일만 오늘로) / changed(재가공 대기로 — 이어서 staging_next 의 update_of 건을 고친다) /
    closed(출처가 모집 종료 — 다음 마감 정리가 내린다) / source_missing·error(손대지 않음, 보고에 적는다) /
    link_only(상세조회가 없는 출처 — 원문 변경은 매일 수집이 본다) / skipped(이미 재가공 대기 중).
    items[].link 가 dead:… 면 원문 링크가 죽은 것 — 보고에 적는다."""
    return pipeline.verify_next(limit, dry_run)


@tool
def audit_status() -> dict:
    """점검 현황 (월요일 보고용) — 공개 글 중 원문 확인 30일 넘긴 글, 후기를 한 번도 안 찾아본 글·오래된 글,
    죽은 링크, 지금 규칙이 아닌 버전으로 쓴 글, 이름이 겹치는 글, 본문이 짧은 글의 건수와 예시(각 최대 10개)."""
    return pipeline.audit_status()


@tool
def requeue_published(
    limit: int = 10, dry_run: bool = True, reason: str = "rules", budget_chars: int = pipeline.BUDGET_CHARS
) -> dict:
    """리필 '재가공' — 공개 글을 최대 50건 재가공 대기로 되돌린다. 기본은 미리보기.
    reason="rules"(기본): 지금 규칙이 아닌 버전으로 쓴 글. 되돌린 글은 staging_next 가 update_of.reason="rules" 로 준다:
    원문은 같으니 지금 규칙 전체를 다시 적용해 쓰되 previous_refined 의 guide.reviews·tips·reviews_checked 는 이어 쓴다.
    규칙을 크게 바꿨을 때·해가 바뀌었을 때만 쓴다.
    reason="full_source": 리필 ② — 첨부 전문이 채워졌지만(source_refill) AI 가 아직 끝까지 읽고 다시 쓰지 않은 글을
    조회수 높은 순으로 되돌린다. 전문 글자 합이 budget_chars 를 넘으면 거기서 끊는다. staging_next 가
    update_of.reason="full_source" 로 준다 — source_parts 를 끝까지 읽고 본문·해설을 다시 쓴다(후기·팁은 이어 쓴다).
    결과의 remaining 이 아직 다시 쓰지 않은 글 수, source_pending 이 전문을 아직 못 채운 글 수(dry_run=True 로 진행 상태만 볼 수 있다)."""
    return pipeline.requeue_published(limit, dry_run, reason, budget_chars)


@tool
def update_refine_rules(
    new_text: str | None = None, old_str: str | None = None, new_str: str | None = None, note: str | None = None
) -> dict:
    """2차 가공 규칙(DB refine_rules) 수정 — 다음 staging_next 부터 바로 반영.
    부분 수정: old_str(규칙에 정확히 1번 나오는 문자열) → new_str. 전체 교체: new_text. note 에 바꾼 이유를 남긴다.
    이전 버전은 refine_rules 이력 행으로 보존된다 (refine_rules_history 로 확인).
    사용자가 규칙 변경을 요청했을 때만 사용하고, 바꿀 내용을 먼저 보여준 뒤 실행한다.
    필수 필드·카테고리 목록 변경은 코드 수정이 필요하므로 이 도구로 할 수 없다."""
    return r.update_rules(new_text, old_str, new_str, note)


@tool
def refine_rules_history(limit: int = 10) -> list[dict]:
    """2차 가공 규칙의 최근 버전 목록 (버전·메모·시각). 본문은 refine_spec 으로."""
    return r.rules_history(limit)


@tool
def curated_list(kind: str | None = None, status: str | None = None) -> dict:
    """상황별 가이드·제도 비교·계산기 법정 수치(curated_pages) 목록 — 본문 제외.
    kind: guide | compare | calc_rule, status: published | draft | archived."""
    return pipeline.curated_list(kind, status)


@tool
def curated_get(kind: str, slug: str) -> dict:
    """페이지 하나의 지금 본문(payload 포함). 고칠 칸만 바꿀 때 이 payload 에 합쳐 curated_save 로 보낸다.
    kind: guide | compare | calc_rule (calc_rule 의 slug 는 /calculator/<slug>). 없으면 found=false."""
    return pipeline.curated_get(kind, slug)


@tool
def curated_stale(days: int = 30, kind: str | None = None, limit: int = 20) -> dict:
    """점검할 페이지 — 확인일(verified_at)이 days 를 넘긴 것과, 걸어 둔 지원사업이 사라졌거나 모두 마감된 것.
    items[].reasons: verified_missing(확인일 없음) / verified_old / linked_missing / linked_closed / no_category /
    category_empty(분야에 공개 사업이 없어 연결 사업 칸이 빔).
    계산기 법정 수치(kind=calc_rule)는 지원사업을 걸지 않고 분야도 없으므로 확인일만 본다.
    고칠 페이지는 지금 화면(웹 /guide·/compare·/calculator)과 아래 programs 의 최신 값으로 숫자·기한을 확인한 뒤
    curated_save 로 저장한다. 가이드·비교는 본문(payload) 전체를 통째로 보낸다(웹 파일 web/lib/guides.ts 의 모양 그대로).
    days 를 줄이면 더 자주 점검한다. 기본 30일 — 제도 금액·기한은 보통 연 1회, 모집 상태는 수시로 바뀐다."""
    return pipeline.curated_stale(days, kind, limit)


@tool
def curated_save(items: list[dict]) -> dict:
    """페이지 저장. 각 item: {kind, slug, ...바꿀 칸}.
    칸: title, short, description, keywords[], payload, linked_program_slugs[](직접 걸 지원사업 slug),
    category_tags[](출산·육아·청년·주거·창업·기타복지), source_urls[](https 공식 주소), verified_at(YYYY-MM-DD), status.
    payload — guide 는 steps·documents·faqs·official·color, compare 는 a·b·table·overlap·choose 등 **본문 전체**,
              calc_rule 은 계산기 법정 수치 중 **바꿀 칸만**(예: {"dailyUpper": 70000}) — 웹이 기본값 위에 덮어쓴다.
    있는 페이지는 **보낸 칸만** 바뀐다. 새 페이지(kind, slug 가 없던 것)는 title 이 필요하다.
    내용을 확인했으면 verified_at 을 오늘로 올려야 다음 점검에서 빠진다."""
    return pipeline.curated_save(items)


@tool
def curated_seed(dry_run: bool = True, kind: str | None = None) -> dict:
    """정적 데이터로 만든 시드(pipeline/sql/seed/curated_pages.json)를 curated_pages 에 넣는다 — 처음 한 번.
    기본은 미리보기. 이미 있는 (kind, slug) 는 시드 값으로 덮어쓴다(그동안 고친 본문이 있으면 사라진다).
    시드에는 가이드·비교와 계산기 법정 수치(calc_rule)가 함께 들어 있다.
    마이그레이션 020_curated_pages.sql(과 021_calc_rule.sql)을 먼저 적용해야 한다."""
    return pipeline.curated_seed(dry_run, kind)


def main() -> None:
    mcp.run()


if __name__ == "__main__":
    main()
