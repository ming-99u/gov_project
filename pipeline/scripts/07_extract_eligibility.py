"""07_extract_eligibility.py — 지원대상 자유 텍스트 → 구조화된 자격 요건

programs.target / apply_method / content_html 의 자연어를 읽어
elig_* 컬럼을 채운다. 규칙 기반 추출이 주력이다. LLM 보정은 기본 비활성이며 --llm 을 줘야 돈다.
운영 비용을 감당 가능한 수준으로 유지하기 위한 선택 — 매일 수백 건을 API에
태우면 광고 수익보다 추출 비용이 커진다.

정확도 원칙: 놓치는 것보다 잘못 넣는 것이 나쁘다.
필수 조건(requires)을 잘못 넣으면 그 사업이 해당자에게서 아예 숨겨진다.
그래서 조건은 "요건 문맥"에서 발견될 때만 requires 로 승격한다.

사용법:
  poetry run python scripts/07_extract_eligibility.py              # 규칙만 (기본)
  poetry run python scripts/07_extract_eligibility.py --limit 50
  poetry run python scripts/07_extract_eligibility.py --refill     # 이미 추출된 것도 다시
  poetry run python scripts/07_extract_eligibility.py --llm        # 저신뢰 건만 LLM 보정
  poetry run python scripts/07_extract_eligibility.py --dry-run    # 저장 없이 결과만 확인

환경변수: SUPABASE_URL, SUPABASE_SERVICE_KEY (+ --llm 사용 시 ANTHROPIC_API_KEY)
"""
import json
import os
import re
import sys
from datetime import datetime, timezone

import click
from dotenv import load_dotenv

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
load_dotenv()

from lib import db  # noqa: E402

BATCH = 25

CONDITION_KEYS = [
    "noHome", "pregnant", "singleParent", "multiChild", "disabled", "newlywed",
    "student", "worker", "jobSeeker", "startup", "senior", "veteran",
    "multicultural", "basicRecipient", "nearPoor",
]

SIDO = [
    "서울", "인천", "경기", "강원", "충북", "충남", "세종", "대전",
    "경북", "대구", "울산", "부산", "경남", "전북", "광주", "전남", "제주도",
]
SIDO_PATTERNS = {
    "서울": ["서울"], "인천": ["인천"], "경기": ["경기"],
    "강원": ["강원"], "충북": ["충청북도", "충북"], "충남": ["충청남도", "충남"],
    "세종": ["세종"], "대전": ["대전"], "경북": ["경상북도", "경북"],
    "대구": ["대구"], "울산": ["울산"], "부산": ["부산"],
    "경남": ["경상남도", "경남"], "전북": ["전라북도", "전북"],
    "광주": ["광주"], "전남": ["전라남도", "전남"], "제주도": ["제주"],
}

# ── 텍스트 준비 ─────────────────────────────────────────────

def _strip_html(html: str) -> str:
    text = re.sub(r"<[^>]+>", " ", html or "")
    return re.sub(r"\s{2,}", " ", text).strip()


def _corpus(row: dict) -> str:
    """판정에 쓸 텍스트 뭉치. 지원대상을 앞에 둬 문맥 판정에서 가중치를 갖게 한다."""
    parts = [
        row.get("name") or "",
        row.get("target") or "",
        row.get("apply_method") or "",
        _strip_html(row.get("content_html") or "")[:3000],
    ]
    return "\n".join(p for p in parts if p)


# ── 조건 키워드 ─────────────────────────────────────────────
# 표기 흔들림을 모두 담는다. 여기 걸린다고 바로 requires 가 되지는 않고,
# "요건 문맥"에서 발견될 때만 승격한다 (아래 classify_conditions 참고).
CONDITION_HINTS = {
    "noHome":         ["무주택"],
    "pregnant":       ["임신", "임산부", "출산", "산모", "분만", "출생아", "난임"],
    "singleParent":   ["한부모", "미혼모", "미혼부", "모자가정", "부자가정", "조손가정"],
    "multiChild":     ["다자녀", "2자녀", "두 자녀", "3자녀", "세 자녀", "자녀 2명", "자녀 3명"],
    "disabled":       ["장애인", "장애아", "중증장애", "장애정도"],
    "newlywed":       ["신혼부부", "예비부부", "예비신혼", "혼인신고"],
    "student":        ["대학생", "대학원생", "재학생", "재학 중", "휴학", "학자금"],
    "worker":         ["재직", "근로자", "직장인", "취업자", "재직자", "상시근로"],
    "jobSeeker":      ["구직", "실업", "미취업", "취업준비", "실직", "이직"],
    "startup":        ["창업", "예비창업", "초기창업", "사업자등록"],
    "senior":         ["어르신", "노인", "고령자", "경로"],
    "veteran":        ["국가유공자", "보훈", "참전유공"],
    "multicultural":  ["다문화", "북한이탈", "새터민", "결혼이민", "탈북"],
    "basicRecipient": ["기초생활수급", "생계급여", "의료급여", "수급자"],
    "nearPoor":       ["차상위"],
}

