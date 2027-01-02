"""수집(①) → 1차 가공(②) → staging → [Claude 2차 가공(③)] → 저장(④)."""

from __future__ import annotations

import hashlib
import json
import re
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from urllib.parse import quote

from .. import attachments as attach
from . import amounts, config, http, median, overrides, priority, reviews, store
from . import normalize as n
from . import source as full  # 이 파일에는 source 라는 인자(출처 이름)가 많아 모듈은 다른 이름으로 쓴다
from .adapter import NormalizedProgram, SourceAdapter, load_sources

RECRUIT_MODES = {
    "open": {"open", "always", "unknown"},  # 지금 신청 가능 (상시·기간불명 포함)
    "dated": {"open"},  # 신청기간이 명시된 모집중만
    "open_upcoming": {"open", "always", "unknown", "upcoming"},
    "all": {"open", "always", "unknown", "upcoming", "closed"},
}
# 원문 지문(content_hash)이 그대로여도 **파싱 규칙이 좋아지면** 값이 달라진다 — 공개된 글의 1차 가공본을
# 다시 맞춰 보는 하루 상한(출처당). 규칙을 고친 날 전부가 한꺼번에 재가공 대기로 몰리지 않게 나눠 간다.
MAX_REPARSE_PER_SOURCE = 40
TEXT_LIMIT = 8000  # Claude 에 넘기는 원문 칸 상한 — 정부24 선정기준이 3,000자를 넘는 경우가 있어 올렸다
REFINED_REQUIRED = ("summary", "target", "amount", "apply_method", "deadline", "content_html")

# 마감 정리의 영구 삭제 유예 (일). 마감된 글은 이 기간 동안 status='expired' 로 남아 상세 주소가 살아 있고,
# 이 기간이 지나면 원래는 programs·blog_posts 에서 지웠다.
#
# 2026-12-03 결정 — **당분간 지우지 않는다.** 마감된 글도 상세 주소·해설·서식을 그대로 두고
# (검색·목록에는 내려간 채로) "마감 안내 + 지금 신청 가능한 비슷한 지원"으로만 쓰기로 했다.
#   · 지운 글은 다시 검색으로 돌아올 수 없고, 출처가 기간을 연장·재공고하면 되살릴 기록도 사라진다
#   · DB 는 아직 500MB 중 62MB 라 보관 비용이 작다 — 한도가 가까워지면 이 값을 True 로 바꾸거나
#     cleanup_expired(grace_days=N) 로 그때만 유예를 넘긴다.
# SOFT_DELETE_GRACE_DAYS 는 나중에 다시 켈 때 기준값으로 남겨 둔다.
SOFT_DELETE_GRACE_DAYS = 30
PURGE_ENABLED = False

# ── 상세 해설(programs.guide) — 선택 필드. 규격: docs/refine-rules.md 6항, 웹 lib/program-guide.ts
GUIDE_QUICK_KEYS = ("who", "amount", "when", "where")
GUIDE_LIST_LIMITS = {"checklist": (8, 150), "documents": (10, 120), "mistakes": (5, 250)}


# ── 상세 페이지 인터랙티브 칸 (programs.pitfalls·year_changes·self_check_items·checklist_docs) ──
# 규격: docs/refine-rules.md 6항, 웹 web/lib/detail-blocks.ts. guide 안에 같이 담아 보내면
# 저장할 때 컬럼으로도 나눠 넣는다(_program_row·guide_save). 컬럼이 없는 DB(022 이전)에서도 guide 에는 남는다.
DETAIL_KEYS = ("pitfalls", "year_changes", "self_check_items", "checklist_docs")
DETAIL_LIMITS = {"pitfalls": 3, "year_changes": 5, "self_check_items": 6, "checklist_docs": 12}
# year_changes 근거가 없어 빠지는 건을 메우려고 몇 건 더 잡을지 (guide_detail_next)
DETAIL_OVERFETCH = 5


# 원문에 '전년 대비 바뀐 값'의 근거가 있는지 보는 표지 — 작년 이전 연도 표기나 작년·종전 같은 말.
# 없으면 year_changes 를 요청하지 않는다. 원문에 전년 값이 없는 상시 제도는 채울 수 없는데도 매일 같은 건이
# `detail_missing` 으로 다시 올라와 자리를 차지했다(2026-12-01~05 국민내일배움카드·근로/자녀장려금·국민취업지원제도).
#
# 2026-12-06 보강 — '전년도'·'기존' 만으로는 근거가 되지 않는다. 복지 원문은 **신청 기준이 되는 해**를
#   '전년도 총소득', '기존 가입자'처럼 거의 모든 문장에 쓴다. 그 말만 보고 근거 있다고 넘기면
#   근로·자녀장려금처럼 전년 값이 없는 글이 5일 넘게 `detail_missing` 으로 다시 올라왔다.
_YEAR_TOKEN = re.compile(r"(20\d{2})\s*년")
# '전년'(=전년도)은 이 문맥에서 '작년과 비교했다'는 말이 아니다 — 전년도·기준연도로 쓰인다.
_YEAR_CHANGE_WORDS = re.compile(r"(?:전년(?!\s*도))|작년|지난\s*해|종전|변경\s*전|개정\s*전|조정\s*전|인상\s*전")
# 연도 표기와 함께 있어야 '바뀐 값'으로 보는 말 — "2025년 10,030원 → 2026년 10,320원" 같은 문장.
_CHANGE_VERBS = re.compile(r"인상|인하|상향|하향|확대|축소|강화|완화|신설|폐지|변경|조정|개정|올랐|내렸|늘었|줄었")


def has_year_change_evidence(text: str, today: date | None = None) -> bool:
    """이 원문으로 year_changes(전년 대비 바뀐 기준)를 쓸 수 있는가.

    근거로 보는 것: ① '작년·지난해·전년 대비·종전·변경 전' 같은 **비교**하는 말
                  ② 올해보다 이전 연도 표기(예: 2025년)가 **바꾸는 말**(인상·변경·올랐…)과 함께 나올 때
    올해 연도만 나오는 상시 제도는 바뀐 전 값을 알 수 없으므로 근거 없음으로 본다 — 지어내면 안 된다.
    """
    if not text:
        return False
    if _YEAR_CHANGE_WORDS.search(text):
        return True
    year_now = (today or n.today()).year
    marks = [(m.start(), int(m.group(1))) for m in _YEAR_TOKEN.finditer(text)]
    past = [pos for pos, year in marks if year < year_now]
    if not past:
        return False
    now_marks = [pos for pos, year in marks if year >= year_now]
    for pos in past:
        start, end = max(0, pos - 80), pos + 120
        # "2025년에는 8만 원이었는데 2026년부터 10만 원" — 작년과 올해가 한 문장에 나오면 비교한 글이다
        if any(start <= q <= end for q in now_marks):
            return True
        # 그 연도 표기 앞뒤에 바뀐 값을 말하는 동사가 있어야 한다
        if _CHANGE_VERBS.search(text[start:end]):
            return True
    return False


def _detail_gaps_with_evidence(item: dict, missing: list[str]) -> list[str]:
    """빈 칸 중 **원문에 근거가 있는 것만** 남긴다 — 지금은 year_changes 만 해당한다."""
    if "year_changes" not in missing:
        return missing
    parts = [str(v) for v in (item.get("original") or {}).values() if isinstance(v, str)]
    parts += [str(p.get("text") or "") for p in item.get("source_parts") or []]
    parts.append(str(item.get("name") or ""))
    if has_year_change_evidence("\n".join(parts)):
        return missing
    return [k for k in missing if k != "year_changes"]


def _detail_text(v, limit: int, where: str, errs: list[str]) -> str | None:
    """상세 블록의 한 칸 — 평문·길이 제한 (guide.text 와 같은 기준, 길이만 다르다)."""
    if not isinstance(v, str) or not v.strip():
        return None
    v = v.strip()
    if len(v) > limit:
        errs.append(f"{where} 가 {limit}자를 넘음({len(v)}자)")
        return None
    if re.search(r"<[a-zA-Z/!]", v) or "**" in v:
        errs.append(f"{where} 에 HTML·마크다운 기호 금지")
        return None
    return v


def clean_detail_blocks(raw: dict) -> tuple[dict | None, list[str]]:
    """함정·기준 변경·자가진단·서류 체크리스트를 규격대로 거른다. (정리된 dict 또는 None, 문제 목록)

    - pitfalls         [{title(80), detail(220)}] 최대 3 — 탈락 사유 TOP 3. 제목만 있어도 된다
    - year_changes     [{item(40), before(80), after(80), note?(200)}] 최대 5 — 무엇이 어떻게 바뀌었는지 하나는 있어야
    - self_check_items [{question(150), hint?(120)}] 최대 6 — 예/아니오로 답할 수 있는 문항
    - checklist_docs   ["서류 이름"(120)] 최대 12 — 원문에 적힌 서류만
    문자열 하나로 보내도 받아 준다(웹 파서가 두 모양을 모두 읽는다)."""
    errs: list[str] = []
    out: dict = {}

    def each(key: str):
        v = raw.get(key)
        if v is None:
            return None
        if not isinstance(v, list):
            errs.append(f"guide.{key} 는 배열이어야 함")
            return None
        if len(v) > DETAIL_LIMITS[key]:
            errs.append(f"guide.{key} 는 최대 {DETAIL_LIMITS[key]}개")
            return None
        return v

    items = each("pitfalls")
    if items:
        got = []
        for i, x in enumerate(items):
            if isinstance(x, str):
                title = _detail_text(x, 80, f"pitfalls[{i}]", errs)
                if title:
                    got.append({"title": title, "detail": ""})
                continue
            if not isinstance(x, dict):
                errs.append(f"pitfalls[{i}] 는 {{title, detail}} 또는 문자열")
                continue
            title = _detail_text(x.get("title"), 80, f"pitfalls[{i}].title", errs)
            detail = _detail_text(x.get("detail"), 220, f"pitfalls[{i}].detail", errs)
            if title:
                got.append({"title": title, "detail": detail or ""})
        if got:
            out["pitfalls"] = got

    items = each("year_changes")
    if items:
        got = []
        for i, x in enumerate(items):
            if isinstance(x, str):
                item = _detail_text(x, 120, f"year_changes[{i}]", errs)
                if item:
                    got.append({"item": item, "before": "", "after": ""})
                continue
            if not isinstance(x, dict):
                errs.append(f"year_changes[{i}] 는 {{item, before, after, note?}} 또는 문자열")
                continue
            item = _detail_text(x.get("item"), 40, f"year_changes[{i}].item", errs)
            before = _detail_text(x.get("before"), 80, f"year_changes[{i}].before", errs)
            after = _detail_text(x.get("after"), 80, f"year_changes[{i}].after", errs)
            note = _detail_text(x.get("note"), 200, f"year_changes[{i}].note", errs)
            if not item:
                continue
            if not (before or after or note):
                errs.append(f"year_changes[{i}] 에 무엇이 어떻게 바뀌었는지(before·after·note)가 없음")
                continue
            got.append({"item": item, "before": before or "", "after": after or "", **({"note": note} if note else {})})
        if got:
            out["year_changes"] = got

    items = each("self_check_items")
    if items:
        got = []
        for i, x in enumerate(items):
            if isinstance(x, str):
                q = _detail_text(x, 150, f"self_check_items[{i}]", errs)
                if q:
                    got.append({"question": q})
                continue
            if not isinstance(x, dict):
                errs.append(f"self_check_items[{i}] 는 {{question, hint?}} 또는 문자열")
                continue
            q = _detail_text(x.get("question"), 150, f"self_check_items[{i}].question", errs)
            hint = _detail_text(x.get("hint"), 120, f"self_check_items[{i}].hint", errs)
            if q:
                got.append({"question": q, **({"hint": hint} if hint else {})})
        if len(got) < 2:
            # 문항이 하나뿐이면 화면이 숨긴다(웹 selfChecks 2개 미만) — 저장해 두지 않는다
            if got:
                errs.append("self_check_items 는 2개 이상 (하나뿐이면 자가진단으로 보여 줄 게 없음)")
        else:
            out["self_check_items"] = got

    items = each("checklist_docs")
    if items:
        got = []
        for i, x in enumerate(items):
            if isinstance(x, dict):
                x = x.get("name")
            doc = _detail_text(x, 120, f"checklist_docs[{i}]", errs)
            if doc and doc not in got:
                got.append(doc)
        if got:
            out["checklist_docs"] = got

    return (out or None), errs


def detail_columns(guide) -> dict:
    """guide 에 담긴 상세 블록을 programs 컬럼 값으로. 없으면 키를 빼서 이미 채운 칸을 지우지 않는다."""
    if not isinstance(guide, dict):
        return {}
    return {k: guide[k] for k in DETAIL_KEYS if guide.get(k)}


# ── 자격 요건(programs.elig_*) — 선택 필드. 규격: web/lib/eligibility.ts
# 조건 키·시도 약칭은 웹과 글자까지 같아야 한다. 다르면 /me 진단이 조용히 어긋난다
# (지역은 regions.ts SIDO_ALIASES 의 키 — 제주는 "제주", normalize 의 "제주도" 가 아니다).
ELIG_CONDITIONS = tuple(
    "noHome pregnant singleParent multiChild disabled newlywed student worker jobSeeker"
    " startup senior veteran multicultural basicRecipient nearPoor foreigner business".split()
)
ELIG_SIDO = tuple("서울 인천 경기 강원 충북 충남 세종 대전 경북 대구 울산 부산 경남 전북 광주 전남 제주".split())
ELIG_NUM_RANGES = {
    "income_max": (0, 500),
    "income_min": (0, 500),
    "age_min": (0, 120),
    "age_max": (0, 120),
    "household_min": (1, 15),
    "household_max": (1, 15),
}
ELIG_LIST_FIELDS = (("requires", ELIG_CONDITIONS), ("excludes", ELIG_CONDITIONS), ("regions", ELIG_SIDO))

# 공고문에만 적혀 자동 판정이 불가능한 요건 (migration 028 programs.elig_needs_check).
# 17키·숫자·시도로 옮길 수 없는 요건은 버리지 않고 원문 문구 그대로 여기에 적는다.
# 값이 있으면 웹(/me)이 그 사업을 '조건 충족'으로 보여 주지 않는다.
ELIG_NEEDS_CHECK_MAX = 8
ELIG_NEEDS_CHECK_CHARS = 120


def clean_eligibility(raw) -> tuple[dict | None, list[str]]:
    """자격 요건을 규격대로 거른다. (정리된 dict 또는 None, 문제 목록)

    원문에 근거가 있는 칸만 채운다 — 빈 칸은 /me 가 '확인 필요' 로 남긴다. 추측해 채우면
    받을 수 있는 사람을 '대상 아님' 으로 가린다. 그래서 값이 하나라도 있으면
    confidence 와 basis(판단 근거 원문 조각, 사용자에게 그대로 보인다)를 반드시 받는다."""
    if raw in (None, "", {}):
        return None, []
    if not isinstance(raw, dict):
        return None, ["eligibility 는 객체여야 함"]
    errs: list[str] = []
    out: dict = {}

    for k, (lo, hi) in ELIG_NUM_RANGES.items():
        v = raw.get(k)
        if v is None:
            continue
        if isinstance(v, bool) or not isinstance(v, (int, float)):
            errs.append(f"eligibility.{k} 는 숫자")
        elif not lo <= v <= hi:
            errs.append(f"eligibility.{k} 는 {lo}~{hi} 범위 ({v})")
        else:
            out[k] = int(v) if k.startswith(("age", "household")) else float(v)

    for k, allowed in ELIG_LIST_FIELDS:
        v = raw.get(k)
        if v is None:
            continue
        if not isinstance(v, list) or any(not isinstance(x, str) for x in v):
            errs.append(f"eligibility.{k} 는 문자열 배열")
            continue
        bad = [x for x in v if x not in allowed]
        if bad:
            errs.append(f"eligibility.{k} 에 모르는 값 {bad} (허용: {list(allowed)})")
        elif v:
            out[k] = list(dict.fromkeys(v))

    for a, b in (("age_min", "age_max"), ("household_min", "household_max"), ("income_min", "income_max")):
        if out.get(a) is not None and out.get(b) is not None and out[a] > out[b]:
            errs.append(f"eligibility.{a} 이 {b} 보다 큼")

    # 원문에 있으나 자동 판정이 불가능한 요건 — 원문 문구 그대로. 여기에 적힌 사업은 '확인 필요'로만 나간다
    nc = raw.get("needs_check")
    if nc is not None:
        if isinstance(nc, str):  # 한 줄만 적은 경우도 받아 준다
            nc = [nc]
        if not isinstance(nc, list) or any(not isinstance(x, str) for x in nc):
            errs.append("eligibility.needs_check 는 문자열 배열")
        else:
            auto: list[str] = []
            for x in nc:
                t = re.sub(r"\s+", " ", x).strip()
                if not t:
                    continue
                if len(t) > ELIG_NEEDS_CHECK_CHARS:
                    errs.append(f"eligibility.needs_check 항목은 {ELIG_NEEDS_CHECK_CHARS}자 이내 ({len(t)}자)")
                elif re.search(r"<[a-zA-Z/!]", t) or "**" in t:
                    errs.append("eligibility.needs_check 에 HTML·마크다운 기호 금지")
                elif t not in auto:
                    auto.append(t)
            if len(auto) > ELIG_NEEDS_CHECK_MAX:
                errs.append(f"eligibility.needs_check 는 {ELIG_NEEDS_CHECK_MAX}개 이내 ({len(auto)}개)")
            elif auto:
                out["needs_check"] = auto

    basis = raw.get("basis")
    if isinstance(basis, str) and basis.strip():
        b = basis.strip()
        if len(b) > 300:
            errs.append(f"eligibility.basis 는 300자 이내 ({len(b)}자)")
        elif re.search(r"<[a-zA-Z/!]", b) or "**" in b:
            errs.append("eligibility.basis 에 HTML·마크다운 기호 금지")
        else:
            out["basis"] = b

    conf = raw.get("confidence")
    if conf is not None and conf not in ("high", "medium", "low"):
        errs.append("eligibility.confidence 는 high/medium/low")
    elif conf:
        out["confidence"] = conf

    if not out and not errs:
        return None, []
    for k in ("confidence", "basis"):
        if k not in out:
            errs.append(f"eligibility 에 {k} 필수 (칸을 하나라도 채웠으면 근거와 신뢰도를 같이 적는다)")
    return (None, errs) if errs else (out, [])


def clean_guide(raw) -> tuple[dict | None, list[str]]:
    """guide 를 규격대로 거른다. (정리된 guide 또는 None, 문제 목록)
    모르는 키·빈 값은 버리고, 길이 초과는 오류로 돌려 다시 쓰게 한다 (자르면 문장이 깨진다)."""
    if raw in (None, "", {}):
        return None, []
    if not isinstance(raw, dict):
        return None, ["guide 는 객체여야 함"]
    errs: list[str] = []
    out: dict = {}

    def text(v, limit: int, where: str) -> str | None:
        if not isinstance(v, str) or not v.strip():
            return None
        v = v.strip()
        if len(v) > limit:
            errs.append(f"{where} 가 {limit}자를 넘음({len(v)}자)")
            return None
        if re.search(r"<[a-zA-Z/!]", v) or "**" in v:  # 태그만 거부 ("소득인정액 < 140만 원" 은 허용)
            errs.append(f"{where} 에 HTML·마크다운 기호 금지")
            return None
        return v

    q = raw.get("quick")
    if q is not None:
        if not isinstance(q, dict):
            errs.append("guide.quick 은 객체여야 함")
        else:
            quick = {k: t for k in GUIDE_QUICK_KEYS if (t := text(q.get(k), 200, f"quick.{k}"))}
            if len(quick) >= 3:
                out["quick"] = quick
            elif quick:
                errs.append("guide.quick 은 who·amount·when·where 중 3개 이상")
    for key, (max_n, each) in GUIDE_LIST_LIMITS.items():
        v = raw.get(key)
        if v is None:
            continue
        if not isinstance(v, list):
            errs.append(f"guide.{key} 는 문자열 배열이어야 함")
            continue
        items = [t for i, x in enumerate(v) if (t := text(x, each, f"{key}[{i}]"))]
        if len(items) > max_n:
            errs.append(f"guide.{key} 는 최대 {max_n}개")
        elif items:
            out[key] = items
    # 체크리스트 관계 — all(모두 해당, 기본) / any(이 중 하나). 서로 다른 대상을 나열한 사업은 any 로 적어야
    # 화면이 "이 중 하나에 해당하면" 이라고 안내한다 (docs/refine-rules.md 6항)
    mode = raw.get("checklist_mode")
    if mode is not None:
        if mode not in ("all", "any"):
            errs.append('guide.checklist_mode 는 "all" 또는 "any"')
        elif out.get("checklist"):
            out["checklist_mode"] = mode
    for key, fields, max_n in (("compare", ("name", "diff"), 4), ("faq", ("q", "a"), 10)):
        v = raw.get(key)
        if v is None:
            continue
        if not isinstance(v, list):
            errs.append(f"guide.{key} 는 객체 배열이어야 함")
            continue
        limits = {"name": 60, "diff": 300, "q": 120, "a": 600}
        items = []
        for i, x in enumerate(v):
            if not isinstance(x, dict):
                errs.append(f"{key}[{i}] 는 객체여야 함")
                continue
            vals = {f: text(x.get(f), limits[f], f"{key}[{i}].{f}") for f in fields}
            if all(vals.values()):
                if key == "compare" and isinstance(x.get("slug"), str) and x["slug"].strip():
                    vals["slug"] = x["slug"].strip()[:200]
                items.append(vals)
        if len(items) > max_n:
            errs.append(f"guide.{key} 는 최대 {max_n}개")
        elif items:
            out[key] = items
    v = raw.get("examples")
    if v is not None:
        if not isinstance(v, list):
            errs.append("guide.examples 는 객체 배열이어야 함")
        else:
            items = []
            for i, x in enumerate(v):
                if not isinstance(x, dict) or not isinstance(x.get("eligible"), bool):
                    errs.append(f"examples[{i}] 는 {{case, eligible(true/false), reason}}")
                    continue
                case, reason = (
                    text(x.get("case"), 150, f"examples[{i}].case"),
                    text(x.get("reason"), 200, f"examples[{i}].reason"),
                )
                if case and reason:
                    items.append({"case": case, "eligible": x["eligible"], "reason": reason})
            if len(items) > 4:
                errs.append("guide.examples 는 최대 4개")
            elif items:
                out["examples"] = items
    v = raw.get("sources")
    if v is not None:
        if not isinstance(v, list):
            errs.append("guide.sources 는 객체 배열이어야 함")
        else:
            items = []
            for i, x in enumerate(v):
                label = text((x or {}).get("label") if isinstance(x, dict) else None, 60, f"sources[{i}].label")
                url = (x.get("url") or "").strip() if isinstance(x, dict) else ""
                if not is_official_url(url):
                    errs.append(f"sources[{i}].url 은 https 공공기관 주소만 (go.kr·or.kr 등): {url[:80]}")
                    continue
                if label:
                    items.append({"label": label, "url": url})
            if len(items) > 6:
                errs.append("guide.sources 는 최대 6개")
            elif items:
                out["sources"] = items
    v = raw.get("reviews")
    if v is not None:
        if not isinstance(v, list):
            errs.append("guide.reviews 는 객체 배열이어야 함")
        else:
            items = []
            for i, x in enumerate(v):
                if not isinstance(x, dict):
                    errs.append(f"reviews[{i}] 는 {{summary, headline, site, url, date, title?}}")
                    continue
                # 규칙 9항: 원문에 있는 경험을 빼지 않고 담는다(700자까지). 길이를 맞추지 않는다
                summary = text(x.get("summary"), REVIEW_SUMMARY_MAX, f"reviews[{i}].summary")
                # 게시판 글 제목 — 그 후기의 내용에서 뽑은 한 줄. 옛 기준 후기에는 없다(없어도 저장된다)
                headline = (
                    text(x.get("headline"), REVIEW_HEADLINE_MAX, f"reviews[{i}].headline")
                    if x.get("headline")
                    else None
                )
                site = text(x.get("site"), 30, f"reviews[{i}].site")
                title = text(x.get("title"), 80, f"reviews[{i}].title") if x.get("title") else None
                url = (x.get("url") or "").strip()
                date = (x.get("date") or "").strip()
                if not is_review_url(url):
                    errs.append(f"reviews[{i}].url 은 https 원문 주소만 (단축·광고 링크 금지): {url[:80]}")
                    continue
                if not re.match(r"^20\d{2}-(0[1-9]|1[0-2])", date):
                    errs.append(f"reviews[{i}].date 는 작성 연월 YYYY-MM")
                    continue
                problem = next(
                    (
                        f"{field} — {why}"
                        for field, part in (("summary", summary), ("headline", headline))
                        if part and (why := review_text_problem(part))
                    ),
                    None,
                )
                if problem:
                    errs.append(f"reviews[{i}].{problem} (규칙 9항)")
                    continue
                if summary and site:
                    items.append(
                        {
                            "summary": summary,
                            **({"headline": headline} if headline else {}),
                            "site": site,
                            "url": url,
                            "date": date[:7],
                            **({"title": title} if title else {}),
                        }
                    )
            if len(items) > 3:
                errs.append("guide.reviews 는 최대 3개")
            elif items:
                out["reviews"] = items
    # 후기에서 확인한 실무 정보 (규칙 12항) — 본문에 "신청해 본 분들이 알려 준 점" 으로 나온다.
    # 근거가 된 후기가 guide.reviews 에 실려 있어야 한다 (출처 없는 팁 금지)
    v = raw.get("tips")
    if v is not None:
        if not isinstance(v, list):
            errs.append("guide.tips 는 객체 배열이어야 함")
        else:
            review_urls = {r["url"] for r in out.get("reviews", [])}
            items = []
            for i, x in enumerate(v):
                if not isinstance(x, dict):
                    errs.append(f"tips[{i}] 는 {{text, url}}")
                    continue
                t = text(x.get("text"), 200, f"tips[{i}].text")
                url = (x.get("url") or "").strip()
                if url not in review_urls:
                    errs.append(f"tips[{i}].url 은 guide.reviews 에 실린 후기 주소여야 함: {url[:80]}")
                    continue
                if t:
                    items.append({"text": t, "url": url})
            if len(items) > 5:
                errs.append("guide.tips 는 최대 5개")
            elif items:
                out["tips"] = items
    # 사이트 회원 후기에서 확인한 실전 팁 (선순환) — 네이버 후기(tips)는 근거 글 주소가 필수지만,
    # 회원 후기는 사이트 안에 있으므로 주소 대신 문장만 담는다. 화면에는 "회원 후기에서 확인한 점" 으로 나간다.
    v = raw.get("site_tips")
    if v is not None:
        if not isinstance(v, list):
            errs.append("guide.site_tips 는 배열이어야 함")
        else:
            items = []
            for i, x in enumerate(v):
                # 문자열도 받는다 — 피클이 문장만 보내는 쪽이 더 자연스러울 때가 있다
                raw_text = x.get("text") if isinstance(x, dict) else x
                t = text(raw_text, 200, f"site_tips[{i}]")
                if t:
                    items.append({"text": t})
            if len(items) > 4:
                errs.append("guide.site_tips 는 최대 4개")
            elif items:
                out["site_tips"] = items
    # 서식·공고문 다운로드 목록 (규칙 6항-2) — 복지로 basfrmList 에서 온 원문 링크. 화면의 다운로드 버튼이 쓴다
    v = raw.get("forms")
    if v is not None:
        if not isinstance(v, list):
            errs.append("guide.forms 는 배열이어야 함")
        else:
            forms = n.parse_forms(v)  # https 가 아닌 주소·이름 없는 항목은 버린다
            if forms:
                out["forms"] = forms
    # 상세 페이지 인터랙티브 칸 — 같은 payload 안에서 함께 받아 검사한다 (022 컬럼으로도 나눠 저장)
    details, detail_errs = clean_detail_blocks(raw)
    errs.extend(detail_errs)
    if details:
        out.update(details)
    # 후기를 마지막으로 찾아본 날 — 후기 재확인 순번(guide_next(refresh=True))에 쓴다. 후기가 없어도 적는다
    v = raw.get("reviews_checked")
    if v is not None:
        if isinstance(v, str) and re.match(r"^20\d{2}-\d{2}-\d{2}$", v.strip()):
            out["reviews_checked"] = v.strip()
        else:
            errs.append("guide.reviews_checked 는 YYYY-MM-DD")
    # 9항 개편(2026-11-30) 뒤에 찾아본 후기에는 제목(headline)이 있어야 한다 — 후기 게시판 글의 제목이다.
    # 그 전에 적은 후기를 이어 쓰는 저장(reviews_checked 가 옛 날짜)은 그대로 통과한다.
    if out.get("reviews_checked", "") > REVIEWS_RULE_SINCE:
        missing = [i for i, r in enumerate(out.get("reviews", [])) if not r.get("headline")]
        if missing:
            errs.append(
                f"reviews{missing} 에 headline 없음 — 그 후기 내용에서 뽑은 제목 한 줄(50자)을 단다. "
                "옛 후기를 이어 쓰는 중이면 원문을 다시 열어 9항 ⑤대로 다시 쓰거나 뺀다"
            )
    # 사이트 회원 후기를 마지막으로 해설에 반영한 기준일 — 그 뒤에 쌓인 후기가 있으면 대기열에 다시 올라온다
    # (community_review_next). 반영한 회원 후기 중 **가장 최근 작성·수정일**을 적는다.
    v = raw.get("community_reviews_checked")
    if v is not None:
        if isinstance(v, str) and re.match(r"^20\d{2}-\d{2}-\d{2}$", v.strip()):
            out["community_reviews_checked"] = v.strip()
        else:
            errs.append("guide.community_reviews_checked 는 YYYY-MM-DD")
    return (out or None), errs


