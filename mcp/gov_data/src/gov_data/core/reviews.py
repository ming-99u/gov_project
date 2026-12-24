"""신청 후기 후보 수집 — 네이버 검색 API(블로그) → 글 본문 → 규칙 9항 1차 필터.

흐름: reviews_search(사업명) → 검색어 3개로 블로그 글을 모아 → 글을 실제로 열어 본문을 받아 →
협찬·오래된 글·공식 재게시를 걸러 후보로 돌려준다. **요약은 하지 않는다** — 규칙 9항은 "글을 열어 읽은 것만",
"우리 말 1~2문장" 이라 읽고 쓰는 일은 Claude(절차는 howto/refine.md)가 한다. 이 모듈은 읽을 글을 가져다 놓는 역할.

키: NAVER_SEARCH_CLIENT_ID / NAVER_SEARCH_CLIENT_SECRET — **NAVER API HUB**(네이버클라우드 콘솔 → Application Services →
NAVER API HUB → Application 등록 → 인증 정보) 의 Client ID / Secret. 2026-07-31 부터 developers.naver.com 에서는 검색 API 를
새로 못 받고, 네이버 로그인 앱의 NAVER_CLIENT_ID/_SECRET 으로는 호출되지 않는다 (도메인·헤더가 다르다).
한시 무료. 일 5,000회·초당 20회 (2027-01-25 16:00 KST 부터, 그 전에는 일 25,000회). 429 는 하루 허용량 초과.
검색 API 스펙(2027-01-25 16:00 KST~): display 최대 20 · start 최대 181 · total 최대 200 · sort 는 sim 만(기본) — date 없음.
PC 의 gov-data MCP 에서 돌아간다 — 클라우드 Claude Code 세션은 네이버 호스트가 네트워크에서 막혀 있다.
"""

from __future__ import annotations

import re
from datetime import date, datetime
from html import unescape
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlparse

import httpx

from . import config

# NAVER API HUB (구 openapi.naver.com/v1/search/blog.json — 2027-06-30 지원 종료)
BLOG_API = "https://naverapihub.apigw.ntruss.com/search/v1/blog"
# NAVER API HUB 검색 API 스펙 변경(2027-01-25 16:00 KST): display 최대 20 (넘으면 오류). start 는 쓰지 않는다.
MAX_DISPLAY = 20
AUTH_ID_HEADER = "X-NCP-APIGW-API-KEY-ID"
AUTH_SECRET_HEADER = "X-NCP-APIGW-API-KEY"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
MAX_AGE_DAYS = 730  # 규칙 9항: 최근 2년

# 협찬·홍보·대행 — 규칙 9항 제외 대상. 글 전체에서 본다
SPONSOR_RE = re.compile(
    r"협찬|체험단|원고료|소정의\s*(수수료|원고료|대가|비용)|제공\s*받(아|았|고)|광고\s*(입니다|성|글)|유료\s*광고|"
    r"제휴\s*(링크|마케팅)|파트너스\s*활동|쿠팡\s*파트너스|수수료를\s*제공|행정사|대행\s*(서비스|업체|해\s*드)|"
    r"보험\s*(상담|설계사)|대출\s*(상담|문의|가능)"
)
# 직접 신청해 본 사람의 글인지 — 경험 신호 (있으면 후보 상위)
EXPERIENCE_RE = re.compile(
    r"신청했|신청하고|신청해\s*봤|접수했|받았|입금|지급\s*됐|지급받|승인|서류\s*(준비|제출|챙)|방문했|다녀왔|심사|결과\s*(나왔|받)|보완|반려"
)
# 공식·언론 재게시는 후기가 아니다
OFFICIAL_HOST_RE = re.compile(
    r"\.(go|or)\.kr$|(^|\.)(news|press|korea)\.|newsis|yonhap|mk\.co\.kr|hankyung|chosun|joongang|donga"
)
TAG_RE = re.compile(r"<[^>]+>")


# ── 검색 ──────────────────────────────────────────────────────


