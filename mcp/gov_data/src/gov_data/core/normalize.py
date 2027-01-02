"""1차 가공 공통 규칙 (결정적 코드). 원문 내용은 바꾸지 않고 형식만 맞춘다."""

from __future__ import annotations

import hashlib
import html
import json
import re
import urllib.parse
from datetime import date, datetime
from zoneinfo import ZoneInfo

# 공고 마감·접수 시작 판정은 한국 시간 기준이다. Actions 러너는 UTC 라, 로컬 날짜를 그냥 쓰면
# 이른 아침 KST 실행(05:30 KST = 20:30 UTC 전날)이 하루 뒤 날짜로 판정해 어제 마감된 글이 하루 더 'open' 으로 남는다.
KST = ZoneInfo("Asia/Seoul")

# 웹앱(lib/regions.ts)이 쓰는 시도 약칭으로 통일
_SIDO = {
    "서울특별시": "서울",
    "서울": "서울",
    "부산광역시": "부산",
    "부산": "부산",
    "대구광역시": "대구",
    "대구": "대구",
    "인천광역시": "인천",
    "인천": "인천",
    "광주광역시": "광주",
    "광주": "광주",
    "대전광역시": "대전",
    "대전": "대전",
    "울산광역시": "울산",
    "울산": "울산",
    "세종특별자치시": "세종",
    "세종": "세종",
    "경기도": "경기",
    "경기": "경기",
    "강원특별자치도": "강원",
    "강원도": "강원",
    "강원": "강원",
    "충청북도": "충북",
    "충북": "충북",
    "충청남도": "충남",
    "충남": "충남",
    "전북특별자치도": "전북",
    "전라북도": "전북",
    "전북": "전북",
    "전라남도": "전남",
    "전남": "전남",
    "경상북도": "경북",
    "경북": "경북",
    "경상남도": "경남",
    "경남": "경남",
    "제주특별자치도": "제주도",
    "제주도": "제주도",
    "제주": "제주도",
}
# 2026 출범 통합특별시: 광주 자치구면 광주, 나머지는 전남
_GWANGJU_GU = {"동구", "서구", "남구", "북구", "광산구"}
_INTEGRATED_CITY = "전남광주통합특별시"

# 시도별 시·군·구 (web/lib/sigungu.ts 와 같은 목록). 이름으로 지역을 추정할 때만 쓴다.
SIGUNGU_BY_SIDO: dict[str, tuple[str, ...]] = {
    "서울": (
        "강남구",
        "강동구",
        "강북구",
        "강서구",
        "관악구",
        "광진구",
        "구로구",
        "금천구",
        "노원구",
        "도봉구",
        "동대문구",
        "동작구",
        "마포구",
        "서대문구",
        "서초구",
        "성동구",
        "성북구",
        "송파구",
        "양천구",
        "영등포구",
        "용산구",
        "은평구",
        "종로구",
        "중구",
        "중랑구",
    ),
    "부산": (
        "강서구",
        "금정구",
        "기장군",
        "남구",
        "동구",
        "동래구",
        "부산진구",
        "북구",
        "사상구",
        "사하구",
        "서구",
        "수영구",
        "연제구",
        "영도구",
        "중구",
        "해운대구",
    ),
    "대구": ("달서구", "달성군", "동구", "북구", "서구", "수성구", "중구"),
    "인천": ("강화군", "계양구", "남동구", "동구", "미추홀구", "부평구", "서구", "연수구", "옹진군", "중구"),
    "광주": ("광산구", "남구", "동구", "북구", "서구"),
    "대전": ("대덕구", "동구", "서구", "유성구", "중구"),
    "울산": ("남구", "동구", "북구", "울주군", "중구"),
    "세종": ("세종시",),
    "경기": (
        "가평군",
        "고양시",
        "과천시",
        "광명시",
        "광주시",
        "구리시",
        "군포시",
        "김포시",
        "남양주시",
        "동두천시",
        "부천시",
        "성남시",
        "수원시",
        "시흥시",
        "안산시",
        "안성시",
        "안양시",
        "양주시",
        "양평군",
        "여주시",
        "연천군",
        "오산시",
        "용인시",
        "의왕시",
        "의정부시",
        "이천시",
        "파주시",
        "평택시",
        "포천시",
        "하남시",
        "화성시",
    ),
    "강원": (
        "강릉시",
        "고성군",
        "동해시",
        "삼척시",
        "속초시",
        "양구군",
        "양양군",
        "영월군",
        "원주시",
        "인제군",
        "정선군",
        "철원군",
        "춘천시",
        "태백시",
        "평창군",
        "홍천군",
        "화천군",
        "횡성군",
    ),
    "충북": (
        "괴산군",
        "단양군",
        "보은군",
        "영동군",
        "옥천군",
        "음성군",
        "제천시",
        "증평군",
        "진천군",
        "청주시",
        "충주시",
    ),
    "충남": (
        "계룡시",
        "공주시",
        "금산군",
        "논산시",
        "당진시",
        "보령시",
        "부여군",
        "서산시",
        "서천군",
        "아산시",
        "예산군",
        "천안시",
        "청양군",
        "태안군",
        "홍성군",
    ),
    "전북": (
        "고창군",
        "군산시",
        "김제시",
        "남원시",
        "무주군",
        "부안군",
        "순창군",
        "완주군",
        "익산시",
        "임실군",
        "장수군",
        "전주시",
        "정읍시",
        "진안군",
    ),
    "전남": (
        "강진군",
        "고흥군",
        "곡성군",
        "광양시",
        "구례군",
        "나주시",
        "담양군",
        "목포시",
        "무안군",
        "보성군",
        "순천시",
        "신안군",
        "여수시",
        "영광군",
        "영암군",
        "완도군",
        "장성군",
        "장흥군",
        "진도군",
        "함평군",
        "해남군",
        "화순군",
    ),
    "경북": (
        "경산시",
        "경주시",
        "고령군",
        "구미시",
        "김천시",
        "문경시",
        "봉화군",
        "상주시",
        "성주군",
        "안동시",
        "영덕군",
        "영양군",
        "영주시",
        "영천시",
        "예천군",
        "울릉군",
        "울진군",
        "의성군",
        "청도군",
        "청송군",
        "칠곡군",
        "포항시",
    ),
    "경남": (
        "거제시",
        "거창군",
        "고성군",
        "김해시",
        "남해군",
        "밀양시",
        "사천시",
        "산청군",
        "양산시",
        "의령군",
        "진주시",
        "창녕군",
        "창원시",
        "통영시",
        "하동군",
        "함안군",
        "함양군",
        "합천군",
    ),
    "제주": ("서귀포시", "제주시"),
}


def _district_index() -> tuple[dict[str, str], dict[str, tuple[str, str]]]:
    """(전체 이름 → 시도, 줄인 이름 → (시도, 전체 이름)).

    두 곳 이상에 있는 이름(중구·동구·서구·남구·북구·강서구·고성군)은 지역을 하나로 정할 수 없어 뺀다.
    줄인 이름은 시·도 이름과 겹치는 것(광주시→"광주", 세종시→"세종", 제주시→"제주")도 뺀다 —
    "광주도시공사" 는 경기도 광주시가 아니라 광주광역시다.
    """
    full: dict[str, list[str]] = {}
    short: dict[str, list[tuple[str, str]]] = {}
    for sido, names in SIGUNGU_BY_SIDO.items():
        for name in names:
            full.setdefault(name, []).append(sido)
            stem = name[:-1] if name.endswith(("시", "군", "구")) else name
            if len(stem) >= 2:
                short.setdefault(stem, []).append((sido, name))
    full_map = {name: sidos[0] for name, sidos in full.items() if len(sidos) == 1}
    short_map = {stem: hits[0] for stem, hits in short.items() if len(hits) == 1 and stem not in _SIDO}
    return full_map, short_map