_BLOCKED_REVIEW_HOST = re.compile(r"(^|\.)(bit\.ly|han\.gl|me2\.kr|url\.kr|t\.co|link\.coupang\.com|coupa\.ng)$")


def is_review_url(url: str) -> bool:
    """후기 원문 주소 — https 만, 주소 단축·광고 추적 링크는 거부 (웹 lib/program-guide.ts 와 같은 기준)."""
    m = re.match(r"^https://([^/:?#]+)", url or "")
    return bool(m and not _BLOCKED_REVIEW_HOST.search(m.group(1).lower()))


_OFFICIAL_HOST = re.compile(r"(^|\.)(go\.kr|or\.kr)$")


def is_official_url(url: str) -> bool:
    """공식 출처로 인정하는 주소 — https + 공공기관 도메인 (웹 lib/program-guide.ts 와 같은 기준)."""
    m = re.match(r"^https://([^/:?#]+)", url or "")
    return bool(m and _OFFICIAL_HOST.search(m.group(1).lower()))


def adapters(source: str = "all") -> list[SourceAdapter]:
    reg = load_sources()
    if source in ("all", "", None):
        return [cls() for cls in reg.values() if cls.enabled()]
    names = [s.strip() for s in source.split(",")]
    unknown = [s for s in names if s not in reg]
    if unknown:
        raise ValueError(f"알 수 없는 출처: {unknown}. 사용 가능: {list(reg)}")
    out = []
    for s in names:
        cls = reg[s]
        if not cls.implemented:
            raise ValueError(f"{s} 는 아직 구현 전입니다: {cls.notes}")
        if cls.missing_env():
            raise ValueError(f"{s} 에 필요한 환경변수 없음: {cls.missing_env()}")
        out.append(cls())
    return out


DETAIL_RESERVE = 15  # 상세조회에 쓰기 전에 목록 조회 몫으로 남겨 두는 호출 수


def _usage_load() -> None:
    """DB(sync_state)에 적어 둔 오늘 호출 수를 불러온다. 칸이 없는 DB(마이그레이션 019 전)에서는 조용히 넘어간다."""
    try:
        http.usage_restore({s: (r.get("calls_date"), r.get("calls_count")) for s, r in store.sync_get().items()})
    except Exception:  # noqa: BLE001
        pass


def _usage_save() -> None:
    for source, (day, count) in http.usage_snapshot().items():
        try:
            store.sync_set(source, {"calls_date": day, "calls_count": count})
        except Exception:  # noqa: BLE001
            return


def list_sources() -> list[dict]:
    reg = load_sources()
    _usage_load()
    try:
        state = store.sync_get()
    except Exception as e:  # noqa: BLE001
        state = {"_error": {"last_error": str(e)}}
    out = []
    for name, cls in reg.items():
        st = state.get(name, {})
        out.append(
            {
                "source": name,
                "label": cls.label,
                "enabled": cls.enabled(),
                "implemented": cls.implemented,
                "missing_env": cls.missing_env(),
                "has_detail_api": cls.has_detail,
                "last_success": st.get("last_success"),
                "last_error": st.get("last_error"),
                # 하루 호출 한도(목록+상세). remaining 은 여유분 10% 를 뺀 값 — 0 이면 오늘은 더 못 부른다
                "daily_limit": http.DAILY_LIMIT.get(name),
                "used_today": http.used_today(name),
                "remaining_today": http.remaining(name),
                "notes": cls.notes,
            }
        )
    if "_error" in state:
        out.append({"source": "_sync_state", "error": state["_error"]["last_error"]})
    return out


def _parse_date(v: str | None) -> date | None:
    if not v:
        return None
    d = n.ymd(v)
    if not d:
        raise ValueError(f"날짜 형식 오류: {v} (YYYY-MM-DD)")
    return d


def _staging_row(
    p: NormalizedProgram, raw: dict, h: str, stage: str, item_date: date | None, raw_detail: dict | None = None
) -> dict:
    return {
        "source": p.source,
        "source_id": p.source_id,
        "normalized": p.to_json(),
        "raw": raw,
        "raw_detail": raw_detail,
        "content_hash": h,
        "stage": stage,
        "recruit_status": p.recruit_status,
        "item_date": item_date.isoformat() if item_date else None,
        "collected_at": store.now_iso(),
        "error": None,
        "refined": None,
    }


_NOT_CONTENT = ("source_updated_at", "needs_detail")


def _reparsed(ad: SourceAdapter, item: dict, old: dict) -> NormalizedProgram | None:
    """원문 지문이 그대로여도 1차 가공 결과가 달라졌으면 새 값을 돌려준다 (2026-12-10).

    왜 필요한가: 수집은 지문이 같으면 그 건을 아예 건너뛴다. 그래서 기간·분류·지역·첨부처럼
    **파싱 규칙이 좋아져서** 달라지는 값은, 원문이 바뀌기 전까지 공개된 글에 닿지 않았다
    (교원·공공임대도 DB 업서트가 같은 이유로 낡은 값을 남겼다 — 네 사이트 공통 구멍).

    보관해 둔 상세(raw_detail)가 있으면 다시 합쳐 **같은 모양**으로 만든 뒤 비교한다 — 상세를 새로
    부르지 않으므로 조회 한도를 쓰지 않는다. 상세를 다시 불러야 모양이 맞는 건(needs_detail)은
    건드리지 않는다(상세 값이 빠진 채로 공개되는 편이 더 나쁘다).

    돌려주는 값: 달라졌으면 새 1차 가공본, 같으면 None.
    """
    prev = old.get("normalized")
    if old.get("stage") != "published" or not prev:
        return None
    p = ad.to_normalized(item)
    if old.get("raw_detail"):
        p = ad.merge_detail(p, old["raw_detail"])
    if p.needs_detail:
        return None
    p = overrides.apply_manual_override(p)
    return None if _same_content(prev, p.to_json()) else p


def _same_content(old: dict, new: dict) -> bool:
    """1차 가공 결과가 같은가 — 출처 수정일처럼 내용이 아닌 칸과 조회수는 빼고 본다."""

    def strip(d: dict) -> dict:
        out = {k: v for k, v in d.items() if k not in _NOT_CONTENT}
        if isinstance(out.get("extra"), dict):
            out["extra"] = {k: v for k, v in out["extra"].items() if k != "views"}
        return out

    return strip(old) == strip(new)


def _close_published(source: str, source_id: str, end: date | None) -> bool:
    """공개 중인 글인데 출처가 모집 종료라고 한다 → programs.application_end 를 지난 날짜로 채운다.
    (마감 정리는 종료일만 본다. 종료일 없이 조기 마감된 글이 계속 떠 있던 구멍)"""
    row = store.programs_existing(source, [source_id]).get(source_id)
    if not row:
        return False
    yesterday = n.today() - timedelta(days=1)
    store.programs_update(row["id"], {"application_end": (end if end and end < n.today() else yesterday).isoformat()})
    return True


def _is_closed(p: NormalizedProgram) -> bool:
    """이미 신청이 끝난 글인가 — 신규 공고를 대기열에 넣지 않을 때 쓰는 기준(2026-12-04).

    종료일(application_end)이 KST 오늘보다 앞서면 마감이다. **마감일 당일은 아직 접수 중**이고,
    상시모집(always)·기간 미상(None)은 마감으로 보지 않는다(되돌릴 수 없는 잘못된 내림을 피한다).
    """
    if p.recruit_status == "always":
        return False
    return bool(p.application_end and p.application_end < n.today())


def _expire_pending(source: str, limit: int = 1000) -> int:
    """가공 대기(normalized·pending_detail) 중 **신청이 이미 끝난** 건을 대기에서 내린다(status='closed').

    증분 수집은 원문이 안 바뀐 건을 다시 보지 않으므로, 마감된 뒤에도 `normalized` 에 'open' 으로 남는다
    — 2026-11-24 K-Startup 12건이 11-09~11-20 마감인데 open 인 채로 2차 가공 대기열에 나왔다.
    `cleanup_expired` 는 **공개 글(programs)** 만 보므로 대기 단계는 아무도 손대지 않았다.

    공개 글과 **같은 기준**(신청 종료일 < 오늘)으로 내리되, 지우지 않고 stage 만 `filtered` 로 바꿔 둔다.
    '상시'(always)와 종료일을 못 읽은 건은 건드리지 않는다 — 잘못 내리면 다시 올라올 길이 없다.
    출처가 기간을 연장하면 원문이 바뀌어 다음 수집이 다시 `normalized` 로 올린다.

    서버에서 종료일로 먼저 걸러(JSON 칸 조건) 내릴 건만 받는다 — 대기가 1,000건을 넘어도 한 번에 된다.
    """
    today, count = n.today(), 0
    cutoff = today.isoformat()
    for stage in ("normalized", "pending_detail"):
        try:
            rows = store.staging_select(
                stage,
                source,
                limit=limit,
                select="source_id,normalized,recruit_status",
                extra={"normalized->>application_end": f"lt.{cutoff}"},
            )
        except store.StoreError:
            # JSON 칸 조건을 못 쓰는 환경 — 많이 볼 수 없지만(limit) 같은 판정으로 이어서 처리한다
            rows = store.staging_select(stage, source, limit=limit, select="source_id,normalized,recruit_status")
        for r in rows:
            norm = r.get("normalized") or {}
            end = n.ymd(norm.get("application_end"))
            if not end or end >= today or norm.get("recruit_status") == "always":
                continue
            if r.get("recruit_status") == "closed":  # 이미 내려 둔 건
                continue
            store.staging_patch(
                source,
                r["source_id"],
                {
                    "normalized": {**norm, "recruit_status": "closed"},
                    "recruit_status": "closed",
                    "stage": "filtered",
                },
            )
            count += 1
    return count


def _reopen_upcoming(source: str) -> int:
    """'접수 예정' 이라 걸러 둔 건 중 접수 시작일이 된 것을 가공 대기로 되돌린다.
    증분 수집은 원문이 안 바뀐 건을 다시 보지 않아서, 그냥 두면 접수가 시작돼도 영영 걸러진 채다."""
    today, count = n.today(), 0
    rows = store.staging_select("filtered", source, limit=1000, recruit=["upcoming"], select="source_id,normalized")
    for r in rows:
        norm = r.get("normalized") or {}
        start, end = n.ymd(norm.get("application_start")), n.ymd(norm.get("application_end"))
        if start and start <= today and (not end or end >= today):
            norm = {**norm, "recruit_status": "open"}
            store.staging_patch(
                source, r["source_id"], {"normalized": norm, "recruit_status": "open", "stage": "normalized"}
            )
            count += 1
    return count


def _program_from_norm(norm: dict) -> NormalizedProgram:
    """staging.normalized(JSON) → NormalizedProgram. 날짜 칸은 date 로 되돌린다."""
    return NormalizedProgram(
        **{
            **{k: v for k, v in norm.items() if k in NormalizedProgram.__dataclass_fields__},
            **{
                k: n.ymd(norm.get(k))
                for k in ("application_start", "application_end", "registered_at", "source_updated_at")
            },
        }
    )


def _with_detail(ad: SourceAdapter, p: NormalizedProgram) -> tuple[NormalizedProgram, dict | None]:
    """상세 조회 + 병합. 응답 원본도 함께 돌려줘 raw_detail 로 보관한다."""
    detail = ad.fetch_detail(p.source_id) or {}
    return ad.merge_detail(p, detail), (detail or None)


# 변경 이력으로 남길 원문 칸 → 화면 이름
CHANGE_FIELDS = {
    "benefit_raw": "amount",
    "target_raw": "target",
    "criteria_raw": "target",
    "deadline_text": "deadline",
    "apply_raw": "apply_method",
}


def diff_normalized(old: dict, new: dict) -> list[dict]:
    """공개된 사업의 원문이 바뀌었을 때 바뀐 칸 전후 (공백만 다른 건 무시, 각 500자)."""
    out = []
    for key, field in CHANGE_FIELDS.items():
        a, b = (old.get(key) or "").strip(), (new.get(key) or "").strip()
        if " ".join(a.split()) != " ".join(b.split()):
            out.append({"field": field, "before": a[:500] or None, "after": b[:500] or None})
    return out


def _sample(p: NormalizedProgram) -> dict:
    return {
        "source_id": p.source_id,
        "name": p.name,
        "category": p.category,
        "region": f"{p.region} {p.district}".strip(),
        "recruit_status": p.recruit_status,
        "deadline": p.deadline_text,
        "updated": (p.source_updated_at or p.registered_at or "").__str__(),
        "url": p.url,
    }


def _kst_date(value) -> date | None:
    """저장된 시각(UTC ISO 등)을 **KST 날짜**로 — sync_state.last_success 는 UTC 로 적힌다.

    UTC 날짜를 그대로 쓰면 이른 아침 KST 실행(05:30 KST = 20:30 UTC 전날)에서 '오늘 수집했다'를 놓치고
    가드가 통하지 않는다.
    """
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).strip().replace("Z", "+00:00"))
    except ValueError:
        return n.ymd(value)  # 시각 없이 날짜만 적힌 예전 값
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=n.KST)
    return dt.astimezone(n.KST).date()


def already_collected_today(state: dict, source: str, today: date | None = None) -> bool:
    """이 출처를 **오늘(KST)** 이미 정상 수집했는가 — sync_state.last_success 로 본다.

    실패한 출처는 last_success 가 올라가지 않으므로(collect 가 last_error 만 적는다) 이 가드에 걸리지 않고
    다시 수집된다. 기간 지정(since) 모드·dry_run 은 부르는 쪽에서 걸러 낸다.
    """
    return _kst_date((state.get(source) or {}).get("last_success")) == (today or n.today())