def _credentials() -> tuple[str, str]:
    cid = config.env("NAVER_SEARCH_CLIENT_ID")
    secret = config.env("NAVER_SEARCH_CLIENT_SECRET")
    if not cid or not secret:
        raise RuntimeError(
            "네이버 검색 API 키가 없습니다 — .env 에 NAVER_SEARCH_CLIENT_ID / NAVER_SEARCH_CLIENT_SECRET "
            "(네이버클라우드 콘솔 → NAVER API HUB → Application 등록 → 인증 정보의 Client ID / Secret. "
            "developers.naver.com 의 네이버 로그인 키로는 호출되지 않는다)"
        )
    if cid.startswith("ncp_iam_"):
        raise RuntimeError(
            "NAVER_SEARCH_CLIENT_ID 가 네이버클라우드 계정 IAM 키(ncp_iam_…)다 — API HUB Application 의 Client ID 를 넣어야 한다"
        )
    return cid, secret


def clean_title(raw: str) -> str:
    """검색 결과 제목의 <b> 강조·엔티티 제거"""
    return unescape(TAG_RE.sub("", raw or "")).strip()


def search_blog(query: str, display: int = 10, sort: str = "sim", client: httpx.Client | None = None) -> list[dict]:
    """네이버 블로그 검색 — title, link, description, bloggername, postdate(YYYYMMDD)"""
    cid, secret = _credentials()
    c = client or httpx.Client(timeout=20)
    if sort != "sim":
        sort = "sim"  # sort=date 는 2027-01-25 부터 없다 — 정확도순(sim)만 보낸다
    r = c.get(
        BLOG_API,
        params={"query": query, "display": max(1, min(display, MAX_DISPLAY)), "sort": sort, "format": "json"},
        headers={AUTH_ID_HEADER: cid, AUTH_SECRET_HEADER: secret},
    )
    if r.status_code == 401:
        raise RuntimeError(
            "네이버 검색 API 401 — API HUB Application 의 Client ID / Secret 인지 확인 (구 개발자센터 키·IAM 키는 안 된다)"
        )
    if r.status_code == 429:
        raise RuntimeError("네이버 검색 API 429 — 하루 허용량(5,000회) 또는 초당 20건 초과")
    if r.status_code >= 400:
        raise RuntimeError(f"네이버 검색 API HTTP {r.status_code}: {r.text[:120]}")
    items = r.json().get("items") or []
    return [
        {
            "title": clean_title(it.get("title", "")),
            "link": it.get("link", ""),
            "description": clean_title(it.get("description", "")),
            "blogger": it.get("bloggername", ""),
            "postdate": it.get("postdate", ""),
        }
        for it in items
    ]


def blog_total(query: str, client: httpx.Client | None = None) -> int | None:
    """네이버 블로그에 이 검색어로 걸리는 글 수 — 검색 수요를 가늠하는 값 (정확한 검색량은 아니다).
    키가 없거나 실패하면 None (수요를 모른다는 뜻이지 0 이 아니다).
    2027-01-25 16:00 KST 부터 응답의 total 이 200 에서 잘린다 — 실제 글 수가 200 을 넘어도 200 이 온다."""
    try:
        cid, secret = _credentials()
        c = client or httpx.Client(timeout=10)
        r = c.get(
            BLOG_API,
            params={"query": query, "display": 1, "format": "json"},
            headers={AUTH_ID_HEADER: cid, AUTH_SECRET_HEADER: secret},
        )
        return int(r.json().get("total")) if r.status_code == 200 else None
    except Exception:  # noqa: BLE001
        return None


# ── 주소 ──────────────────────────────────────────────────────


def mobile_url(link: str) -> str:
    """네이버 블로그 글 주소 → 모바일 주소 (PC 판은 본문이 iframe 이라 글이 없다). 다른 사이트는 그대로"""
    try:
        u = urlparse(link)
    except ValueError:
        return link
    host = u.netloc.lower()
    if host in ("blog.naver.com", "m.blog.naver.com"):
        m = re.match(r"^/([A-Za-z0-9_.-]+)/(\d+)/?$", u.path)
        if m:
            return f"https://m.blog.naver.com/{m.group(1)}/{m.group(2)}"
        q = parse_qs(u.query)
        bid, log = (q.get("blogId") or [""])[0], (q.get("logNo") or [""])[0]
        if bid and log:
            return f"https://m.blog.naver.com/{bid}/{log}"
    return link