_DISTRICT_SIDO, _DISTRICT_SHORT = _district_index()

# 시·도 표기 — 긴 것부터 찾아 겹치는 짧은 표기를 가린다 ("전남광주통합특별시" 안의 "전남"·"광주")
# 통합특별시는 약칭을 None 으로 두고 뒤에 오는 시·군·구로 광주/전남을 가른다.
_SIDO_TOKENS: tuple[tuple[str, str | None], ...] = tuple(
    sorted(
        [
            *((name, short) for name, short in _SIDO.items() if name != "세종"),
            (_INTEGRATED_CITY, None),
            ("전남광주", None),
        ],
        key=lambda kv: -len(kv[0]),
    )
)

# 기관명 앞에 붙는 법인 표기 — 지역명은 그 뒤에서 찾는다
_ORG_PREFIX = re.compile(
    r"^[\s(\[（【「『]*(?:(?:재단법인|사단법인|학교법인|의료법인|사회복지법인|법인)\s*|\(재\)\s*|\(사\)\s*)?"
)

CATEGORIES = ("육아", "출산", "청년", "주거", "창업", "기타복지")


def clean(value) -> str:
    """HTML 태그·엔티티·CR 정리, 줄바꿈은 유지."""
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    text = html.unescape(str(value))
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t ]+", " ", text)
    text = re.sub(r"\n\s*\n+", "\n", text)
    return text.strip()


_CONTACT_PART = re.compile(r"\s*(?:\|\||,)\s*")
# 부서명 + 번호 — 번호는 '(' 또는 숫자로 시작해야 한다. 부서명 안의 공백("동대문구 부동산정보과(전세피해지원센터)")은
# 부서명으로 통째로 읽도록 이름 쪽이 번호 앞에서 멈춘다 (2026-12-31).
_CONTACT_NAMED = re.compile(r"^(?P<name>[^\d]{1,60}?)[\s/]+(?P<rest>\D{0,3}\d.*)$")

# 부서 이름에 흔한 끝글자 — 2~4글자 순한글이어도 이 끝글자면 담당자 개인 이름이 아니라 부서로 본다.
# (원·동 처럼 이름에도 흔한 글자는 뺐다 — 놓치면 번호만 남지만, 부서명을 지우는 것보다 낫다)
_DEPT_END = re.compile(
    r"(?:과|팀|실|소|청|관|부|처|국|계|읍|면|구|시|군|회|터|센터|본부|위원회|재단|공단|법인|협회|학교|병원|담당관)$"
)

# 지역번호 없이 국번-가입자번호만 온 시내번호("270-8505")에 붙일 시·도 지역번호.
# 1로 시작하는 4-4 번호(1588-1234 같은 대표번호)는 지역번호가 아니라 건드리지 않는다.
_SIDO_AREA_CODE = {
    "서울": "02",
    "부산": "051",
    "대구": "053",
    "인천": "032",
    "광주": "062",
    "대전": "042",
    "울산": "052",
    "세종": "044",
    "경기": "031",
    "강원": "033",
    "충북": "043",
    "충남": "041",
    "전북": "063",
    "전남": "061",
    "경북": "054",
    "경남": "055",
    "제주": "064",
}
_LOCAL_PHONE = re.compile(r"(?!1)\d{3,4}-\d{4}")


def _with_area_code(phone: str, sido: str = "") -> str:
    """지역번호가 빠진 시내번호에 시·도 지역번호를 붙인다 — "270-8505" + 전남 → "061-270-8505"."""
    code = _SIDO_AREA_CODE.get((sido or "").strip())
    if not code or not _LOCAL_PHONE.fullmatch(phone):
        return phone
    return f"{code}-{phone}"


def _is_person_name(name: str) -> bool:
    """'강은영' 처럼 부서가 아니라 담당자 이름인가 — 2~4글자 순한글, 부서 끝글자가 아니다."""
    if not re.fullmatch(r"[가-힣]{2,4}", name or ""):
        return False
    return not _DEPT_END.search(name)


def contact(value, sido: str = "") -> str:
    """문의처 정리 — 반복 부서명·같은 번호는 합치고, 담당자 개인 이름은 뺀다 (2026-12-21 · 2026-12-30 · 12-31).

    정부24 `문의처`: "공공의료팀/041-570-7381||공공의료팀/041-570-7382" →
    "공공의료팀 041-570-7381, 041-570-7382".
    부서가 아니라 담당자 이름이 오면("강은영/063-281-6816") 이름을 빼고 번호만 남긴다.
    같은 번호가 두 번 오면("… 032-440-1805, 032-440-1805") 한 번만 남긴다.
    부서명이 여러 낱말이어도("동대문구 부동산정보과(전세피해지원센터)") 한 덩어리로 읽어 반복을 합친다.
    sido 를 주면 지역번호가 빠진 시내번호("270-8505")에 그 시·도의 지역번호를 붙인다("061-270-8505").
    부서가 다르면 원문 형식("부서/번호||부서/번호")을 그대로 둔다 — 화면이 이미 읽는 모양이다.
    """
    text = clean(value)
    if not text:
        return ""
    parts = [part for part in _CONTACT_PART.split(text) if part.strip()]
    parsed: list[tuple[str, str]] = []
    dropped_person = False
    for part in parts:
        match = _CONTACT_NAMED.match(part.strip())
        if match:
            name = match.group("name").strip(" /·-")
            rest = match.group("rest").strip()
            if _is_person_name(name):
                dropped_person = True
                parsed.append(("", rest))
            else:
                parsed.append((name, rest))
        else:
            parsed.append(("", part.strip()))
    # 같은 번호가 이름만 바꿔 두 번 나오거나 번호만 다시 적힌 경우 — 한 번만 남긴다 (2026-12-31)
    deduped: list[tuple[str, str]] = []
    seen_rest: dict[str, int] = {}
    collapsed = False
    for name, rest in parsed:
        if not rest:
            deduped.append((name, rest))
            continue
        if rest in seen_rest:
            i = seen_rest[rest]
            if not deduped[i][0] and name:
                deduped[i] = (name, rest)  # 이름 없는 쪽이 먼저 왔으면 이름 있는 쪽 이름을 살린다
            collapsed = True
            continue
        seen_rest[rest] = len(deduped)
        deduped.append((name, rest))
    parsed = deduped
    area_changed = False
    if sido:
        with_area: list[tuple[str, str]] = []
        for name, rest in parsed:
            fixed = _with_area_code(rest, sido)
            if fixed != rest:
                area_changed = True
            with_area.append((name, fixed))
        parsed = with_area
    if len(parsed) == 1:
        # 한 사람만 적힌 문의처 — 개인 이름이면 번호만, 부서명이면 원문 그대로(고친 경우만 새로 씀)
        name, rest = parsed[0]
        if dropped_person:
            return rest
        if collapsed or area_changed:
            return f"{name} {rest}".strip() if name else rest
        return text
    if dropped_person:
        return ", ".join(f"{name} {rest}".strip() for name, rest in parsed if rest or name)
    names = [name for name, rest in parsed if name and rest]
    if len(names) == len(set(names)):
        if not (collapsed or area_changed):
            return text  # 부서가 다 다르면 그대로
        return ", ".join(f"{name} {rest}".strip() if name else rest for name, rest in parsed if rest or name)
    out: list[str] = []
    last_name = ""
    for name, rest in parsed:
        if name and rest:
            out.append(rest if name == last_name else f"{name} {rest}")
            last_name = name
        else:
            out.append(rest)
    return ", ".join(out)


