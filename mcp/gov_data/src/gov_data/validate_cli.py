"""리필 항목 검증 CLI — MCP 없이도 규칙 2항·6~9항 검사를 돌린다 (DB·네트워크 불필요).

    echo '{"items":[{...}]}' | uv run --directory mcp/gov_data gov-data-validate

입력: {"items": [item, ...]}  (staging_save_refined 에 넣을 모양 그대로)
      원문 전문(program_sources)이 있는 건은 item 에 source_receipts(그 행의 receipts 칸 — SQL 로 읽은 그대로)와
      receipts(읽은 조각의 receipt 를 순서대로)를 함께 넣는다 — 조각을 다 읽지 않았으면 오류로 나온다.
출력: {"ok": [...source_id], "errors": [{"source_id", "error"}], "clean": {source_id: {"refined": ..., "guide": ...}}}
Claude Code 세션(클라우드)에서 Supabase 로 직접 저장하기 전에 쓴다 (.claude/skills/gov-refine-cloud/SKILL.md).
"""

from __future__ import annotations

import json
import sys

from .core import source
from .core.pipeline import validate_refined_item


def validate_items(items: list[dict]) -> dict:
    """MCP 저장(staging_save_refined)·피클 반영(exchange.apply_payload)과 **같은 함수**로 거른다.

    2026-12-13: 예전에는 여기서 검사를 따로 다시 써서 MCP 와 어긋났다(목록형 target 이 통과해 카드에 JSON 이 찍히던
    12-05 버그가 이 경로로는 다시 들어올 수 있었고, eligibility·allow_shorter·제목 보정이 빠졌다).
    DB 를 못 읽으니 rules_version 은 비워 둔다 — 저장할 때 SQL 쪽에서 refine_rules 의 현재 버전을 넣는다.
    """
    ok, errors, clean = [], [], {}
    for it in items:
        sid = it.get("source_id") or it.get("id") or it.get("name")
        refined, err = validate_refined_item(dict(it), rules_version="")
        # 원문 전문을 끝까지 읽었는가 — MCP 저장·피클 반영과 같은 함수 (DB 를 못 읽으니 저장본의 확인표를 입력으로 받는다)
        err = err or source.receipts_problem(list(it.get("source_receipts") or []), it.get("receipts"))
        if err or refined is None:
            errors.append({"source_id": sid, "error": err})
            continue
        ok.append(sid)
        clean[str(sid)] = refined
    return {"ok": ok, "errors": errors, "clean": clean}


def main() -> None:
    data = json.load(sys.stdin)
    items = data.get("items") if isinstance(data, dict) else data
    if not isinstance(items, list):
        print(json.dumps({"error": '입력은 {"items": [...]} 또는 [...]'}, ensure_ascii=False))
        sys.exit(2)
    result = validate_items(items)
    print(json.dumps(result, ensure_ascii=False, indent=1))
    sys.exit(1 if result["errors"] else 0)


if __name__ == "__main__":
    main()