def collect(
    source: str = "all",
    since: str | None = None,
    until: str | None = None,
    recruit: str = "open",
    dry_run: bool = False,
    max_details: int = 300,
    max_pages: int = 100,
    force: bool = False,
) -> dict:
    """① 수집 + ② 1차 가공 → staging.

    force=False(기본)면 오늘(KST) 이미 정상 수집한 출처는 건너뛴다 — 06:14 수동 실행 뒤 예약 크롱이
    또 돌아 복지로 중앙부처 API 하루 한도(100회)를 두 번 쓰던 일을 막는다(2026-12-06).
    정말로 한 번 더 받아야 하면 force=True(CLI `--force`) 로 부른다.
    """
    if recruit not in RECRUIT_MODES:
        raise ValueError(f"recruit 은 {list(RECRUIT_MODES)} 중 하나")
    allowed = RECRUIT_MODES[recruit]
    since_d, until_d = _parse_date(since), _parse_date(until)
    incremental = since_d is None
    state = {} if dry_run and not incremental else store.sync_get()
    report: dict = {
        "mode": "증분" if incremental else "기간지정",
        "recruit": recruit,
        "dry_run": dry_run,
        "force": force,
        "sources": [],
    }
    _usage_load()
    skipped: list[dict] = []  # 오늘 이미 수집해 건너뛴 출처 — 보고 상단에 모아 보인다

    for ad in adapters(source):
        if not force and incremental and already_collected_today(state, ad.name):
            st = state.get(ad.name) or {}
            skipped.append({"source": ad.name, "label": ad.label, "last_success": st.get("last_success")})
            report["sources"].append(
                {
                    "source": ad.name,
                    "label": ad.label,
                    "ok": True,
                    "skipped": "already_collected_today",
                    "last_success": st.get("last_success"),
                    "counts": {},
                    "api_calls": 0,
                }
            )
            continue
        # 상세조회 예산은 출처마다 — 그 출처의 오늘 남은 호출 수에서 목록 조회 몫을 남기고 쓴다
        left = http.remaining(ad.name)
        detail_budget = max_details if left is None else max(0, min(max_details, left - DETAIL_RESERVE))
        res = Counter()
        samples: list[dict] = []
        facility_notices: list[tuple[str, str, str]] = []  # (source_id, content_hash, 이름) — 스킵할 시설 안내
        notice_names: list[str] = []
        eff_since = since_d
        if incremental:
            last = (state.get(ad.name) or {}).get("last_success")
            # 저장된 날짜를 못 읽으면(None) 어제부터 — None - timedelta 오류 방지
            eff_since = ((n.ymd(last) if last else None) or n.today()) - timedelta(days=1)
        calls_before = http.CALLS[ad.name]
        entry = {
            "source": ad.name,
            "label": ad.label,
            "since": eff_since.isoformat() if eff_since else None,
            "until": until_d.isoformat() if until_d else None,
        }
        try:
            # 0) 이전 실행에서 상세조회를 못 한 건 먼저 이어서 처리
            if ad.has_detail and not dry_run and detail_budget > 0:
                # 이어서 처리할 때 보는 칸은 normalized(와 source_id)뿐이다 — 예전에는 select 기본값(`*`)이라
                # raw_detail(원문 HTML)·prev_normalized·refined 까지 함께 받았다. program_staging 은 39MB 규모라
                # 이 조회가 반복될수록 전송량이 그대로 늘었다(2026-12-12).
                for row in store.staging_select(
                    "pending_detail", ad.name, limit=detail_budget, select="source_id,normalized"
                ):
                    if detail_budget <= 0:
                        break
                    p = NormalizedProgram(
                        **{
                            **row["normalized"],
                            **{
                                k: n.ymd(row["normalized"].get(k))
                                for k in ("application_start", "application_end", "registered_at", "source_updated_at")
                            },
                        }
                    )
                    detail_budget -= 1
                    p, raw_detail = _with_detail(ad, p)
                    p = overrides.apply_manual_override(p)
                    stage = "normalized" if p.recruit_status in allowed else "filtered"
                    store.staging_patch(
                        ad.name,
                        p.source_id,
                        {
                            "normalized": p.to_json(),
                            "raw_detail": raw_detail,
                            "stage": stage,
                            "recruit_status": p.recruit_status,
                        },
                    )
                    res["resumed_detail"] += 1
                    res[f"→{stage}"] += 1

            if not dry_run and "open" in allowed:
                # 마감된 건을 대기에서 먼저 내린 다음, 접수가 시작된 건을 다시 올린다
                res["expired_pending"] += _expire_pending(ad.name)
                res["reopened_upcoming"] += _reopen_upcoming(ad.name)

            # 1) 목록 수집 + 기간 필터
            items = []
            for item in ad.iter_items(recruit, eff_since, max_pages):
                d = ad.item_date(item)
                if until_d and d and d > until_d:
                    res["skip_after_until"] += 1
                    continue
                items.append((item, d))
            res["listed"] = len(items)

            existing = {} if dry_run else store.staging_existing(ad.name, [ad.item_id(i) for i, _ in items])
            if not dry_run:
                # 지문 계산 규칙이 바뀌면 비공개 대기 행(정규화 완료·2차 가공 완료·보류)의 저장 해시가 달라진다.
                # 내용이 그대로인 행까지 대기열로 다시 올리지 않도록, 해시가 다른 비공개 행의 1차 가공본만 그때 받아 온다
                # (공개 글은 staging_existing 이 이미 normalized 를 붙여 온다 — 2026-12-26 PR #193 후속).
                stale_ids = []
                for item, _ in items:
                    ex = existing.get(ad.item_id(item))
                    if (
                        ex
                        and ex.get("stage") not in ("published", "pending_detail")
                        and not ex.get("normalized")
                        and ex.get("content_hash") != n.content_hash(ad.content_key(item))
                    ):
                        stale_ids.append(ad.item_id(item))
                if stale_ids:
                    for sid_key, row_ex in store.staging_normalized_raw(ad.name, stale_ids).items():
                        ex = existing.get(sid_key)
                        if ex and row_ex.get("normalized"):
                            ex["normalized"] = row_ex["normalized"]
                            if row_ex.get("raw_detail"):
                                ex["raw_detail"] = row_ex["raw_detail"]
            rows = []
            changed_published: list[tuple[str, dict]] = []  # (source_id, 이전 normalized) — 변경 이력용
            # 마감된 신규 공고를 수집에서 거를지 — recruit=all 처럼 마감까지 보는 모드에서는 그대로 둔다
            skip_closed = "closed" not in allowed
            reparse_left = MAX_REPARSE_PER_SOURCE  # 이번 실행에서 다시 맞춰 볼 공개 글 수(출처당)
            for item, d in items:
                sid = ad.item_id(item)
                h = n.content_hash(ad.content_key(item))  # 조회수·수정일시 같은 변동 값은 빼고 비교
                old = existing.get(sid)
                p: NormalizedProgram | None = None
                raw_detail = None
                reparsed = False  # 지문이 그대로여서 파싱 규칙 재적용으로 다시 맞춘 건(_reparsed)
                if old and old["content_hash"] == h and old["stage"] != "pending_detail":
                    # 원문 지문은 그대로여도 파싱 규칙이 좋아지면 값이 달라진다 — 공개된 글은 지금 규칙으로 다시 맞춘다.
                    if reparse_left > 0:
                        p = _reparsed(ad, item, old)
                    if p is None:
                        res["unchanged"] += 1
                        continue
                    reparse_left -= 1
                    raw_detail = old.get("raw_detail")
                    res["reparsed"] += 1
                    reparsed = True
                if p is None:
                    p = ad.to_normalized(item)
                    if old and old.get("raw_detail") and not ad.has_detail:
                        # 수집 때 상세를 부르지 않는 출처(정부24)인데 예전에 상세로 보강해 둔 건 — 보관한 상세를 다시 합쳐 같은 모양으로 비교한다
                        raw_detail = old["raw_detail"]
                        p = ad.merge_detail(p, raw_detail)
                    # 사람이 확인한 수동 보정 — 원문이 계속 상시를 줄 때도 보정값을 유지한다 (2026-12-24)
                    p = overrides.apply_manual_override(p)
                # 목록 단계에서 종료일을 아는 공고는 바로 거른다 — 이미 마감된 신규 공고는 대기열에 넣지 않는다.
                # 가공·공개되지 않을 글이 대기열 자리와 상세조회 한도를 쓰기 때문(2026-12-04).
                # 이미 공개된 글은 종료일만 채워 마감 정리(cleanup_expired)가 내리게 한다.
                if skip_closed and _is_closed(p):
                    res["skip_closed"] += 1
                    if not dry_run and old and old.get("stage") == "published":
                        res["closed_published"] += _close_published(ad.name, sid, p.application_end)
                    continue
                # 목록 단계에서 모집상태가 확정된 출처는 바로 거른다
                if not p.needs_detail and p.recruit_status not in allowed:
                    res["filtered_recruit"] += 1
                    if not dry_run:
                        rows.append(_staging_row(p, item, h, "filtered", d))
                        if old and old.get("stage") == "published" and p.recruit_status == "closed":
                            res["closed_published"] += _close_published(ad.name, sid, p.application_end)
                    continue
                if p.needs_detail:
                    if dry_run:
                        if len(samples) < 3:
                            p, _ = _with_detail(ad, p)
                        res["would_fetch_detail"] += 1
                    elif detail_budget > 0:
                        detail_budget -= 1
                        p, raw_detail = _with_detail(ad, p)
                        p = overrides.apply_manual_override(p)
                    else:
                        rows.append(_staging_row(p, item, h, "pending_detail", d))
                        res["pending_detail"] += 1
                        continue
                    if not p.needs_detail and p.recruit_status not in allowed:
                        res["filtered_recruit"] += 1
                        if not dry_run:
                            rows.append(_staging_row(p, item, h, "filtered", d, raw_detail))
                            if old and old.get("stage") == "published" and p.recruit_status == "closed":
                                res["closed_published"] += _close_published(ad.name, sid, p.application_end)
                        continue
                    # 상세를 읽어 보니 이미 끝난 모집 — 종료일을 몰라 목록에서 못 걸렀을 뿐이라 여기서 버린다
                    if skip_closed and _is_closed(p):
                        res["skip_closed"] += 1
                        if not dry_run and old and old.get("stage") == "published":
                            res["closed_published"] += _close_published(ad.name, sid, p.application_end)
                        continue
                if old and old.get("normalized"):
                    new_norm = p.to_json()
                    if old.get("stage") == "published":
                        # 목록 지문만 달라졌거나(출처가 수정일만 올림), 지문이 바뀌어 다시 읽었어도 내용 변경 칸
                        # (CHANGE_FIELDS)이 하나도 안 바뀌었으면 글은 그대로 두고 지문·원문만 맞춘다.
                        # (2026-11-11 음성군 건 · 2026-12-24 시흥시 5건: changes: [] 인 갱신이 매일 반복, 대기열 5칸 점유)
                        # 파싱 규칙 재적용(_reparsed)으로 달라진 건 지문이 그대로여도 재큐한다.
                        untouched = _same_content(old["normalized"], new_norm) or (
                            not reparsed and not diff_normalized(old["normalized"], new_norm)
                        )
                    else:
                        # 비공개 대기 행(정규화 완료·2차 가공 완료·보류) — 지문 규칙 변경으로 해시만 달라졌고
                        # 1차 가공 결과가 통째로 같으면 그 행을 대기열로 다시 올리지 않고 지문·원문만 맞춘다.
                        # 공개 글과 달리 변경 칸 부분 비교는 쓰지 않는다 — 내용이 진짜 달라졌으면 1차 가공본을 새로 써야 한다.
                        untouched = not reparsed and _same_content(old["normalized"], new_norm)
                    if untouched:
                        res["touched_only"] += 1
                        if not dry_run:
                            store.staging_patch(ad.name, sid, {"content_hash": h, "raw": item})
                        continue
                    if old.get("stage") == "published":
                        # 공개 중인 사업의 원문이 바뀜 → 재가공 대기로 돌아간다. 변경 이력은 publish 가 본문을 갱신할 때 남긴다
                        changed_published.append((sid, old["normalized"]))
                        res["changed_published"] += 1 if diff_normalized(old["normalized"], new_norm) else 0
                res["changed" if old else "new"] += 1
                res[f"status:{p.recruit_status}"] += 1
                if len(samples) < 3:
                    samples.append(_sample(p))
                if not dry_run:
                    rows.append(_staging_row(p, item, h, "normalized", d, raw_detail))
                    # 시설 이용료 감면 안내만 적힌 공고 — 글을 쓸 내용이 없고 대기열 자리만 차지한다.
                    # stage 를 'skipped' 로 내려 다음 대기열에 나오지 않게 하고, 왜 뺐는지도 남긴다(2026-12-01).
                    if n.is_facility_notice(p.to_json()):
                        facility_notices.append((sid, h, p.name))
            if rows:
                store.staging_upsert(rows)
            for sid, h, notice_name in facility_notices:
                try:
                    if store.staging_skip(ad.name, sid, h, reason=n.FACILITY_NOTICE_REASON):
                        res["skipped_facility_notice"] += 1
                except Exception:  # noqa: BLE001 — 스킵 기록 실패로 수집 전체를 실패로 만들지 않는다
                    res["facility_notice_error"] += 1
                if len(notice_names) < 10:
                    notice_names.append(notice_name)
            facility_notices.clear()
            if changed_published and not dry_run:
                # 이전 원문을 보관해 두고, publish 때 새 원문과 비교해 이력을 남긴다
                for sid, prev in changed_published:
                    store.staging_patch(ad.name, sid, {"prev_normalized": prev})
            if not dry_run and until_d is None:
                store.sync_set(
                    ad.name, {"last_success": store.now_iso(), "last_since": entry["since"], "last_error": None}
                )
            entry["ok"] = True
        except Exception as e:  # noqa: BLE001 — 한 출처 실패해도 나머지 계속
            entry["ok"] = False
            entry["error"] = str(e)
            if not dry_run:
                try:
                    store.sync_set(ad.name, {"last_error": str(e)[:500]})
                except Exception:  # noqa: BLE001
                    pass
        entry["counts"] = dict(res)
        if notice_names:
            entry["facility_notices"] = notice_names
        entry["api_calls"] = http.CALLS[ad.name] - calls_before
        entry["used_today"], entry["remaining_today"] = http.used_today(ad.name), http.remaining(ad.name)
        entry["detail_budget_left"] = detail_budget
        entry["samples"] = samples
        report["sources"].append(entry)
    _usage_save()
    if skipped:
        report["skipped_sources"] = skipped
    if not dry_run:
        # 지역 표기 보정 — 전국 제도가 지자체 창구 때문에 지역이 붙은 글을 매일 함께 바로잡는다.
        # 수집이 실패해도 다른 할 일은 끝났으니 여기서 예외를 삼킨다(보고에만 남긴다).
        try:
            repair = repair_national_regions(dry_run=False)
            if repair.get("fixed"):
                report["region_repair"] = repair
        except Exception as e:  # noqa: BLE001 — 보정 실패로 수집 전체를 실패로 만들지 않는다
            report["region_repair"] = {"error": str(e)[:200]}
    return report


def _record_changes(program_id: str, prev: dict | None, now: dict) -> int:
    """publish 가 공개 중인 사업의 본문을 갱신할 때, 보관해 둔 이전 원문과 비교해 program_changes 에 남긴다."""
    if not prev:
        return 0
    rows = [{"program_id": program_id, **c} for c in diff_normalized(prev, now)]
    if rows:
        store.changes_insert(rows)
    return len(rows)


def staging_status() -> dict:
    rows = store.staging_counts()
    by = Counter((r["source"], r["stage"]) for r in rows)
    out: dict = {}
    for (src, stage), c in sorted(by.items()):
        out.setdefault(src, {})[stage] = c
    return {"total": len(rows), "by_source": out}


def _trim(v):
    if isinstance(v, str) and len(v) > TEXT_LIMIT:
        return v[:TEXT_LIMIT] + " …(이하 생략)"
    return v


def _item_for_refine(p: dict) -> dict:
    """가공용 항목 — 긴 칸은 자르고, 잘린 칸 이름을 truncated 로 알려 준다 (가공자가 refine_notes 에 남기게)."""
    item = {k: _trim(v) for k, v in p.items() if k != "needs_detail"}
    cut = [k for k, v in p.items() if isinstance(v, str) and len(v) > TEXT_LIMIT]
    if cut:
        item["truncated"] = cut
    return item


# ── 서식·공고문 첨부 → 원문 전문(저장본) → 2차 가공 재료 ────────────────────────
# 복지로 공고는 본문이 짧고 실제 조건·서류·금액이 첨부(서식·조례)에만 적힌 경우가 많다.
# 첨부에서 꺼낸 본문은 **자르지 않고** program_sources(migration 036)에 조각으로 저장하고, 2차 가공 대기열
# (guide_next·staging_next·guide_detail_next·피클 내보내기)은 그 저장본에서
#   forms               [{name, url}]  — 상세 페이지의 다운로드 버튼이 쓸 목록
#   source_info         {id, chars, parts, files, truncated} — 전문의 크기와 파일별 결과
#   source_parts        [{n, receipt, text}] — 전문을 PART_CHARS 로 나눈 조각 (core/source.py)
#   attachment_warnings 못 읽은 파일과 이유(예외 대신 기록 — 대기열 전체가 멈추지 않게)
# 를 만들어 준다. 저장본이 없으면 그때 내려받아 저장한다. 대기열에서 TEXT_LIMIT 로 잘리는 긴 원문 칸도
# 전문에 통째로 넣어, AI 가 조각으로 끝까지 읽게 한다. 규칙은 docs/refine-rules.md 6항-2 (거기의 attachment_text 가 source_parts 다).
ATTACH_TIMEOUT = 25  # 초 — 복지로 파일은 보통 1MB 미만이라 20~30초면 충분하다
# 대기열 한 번(최대 30건)이 첨부 다운로드로 오래 붙잡히지 않게 — 호출마다 되돌린다
ATTACH_CALL_FILES = 20
ATTACH_CALL_SECONDS = 45.0
BUDGET_CHARS = 300_000  # 한 묶음(대기열 호출 하나·대기열 파일 하나)에 싣는 원문 글자 수 예산
INLINE_CHARS = 20_000  # MCP 응답 하나에 바로 싣는 원문 글자 수 — 나머지 조각은 refine_source 로 받는다
_ATTACH_BUDGET = {"files": ATTACH_CALL_FILES, "until": time.monotonic() + ATTACH_CALL_SECONDS, "started": False}
_ATTACHMENT_CACHE: dict[str, attach.Extraction] = {}

# 두 경로(MCP·피클)가 같이 받는 읽기 지침 — 대기열 응답·refine_spec·pending_refine.json 에 그대로 실린다
SOURCE_HOW = (
    "원문 전문은 source_parts 에 조각으로 온다 — 첨부 본문 전체와, original 에서 8,000자로 잘린 칸(truncated)의 전체다 "
    "(규칙 6-2 의 attachment_text 가 이것이다). 1번부터 끝까지 **전부** 읽는다. 조각마다 자격·제외·금액·일정·서류·절차·주의를 "
    "메모하고, 다 읽은 뒤 합쳐서 쓴다. 뒤 조각(별표·붙임·정정)이 앞과 다르면 뒤를 따른다. "
    "원문을 통째로 옮기지 않는다 — 표는 신청자에게 필요한 수치만, 해설 칸·길이 한도는 그대로다. "
    "text 없이 {n} 만 온 조각은 MCP refine_source(source_info.id, n) 으로 받는다. "
    "저장할 때 읽은 조각의 receipt 를 순서대로 그 항목의 receipts 에 넣는다 — 하나라도 빠지면 저장이 거절된다. "
    "source_info.files 에 ok=false 인 파일은 읽지 못한 것이다 — 그 내용을 지어내지 않는다."
)


def _reset_attachment_budget(files: int = ATTACH_CALL_FILES, seconds: float = ATTACH_CALL_SECONDS) -> None:
    """대기열 호출 하나가 쓸 첨부 다운로드 예산을 되돌린다 (staging_next·guide_next 등 진입점에서)."""
    _ATTACH_BUDGET["files"] = files
    _ATTACH_BUDGET["until"] = time.monotonic() + seconds
    _ATTACH_BUDGET["started"] = False


def _fetch_source(forms: list[dict], *, timeout: float = ATTACH_TIMEOUT) -> dict | None:
    """서식 링크에서 본문을 **자르지 않고** 꺼낸다 — {"text", "meta"}. 호출 예산이 모자라 다 못 읽었으면 None.

    내려받기·파싱 실패는 meta 의 warning 으로만 남긴다(ok=false — 대기열은 그대로 나가고, 리필 ① 이 REFILL_TRIES 번까지 다시 받는다).
    이름이 같고 확장자만 다른 파일(같은 문서의 hwp·pdf)은 하나만 읽는다 — 앞의 것을 못 읽었으면 다음 것을 읽는다.
    이 호출에서 처음 내려받는 글은 예산을 넘겨도 끝까지 읽는다 — 한 글이 예산보다 커도 호출마다 한 건은 나아간다.
    같은 프로세스 안에서 같은 주소를 여러 번 받지 않도록 기억한다(끊긴 글을 다음 호출이 이어서 읽는다).
    용량은 attachments.fetch_attachment 가 8MB 에서 막고, 글자 수는 폭주 방지 상한(core/source.py)만 둔다.
    """
    first = not _ATTACH_BUDGET["started"]
    blocks: list[str] = []
    meta: list[dict] = []
    read: set[str] = set()  # 본문을 얻은 문서 이름(확장자 제외)
    total = 0
    for form in forms[: full.MAX_FILES]:
        url = form["url"]
        label = form.get("name") or "서식"
        stem = label.rsplit(".", 1)[0]
        if stem in read:
            continue
        # full: 옛 한도(파일 2개·12,000자·합계 20,000자)가 아니라 새 방식으로 처리한 파일이라는 표시
        entry: dict = {"name": label, "url": url, "chars": 0, "ok": False, "full": True}
        result = _ATTACHMENT_CACHE.get(url)
        if result is None:
            if not first and (_ATTACH_BUDGET["files"] <= 0 or time.monotonic() > _ATTACH_BUDGET["until"]):
                return None
            _ATTACH_BUDGET["files"] -= 1
            _ATTACH_BUDGET["started"] = True
            try:
                got = attach.fetch_attachment(url, timeout=timeout)
                # 추출 단계에서는 자르지 않는다 — 상한은 아래에서 한 번만 적용하고 truncated 로 남긴다
                result = attach.extract_text(got.name or label, got.data, max_chars=10**9)
            except attach.AttachmentError as error:
                meta.append({**entry, "warning": str(error)})
                continue
            except Exception as error:  # noqa: BLE001 — 예상 밖 오류도 파일 하나에서 멈추게 한다
                meta.append({**entry, "warning": type(error).__name__})
                continue
            if len(_ATTACHMENT_CACHE) > 32:  # 호출 몇 번이 지나면 필요 없다 — 무한히 들고 있지 않는다
                _ATTACHMENT_CACHE.clear()
            _ATTACHMENT_CACHE[url] = result
        text = result.text.strip()
        room = min(full.MAX_TEXT_CHARS, full.MAX_ATTACHMENT_CHARS - total)
        if len(text) > room:
            text = text[:room]
            entry["truncated"] = True
        entry["chars"] = len(text)
        entry["ok"] = bool(text)
        if result.warnings:
            entry["warning"] = " / ".join(result.warnings)
        meta.append(entry)
        if text:
            read.add(stem)
            total += len(text)
            blocks.append(f"[{label}]\n{text}")
    return {"text": "\n\n".join(blocks), "meta": meta}


def _source_plan(norm: dict) -> tuple[list[dict], list[tuple[str, str]], str]:
    """그 글에서 전문으로 읽을 것 — (서식, 대기열에서 잘리는 긴 칸, 그 둘의 지문). 읽을 것이 없으면 지문은 ""."""
    forms = n.parse_forms((norm.get("extra") or {}).get("forms"))[: full.MAX_FILES]
    long = [(k, v) for k, v in norm.items() if isinstance(v, str) and len(v) > TEXT_LIMIT]
    # 조각 크기도 지문에 넣는다 — PART_CHARS 를 바꾸면 저장본을 다시 만든다
    basis = n.content_hash([full.PART_CHARS, [f["url"] for f in forms], long]) if forms or long else ""
    return forms, long, basis


def _sources_known(pairs: list[tuple[str, str]]) -> dict[tuple[str, str], dict]:
    """전문 저장본의 표시 칸(본문 제외) — 대기열 한 번에 출처별 한 요청으로 읽는다."""
    by_src: dict[str, list[str]] = {}
    for src, sid in pairs:
        if src and sid:
            by_src.setdefault(src, []).append(sid)
    return {(src, sid): row for src, ids in by_src.items() for sid, row in store.sources_meta(src, ids).items()}


def _load_source(
    src: str, sid: str, norm: dict, known: dict | None, published: bool = False, retry: list[dict] | None = None
) -> dict | None:
    """그 글의 전문 저장본 {"parts", "meta"} — 없거나 원문(서식 목록·긴 칸)이 달라졌으면 그때 읽어 저장한다.

    호출 예산이 모자라 첨부를 다 못 읽었으면 None — 저장하지 않고, 다음 호출이 이어서 한다.
    published: 이미 공개된 글. 읽을 것이 없어도 빈 저장본을 남기고(원문 리필이 다시 보지 않게),
    새로 채운 전문에 본문이 있으면 리필 표시(refill)를 켠다 — AI 가 아직 끝까지 읽지 못한 글이다.
    retry: 리필 ① 이 넘기는 지금 저장본의 meta — 못 읽은 파일의 시도 횟수를 잇고, 다시 받을 파일이 남은 글은 리필 표시를 켜지 않는다.
    """
    forms, long, basis = _source_plan(norm)
    if known and known.get("basis") == basis:
        if not known.get("chars"):
            return {"parts": [], "meta": known.get("meta") or []}
        row = store.source_get(src, sid, "parts,meta")
        if row:
            return row
    if not basis and not known and not published:
        return {"parts": [], "meta": []}  # 읽을 것도 저장본도 없는 대기 글 — DB 를 건드리지 않는다
    got = _fetch_source(forms) if forms else {"text": "", "meta": []}
    if got is None:
        return None
    if retry is not None:
        full.count_tries(got["meta"], retry)
    blocks = [f"[원문 {k}]\n{v}" for k, v in long] + ([got["text"]] if got["text"] else [])
    parts = full.parts(f"{src}:{sid}", "\n\n".join(blocks))
    chars = sum(len(p["text"]) for p in parts)
    store.source_upsert(
        {
            "source": src,
            "source_id": sid,
            "parts": parts,
            "meta": got["meta"],
            "receipts": [p["receipt"] for p in parts],
            "chars": chars,
            "basis": basis,
            "refill": published and chars > 0 and (retry is None or full.is_full({"meta": got["meta"]})),
        }
    )
    return {"parts": parts, "meta": got["meta"]}


def _with_source(
    src: str, sid: str, norm: dict, item: dict, known: dict | None = None, published: bool = False
) -> bool:
    """대기열 항목에 forms·source_info·source_parts 를 더한다 — 읽을 것이 없는 글은 아무것도 바꾸지 않는다.

    첨부를 다 못 읽었으면(호출 예산) False — 그 글은 이번 묶음에서 빼고 다음 호출로 미룬다.
    """
    forms = n.parse_forms((norm.get("extra") or {}).get("forms"))
    if forms:
        item["forms"] = forms
    if not (src and sid):
        return True
    row = _load_source(src, sid, norm, known, published)
    if row is None:
        return False
    if row["parts"] or row["meta"]:
        item["source_info"] = {"id": f"{src}:{sid}", **full.info(row["parts"], row["meta"])}
        item["source_parts"] = row["parts"]
        warnings = [f"{m.get('name')}: {m['warning']}" for m in row["meta"] if m.get("warning")]
        if warnings:
            item["attachment_warnings"] = warnings
    return True


class _SourceBudget:
    """묶음 하나의 원문 글자 수 예산 — take 가 False 면 거기서 묶음을 끊는다. 최소 1건은 담는다."""

    def __init__(self, chars: int):
        self.limit = chars
        self.used = 0
        self.count = 0

    def take(self, item: dict) -> bool:
        chars = (item.get("source_info") or {}).get("chars") or 0
        if self.count and self.used + chars > self.limit:
            return False
        self.used += chars
        self.count += 1
        return True


def _inline(items: list[dict], inline_chars: int | None) -> None:
    """MCP 응답용 — 앞에서부터 inline_chars 자까지만 조각 본문·확인표를 싣고, 나머지는 {"n": k} 만 남긴다.

    확인표는 본문과 함께만 나간다 — 남은 조각은 refine_source 로 받아야 확인표를 얻는다.
    None 이면(대기열 파일) 모든 조각을 그대로 둔다.
    """
    if inline_chars is None:
        return
    left = inline_chars
    for it in items:
        if not it.get("source_parts"):
            continue
        out = []
        for p in it["source_parts"]:
            if "text" in p and len(p["text"]) <= left:
                left -= len(p["text"])
                out.append(p)
            else:
                if "text" in p:  # 여기서부터는 번호만 — 뒤 조각이 앞 조각보다 먼저 실리지 않게 남은 몫을 비운다
                    left = 0
                out.append({"n": p["n"]})
        it["source_parts"] = out


def _source_report(budget: _SourceBudget, deferred: int, items: list[dict]) -> dict:
    """대기열 결과에 붙이는 원문 칸 — 이번 묶음에 실은 글자 수, 첨부를 다 못 읽어 미룬 건수, 읽기 지침."""
    return {
        "source_chars": budget.used,
        **({"source_deferred": deferred} if deferred else {}),
        **({"source_how": SOURCE_HOW} if any(it.get("source_parts") for it in items) else {}),
    }