# 카드 제목에서 붙여 쓴 횟수 단위 — "임신당 최대 50만원" → "임신 1회당 최대 50만원".
# 원문 공고 제목을 그대로 쓰던 글(경북 35세 이상 산모 의료비)이 목록 카드에 "임신당" 으로 나갔다(2026-12-11 점검).
# 뒤에 한글이 바로 붙은 경우는 건드리지 않는다 — "임신당뇨병"(임신성 당뇨)은 단위가 아니다.
_TITLE_UNIT_FIX = (
    (re.compile(r"임신당(?![가-힣])"), "임신 1회당"),
    (re.compile(r"출산당(?![가-힣])"), "출산 1회당"),
)


def title_text(value) -> str:
    """카드 제목 표기 보정 — 붙여 쓴 횟수 단위만 풀어 쓴다.

    길이·문구는 건드리지 않는다(원문 제목을 그대로 쓰는 글도 있다 — 자르면 글 제목이 달라진다).
    """
    text = clean(value)
    for pattern, replacement in _TITLE_UNIT_FIX:
        text = pattern.sub(replacement, text)
    return text


def ymd(value) -> date | None:
    """'20261103', '2026-11-03', '2026.11.3', '20261103142613' → date"""
    if not value:
        return None
    s = str(value).strip()
    m = re.match(r"^(\d{4})(\d{2})(\d{2})", s)
    if not m:
        m = re.search(r"(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})", s)
    if not m:
        return None
    try:
        d = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None
    return None if d.year >= 9999 else d


def period(text: str) -> tuple[date | None, date | None]:
    """본문에서 YYYY.MM.DD 형식 날짜 두 개를 찾아 (시작, 종료)."""
    found = re.findall(r"20\d{2}\s*[-./년]\s*\d{1,2}\s*[-./월]\s*\d{1,2}", text or "")
    dates = [d for d in (ymd(f) for f in found) if d]
    if not dates:
        return None, None
    if len(dates) > 1:
        return dates[0], dates[1]
    # "2026년 9월 16일 ~ 10월 9일, 18:00" — 끝 날짜에 연도가 없으면 시작 연도를 물려받는다
    # (끝이 시작보다 이르면 해를 넘긴 것). 이걸 못 읽으면 끝난 사업이 '모집중'으로 남는다.
    m = re.search(r"[~∼～\-–]\s*(\d{1,2})\s*[./월]\s*(\d{1,2})", (text or "").split(found[0], 1)[1])
    if not m:
        return dates[0], None
    start = dates[0]
    try:
        end = date(start.year, int(m.group(1)), int(m.group(2)))
        if end < start:
            end = end.replace(year=start.year + 1)
    except ValueError:
        return start, None
    return start, end


# 신청기한 칸에 날짜 대신 오는 안내 — 마감일이 아니라 '기간 확인' 상태다 (2026-12-30).
#   "신청 불가"(별도 신청 없이 자동 지원 — 충주 건강보험료), "신청불요", "접수기관 별 상이"(기관마다 다름)
# 이런 말이 마감일 칸에 그대로 나가면 "신청 불가"가 마감일처럼 읽힌다. 웹 /open 이 쓰는
# '기간 확인'으로 정규화한다.
DEADLINE_CHECK = "기간 확인"
_DEADLINE_CHECK_VALUES = re.compile(r"^(?:신청\s*불가|신청\s*불요|신청\s*불필요|접수\s*기관\s*별\s*상이)$")


def deadline_text(value) -> str:
    """신청기한 원문 정리 — 마감일이 아닌 안내 문구는 '기간 확인'으로 (2026-12-30)."""
    text = clean(value)
    if _DEADLINE_CHECK_VALUES.match(text):
        return DEADLINE_CHECK
    return text


def region(sido: str, sigungu: str = "", *hints: str, details: tuple[str, ...] = ()) -> tuple[str, str]:
    """시·도·시군구 표기 정리. 통합특별시는 시군구가 없을 때 hints 로 광주/전남을 가른다.

    2026-12-17 점검: 전남광주통합특별시 소관인데 시군구가 비어 있어 '전남' 으로만 실린
    '독립유공자 의료비 본인부담금 지원'(지원대상 "광주 거주…")이 /region/광주 에서 빠졌다.
    hints 는 사업명·지원대상·요약 순서로 준다 — 맨 앞이 '광주' 라면 광주 사업이다.
    2027-01-01 점검: 사업명이 '광주' 로 시작하지 않아도 지원대상·요약이 광주를 대상으로
    말하면 광주 사업이다 — '임신부 가사지원서비스'(지원대상 "○ 신청일 기준 광주시 3개월 이상 거주…")가
    '전남' 으로 실려 /region/광주 와 llms.txt 에서 빠졌다.
    2027-01-02 점검: 사업명·지원대상·요약에 '광주' 가 없는 통합특별시 사업 7건이 모두 '전남' 으로 실렸다
    ('아동치과 주치의'·'어린이집 차액보육료'·'최중증 발달장애인 통합돌봄' 등). 문의처의 광주 자치구·지역번호
    062 와 지원내용의 '광주 관내' 처럼 **details**(지원내용·신청방법·문의처)에만 드러난 단서까지 본다.
    전남 쪽 단서(061·전라남도·전남 시군)가 함께 있으면 통합특별시 공동 사업으로 보고 그대로 둔다.
    """
    sido = (sido or "").strip()
    sigungu = (sigungu or "").strip()
    if not sido or "전국" in sido:
        return "전국", ""
    if sido.startswith("전남광주"):
        if sigungu in _GWANGJU_GU:
            return "광주", sigungu
        if not sigungu and (
            _gwangju_scope(hints)
            or (not any(_JEONNAM_EXPLICIT.search(h) for h in hints if h) and _gwangju_details(details))
        ):
            return "광주", ""
        return "전남", sigungu
    for full, short in _SIDO.items():
        if sido.startswith(full):
            # 통합특별시 출범 뒤에도 소스가 '전남' 으로 오는 사업 — 사업명이 '광주' 로 시작하면 광주 사업이다
            # ('광주시 …' 로 시작하면 경기 광주시로 읽히므로 그대로 둔다)
            if short == "전남" and not sigungu and _gwangju_scope(hints, leading_only=True):
                return "광주", ""
            return short, sigungu
    return sido, sigungu


# 광주광역시를 가리키는 말 — 경기 광주시("경기 광주시…")와 구분한다
_GYEONGGI_GWANGJU = re.compile(r"경기도?\s*광주시")
_GWANGJU_MENTION = re.compile(r"광주광역시|광주시|광주다움|광주\s*\+|광주\+")


