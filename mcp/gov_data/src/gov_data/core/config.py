"""환경변수 로딩.

우선순위: 프로세스 환경변수(Claude Desktop MCP 설정의 env) > GOV_DATA_ENV_FILE > 리포 루트 .env
키 값은 로그·응답에 절대 포함하지 않는다.

대상 DB 선택: `GOV_DATA_DB=preview` 면 SUPABASE_URL·SUPABASE_SERVICE_KEY 대신 PREVIEW_SUPABASE_* 를 쓴다.
Claude Desktop 에 같은 코드를 gov-data(운영)·gov-data-preview(이 변수만 다름) 두 서버로 등록해 두고,
사용자가 대화에서 "프리뷰에" 라고 하면 Claude 가 프리뷰 서버의 도구를 고른다. 비밀값은 .env 한 곳에만 있다.
"""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# mcp/gov_data/src/gov_data/core/config.py → 리포 루트(gov_project)
REPO_ROOT = Path(__file__).resolve().parents[5]

_loaded = False

DB_TARGETS = ("prod", "preview")
# 대상이 preview 일 때 PREVIEW_ 접두사를 붙여 읽는 키
_DB_KEYS = ("SUPABASE_URL", "SUPABASE_SERVICE_KEY")


def load_env() -> None:
    global _loaded
    if _loaded:
        return
    explicit = os.environ.get("GOV_DATA_ENV_FILE")
    if explicit:
        load_dotenv(explicit, override=False)
    load_dotenv(REPO_ROOT / ".env", override=False)
    _loaded = True


def db_target() -> str:
    """'prod' | 'preview'. GOV_DATA_DB 가 비어 있으면 prod. 다른 값이면 오류 — 조용히 운영에 쓰는 일이 없게."""
    load_env()
    value = os.environ.get("GOV_DATA_DB", "").strip().lower() or "prod"
    if value not in DB_TARGETS:
        raise RuntimeError(f"GOV_DATA_DB 값이 잘못됐습니다: {value!r} (허용: {', '.join(DB_TARGETS)})")
    return value


def _resolve(name: str) -> str:
    """실제로 읽을 키 이름 — 프리뷰 대상이면 DB 키에 PREVIEW_ 를 붙인다."""
    if name in _DB_KEYS and db_target() == "preview":
        return "PREVIEW_" + name
    return name


def env(name: str) -> str:
    load_env()
    return os.environ.get(_resolve(name), "").strip()


def require(name: str) -> str:
    value = env(name)
    if not value:
        raise RuntimeError(f"환경변수 {_resolve(name)} 가 설정되지 않았습니다 (.env 또는 MCP 설정 env)")
    return value