def receipts_problem(src: str, sid: str, receipts: object) -> str | None:
    """저장 전 검사 — 지금 저장본의 **모든 조각** 확인표가 순서대로 왔는가. 문제없으면 None.

    MCP 저장 도구(staging_save_refined·guide_save)와 피클 반영(exchange.apply_payload)이 같이 쓴다.
    조각이 없으면(첨부 본문 없음·036 전 DB) 검사하지 않는다.
    """
    want = (store.source_get(src, sid, "receipts") or {}).get("receipts") or []
    return full.receipts_problem(want, receipts)


# 해설에서 **원문이 아니라 후기에서 나오는 칸** — 이 칸만 고친 저장(후기 재확인·회원 후기 반영)은 확인표를 보지 않는다.
# forms 는 원문 서식 목록 그대로라 AI 가 쓰는 칸이 아니다.
GUIDE_KEYS_NOT_FROM_SOURCE = (
    "reviews",
    "tips",
    "site_tips",
    "reviews_checked",
    "community_reviews_checked",
    "pitfalls",
    "mistakes",
    "forms",
)


def guide_receipts_problem(row: dict, guide: dict, patch: object, receipts: object) -> str | None:
    """해설 저장 전 검사 — 원문을 보고 쓰는 칸이 바뀌었으면 확인표를 본다 (guide_save 와 피클 guides[] 가 같이 쓴다).

    row: 지금 글 {guide, source, source_id}. patch 가 있으면 그 칸만, 없으면 해설 전체를 지금 것과 비교한다.
    """
    src, sid = row.get("source"), row.get("source_id")
    if not (src and sid):
        return None
    current = row.get("guide") or {}
    keys = set(patch) if isinstance(patch, dict) else {*guide, *current}
    if not any(guide.get(k) != current.get(k) for k in keys - set(GUIDE_KEYS_NOT_FROM_SOURCE)):
        return None
    return receipts_problem(src, sid, receipts)


def source_part(id: str, part: int) -> dict:  # noqa: A002 — MCP 도구 인자 이름(자매 저장소와 같다)
    """전문의 조각 하나 — {"id", "n", "of", "receipt", "text"}. 대기열 응답에 본문 없이 온 조각을 받는다."""
    src, _, sid = str(id).partition(":")
    parts = (store.source_get(src, sid, "parts") or {}).get("parts") or []
    if not 1 <= part <= len(parts):
        hint = f" ({store.SOURCES_MIGRATION_HINT})" if store.sources_missing() else ""
        return {"id": id, "of": len(parts), "error": f"조각 {part} 이 없다 — 저장본의 조각은 {len(parts)}개{hint}"}
    p = parts[part - 1]
    return {"id": id, "n": p["n"], "of": len(parts), "receipt": p["receipt"], "text": p["text"]}


def _published_sources() -> list[tuple[dict, dict | None]]:
    """공개 글과 그 전문 저장본의 표시 칸(없으면 None) — 조회수 높은 순. 리필 ①·② 가 같은 목록에서 고른다."""
    rows = store.programs_published_keys()
    known = _sources_known([(r["source"], r["source_id"]) for r in rows])
    return [(r, known.get((r["source"], r["source_id"]))) for r in rows]


def source_refill(limit: int = 10, budget: float = 240.0, dry_run: bool = False) -> dict:
    """리필 ① 원문 채우기 — 전문 저장본이 없는 공개 글의 첨부를 내려받아 저장한다. 조회수 높은 글부터.

    한 번 실행은 limit 건·budget 초만큼만 하고 멈춘다. 상태는 DB(program_sources)에 남아 다음 실행이 이어서 한다 —
    결과의 remaining 이 0 이 될 때까지 돌리면 된다. 출처 API 는 부르지 않는다(staging 에 저장된 서식 주소만 받는다 —
    하루 호출 한도와 무관). 본문이 채워진 글은 refill 표시가 켜져 리필 ②(requeue_published(reason="full_source"))의 대상이 된다.
    못 읽은 파일이 있는 글은 REFILL_TRIES 번까지 다시 받는다 — 그동안은 덜 채워진 글로 남고(결과의 retry) 리필 ② 에 오르지 않는다.
    """
    pairs = _published_sources()
    if store.sources_missing():
        return {"error": store.SOURCES_MIGRATION_HINT}
    todo = [(r, row) for r, row in pairs if not full.is_full(row)]
    todo.sort(key=lambda pair: pair[1] is not None)  # 한 번 실패한 글은 아직 시도 안 한 글 뒤 (그 안에서는 조회수 순)
    picked = todo[: max(1, min(limit, 100))]
    by_src: dict[str, list[str]] = {}
    for r, _ in picked:
        by_src.setdefault(r["source"], []).append(r["source_id"])
    norms = {
        (src, sid): norm for src, ids in by_src.items() for sid, norm in store.staging_normalized(src, ids).items()
    }
    _reset_attachment_budget(files=len(picked) * full.MAX_FILES, seconds=budget)
    done: list[dict] = []
    for r, before in picked:
        if dry_run:
            done.append({"name": r["name"]})
            continue
        norm = norms.get((r["source"], r["source_id"])) or {}
        row = _load_source(r["source"], r["source_id"], norm, None, True, (before or {}).get("meta") or [])
        if row is None:  # 시간 예산을 다 썼다 — 여기서 멈추고 다음 실행이 이어서 한다
            break
        summary = full.info(row["parts"], row["meta"])
        failed = [f["name"] for f in summary["files"] if not f.get("ok")]
        retry = {} if full.is_full(row) else {"retry": True}
        done.append({"name": r["name"], "chars": summary["chars"], **({"failed": failed} if failed else {}), **retry})
    filled = 0 if dry_run else sum(1 for d in done if not d.get("retry"))
    return {
        "dry_run": dry_run,
        "filled": filled,
        "failed": [d["name"] for d in done if d.get("failed")],
        "retry": [d["name"] for d in done if d.get("retry")],  # 못 읽은 파일이 있어 다음 실행이 다시 받는 글
        "remaining": len(todo) - filled,
        # 전문은 채워졌지만 AI 가 아직 끝까지 읽고 다시 쓰지 않은 공개 글 — 리필 ② 대상 (이번에 채운 글은 다음 실행부터 센다)
        "refill_pending": sum(1 for _, row in pairs if full.is_full(row) and (row or {}).get("refill")),
        "items": done,
    }


def staging_next(
    limit: int = 10,
    source: str | None = None,
    recruit: str = "all",
    budget_chars: int = BUDGET_CHARS,
    inline_chars: int | None = None,
) -> dict:
    """공개 중인 글의 원문이 바뀐 건(update_of 가 붙는다)을 먼저, 그 다음 새 건을 돌려준다.
    update_of.changes 는 무엇이 바뀌었는지, update_of.previous_refined 는 지금 사이트에 실린 가공본 —
    바뀐 칸만 고치고 guide(후기·팁 포함)는 이어 쓴다.

    원문 전문(source_parts)의 글자 합이 budget_chars 를 넘으면 거기서 묶음을 끊는다(최소 1건) — 남은 건은 다음 호출에 나온다.
    inline_chars 를 주면(MCP) 그 글자 수까지만 조각 본문을 싣고 나머지는 refine_source 로 받게 한다.

    각 묶음 안의 순서는 Actions `export-pending` 과 같다 — **최근 등록·수정 공고 먼저 + 수요(조회수) 높은 것 먼저**
    (core/priority.py). 한 대기열을 두 곳에서 볼 때 같은 순서가 되게 하려고 같은 함수를 쓴다."""
    limit = max(1, min(limit, 30))
    _reset_attachment_budget()
    rc = None if recruit == "all" else sorted(RECRUIT_MODES[recruit])
    cols = "source,source_id,normalized,prev_normalized,refined,item_date,collected_at"
    # 순서를 매긴 뒤에 limit 만큼만 고른다 — 서버에서 먼저 limit 으로 자르면 그 안에서만 정렬하게 된다
    scan = max(limit * 3, limit + 20)

    def fetch(extra: dict[str, str]) -> list[dict]:
        return priority.sort(
            store.staging_select(
                "normalized",
                source,
                limit=scan,
                recruit=rc,
                select=cols,
                order="item_date.desc.nullslast,collected_at.desc",
                extra=extra,
            )
        )

    changed = _without_notices(fetch({"prev_normalized": "not.is.null"}))[:limit]
    fresh = (
        _without_notices(fetch({"prev_normalized": "is.null"}))[: limit - len(changed)] if len(changed) < limit else []
    )
    # 이어 쓸 기준은 staging 의 옛 가공본이 아니라 **지금 사이트에 실린 글**(programs)이다.
    # 재수집이 staging.refined 를 비우고(_staging_row), guide_save 는 programs 만 고치기 때문 — staging 쪽은 비었거나 낡았다.
    live: dict[tuple[str, str], dict] = {}
    by_src: dict[str, list[str]] = {}
    for r in changed:
        by_src.setdefault(r["source"], []).append(r["source_id"])
    for src, ids in by_src.items():
        for sid, row in store.programs_live(src, ids).items():
            live[(src, sid)] = {("title" if k == "name" else k): v for k, v in row.items() if k != "source_id"}
    known = _sources_known([(r["source"], r["source_id"]) for r in changed + fresh])
    budget = _SourceBudget(budget_chars)
    deferred = 0
    items = []
    for r in changed + fresh:
        item = _item_for_refine(r["normalized"])
        key = (r["source"], r["source_id"])
        if not _with_source(*key, r["normalized"], item, known.get(key)):
            deferred += 1  # 첨부를 다 못 읽었다 — 다음 호출이 이어서 읽는다
            continue
        if not budget.take(item):
            break
        if r.get("prev_normalized"):
            changes = diff_normalized(r["prev_normalized"], r["normalized"])
            item["update_of"] = {
                # rules: 원문은 그대로, 가공 규칙이 바뀌어 다시 쓰는 건 (requeue_published 가 표시를 남긴다).
                # full_source: 원문은 그대로, 전문을 끝까지 읽고 다시 쓰는 건 (requeue_published(reason="full_source")).
                # source 인데 changes 가 비었으면 추적하는 칸(대상·금액·기간·신청) 밖(연락처·서류 등)이 바뀐 것
                "reason": r["prev_normalized"].get("_requeue") or "source",
                "changes": changes,
                "previous_refined": live.get(key) or r.get("refined"),
            }
        items.append(item)
    _inline(items, inline_chars)
    remaining = len(store.staging_select("normalized", source, limit=1000, select="source_id"))
    return {
        "count": len(items),
        "updates": sum(1 for it in items if it.get("update_of")),
        "remaining_including_these": remaining,
        **_source_report(budget, deferred, items),
        "items": items,
    }


def _without_notices(rows: list[dict]) -> list[dict]:
    """시설 이용료 감면 안내만 적힌 공고는 대기열에서 뺀다 — 대기열 칸을 실제 사업에 넘긴다.

    collect 가 새로 수집한 건은 stage='skipped' 로 내리지만, 그 전에 이미 normalized 로 쌓인 건은
    여기서 걸러야 대기열(기본 30건)을 차지하지 않는다. DB 는 건드리지 않는다(대기열 만드는 단계는 읽기만 한다).
    """
    return [r for r in rows if not n.is_facility_notice(r.get("normalized") or {})]


# ── 첨부 원문 덤프 가드 (2026-12-05) ─────────────────────────
# content_html 을 LLM 으로 다시 쓰지 않고 첨부 글자를 그대로 넣으면, 한 문단 8,000자·목차 점선·
# 쪽 번호·파일명 머리가 그대로 공개된다(교원모아에서 실제 29건 중 7건). 복지모아는 2차 가공이
# 본문을 새로 쓰므로 지금은 0건이지만, 어느 경로로 들어와도 같은 규칙으로 막는다.
DUMP_PARAGRAPH_CHARS = 800
_DUMP_DOTS = re.compile(r"(?:[·ㆍ‧•]\s*){3,}")
_DUMP_PAGE = re.compile(r"(?m)^\s*-\s*\d{1,4}\s*-\s*$")
_DUMP_FILE = re.compile(r"\[[^\]\n]{0,120}\.(?:hwp|hwpx|hml|pdf|docx?|xlsx?|pptx?)\]", re.I)
_PARAGRAPH = re.compile(r"<p[^>]*>(.*?)</p>", re.S | re.I)
_TAGS_RE = re.compile(r"<[^>]+>")


def dump_problems(html: str) -> list[str]:
    """본문(HTML)이 첨부 원문 덤프인가 — 문제 문구 목록(없으면 빈 목록)."""
    raw = str(html or "")
    if not raw.strip():
        return []
    problems: list[str] = []
    plain = _TAGS_RE.sub("\n", raw)
    paragraphs = [part.strip() for part in plain.split("\n") if part.strip()]
    longest = max((len(re.sub(r"\s+", " ", part)) for part in paragraphs), default=0)
    if longest >= DUMP_PARAGRAPH_CHARS:
        problems.append(f"본문 한 문단이 {longest}자 (최대 {DUMP_PARAGRAPH_CHARS}자) — 첨부 원문 덤프")
    if _DUMP_DOTS.search(plain):
        problems.append("본문에 목차 점선(····)이 남아 있음")
    if _DUMP_PAGE.search(plain):
        problems.append("본문에 쪽 번호(- 12 -)가 남아 있음")
    header = _DUMP_FILE.search(plain)
    if header:
        problems.append(f"본문에 첨부 파일명({header.group(0)[:40]})이 남아 있음")
    return problems


_ALLOWED_TAGS = {"section", "h3", "p", "ul", "ol", "li", "strong", "a", "br"}
_PLAIN_FIELDS = ("summary", "target", "amount", "apply_method", "deadline", "title")


def check_refined_rules(it: dict) -> list[str]:
    """docs/refine-rules.md 2항 중 기계로 볼 수 있는 것 — 요약 70자, 텍스트 칸 마크다운 금지, content_html 허용 태그·원문 링크.

    2026-12-04 추가: 원문에 적힌 '중위소득 N% = X원'이 지금 고시(median.py)와 다르면 거절한다 —
    옛 기준 금액을 그대로 옮기면 같은 화면의 환산표와 숫자가 어긋나 보인다(세종 청년 구직활동비 3,342,668원).
    %만 남기면 된다.
    """
    errs = []
    summary = str(it.get("summary") or "")
    if len(summary) > 70:
        errs.append(f"summary 는 70자 이내 ({len(summary)}자)")
    for k in _PLAIN_FIELDS:
        v = str(it.get(k) or "")
        if "**" in v or re.search(r"<[a-zA-Z/!]", v) or re.search(r"(^|\n)#{1,6}\s", v):
            errs.append(f"{k} 는 평문 (마크다운·HTML 금지)")
    # 중위소득 비율과 함께 적은 금액이 옛 기준이면 거절 — target·amount 에서 금액을 빼고 %만 남긴다
    stale = median.stale_amounts("\n".join(str(it.get(k) or "") for k in ("target", "amount", "summary")))
    if stale:
        errs.append(
            "중위소득 환산 금액이 옛 기준: "
            + median.stale_hint(stale)
            + f" — {median.YEAR}년 고시와 다르다. 원문 금액은 옮기지 말고 %만 남긴다(환산표는 화면이 그린다)"
        )
    html = str(it.get("content_html") or "")
    tags = {t.lower() for t in re.findall(r"</?([a-zA-Z][a-zA-Z0-9]*)", html)}
    bad = sorted(tags - _ALLOWED_TAGS)
    if bad:
        errs.append(f"content_html 허용 태그 밖: {bad} (허용: {sorted(_ALLOWED_TAGS)})")
    if re.search(r"<script|on[a-z]+\s*=|javascript:", html, re.I):
        errs.append("content_html 에 스크립트·이벤트 속성 금지")
    if "<a " not in html:
        errs.append("content_html 에 원문 링크(<a href=…>정부 사이트 원문 보기</a>)가 없음")
    # 첨부 글자를 그대로 옮긴 본문은 공개하지 않는다 — 새로 쓴 본문만 통과 (2026-12-05)
    errs.extend(dump_problems(html))
    # 제목의 금액이 본문 어디에도 없으면 거절 — 목록 카드와 상세 첫 문장이 다른 숫자를 말하게 된다.
    # 금액 표기는 만원·억원·원이 섞여 쓰여 amounts 가 원 단위로 바꿔 비교한다 (2026-12-04 추가).
    conflicts = amounts.title_amount_conflicts(
        str(it.get("title") or ""),
        [str(it.get(k) or "") for k in ("amount", "summary", "target")] + [amounts.plain(str(html))],
    )
    if conflicts:
        errs.append(
            f"제목 금액({amounts.describe(conflicts)})이 본문에 없음 "
            "— 제목에서 그 금액을 빼거나, 본문과 같은 금액으로 고쳐 다시 넣는다"
        )
    return errs


# 카드·API 가 그대로 읽는 평문 칸 — 2차 가공이 목록(JSON 배열)으로 보내면 화면에 ["…","…"] 가 그대로 보인다.
# 2026-12-05 실제 사례: 피클 대기열 가공이 target·amount 를 배열로 보내 30건의 목록 카드에 JSON 이 찍혔다.
# 저장 전에 여기서 문자열로 바꿔 두면 어느 경로(MCP·Actions·클로드)로 들어와도 같은 사고가 나지 않는다.
_TEXT_LIST_FIELDS = ("summary", "target", "amount", "apply_method", "deadline", "title", "refine_notes")
_TEXT_BULLET_FIELDS = ("target", "amount")


def _decode_json_list(value: str) -> list[str] | None:
    """`["…","…"]` 문자열 → 목록. JSON 이 아니면 None.

    가공 결과가 목록을 **문자열로 한 번 더 감싸** 보내면 화면 카드에 대괄호·따옴표가 그대로 보인다
    (2026-12-05 도담도담·아이모아카드 관련 카드). 어느 경로로 들어와도 저장 전에 펴 둔다.
    """
    text = value.strip()
    if len(text) < 4 or not (text.startswith("[") and text.endswith("]")):
        return None
    try:
        parsed = json.loads(text)
    except (ValueError, TypeError):
        return None
    if not isinstance(parsed, list):
        return None
    return [str(x).strip() for x in parsed if str(x).strip()]


def coerce_text_fields(item: dict) -> dict:
    """목록으로 온 평문 칸을 문자열로 바꾼다. target·amount 는 `- ` bullet 줄로, 나머지는 한 줄로 잇는다.

    목록이 문자열(`["…"]`)로 한 번 더 감싸 온 경우도 같은 모양으로 편다.
    """
    out = dict(item)
    for k in _TEXT_LIST_FIELDS:
        v = out.get(k)
        if isinstance(v, str):
            decoded = _decode_json_list(v)
            if decoded is not None:
                v = decoded
        if isinstance(v, (list, tuple)):
            parts = [str(x).strip() for x in v if str(x).strip()]
            out[k] = "\n".join("- " + x for x in parts) if k in _TEXT_BULLET_FIELDS else " ".join(parts)
    return out


def validate_refined_item(it: dict, rules_version: str | None = None) -> tuple[dict | None, str | None]:
    """2차 가공 한 건을 규격대로 거른다 — (저장할 refined, 오류). DB 에는 쓰지 않는다.

    staging_save_refined(MCP)와 GitHub Actions 반영 단계가 같은 검사를 쓰도록 여기 모았다.
    rules_version 을 넘기면 한 번 읽은 값을 재사용한다 (건마다 DB 를 다시 읽지 않게).
    """
    it = coerce_text_fields(it)
    # 카드 제목 표기 보정 — "임신당" 처럼 붙여 쓴 횟수 단위를 풀어 쓴다(normalize.title_text).
    # 양식·금액 충돌 검사보다 먼저 바꿔야 검사와 저장본이 같은 제목을 본다 (2026-12-11 점검)
    if it.get("title"):
        it["title"] = n.title_text(it["title"])
    src, sid = it.get("source"), it.get("source_id")
    if not src or not sid:
        return None, "source, source_id 필수"
    missing = [k for k in REFINED_REQUIRED if not str(it.get(k) or "").strip()]
    if missing:
        return None, f"필수 항목 누락: {missing}"
    cat = it.get("category")
    if cat and cat not in n.CATEGORIES:
        return None, f"category 는 {n.CATEGORIES} 중 하나"
    rule_errs = check_refined_rules(it)
    if rule_errs:
        return None, f"규칙 위반: {rule_errs}"
    refined = {
        k: it.get(k)
        # allow_shorter: 원문이 정말 짧아져 본문을 줄여도 된다고 사람이 판단한 건 (발행 단계의 후퇴 가드를 푼다)
        for k in (*REFINED_REQUIRED, "category", "refine_notes", "title", "allow_shorter")
        if it.get(k) is not None
    }
    guide, guide_errs = clean_guide(it.get("guide"))
    if guide_errs:
        return None, f"guide 규격 오류: {guide_errs}"
    if guide:
        refined["guide"] = guide
    elig, elig_errs = clean_eligibility(it.get("eligibility"))
    if elig_errs:
        return None, f"eligibility 규격 오류: {elig_errs}"
    if elig:
        refined["eligibility"] = elig
    rv = rules_version if rules_version is not None else _rules_version()
    if rv:
        refined["rules_version"] = rv  # 어느 규칙으로 쓴 글인지 — 규칙이 바뀐 뒤 재가공 대상을 고를 때 쓴다
    return refined, None


def staging_save_refined(items: list[dict]) -> dict:
    ok, errors = 0, []
    rules_version = _rules_version()
    for it in items:
        refined, err = validate_refined_item(it, rules_version)
        # 원문 전문을 끝까지 읽었는가 — 모든 조각의 확인표가 순서대로 와야 한다 (피클 반영과 같은 검사)
        err = err or receipts_problem(it["source"], it["source_id"], it.get("receipts"))
        if err:
            label = it.get("source_id") if it.get("source_id") else it.get("name")
            errors.append({"source_id": label, "error": err})
            continue
        store.staging_patch(
            it["source"], it["source_id"], {"refined": refined, "stage": "refined", "refined_at": store.now_iso()}
        )
        store.source_refill_done(it["source"], it["source_id"])  # 전문을 읽고 다시 썼다 — 리필 대상에서 뺀다
        ok += 1
    return {"saved": ok, "errors": errors}


def _program_row(norm: dict, ref: dict, raw: dict | None = None, ad: SourceAdapter | None = None) -> dict:
    eligibility = "\n".join(filter(None, [norm.get("target_raw"), norm.get("criteria_raw")]))
    # 서식 목록은 원문(staging extra.forms)이 정답이다 — 가공이 guide.forms 를 빠뜨려도 다운로드 버튼이 사라지지 않게
    # 출처가 준 주소로 다시 채운다 (재수집·재가공을 거쳐도 같은 결과 — apply 가 멱등하다)
    guide = ref.get("guide")
    forms = n.parse_forms((norm.get("extra") or {}).get("forms"))
    if forms and isinstance(guide, dict):
        guide = {**guide, "forms": forms}
    # 출처 조회수 — 1차 가공이 조회수를 담기 전 버전으로 돌았던 행은 normalized 에 없으므로 원문에서 다시 꺼낸다.
    # (어댑터만 조회수 키를 안다. 이 안전망이 없으면 그런 행은 programs.views 가 조용히 NULL 이 된다)
    views = (norm.get("extra") or {}).get("views")
    if views is None and ad is not None:
        views = ad.views(raw or {})
    # 자격 요건 — 2차 가공이 뽑았을 때만. 없으면 키를 빼서 이미 채운 요건을 지우지 않는다
    elig = ref.get("eligibility") or {}
    elig_cols = (
        {
            **{f"elig_{k}": elig.get(k) for k in ELIG_NUM_RANGES},
            "elig_regions": elig.get("regions"),
            "elig_requires": elig.get("requires") or [],
            "elig_excludes": elig.get("excludes") or [],
            "elig_needs_check": elig.get("needs_check") or [],
            "elig_confidence": elig.get("confidence"),
            "elig_basis": elig.get("basis"),
            "elig_extracted_at": store.now_iso(),
        }
        if elig
        else {}
    )
    region, district = n.region_for_normalized(norm) or (norm.get("region") or "전국", norm.get("district") or "")
    return {
        # 2차 가공이 제목을 다듬었으면(지자체 사업 앞에 지역명 등) 그걸 쓴다. slug 는 처음 공개 때 원문 이름으로 만들어 그대로다
        "name": n.title_text((ref.get("title") or "").strip() or norm["name"]),
        "category": ref.get("category") or norm.get("category") or "기타복지",
        "target": ref["target"],
        "amount": ref["amount"],
        "apply_method": ref["apply_method"],
        "deadline": ref["deadline"],
        "url": norm.get("url"),
        "content_html": ref["content_html"],
        "registered_at": norm.get("registered_at") or "",
        "collected_at": n.today().isoformat(),
        # 수집 뒤 규칙이 바뀐 통합특별시(전남광주) 글은 공개할 때 최신 규칙으로 다시 읽는다 (2027-01-02)
        "region": region,
        "district": district,
        "source": norm["source"],
        "source_id": norm["source_id"],
        "summary": ref["summary"],
        "provider_name": norm.get("provider_name"),
        "managing_agency": norm.get("managing_agency"),
        "contact": norm.get("contact"),
        "benefit_type": norm.get("benefit_type"),
        "eligibility_text": eligibility or None,
        "application_start": norm.get("application_start"),
        "application_end": norm.get("application_end"),
        "source_updated_at": norm.get("source_updated_at"),
        # 출처 조회수 (정부24) — 리필 우선순위·'많이 찾는 지원' 정렬. 없는 출처는 NULL
        "views": views,
        # guide 는 있을 때만 — 없으면 키를 빼서 이미 채운 해설을 지우지 않는다
        **({"guide": guide} if guide else {}),
        # 상세 블록은 컬럼에도 (migration 022). 컬럼이 없는 DB 면 store 가 컬럼만 빼고 저장한다
        **detail_columns(guide),
        **({"rules_version": ref["rules_version"]} if ref.get("rules_version") else {}),
        **elig_cols,
    }