# 이 표현들 근처에 조건 키워드가 있으면 "요건"으로 본다
REQUIREMENT_MARKERS = [
    "대상", "자격", "요건", "해당하는", "한함", "한정", "이어야", "여야",
    "충족", "신청 가능", "신청자격", "지원대상", "선정기준", "인 자", "인 경우",
]

# 이 표현들이 붙으면 오히려 제외 조건이다
EXCLUSION_MARKERS = ["제외", "불가", "아닌", "해당 없음", "지원하지 않", "미해당"]

# 조건이 아니라 단순 언급일 가능성이 큰 표현
SOFT_MARKERS = ["우대", "가점", "우선", "포함하여", "등을 대상", "도 신청", "도 가능", "참고"]

SENTENCE_SPLIT = re.compile(r"[.\n·•]|(?<=다)\s|(?<=음)\s")


def _sentences(text: str) -> list[str]:
    return [s.strip() for s in SENTENCE_SPLIT.split(text) if s.strip()]


def classify_conditions(text: str, target: str) -> tuple[list[str], list[str]]:
    """조건 키워드를 requires / excludes 로 분류한다.

    핵심 규칙 — 필수 조건은 함부로 넣지 않는다.
    requires 를 잘못 넣으면 해당하지 않는 사용자에게서 그 사업이 통째로 숨겨진다.
    "장애인도 신청 가능"이 "장애인만 신청 가능"으로 둔갑하는 사고를 막기 위해,
    키워드가 요건 문맥 안에 있을 때만 승격한다.

    지원대상(target) 필드는 그 자체가 요건 서술이므로 문맥 판정을 완화한다.
    """
    requires: list[str] = []
    excludes: list[str] = []

    target = target or ""
    sents = _sentences(text)

    for key, words in CONDITION_HINTS.items():
        hit_sentences = [s for s in sents if any(w in s for w in words)]
        if not hit_sentences:
            continue

        in_target = any(w in target for w in words)

        # 제외 문맥이 하나라도 있으면 제외 조건으로
        if any(
            any(w in s for w in words) and any(m in s for m in EXCLUSION_MARKERS)
            for s in hit_sentences
        ):
            excludes.append(key)
            continue

        # 우대·가점 등 단순 언급이면 필수 조건이 아니다
        if all(any(m in s for m in SOFT_MARKERS) for s in hit_sentences):
            continue

        # 요건 문맥에서 발견됐거나, 지원대상 필드에 직접 적혀 있으면 필수 조건
        in_requirement_context = any(
            any(m in s for m in REQUIREMENT_MARKERS) for s in hit_sentences
        )
        if in_target or in_requirement_context:
            requires.append(key)

    return requires, excludes


# ── 연령 ────────────────────────────────────────────────────

AGE_RANGE_PATTERNS = [
    # 만 19세 ~ 만 34세 / 19~34세 / 만19세부터 34세까지
    re.compile(r"만?\s*(\d{1,2})\s*세?\s*(?:~|∼|〜|-|–|부터)\s*만?\s*(\d{1,2})\s*세"),
    # 19세 이상 39세 이하
    re.compile(r"만?\s*(\d{1,2})\s*세\s*이상\s*,?\s*만?\s*(\d{1,2})\s*세\s*(?:이하|미만|까지)"),
    # 청년(19~39세) 같은 괄호 표기
    re.compile(r"\(\s*만?\s*(\d{1,2})\s*(?:~|∼|-)\s*(\d{1,2})\s*세\s*\)"),
]

