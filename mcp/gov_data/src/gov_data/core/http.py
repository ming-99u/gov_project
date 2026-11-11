"""HTTP 호출 공통: 재시도·타임아웃·출처별 호출 수 집계. 인증키는 로그에 남기지 않는다."""

from __future__ import annotations

import re
import time
import xml.etree.ElementTree as ET
from collections import Counter

import httpx

CALLS: Counter = Counter()

# ── 출처별 하루 호출 한도 ─────────────────────────────────────────
# 공공데이터포털 개발계정 '신청 가능 트래픽' (2026-11-11 각 API 안내 페이지에서 확인). 목록·상세를 합친 값으로 본다
# (기능별로 따로 세는 API 도 있지만 마이페이지에서만 확인되므로 좁은 쪽으로 잡는다). None = 한도를 모름(막지 않는다).
DAILY_LIMIT: dict[str, int | None] = {
    "bokjiro_national": 100,  # data.go.kr/data/15090532 — 가장 빡빡하다. 상세조회 1건 = 1회
    "bokjiro_local": 1000,  # data.go.kr/data/15108347
    "gov24": 10000,  # data.go.kr/data/15113968 — 전체 목록 한 번 = 약 11회
    "kstartup": 10000,  # data.go.kr/data/15125364
    "youth": None,  # 온통청년 OpenAPI — 마이페이지에서 확인 필요
}
LIMIT_MARGIN = 0.9  # 한도의 90% 에서 멈춘다 (다른 곳에서 같은 키를 쓴 호출, 집계 오차 대비)
_used: dict[str, tuple[str, int]] = {}  # 출처 → (날짜, 오늘 호출 수)


def _today() -> str:
    return time.strftime("%Y-%m-%d", time.gmtime(time.time() + 9 * 3600))  # 한국 시간 기준 하루


def used_today(source: str) -> int:
    day, count = _used.get(source, ("", 0))
    return count if day == _today() else 0


def remaining(source: str) -> int | None:
    """오늘 더 부를 수 있는 횟수 (여유분을 뺀 값). 한도를 모르는 출처는 None."""
    limit = DAILY_LIMIT.get(source)
    return None if limit is None else max(0, int(limit * LIMIT_MARGIN) - used_today(source))


def usage_restore(saved: dict[str, tuple[str | None, int | None]]) -> None:
    """DB 에 적어 둔 오늘 호출 수를 불러온다 — 예약 작업이 하루에 여러 번 돌고, 앱을 다시 켜면 메모리 집계가 사라지기 때문."""
    for source, (day, count) in saved.items():
        if day == _today() and (count or 0) > used_today(source):
            _used[source] = (_today(), int(count or 0))


def usage_snapshot() -> dict[str, tuple[str, int]]:
    return {s: v for s, v in _used.items() if v[0] == _today()}


_client = httpx.Client(timeout=30, headers={"User-Agent": "gov-data-mcp/0.1"})


class ApiError(RuntimeError):
    pass


def _mask(text: str) -> str:
    return re.sub(r"(serviceKey|apiKeyNm|crtfcKey|authKey)=[^&\s]+", r"\1=***", text)


def get(source: str, url: str, params: dict, retries: int = 2) -> httpx.Response:
    last = None
    for attempt in range(retries + 1):
        try:
            left = remaining(source)
            if left is not None and left <= 0:
                raise ApiError(
                    f"HTTP 429: {source} 하루 호출 한도 보호 — 오늘 {used_today(source)}회 사용 (한도 {DAILY_LIMIT[source]}회). 내일 이어서"
                )
            CALLS[source] += 1
            _used[source] = (_today(), used_today(source) + 1)
            r = _client.get(url, params=params)
            if r.status_code >= 500:
                raise ApiError(f"HTTP {r.status_code}")
            if r.status_code >= 400:
                raise ApiError(f"HTTP {r.status_code}: {_mask(r.text[:200])}")
            return r
        except (httpx.HTTPError, ApiError) as e:  # noqa: PERF203
            last = e
            if isinstance(e, ApiError) and "HTTP 4" in str(e):
                break
            time.sleep(1.5 * (attempt + 1))
    raise ApiError(f"{source} 호출 실패: {_mask(str(last))}")


def xml_root(r: httpx.Response) -> ET.Element:
    try:
        root = ET.fromstring(r.content)
    except ET.ParseError as e:
        raise ApiError(f"XML 파싱 실패: {_mask(r.text[:200])}") from e
    code = root.findtext(".//resultCode") or root.findtext(".//returnReasonCode")
    if code not in (None, "0", "00"):
        msg = root.findtext(".//resultMessage") or root.findtext(".//returnAuthMsg") or ""
        raise ApiError(f"API 오류 {code}: {msg}")
    return root


def xml_items(root: ET.Element, tag: str) -> list[dict]:
    out = []
    for node in root.iter(tag):
        out.append(node_to_dict(node))
    return out


def node_to_dict(node: ET.Element) -> dict:
    d: dict = {}
    for child in node:
        if len(child):
            d.setdefault(child.tag, []).append(node_to_dict(child))
        else:
            d[child.tag] = (child.text or "").strip()
    return d
