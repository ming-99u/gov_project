"""HTTP 호출 공통: 재시도·타임아웃·출처별 호출 수 집계. 인증키는 로그에 남기지 않는다."""

from __future__ import annotations

import re
import time
import xml.etree.ElementTree as ET
from collections import Counter

import httpx

CALLS: Counter = Counter()
_client = httpx.Client(timeout=30, headers={"User-Agent": "gov-data-mcp/0.1"})


class ApiError(RuntimeError):
    pass


def _mask(text: str) -> str:
    return re.sub(r"(serviceKey|apiKeyNm|crtfcKey|authKey)=[^&\s]+", r"\1=***", text)


def get(source: str, url: str, params: dict, retries: int = 2) -> httpx.Response:
    last = None
    for attempt in range(retries + 1):
        try:
            CALLS[source] += 1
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