AGE_MIN_PATTERNS = [
    re.compile(r"만\s*(\d{1,2})\s*세\s*이상"),
    re.compile(r"(\d{1,2})\s*세\s*이상"),
]
AGE_MAX_PATTERNS = [
    re.compile(r"만\s*(\d{1,2})\s*세\s*(?:이하|미만|까지)"),
    re.compile(r"(\d{1,2})\s*세\s*(?:이하|미만|까지)"),
]

# 관용 표현 — 명시적 숫자가 없을 때만 쓴다
AGE_IDIOMS = [
    (["청년"], 19, 34),
    (["어르신", "노인", "고령자", "경로"], 65, None),
    (["영유아", "영아", "유아"], 0, 5),
    (["초등학생"], 7, 12),
    (["중학생"], 13, 15),
    (["고등학생"], 16, 18),
    (["아동", "미성년"], 0, 18),
]


def extract_age(text: str) -> tuple[int | None, int | None, str | None]:
    for pat in AGE_RANGE_PATTERNS:
        m = pat.search(text)
        if m:
            lo, hi = int(m.group(1)), int(m.group(2))
            if 0 <= lo < hi <= 120:
                return lo, hi, m.group(0).strip()

    lo = hi = None
    basis = []
    for pat in AGE_MIN_PATTERNS:
        m = pat.search(text)
        if m:
            v = int(m.group(1))
            if 0 <= v <= 120:
                lo, _ = v, basis.append(m.group(0).strip())
            break
    for pat in AGE_MAX_PATTERNS:
        m = pat.search(text)
        if m:
            v = int(m.group(1))
            if 0 <= v <= 120:
                hi, _ = v, basis.append(m.group(0).strip())
            break
    if lo is not None or hi is not None:
        if lo is not None and hi is not None and lo >= hi:
            return None, None, None
        return lo, hi, " ".join(basis) or None

    for words, a_lo, a_hi in AGE_IDIOMS:
        if any(w in text for w in words):
            return a_lo, a_hi, words[0]
    return None, None, None


# ── 소득 ────────────────────────────────────────────────────

INCOME_MAX_PATTERNS = [
    # 기준 중위소득 150% 이하 / 기준중위소득150%이하 / 중위소득의 60% 이하
    re.compile(r"(?:기준\s*)?중위\s*소득(?:의)?\s*(\d{1,3})\s*%?\s*(?:이하|미만|이내|까지)"),
    # 소득인정액이 기준 중위소득의 32% 이하
    re.compile(r"소득인정액[^%]{0,20}?(\d{1,3})\s*%\s*(?:이하|미만)"),
    # 소득 하위 70%
    re.compile(r"소득\s*하위\s*(\d{1,3})\s*%"),
]
INCOME_MIN_PATTERNS = [
    re.compile(r"(?:기준\s*)?중위\s*소득(?:의)?\s*(\d{1,3})\s*%?\s*(?:이상|초과)"),
]

# 제도명이 곧 소득 기준인 경우
INCOME_BY_PROGRAM = [
    (["생계급여"], 32.0),
    (["의료급여"], 40.0),
    (["주거급여"], 48.0),
    (["교육급여"], 50.0),
    (["기초생활수급", "기초수급"], 50.0),
    (["차상위"], 50.0),
]

NO_INCOME_LIMIT = ["소득 무관", "소득기준 없음", "소득 제한 없음", "소득에 관계없이"]


def extract_income(text: str) -> tuple[float | None, float | None, str | None]:
    if any(w in text for w in NO_INCOME_LIMIT):
        return None, None, None

    for pat in INCOME_MAX_PATTERNS:
        m = pat.search(text)
        if m:
            v = float(m.group(1))
            if 0 < v <= 300:
                return v, None, m.group(0).strip()

    for pat in INCOME_MIN_PATTERNS:
        m = pat.search(text)
        if m:
            v = float(m.group(1))
            if 0 < v <= 300:
                return None, v, m.group(0).strip()

    for words, ratio in INCOME_BY_PROGRAM:
        if any(w in text for w in words):
            return ratio, None, words[0]
    return None, None, None


# ── 가구원 수 ───────────────────────────────────────────────

def extract_household(text: str) -> tuple[int | None, int | None, str | None]:
    m = re.search(r"(\d)\s*인\s*이상\s*가구", text)
    if m:
        return int(m.group(1)), None, m.group(0)
    m = re.search(r"(\d)\s*인\s*이하\s*가구", text)
    if m:
        return None, int(m.group(1)), m.group(0)
    if "1인가구" in text or "1인 가구" in text:
        return 1, 1, "1인 가구"
    return None, None, None


