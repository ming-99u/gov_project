"""Collect five official Korean support-program feeds into Supabase.

Dry-run is the default. Pass --save only after reviewing the preview.
"""

from __future__ import annotations

import hashlib
import html
import json
import os
import re
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import urljoin

import click
import requests
from dotenv import load_dotenv

from lib import db
from scripts.collect_helpers import map_category

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")
load_dotenv(PROJECT_ROOT / "pipeline" / ".env", override=True)

SOURCES = ("bokjiro", "gov24", "youth", "bizinfo", "kstartup")
DEFAULT_ENDPOINTS = {
    "bokjiro": "https://www.bokjiro.go.kr/openapi/rest/welfareServices",
    "gov24": "https://api.odcloud.kr/api/gov24/v3/serviceList",
    "youth": "https://www.youthcenter.go.kr/opi/youthPlcyList.do",
    "bizinfo": "https://www.bizinfo.go.kr/uss/rss/bizinfoApi.do",
    "kstartup": "https://apis.data.go.kr/B552735/kisedKstartupService01/getAnnouncementInformation",
}
SOURCE_HOME = {
    "bokjiro": "https://www.bokjiro.go.kr/",
    "gov24": "https://www.gov.kr/portal/rcvfvrSvc/main/nonLogin",
    "youth": "https://www.youthcenter.go.kr/",
    "bizinfo": "https://www.bizinfo.go.kr/",
    "kstartup": "https://www.k-startup.go.kr/web/contents/bizpbanc-ongoing.do",
}

ALIASES = {
    "source_id": ("servId", "서비스ID", "svcId", "plcyNo", "bizPbancSn", "pbancSn", "pblancId", "seq"),
    "name": ("servNm", "서비스명", "svcNm", "plcyNm", "bizPbancNm", "pbancNm", "pblancNm", "title"),
    "summary": ("servDgst", "서비스목적요약", "svcPpo", "plcyExplnCn", "bizPbancCn", "bizOverviewCn", "bsnsSumryCn", "description"),
    "provider_name": ("jurMnofNm", "소관기관명", "소관기관", "sprvsnInstCdNm", "jrsdInsttNm", "excInsttNm", "institution"),
    "managing_agency": ("jurOrgNm", "부서명", "수행기관", "operInstCdNm", "prjctInsttNm", "excInsttNm"),
    "target": ("tgtrDtlCn", "지원대상", "sprtTrgtCn", "plcySprtTrgtCn", "trgetGrpCn", "aplctTrgetCn", "reqstTrgetCn"),
    "criteria": ("slctCritCn", "선정기준", "지원요건", "addAplyQlfcCndCn", "qualification"),
    "amount": ("alwServCn", "지원내용", "서비스내용", "sprtCn", "plcySprtCn", "sprtScaleCn", "supportContent"),
    "apply_method": ("aplyMtdCn", "신청방법", "신청절차", "aplyMthdCn", "aplctMthdCn", "reqstMthPapersCn"),
    "deadline": ("aplyPrdCn", "신청기한", "신청기간", "bizPbancEndYmd", "pbancEndDt", "rcritPeriodCn", "reqstEndDe"),
    "application_start": ("신청시작일", "bizPbancBgngYmd", "pbancBgngDt", "reqstBeginDe", "aplyBgngYmd"),
    "application_end": ("신청종료일", "bizPbancEndYmd", "pbancEndDt", "reqstEndDe", "aplyEndYmd"),
    "url": ("servDtlLink", "서비스상세URL", "상세조회URL", "온라인신청사이트URL", "plcyUrl", "bizPbancUrl", "detailUrl", "pblancUrl"),
    "contact": ("rprsCtadr", "전화문의", "문의처", "plcyInq", "refrncNm", "contact"),
    "region": ("ctpvNm", "시도명", "지역", "polyBizSecd", "jrsdInsttNm", "region"),
    "district": ("sggNm", "시군구명", "district"),
    "registered_at": ("lastModYmd", "등록일", "등록일자", "frstRegDt", "pbancBgngDt", "creatPnttm"),
    "source_updated_at": ("lastModYmd", "수정일", "수정일자", "lastChgDt", "mdfcnDt"),
    "benefit_type": ("서비스분야", "지원유형", "plcyTypNm", "bizTpcd", "pldirSportRealmLclasCodeNm"),
}


def _text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return html.unescape(re.sub(r"<[^>]+>", " ", str(value))).strip()


