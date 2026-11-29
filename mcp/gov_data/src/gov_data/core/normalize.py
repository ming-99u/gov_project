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
# 07:30 KST(= 22:30 UTC 전날) 실행이 하루 뒤 날짜로 판정해 어제 마감된 글이 하루 더 'open' 으로 남는다.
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


def region(sido: str, sigungu: str = "") -> tuple[str, str]:
    sido = (sido or "").strip()
    sigungu = (sigungu or "").strip()
    if not sido or "전국" in sido:
        return "전국", ""
    if sido.startswith("전남광주"):
        return ("광주" if sigungu in _GWANGJU_GU else "전남"), sigungu
    for full, short in _SIDO.items():
        if sido.startswith(full):
            return short, sigungu
    return sido, sigungu


def category(*texts: str, default: str | None = None) -> str:
    s = " ".join(t for t in texts if t)
    if re.search(r"아동|영유아|육아|보육|돌봄|양육", s):
        return "육아"
    if re.search(r"출산|임신|산모|난임|출생", s):
        return "출산"
    if re.search(r"청년", s):
        return "청년"
    if re.search(r"주거|주택|전세|월세|임대", s):
        return "주거"
    if re.search(r"창업|스타트업|사업화|입주기업", s):
        return "창업"
    return default or "기타복지"


def content_hash(obj) -> str:
    payload = json.dumps(obj, ensure_ascii=False, sort_keys=True, default=str)
    return hashlib.sha256(payload.encode()).hexdigest()[:32]


def slug(name: str, source: str, source_id: str) -> str:
    stem = re.sub(r"[^가-힣a-zA-Z0-9\s-]", "", name or "")
    stem = re.sub(r"[\s-]+", "-", stem.strip()).lower()[:48] or "program"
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
