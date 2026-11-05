"""2차 가공 규칙 파일(docs/refine-rules.md) 로딩·수정.

호출할 때마다 파일을 새로 읽으므로, 파일을 고치면 MCP 재시작 없이 다음 호출부터 반영된다.
경로: 환경변수 GOV_REFINE_RULES_FILE > 리포 루트 docs/refine-rules.md
"""

from __future__ import annotations

import hashlib
import shutil
from datetime import datetime
from pathlib import Path

from .config import REPO_ROOT, env

DEFAULT_RULES_FILE = REPO_ROOT / "docs" / "refine-rules.md"
BACKUP_KEEP = 20


def rules_path() -> Path:
    explicit = env("GOV_REFINE_RULES_FILE")
    return Path(explicit).expanduser() if explicit else DEFAULT_RULES_FILE


def load_rules() -> dict:
    """규칙 본문 + 버전(내용 해시 앞 8자리) + 수정 시각. 파일이 없으면 명확한 오류."""
    path = rules_path()
    if not path.is_file():
        raise FileNotFoundError(
            f"2차 가공 규칙 파일이 없습니다: {path} "
            "(docs/refine-rules.md 를 만들거나 MCP 설정 env 의 GOV_REFINE_RULES_FILE 경로를 확인하세요)"
        )
    text = path.read_text(encoding="utf-8")
    if not text.strip():
        raise ValueError(f"2차 가공 규칙 파일이 비어 있습니다: {path}")
    return {
        "path": str(path),
        "version": hashlib.sha256(text.encode("utf-8")).hexdigest()[:8],
        "updated_at": datetime.fromtimestamp(path.stat().st_mtime).isoformat(timespec="seconds"),
        "text": text,
    }


def update_rules(new_text: str | None = None, old_str: str | None = None, new_str: str | None = None) -> dict:
    """규칙 수정. new_text 로 전체 교체하거나 old_str→new_str 부분 교체(old_str 은 정확히 1번 나와야 함).
    수정 전 내용은 같은 폴더의 .refine-rules-backup/ 에 시각별로 백업."""
    cur = load_rules()
    path = Path(cur["path"])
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
            raise ValueError(f"old_str 이 규칙 파일에 {cnt}번 나옵니다 (정확히 1번이어야 함)")
        updated = text.replace(old_str, new_str)
    else:
        raise ValueError("new_text 또는 old_str+new_str 를 주세요")

    if updated == text:
        return {"changed": False, "version": cur["version"], "path": str(path)}

    backup_dir = path.parent / ".refine-rules-backup"
    backup_dir.mkdir(exist_ok=True)
    backup = backup_dir / f"{path.stem}.{datetime.now():%Y%m%d-%H%M%S}.md"
    shutil.copy2(path, backup)
    for old in sorted(backup_dir.glob(f"{path.stem}.*.md"))[:-BACKUP_KEEP]:
        old.unlink()

    path.write_text(updated, encoding="utf-8")
    new = load_rules()
    return {
        "changed": True,
        "previous_version": cur["version"],
        "version": new["version"],
        "path": str(path),
        "backup": str(backup),
    }