def _mentions_gwangju(text: str) -> bool:
    """글 안에 광주광역시(광주시)를 가리키는 말이 있는가 — 경기 광주시는 빼고 본다."""
    return bool(_GWANGJU_MENTION.search(_GYEONGGI_GWANGJU.sub(" ", text or "")))


# 문의처·지원내용에만 드러나는 광주 단서 (2027-01-02)
#   · 광산구 — 광주광역시에만 있는 자치구
#   · '광주 동구청'·'광주남구가족센터'·'광주 관내'·'광주시민' 처럼 광주를 가리키는 말
#     ('전남광주통합특별시' 안의 '광주' 는 뒤에 '통합' 이 와서 걸리지 않는다)
#   · 지역번호 062 — 전남은 061
_GWANGJU_ADDRESS = re.compile(
    r"광주\s*(?:광역시|시)?\s*(?:동구|서구|남구|북구|광산구)|광주\s*(?:관내|지역|시민|거주|소재|시청)"
)
_GWANGJU_ONLY_DISTRICT = re.compile(r"광산구")
_GWANGJU_AREA_CODE = re.compile(r"(?:^|[^\d])0?62\s*[-–)\s]\s*\d{3,4}\s*[-–]\s*\d{4}")
# 전남 쪽 단서가 함께 있으면 통합특별시 공동 사업으로 본다 — 광주로 옮기지 않는다
_JEONNAM_CLAIM = re.compile(r"(?:^|[^\d])0?61\s*[-–)\s]\s*\d{3,4}\s*[-–]\s*\d{4}|전라남도")
# 사업명·대상이 '전남 거주'·'전남·광주' 처럼 전남을 따로 말하면 문의처 단서로 광주로 옮기지 않는다
# ('전남광주통합특별시' 안의 '전남' 은 광주가 뒤따라 붙으므로 걸리지 않는다)
_JEONNAM_EXPLICIT = re.compile(r"전남(?!광주)|전라남도")


def _gwangju_details(details: tuple[str, ...]) -> bool:
    """지원내용·신청방법·문의처에만 드러난 단서가 광주를 가리키는가 — 전남 단서가 섞이면 보지 않는다."""
    texts = [d for d in details if d]
    if not texts:
        return False
    joined = "\n".join(texts)
    if _JEONNAM_CLAIM.search(joined):
        return False
    cleaned = _GYEONGGI_GWANGJU.sub(" ", joined)
    return bool(
        _GWANGJU_ONLY_DISTRICT.search(cleaned) or _GWANGJU_ADDRESS.search(cleaned) or _GWANGJU_AREA_CODE.search(cleaned)
    )


def region_for_normalized(record: dict) -> tuple[str, str] | None:
    """정규화본(dict)의 통합특별시(전남광주) 지역을 최신 규칙으로 다시 판정한다 (2027-01-02).

    왜: normalize.region 이 바뀌기 전에 수집돼 staging 에 남은 전남광주 글은 옛 region('전남')을 그대로
    들고 있다가 며칠 뒤 공개된다(629000000149 '광주청년구직활동수당' — 규칙은 고쳤는데 이미 쌓인 행이
    옛 값). 수집 뒤 규칙이 바뀐 글을 공개·대기열로 내보낼 때 다시 읽으라고 둔다. 통합특별시 소관이고
    시군구가 비어 있을 때만 판정하고(다른 지역은 None) 대상 칸이 비면 원문 이름·문의처까지 본다.
    """
    provider = (record.get("provider_name") or "").strip()
    if not provider.startswith("전남광주"):
        return None
    if (record.get("district") or "").strip():
        return None
    return region(
        provider.split()[0] if provider.split() else "",
        "",
        record.get("name") or "",
        record.get("target_raw") or record.get("target") or "",
        record.get("summary_raw") or record.get("summary") or "",
        details=(
            record.get("benefit_raw") or record.get("amount") or "",
            record.get("apply_raw") or "",
            record.get("contact") or "",
        ),
    )


def _gwangju_scope(hints: tuple[str, ...], *, leading_only: bool = False) -> bool:
    """사업명·지원대상·요약이 광주 사업을 말하는가 — 다른 지역으로 읽히는 글은 보지 않는다.

    ① 맨 앞이 '광주' 인 글(『광주다움 통합돌봄』·『광주 임산부 가사지원…』)을 먼저 본다.
    ② 이름이 '광주' 로 시작하지 않으면 지원대상·요약 안에서 광주를 말하는지 본다
       (『○ 신청일 기준 광주시 3개월 이상 거주…』 → 광주). leading_only 면 ①만 본다.
    """
    leads = [lead for hint in hints if (lead := _leading_region(hint))]
    if any(lead[0] == "광주" for lead in leads):
        return True
    if leading_only:
        return False
    for hint in hints:
        # '경기 광주시…' 처럼 다른 지역으로 읽히는 글이나 '전남 …' 으로 시작하는 글은 보지 않는다
        lead = _leading_region(hint)
        if lead and lead[0] != "광주":
            continue
        if _mentions_gwangju(hint):
            return True
    return False


def _sido_key(sido: str) -> str:
    """지역 표기를 화면·URL 키로 통일 — normalize.region 과 달리 제주는 '제주' (web/lib/regions.ts 키)."""
    return "제주" if sido in ("제주도", "제주특별자치도") else sido


def _sido_hits(text: str) -> set[str]:
    """이름 안에 나오는 시·도 (약칭). 통합특별시는 뒤에 오는 시·군·구로 광주/전남을 가른다."""
    work, hits = text, set()
    for token, short in _SIDO_TOKENS:
        while token in work:
            idx = work.index(token)
            if short is None:
                tail = work[idx + len(token) :]
                districts = _district_hits(tail, allow_short=False)
                hits.add("광주" if {s for s, _ in districts} == {"광주"} else "전남")
            else:
                hits.add(_sido_key(short))
            work = work[:idx] + " " * len(token) + work[idx + len(token) :]
    return hits


def _district_hits(text: str, *, allow_short: bool) -> set[tuple[str, str]]:
    """이름 안에 나오는 시·군·구 — (시도, 이름). 긴 이름을 먼저 찾아 가린다."""
    work, hits = text, set()
    for name, sido in sorted(_DISTRICT_SIDO.items(), key=lambda kv: -len(kv[0])):
        if name in work:
            hits.add((_sido_key(sido), name))
            work = work.replace(name, " " * len(name))
    if allow_short:
        for stem, (sido, name) in _DISTRICT_SHORT.items():
            if stem in work:
                hits.add((_sido_key(sido), name))
    return hits


def _guess_region(text: str, *, allow_short: bool) -> tuple[str, str] | None:
    """한 이름에서 읽어 낸 (시도, 시군구). 시·도가 둘 이상이거나 하나도 없으면 None."""
    body = _ORG_PREFIX.sub("", (text or "").strip())
    if not body:
        return None
    districts = _district_hits(body, allow_short=allow_short)
    sidos = _sido_hits(body) | {s for s, _ in districts}
    if len(sidos) != 1:
        return None
    sido = next(iter(sidos))
    names = {name for s, name in districts if s == sido}
    return sido, (next(iter(names)) if len(names) == 1 else "")