def site_name(url: str) -> str:
    host = urlparse(url).netloc.lower()
    if host.endswith("blog.naver.com"):
        return "네이버 블로그"
    if host.endswith("tistory.com"):
        return "티스토리"
    if host.endswith("brunch.co.kr"):
        return "브런치"
    if host.endswith("post.naver.com"):
        return "네이버 포스트"
    return host.removeprefix("www.")


def is_official_or_press(url: str) -> bool:
    return bool(OFFICIAL_HOST_RE.search(urlparse(url).netloc.lower()))


# ── 본문 추출 ───────────────────────────────────────────────────

# 글 본문이 들어 있는 컨테이너 — 앞에 있는 것부터 찾는다
_CONTAINERS = (
    ("class", "se-main-container"),  # 네이버 스마트에디터 ONE
    ("id", "postViewArea"),  # 옛 네이버 에디터
    ("class", "post_ct"),  # 네이버 모바일 옛 판
    ("class", "article_view"),  # 티스토리
    ("class", "entry-content"),
    ("class", "wrap_body"),  # 브런치
    ("tag", "article"),
)
_SKIP_TAGS = {"script", "style", "noscript", "svg", "iframe", "button"}
# 닫는 태그가 없는 요소 — 깊이 계산에 넣으면 컨테이너가 끝나도 depth 가 0 으로 안 돌아온다
_VOID_TAGS = {
    "br",
    "img",
    "hr",
    "input",
    "meta",
    "link",
    "source",
    "wbr",
    "col",
    "area",
    "base",
    "embed",
    "param",
    "track",
}


class _TextExtractor(HTMLParser):
    """컨테이너 하나의 텍스트만 모은다. 컨테이너를 못 찾으면 body 전체"""

    def __init__(self, kind: str, value: str):
        super().__init__(convert_charrefs=True)
        self.kind, self.value = kind, value
        self.depth = 0  # 컨테이너 안이면 ≥1
        self.skip = 0
        self.parts: list[str] = []
        self.found = False

    def _matches(self, tag: str, attrs: list[tuple[str, str | None]]) -> bool:
        if self.kind == "tag":
            return tag == self.value
        a = dict(attrs)
        if self.kind == "id":
            return a.get("id") == self.value
        return self.value in (a.get("class") or "").split()

    def handle_starttag(self, tag, attrs):
        if tag in _SKIP_TAGS:
            self.skip += 1
            return
        if self.depth == 0 and not self.found and self._matches(tag, attrs):
            self.found = True
            self.depth = 1
            return
        if self.depth > 0:
            if tag in ("p", "div", "br", "li", "h1", "h2", "h3", "h4", "tr"):
                self.parts.append("\n")
            if tag not in _VOID_TAGS:
                self.depth += 1

    def handle_endtag(self, tag):
        if tag in _SKIP_TAGS:
            self.skip = max(0, self.skip - 1)
            return
        if self.depth > 0 and tag not in _VOID_TAGS:
            self.depth -= 1
            if self.depth == 0:
                self.depth = -1  # 끝났다 — 더 모으지 않는다

    def handle_data(self, data):
        if self.depth > 0 and not self.skip:
            self.parts.append(data)


def extract_text(html: str) -> str:
    """글 본문 텍스트. 컨테이너를 못 찾으면 body 의 텍스트 (스크립트·스타일 제외)"""
    for kind, value in _CONTAINERS:
        p = _TextExtractor(kind, value)
        p.feed(html)
        if p.found and "".join(p.parts).strip():
            return _tidy("".join(p.parts))
    p = _TextExtractor("tag", "body")
    p.feed(html)
    return _tidy("".join(p.parts))


