# scripts/01_collect.py
import itertools
import os
import random
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from datetime import date, datetime

import click
import requests
from dotenv import load_dotenv

load_dotenv()

from lib import db
from scripts.collect_helpers import map_category, make_slug



def _parse_date(s: str) -> date | None:
    """YYYY-MM-DD 또는 YYYYMMDD 형식을 date로 변환. 실패 시 None."""
    s = s.strip()
    for fmt in ("%Y-%m-%d", "%Y%m%d"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _in_range(date_str: str, start: date | None, end: date | None) -> bool:
    """date_str 이 [start, end] 범위 내에 있으면 True. 날짜 파싱 실패 시 포함."""
    d = _parse_date(date_str)
    if d is None:
        return True
    if start and d < start:
        return False
    if end and d > end:
        return False
    return True


# ── 복지로 API ──────────────────────────────────────
def fetch_bokjiro(
    start_date: date | None = None, end_date: date | None = None
) -> Iterator[dict]:
    params = {
        "authKey":     os.environ["GOV_API_KEY"],
        "pageIndex":   "1",
        "pageSize":    "100",
        "srchKeyCode": "003",  # 임신·출산
    }
    try:
        res = requests.get(
            "https://www.bokjiro.go.kr/openapi/rest/welfareServices",
            params=params,
            timeout=15,
        )
        res.raise_for_status()
        items = res.json().get("welfareServiceList", {}).get("welfareService", [])
        for item in items:
            reg_date = item.get("crtnYmd", "")
            if not _in_range(reg_date, start_date, end_date):
                continue
            yield {
                "name":         item.get("svcNm", ""),
                "category":     map_category(item.get("lclasNm", "")),
                "target":       item.get("tgttNm", "홈페이지 확인"),
                "amount":       item.get("sprtCycNm", "홈페이지 확인"),
                "apply_method": item.get("aplyMthdNm", ""),
                "deadline":     item.get("aplyPrdCn", "홈페이지 확인"),
                "url":          item.get("svcUrl", ""),
                "source":       "bokjiro",
                "region":       "",
                "district":     "",
                "content_html": "",
                "registered_at": reg_date,
                "collected_at":  date.today().isoformat(),
            }
    except Exception as e:
        click.echo(f"복지로 API 오류 (스킵): {e}")


# ── 공공데이터포털 보육 API ──────────────────────────
def fetch_gov24(
    start_date: date | None = None, end_date: date | None = None
) -> Iterator[dict]:
    params = {
        "serviceKey": os.environ["GOV_API_KEY"],
        "pageNo":     "1",
        "numOfRows":  "100",
    }
    try:
        res = requests.get(
            "https://www.gov.kr/openapi/service/rest/childcareSupport/getList",
            params=params,
            timeout=15,
        )
        res.raise_for_status()
        root = ET.fromstring(res.text)

        def text(el, tag: str) -> str:
            node = el.find(tag)
            return node.text.strip() if node is not None and node.text else ""

        for item in root.findall(".//item"):
            reg_date = text(item, "crtnYmd") or text(item, "beginDt") or ""
            if not _in_range(reg_date, start_date, end_date):
                continue
            yield {
                "name":         text(item, "svcNm") or text(item, "title"),
                "category":     "육아",
                "target":       text(item, "tgttNm") or "확인 필요",
                "amount":       text(item, "sprtCont") or "홈페이지 확인",
                "apply_method": text(item, "aplyMthd"),
                "deadline":     text(item, "endDt") or text(item, "aplyPrd") or "홈페이지 확인",
                "url":          text(item, "detailUrl"),
                "source":       "gov24",
                "region":       "",
                "district":     "",
                "content_html": "",
                "registered_at": reg_date,
                "collected_at":  date.today().isoformat(),
            }
    except Exception as e:
        click.echo(f"Gov24 API 오류 (스킵): {e}")


# ── 아이사랑 육아포털 (Playwright) ───────────────────
def _parse_childcare_detail(raw: str) -> dict:
    """모달 본문 텍스트에서 지원대상·지원금액·신청방법·마감일 추출"""

    def extract(pattern: str, default: str = "홈페이지 확인") -> str:
        m = re.search(pattern, raw, re.S)
        if not m:
            return default
        val = re.split(r"\n\s*\d+\.", m.group(1))[0]
        return val.strip()[:500]

    return {
        "target":       extract(r"지원\s*대상[:\s]+(.+?)(?=\n\s*\d+\.|\Z)"),
        "amount":       extract(r"지원\s*(?:금액|내용|혜택)[:\s]+(.+?)(?=\n\s*\d+\.|\Z)"),
        "apply_method": extract(r"신청\s*방법[:\s]+(.+?)(?=\n\s*\d+\.|\Z)", "온라인/방문 신청"),
        "deadline":     extract(r"(?:신청|지원)\s*기간[:\s]+(.+?)(?=\n\s*\d+\.|\Z)", "상시"),
    }


def fetch_childcare(
    start_date: date | None = None, end_date: date | None = None, limit: int = 0
) -> Iterator[dict]:
    """
    임신육아종합포털 아이사랑 출산지원금 게시판 수집.
    Phase 1: 전체 페이지 순회 → row_data 메타데이터 수집 (날짜 범위 필터)
    Phase 2: jsView() 직접 호출 → 상세 수집 후 즉시 yield
    """
    from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

    BASE_URL = "https://www.childcare.go.kr"
    LIST_URL = f"{BASE_URL}/?menuno=279"

    DETAIL_SELECTORS = [
        ".board_detail",
        ".popup_wrap .con",
        ".layer_popup .view_con",
        "#popupContents",
        ".board_popup .content",
        ".view_layer .body",
        ".brd_popup",
        ".popup_body",
        "[role='dialog'] .content",
    ]

    def wait_for_detail(page) -> tuple[str, str] | None:
        for sel in DETAIL_SELECTORS:
            try:
                page.wait_for_selector(sel, state="visible", timeout=7000)
                el = page.query_selector(sel)
                if el:
                    return el.inner_text(), el.inner_html()
            except PWTimeout:
                continue
        try:
            page.wait_for_timeout(3000)
            candidates = page.query_selector_all("div[style*='display: block'], .on, .active")
            pairs = [(el.inner_text(), el.inner_html()) for el in candidates if len(el.inner_text()) > 200]
            if pairs:
                return max(pairs, key=lambda p: len(p[0]))
        except Exception:
            pass
        return None

    def collect_page_rows(page) -> tuple[list[dict], bool]:
        raw_rows = page.evaluate("""
            () => {
                const rows = document.querySelectorAll('table tbody tr');
                return Array.from(rows).map(row => {
                    const link = row.querySelector('a[onclick*="jsView"]');
                    if (!link) return null;
                    const cells = row.querySelectorAll('td');
                    return {
                        onclick: link.getAttribute('onclick') || '',
                        title: link.innerText.trim(),
                        reg_date: cells.length ? cells[cells.length - 1].innerText.trim() : ''
                    };
                }).filter(r => r !== null);
            }
        """)
        result = []
        stop = False
        for raw in raw_rows:
            m = re.search(r"jsView\('(\d+)',\s*'([^']+)'", raw["onclick"])
            if not m:
                continue
            reg_date = raw["reg_date"]

            if start_date or end_date:
                d = _parse_date(reg_date)
                if d:
                    if end_date and d > end_date:
                        continue
                    if start_date and d < start_date:
                        stop = True
                        break

            result.append({
                "title":    raw["title"],
                "bbs_cd":   m.group(1),
                "seq":      m.group(2),
                "reg_date": reg_date,
            })
        return result, stop

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, args=["--disable-blink-features=AutomationControlled"])
        ctx = browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
            locale="ko-KR",
            ignore_https_errors=True,
            extra_http_headers={"Accept-Language": "ko-KR,ko;q=0.9"},
        )
        page = ctx.new_page()

        # ── Phase 1: 전체 페이지 순회 → row_data 수집 ──────────────
        click.echo("  아이사랑 포털 접속 중...")
        try:
            page.goto(LIST_URL, wait_until="networkidle", timeout=30000)
        except Exception:
            page.goto(LIST_URL, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(3000)
        page.wait_for_timeout(2000)
        try:
            page.wait_for_selector("table tbody tr", state="attached", timeout=15000)
        except Exception:
            pass

        all_row_data: list[dict] = []
        pg = 1
        while True:
            page_rows, stop = collect_page_rows(page)
            all_row_data.extend(page_rows)
            click.echo(f"  [Phase1] 페이지 {pg}: {len(page_rows)}건 (누적 {len(all_row_data)}건)")
            if stop:
                break
            if limit and len(all_row_data) >= limit:
                all_row_data = all_row_data[:limit]
                break
            next_pg = pg + 1
            try:
                nxt_btn = page.query_selector(f"a[onclick*='jsListReq({next_pg})']")
                if not nxt_btn:
                    nxt_btn = page.query_selector("a.next, a[title='다음 페이지로']")
            except Exception:
                nxt_btn = None
            if not nxt_btn:
                break
            try:
                page.evaluate(f"jsListReq({next_pg})")
            except Exception:
                nxt_btn.click(timeout=10000, no_wait_after=True)
            try:
                page.wait_for_selector("table tbody tr", state="attached", timeout=15000)
            except Exception:
                pass
            page.wait_for_timeout(random.uniform(1500, 2000))
            pg = next_pg

        click.echo(f"  [Phase1] 완료: 총 {len(all_row_data)}건 대상")
        browser.close()

    # ── Phase 2: requests POST로 상세 수집 ──────────────────────
    from bs4 import BeautifulSoup
    import urllib3
    urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

    _session = requests.Session()
    _hdrs = {
        "User-Agent": (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/124.0.0.0 Safari/537.36"
        ),
        "Accept-Language": "ko-KR,ko;q=0.9",
        "Referer": LIST_URL,
    }
    try:
        _session.get(LIST_URL, headers=_hdrs, timeout=15, verify=False)
    except Exception:
        pass

    for i, rd in enumerate(all_row_data):
        title = rd["title"]
        detail_text = ""
        detail_html = ""
        try:
            resp = _session.post(
                LIST_URL,
                data={
                    "seq": rd["seq"],
                    "bbsCd": rd["bbs_cd"],
                    "pageType": "VIEW",
                    "showSummaryYn": "N",
                    "q_currPage": "1",
                    "q_searchKey": "",
                    "q_searchVal": "",
                },
                headers=_hdrs,
                timeout=15,
                verify=False,
            )
            soup = BeautifulSoup(resp.text, "html.parser")
            el = soup.select_one(".board_detail") or soup.select_one("#contents")
            if el and len(el.get_text(strip=True)) > 50:
                detail_text = el.get_text(separator="\n", strip=True)
                detail_html = str(el)
                click.echo(f"    [상세] {title[:40]} ({len(detail_text)}자)")
            else:
                click.echo(f"    ⚠ 상세 미탐지: {title}")
        except Exception as e:
            click.echo(f"    ⚠ 오류 ({title}): {e}")

        parsed = _parse_childcare_detail(detail_text) if detail_text else {}
        region = re.match(r"^(.+?)\s+출산지원금", title)
        region_parts = region.group(1).split() if region else []

        yield {
            "name":         title,
            "category":     "출산",
            "target":       parsed.get("target", "홈페이지 확인"),
            "amount":       parsed.get("amount", "홈페이지 확인"),
            "apply_method": parsed.get("apply_method", "온라인/방문 신청"),
            "deadline":     parsed.get("deadline", "상시"),
            "url":          LIST_URL,
            "source":       "childcare",
            "region":       region_parts[0] if region_parts else "",
            "district":     region_parts[1] if len(region_parts) > 1 else "",
            "content_html":  detail_html,
            "registered_at": rd["reg_date"],
            "collected_at":  date.today().isoformat(),
        }

        if i < len(all_row_data) - 1:
            delay = random.uniform(2, 4)
            click.echo(f"    ⏱ {delay:.1f}초 대기...")
            time.sleep(delay)

    click.echo(f"  아이사랑 수집 완료")


# ── K-Startup 창업지원사업 ──────────────────────────────
#
# 수집 전략: 공공데이터포털 공식 API 우선 시도 → 실패 시 Playwright 스크래핑 폴백
#
# [공식 API]
#   base : apis.data.go.kr/B552735/kisedKstartupService01
#   key  : GOV_API_KEY (data.go.kr 발급 키, 동일 키로 접근 가능)
#   ref  : https://www.data.go.kr/data/15125364/openapi.do
#
# [Playwright 폴백]
#   목록: /web/contents/bizpbanc-ongoing.do?page={N}
#   상세: /web/contents/bizpbanc-ongoing.do?schM=view&pbancSn={SN}

_KSTARTUP_API_BASE = "https://apis.data.go.kr/B552735/kisedKstartupService01"
_KSTARTUP_LIST_BASE = "https://www.k-startup.go.kr/web/contents/bizpbanc-ongoing.do"

# 공식 API 응답 필드 → DB 컬럼 매핑
# (실제 필드명은 data.go.kr 명세 기준; XML camelCase 양쪽 시도)
_API_FIELD_MAP = {
    "target":       ["trgetGrpCn", "trget_grp_cn", "신청대상", "aplctTrgetCn"],
    "amount":       ["sprtScaleCn", "sprt_scale_cn", "sprtCn", "지원규모", "지원금액"],
    "apply_method": ["aplctMthdCn", "aplct_mthd_cn", "신청방법", "접수방법"],
    "deadline":     ["rcritPeriodCn", "rcrit_period_cn", "pbancEndDt", "접수기간", "모집기간"],
    "name":         ["pbancNm", "pbanc_nm", "bizNm", "사업명"],
    "pbancSn":      ["pbancSn", "pbanc_sn"],
    "registered_at": ["pbancBgngDt", "pbanc_bgng_dt", "crtnDt", "등록일"],
    "region":       ["jrsdInsttNm", "jrsd_instt_nm", "지역", "시행지역"],
}


def _api_get(data: dict, field: str, default: str = "홈페이지 확인") -> str:
    """API 응답 dict에서 필드 추출 (여러 키 이름 시도)"""
    for key in _API_FIELD_MAP.get(field, [field]):
        val = data.get(key, "")
        if isinstance(val, str) and val.strip():
            return val.strip()[:500]
    return default


def _flex_get(data: dict, *search_keys: str, default: str = "홈페이지 확인") -> str:
    """키-값 dict에서 유연한 부분 매칭으로 값 추출 (공백 무시, 포함 관계)"""
    for sk in search_keys:
        # 정확 일치
        if sk in data and data[sk].strip():
            return data[sk].strip()[:500]
        # 부분 일치 (공백 제거 후 비교)
        sk_norm = sk.replace(" ", "")
        for actual_key, val in data.items():
            if actual_key.startswith("_") or not val:
                continue
            if sk_norm in actual_key.replace(" ", "") or actual_key.replace(" ", "") in sk_norm:
                if val.strip():
                    return val.strip()[:500]
    return default


def _extract_kstartup_fields(data: dict) -> dict:
    """파싱된 키-값 dict → DB 컬럼 dict 변환"""
    period     = _flex_get(data, "접수기간", "신청기간", "모집기간", "공고기간", "지원기간")
    region_raw = _flex_get(data, "지역", "주요지역", "시행지역", "사업지역", default="")
    sido       = region_raw.split()[0] if region_raw.strip() else ""
    return {
        "target":       _flex_get(data, "신청대상", "모집대상", "지원대상", "대상", "참여대상"),
        "amount":       _flex_get(data, "지원규모", "지원금액", "지원내용", "지원사항", "지원금"),
        "apply_method": _flex_get(data, "신청방법", "접수방법", "참여방법", "신청절차",
                                  default="온라인 신청"),
        "deadline":     period if period != "홈페이지 확인" else _flex_get(data, "마감일", "접수마감"),
        "region":       sido,
    }


def _fetch_kstartup_via_api(
    start_date: date | None, end_date: date | None
) -> list[dict] | None:
    """
    공식 API로 K-Startup 공고 목록 수집.
    성공 시 레코드 리스트 반환, 실패 시 None 반환 (→ Playwright 폴백).
    """
    endpoints = [
        f"{_KSTARTUP_API_BASE}/getAnnouncementInformation",
        f"{_KSTARTUP_API_BASE}/getAnnouncementInformation01",
        f"{_KSTARTUP_API_BASE}/getBusinessInformation",
    ]
    for endpoint in endpoints:
        try:
            params: dict = {
                "serviceKey": os.environ["GOV_API_KEY"],
                "pageNo":     "1",
                "numOfRows":  "100",
                "type":       "json",
            }
            res = requests.get(endpoint, params=params, timeout=15)
            if res.status_code != 200:
                continue

            # JSON 파싱 시도
            try:
                body = res.json()
            except Exception:
                # XML 폴백
                try:
                    root  = ET.fromstring(res.text)
                    items = root.findall(".//item")
                    if not items:
                        continue
                    records = []
                    for item in items:
                        d = {child.tag: (child.text or "").strip() for child in item}
                        records.append(d)
                    click.echo(f"  [API] {endpoint.split('/')[-1]} XML 응답: {len(records)}건")
                    return _build_api_records(records, start_date, end_date)
                except Exception:
                    continue

            # JSON 구조 탐색
            items = (
                body.get("response", {}).get("body", {}).get("items", {}).get("item", [])
                or body.get("items", [])
                or body.get("data", [])
                or (body if isinstance(body, list) else [])
            )
            if not items:
                continue
            if isinstance(items, dict):
                items = [items]

            click.echo(f"  [API] {endpoint.split('/')[-1]} JSON 응답: {len(items)}건")
            return _build_api_records(items, start_date, end_date)

        except Exception as e:
            click.echo(f"  [API] {endpoint.split('/')[-1]} 실패: {e}")
            continue

    return None


def _build_api_records(
    items: list[dict], start_date: date | None, end_date: date | None
) -> list[dict]:
    """API 응답 항목 → Airtable 레코드 변환 + 날짜 필터"""
    records = []
    for item in items:
        reg_date = _api_get(item, "registered_at", default="")
        if not _in_range(reg_date, start_date, end_date):
            continue

        pbanc_sn = _api_get(item, "pbancSn", default="")
        detail_url = (
            f"{_KSTARTUP_LIST_BASE}?schM=view&pbancSn={pbanc_sn}"
            if pbanc_sn else _KSTARTUP_LIST_BASE
        )
        category_raw = item.get("bizTpcd", "") or item.get("bizTpNm", "") or item.get("사업유형", "")
        region_raw   = _api_get(item, "region", default="")
        sido         = region_raw.split()[0] if region_raw.strip() else ""

        records.append({
            "name":         _api_get(item, "name"),
            "category":     map_category(category_raw + " 창업"),
            "target":       _api_get(item, "target"),
            "amount":       _api_get(item, "amount"),
            "apply_method": _api_get(item, "apply_method"),
            "deadline":     _api_get(item, "deadline"),
            "url":          detail_url,
            "source":       "kstartup",
            "region":       sido,
            "district":     "",
            "content_html": item.get("bizOverviewCn", "") or item.get("사업개요", ""),
            "registered_at": reg_date,
            "collected_at":  date.today().isoformat(),
        })
    return records


def fetch_kstartup(
    start_date: date | None = None, end_date: date | None = None
) -> Iterator[dict]:
    """
    K-Startup 창업지원포털 공고 수집.
    1차: 공공데이터포털 공식 API (구조화된 데이터, 빠름)
    2차: Playwright 스크래핑 폴백 (API 실패/미지원 시)
    """
    # ── 1차: 공식 API ──────────────────────────────────
    click.echo("  K-Startup: 공식 API 시도 중...")
    api_records = _fetch_kstartup_via_api(start_date, end_date)
    if api_records is not None:
        click.echo(f"  K-Startup: API로 {len(api_records)}건 수집 완료")
        yield from api_records
        return

    # ── 2차: Playwright 폴백 ───────────────────────────
    click.echo("  K-Startup: API 실패, Playwright 폴백 시작...")
    yield from _fetch_kstartup_playwright(start_date, end_date)


def _fetch_kstartup_playwright(
    start_date: date | None = None, end_date: date | None = None
) -> Iterator[dict]:
    """Playwright로 K-Startup 목록+상세 스크래핑 (API 폴백용)"""
    from playwright.sync_api import sync_playwright, TimeoutError as PWTimeout

    LIST_BASE = _KSTARTUP_LIST_BASE

    def _goto(page, url: str) -> None:
        """networkidle 실패 시 domcontentloaded + 추가 대기로 재시도"""
        try:
            page.goto(url, wait_until="networkidle", timeout=30000)
        except PWTimeout:
            page.goto(url, wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(3000)

    def _collect_page_rows(page) -> tuple[list[dict], bool]:
        """현재 목록 페이지 카드 파싱. stop=True 이면 날짜 하한선 초과."""
        # 카드 컨테이너: 여러 셀렉터 시도
        cards = []
        for sel in [
            ".board_list-wrap li.notice",
            ".board_list-wrap li",
            ".board_list li",
            "ul.notice_list li",
        ]:
            cards = page.query_selector_all(sel)
            if cards:
                break
        if not cards:
            click.echo("    ⚠ 카드 컨테이너 미발견")
            return [], False

        result, stop = [], False
        for card in cards:
            # ── pbancSn 추출: onclick 또는 href ──
            link = (
                card.query_selector("a[onclick*='go_view']")
                or card.query_selector("a[href*='pbancSn']")
                or card.query_selector("a[href*='go_view']")
                or card.query_selector("a[href*='view']")
                or card.query_selector("a")
            )
            if not link:
                continue
            href    = link.get_attribute("href") or ""
            onclick = link.get_attribute("onclick") or ""
            combined = href + " " + onclick
            m = (
                re.search(r"pbancSn[=\(]['\"]?(\d+)", combined)
                or re.search(r"go_view[_]?\(?['\"]?(\d+)", combined)
                or re.search(r"\((\d{4,})\)", onclick)
                or re.search(r"pbancSn=(\d+)", href)
            )
            if not m:
                continue
            pbanc_sn = m.group(1)

            # ── 텍스트 span 목록 ──
            spans = card.query_selector_all("span.list")
            texts = [s.inner_text().strip() for s in spans]
            title    = texts[0] if texts else link.inner_text().strip()
            agency   = texts[1] if len(texts) > 1 else ""
            reg_raw  = texts[2] if len(texts) > 2 else ""   # "등록일자 YYYY-MM-DD"
            end_raw  = texts[4] if len(texts) > 4 else ""   # "마감일자 YYYY-MM-DD"

            reg_date     = re.sub(r"등록일자\s*", "", reg_raw).strip()
            end_date_str = re.sub(r"마감일자\s*", "", end_raw).strip()

            # ── 날짜 범위 필터 ──
            if start_date or end_date:
                d = _parse_date(reg_date)
                if d:
                    if end_date and d > end_date:
                        continue
                    if start_date and d < start_date:
                        stop = True
                        break

            cat_el   = (
                card.query_selector("span.flag.type01")
                or card.query_selector("span.flag")
                or card.query_selector(".category")
            )
            category = cat_el.inner_text().strip() if cat_el else ""

            result.append({
                "pbanc_sn": pbanc_sn,
                "title":    title,
                "agency":   agency,
                "category": category,
                "reg_date": reg_date,
                "end_date": end_date_str,
            })
        return result, stop

    def _parse_detail_page(page) -> dict:
        """
        상세 페이지에서 키-값 dict와 본문 HTML 추출.
        한국 정부 사이트 4가지 패턴을 순서대로 시도.
        """
        data: dict[str, str] = {}

        # 패턴 1: th/td 테이블 (가장 일반적)
        for row in page.query_selector_all("table tr"):
            ths = row.query_selector_all("th")
            tds = row.query_selector_all("td")
            for th, td in zip(ths, tds):
                key = th.inner_text().strip()
                val = td.inner_text().strip()
                if key and val and len(key) < 30:
                    data[key] = val

        # 패턴 2: dl/dt/dd
        if len(data) < 2:
            for dt in page.query_selector_all("dl dt"):
                dd_text = page.evaluate(
                    "el => el.nextElementSibling ? el.nextElementSibling.innerText.trim() : ''",
                    dt,
                )
                key = dt.inner_text().strip()
                if key and dd_text:
                    data[key] = dd_text

        # 패턴 3: .table_inner p.tit + p.txt (기존 코드)
        if len(data) < 2:
            for ti in page.query_selector_all(".table_inner"):
                tit = ti.query_selector("p.tit")
                txt = ti.query_selector("p.txt")
                if tit and txt:
                    key = tit.inner_text().strip()
                    val = txt.inner_text().strip()
                    if key:
                        data[key] = val

        # 패턴 4: li 안의 strong/span 조합
        if len(data) < 2:
            for li in page.query_selector_all("li"):
                label = li.query_selector("strong, b, .tit, .label")
                value = li.query_selector("span, p, .txt, .value")
                if label and value:
                    key = label.inner_text().strip()
                    val = value.inner_text().strip()
                    if key and val and len(key) < 30:
                        data[key] = val

        if data:
            click.echo(f"    [상세] 키 추출: {list(data.keys())[:6]}")
        else:
            click.echo("    ⚠ [상세] 키-값 미추출 — 모든 패턴 실패")

        # ── 본문 HTML: 여러 컨테이너 후보 시도 ──
        for sel in [
            "#contentViewHtml",
            ".view_content",
            ".board_view .content",
            ".biz_cont",
            ".detail_cont",
            ".cont_area",
            ".editor_area",
            "#viewContent",
            ".ck-content",
            ".view_area",
            ".board_detail",
        ]:
            el = page.query_selector(sel)
            if el:
                html = el.inner_html()
                if html.strip():
                    data["_html"] = html
                    break
        if "_html" not in data:
            data["_html"] = ""

        return data

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        ctx = browser.new_context(
            user_agent=(
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                "AppleWebKit/605.1.15 (KHTML, like Gecko) "
                "Version/17.0 Safari/605.1.15"
            ),
            locale="ko-KR",
            ignore_https_errors=True,
        )
        page = ctx.new_page()

        # ── Phase 1: 목록 페이지 순회 ─────────────────────
        click.echo("  K-Startup 포털 접속 중...")
        all_rows: list[dict] = []
        pg = 1
        while True:
            try:
                _goto(page, f"{LIST_BASE}?page={pg}")
                page.wait_for_timeout(1500)
            except PWTimeout:
                click.echo(f"  ⚠ 페이지 {pg} 타임아웃, 중단")
                break

            rows, stop = _collect_page_rows(page)
            all_rows.extend(rows)
            click.echo(f"  [Phase1] 페이지 {pg}: {len(rows)}건 (누적 {len(all_rows)}건)")

            if stop or not rows:
                break

            # 다음 페이지 버튼: 여러 패턴 시도
            next_btn = (
                page.query_selector("a[onclick*='fn_egov_link_page']:text('다음페이지')")
                or page.query_selector("a.btn_next")
                or page.query_selector("a[title='다음페이지']")
                or page.query_selector(f"a[onclick='fn_egov_link_page({pg + 1}); return false;']")
            )
            if not next_btn:
                break
            pg += 1

        click.echo(f"  [Phase1] 완료: 총 {len(all_rows)}건 대상")

        # ── Phase 2: 상세 페이지 수집 ──────────────────────
        for i, rd in enumerate(all_rows):
            detail_url  = f"{LIST_BASE}?schM=view&pbancSn={rd['pbanc_sn']}"
            detail_data: dict = {}
            try:
                _goto(page, detail_url)
                page.wait_for_timeout(1500)
                detail_data = _parse_detail_page(page)
            except Exception as e:
                click.echo(f"    ⚠ 상세 오류 ({rd['title'][:30]}): {e}")

            parsed = _extract_kstartup_fields(detail_data)

            yield {
                "name":         rd["title"],
                "category":     map_category(rd["category"] + " 창업"),
                "target":       parsed["target"],
                "amount":       parsed["amount"],
                "apply_method": parsed["apply_method"],
                "deadline":     parsed["deadline"],
                "url":          detail_url,
                "source":       "kstartup",
                "region":       parsed["region"],
                "district":     "",
                "content_html": detail_data.get("_html", ""),
                "registered_at": rd["reg_date"],
                "collected_at":  date.today().isoformat(),
            }

            if i < len(all_rows) - 1:
                delay = random.uniform(3, 6)
                click.echo(f"    ⏱ {delay:.1f}초 대기...")
                time.sleep(delay)

        browser.close()
    click.echo("  K-Startup 수집 완료")


# ── 메인 ─────────────────────────────────────────────
@click.command()
@click.option("--bokjiro",    is_flag=True, help="복지로 수집")
@click.option("--gov24",      is_flag=True, help="Gov24 수집")
@click.option("--childcare",  is_flag=True, help="아이사랑 포털 수집")
@click.option("--kstartup",   is_flag=True, help="K-Startup 창업지원사업 수집")
@click.option("--start_date", default=None, metavar="YYYY-MM-DD", help="수집 시작일 (기본: 오늘)")
@click.option("--end_date",   default=None, metavar="YYYY-MM-DD", help="수집 종료일 (기본: 오늘)")
@click.option("--generate",   is_flag=True, help="수집 완료 후 블로그 포스트 자동 생성")
@click.option("--limit",      default=0, type=int, metavar="N", help="최대 수집 건수 (기본: 무제한)")
@click.option("--refill",     is_flag=True, help="기존 레코드도 덮어쓰기 (업데이트)")
def main(bokjiro, gov24, childcare, kstartup, start_date, end_date, generate, limit, refill):
    run_all       = not (bokjiro or gov24 or childcare or kstartup)
    run_bokjiro   = run_all or bokjiro
    run_gov24     = run_all or gov24
    run_childcare = run_all or childcare
    run_kstartup  = run_all or kstartup

    today = date.today()
    sd    = _parse_date(start_date) if start_date else today
    ed    = _parse_date(end_date)   if end_date   else today

    click.echo(f"=== 01_collect 시작 ({sd} ~ {ed}) ===")
    click.echo(f"소스: {'복지로 ' if run_bokjiro else ''}{'Gov24 ' if run_gov24 else ''}{'아이사랑 ' if run_childcare else ''}{'K-Startup' if run_kstartup else ''}")

    # 기존 레코드 로드 (refill이면 id 포함, 아니면 이름만)
    if refill:
        existing_map: dict[str, str] = db.exists_map("programs", "name")
        existing: set[str] = set(existing_map.keys())
    else:
        existing_map = {}
        existing = db.exists_set("programs", "name")
    saved_count = 0
    updated_count = 0

    sources = itertools.chain(
        fetch_bokjiro(sd, ed)   if run_bokjiro   else iter([]),
        fetch_gov24(sd, ed)     if run_gov24     else iter([]),
        fetch_childcare(sd, ed, limit) if run_childcare else iter([]),
        fetch_kstartup(sd, ed)  if run_kstartup  else iter([]),
    )

    for record in sources:
        name = record.get("name", "")
        if not name:
            continue
        if limit and (saved_count + updated_count) >= limit:
            click.echo(f"  한도({limit}건) 도달, 수집 중단")
            break

        record = {**record, "slug": make_slug(name), "status": "draft"}

        if refill and name in existing_map:
            try:
                db.update("programs", existing_map[name], {**record, "embedding": None})
                updated_count += 1
                click.echo(f"  [업데이트] {name}")
            except Exception as e:
                click.echo(f"  ⚠ 업데이트 실패 ({name}): {e}")
        elif name not in existing:
            try:
                db.insert_many("programs", [record])
                existing.add(name)
                saved_count += 1
                click.echo(f"  [{saved_count}] 저장: {name}")
            except Exception as e:
                click.echo(f"  ⚠ 저장 실패 ({name}): {e}")

    parts = []
    if saved_count:
        parts.append(f"{saved_count}건 저장")
    if updated_count:
        parts.append(f"{updated_count}건 업데이트")
    click.echo(f"=== 01_collect 완료: {', '.join(parts) or '0건'} ===")

    if generate:
        click.echo("\n=== 02_generate 시작 ===")
        subprocess.run([sys.executable, "-m", "scripts.02_generate"], check=True)


if __name__ == "__main__":
    main()
