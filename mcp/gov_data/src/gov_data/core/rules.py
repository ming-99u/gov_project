"""2차 가공 규칙 로딩·수정.

규칙은 Supabase `refine_rules` 테이블(is_current 행)에 있다 — MCP 가 도는 PC 의 파일에 매이지 않게.
  - 읽기: 호출마다 DB 에서 새로 읽으므로 고치면 다음 호출부터 반영된다.
  - 쓰기: 새 행을 넣고 이전 행의 is_current 를 내린다 (이력 보존 = 예전 파일 백업 역할).
  - DB 에 행이 없거나(초기) 환경변수 GOV_REFINE_RULES_FILE 이 있으면 파일을 쓴다 (로컬 개발·비상용).
`docs/refine-rules.md` 는 참고 사본이다. 실제 규칙은 DB 의 현재 행.
"""

from __future__ import annotations

import hashlib
from datetime import datetime
from pathlib import Path

from . import store
from .config import REPO_ROOT, env

DEFAULT_RULES_FILE = REPO_ROOT / "docs" / "refine-rules.md"


def _version(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:8]


def rules_path() -> Path:
    explicit = env("GOV_REFINE_RULES_FILE")
    return Path(explicit).expanduser() if explicit else DEFAULT_RULES_FILE


def _use_file() -> bool:
    """환경변수로 파일을 지정했을 때만 파일 모드 (테스트·오프라인)."""
    return bool(env("GOV_REFINE_RULES_FILE"))


def _load_file() -> dict:
    path = rules_path()
    if not path.is_file():
        raise FileNotFoundError(f"2차 가공 규칙 파일이 없습니다: {path}")
    text = path.read_text(encoding="utf-8")
    if not text.strip():
        raise ValueError(f"2차 가공 규칙 파일이 비어 있습니다: {path}")
    return {
        "source": "file",
        "path": str(path),
        "version": _version(text),
        "updated_at": datetime.fromtimestamp(path.stat().st_mtime).isoformat(timespec="seconds"),
        "text": text,
    }


def load_rules() -> dict:
    """규칙 본문 + 버전(내용 해시 앞 8자리) + 수정 시각. DB 현재 행이 없으면 파일로 대체하고 그 사실을 source 에 적는다."""
    if _use_file():
        return _load_file()
    row = store.rules_current()
    if not row:
        # DB 가 아직 비어 있으면 저장소 사본으로 — 첫 update_refine_rules 때 DB 에 들어간다
        loaded = _load_file()
        loaded["source"] = "file (DB 에 현재 규칙 없음 — update_refine_rules 로 넣으면 DB 가 기준이 됩니다)"
        return loaded
    return {
        "source": "db",
        "id": row["id"],
        "version": row["version"],
        "updated_at": row["created_at"],
        "note": row.get("note"),
        "text": row["body"],
    }


def update_rules(
    new_text: str | None = None, old_str: str | None = None, new_str: str | None = None, note: str | None = None
) -> dict:
    """규칙 수정. new_text 로 전체 교체하거나 old_str→new_str 부분 교체(old_str 은 정확히 1번 나와야 함).
    DB 에 새 버전 행을 넣고 이전 행은 이력으로 남긴다. 파일 모드(GOV_REFINE_RULES_FILE)면 파일에 쓴다."""
    cur = load_rules()
    text = cur["text"]

    if new_text is not None:
        if old_str is not None or new_str is not None:
            raise ValueError("new_text(전체 교체)와 old_str/new_str(부분 교체)는 함께 쓸 수 없습니다")
        if not new_text.strip():
            raise ValueError("new_text 가 비어 있습니다")
        updated = new_text
    elif old_str is not None and new_str is not None:
        cnt = text.count(old_str)
        if cnt != 1:
            raise ValueError(f"old_str 이 규칙에 {cnt}번 나옵니다 (정확히 1번이어야 함)")
        updated = text.replace(old_str, new_str)
    else:
        raise ValueError("new_text 또는 old_str+new_str 를 주세요")

    if updated == text:
        return {"changed": False, "version": cur["version"]}

    if _use_file():
        path = rules_path()
        path.write_text(updated, encoding="utf-8")
        return {"changed": True, "previous_version": cur["version"], "version": _version(updated), "path": str(path)}

    row = store.rules_insert(updated, _version(updated), note or "", created_by="mcp")
    return {
        "changed": True,
        "previous_version": cur["version"],
        "version": row["version"],
        "id": row["id"],
        "note": note or "",
    }


def rules_history(limit: int = 10) -> list[dict]:
    """최근 버전 목록 (본문 없이)."""
    if _use_file():
        return []
    return store.rules_history(limit)