def _leading_region(text: str) -> tuple[str, str] | None:
    """사업명 맨 앞의 지역 — "전남 중소기업 면접비 지원", "경기도 소상공인지원자금보증".

    사업명은 문장이라 중간의 지역명을 근거로 쓰면 엉뚱한 곳으로 간다(예: "광주시 교통약자 이동지원센터"
    는 경기도 광주시가 아니라 광주광역시 사업). 그래서 **맨 앞**에 있을 때만 쓴다.
    """
    body = _ORG_PREFIX.sub("", (text or "").strip())
    for name, sido in sorted(_DISTRICT_SIDO.items(), key=lambda kv: -len(kv[0])):
        if body.startswith(name):
            return _sido_key(sido), name
    for token, short in _SIDO_TOKENS:
        if not body.startswith(token):
            continue
        if short is None:
            tail = body[len(token) :]
            districts = _district_hits(tail, allow_short=False)
            gwangju = {name for s, name in districts if s == "광주"}
            return ("광주", next(iter(gwangju))) if gwangju else ("전남", "")
        return _sido_key(short), ""
    return None


def is_central_agency(agency: str) -> bool:
    """중앙행정기관(부·처·청·위원회·실) 이름인가 — 지자체 기관·산하기관과 가르는 데만 쓴다.

    지자체 청·교육청은 이름에 시·도나 시·군·구가 있어 걸러진다("성동구청"→성동구, "서울특별시교육청"→서울).
    "국가유산청" 처럼 시군구 줄인 이름이 우연히 들어 있어도(산청) 중앙부처는 지역 사업을 관할하지 않는다.
    "국가유산청 궁능유적본부" 처럼 산하 기관이 붙어 와도 첫 낱말이 중앙행정기관이면 중앙부처 사업이다.
    """
    name = _ORG_PREFIX.sub("", (agency or "").strip())
    if not name:
        return False
    for candidate in (name, name.split()[0]):
        if not candidate or not re.search(r"(?:부|처|청|위원회|실)$", candidate):
            continue
        if _sido_hits(candidate) or _district_hits(candidate, allow_short=False):
            continue
        return True
    return False


def infer_region(*texts: str) -> tuple[str, str] | None:
    """기관명·사업명에 드러난 지역으로 (시도, 시군구)를 추정한다 — 근거가 없거나 어긋나면 None.

    정부24 는 소관기관유형이 '시군구·광역시도·시도' 일 때만 그 값으로 지역을 정한다. 도시공사·시설관리공단·
    지방의료원·문화재단·신용보증재단 같은 지자체 산하기관은 유형이 달라 **사업이 모두 '전국'** 이 됐다
    (2026-12-01: 시흥도시공사 12건, 강원 원주·영월·속초·삼척의료원 8건 등). 이름만으로 보정하되,
    "국민건강보험공단 서울강원지역본부" 처럼 시·도가 둘 이상 섞이면 손대지 않는다.

    texts 는 기관명 → 사업명 순서로 준다. 기관명에서는 시·군·구의 줄인 이름까지 보고(영월의료원·시흥도시공사),
    사업명에서는 맨 앞의 지역명만 본다. 중앙행정기관 이름은 지역 기관이 아니므로 보지 않는다
    (2026-12-17: "국가유산청" 안의 '산청' 이 산청군으로 읽혔다).
    """
    for text in texts[:-1]:
        if is_central_agency(text):
            continue
        guess = _guess_region(text, allow_short=True)
        if guess:
            # 통합특별시 전체 기관(전남광주통합특별시도시공사)은 사업명이 광주/전남을 말하면 그쪽으로
            if guess == ("전남", "") and text and _INTEGRATED_CITY in text:
                lead = _leading_region(texts[-1]) if texts[-1] else None
                if lead and lead[0] in ("광주", "전남"):
                    return lead
            return guess
    if texts:
        return _leading_region(texts[-1])
    return None


_EDUCATION_OFFICE = re.compile(r"교육청$")


def education_office_region(provider: str) -> tuple[str, str] | None:
    """시·도 교육청이 소관인 사업의 (시도, '') — '충청북도교육청' → ('충북', '').

    2027-01-01 점검: '다자녀 셋째 방과후학교 자유수강권'(소관 충청북도교육청)이 소관기관유형이
    시군구·광역시도·시도가 아니라 '전국' 으로 들어와 /region/충북 에서 빠지고 llms.txt 가
    '전국' 으로 인용했다. 교육청은 한 시·도를 관할하는 기관이라 사업도 그 시·도 대상이다.
    이름에 시·도가 하나만 드러날 때만 읽는다 — 중앙부처(교육부)나 교육청을 알 수 없는 이름은 None.
    """
    name = _ORG_PREFIX.sub("", (provider or "").strip())
    head = name.split()[0] if name.split() else ""
    if not _EDUCATION_OFFICE.search(head):
        return None
    hits = _sido_hits(name)
    if len(hits) != 1:
        return None
    return next(iter(hits)), ""


# ── 법령상 전국 제도 — 지역 표기 보정 (2026-12-09) ─────────────────────
# 정부24 는 소관기관이 구청·도청이면 그 지역 사업으로 본다. 그런데 첫만남이용권·부모급여처럼
# **법령으로 전국에 똑같이 시행되는 제도**도 지자체 창구가 올려 소관기관이 '동작구'·'충남' 으로 온다.
# 그대로 두면 ① 지역 필터(서울·부산…)에서 빠지고 ② 문의처가 엉뚱한 구청으로 보인다.
# (2026-12-09 점검: 첫만남이용권 = 서울 동작구, 청년 주거급여 분리지급 = 충남 으로 표기)
#
# 판정은 보수적으로 — 아래 셋을 모두 넘어야 전국으로 본다.
#   ① 이름이 제도명으로 **시작**한다 (앞에 지역명이 붙은 "서울시 첫만남이용권 추가지원" 은 제외)
#   ② 이름에 시·도·시군구가 없다 ("성남시 의료급여 수급자 MRI" 같은 지자체 사업은 제외)
#   ③ '추가지원·자체사업' 처럼 지자체가 덧붙인 표시가 없다
# 확신할 수 없으면 None — 지역 사업으로 그대로 둔다(잘못 전국으로 만드는 쪽이 더 나쁘다).
NATIONAL_SCHEMES: tuple[tuple[str, re.Pattern[str]], ...] = (
    # 긴 제도명을 먼저 — "청년 주거급여 분리지급" 이 "주거급여" 보다 앞에 있어야 한다
    ("청년 주거급여 분리지급", re.compile(r"^청년\s*주거\s*급여\s*분리\s*지급")),
    ("첫만남이용권", re.compile(r"^첫만남\s*이용권")),
    ("부모급여", re.compile(r"^부모\s*급여")),
    ("아동수당", re.compile(r"^아동\s*수당")),
    ("주거급여", re.compile(r"^주거\s*급여")),
    ("기초연금", re.compile(r"^기초\s*연금")),
    ("장애인연금", re.compile(r"^장애인\s*연금")),
    ("근로장려금", re.compile(r"^근로\s*장려금")),
    ("자녀장려금", re.compile(r"^자녀\s*장려금")),
    ("국민내일배움카드", re.compile(r"^국민\s*내일배움\s*카드")),
    ("국민취업지원제도", re.compile(r"^국민\s*취업지원\s*제도")),
    ("청년도약계좌", re.compile(r"^청년\s*도약\s*계좌")),
    ("청년내일저축계좌", re.compile(r"^청년\s*내일\s*저축\s*계좌")),
    ("에너지바우처", re.compile(r"^에너지\s*바우처")),
    ("문화누리카드", re.compile(r"^문화누리\s*카드")),
    ("평생교육바우처", re.compile(r"^평생교육\s*바우처")),
    ("자립수당", re.compile(r"^자립\s*수당")),
)