# ── 지역 ────────────────────────────────────────────────────

def extract_regions(text: str, row: dict) -> list[str] | None:
    """수집 시 붙은 region 을 우선 신뢰하고, 없으면 본문에서 찾는다."""
    region = (row.get("region") or "").strip()
    if region:
        for short, pats in SIDO_PATTERNS.items():
            if any(region.startswith(p) for p in pats):
                return [short]

    found = [s for s, pats in SIDO_PATTERNS.items() if any(p in text for p in pats)]
    # 여러 지역이 나열되면 전국 안내문일 가능성이 높다 — 지역 조건 없음으로 둔다
    return found if 0 < len(found) <= 2 else None


# ── 종합 ────────────────────────────────────────────────────

def rule_extract(row: dict) -> dict:
    text = _corpus(row)
    target = row.get("target") or ""

    age_min, age_max, age_basis = extract_age(text)
    inc_max, inc_min, inc_basis = extract_income(text)
    hh_min, hh_max, hh_basis = extract_household(text)
    regions = extract_regions(text, row)
    requires, excludes = classify_conditions(text, target)

    # 신뢰도 — 구체적인 수치 근거를 더 높게 친다
    score = 0
    if inc_basis:
        score += 2
    if age_basis:
        score += 2 if any(ch.isdigit() for ch in age_basis) else 1
    if hh_basis:
        score += 1
    if regions:
        score += 1
    if requires:
        score += 1

    confidence = "high" if score >= 4 else "medium" if score >= 2 else "low"

    basis = " · ".join(b for b in [inc_basis, age_basis, hh_basis] if b) or None

    return {
        "elig_income_max": inc_max,
        "elig_income_min": inc_min,
        "elig_age_min": age_min,
        "elig_age_max": age_max,
        "elig_household_min": hh_min,
        "elig_household_max": hh_max,
        "elig_regions": regions,
        "elig_requires": requires,
        "elig_excludes": excludes,
        "elig_confidence": confidence,
        "elig_basis": basis,
    }


# ── LLM 보정 ────────────────────────────────────────────────

LLM_SYSTEM = """너는 한국 정부 복지·지원사업 공고에서 신청 자격 요건만 뽑아내는 추출기다.

반드시 JSON 객체 하나만 출력한다. 설명·코드펜스 금지.

스키마:
{
  "incomeMaxRatio": number|null,   // 기준 중위소득 대비 상한 %. 명시 없으면 null
  "incomeMinRatio": number|null,
  "ageMin": number|null,           // 만 나이
  "ageMax": number|null,
  "householdMin": number|null,
  "householdMax": number|null,
  "regions": string[]|null,        // 시도 약칭만. 전국이면 null
  "requires": string[],            // 아래 키 중에서만
  "excludes": string[],
  "confidence": "high"|"medium"|"low",
  "basis": string                  // 판단 근거가 된 원문 문구 (40자 이내)
}

조건 키: noHome pregnant singleParent multiChild disabled newlywed student
worker jobSeeker startup senior veteran multicultural basicRecipient nearPoor

시도 약칭: 서울 인천 경기 강원 충북 충남 세종 대전 경북 대구 울산 부산 경남 전북 광주 전남 제주도

규칙:
- 본문에 근거가 없는 값은 반드시 null 또는 빈 배열로 둔다. 추측하지 않는다.
- requires 는 "반드시 해당해야 신청 가능한" 조건만 넣는다.
  단순히 언급된 대상은 넣지 않는다.
- 근거가 뚜렷하면 high, 일부만 있으면 medium, 거의 없으면 low."""