def _rules_version() -> str | None:
    from .rules import load_rules  # rules → store 순환을 피하려고 여기서 읽는다

    try:
        return load_rules().get("version")
    except Exception:  # noqa: BLE001 — 버전을 못 읽어도 저장은 진행한다
        return None


def _insert_status(norm: dict) -> str:
    """처음 공개하는 글의 상태 — 신청이 이미 끝났으면 'expired'(내린 상태)로 넣어 목록에 뜨지 않게 한다.

    평소에는 대기 단계에서 걸러지지만(_expire_pending·export-pending), 내보낸 뒤 반영 사이에 마감된 건은
    여기까지 온다. 그대로 'published' 로 넣으면 다음 날 마감 정리가 돌 때까지 마감 글이 사이트에 노출된다.
    deleted_at 은 넣지 않는다 — 영구 삭제 유예는 종료일로 세도록 두고, 023 이전 DB 에서도 insert 가 깨지지 않게.
    """
    end = n.ymd(norm.get("application_end"))
    if end and end < n.today() and (norm.get("recruit_status") or "") != "always":
        return "expired"
    return "published"


PUBLISH_SELECT = "source,source_id,normalized,refined,prev_normalized,raw"

# ── 본문 후퇴 가드 (2026-12-04) ─────────────────────────────
# 원문 상세 칸이 줄어든 갱신에서 기존 글을 더 짧은 글로 덮으면 화면과 검색이 후퇴한다.
# 2026-12-04 실제: '사회적 배려대상자 도시가스요금 경감'의 원문 신청 방법이 `방문신청` 한 줄로 줄어
# 정부24·복지로 온라인 신청 안내가 사라질 뻔했다(그날은 손으로 막았다). 이제 반영 단계가 막는다.
# 2026-12-29: `amount` 는 가드에서 뺐다 — 목포시 전입축하금처럼 원문의 혜택 목록이 정당하게 더 짧은 공식 문구로
# 바뀌면('목포사랑상품권, 종량제봉투 20L 10매, 전입기념품(바인더 또는 에코백)' → '목포사랑상품권 등 전입환영 기념품')
# 40자·60% 규칙에 걸려 카드·API 의 지원금액 칸만 옛 문구로 남고 본문·guide·FAQ 는 새 문구가 돼 화면이 어긋났다.
# 금액 칸은 숫자·혜택 항목이 바뀌는 정상 갱신이 잦아 길이만으로 후퇴를 판단하지 않는다.
REGRESSION_GUARD_FIELDS = ("summary", "target", "apply_method", "content_html")
REGRESSION_MIN_CHARS = 40  # 기존 값이 이보다 짧으면 비교하지 않는다 — 금액·한 줄짜리 칸은 짧은 게 정상이다
REGRESSION_RATIO = 0.6  # 새 값이 기존 길이의 60% 미만이면 후퇴로 본다


def guard_regressions(row: dict, old: dict) -> list[str]:
    """새 값이 기존보다 크게 짧은 칸은 기존 값을 남긴다 — 남긴 칸 이름을 돌려준다.

    row 를 그 자리에서 고쳐 쓴다(_publish_rows 가 바로 저장하기 때문에 복사본이 필요 없다).
    원문이 정말 짧아진 것을 반영하고 싶으면 refined 에 `allow_shorter: true` 를 달아 보낸다.
    """
    kept: list[str] = []
    for field in REGRESSION_GUARD_FIELDS:
        if field not in row:
            continue
        new = str(row.get(field) or "").strip()
        previous = str(old.get(field) or "").strip()
        if len(previous) < REGRESSION_MIN_CHARS:
            continue
        if len(new) < len(previous) * REGRESSION_RATIO:
            row[field] = old[field]
            kept.append(field)
    return kept


# ── 출처 교차 중복 가드 (2026-12-10) ───────────────────────
# 부산형 산후조리비(정부24)와 부산 산후조리비(복지로)처럼 **같은 지자체·같은 제도**를 두 포털이
# 각각 실어 두 글이 공개되면, 목록에 나란히 나와 서로를 추천하고 사용자는 어느 쪽이 최신인지 알 수 없다.
# 반영(④) 단계에서 이미 공개된 글과 같은 제도면 **새 글을 만들지 않고** 스킾 사유와 함께 보류한다.
# 수치 임계는 보수적으로 잡았다 — 이름이 거의 같은 것만 같은 제도로 보고, 애매하면 그냥 공개한다.
DUP_MIN_CORE = 6  # 비교할 이름 핵심이 이보다 짧으면 판정하지 않는다 ("청년지원" 같은 일반어)
DUP_CONTAIN_RATIO = 0.5  # 짧은 이름이 긴 이름의 이 비율 이상이어야 포함 관계를 같은 제도로 본다
_NOISE_RE = re.compile(r"[^0-9A-Za-z가-힣]")
_NAME_NOISE = ("지원사업", "지원금", "지원", "사업", "모집", "모집공고", "공고", "신청", "안내")


def _dup_core(name: str, region: str | None) -> str:
    """이름 비교용 핵심 — 띄어쓰기·기호·지역명·일반 접미어를 걷어 낸다.

    "부산형 산후조리비 출생아 1인당 최대 100만원" → "형산후조리비출생아1인당최대100만원"
    "부산 산후조리비 출생아 1인당 최대 100만원"  → "산후조리비출생아1인당최대100만원" (후자가 전자에 포함)
    """
    text = _NOISE_RE.sub("", name or "")
    if region:
        text = text.replace(_NOISE_RE.sub("", region), "")
    for word in _NAME_NOISE:
        text = text.replace(word, "")
    return text


def _same_program(a: str, b: str) -> bool:
    """핵심 이름만 다른데 같은 제도인가 — 보수적으로 포함 관계만 본다.

    포함되면서 길이 차가 크지 않을 때만 같은 제도로 본다.
    "청년월세" ⊂ "청년월세20만원" 은 짧은 쪽 비율이 낮아 다른 제도로 남긴다.
    """
    short, long = (a, b) if len(a) <= len(b) else (b, a)
    if len(short) < DUP_MIN_CORE:
        return False
    return short in long and len(short) / len(long) >= DUP_CONTAIN_RATIO


class _DuplicateIndex:
    """이미 공개된 글에서 '같은 지역·거의 같은 이름'을 찾는 색인 — 발행 한 번에 만들고 버린다."""

    def __init__(self) -> None:
        self.rows: list[dict] = []

    @classmethod
    def from_rows(cls, rows: list[dict]) -> _DuplicateIndex:
        index = cls()
        for row in rows or []:
            index.add(row)
        return index

    def add(self, row: dict) -> None:
        if row.get("name") and row.get("slug"):
            self.rows.append(row)

    def find(self, name: str, region: str | None, source: str) -> dict | None:
        core = _dup_core(name, region)
        if len(core) < DUP_MIN_CORE:
            return None
        sido = (region or "전국").strip()
        for row in self.rows:
            if (row.get("source") or "") == source:
                continue  # 같은 출처는 (source, source_id) upsert 가 이미 막는다
            if (row.get("region") or "전국").strip() != sido:
                continue
            other = _dup_core(row.get("name") or "", row.get("region"))
            if _same_program(core, other):
                return row
        return None


# ── 허브 주소(IndexNow 알림용) ────────────────────────────────
# 웹의 /summary/[시도-상황] 키와 DB 분야(category)가 1:1 이다(web/lib/summary-hubs.ts).
# 새 글·갱신 글이 들어오면 그 지역·분야 허브 목록도 함께 바뀌므로 IndexNow 에 같이 알린다.
# 2026-12-28 점검: /region/전남/곡성군 · /region/전남/진도군 · /summary/충남-창업 세 허브가 빠졌다 —
# index_paths 가 발행 글 주소(/post/…)만 담았기 때문이다.
SITE_SIDO_KEYS = frozenset(
    (
        "서울",
        "경기",
        "부산",
        "인천",
        "대구",
        "광주",
        "대전",
        "울산",
        "세종",
        "강원",
        "충북",
        "충남",
        "전북",
        "전남",
        "경북",
        "경남",
        "제주",
    )
)
SUMMARY_KEY_BY_CATEGORY = {
    "출산": "출산",
    "육아": "육아",
    "청년": "청년",
    "주거": "주거",
    "창업": "창업",
    "기타복지": "생활",
}


def hub_paths(region: str | None, district: str | None = "", category: str | None = "") -> list[str]:
    """글이 속한 지역 허브(/region/{시도}, /region/{시도}/{시군구})와 총정리 허브(/summary/{시도}-{상황}).

    웹 화면이 실제로 여는 주소만 만든다 — 시도 키는 normalize._sido_key(제주도→제주)로 맞추고, 시군구는
    web/lib/sigungu.ts 와 같은 목록(n.SIGUNGU_BY_SIDO)에 있을 때만 넣는다. 전국 사업은 /region/전국·
    /summary/전국-… 페이지가 없으므로(404) 빈 목록이다.
    """
    sido = n._sido_key(n.region((region or "").strip())[0])  # noqa: SLF001 — normalize 와 같은 시도 키(제주도→제주)
    if sido not in SITE_SIDO_KEYS:
        return []
    base = quote(sido, safe="")
    paths = [f"/region/{base}"]
    sigungu = (district or "").strip()
    if sigungu and sigungu in n.SIGUNGU_BY_SIDO.get(sido, ()):
        paths.append(f"/region/{base}/{quote(sigungu, safe='')}")
    situation = SUMMARY_KEY_BY_CATEGORY.get((category or "").strip())
    if situation:
        paths.append(f"/summary/{quote(f'{sido}-{situation}', safe='')}")
    return paths


def _publish_rows(rows: list[dict], dry_run: bool = False) -> dict:
    """이미 골라 온 staging(refined) 행을 programs 에 upsert. (source, source_id) 기준이라 두 번 해도 같다."""
    by_src: dict[str, list[dict]] = {}
    for r in rows:
        by_src.setdefault(r["source"], []).append(r)
    reg = load_sources()
    result = Counter()
    preview = []
    guarded: list[dict] = []  # 본문 후퇴 가드로 기존 값을 남긴 건 — 보고에 보인다
    published_slugs: list[str] = []  # IndexNow·사이트맵 알림용 — 이번에 공개·갱신한 글 주소
    published_hubs: list[str] = []  # 같은 글의 지역·총정리 허브 주소(중복은 마지막에 걷어 낸다)
    # 출처 교차 중복 가드 — 이미 공개된 글 전체를 한 번 읽어 둔다 (하루 공개 수십 건 × GET 1회)
    try:
        open_rows = store.programs_region_scan()
    except Exception:  # noqa: BLE001 — 중복 가드가 공개를 막으면 안 된다 (조회 실패는 '모름'으로 둔다)
        open_rows = []
    dup_index = _DuplicateIndex.from_rows(open_rows)
    duplicates: list[dict] = []
    for src, group in by_src.items():
        cls = reg.get(src)
        ad = cls() if cls else None  # 조회수를 원문에서 꺼낼 때만 쓴다 (없는 출처여도 공개는 진행)
        existing = store.programs_existing(src, [g["source_id"] for g in group])
        inserts = []
        for g in group:
            row = _program_row(g["normalized"], g["refined"], g.get("raw"), ad)
            old = existing.get(g["source_id"])
            if len(preview) < 3:
                preview.append(
                    {"action": "update" if old else "insert", "name": row["name"], "summary": row["summary"]}
                )
            if dry_run:
                result["would_update" if old else "would_insert"] += 1
                continue
            if old:
                fields = row
                if (old.get("status") or "") == "expired":
                    # 마감 정리가 내려 둔 글의 원문이 다시 열렸다(기간 연장·재공고) — 다시 공개로 되돌린다.
                    # 되돌리지 않으면 한 번 내려간 글이 영구 삭제될 때까지 숨은 재로 남는다.
                    fields = {**row, "status": "published", "deleted_at": None}
                    result["restored"] += 1
                # 원문·가공 본문이 크게 짧아진 갱신이면 기존 값을 남긴다 (allow_shorter 로 풀 수 있다)
                if not (g.get("refined") or {}).get("allow_shorter"):
                    kept = guard_regressions(fields, old)
                    if kept:
                        result["regression_guarded"] += 1
                        if len(guarded) < 20:
                            guarded.append({"source_id": g["source_id"], "name": row.get("name"), "kept": kept})
                store.programs_update(old["id"], fields)  # status·slug 는 건드리지 않음 (elig_* 는 가공이 뽑았을 때만)
                result["updated"] += 1
                if old.get("slug"):
                    published_slugs.append(old["slug"])
                result["changes_recorded"] += _record_changes(old["id"], g.get("prev_normalized"), g["normalized"])
                published_hubs.extend(hub_paths(row.get("region"), row.get("district"), row.get("category")))
            else:
                # 같은 제도를 출처만 달리해 이미 공개했으면 새 글을 만들지 않는다 (2026-12-10 점검:
                # 부산형 산후조리비(정부24) · 부산 산후조리비(복지로)가 나란히 공개돼 서로를 추천했다).
                dup = dup_index.find(row.get("name") or "", row.get("region"), src)
                if dup:
                    result["duplicate_held"] += 1
                    if len(duplicates) < 20:
                        duplicates.append(
                            {
                                "source": src,
                                "source_id": g["source_id"],
                                "name": row.get("name"),
                                "duplicate_of": dup.get("slug"),
                                "duplicate_of_source": dup.get("source"),
                            }
                        )
                    if not dry_run:
                        store.staging_hold_duplicate(
                            src,
                            g["source_id"],
                            f"중복: {dup.get('name')} ({dup.get('source')}) — 대표 글 {dup.get('slug')}",
                        )
                    continue
                slug = n.slug(row["name"], src, g["source_id"])
                new_row = {**row, "status": _insert_status(g["normalized"]), "slug": slug}
                inserts.append(new_row)
                dup_index.add({**new_row, "source": src, "source_id": g["source_id"]})
                published_slugs.append(slug)
                if new_row["status"] != "expired":  # 내려간 새 글은 허브 목록을 바꾸지 않는다
                    published_hubs.extend(
                        hub_paths(new_row.get("region"), new_row.get("district"), new_row.get("category"))
                    )
        if inserts:
            store.programs_insert(inserts)
            result["inserted"] += len(inserts)
        if not dry_run:
            for g in group:
                store.staging_patch(
                    src,
                    g["source_id"],
                    {"stage": "published", "published_at": store.now_iso(), "prev_normalized": None},
                )
    out = {"dry_run": dry_run, "counts": dict(result), "preview": preview}
    if guarded:
        out["regression_guarded"] = guarded
    if duplicates:
        out["duplicates"] = duplicates
    # 이번에 공개·갱신한 글의 상대 주소 — apply-refined 가 IndexNow 로 알린다(indexnow.py).
    # 주소는 웹과 같은 인코딩(encodeURIComponent 와 같은 규칙)을 쓴다.
    out["paths"] = [f"/post/{quote(slug, safe='')}" for slug in dict.fromkeys(published_slugs) if slug]
    # 같은 글의 지역·분야 허브(/region/…·/summary/…) — exchange.apply_payload 가 index_paths 에 함께 담는다
    out["hub_paths"] = list(dict.fromkeys(published_hubs))
    if store.detail_columns_missing():
        # 022 를 아직 적용하지 않은 DB — 값은 guide 안에 있으니 화면은 뜬다. 사람이 마이그레이션을 실행하면 컬럼도 채워진다
        out["detail_columns_skipped"] = True
    if store.needs_check_column_missing():
        # 028 이전 DB — 공고문 확인 요건(elig_needs_check)만 빠진다. 웹은 그대로 돌지만 오탐 방지가 약해진다
        out["elig_needs_check_skipped"] = True
    return out


def publish(source: str | None = None, limit: int = 500, dry_run: bool = False) -> dict:
    rows = store.staging_select("refined", source, limit=limit, select=PUBLISH_SELECT)
    return _publish_rows(rows, dry_run)


def publish_keys(keys: list[tuple[str, str]], dry_run: bool = False) -> dict:
    """(source, source_id) 몇 건만 골라 공개 — GitHub Actions 반영 단계가 자기가 쓴 건만 올린다.
    동시에 다른 세션이 같은 건을 공개했어도 upsert 라 결과가 같다."""
    if not keys:
        return {"dry_run": dry_run, "counts": {}, "preview": [], "requested": 0, "matched": 0}
    rows = store.staging_by_keys(keys, stage="refined", select=PUBLISH_SELECT)
    return {**_publish_rows(rows, dry_run), "requested": len(keys), "matched": len(rows)}


def repair_national_regions(dry_run: bool = False, limit: int = 3000) -> dict:
    """전국 사업인데 지자체로 붙은 공개 글을 바로잡는다 — 전국 또는 통합특별시(광주).

    ① 정부24 는 소관기관이 구청·도청이면 그 지역 사업으로 본다 — 첫만남이용권(동작구),
       청년 주거급여 분리지급(충남) 같은 전국 제도가 그래서 지역 필터에서 빠지고 문의처가
       엉뚱한 구청으로 보였다(2026-12-09 점검). 중앙부처가 올린 지역 없는 사업도 같은 오분류를 겪었다
       (2026-12-17: 국가유산청 `4대궁…` → 경남 산청군). 수집 때는 gov24 가
       normalize.national_scheme 으로 처음부터 '전국' 으로 넣고, **이미 공개된 글**은 이 함수가
       하루 한 번 같은 규칙으로 고친다.
    ② 전남광주통합특별시는 시·군·구가 없으면 '전남' 으로만 남는다 — 사업명·지원대상이 광주를
       말하면 광주 사업이다(2026-12-17: `광주 독립유공자 의료비…` → 광주).
    ③ 시·도 교육청 사업은 소관기관유형이 달라 '전국' 으로 들어온다 — 관할 시·도로 고친다
       (2027-01-01: `다자녀 셋째 방과후학교 자유수강권` — 충청북도교육청인데 전국).

    slug 는 건드리지 않는다 — 주소가 바뀌면 검색·AI 가 물고 있던 링크가 404 가 된다.
    판정을 확신할 수 없는 글(지역명이 드러난 글·지자체 추가지원)은 그대로 둔다.
    """
    rows = store.programs_region_scan(limit)
    fixed: list[dict] = []
    for row in rows:
        name = row.get("name") or ""
        provider = row.get("provider_name") or ""
        now_region = (row.get("region") or "").strip()
        new_region, new_district = "", ""
        label = ""
        if (now_region or "전국") == "전국":
            # ③ 교육청 사업이 '전국' 으로 들어온 것만 관할 시·도로 — 법령상 전국 제도는 그대로 둔다
            if n.national_scheme(name, provider=provider):
                continue
            edu = n.education_office_region(provider)
            if not edu:
                continue
            new_region, new_district, label = edu[0], edu[1], edu[0]
        else:
            scheme = n.national_scheme(name, provider=provider)
            label = scheme or ""
            if scheme:
                new_region, new_district = "전국", ""
            elif now_region == "전남" and not row.get("district") and provider.startswith("전남광주"):
                # 문의처·지원내용(contact·amount)까지 함께 본다 — 사업명·대상에 '광주' 가 없는 글 (2027-01-02)
                new_region, new_district = n.region_for_normalized(row) or ("전남", "")
                label = "광주" if new_region == "광주" else ""
        if not label or not new_region:
            continue
        if now_region == new_region and (row.get("district") or "") == new_district:
            continue
        entry = {
            "name": row.get("name"),
            "scheme": label,
            "was": f"{row.get('region') or ''} {row.get('district') or ''}".strip(),
            "to": f"{new_region} {new_district}".strip(),
            "slug": row.get("slug"),
        }
        if not dry_run and row.get("id"):
            # 확인일(collected_at)은 올리지 않는다 — 오늘 원문을 다시 본 게 아니라 표기만 고친 것이다
            store.programs_update(str(row["id"]), {"region": new_region, "district": new_district})
        fixed.append(entry)
    return {"dry_run": dry_run, "scanned": len(rows), "fixed": len(fixed), "items": fixed[:20]}


def cleanup_expired(dry_run: bool = True, today_iso: str | None = None, grace_days: int | None = None) -> dict:
    """마감 정리 — 신청 종료일(application_end)이 지난 공개 사업을 **지우지 않고 내린다**(status='expired').

    ① 소프트 딜리트: status='expired' + deleted_at. 웹은 status 가 published/draft 인 글만 읽으므로
       목록·검색·추천·비교·사이트맵에서 바로 빠지고, 상세 주소는 "마감된 지원사업" 안내로 남는다.
       출처가 기간을 연장·재공고하면 publish 가 status='published' 로 되돌린다(_publish_rows).
    ② 영구 삭제는 **지금은 하지 않는다** — PURGE_ENABLED=False (2026-12-03). 내린 글은 DB 에 남겨
       상세 주소·해설·서식을 계속 보여 준다. 다시 켈 때는 purge_enabled=True 나 grace_days=N 을 준다.
       (grace_days 를 명시하면 그 실행만 유예를 적용한다 — 운영자가 손으로 돌릴 때 쓴다)

    클로드 데스크톱(①의 첫 단계)과 GitHub Actions(`gov-data-pipeline collect`)가 **같은 함수**를 쓴다.
    기본은 미리보기(dry_run=True) — 실제 반영은 호출하는 쪽이 dry_run=False 로 정한다.
    today_iso 를 주면 그 날짜를 기준으로 본다 (Actions 러너는 UTC 라, KST 날짜를 넘겨 데스크톱과 같은 날을 본다).
    한 번에 소프트 딜리트는 최대 1000건(PostgREST limit) — 그보다 많이 밀렸으면 다음 실행이 이어서 한다.
    """
    day = today_iso or n.today().isoformat()
    grace = SOFT_DELETE_GRACE_DAYS if grace_days is None else max(0, int(grace_days))
    purge_before = (date.fromisoformat(day) - timedelta(days=grace)).isoformat()
    sources = list(load_sources())
    rows = store.programs_expired(day, sources)
    # 영구 삭제는 기본으로 끈다 — 유예를 명시했다면 그 실행은 예전처럼 지운다
    purge_on = PURGE_ENABLED or grace_days is not None
    purge_rows = store.programs_purgeable(purge_before) if purge_on else []
    if not dry_run:
        if rows:
            store.programs_soft_delete([r["id"] for r in rows])
        if purge_rows:
            store.programs_delete([r["id"] for r in purge_rows])
    out = {
        "dry_run": dry_run,
        "as_of": day,
        "grace_days": grace,
        "purge_before": purge_before,
        # 영구 삭제를 미룸(2026-12-03) — 건수 0 은 "지울 게 없음"이 아니라 "지우지 않기로 함"일 수 있다
        "purge_hold": not purge_on,
        # 이번에 내릴 건수 (미리보기에도 보인다 — 예전 이름 'expired' 유지)
        "expired": len(rows),
        "soft_deleted": 0 if dry_run else len(rows),
        # 지울(지운) 건수 — 미리보기에서는 대상, 반영하면 실제 영구 삭제
        "purged": len(purge_rows),
        # 'deleted' 는 **실제로 지운** 건수다 (지우면 돌이킬 수 없다 — 보고에서 내린 건수와 구분해 쓴다)
        "deleted": 0 if dry_run else len(purge_rows),
        "examples": [
            {"name": r["name"], "source": r["source"], "application_end": r["application_end"]} for r in rows[:5]
        ],
        "purge_examples": [
            {"name": r["name"], "source": r["source"], "application_end": r["application_end"]} for r in purge_rows[:5]
        ],
    }
    if store.soft_delete_columns_missing():
        # 023 이전 DB — 숨김은 status 로 되었고, 내린 시각만 기록되지 않았다 (유예는 종료일로 대체)
        out["deleted_at_skipped"] = True
    return out