def _tidy(text: str) -> str:
    text = unescape(text).replace("​", "").replace("\xa0", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\s*\n\s*", "\n", text)
    return text.strip()


def fetch_post(url: str, client: httpx.Client | None = None, max_chars: int = 3500) -> dict:
    """글을 열어 본문 텍스트를 가져온다 — 규칙 9항 '반드시 글을 열어 읽은 것만'"""
    target = mobile_url(url)
    c = client or httpx.Client(timeout=20, follow_redirects=True, headers={"User-Agent": UA})
    try:
        r = c.get(target)
        if r.status_code >= 400:
            return {"url": target, "text": "", "chars": 0, "error": f"HTTP {r.status_code}"}
        text = extract_text(r.text)
    except httpx.HTTPError as e:
        return {"url": target, "text": "", "chars": 0, "error": str(e)[:120]}
    return {"url": target, "text": text[:max_chars], "chars": len(text)}


# ── 분류 ──────────────────────────────────────────────────────


def post_date(postdate: str) -> date | None:
    try:
        return datetime.strptime(postdate, "%Y%m%d").date()
    except (TypeError, ValueError):
        return None


def classify(item: dict, text: str, today: date | None = None) -> dict:
    """규칙 9항 필터 — 제외 사유가 있으면 excluded_reason, 없으면 신호(experience·sponsored)만"""
    today = today or date.today()
    d = post_date(item.get("postdate", ""))
    reasons: list[str] = []
    if is_official_or_press(item.get("link", "")):
        reasons.append("공식·언론 사이트 (후기 아님)")
    if d and (today - d).days > MAX_AGE_DAYS:
        reasons.append(f"2년 넘은 글 ({d.isoformat()})")
    blob = f"{item.get('title', '')}\n{item.get('description', '')}\n{text}"
    sponsored = bool(SPONSOR_RE.search(blob))
    if sponsored:
        reasons.append("협찬·홍보·대행 표현")
    if text and len(text) < 200:
        reasons.append("본문이 너무 짧음(200자 미만) — 글을 못 받았거나 소개만")
    experience = bool(EXPERIENCE_RE.search(blob))
    return {
        "date": d.strftime("%Y-%m") if d else "",
        "experience": experience,
        "sponsored": sponsored,
        "excluded_reason": " / ".join(reasons) if reasons else None,
    }


def relevant(name: str, title: str, text: str) -> bool:
    """글이 이 사업 이야기인가 — 사업명 낱말(2자 이상)의 절반 이상이 제목·본문에 나와야 한다.
    네이버 검색은 낱말 하나만 걸려도 설교문·서평 같은 무관한 글을 돌려준다 (2026-11-10 실제로 섞여 왔다)."""
    words = [w for w in re.split(r"[^0-9A-Za-z가-힣]+", name) if len(w) >= 2]
    if not words:
        return True
    blob = f"{title}\n{text}"
    return sum(w in blob for w in words) * 2 >= len(words)


# ── 묶음 ──────────────────────────────────────────────────────


def queries_for(name: str, region: str | None = None) -> list[str]:
    """규칙 9항 검색어 — 지자체 사업은 지역명을 붙인다"""
    base = f"{region} {name}".strip() if region and region not in name else name
    return [f'"{base}" 후기', f"{base} 신청 후기", f"{base} 받았어요"]


HOW_TO_USE = (
    "candidates 의 text 를 읽고 규칙 9항대로 고른다: **이 사업 자체를** 직접 신청·수령한 경험만, 서로 다른 작성자, 최대 3개. "
    "summary 는 원문에 있는 경험(순서·걸린 기간·낸 서류·막힌 점·결과)을 빼거나 보태지 않고 담되 문장은 옮겨 적지 않고 다시 쓴다"
    "(700자까지, 길이를 맞추지 않는다). 말투는 그 글쓴이의 말투(해요체·반말·음슴체)를 따르고 한 후기 안에서는 섞지 않는다. "
    "신청한 본인의 말로 쓴다 — '…다는 후기예요' 같은 전언, 사이트·작성자 이름, 주소는 넣지 않는다. 금액·자격은 후기에서 가져오지 않는다. "
    "headline 은 그 후기 내용에서 뽑은 제목 한 줄(50자, 결과와 어긋나지 않게 — 못 받은 사연에 '받았어요' 금지). "
    "site·title·url·date 는 후보 값 그대로 guide.reviews 에. 한 후기는 한 사업에만 싣는다. "
    "existing 은 지금 실려 있는 후기의 원문을 다시 연 것이다 — 그 본문으로 summary 를 다시 쓰고, error 가 있거나(글이 사라짐) "
    "이 사업 이야기가 아니면 그 후기는 뺀다."
)


def reopen_posts(urls: list[str], client: httpx.Client | None = None, max_chars: int = 3500) -> list[dict]:
    """이미 실어 둔 후기의 원문을 다시 연다 — 옛 기준으로 적은 후기를 원문에 맞춰 다시 쓸 때 쓴다 (최대 3개).

    검색 결과에 다시 안 걸리는 글도 주소로 바로 연다. 글이 사라졌으면 error 에 사유가 온다.
    """
    web = client or httpx.Client(timeout=20, follow_redirects=True, headers={"User-Agent": UA})
    out: list[dict] = []
    for url in [u for u in dict.fromkeys(urls or []) if isinstance(u, str) and u.startswith("https://")][:3]:
        body = fetch_post(url, client=web, max_chars=max_chars)
        if not body.get("error") and len(body["text"]) < 200:
            body["error"] = "본문이 너무 짧음(200자 미만) — 글이 지워졌거나 비공개"
        out.append(
            {
                "url": url,
                "site": site_name(body["url"]),
                "text": body["text"],
                "chars": body["chars"],
                **({"error": body["error"]} if body.get("error") else {}),
            }
        )
    return out


def reviews_search(
    name: str,
    region: str | None = None,
    limit: int = 5,
    per_query: int = 10,
    max_chars: int = 3500,
    today: date | None = None,
    urls: list[str] | None = None,
) -> dict:
    """후기 후보 — 검색 → 중복 제거 → 글 열기 → 필터. 요약은 하지 않는다 (Claude 가 본문을 읽고 쓴다).

    돌려주는 candidates 는 경험 신호가 있는 글·최근 글이 앞에 온다. 작성자(blogger)가 같은 글은 하나만.
    urls 를 주면(지금 해설에 실린 후기의 주소) 그 글을 다시 열어 existing 에 담고, candidates 에서는 뺀다.
    """
    limit = max(1, min(limit, 10))
    api = httpx.Client(timeout=20)
    web = httpx.Client(timeout=20, follow_redirects=True, headers={"User-Agent": UA})
    existing = reopen_posts(urls or [], client=web, max_chars=max_chars)
    seen_links: set[str] = {mobile_url(e["url"]) for e in existing}
    seen_bloggers: set[str] = set()
    pool: list[dict] = []
    queries = queries_for(name, region)
    for q in queries:
        for it in search_blog(q, display=per_query, client=api):
            key = mobile_url(it["link"])
            if not key or key in seen_links:
                continue
            seen_links.add(key)
            pool.append({**it, "query": q})

    # 열기 전에 걸러낼 수 있는 것(날짜·공식 사이트)은 먼저 — API 호출을 아낀다
    candidates: list[dict] = []
    excluded: list[dict] = []
    for it in pool:
        pre = classify(it, "", today)
        if pre["excluded_reason"]:
            excluded.append({"title": it["title"], "url": it["link"], "reason": pre["excluded_reason"]})
            continue
        if it["blogger"] and it["blogger"] in seen_bloggers:
            excluded.append({"title": it["title"], "url": it["link"], "reason": "같은 작성자의 다른 글"})
            continue
        body = fetch_post(it["link"], client=web, max_chars=max_chars)
        c = classify(it, body["text"], today)
        if body.get("error"):
            c["excluded_reason"] = f"글을 열지 못함 ({body['error']})"
        elif not c["excluded_reason"] and not relevant(name, it["title"], body["text"]):
            c["excluded_reason"] = "사업명이 제목·본문에 없음 (무관한 글)"
        if c["excluded_reason"]:
            excluded.append({"title": it["title"], "url": body["url"], "reason": c["excluded_reason"]})
            continue
        if it["blogger"]:
            seen_bloggers.add(it["blogger"])
        candidates.append(
            {
                "site": site_name(body["url"]),
                "title": it["title"],
                "url": body["url"],
                "date": c["date"],
                "experience": c["experience"],
                "query": it["query"],
                "text": body["text"],  # Claude 가 읽는 본문 (앞 max_chars 자)
                "chars": body["chars"],
            }
        )
        if len(candidates) >= limit * 2:  # 여유 있게 모아 정렬 뒤 자른다
            break
    candidates.sort(key=lambda c: (not c["experience"], c["date"]), reverse=False)
    candidates.sort(key=lambda c: (0 if c["experience"] else 1, -(int(c["date"].replace("-", "") or 0))))
    return {
        "name": name,
        "queries": queries,
        "searched": len(pool),
        "candidates": candidates[:limit],
        "existing": existing,
        "excluded": excluded[:20],
        "how_to_use": HOW_TO_USE,
    }