def _pick(item: dict, field: str) -> str:
    for key in ALIASES[field]:
        value = _text(item.get(key))
        if value:
            return re.sub(r"\s+", " ", value).strip()
    return ""


def _iso_date(value: str) -> str | None:
    match = re.search(r"(20\d{2})[-./년]?\s*(\d{1,2})[-./월]?\s*(\d{1,2})", value)
    if not match:
        return None
    try:
        return date(*map(int, match.groups())).isoformat()
    except ValueError:
        return None


def _period(value: str) -> tuple[str | None, str | None]:
    dates = re.findall(r"20\d{2}[-./년]?\s*\d{1,2}[-./월]?\s*\d{1,2}", value)
    parsed = [_iso_date(v) for v in dates]
    return (parsed[0] if parsed else None, parsed[1] if len(parsed) > 1 else None)


def _region(value: str) -> tuple[str, str]:
    aliases = {
        "서울특별시": "서울", "부산광역시": "부산", "대구광역시": "대구",
        "인천광역시": "인천", "광주광역시": "광주", "대전광역시": "대전",
        "울산광역시": "울산", "세종특별자치시": "세종", "경기도": "경기",
        "강원특별자치도": "강원", "강원도": "강원", "충청북도": "충북",
        "충청남도": "충남", "전북특별자치도": "전북", "전라북도": "전북",
        "전라남도": "전남", "경상북도": "경북", "경상남도": "경남",
        "제주특별자치도": "제주도",
    }
    if not value or "전국" in value or "중앙" in value:
        return "전국", ""
    normalized = value
    for full, short in aliases.items():
        normalized = normalized.replace(full, short)
    parts = normalized.split()
    return (parts[0] if parts else "", parts[1] if len(parts) > 1 else "")


def record_key(record: dict) -> str:
    identity = record.get("source_id") or record.get("url") or record.get("name", "")
    return f"{record.get('source', '')}:{identity}"


def _slug(name: str, key: str) -> str:
    stem = re.sub(r"[^가-힣a-zA-Z0-9\s-]", "", name)
    stem = re.sub(r"[\s-]+", "-", stem.strip()).lower()[:48] or "program"
    return f"{stem}-{hashlib.sha1(key.encode()).hexdigest()[:10]}"


def normalize_item(source: str, item: dict) -> dict:
    name = _pick(item, "name")
    source_id = _pick(item, "source_id")
    url = _pick(item, "url") or SOURCE_HOME[source]
    if url.startswith("/"):
        url = urljoin(SOURCE_HOME[source], url)
    if not source_id:
        source_id = hashlib.sha1(f"{url}|{name}".encode()).hexdigest()

    deadline = _pick(item, "deadline")
    start = _iso_date(_pick(item, "application_start"))
    end = _iso_date(_pick(item, "application_end"))
    period_start, period_end = _period(deadline)
    region_basis = _pick(item, "region")
    if not region_basis:
        region_basis = _pick(item, "provider_name")
    region, district = _region(region_basis)
    target = _pick(item, "target") or "공식 사이트에서 확인"
    criteria = _pick(item, "criteria")
    summary = _pick(item, "summary")
    category_basis = " ".join((name, target, summary, _pick(item, "benefit_type")))
    key = f"{source}:{source_id}"
    registered = _iso_date(_pick(item, "registered_at"))

    return {
        "name": name,
        "category": map_category(category_basis),
        "target": target,
        "amount": _pick(item, "amount") or "공식 사이트에서 확인",
        "apply_method": _pick(item, "apply_method") or "공식 사이트에서 확인",
        "deadline": deadline or (end or "상시/공식 사이트 확인"),
        "url": url,
        "content_html": summary,
        "status": "draft",
        "registered_at": registered or "",
        "collected_at": date.today().isoformat(),
        "region": region,
        "district": district or _pick(item, "district"),
        "source": source,
        "slug": _slug(name, key),
        "source_id": source_id,
        "summary": summary,
        "provider_name": _pick(item, "provider_name"),
        "managing_agency": _pick(item, "managing_agency"),
        "contact": _pick(item, "contact"),
        "benefit_type": _pick(item, "benefit_type"),
        "eligibility_text": "\n".join(filter(None, (target, criteria))),
        "application_start": start or period_start,
        "application_end": end or period_end,
        "source_updated_at": _iso_date(_pick(item, "source_updated_at")),
    }