# ── 이미 공개된 사업의 상세 해설 채우기 (guide 백필) ─────────────
# 후기 재확인은 한 번에 20건까지만 처리한다 — 남은 자리를 누구에게 줄지가 커버리지를 좌우한다.
# 후보는 요청 건수의 6배(최대 120건)를 읽어 0건 글을 먼저 집는다(2026-12-17).
REVIEW_POOL_FACTOR = 6
REVIEW_POOL_MAX = 120


def review_candidates_order(rows: list[dict]) -> list[dict]:
    """후기 재확인 순서 — **후기가 0건인 글 먼저**, 그 다음은 찾아본 지 오래된 글.

    2026-12-17 점검: 718건 중 웹 후기가 붙은 글은 일부뿐이었다. 예전 순서(reviews_checked 오래된 순)는
    한 번 찾아봤지만 0건으로 남은 글을 계속 뒤로 밀어, 후기 커버리지가 늘지 않았다.
    순서: (0건 여부, 마지막으로 찾아본 날, -조회수). 같은 조건이면 조회수 높은 글(유입이 있는 글)부터.
    """

    def key(row: dict) -> tuple[int, str, int]:
        raw_guide = row.get("guide")
        guide: dict = raw_guide if isinstance(raw_guide, dict) else {}
        reviews = [r for r in (guide.get("reviews") or []) if isinstance(r, dict)]
        checked = str(guide.get("reviews_checked") or "").strip()
        views = row.get("views")
        return (0 if not reviews else 1, checked, -(views if isinstance(views, int) else 0))

    return sorted(rows, key=key)


def _review_due_rows(limit: int, category: str | None = None) -> list[dict]:
    """후기 재확인 순번 — 옛 기준으로 적힌 후기가 있는 글 먼저, 그다음 **0건 글**, 그다음 오래된 글."""
    try:
        old = [r for r in store.programs_with_reviews(category) if reviews_need_recollect(r.get("guide"))]
    except Exception:  # noqa: BLE001 — 못 읽으면 평소 순번대로 간다
        old = []
    rows = old[:limit]
    if len(rows) < limit:
        seen = {r.get("id") for r in rows}
        # 남은 자리는 넉넉한 후보 풀에서 고른다 — 조회수 높은 0건 글이 먼저 온다
        pool_size = min(max(limit * REVIEW_POOL_FACTOR, limit + 20), REVIEW_POOL_MAX)
        try:
            pool = store.programs_review_due_pool(pool_size, category)
        except Exception:  # noqa: BLE001 — 넓은 풀을 못 읽으면 예전처럼 필요한 만큼만
            pool = store.programs_review_due(limit, category)
        fresh = review_candidates_order([r for r in pool if r.get("id") not in seen])
        rows += fresh[: limit - len(rows)]
    return rows


def guide_next(
    limit: int = 10,
    category: str | None = None,
    refresh: bool = False,
    budget_chars: int = BUDGET_CHARS,
    inline_chars: int | None = None,
) -> dict:
    """해설(guide)이 없는 공개 사업을, 해설을 쓸 근거(2차 가공 필드 + 원문)와 함께 돌려준다.
    조회수 높은 순(정부24), 조회수 없는 출처는 최근 수집 순.
    원문 전문(source_parts)의 글자 합이 budget_chars 를 넘으면 거기서 묶음을 끊는다(최소 1건)."""
    # refresh=True: 해설이 없는 글 대신, 후기를 찾아본 지 가장 오래된 공개 글 (guide.reviews_checked 없는 글 먼저).
    # 옛 기준으로 적힌 후기(reviews_need_recollect)가 있는 글이 그보다 먼저 나온다 — 9항 개편(2026-11-30) 재수집.
    # 지금 해설(guide)을 함께 준다 — guide_save 는 통째로 바꾸므로 받은 guide 에 후기·팁·reviews_checked 만 고쳐 다시 보낸다
    n_rows = min(max(limit, 1), 20)
    _reset_attachment_budget()
    rows = _review_due_rows(n_rows, category) if refresh else store.programs_without_guide(n_rows, category)
    by_src: dict[str, list[str]] = {}
    for r in rows:
        if r.get("source") and r.get("source_id"):
            by_src.setdefault(r["source"], []).append(r["source_id"])
    originals: dict[tuple[str, str], dict] = {}
    for src, ids in by_src.items():
        for sid, norm in store.staging_normalized(src, ids).items():
            originals[(src, sid)] = norm
    known = _sources_known([(r.get("source") or "", r.get("source_id") or "") for r in rows])
    budget = _SourceBudget(budget_chars)
    deferred = 0
    items = []
    for r in rows:
        key = (r.get("source") or "", r.get("source_id") or "")
        norm = originals.get(key) or {}
        item = {
            "id": r["id"],
            "name": r["name"],
            "category": r.get("category"),
            "refined": {k: r.get(k) for k in ("summary", "target", "amount", "apply_method", "deadline")},
            **({"guide": r.get("guide"), "region": r.get("region"), "district": r.get("district")} if refresh else {}),
            # 옛 기준(2026-11-30 이전)으로 적힌 후기 — 원문을 다시 열어 9항대로 전부 다시 쓴다
            **(
                {
                    "reviews_recollect": (
                        "옛 기준 후기 — reviews_search(name, region, urls=[지금 후기의 url]) 로 원문을 다시 열어(existing) "
                        "규칙 9항대로 summary 를 다시 쓰고 headline 을 단다. 원문이 사라졌거나 이 사업을 신청한 경험이 아니면 뺀다"
                    )
                }
                if refresh and reviews_need_recollect(r.get("guide"))
                else {}
            ),
            "original": {
                k: v for k, v in norm.items() if k.endswith("_raw") or k in ("url", "contact", "managing_agency")
            },
        }
        ok = _with_source(*key, norm, item, known.get(key), published=True)
        if refresh:
            # 후기 재확인은 원문을 읽지 않는다 — 조각 번호만 싣고 예산에도 넣지 않는다
            # (해설의 다른 칸까지 고치려면 refine_source 로 끝까지 읽고 receipts 를 넣는다)
            _inline([item], 0)
        elif not ok:
            deferred += 1
            continue
        elif not budget.take(item):
            break
        items.append(item)
    _inline(items, inline_chars)
    return {"count": len(items), **_source_report(budget, deferred, items), "items": items}


# ── 회원 후기(사이트 게시판) → 해설 갱신 (선순환) ──────────────────────────
# 네이버 검색으로 처음 채운 후기·팁은 시간이 지나면 낡는다. 사이트에 회원 후기가 쌓이면 그 글이
# 다시 대기열에 올라와 해설의 후기·팁·함정을 **지금 경험**으로 갱신한다. 마지막 반영 기준일은
# guide.community_reviews_checked 이고, 그 뒤에 쌓인(또는 고친) 후기가 있는 글만 고른다.
COMMUNITY_REVIEW_LIMIT = 5  # 대기열에 실을 회원 후기 수(사업당)
COMMUNITY_BODY_CHARS = 600  # 후기 본문에서 해설로 넘길 최대 글자 수


def _site_review(row: dict) -> dict:
    """community_posts 행 → 대기열용 회원 후기. 회원 id·가린 이름은 넘기지 않는다(필요 없는 개인정보)."""

    def cut(v, n: int) -> str | None:
        s = (v or "").strip()
        return s[:n] if isinstance(s, str) and s else None

    return {
        "title": cut(row.get("title"), 80),
        "body": cut(row.get("content"), COMMUNITY_BODY_CHARS),
        "outcome": cut(row.get("tip_outcome"), 120),
        "duration": cut(row.get("tip_duration"), 120),
        "docs": cut(row.get("tip_docs"), 120),
        "date": (row.get("created_at") or "")[:10] or None,
        "updated_at": row.get("updated_at") or row.get("created_at"),
    }


def community_reviews_by_program(
    program_ids: list[str], per_program: int = COMMUNITY_REVIEW_LIMIT
) -> dict[str, list[dict]]:
    """사업 id → 최신 회원 후기(대기열 모양). 표가 없거나(025 전) 실패하면 빈 객체 — 해설은 있는 근거로만 고친다."""
    try:
        rows = store.community_reviews_for(program_ids, per_program)
    except Exception:  # noqa: BLE001 — 표가 없는 DB 에서도 수집·가공 대기열은 나간다
        return {}
    return {pid: [_site_review(r) for r in revs] for pid, revs in rows.items() if revs}


def community_review_next(limit: int = 10) -> dict:
    """회원 후기·꿀팁이 새로 쌓였거나 바뀐 공개 글 — 해설의 후기·팁·함정을 갱신할 대상.

    guide_next(refresh=True) 는 '후기를 찾아본 지 오래된' 글을 네이버에서 다시 찾게 하지만,
    사이트에 쌓인 회원 후기는 그 순서에 끼지 못했다. 이 대기열은 **사이트 후기가 바뀐 글**만 따로 올린다.
    item 은 guide_detail_next 와 같은 모양에 site_reviews(회원이 남긴 결과·소요기간·서류·본문)와
    community_reviews(건수·최근 작성일·마지막 반영일)를 더한다 — 네이버 증거(evidence)는 export-pending 이 붙인다.
    """
    n_items = min(max(limit, 1), 20)
    try:
        rows = store.community_reviews_recent(limit=max(n_items * 40, 200))
    except Exception as e:  # noqa: BLE001 — 025 이전 DB(표 없음)에서도 대기열은 나간다
        return {
            "count": 0,
            "items": [],
            "error": f"community_posts 를 읽지 못했습니다 — {str(e)[:200]} (025_community_reviews.sql 확인)",
        }
    grouped: dict[str, list[dict]] = {}
    for r in rows:
        pid = r.get("program_id")
        if pid:
            grouped.setdefault(pid, []).append(r)
    if not grouped:
        return {"count": 0, "items": []}
    try:
        programs = store.programs_guides(list(grouped))
    except Exception as e:  # noqa: BLE001
        return {"count": 0, "items": [], "error": f"programs 를 읽지 못했습니다 — {str(e)[:200]}"}

    picked: list[tuple[str, list[dict], dict, str]] = []  # (최근 후기일, 후기들, programs 행, id)
    for pid, revs in grouped.items():
        prog = programs.get(pid)
        if not prog or prog.get("status") not in ("published", "draft"):
            continue  # 지워졌거나 내려간 글 — 반영할 해설이 없다
        newest = max(((r.get("updated_at") or r.get("created_at") or "")[:10] for r in revs), default="")
        checked = str((prog.get("guide") or {}).get("community_reviews_checked") or "").strip()
        if checked and newest and newest <= checked:
            continue  # 마지막 반영일 이후에 새 후기가 없다
        picked.append((newest, revs, prog, pid))
    picked.sort(key=lambda x: x[0], reverse=True)
    picked = picked[:n_items]

    by_src: dict[str, list[str]] = {}
    for _, _, prog, _pid in picked:
        if prog.get("source") and prog.get("source_id"):
            by_src.setdefault(prog["source"], []).append(prog["source_id"])
    originals: dict[tuple[str, str], dict] = {}
    for src, sids in by_src.items():
        for sid, norm in store.staging_normalized(src, sids).items():
            originals[(src, sid)] = norm

    items = []
    for newest, revs, prog, pid in picked:
        norm = originals.get((prog.get("source") or "", prog.get("source_id") or "")) or {}
        items.append(
            {
                "id": pid,
                "name": prog.get("name"),
                "category": prog.get("category"),
                "region": prog.get("region"),
                "district": prog.get("district"),
                "refined": {k: prog.get(k) for k in ("summary", "target", "amount", "apply_method", "deadline")},
                "guide": prog.get("guide"),
                "site_reviews": [_site_review(r) for r in revs[:COMMUNITY_REVIEW_LIMIT]],
                "community_reviews": {
                    "total": len(revs),
                    "newest": newest or None,
                    "last_synced": (prog.get("guide") or {}).get("community_reviews_checked") or None,
                },
                "original": {
                    k: v for k, v in norm.items() if k.endswith("_raw") or k in ("url", "contact", "managing_agency")
                },
            }
        )
    return {"count": len(items), "items": items}


def guide_detail_next(
    limit: int = 10, category: str | None = None, budget_chars: int = BUDGET_CHARS, inline_chars: int | None = None
) -> dict:
    """해설(guide)은 있지만 상세 위젯 칸(pitfalls·year_changes·self_check_items·checklist_docs)이 빈 공개 글.

    guide_next 와 같은 모양에 items[].missing_details(비어 있는 칸 이름)를 더한다 — 보강 대기열이다.
    해설 본문(guide)까지 읽어 코드에서 빈 칸을 판정하므로 022 이전 DB(컬럼 없음)에서도 그대로 돈다.
    원문에 근거가 있는 칸만 채우게, 원문 조각(original)도 함께 준다 (지어낸 값은 표를 거짓말로 만든다).

    **year_changes 는 원문에 전년 값의 근거가 있을 때만 요청한다** — 상시 제도는 원문에 전년 값이 없어
    채울 수 없는데도 매일 같은 건이 `detail_missing` 으로 다시 올라왔다(2026-12-01~05 국민내일배움카드·
    근로/자녀장려금·국민취업지원제도 4일 연속).
    """
    n_items = min(max(limit, 1), 20)
    _reset_attachment_budget()
    # 빈 칸이 없는 글이 앞을 차지할 수 있으니 넉넉히 읽고 걸러 낸다 (해설 본문까지 읽으므로 200건으로 제한)
    rows = store.programs_with_guide(min(max(n_items * 10, 40), 200), category)
    picked: list[tuple[dict, list[str]]] = []
    # year_changes 근거가 없어 빠지는 건이 있으므로 몇 건 더 잡아 두고, 실제로는 n_items 까지만 내보낸다
    for r in rows:
        missing = [k for k in DETAIL_KEYS if not (r.get("guide") or {}).get(k)]
        if missing:
            picked.append((r, missing))
        if len(picked) >= n_items + DETAIL_OVERFETCH:
            break
    by_src: dict[str, list[str]] = {}
    for r, _ in picked:
        if r.get("source") and r.get("source_id"):
            by_src.setdefault(r["source"], []).append(r["source_id"])
    originals: dict[tuple[str, str], dict] = {}
    for src, ids in by_src.items():
        for sid, norm in store.staging_normalized(src, ids).items():
            originals[(src, sid)] = norm
    known = _sources_known([(r.get("source") or "", r.get("source_id") or "") for r, _ in picked])
    budget = _SourceBudget(budget_chars)
    deferred = 0
    items = []
    for r, missing in picked:
        key = (r.get("source") or "", r.get("source_id") or "")
        norm = originals.get(key) or {}
        item = {
            "id": r["id"],
            "name": r["name"],
            "category": r.get("category"),
            "refined": {k: r.get(k) for k in ("summary", "target", "amount", "apply_method", "deadline")},
            "guide": r.get("guide"),
            "region": r.get("region"),
            "district": r.get("district"),
            "missing_details": missing,
            "original": {
                k: v for k, v in norm.items() if k.endswith("_raw") or k in ("url", "contact", "managing_agency")
            },
        }
        if not _with_source(*key, norm, item, known.get(key), published=True):
            deferred += 1
            continue
        gaps = _detail_gaps_with_evidence(item, missing)
        if not gaps:
            continue
        if not budget.take(item):
            break
        item["missing_details"] = gaps
        items.append(item)
        if len(items) >= n_items:
            break
    _inline(items, inline_chars)
    return {
        "count": len(items),
        "detail_keys": list(DETAIL_KEYS),
        **_source_report(budget, deferred, items),
        "items": items,
    }


# ── 웹 후기 → 후기 게시판 글 ───────────────────────────────────
# 해설(guide.reviews)에 적어 둔 웹 후기를 후기 게시판에도 올린다 — 게시판이 처음부터 비어 보이지 않고,
# 카드의 `💬 후기 N` 배지가 그 후기까지 세게 하려는 것이다.
#
# 2026-11-30 개편 (docs/refine-rules.md 9항)
#   · **후기 1건 = 글 1건.** 서로 다른 사람의 후기를 한 글로 합치지 않는다 — 합치면 한 사람이 여러 경우를
#     겪은 것처럼 읽히고, 말투도 한 글 안에서 바뀐다.
#   · 글은 **'웹 후기'** 로 표시된다(store.SUMMARY_AUTHOR). 회원이 쓴 글인 것처럼 꾸미지 않는다.
#     원문 링크·사이트 이름·작성자 이름은 글에 싣지 않는다.
#   · 본문은 guide.reviews[].summary **그대로**다. 도입·마무리 문구를 붙이거나 어미를 기계로 바꾸지 않는다 —
#     말투는 수집할 때 원문 글쓴이의 말투를 따라 정해진다(규칙 9항). 포장이 곧 어색함이었다.
#   · 팁(guide.tips·site_tips)은 싣지 않는다 — 안내문 말투라 후기 글에 섞이면 후기답지 않다. 본문 팁 칸에만 둔다.
#   · 제목은 수집할 때 후기마다 적어 둔 한 줄(headline). 없으면(옛 기준 후기) 본문 첫 문장으로 대신한다.
#   · 같은 원문이 이미 다른 사업의 글로 실려 있으면 싣지 않는다(같은 사연이 두 사업에 실리는 일을 막는다).
#   같은 해설이면 늘 같은 글이 나온다 — 다시 돌려도 결과가 같아야 멱등하게 저장된다.
REVIEW_SUMMARY_MAX = 700  # guide.reviews[].summary 상한 (규칙 9항)
REVIEW_HEADLINE_MAX = 50  # guide.reviews[].headline 상한
REVIEW_TITLE_FALLBACK_MAX = 40  # headline 이 없을 때 첫 문장에서 잘라 쓰는 길이
# 후기가 **3인칭 해설·전언**으로 흐른 곳 (규칙 9항, 2026-11-30 사용자 지적).
#   후기 칸은 신청해 본 사람이 자기 일을 적는 자리다. "…분의 이야기예요", "…라고 해요", "…사례예요" 처럼
#   남의 일을 소개하면 읽는 사람이 바로 티를 낸다 — 저장 전에 거른다.
REVIEW_VOICE_BANNED = (
    "이야기예요",
    "이야기입니다",
    "이야기였다",
    "사례예요",
    "사례입니다",
    "사례였다",
    "분의 이야기",
    "분이 겪",
    "분은 이렇게",
    "라는 후기",
    "라는 글",
    "다는 후기",
    "다는 이야기",
    "다는 글",
    "다고 합니다",
    "다고 해요",
    "라고 합니다",
    "라고 해요",
    "라고 하더라고요",
    "하신 분",
    "계신 분",
    "받은 분",
    "한 분이",
)
# 글에 싣지 않는 출처 표현 — 원문 주소와 글쓴이를 가리키는 말 (사이트·작성자는 site·url 칸에만 적는다)
REVIEW_SOURCE_BANNED = ("http://", "https://", "글쓴이", "블로거")


def review_text_problem(text: object) -> str | None:
    """후기 문장이 1인칭 당사자 경험답이 아니면 그 이유를 돌려준다 (맞으면 None).

    `clean_guide`(저장 전)와 `apply-refined` 의 후기 교체(review_patch) 둘 다 이 기준을 쓴다.
    """
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    if not s:
        return "비어 있음"
    for word in REVIEW_VOICE_BANNED:
        if word in s:
            return f"3인칭·전언 표현 '{word}' — 신청한 사람이 자기 일로 쓴 1인칭 후기여야 함"
    for word in REVIEW_SOURCE_BANNED:
        if word in s:
            return f"출처 표현 '{word}' — 원문 주소·글쓴이는 글에 싣지 않음(site·url 칸에만)"
    return None


# 이 날짜까지 찾아본 후기는 옛 기준(제목 없음)으로 적혔을 수 있다 — 그 뒤에 찾아본 후기는 headline 이 있어야 저장된다(clean_guide)
REVIEWS_RULE_SINCE = "2026-11-30"


def review_source_key(url: object) -> str:
    """원문 주소의 지문 — 게시판 글이 어느 후기에서 왔는지 맞춰 보는 내부 키(화면에 나가지 않는다)."""
    return hashlib.sha1(str(url or "").strip().encode("utf-8")).hexdigest()[:16]


def _one_line(text: object) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _review_title(review: dict, name: str) -> str:
    """글 제목 — 수집할 때 적어 둔 headline. 없으면 본문 첫 문장(길면 낱말 경계에서 자른다)."""
    headline = _one_line(review.get("headline"))
    if headline:
        return headline[:80]
    first = re.split(r"(?<=[.!?])\s+", _one_line(review.get("summary")), maxsplit=1)[0].rstrip(".!? ")
    if len(first) > REVIEW_TITLE_FALLBACK_MAX:
        cut = first[:REVIEW_TITLE_FALLBACK_MAX]
        space = cut.rfind(" ")
        first = (cut[:space] if space >= 12 else cut).rstrip(" ,·") + "…"
    return first or f"{(_one_line(name) or '지원사업')[:60]} 웹 후기"


def community_review_posts(guide: dict | None, name: str = "") -> list[dict]:
    """해설의 웹 후기 → 게시판 글 목록 [{source_key, title, content}] — 후기 1건이 글 1건.

    본문은 summary 그대로(공백만 정리). 원문 주소가 없거나 같은 주소가 두 번 나오면 그 후기는 건너뛴다.
    """
    g = guide if isinstance(guide, dict) else {}
    posts: list[dict] = []
    seen: set[str] = set()
    for r in g.get("reviews") or []:
        if not isinstance(r, dict):
            continue
        content = _one_line(r.get("summary"))
        url = str(r.get("url") or "").strip()
        if not content or not url:
            continue
        key = review_source_key(url)
        if key in seen:
            continue
        seen.add(key)
        posts.append({"source_key": key, "title": _review_title(r, name), "content": content})
    return posts


def reviews_need_recollect(guide: dict | None) -> bool:
    """옛 기준으로 적힌 후기인가 — 제목(headline)이 없는 후기가 하나라도 있으면 다시 수집한다.

    새 기준으로 저장한 후기는 headline 이 있어야 통과하므로(clean_guide), 다시 수집하고 나면 여기서 빠진다.
    """
    g = guide if isinstance(guide, dict) else {}
    revs = [r for r in (g.get("reviews") or []) if isinstance(r, dict)]
    return bool(revs) and not all(_one_line(r.get("headline")) for r in revs)


def plan_review_posts(existing: list[dict], desired: list[dict], taken: set[str] | None = None) -> dict:
    """한 사업의 게시판 웹 후기 글을 해설에 맞추려면 무엇을 써야 하나 — DB 를 건드리지 않는 계산.

    existing: 지금 그 사업의 웹 후기 글 [{id, title, content, is_hidden, author_label, source_key}]
    desired:  community_review_posts() 결과
    taken:    다른 사업의 글이 이미 쓰고 있는 source_key — 같은 원문을 두 사업에 싣지 않는다
    돌려주는 값: {create: [글], update: [(id, 글)], hide: [id], unchanged: n, duplicate: n}

    source_key 가 같은 글끼리 맞추고, 키가 없는 옛 글(사업별 1건이던 때의 글)은 남는 후기에 차례로 물려준다 —
    글 id 가 그대로라 달려 있던 댓글이 남는다. 해설에서 빠진 후기의 글은 지우지 않고 숨긴다.
    """
    taken = taken or set()
    by_key = {r["source_key"]: r for r in existing if r.get("source_key")}
    legacy = [r for r in existing if not r.get("source_key")]
    plan: dict = {"create": [], "update": [], "hide": [], "unchanged": 0, "duplicate": 0}
    for post in desired:
        if post["source_key"] in taken:
            plan["duplicate"] += 1
            continue
        row = by_key.pop(post["source_key"], None) or (legacy.pop(0) if legacy else None)
        if row is None:
            plan["create"].append(post)
        elif (
            row.get("source_key") == post["source_key"]
            and row.get("title") == post["title"]
            and row.get("content") == post["content"]
            and row.get("author_label") == store.SUMMARY_AUTHOR
            and not row.get("is_hidden")
        ):
            plan["unchanged"] += 1
        else:
            plan["update"].append((row["id"], post))
    plan["hide"] = [r["id"] for r in [*by_key.values(), *legacy] if not r.get("is_hidden")]
    return plan