def llm_extract(row: dict) -> dict | None:
    from lib.claude_client import generate_text

    text = _corpus(row)[:2500]
    try:
        raw = generate_text(system=LLM_SYSTEM, user_message=text)
        raw = re.sub(r"^```(?:json)?|```$", "", raw.strip(), flags=re.M).strip()
        data = json.loads(raw)
    except Exception as e:
        click.echo(f"    ⚠ LLM 파싱 실패: {e}")
        return None

    def _clean_keys(v):
        if not isinstance(v, list):
            return []
        return [k for k in v if k in CONDITION_KEYS]

    regions = data.get("regions")
    if isinstance(regions, list):
        regions = [r for r in regions if r in SIDO] or None
    else:
        regions = None

    conf = data.get("confidence")
    if conf not in ("high", "medium", "low"):
        conf = "low"

    return {
        "elig_income_max": data.get("incomeMaxRatio"),
        "elig_income_min": data.get("incomeMinRatio"),
        "elig_age_min": data.get("ageMin"),
        "elig_age_max": data.get("ageMax"),
        "elig_household_min": data.get("householdMin"),
        "elig_household_max": data.get("householdMax"),
        "elig_regions": regions,
        "elig_requires": _clean_keys(data.get("requires")),
        "elig_excludes": _clean_keys(data.get("excludes")),
        "elig_confidence": conf,
        "elig_basis": (data.get("basis") or "")[:200] or None,
    }


def _has_api_key() -> bool:
    key = os.environ.get("ANTHROPIC_API_KEY", "")
    return bool(key) and key != "dummy"


# ── 메인 ────────────────────────────────────────────────────

@click.command()
@click.option("--limit", default=0, type=int, help="최대 처리 건수 (기본: 전체)")
@click.option("--refill", is_flag=True, help="이미 추출된 레코드도 다시 처리")
@click.option("--llm", "use_llm_flag", is_flag=True,
              help="저신뢰 건만 Claude API 로 보정 (비용 발생, 기본 꺼짐)")
@click.option("--dry-run", is_flag=True, help="DB에 저장하지 않고 결과만 출력")
def main(limit, refill, use_llm_flag, dry_run):
    click.echo("=== 07_extract_eligibility 시작 ===")

    filters = None if refill else {"elig_extracted_at": None}
    rows = db.select(
        "programs",
        filters=filters,
        columns=["id", "name", "target", "apply_method", "content_html", "region"],
        limit=limit or None,
    )

    use_llm = use_llm_flag and _has_api_key()
    if use_llm_flag and not use_llm:
        click.echo("  ⚠ ANTHROPIC_API_KEY 없음 — 규칙 기반만 적용합니다")

    mode = "규칙 + LLM 보정" if use_llm else "규칙만"
    click.echo(f"대상: {len(rows)}건 · 모드: {mode}{' · DRY RUN' if dry_run else ''}")

    stats = {"high": 0, "medium": 0, "low": 0, "llm": 0, "fail": 0}
    now = datetime.now(timezone.utc).isoformat()

    for i, row in enumerate(rows, 1):
        result = rule_extract(row)

        # 규칙이 근거를 못 찾은 것만 LLM 에 넘긴다
        if use_llm and result["elig_confidence"] == "low":
            llm = llm_extract(row)
            if llm:
                result = llm
                stats["llm"] += 1

        stats[result["elig_confidence"]] += 1

        if dry_run:
            click.echo(
                f"  [{result['elig_confidence']:6}] {row.get('name', '')[:36]}"
                f" | 소득 {result['elig_income_max']}"
                f" | 나이 {result['elig_age_min']}~{result['elig_age_max']}"
                f" | 지역 {result['elig_regions']}"
                f" | 조건 {result['elig_requires']}"
            )
            continue

        result["elig_extracted_at"] = now
        try:
            db.update("programs", row["id"], result)
        except Exception as e:
            stats["fail"] += 1
            stats[result["elig_confidence"]] -= 1
            click.echo(f"    ⚠ 저장 실패 ({row.get('name', '')[:20]}): {e}")

        if i % BATCH == 0:
            click.echo(f"  {i}/{len(rows)} 처리")

    total = max(stats["high"] + stats["medium"] + stats["low"], 1)
    click.echo(
        f"=== 완료 — high {stats['high']} ({stats['high']*100//total}%) · "
        f"medium {stats['medium']} ({stats['medium']*100//total}%) · "
        f"low {stats['low']} ({stats['low']*100//total}%)"
        + (f" · LLM보정 {stats['llm']}" if use_llm else "")
        + (f" · 실패 {stats['fail']}" if stats["fail"] else "")
        + " ==="
    )
    if stats["low"] * 2 > total:
        click.echo(
            "  low 비율이 높습니다. LLM을 켜기 전에 CONDITION_HINTS·정규식 패턴을 "
            "보강하는 편이 비용 대비 효과가 큽니다 (--dry-run 으로 확인)."
        )


if __name__ == "__main__":
    main()