# 지자체가 제도 위에 덧붙인 사업 표시 — 있으면 지역 사업으로 본다
#  - '수급자'·'수급가구': "주거급여 수급자 집수리 지원" 처럼 제도명 뒤에 다른 서비스를 붙인 지자체 사업이 많다
#    (전국 제도의 글은 "주거급여 중위 48% 이하 월세", "첫만남이용권 첫째 200만원" 처럼 제도 자체를 적는다)
_LOCAL_VARIANT = re.compile(
    r"추가\s*지원|추가\s*급여|자체\s*(?:사업|지원|급여)|확대\s*지원|별도\s*지원|시비|도비|구비|군비|특례|조례|관내|거주자|지역\s*한정|수급자|수급\s*가구"
)


def national_scheme(name: str, provider: str = "") -> str | None:
    """법령상 전국 제도이거나 중앙부처가 올린 지역 없는 사업이면 그 이름을, 아니면 None.

    gov24 1차 가공이 이 함수로 지역을 '전국' 으로 바로잡고(gov24.to_normalized),
    이미 공개된 옛 글은 pipeline.repair_national_regions 가 같은 규칙으로 고친다.

    2026-12-17: `4대궁·종묘·조선왕릉 무료 관람`(국가유산청)이 소관기관명 안의 '산청' 때문에
    경남 산청군으로 들어왔다. 중앙부처(provider)가 올린 사업이고 제목에 시도·시군구가 없으면
    지자체 사업이 아니므로 전국으로 본다. 지자체 명칭('서울시…')이나 '추가지원' 표시가 있으면 그대로 둔다.
    """
    text = _ORG_PREFIX.sub("", (name or "").strip())
    if not text:
        return None
    region_named = bool(_sido_hits(text) or _district_hits(text, allow_short=False))
    if _LOCAL_VARIANT.search(text):
        return None
    # 이름에 지역이 드러나면 지자체 사업이다 — "서울 청년통장"·"성남시 의료급여…"
    if region_named:
        return None
    for label, pattern in NATIONAL_SCHEMES:
        if pattern.match(text):
            return label
    if provider and is_central_agency(provider):
        return _ORG_PREFIX.sub("", provider.strip())
    return None


# ── 시설 이용료 감면 안내 — 2차 가공·대기열에서 거른다 ─────────────────────────
# 체육시설·주차장·문화시설·도시철도·청소년센터 같은 공공시설의 "대상자별 이용료 감면율"과 근거 법령만
# 나열한 공고다. 신청 절차도, 지원금도 없어 글(가공본)으로 만들 내용이 없고, 대기열 자리를 크게 차지한다
# (2026-12-01: 80건 중 16건 — 시흥도시공사·광주도시관리공사·용산/도봉 시설관리공단 등).
# 보수적으로 본다: 이름에 시설명 + 감면이 함께 있고, 지원 내용이 이용료/요금 감면이며,
# **지원금·지급·바우처 같은 실제 혜택 말이 없고 신청 절차(서류·접수·심사)도 없을 때**만 거른다.
# "스터디카페·독서실 이용료 지원"(원주시, 최대 10만원) 같은 실제 지원사업은 이름에 '지원'이 있어 걸리지 않는다.
_FACILITY_WORDS = re.compile(
    r"체육시설|체육관|체육센터|문화체육|문화시설|청소년센터|청소년수련관|운동장|축구장|야구장|수영장|테니스장"
    r"|주차장|주차|캠핑장|장사시설|화장장|납골|도시철도|지하철|경전철|자치회관"
)
_DISCOUNT_WORDS = re.compile(r"감면|감액|할인|면제")
_FEE_WORDS = re.compile(r"이용료|이용요금|사용료|요금|운임|수강료|입장료|관람료|체험료|비용|\d+\s*%")
_BENEFIT_MONEY = re.compile(r"지원금|지원액|보조금|바우처|현금|지급|장학금|수당|급여|월\s*\d+만\s*원")
_APPLY_STEPS = re.compile(r"신청서|구비서류|제출|접수|심사|선정|상담|방문 예약")
FACILITY_NOTICE_REASON = "시설 이용료 감면 안내 — 지원금·신청 절차 없음(대기열에서 뺌)"


def is_facility_notice(norm: dict) -> bool:
    """시설 이용료 감면 안내만 적힌 공고인가 — 맞으면 (source, source_id) 를 스킵으로 내린다.

    norm 은 1차 가공 결과(또는 그와 같은 키를 가진 dict): name·benefit_raw·apply_raw 를 본다.
    """
    name = norm.get("name") or ""
    benefit = norm.get("benefit_raw") or ""
    apply_text = norm.get("apply_raw") or ""
    if not (_FACILITY_WORDS.search(name) and _DISCOUNT_WORDS.search(name)):
        return False
    if not (_FEE_WORDS.search(benefit) and _DISCOUNT_WORDS.search(benefit)):
        return False
    if _BENEFIT_MONEY.search(benefit):
        return False
    return not _APPLY_STEPS.search(apply_text)


# ── 원문 부실 — 대기열에 싣기 전에 거른다 (2026-12-04) ─────────────────
# 정부24 소규모 지자체 공고 중에는 칸만 있고 내용이 없는 건이 많다("대상: 해당없음", "지원내용: 없음",
# "신청방법: 방문"). 2026-12-04 대기열 80건 중 22건이 원문 부실로 스킵됐고, 그 자리를 알짜 건이 못 채웠다.
# 그래서 **export-pending 이 뽑을 때** 미리 뺀다. 2026-12-13 부터는 그 원문 지문(content_hash)에 대해서만
# stage='skipped' 로 내린다 — 건너뛰기만 하면 같은 건이 최신순 훑기 창을 계속 막아 하루 내보내기가 80 → 20건으로
# 줄었다. 출처가 원문을 고치면 지문이 바뀌어 collect 가 다시 normalized 로 올린다.
# 판정은 보수적으로: 칸이 실제로 있고(키가 있고) 그 길이가 극단적으로 짧은 칸이 **둘 이상**일 때만 부실로 본다.
THIN_MIN_CHARS = {"target_raw": 40, "benefit_raw": 15, "apply_raw": 30}
THIN_NOTICE_REASON = "원문 부실 — 대상·지원 내용·신청 방법 중 둘 이상이 비어 있음(대기열에서 뺌)"


def is_thin_notice(norm: dict) -> bool:
    """대상·지원 내용·신청 방법 중 둘 이상이 극단적으로 짧은 공고인가.

    키가 아예 없는 칸은 판정하지 않는다 — 다른 출처(복지로·K-Startup)처럼 칸 구성이 다른 원문을
    부실로 몰지 않기 위해서다. 이름만 있는 안내문은 걸러지지 않는다.
    """
    checked = 0
    short = 0
    for key, minimum in THIN_MIN_CHARS.items():
        if key not in norm:
            continue
        checked += 1
        if len(str(norm.get(key) or "").strip()) < minimum:
            short += 1
    return checked >= 2 and short >= 2