def _plan_action(plan: dict) -> str:
    """계획을 한 낱말로 — 반영 결과 표에 싣는 값."""
    for key, word in (("create", "created"), ("update", "updated"), ("hide", "hidden")):
        if plan[key]:
            return word
    return "unchanged"


def _apply_review_plan(program_id: str, plan: dict, name: str | None, slug: str | None) -> None:
    for post in plan["create"]:
        store.community_summary_insert(program_id, post, program_name=name, program_slug=slug)
    for post_id, post in plan["update"]:
        store.community_summary_update(post_id, post)
    for post_id in plan["hide"]:
        store.community_summary_hide(post_id)


def _plan_counts(plan: dict) -> dict:
    return {
        "created": len(plan["create"]),
        "updated": len(plan["update"]),
        "hidden": len(plan["hide"]),
        "unchanged": plan["unchanged"],
        "duplicate": plan["duplicate"],
    }


SUMMARY_MIGRATION_HINT = "032_community_web_reviews.sql 필요"


def sync_community_summary(
    program_id: str, guide: dict | None, name: str | None = None, slug: str | None = None
) -> dict:
    """해설을 저장한 뒤 그 사업의 게시판 웹 후기 글을 맞춘다 — 후기마다 한 건(있으면 고침·없으면 만듦).

    해설에서 빠진 후기의 글은 지우지 않고 숨긴다(회원이 달아 둔 댓글이 있을 수 있다).
    """
    if not program_id:
        return {"skipped": "program_id 없음"}
    desired = community_review_posts(guide, name or "")
    try:
        existing = store.community_summary_rows(program_id)
        taken = store.community_summary_keys_elsewhere([p["source_key"] for p in desired], program_id)
        plan = plan_review_posts(existing, desired, taken)
        _apply_review_plan(program_id, plan, name, slug)
    except Exception as e:  # noqa: BLE001 — 032 이전 DB(칸 없음)여도 해설 저장은 그대로 끝난다
        return {"skipped": f"{SUMMARY_MIGRATION_HINT} — {str(e)[:160]}"}
    return {"action": _plan_action(plan), **_plan_counts(plan)}


def community_summary_seed(limit: int = 20, dry_run: bool = False) -> dict:
    """해설에 웹 후기가 있는 공개 글의 게시판 글을 맞춘다 (백필·수동).

    글이 없는 후기는 만들고, **옛 기준(사업별 1건·합쳐 쓴 글)으로 들어간 글도 후기별 글로 다시 쓴다.**
    apply-refined 가 반영을 마친 뒤 조금씩 돌려, 이미 공개된 글도 시간이 지나면 채워지게 한다.
    limit 은 손댈 사업 수다.

    순서: **새로 발행·갱신된 글부터**(collected_at 최신순) 보고, 남는 자리에만 조회 많은 글의 빈 후기를 채운다.
    예전에는 조회수 우선 한 줄로만 읽어, 조회 0 인 새 글(오늘 발행분)이 상한(150건) 밖으로 밀려
    상세에는 후기가 보이는데 게시판에는 안 올라갔다(2026-12-05 도담도담·아이모아카드 4건).
    """
    n_items = min(max(limit, 1), 50)
    fetch = min(max(n_items * 5, 40), 200)
    try:
        rows = store.community_summary_all()
    except Exception as e:  # noqa: BLE001
        return {"count": 0, "items": [], "error": f"{SUMMARY_MIGRATION_HINT} — {str(e)[:160]}"}
    by_program: dict[str, list[dict]] = {}
    owners: dict[str, set[str]] = {}  # source_key → 그 원문을 싣고 있는 사업들(보이는 글만)
    for row in rows:
        pid = str(row.get("program_id") or "")
        if not pid:
            continue
        by_program.setdefault(pid, []).append(row)
        if row.get("source_key") and not row.get("is_hidden"):
            owners.setdefault(row["source_key"], set()).add(pid)
    picked: list[tuple[dict, dict]] = []
    checked = kept = 0
    seen: set[str] = set()

    def _program_rows():
        """① 새 글(최근 수집) 먼저 ② 남는 자리는 조회 많은 글 — 두 번 읽되, 상한을 채우면 ②는 안 읽는다."""
        yield from store.programs_with_guide(fetch, order="collected_at.desc")
        yield from store.programs_with_guide(fetch)

    for r in _program_rows():
        pid = str(r.get("id") or "")
        if not pid or pid in seen:
            continue
        seen.add(pid)
        desired = community_review_posts(r.get("guide"), r.get("name") or "")
        existing = by_program.get(pid, [])
        if not desired and not existing:
            continue
        checked += 1
        taken = {key for key, pids in owners.items() if pids - {pid}}
        plan = plan_review_posts(existing, desired, taken)
        if not (plan["create"] or plan["update"] or plan["hide"]):
            kept += 1
            continue
        # 이번 실행에서 싣기로 한 원문은 뒤에 오는 사업이 다시 싣지 못하게 잡아 둔다
        for post in [*plan["create"], *(p for _, p in plan["update"])]:
            owners.setdefault(post["source_key"], set()).add(pid)
        picked.append((r, plan))
        if len(picked) >= n_items:
            break
    items = []
    for r, plan in picked:
        item: dict = {
            "program_id": r["id"],
            "name": r.get("name"),
            "titles": [p["title"] for p in [*plan["create"], *(p for _, p in plan["update"])]],
            "mode": "create" if plan["create"] and not plan["update"] else "update",
            **_plan_counts(plan),
        }
        if not dry_run:
            try:
                _apply_review_plan(r["id"], plan, r.get("name"), r.get("slug"))
                item["action"] = _plan_action(plan)
            except Exception as e:  # noqa: BLE001 — 한 사업이 실패해도 나머지는 계속한다
                item["skipped"] = f"{SUMMARY_MIGRATION_HINT} — {str(e)[:160]}"
        items.append(item)
    return {
        "count": len(items),
        "created": sum(i["created"] for i in items),
        "updated": sum(i["updated"] for i in items),
        "hidden": sum(i["hidden"] for i in items),
        "duplicate": sum(i["duplicate"] for i in items),
        "already_ok": kept,
        "checked": checked,
        "dry_run": dry_run,
        "items": items,
    }


def guide_save(items: list[dict]) -> dict:
    """guide_next 로 받은 사업의 해설 저장. 각 item: {id, guide}. 규격 오류가 있으면 저장하지 않는다."""
    ok, errors = 0, []
    summaries: list[dict] = []
    for it in items:
        pid = it.get("id")
        raw = it.get("guide")
        patch = it.get("guide_patch")
        if pid and isinstance(patch, dict):
            # 값이 None 인 칸은 지운다 (예: 2년 넘은 후기를 빼면서 tips 도 없앨 때 {"tips": None})
            merged = {**(store.program_guide(pid) or {}), **patch}
            raw = {k: v for k, v in merged.items() if v is not None}
        guide, errs = clean_guide(raw)
        if not pid:
            errors.append({"item": it.get("name"), "error": "id 필수"})
        elif errs:
            errors.append({"id": pid, "error": errs})
        elif not guide:
            errors.append({"id": pid, "error": "guide 가 비어 있음"})
        else:
            try:
                prog = store.program_get(pid, "id,name,slug,guide,source,source_id") or {}
            except Exception:  # noqa: BLE001 — 이름을 못 읽어도 해설 저장은 끝난다
                prog = {}
            # 원문을 보고 쓰는 칸을 고쳤으면 전문을 끝까지 읽었어야 한다 (후기 칸만 고친 저장은 검사하지 않는다)
            problem = guide_receipts_problem(prog, guide, patch, it.get("receipts"))
            if problem:
                errors.append({"id": pid, "error": problem})
                continue
            store.programs_update(pid, {"guide": guide, **detail_columns(guide), "collected_at": n.today().isoformat()})
            ok += 1
            # 해설의 웹 후기를 후기 게시판에도 후기별로 올린다(032 전 DB 면 건너뜀)
            summaries.append({"id": pid, **sync_community_summary(pid, guide, prog.get("name"), prog.get("slug"))})
    return {
        "saved": ok,
        "errors": errors,
        "detail_columns_skipped": store.detail_columns_missing(),
        "community_summaries": summaries,
    }


# ── 개발·품질 시험용: 출처마다 N건 고르기 (docs/content-quality.md 7항) ─────────
PICK_STAGES = ["normalized", "filtered", "pending_detail"]
PICK_RECRUIT = ["open", "always"]
# 기간 불명(unknown)은 상세조회가 모집 상태를 판정해 주는 출처에서만 후보로 (복지로 지자체는 상세의 시행기간으로 판정)
# 정부24 의 대표 제도(근로·자녀장려금, 구직급여, 육아휴직급여, 청년월세…)는 본문에 날짜가 없어 기간 불명으로 잡힌다 — 빼면 가장 많이 찾는 글을 못 고른다
PICK_RECRUIT_WITH_UNKNOWN = {"bokjiro_local", "gov24"}


def pick_ok(status: str, source: str, named: bool) -> bool:
    """상세조회 뒤 이 건을 고를지. 모집중·상시는 고른다.
    정부24 의 기간 불명은 **이름을 지정해 고를 때만** 통과 — 대표 제도(기초연금·구직급여·근로장려금…)는 신청 기한이
    "만 65세 생일 한 달 전부터" 같은 문장이라 상세를 봐도 판정이 안 된다 (2026-11-17: 이 때문에 6건을 못 골랐다).
    이름 없이 훑을 때는 접수가 끝난 공고가 섞이므로 그대로 건너뛴다. 통과한 건은 recruit_status 가 unknown 인 채로
    가니, 가공할 때 deadline_text 를 읽고 접수가 끝난 건("2026년 상반기")은 저장하지 않는다."""
    return status in PICK_RECRUIT or (status == "unknown" and named and source == "gov24")


def _pick_order(ad: SourceAdapter | None, rows: list[dict]) -> list[dict]:
    """고를 순서. ad 가 None(등록되지 않은 출처)이면 최근 수정·등록 순."""

    def norm(r):
        return r.get("normalized") or {}

    name = ad.name if ad else ""
    if ad and name == "gov24":  # 조회수 높은 순
        return sorted(rows, key=lambda r: ad.views(r.get("raw") or {}) or 0, reverse=True)
    if name == "kstartup":  # 마감이 넉넉한 순 (곧 마감되면 바로 내려가므로)
        return sorted(rows, key=lambda r: norm(r).get("application_end") or "", reverse=True)
    ordered = sorted(rows, key=lambda r: r.get("item_date") or "", reverse=True)  # 최근 수정·등록 순
    if name == "bokjiro_local":  # 서로 다른 시도에서 먼저
        seen, first, rest = set(), [], []
        for r in ordered:
            region = norm(r).get("region")
            (rest if region in seen else first).append(r)
            seen.add(region)
        return first + rest
    return ordered


# 칸마다 '알려 줄 것이 없다' 로 보는 길이 — 대상은 한 문장, 신청은 "방문신청" 류, 지원 내용은 금액 한 마디보다 짧을 때 (규칙 8항)
THIN_CHARS_BY_FIELD = {"target": 40, "benefit": 15, "apply": 30}


def thin_fields(norm: dict) -> list[str]:
    """원문에서 내용이 거의 없는 칸 — 대상(선정기준 포함)·지원 내용·신청 방법. 둘 이상이면 글로 올릴 만하지 않다."""
    parts = {
        "target": f"{norm.get('target_raw') or ''} {norm.get('criteria_raw') or ''}",
        "benefit": norm.get("benefit_raw") or "",
        "apply": norm.get("apply_raw") or "",
    }
    return [k for k, v in parts.items() if len(re.sub(r"\s+", " ", v).strip()) < THIN_CHARS_BY_FIELD[k]]


def staging_pick(
    per_source: int = 5,
    source: str | None = None,
    dry_run: bool = False,
    name: str | None = None,
    min_views: int = 0,
    skip_thin: bool = True,
) -> dict:
    """출처마다 per_source 건을 골라 2차 가공 대상으로 만든다.
    선별 — skip_thin: 원문이 얇은 건(대상·지원 내용·신청 방법 중 둘 이상이 한 문장 이하)은 고르지 않는다.
    min_views: 정부24 조회수가 이보다 적으면 고르지 않는다. name: 이름에 이 말이 든 건만(쉼표로 여러 개).
    고른 건마다 demand(정부24 조회수 + 네이버 블로그 글 수)를 붙인다 — 검색 수요를 보고 올릴지 정한다.
    - 모집중·상시만 (기간 불명은 상세조회 뒤 다시 판정. name 을 지정한 정부24 건은 기간 불명이어도 고른다 — pick_ok)
    - 고른 건은 상세를 조회해 원문을 보강하고(raw_detail 보관), stage 를 normalized 로 바꾼다
    - 돌려주는 items 는 staging_next 와 같은 모양 → 바로 규칙대로 가공해 staging_save_refined 로 저장
    dry_run: API 호출·저장 없이 고를 후보만 보여 준다."""
    per_source = max(1, min(per_source, 10))
    _usage_load()
    names = [s.strip() for s in source.split(",")] if source else None
    report, items = [], []
    for ad in adapters("all" if not names else ",".join(names)):
        recruit = PICK_RECRUIT + (["unknown"] if ad.name in PICK_RECRUIT_WITH_UNKNOWN else [])
        wanted = [w.strip() for w in (name or "").split(",") if w.strip()]
        rows = _pick_order(ad, store.staging_candidates(ad.name, PICK_STAGES, recruit, names=wanted))
        picked, skipped, errors = [], 0, []
        skipped_thin: list[str] = []
        skipped_notice: list[str] = []
        low_demand = 0
        for r in rows:
            if len(picked) >= per_source:
                break
            norm = r.get("normalized") or {}
            if wanted and not any(w in (norm.get("name") or "") for w in wanted):
                continue
            label = {"source_id": r["source_id"], "name": norm.get("name"), "stage": r["stage"]}
            views = ad.views(r.get("raw") or {})
            if views is not None:  # 조회수를 주는 출처(정부24)만 — 고른 이유를 보여 준다
                label["views"] = views
                if views < min_views:
                    low_demand += 1
                    continue
            # 목록에 본문이 다 있는 출처는 여기서 바로 거른다 (상세조회가 필요한 출처는 조회 뒤에)
            if skip_thin and not ad.has_detail and len(thin_fields(norm)) >= 2:
                if len(skipped_thin) < 10:
                    skipped_thin.append(norm.get("name") or r["source_id"])
                continue
            # 시설 이용료 감면 안내만 적힌 공고 — 글을 쓸 내용이 없으니 대기열 자리를 쓰지 않는다 (2026-12-01)
            if n.is_facility_notice(norm):
                if len(skipped_notice) < 10:
                    skipped_notice.append(norm.get("name") or r["source_id"])
                digest = str(r.get("content_hash") or "")
                if not dry_run and digest:
                    try:
                        store.staging_skip(ad.name, r["source_id"], digest, reason=n.FACILITY_NOTICE_REASON)
                    except store.StoreError:
                        pass
                continue
            if dry_run:
                unknown = r.get("recruit_status") == "unknown"
                if not unknown or not ad.supports_detail() or pick_ok("unknown", ad.name, bool(wanted)):
                    picked.append({**label, "recruit_status": "unknown"} if unknown else label)
                continue
            p = _program_from_norm(norm)
            raw_detail = None
            if ad.supports_detail():
                try:
                    p, raw_detail = _with_detail(ad, p)
                except Exception as e:  # noqa: BLE001 — 상세가 실패해도 목록 원문으로 진행
                    errors.append({"source_id": r["source_id"], "error": str(e)[:200]})
            if skip_thin and ad.has_detail and len(thin_fields(p.to_json())) >= 2:
                # 상세를 받아 봐도 얇다 — 원문은 저장해 두되(다시 조회하지 않게) 고르지 않는다
                store.staging_patch(ad.name, p.source_id, {"normalized": p.to_json(), "raw_detail": raw_detail})
                if len(skipped_thin) < 10:
                    skipped_thin.append(p.name)
                continue
            if not pick_ok(p.recruit_status, ad.name, bool(wanted)):
                # 상세조회 뒤에도 모집중·상시가 아니면 고르지 않는다 (이름을 지정한 정부24 기간 불명은 예외 — pick_ok).
                # 마감·예정이 확인된 건만 filtered 로, 여전히 불명이면 원래 단계 그대로 둬 다음 수집·가공에서 다시 볼 수 있게 한다.
                skipped += 1
                patch = {"normalized": p.to_json(), "raw_detail": raw_detail, "recruit_status": p.recruit_status}
                if p.recruit_status in ("closed", "upcoming"):
                    patch["stage"] = "filtered"
                store.staging_patch(ad.name, p.source_id, patch)
                continue
            store.staging_patch(
                ad.name,
                p.source_id,
                {
                    "normalized": p.to_json(),
                    "raw_detail": raw_detail,
                    "stage": "normalized",
                    "recruit_status": p.recruit_status,
                },
            )
            # 검색 수요 — 정부24 조회수 + 네이버 블로그에 사업명으로 걸리는 글 수 (정확한 검색량은 아니고 가늠용)
            demand = {"views": views, "blog_posts": reviews.blog_total(f'"{p.name}"')}
            picked.append({**label, "detail": bool(raw_detail), "demand": demand})
            items.append({**_item_for_refine(p.to_json()), "demand": demand})
        report.append(
            {
                "source": ad.name,
                "candidates": len(rows),
                "picked": picked,
                "skipped_after_detail": skipped,
                "skipped_thin": skipped_thin,
                "skipped_facility_notice": skipped_notice,
                "skipped_low_views": low_demand,
                "errors": errors,
            }
        )
    _usage_save()
    return {"dry_run": dry_run, "sources": report, "count": len(items), "items": items}


# ── 영구 스킵 — 2차 가공에서 뺀 건이 다음 대기열에 다시 나오지 않게 ──────────
def staging_skip_items(items: list[dict], reason: str | None = None, dry_run: bool = False) -> dict:
    """2차 가공에서 뺀 건을 **영구 스킵**한다 — 다음 `staging_next`·`export-pending` 에 다시 나오지 않는다.

    items: [{source, source_id, content_hash?, name?, reason?}] — content_hash 를 비우면 지금 DB 값을 쓴다.
    건별 reason 이 함수 인자보다 우선한다. 스킵은 `stage='skipped'` 로 내리고(025 컬럼에 사유·시각 보관),
    `filtered`(모집 상태로 걸러진 건)와 구분해 수집의 `_reopen_upcoming` 이 다시 올리지 않는다.

    지금 `normalized` 인 건만 스킵한다 — 이미 가공·발행된 건은 공개 글이라 `cleanup_expired`·`status` 로 다룬다.
    원문이 바뀌면 다음 수집이 다시 `normalized` 로 올린다(스킵은 그 원문에 대한 판단이다).
    스킵을 풀려면 `staging_unskip`. dry_run=True 면 저장 없이 대상만 보여 준다.
    """
    ok, applied, already, errors = 0, [], [], []
    for it in items:
        src, sid = it.get("source"), it.get("source_id")
        label = {"source": src, "source_id": sid, "name": it.get("name")}
        if not (src and sid):
            errors.append({**label, "error": "source, source_id 필수"})
            continue
        row = store.staging_get(src, sid)
        if not row:
            errors.append({**label, "error": "staging 에 그 건이 없다"})
            continue
        stage = row.get("stage")
        if stage == "skipped":
            already.append({**label, "why": "이미 스킵된 건"})
            continue
        if stage != "normalized":
            errors.append(
                {**label, "error": f"{stage} 단계라 스킵할 수 없다 — 스킵은 아직 가공하지 않은(normalized) 건에만 한다"}
            )
            continue
        h = str(it.get("content_hash") or row.get("content_hash") or "")
        if not h:
            errors.append({**label, "error": "content_hash 가 없다 — 어느 원문에 대한 판단인지 알 수 없다"})
            continue
        if row.get("content_hash") != h:
            already.append({**label, "why": "content_hash 가 지금 DB 와 다르다 — 원문이 바뀌었으니 다시 판단해야 한다"})
            continue
        why = it.get("reason") or reason
        if not dry_run and not store.staging_skip(src, sid, h, reason=why):
            already.append({**label, "why": "그사이 다른 곳이 먼저 처리했다"})
            continue
        ok += 1
        applied.append({**label, "reason": why, "dry_run": dry_run})
    return {
        "dry_run": dry_run,
        "skipped": ok,
        "items": applied,
        "already": already,
        "errors": errors,
        "skip_columns_skipped": store.skip_columns_missing(),
    }


def staging_unskip(source: str, source_id: str | None = None, limit: int = 100, dry_run: bool = True) -> dict:
    """스킵을 풀어 2차 가공 대기(normalized)로 되돌린다 — 기본은 미리보기(dry_run=True).

    source_id 를 주면 그 한 건, 비우면 그 출처의 스킵된 건을 limit 만큼. 규칙이 바뀌어 다시 볼 때 쓴다.
    """
    limit = max(1, min(limit, 500))
    if source_id:
        row = store.staging_get(source, source_id)
        rows = [row] if row else []
    else:
        rows = store.staging_select("skipped", source, limit=limit, select="source_id,normalized,stage")
    rows = [r for r in rows if r and r.get("stage") == "skipped"]
    done = []
    for r in rows:
        if not dry_run:
            store.staging_unskip(source, r["source_id"])
        done.append({"source_id": r["source_id"], "name": (r.get("normalized") or {}).get("name")})
    return {"dry_run": dry_run, "source": source, "restored": len(done), "items": done[:50]}


# ── 걸러진 건 되돌리기 / 원본 응답 들여다보기 ────────────────────────
def staging_requeue(source: str | None = None, recruit: str = "open", limit: int = 100, dry_run: bool = True) -> dict:
    """filtered 로 걸러진 건 중 recruit 모드에 맞는 것(기본 open = 모집중·상시·기간 불명)을 2차 가공 대기(normalized)로 되돌린다.
    예: 신청기간 있는 것만 수집했을 때 걸러진 상시 제도 되살리기. 기본은 미리보기(dry_run=True)."""
    if recruit not in RECRUIT_MODES:
        raise ValueError(f"recruit 은 {list(RECRUIT_MODES)} 중 하나")
    allowed = sorted(RECRUIT_MODES[recruit])
    limit = max(1, min(limit, 2000))
    names = [s.strip() for s in source.split(",")] if source else [ad.name for ad in adapters("all")]
    reg = load_sources()
    report = []
    for name in names:
        cls = reg.get(name)
        rows = store.staging_candidates(name, ["filtered"], allowed, limit=limit)
        rows = _pick_order(cls() if cls else None, rows)[:limit]
        if not dry_run:
            for r in rows:
                store.staging_patch(name, r["source_id"], {"stage": "normalized"})
        report.append(
            {
                "source": name,
                "count": len(rows),
                "by_status": dict(Counter(r.get("recruit_status") for r in rows)),
                "samples": [
                    {"source_id": r["source_id"], "name": (r.get("normalized") or {}).get("name")} for r in rows[:5]
                ],
            }
        )
    return {"dry_run": dry_run, "recruit": recruit, "sources": report}


def _shape(v, depth: int = 0):
    """응답 원본의 모양 — 키와 값의 앞부분만 (전체를 토큰으로 쏟지 않게)."""
    if isinstance(v, dict):
        return {k: _shape(x, depth + 1) for k, x in list(v.items())[:60]}
    if isinstance(v, list):
        return [_shape(x, depth + 1) for x in v[:3]] + (["…"] if len(v) > 3 else [])
    if isinstance(v, str):
        return v if len(v) <= 120 else v[:120] + "…"
    return v


