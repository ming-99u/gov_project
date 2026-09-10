"""07_extract_eligibility.py — 지원대상 자유 텍스트 → 구조화된 자격 요건

programs.target / apply_method / content_html 의 자연어를 읽어
elig_* 컬럼을 채운다. 규칙 기반으로 먼저 훑고, 애매한 것만 Claude에 넘긴다.

규칙으로 잡히는 것(연령·소득 %·지역)은 굳이 API를 쓰지 않는다.
수백 건을 매일 돌리는 파이프라인이라 비용과 실패 지점을 줄이는 편이 낫다.

사용법:
  poetry run python scripts/07_extract_eligibility.py
  poetry run python scripts/07_extract_eligibility.py --limit 50
  poetry run python scripts/07_extract_eligibility.py --refill   # 이미 추출된 것도 다시
  poetry run python scripts/07_extract_eligibility.py --no-llm   # 규칙만

환경변수: SUPABASE_URL, SUPABASE_SERVICE_KEY, ANTHROPIC_API_KEY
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

# 조건 키워드 — 오탐이 적은 표현만 넣는다
CONDITION_HINTS = {
    "noHome":         ["무주택"],
    "pregnant":       ["임신", "출산", "임산부", "산모"],
    "singleParent":   ["한부모", "미혼모", "미혼부", "조손가정"],
    "multiChild":     ["다자녀", "두 자녀", "2자녀", "세 자녀", "3자녀"],
    "disabled":       ["장애인", "장애아", "중증장애"],
    "newlywed":       ["신혼부부", "신혼", "예비부부"],
    "student":        ["대학생", "대학원생", "재학생", "학생"],
    "worker":         ["재직", "근로자", "직장인", "취업자"],
    "jobSeeker":      ["구직", "실업", "미취업", "취업준비"],
    "startup":        ["창업", "예비창업", "초기창업"],
    "senior":         ["어르신", "노인", "고령자"],
    "veteran":        ["국가유공자", "보훈"],
    "multicultural":  ["다문화", "북한이탈", "새터민", "결혼이민"],
    "basicRecipient": ["기초생활수급", "수급자", "생계급여", "의료급여"],
    "nearPoor":       ["차상위"],
}


def _strip_html(html: str) -> str:
    text = re.sub(r"<[^>]+>", " ", html or "")
    return re.sub(r"\s{2,}", " ", text).strip()


def _corpus(row: dict) -> str:
    parts = [
        row.get("name") or "",
        row.get("target") or "",
        row.get("apply_method") or "",
        _strip_html(row.get("content_html") or "")[:3000],
    ]
    return "\n".join(p for p in parts if p)


# ── 규칙 추출 ────────────────────────────────────────────────

def extract_age(text: str) -> tuple[int | None, int | None, str | None]:
    """만 19~34세 / 만 65세 이상 / 39세 이하 같은 표현을 잡는다."""
    m = re.search(r"만?\s*(\d{1,2})\s*세?\s*[~∼〜\-–]\s*만?\s*(\d{1,2})\s*세", text)
    if m:
        lo, hi = int(m.group(1)), int(m.group(2))
        if 0 <= lo < hi <= 120:
            return lo, hi, m.group(0)

    m = re.search(r"만\s*(\d{1,2})\s*세\s*이상", text)
    if m:
        return int(m.group(1)), None, m.group(0)

    m = re.search(r"만\s*(\d{1,2})\s*세\s*이하", text)
    if m:
        return None, int(m.group(1)), m.group(0)

    # 연령대 관용 표현
    if re.search(r"청년", text):
        return 19, 34, "청년"
    if re.search(r"(어르신|노인|고령자)", text):
        return 65, None, "노인"
    return None, None, None


def extract_income(text: str) -> tuple[float | None, float | None, str | None]:
    """기준 중위소득 대비 % 상한/하한."""
    m = re.search(r"중위소득\s*(\d{1,3})\s*%?\s*이하", text)
    if m:
        return float(m.group(1)), None, m.group(0)
    m = re.search(r"중위소득\s*(\d{1,3})\s*%?\s*이상", text)
    if m:
        return None, float(m.group(1)), m.group(0)
    m = re.search(r"소득\s*(\d{1,3})\s*분위\s*이하", text)
    if m:
        # 소득분위는 중위소득과 축이 다르지만 대략의 상한으로 쓴다
        return float(m.group(1)) * 15, None, m.group(0)
    if "기초생활수급" in text or "생계급여" in text:
        return 32.0, None, "기초생활수급"
    if "차상위" in text:
        return 50.0, None, "차상위"
    return None, None, None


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


def extract_conditions(text: str) -> list[str]:
    return [k for k, words in CONDITION_HINTS.items() if any(w in text for w in words)]


def rule_extract(row: dict) -> dict:
    text = _corpus(row)
    age_min, age_max, age_basis = extract_age(text)
    inc_max, inc_min, inc_basis = extract_income(text)
    regions = extract_regions(text, row)
    conditions = extract_conditions(text)

    signals = sum(
        [age_basis is not None, inc_basis is not None,
         regions is not None, len(conditions) > 0]
    )
    confidence = "high" if signals >= 3 else "medium" if signals == 2 else "low"

    basis = " · ".join(b for b in [inc_basis, age_basis] if b) or None

    return {
        "elig_income_max": inc_max,
        "elig_income_min": inc_min,
        "elig_age_min": age_min,
        "elig_age_max": age_max,
        "elig_household_min": None,
        "elig_household_max": None,
        "elig_regions": regions,
        "elig_requires": conditions,
        "elig_excludes": [],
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
@click.option("--no-llm", is_flag=True, help="규칙 기반만 사용")
def main(limit, refill, no_llm):
    click.echo("=== 07_extract_eligibility 시작 ===")

    filters = None if refill else {"elig_extracted_at": None}
    rows = db.select(
        "programs",
        filters=filters,
        columns=["id", "name", "target", "apply_method", "content_html", "region"],
        limit=limit or None,
    )
    click.echo(f"대상: {len(rows)}건 (LLM {'사용 안 함' if no_llm else '보정 사용'})")

    use_llm = not no_llm and _has_api_key()
    if not no_llm and not use_llm:
        click.echo("  ANTHROPIC_API_KEY 없음 — 규칙 기반만 적용합니다")

    stats = {"high": 0, "medium": 0, "low": 0, "llm": 0, "fail": 0}
    now = datetime.now(timezone.utc).isoformat()

    for i, row in enumerate(rows, 1):
        result = rule_extract(row)

        # 규칙으로 근거를 못 찾은 것만 LLM에 넘긴다
        if use_llm and result["elig_confidence"] == "low":
            llm = llm_extract(row)
            if llm:
                result = llm
                stats["llm"] += 1

        result["elig_extracted_at"] = now
        try:
            db.update("programs", row["id"], result)
            stats[result["elig_confidence"]] += 1
        except Exception as e:
            stats["fail"] += 1
            click.echo(f"    ⚠ 저장 실패 ({row.get('name', '')[:20]}): {e}")

        if i % BATCH == 0:
            click.echo(f"  {i}/{len(rows)} 처리")

    click.echo(
        f"=== 완료 — high {stats['high']} · medium {stats['medium']} · "
        f"low {stats['low']} · LLM보정 {stats['llm']} · 실패 {stats['fail']} ==="
    )


if __name__ == "__main__":
    main()