# 1차 분류 낱말 — '돌봄' 은 아이를 돌보는 문맥일 때만 육아로 본다 (2026-12-12)
#   예전에는 `돌봄` 한 낱말만 있어도 육아로 분류해 '돌봄취약계층'(천원한끼)·'경로식당'·'장애인활동지원' 처럼
#   노인·장애인·취약계층 지원이 육아로 올라갔다(12-12 점검 4건). 아이·보육 낱말이 하나도 없고
#   노인·장애인·취약계층 문맥이면 육아가 아니다 — 아래 둘째 검사가 그 문장을 걸러 낸다.
_CHILD_WORDS = re.compile(
    r"아동|영유아|유아|어린이|아이돌봄|보육|양육|육아|부모급여|아동수당|방과후|초등돌봄|지역아동센터"
)
_ADULT_CARE_WORDS = re.compile(
    r"노인|어르신|경로당|경로식당|장애인|활동지원|요양|치매|중장년|성인|취약계층|홀몸|무연고|노숙"
)


def _category_of(s: str) -> str | None:
    if _CHILD_WORDS.search(s):
        return "육아"
    # 아이 돌봄이 아닌 '돌봄' — 노인·장애인·취약계층 돌봄은 육아가 아니다
    if "돌봄" in s and not _ADULT_CARE_WORDS.search(s):
        return "육아"
    if re.search(r"출산|임신|산모|난임|출생", s):
        return "출산"
    if re.search(r"청년", s):
        return "청년"
    if re.search(r"주거|주택|전세|월세|임대", s):
        return "주거"
    if re.search(r"창업|스타트업|사업화|입주기업", s):
        return "창업"
    return None


def _category_body(texts) -> str:
    """분류에 쓸 본문 — 제외 대상을 적은 줄과 대상을 줄줄이 나열한 줄은 뺀다 (2026-12-30).

    지원대상에는 ·"…지원 대상 제외(65세 이상, 14세 이하, 임신부)" ·"청년, 중장년, 어르신, 장애인,
    노숙인, 취약계층 등" 처럼 제외·나열 문구가 섞여 있다. 그 낱말이 사업 분야를 정해 버리면
    독감 예방접종이 출산으로, 공공일자리가 청년으로 올라간다.
    """
    lines: list[str] = []
    for text in texts:
        for line in (text or "").splitlines():
            if "제외" in line:
                continue
            # 쉼표로 여러 대상을 나열하고 '등'으로 끝내는 줄 (예: "청년, 중장년, 어르신, 장애인 등")
            if line.count(",") >= 2 and "등" in line:
                continue
            lines.append(line)
    return "\n".join(lines)


def category(*texts: str, default: str | None = None) -> str:
    """1차 분류 — 제목 우선 (2026-12-30).

    사업명(첫 글)에서 분야 낱말이 잡히면 그것으로 정하고, 없을 때만 본문(나머지 글)을 본다.
    본문에서도 제외·나열 문구(_category_body)는 근거로 쓰지 않는다. 출처의 분야 태그
    ("고용·창업" 등)와 지원대상 나열은 넘기지 않는다 — 2차 가공 규칙도 "지원 내용 기준으로
    고른다(대상 기준 아님)" 이다.
    """
    if texts:
        hit = _category_of(texts[0] or "")
        if hit:
            return hit
    hit = _category_of(_category_body(texts[1:]))
    if hit:
        return hit
    return default or "기타복지"


def content_hash(obj) -> str:
    payload = json.dumps(obj, ensure_ascii=False, sort_keys=True, default=str)
    return hashlib.sha256(payload.encode()).hexdigest()[:32]


# slug 에서 **낱말 사이 구분자**로 보는 문자 — 지우면 앞뒤 낱말이 붙어 버린다(2026-12-06).
#   `함안 출산지원금 100만·둘째 300만` → `함안-출산지원금-100만-둘째-300만-…`
#   (예전에는 `·` 가 그냥 지워져 `100만둘째-300만-…` 이 됐다 — 주소만 봐도 무슨 말인지 알 수 없었다)
# 2026-12-17: 괄호·대괄호도 구분자로 — `50만원(2인 이상)` → `50만원-2인-이상`, `가축(오리)` → `가축-오리`.
#   예전에는 괄호를 그냥 지워 `50만원2인-이상`·`가축오리` 처럼 낱말이 붙었다.
_SLUG_SEPARATORS = re.compile(r"[·ㆍ・⋅‧∙/\\,，、;；:：&+~〜\-–—()\[\]{}（）【】「」『』<>〈〉《》]")

# 숫자 안의 기호는 지우지 말고 **읽는 대로** 적는다 (2026-12-16 점검).
#   `생활안정자금 이차보전, 대출금리 3.0% 이내 보전` → 예전 `…대출금리-30-이내…` (3.0% 가 30 이 됐다)
#   `… 1,500만원(중증 2,000만원)` → 예전 `…1-500만원중증-2-000만원` (쉼표가 하이픈이 됐다)
#   `연 1.25%` → 예전 `연-125` (소수점이 지워져 100배가 됐다)
# 숫자를 잘못 적은 주소는 화면 제목과 어긋나 검색·공유에서 오해를 만든다. 그래서
#   · 천 단위 쉼표는 지운다(1,500 → 1500)
#   · 소수점은 '점'으로, 퍼센트는 '퍼센트'로 적는다(1.25% → 1점25퍼센트, 3.0% → 3퍼센트)
#   · 날짜처럼 마침표로 이은 숫자(2026.12.15)는 하이픈으로 잇는다
_SLUG_DATE = re.compile(r"(?<!\d)(\d{4})\.(\d{1,2})\.(\d{1,2})(?!\d)")


def _slug_numbers(text: str) -> str:
    """주소에 넣을 숫자 표기 — 쉼표·소수점·퍼센트를 주소에서 읽히는 모양으로 바꾼다."""
    text = _SLUG_DATE.sub(r"\1-\2-\3", text)
    text = re.sub(r"(?<=\d)[,，](?=\d)", "", text)  # 1,500 → 1500
    text = re.sub(r"(?<=\d)\.0+(?!\d)", "", text)  # 3.0 → 3 (0 만 있는 소수점은 지운다)
    text = re.sub(r"(?<=\d)\.(?=\d)", "점", text)  # 1.25 → 1점25
    return text.replace("%", "퍼센트").replace("％", "퍼센트")


def slug(name: str, source: str, source_id: str) -> str:
    """글 주소의 앞부분 — 한글·영문·숫자를 남기고 나머지는 하이픈으로 잇는다.

    **이미 발행된 글의 slug 는 바뀌지 않는다** — publish 는 새로 넣을 때만 slug 를 만들고,
    갱신할 때는 건드리지 않는다(pipeline._publish_rows). 그래서 이 규칙을 고쳐도 옛 주소는 그대로다.

    숫자는 잘못 적히면 제목과 어깃나므로(_slug_numbers) 읽는 대로 적는다 — 2026-12-16 점검에서
    `3.0%` → `30`, `1,500만원` → `1-500만원` 로 주소만 왜곡된 글이 30건 있었다.
    """
    stem = _SLUG_SEPARATORS.sub("-", _slug_numbers(name or ""))
    stem = re.sub(r"[^가-힣a-zA-Z0-9\s-]", "", stem)
    stem = re.sub(r"[\s-]+", "-", stem.strip()).lower()[:48].strip("-") or "program"
    return f"{stem}-{hashlib.sha1(f'{source}:{source_id}'.encode()).hexdigest()[:8]}"