def staging_inspect(source: str, source_id: str) -> dict:
    """한 건의 저장 상태 — 목록 원본(raw)·상세 응답 원본(raw_detail)의 키와 값 앞부분, 1차 가공 결과.
    정부24 상세·지원조건처럼 필드 이름을 확인하지 못한 응답을 실제로 보고 매핑을 고칠 때 쓴다."""
    row = store.staging_get(source, source_id)
    if not row:
        return {"found": False, "source": source, "source_id": source_id}
    return {
        "found": True,
        "stage": row.get("stage"),
        "recruit_status": row.get("recruit_status"),
        "raw_keys": sorted((row.get("raw") or {}).keys()),
        "raw_detail": _shape(row.get("raw_detail")),
        "normalized": _shape(row.get("normalized")),
        "refined_keys": sorted((row.get("refined") or {}).keys()),
    }


# ── 기존 글 점검 (docs/daily-routine.md ②) ─────────────────────────
VERIFY_STALE_DAYS = 30
THIN_CHARS = 400


def _link_status(url: str | None) -> str | None:
    """원문 링크가 열리는지. 접속 자체가 안 되면(차단·시간 초과) 죽었다고 단정하지 않고 unreachable."""
    if not url or not url.startswith("http"):
        return None
    try:
        r = http._client.get(url, follow_redirects=True, timeout=6)
    except Exception:  # noqa: BLE001
        return "unreachable"
    return "ok" if r.status_code < 400 else f"dead:{r.status_code}"


def verify_next(limit: int = 10, dry_run: bool = False) -> dict:
    """원문을 확인한 지 가장 오래된 공개 글의 원문을 다시 받아 지금 글의 원문과 비교한다.
    - 같으면 정보 확인일(collected_at)만 오늘로
    - 다르면 재가공 대기로 되돌린다 → staging_next 가 update_of 로 맨 먼저 준다
    - 출처가 모집 종료라고 하면 application_end 를 채워 다음 마감 정리가 내리게 한다
    - 원문이 안 오거나 오류면 손대지 않고 보고만 (다음 날 다시 본다)
    상세조회가 있는 출처(복지로)만 원문을 다시 받는다. 나머지는 매일 수집이 지문으로 확인하므로 링크만 본다."""
    rows = store.programs_verify_due(min(max(limit, 1), 30))
    reg = load_sources()
    _usage_load()
    today = n.today().isoformat()
    # 링크 확인은 한꺼번에 — 하나씩 하면 느린 사이트 몇 곳 때문에 도구 호출이 시간 초과된다 (11-11 실제 실행에서 10건이 끊겼다)
    with ThreadPoolExecutor(max_workers=8) as pool:
        links = dict(zip([r["id"] for r in rows], pool.map(lambda r: _link_status(r.get("url")), rows), strict=True))
    out, counts = [], Counter()
    for r in rows:
        src, sid = r.get("source") or "", r.get("source_id") or ""
        entry = {"name": r["name"], "source": src, "last_checked": r.get("collected_at")}
        fields: dict = {"collected_at": today}
        link = links.get(r["id"])
        if link:
            entry["link"] = link
            fields.update({"link_status": link, "link_checked_at": today})
        cls = reg.get(src)
        ad = cls() if cls else None
        st = store.staging_get(src, sid) if ad and ad.has_detail else None
        if not ad or not ad.has_detail:
            entry["result"] = "link_only"  # 원문 변경은 매일 수집이 본다
        elif not st or not st.get("normalized") or st.get("stage") != "published":
            entry["result"] = (
                "skipped"  # 이미 재가공 대기 중이거나 staging 에 없음 — 확인한 게 아니니 날짜를 올리지 않는다
            )
            fields.pop("collected_at")
        elif (left := http.remaining(src)) is not None and left <= DETAIL_RESERVE:
            entry["result"] = "limit"  # 오늘 호출 한도가 거의 찼다 — 확인일을 올리지 않고 내일 다시
            fields.pop("collected_at")
        else:
            try:
                old = st["normalized"]
                p, raw_detail = _with_detail(ad, _program_from_norm(old))
                new = p.to_json()
                changes = diff_normalized(old, new)
                if not raw_detail:
                    entry["result"] = "source_missing"
                    fields.pop("collected_at")  # 확인 못 했으니 날짜를 올리지 않는다
                elif p.recruit_status == "closed":
                    entry["result"] = "closed"
                    if not dry_run:
                        _close_published(src, sid, p.application_end)
                elif changes:
                    entry["result"] = "changed"
                    entry["changes"] = [c.get("field") for c in changes]
                    if not dry_run:
                        store.staging_patch(
                            src,
                            sid,
                            {
                                "normalized": new,
                                "raw_detail": raw_detail,
                                "stage": "normalized",
                                "prev_normalized": old,
                            },
                        )
                else:
                    entry["result"] = "unchanged"
            except Exception as e:  # noqa: BLE001 — 한 건이 실패해도 나머지는 계속
                entry["result"] = "error"
                entry["error"] = str(e)[:200]
                fields.pop("collected_at", None)
        counts[entry["result"]] += 1
        if link and link.startswith("dead"):
            counts["dead_link"] += 1
        if not dry_run and fields:
            store.programs_update(r["id"], fields)
        out.append(entry)
    _usage_save()
    return {"dry_run": dry_run, "checked": len(out), "counts": dict(counts), "items": out}


def audit_summary(rows: list[dict], today: date, rules_version: str | None) -> dict:
    """점검 현황 — 숫자와 사람이 볼 목록(각 최대 10개). DB 를 읽지 않는 순수 계산이라 따로 시험한다."""

    def days_since(v) -> int | None:
        d = n.ymd(str(v)[:10]) if v else None
        return (today - d).days if d else None

    def names(items) -> list[str]:
        return [r["name"] for r in items][:10]

    stale = [r for r in rows if (d := days_since(r.get("collected_at"))) is None or d > VERIFY_STALE_DAYS]
    no_review = [r for r in rows if not (r.get("guide") or {}).get("reviews_checked")]
    review_stale = [
        r
        for r in rows
        if (d := days_since((r.get("guide") or {}).get("reviews_checked"))) is not None and d > VERIFY_STALE_DAYS
    ]
    dead = [r for r in rows if str(r.get("link_status") or "").startswith("dead")]
    old_rules = [r for r in rows if rules_version and r.get("rules_version") != rules_version]
    thin = [r for r in rows if len(re.sub(r"<[^>]+>", "", r.get("content_html") or "")) < THIN_CHARS]
    by_name: dict[str, list[dict]] = {}
    for r in rows:
        by_name.setdefault(re.sub(r"\s+", "", r["name"]), []).append(r)
    dup = [g[0]["name"] for g in by_name.values() if len(g) > 1][:10]
    return {
        "total": len(rows),
        "source_check_overdue": {"count": len(stale), "days": VERIFY_STALE_DAYS, "examples": names(stale)},
        "reviews_never_checked": {"count": len(no_review), "examples": names(no_review)},
        "reviews_check_overdue": {"count": len(review_stale), "examples": names(review_stale)},
        "dead_links": {"count": len(dead), "examples": names(dead)},
        "old_rules": {"count": len(old_rules), "current": rules_version, "examples": names(old_rules)},
        "duplicate_names": {"count": len(dup), "examples": dup},
        "thin_content": {"count": len(thin), "under_chars": THIN_CHARS, "examples": names(thin)},
    }


def audit_status() -> dict:
    return audit_summary(store.programs_audit_rows(), n.today(), _rules_version())


def requeue_published(
    limit: int = 10, dry_run: bool = True, reason: str = "rules", budget_chars: int = BUDGET_CHARS
) -> dict:
    """공개 글을 재가공 대기로 되돌린다 (리필의 '재가공'). 원문은 그대로라 staging_next 의 update_of.reason 에 이유가 나온다.

    reason="rules"(기본): 지금 규칙이 아닌 버전으로 쓴 글 — 규칙 전체를 다시 적용해 쓴다.
    reason="full_source": 전문 저장본은 채워졌지만 AI 가 아직 끝까지 읽고 다시 쓰지 않은 글(리필 ②) — 조회수 높은 글부터,
      전문 글자 합이 budget_chars 를 넘으면 거기서 끊는다(최소 1건). 저장이 확인표 검사를 통과하면 대상에서 빠지므로
      언제 멈춰도 이어서 돈다. 결과의 remaining 이 남은 글 수, source_pending 이 아직 전문을 못 채운 글 수(리필 ① 대상).
    """
    if reason not in ("rules", "full_source"):
        raise ValueError("reason 은 rules | full_source")
    limit = min(max(limit, 1), 50)
    progress: dict = {}
    if reason == "rules":
        version = _rules_version()
        if not version:
            return {"error": "현재 규칙 버전을 읽지 못함"}
        rows = store.programs_old_rules(version, limit)
        progress["current"] = version
    else:
        pairs = _published_sources()
        if store.sources_missing():
            return {"error": store.SOURCES_MIGRATION_HINT}
        # 다시 받을 파일이 남은 글(is_full 아님)은 일부만 읽힌 전문이라 아직 올리지 않는다
        rows = [
            {**r, "chars": row.get("chars") or 0} for r, row in pairs if row and row.get("refill") and full.is_full(row)
        ]
        progress["source_pending"] = sum(1 for _, row in pairs if not full.is_full(row))
    budget = _SourceBudget(budget_chars)
    picked = []
    for r in rows:
        if len(picked) >= limit:
            break
        st = store.staging_get(r.get("source") or "", r.get("source_id") or "")
        if not st or st.get("stage") != "published" or not st.get("normalized"):
            continue
        if reason == "full_source":
            if not budget.take({"source_info": r}):
                break
            picked.append({"name": r["name"], "chars": r["chars"]})
        else:
            picked.append({"name": r["name"], "rules_version": r.get("rules_version")})
        if not dry_run:
            store.staging_patch(
                r["source"],
                r["source_id"],
                {"stage": "normalized", "prev_normalized": {**st["normalized"], "_requeue": reason}},
            )
    if reason == "full_source":
        # 이미 재가공 대기에 올라가 있는 글(아직 저장 전)도 남은 수에 든다
        progress["remaining"] = len(rows) - (0 if dry_run else len(picked))
    return {"dry_run": dry_run, "reason": reason, **progress, "requeued": len(picked), "items": picked}


# ── 큐레이션 페이지 (curated_pages) — 상황별 가이드 · 제도 비교 · 계산기 법정 수치 ─────────
# 웹의 /guide·/compare 본문과 계산기 법정 수치가 DB 로 옮겨졌다(마이그레이션 020·021). 이 표도 수집 결과처럼 낡는다:
# 제도 금액·기한이 바뀌고, 걸어 둔 지원사업이 마감되거나 사라진다. 그래서 매일 루틴이
# curated_stale 로 오래된 페이지를 찾고, 내용을 확인한 뒤 curated_save 로 저장한다.
CURATED_KINDS = ("guide", "compare", "calc_rule")
CURATED_STATUS = ("published", "draft", "archived")
CURATED_STALE_DAYS = 30
CURATED_SEED_FILE = config.REPO_ROOT / "pipeline" / "sql" / "seed" / "curated_pages.json"
CURATED_MAX_PAYLOAD = 200_000  # jsonb 한 행 상한 (넘으면 저장 거부 — 실수로 통짜 HTML 을 넣는 일 방지)
_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,79}$")
# 확인일은 DB date 칸 — 형식이 흐트러지면 웹의 '내용 확인일' 이 이상해진다 (ymd 는 2026/11/18 도 받아 준다)
_ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _str_list(value, cap: int, each: int) -> tuple[list[str], list[str]]:
    """문자열 배열 검사 — 아닌 값은 버리고 오류를 모은다."""
    if value is None:
        return [], []
    if not isinstance(value, list):
        return [], ["목록(배열)이어야 합니다"]
    out, errs = [], []
    for v in value:
        if not isinstance(v, str) or not v.strip():
            errs.append("빈 값은 넣을 수 없습니다")
            continue
        if len(v) > each:
            errs.append(f"{each}자를 넘는 값이 있습니다 ({v[:20]}…)")
            continue
        out.append(v.strip())
    return out[:cap], errs


def clean_curated(item: dict) -> tuple[dict, list[str]]:
    """curated_save·curated_seed 가 받은 한 건을 검사해 저장할 칸만 남긴다.

    보낸 칸만 돌려준다 — curated_save 는 이 차이로 '바꿀 칸만' 패치한다(본문 전체를 다시 보내지 않아도 됨).
    """
    out: dict = {}
    errs: list[str] = []

    kind = item.get("kind")
    if kind is not None:
        if kind in CURATED_KINDS:
            out["kind"] = kind
        else:
            errs.append("kind 는 guide, compare, calc_rule")

    if "slug" in item and item["slug"] is not None:
        slug = str(item["slug"]).strip()
        if _SLUG_RE.match(slug):
            out["slug"] = slug
        else:
            errs.append(f"slug 형식이 잘못됨: {slug!r} (영소문자·숫자·하이픈)")

    for key, cap in (("title", 160), ("short", 200), ("description", 300)):
        if key in item and item[key] is not None:
            value = str(item[key]).strip()
            if not value:
                errs.append(f"{key} 가 비었습니다")
            elif len(value) > cap:
                errs.append(f"{key} 는 {cap}자까지 ({len(value)}자)")
            else:
                out[key] = value

    if "keywords" in item:
        values, e = _str_list(item["keywords"], 12, 60)
        errs += [f"keywords: {x}" for x in e]
        out["keywords"] = values

    for key, cap in (("linked_program_slugs", 30), ("category_tags", 6), ("source_urls", 8)):
        if key in item:
            values, e = _str_list(item[key], cap, 400)
            errs += [f"{key}: {x}" for x in e]
            out[key] = values

    if out.get("category_tags"):
        bad = [c for c in out["category_tags"] if c not in n.CATEGORIES]
        if bad:
            errs.append(f"category_tags 에 없는 분야: {', '.join(bad)} (허용: {', '.join(n.CATEGORIES)})")

    if "source_urls" in item:
        bad = [u for u in out.get("source_urls", []) if not u.startswith("https://")]
        if bad:
            errs.append(f"source_urls 는 https 주소만: {bad[0]}")

    if "payload" in item and item["payload"] is not None:
        payload = item["payload"]
        if not isinstance(payload, dict):
            errs.append("payload 는 객체(JSON)여야 합니다")
        elif len(json.dumps(payload, ensure_ascii=False)) > CURATED_MAX_PAYLOAD:
            errs.append(f"payload 가 너무 큽니다 ({CURATED_MAX_PAYLOAD}자 초과)")
        else:
            out["payload"] = payload

    if "verified_at" in item and item["verified_at"] is not None:
        raw_date = str(item["verified_at"]).strip()
        d = n.ymd(raw_date) if _ISO_DATE_RE.match(raw_date) else None
        if d:
            out["verified_at"] = d.isoformat()
        else:
            errs.append("verified_at 은 YYYY-MM-DD")

    if "status" in item and item["status"] is not None:
        if item["status"] in CURATED_STATUS:
            out["status"] = item["status"]
        else:
            errs.append(f"status 는 {'|'.join(CURATED_STATUS)}")

    return out, errs


def curated_seed(dry_run: bool = True, kind: str | None = None) -> dict:
    """정적 데이터로 만든 시드(pipeline/sql/seed/curated_pages.json)를 curated_pages 에 넣는다.

    기본은 미리보기(dry_run=True) — 새로 넣을 건수와 덮어쓸 건수를 보여준다.
    같은 (kind, slug) 가 이미 있으면 시드 값으로 **덮어쓴다**(웹이 그동안 고친 본문이 있으면 사라지니 확인 후 실행).
    시드에는 가이드·비교와 함께 계산기 법정 수치(kind=calc_rule, slug=/calculator/<slug>)도 들어 있다 —
    이 행들은 웹 계산기의 기본값(lib/calc-rules.ts)과 같은 모양이다.
    """
    if not CURATED_SEED_FILE.exists():
        return {"error": f"시드 파일이 없습니다: {CURATED_SEED_FILE} (node tools/export_curated_seed.mjs)"}
    raw = json.loads(CURATED_SEED_FILE.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        return {"error": "시드 파일은 목록이어야 합니다"}

    rows, errors = [], []
    for item in raw:
        if not isinstance(item, dict):
            errors.append({"item": str(item)[:40], "error": "객체가 아님"})
            continue
        if kind and item.get("kind") != kind:
            continue
        fields, errs = clean_curated(item)
        if errs:
            errors.append({"item": f"{item.get('kind')}/{item.get('slug')}", "error": errs})
            continue
        if "title" not in fields:
            errors.append({"item": f"{fields.get('kind')}/{fields.get('slug')}", "error": "title 필수"})
            continue
        rows.append(fields)

    existing = {(r["kind"], r["slug"]) for r in store.curated_rows()}
    new = [r for r in rows if (r.get("kind"), r.get("slug")) not in existing]
    updated = [r for r in rows if (r.get("kind"), r.get("slug")) in existing]
    if not dry_run:
        if new:
            store.curated_insert([{**r, "status": r.get("status", "published")} for r in new])
        for r in updated:
            store.curated_update(
                str(r["kind"]), str(r["slug"]), {k: v for k, v in r.items() if k not in ("kind", "slug")}
            )
    return {
        "dry_run": dry_run,
        "total": len(rows),
        "new": len(new),
        "updated": len(updated),
        "items": [{"kind": r.get("kind"), "slug": r.get("slug")} for r in rows],
        "errors": errors,
    }


def curated_list(kind: str | None = None, status: str | None = None) -> dict:
    """지금 DB 에 있는 가이드·비교 목록 (본문 제외)."""
    if kind and kind not in CURATED_KINDS:
        return {"error": f"kind 는 {'|'.join(CURATED_KINDS)}"}
    if status and status not in CURATED_STATUS:
        return {"error": f"status 는 {'|'.join(CURATED_STATUS)}"}
    rows = store.curated_rows(kind, [status] if status else None)
    by_kind = Counter(r["kind"] for r in rows)
    return {
        "count": len(rows),
        "by_kind": dict(by_kind),
        "items": [
            {
                "kind": r["kind"],
                "slug": r["slug"],
                "title": r.get("title"),
                "status": r.get("status"),
                "verified_at": (r.get("verified_at") or "")[:10],
                "updated_at": r.get("updated_at"),
                "linked_programs": len(r.get("linked_program_slugs") or []),
                "category_tags": r.get("category_tags") or [],
            }
            for r in rows
        ],
    }


def curated_get(kind: str, slug: str) -> dict:
    """페이지 하나의 지금 본문(payload 포함) — 고칠 칸만 합쳐 보낼 때."""
    if kind not in CURATED_KINDS:
        return {"error": f"kind 는 {'|'.join(CURATED_KINDS)}"}
    row = store.curated_get(kind, slug)
    if not row:
        return {"found": False, "kind": kind, "slug": slug}
    return {"found": True, "page": row}


def curated_stale(days: int = CURATED_STALE_DAYS, kind: str | None = None, limit: int = 20) -> dict:
    """점검할 큐레이션 페이지 — 확인일이 오래된 것 + 연결 사업이 바뀐 것.

    reasons: verified_missing(확인일 없음) / verified_old(days 초과) / linked_missing(걸어 둔 사업이 사라짐·
    비공개) / linked_closed(걸어 둔 사업이 모두 마감) / no_category(분야가 비어 연결 사업을 못 찾음) /
    category_empty(분야에 공개 사업이 하나도 없음 — 화면의 연결 사업 칸이 빈다).
    계산기 법정 수치(kind=calc_rule)는 지원사업을 걸지 않고 분야도 없으므로 확인일(verified_missing·
    verified_old)만 본다 — 분야·연결 사업 경고를 붙이지 않는다.
    본문(payload)은 주지 않는다 — 고칠 페이지는 curated_get 대신 웹 데이터와 원문을 보고 다시 써서 저장한다.
    """
    rows = store.curated_rows(kind, ["published"])
    today = n.today()
    wanted = [s for r in rows for s in (r.get("linked_program_slugs") or [])]
    linked = store.programs_by_slugs(wanted) if wanted else {}
    # 연결 사업을 slug 로 안 걸고 분야로만 거는 페이지 — 그 분야에 사업이 남아 있는지 (분야별 1회만 센다)
    cat_cache: dict[str, int] = {}

    def category_count(tag: str) -> int:
        if tag not in cat_cache:
            cat_cache.update(store.programs_count_by_category([tag]))
        return cat_cache.get(tag, 0)

    counts: Counter[str] = Counter()
    items = []
    for r in rows:
        reasons: list[str] = []
        verified = n.ymd(str(r.get("verified_at"))[:10]) if r.get("verified_at") else None
        age = (today - verified).days if verified else None
        if age is None:
            reasons.append("verified_missing")
        elif age > days:
            reasons.append("verified_old")
        # 계산기 법정 수치(calc_rule)는 지원사업을 걸지 않고 분야도 없다 — 확인일만 본다
        is_rule = r.get("kind") == "calc_rule"
        slugs = [] if is_rule else [str(s) for s in (r.get("linked_program_slugs") or [])]
        missing = [s for s in slugs if s not in linked]
        offline = [s for s in slugs if s in linked and linked[s].get("status") not in ("published", "draft")]
        if missing or offline:
            reasons.append("linked_missing")
        closed = [
            s
            for s in slugs
            if s in linked
            and (linked[s].get("application_end") or "")[:10]
            and str(linked[s]["application_end"])[:10] < today.isoformat()
        ]
        if closed and len(closed) == len(slugs):
            reasons.append("linked_closed")
        tags = [] if is_rule else [str(t) for t in (r.get("category_tags") or [])]
        cat_counts = {t: category_count(t) for t in tags} if tags and not slugs else {}
        if not is_rule and not tags:
            reasons.append("no_category")
        elif cat_counts and not any(cat_counts.values()):
            reasons.append("category_empty")  # 분야에 공개 사업이 하나도 없다 — 화면의 연결 사업 칸이 빈다
        if not reasons:
            continue
        counts.update(reasons)
        items.append(
            {
                "kind": r["kind"],
                "slug": r["slug"],
                "title": r.get("title"),
                "verified_at": (r.get("verified_at") or "")[:10],
                "days_since": age,
                "reasons": reasons,
                **({"linked_missing": [*missing, *offline]} if missing or offline else {}),
                **({"category_programs": cat_counts} if cat_counts else {}),
            }
        )
    # 확인일이 아예 없는 페이지가 가장 급하다 → 먼저, 그다음 오래된 순
    items.sort(key=lambda x: (x["days_since"] is not None, -(x["days_since"] or 0)))
    return {
        "days": days,
        "total": len(rows),
        "stale": len(items),
        "counts": dict(counts),
        "items": items[: max(1, min(limit, 50))],
    }


def curated_save(items: list[dict]) -> dict:
    """가이드·비교 페이지 저장 — 있는 페이지는 **보낸 칸만** 바꾸고, 없으면 새로 만든다.

    각 item: {kind, slug, ...바꿀 칸} 또는 새 페이지면 title·payload 까지.
    본문(payload)은 통째로 바뀐다 — 일부만 고치려면 지금 payload(curated_get)에 고칠 칸만 합쳐 보낸다.
    kind=calc_rule 이면 payload 가 계산기 법정 수치다 — 웹은 **보낸 칸만** 기본값에 덮어쓴다(모양이 틀린 칸은 무시).
    """
    existing = {(r["kind"], r["slug"]) for r in store.curated_rows()}
    saved, created, updated, errors = 0, 0, 0, []
    for item in items:
        fields, errs = clean_curated(item)
        key = (fields.get("kind"), fields.get("slug"))
        if "kind" not in fields or "slug" not in fields:
            errors.append({"item": item.get("slug") or item.get("title"), "error": ["kind 와 slug 는 필수", *errs]})
            continue
        if errs:
            errors.append({"item": f"{key[0]}/{key[1]}", "error": errs})
            continue
        if key in existing:
            rest = {k: v for k, v in fields.items() if k not in ("kind", "slug")}
            if not rest:
                errors.append({"item": f"{key[0]}/{key[1]}", "error": "바꿀 칸이 없습니다"})
                continue
            store.curated_update(str(key[0]), str(key[1]), rest)
            updated += 1
        else:
            if "title" not in fields:
                errors.append({"item": f"{key[0]}/{key[1]}", "error": "새 페이지는 title 이 필요합니다"})
                continue
            store.curated_insert([{**fields, "status": fields.get("status", "published")}])
            created += 1
        saved += 1
    return {"saved": saved, "created": created, "updated": updated, "errors": errors}
