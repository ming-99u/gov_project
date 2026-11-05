"""환경변수 로딩.

우선순위: 프로세스 환경변수(Claude Desktop MCP 설정의 env) > GOV_DATA_ENV_FILE > 리포 루트 .env
키 값은 로그·응답에 절대 포함하지 않는다.
"""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# mcp/gov_data/src/gov_data/core/config.py → 리포 루트(gov_project)
REPO_ROOT = Path(__file__).resolve().parents[5]

_loaded = False


def load_env() -> None:
    global _loaded
    if _loaded:
        return
    explicit = os.environ.get("GOV_DATA_ENV_FILE")
    if explicit:
        load_dotenv(explicit, override=False)
    load_dotenv(REPO_ROOT / ".env", override=False)
    _loaded = True


def env(name: str) -> str:
    load_env()
    return os.environ.get(name, "").strip()


def require(name: str) -> str:
    value = env(name)
    if not value:
        raise RuntimeError(f"환경변수 {name} 가 설정되지 않았습니다 (.env 또는 MCP 설정 env)")
    return value