def today() -> date:
    """오늘(KST) — 실행 환경 시간대와 상관없이 데스크톱·Actions 가 같은 날을 본다."""
    return datetime.now(KST).date()


def recruit_status(start: date | None, end: date | None, always: bool = False, today_: date | None = None) -> str:
    """open(모집중) | always(상시) | upcoming(예정) | closed(마감) | unknown(기간 불명)"""
    t = today_ or today()
    if always:
        return "always"
    if end and end < t:
        return "closed"
    if start and start > t:
        return "upcoming"
    if start or end:
        return "open"
    return "unknown"


# 복지로 상세 응답의 목록형 항목 키 (중앙부처·지자체 공통으로 쓰이는 이름 후보)
_PAIR_NAME_KEYS = ("servSeDetailNm", "wlfareInfoReldNm")
_PAIR_VALUE_KEYS = ("servSeDetailLink", "wlfareInfoReldCn")


def detail_pairs(items) -> list[str]:
    """[{이름, 링크/내용}] → ["이름 링크", ...]. 모양이 다르면 빈 목록."""
    if isinstance(items, dict):
        items = [items]
    if not isinstance(items, list):
        return []
    out = []
    for x in items:
        if not isinstance(x, dict):
            continue
        name = next((clean(x.get(k)) for k in _PAIR_NAME_KEYS if x.get(k)), "")
        value = next((clean(x.get(k)) for k in _PAIR_VALUE_KEYS if x.get(k)), "")
        text = " ".join(filter(None, [name, value]))
        if text:
            out.append(text)
    return out


def bokjiro_extras(d: dict, extra: dict) -> None:
    """복지로 상세의 근거 법령(baslawList)·서식(basfrmList)·관련 홈페이지(inqplHmpgReldList)를 extra 에 담는다.
    응답 원본은 raw_detail 에 따로 남으므로 키 이름이 다르면 비워 두고 넘어간다."""
    for key, name in (("baslawList", "laws"), ("basfrmList", "forms"), ("inqplHmpgReldList", "homepages")):
        pairs = detail_pairs(d.get(key))
        if pairs:
            extra[name] = pairs


# ── 서식·공고문 첨부(guide.forms) ────────────────────────────
# 1차 가공은 복지로 basfrmList 를 `"서식명 https://…"` 문자열 목록으로 extra.forms 에 담는다.
# 화면의 다운로드 버튼과 첨부 본문 파싱은 이름과 주소가 나뉜 객체가 필요하므로 2차 가공 전에 여기서 푼다.
# (이 모듈은 원문을 다듬는 곳이라 네트워크는 타지 않는다 — 본문 추출은 core/pipeline.py)
FORMS_MAX = 8  # 한 글에 보여 줄 서식 수 (웹 lib/program-guide.ts 와 같다)
FORM_NAME_CHARS = 100
_FORM_URL = re.compile(r"https?://[^\s<>\"']+")


def is_form_url(url: str) -> bool:
    """다운로드 링크로 내보낼 수 있는 주소 — https 만. 자격증명·IP·로컬 주소는 받지 않는다."""
    try:
        parts = urllib.parse.urlsplit((url or "").strip())
    except ValueError:
        return False
    if parts.scheme != "https" or not parts.hostname or parts.username or parts.password:
        return False
    host = parts.hostname.lower()
    if "." not in host or host == "localhost" or re.fullmatch(r"[0-9.]+", host):
        return False
    return True


def _form_name_from_url(url: str) -> str:
    path = urllib.parse.urlsplit(url).path
    name = urllib.parse.unquote(path.rsplit("/", 1)[-1] or "")
    return name if "." in name else ""


# 원문이 실제 파일 대신 주는 자리표시 이름. 복지로 상세는 첨부가 없어도 `첨부파일없음.hwp` 같은
# 줄을 basfrmList 에 넣어 보내고, 그게 그대로 다운로드 버튼이 되면 눌러도 빈 파일을 받는다.
# 확장자·공백·문장부호를 뗀 이름으로 견준다 (웹 lib/program-guide.ts 와 같은 목록).
FORM_PLACEHOLDER_NAMES = frozenset(
    {
        "첨부파일없음",
        "첨부파일없습니다",
        "첨부파일이없습니다",
        "첨부파일없슴",
        "첨부파일미첨부",
        "첨부없음",
        "첨부없습니다",
        "첨부없슴",
        "첨부파일",
        "파일없음",
        "서식없음",
        "서식없습니다",
        "별첨없음",
        "미첨부",
        "무첨부",
        "해당없음",
        "해당사항없음",
        "해당사항없슴",
        "없음",
        "na",
        "none",
        "null",
        "placeholder",
    }
)
_FORM_EXT = re.compile(
    r"\.(?:hwp|hwpx|hml|pdf|docx?|xlsx?|pptx?|zip|alz|7z|rar|txt|csv|jpe?g|png|gif|bmp|tiff?)$",
    re.I,
)
_FORM_NAME_NOISE = re.compile(r"[\s.,·、…\-_~'\"“”‘’()\[\]{}<>|/\\]+")


def form_name_key(name) -> str:
    """서식명 비교용 키 — 확장자·공백·문장부호를 떼고 소문자로."""
    return _FORM_NAME_NOISE.sub("", _FORM_EXT.sub("", clean(name))).lower()


def is_placeholder_form_name(name) -> bool:
    """`첨부파일없음.hwp` 처럼 파일이 없는 자리표시 이름인가. 빈 이름은 False(주소에서 이름을 얻는다)."""
    raw = clean(name)
    if not raw:
        return False
    key = form_name_key(raw)
    if not key:
        return True  # 문장부호만 남는 이름
    if key in FORM_PLACEHOLDER_NAMES:
        return True
    # `첨부파일없음 (1)` 처럼 번호가 붙은 사본도 같은 자리표시
    return re.sub(r"\d+$", "", key) in FORM_PLACEHOLDER_NAMES


def parse_forms(items) -> list[dict]:
    """`["서식명 https://…", …]` → `[{"name": …, "url": …}]`.

    이미 `{name, url}` 객체로 와도 받는다(2차 가공이 만든 guide.forms 를 다시 거를 때).
    주소가 없는 항목·https 가 아닌 항목은 버리고, 같은 주소는 한 번만 — 화면에 눌러도 안 받아지는 버튼을 두지 않는다.
    """
    if isinstance(items, dict):
        items = [items]
    if not isinstance(items, list):
        return []
    out: list[dict] = []
    seen: set[str] = set()
    for item in items:
        if isinstance(item, dict):
            name = clean(item.get("name") or "")
            url = clean(item.get("url") or "")
        else:
            text = clean(item if isinstance(item, str) else "")
            match = _FORM_URL.search(text)
            url = match.group(0) if match else ""
            name = clean(text[: match.start()]) if match else text
        if not is_form_url(url) or url in seen:
            continue
        # 자리표시 이름(`첨부파일없음.hwp`)은 서식이 아니다. 주소에서 이름을 얻어도 그것이 자리표시면 넣지 않는다
        if is_placeholder_form_name(name):
            continue
        label = name or _form_name_from_url(url)
        if is_placeholder_form_name(label):
            continue
        seen.add(url)
        out.append({"name": (label or "서식")[:FORM_NAME_CHARS], "url": url})
        if len(out) >= FORMS_MAX:
            break
    return out