def parse_items(payload: Any) -> list[dict]:
    if isinstance(payload, list):
        return [x for x in payload if isinstance(x, dict)]
    if not isinstance(payload, dict):
        return []
    for key in ("data", "items", "result", "welfareService"):
        value = payload.get(key)
        if isinstance(value, list):
            return value
        if isinstance(value, dict):
            nested = parse_items(value)
            if nested:
                return nested
    if "item" in payload:
        value = payload["item"]
        if isinstance(value, list):
            return [x for x in value if isinstance(x, dict)]
        if isinstance(value, dict):
            return [value]
    for value in payload.values():
        nested = parse_items(value)
        if nested:
            return nested
    return []


def _decode_response(response: requests.Response) -> list[dict]:
    try:
        return parse_items(response.json())
    except ValueError:
        root = ET.fromstring(response.text)
        return [{node.tag.split("}")[-1]: _text(node.text) for node in item} for item in root.findall(".//item")]


def _params(source: str, page: int, rows: int) -> dict:
    key = os.environ.get("GOV_API_KEY", "")
    if source == "bokjiro":
        return {"authKey": key, "pageIndex": page, "pageSize": rows}
    if source == "gov24":
        return {"serviceKey": key, "page": page, "perPage": rows, "returnType": "JSON"}
    if source == "youth":
        youth_key = os.environ.get("YOUTH_POLICY_API_KEY")
        if not youth_key:
            raise RuntimeError("YOUTH_POLICY_API_KEY가 필요합니다 (온통청년에서 별도 발급)")
        return {"openApiVlak": youth_key, "pageIndex": page, "display": rows}
    if source == "bizinfo":
        bizinfo_key = os.environ.get("BIZINFO_API_KEY")
        if not bizinfo_key:
            raise RuntimeError("BIZINFO_API_KEY가 필요합니다 (기업마당에서 별도 발급)")
        return {"crtfcKey": bizinfo_key, "searchCnt": rows, "dataType": "json"}
    return {"serviceKey": key, "pageNo": page, "numOfRows": rows, "type": "json"}


def collect(source: str, pages: int = 1, rows: int = 100, session=None) -> list[dict]:
    session = session or requests.Session()
    endpoint = os.environ.get(f"{source.upper()}_API_URL", DEFAULT_ENDPOINTS[source])
    records = []
    for page in range(1, pages + 1):
        response = session.get(endpoint, params=_params(source, page, rows), timeout=30)
        response.raise_for_status()
        items = _decode_response(response)
        if not items:
            break
        records.extend(normalize_item(source, item) for item in items)
    return [r for r in records if r["name"]]


def deduplicate(records: Iterable[dict]) -> list[dict]:
    return list({record_key(r): r for r in records}.values())


def save_records(records: list[dict]) -> int:
    if not records:
        return 0
    client = db._client()
    for index in range(0, len(records), 100):
        client.table("programs").upsert(
            records[index:index + 100], on_conflict="source,source_id"
        ).execute()
    return len(records)


@click.command()
@click.option("--source", "sources", multiple=True, type=click.Choice(SOURCES))
@click.option("--pages", default=1, show_default=True, type=click.IntRange(1, 50))
@click.option("--rows", default=100, show_default=True, type=click.IntRange(1, 1000))
@click.option("--save", is_flag=True, help="검토한 결과를 Supabase에 upsert")
@click.option("--output", type=click.Path(dir_okay=False), help="JSON 미리보기 저장 경로")
def main(sources: tuple[str, ...], pages: int, rows: int, save: bool, output: str | None):
    """Collect official support programs. Runs as a dry-run unless --save is passed."""
    chosen = sources or SOURCES
    all_records = []
    failures = []
    for source in chosen:
        try:
            found = collect(source, pages, rows)
            click.echo(f"{source}: {len(found)}건")
            all_records.extend(found)
        except Exception as exc:
            failures.append(f"{source}: {exc}")
            click.echo(f"{source}: 실패 ({exc})", err=True)
    records = deduplicate(all_records)
    preview = json.dumps(records, ensure_ascii=False, indent=2, default=str)
    if output:
        with open(output, "w", encoding="utf-8") as file:
            file.write(preview)
    else:
        click.echo(preview[:12000])
    if save:
        click.echo(f"Supabase 저장: {save_records(records)}건")
    else:
        click.echo(f"미리보기 완료: {len(records)}건 (--save를 지정해야 저장됩니다)")
    if failures:
        raise click.ClickException("; ".join(failures))


if __name__ == "__main__":
    main()
