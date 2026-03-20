"""
Airtable 공통 헬퍼 (파이프라인 스크립트용)
"""
import os
import requests
from typing import Optional

AIRTABLE_API_KEY = os.environ.get("AIRTABLE_API_KEY", "")
AIRTABLE_BASE_ID = os.environ.get("AIRTABLE_BASE_ID", "")
BASE_URL = f"https://api.airtable.com/v0/{AIRTABLE_BASE_ID}"


def _headers():
    return {
        "Authorization": f"Bearer {AIRTABLE_API_KEY}",
        "Content-Type": "application/json",
    }


def fetch_records(
    table: str,
    filter: Optional[str] = None,
    page_size: int = 100,
    sort: Optional[str] = None,
    sort_dir: str = "asc",
    fields: Optional[list] = None,
    offset: Optional[str] = None,
) -> list:
    """Airtable 테이블에서 레코드 목록 조회"""
    url = f"{BASE_URL}/{table}"
    params = {"pageSize": page_size}

    if filter:
        params["filterByFormula"] = filter
    if sort:
        params["sort[0][field]"] = sort
        params["sort[0][direction]"] = sort_dir
    if fields:
        for i, f in enumerate(fields):
            params[f"fields[{i}]"] = f
    if offset:
        params["offset"] = offset

    res = requests.get(url, headers=_headers(), params=params)
    res.raise_for_status()
    data = res.json()
    return data.get("records", [])


def update_record(table: str, record_id: str, fields: dict) -> dict:
    """Airtable 레코드 수정"""
    url = f"{BASE_URL}/{table}/{record_id}"
    res = requests.patch(url, headers=_headers(), json={"fields": fields})
    res.raise_for_status()
    return res.json()


def create_record(table: str, fields: dict) -> dict:
    """Airtable 레코드 생성"""
    url = f"{BASE_URL}/{table}"
    res = requests.post(url, headers=_headers(), json={"fields": fields})
    res.raise_for_status()
    return res.json()


def delete_record(table: str, record_id: str) -> dict:
    """Airtable 레코드 삭제"""
    url = f"{BASE_URL}/{table}/{record_id}"
    res = requests.delete(url, headers=_headers())
    res.raise_for_status()
    return res.json()
