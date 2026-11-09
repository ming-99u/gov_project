"""리필 항목 검증 CLI — MCP 없이도 규칙 2항·6~9항 검사를 돌린다 (DB·네트워크 불필요).

    echo '{"items":[{...}]}' | uv run --directory mcp/gov_data gov-data-validate

입력: {"items": [item, ...]}  (staging_save_refined 에 넣을 모양 그대로)
출력: {"ok": [...source_id], "errors": [{"source_id", "error"}], "clean": {source_id: {"refined": ..., "guide": ...}}}
Claude Code 세션(클라우드)에서 Supabase 로 직접 저장하기 전에 쓴다 (skills/gov-refine-cloud/SKILL.md).
"""

from __future__ import annotations

import json
import sys

from .core import normalize as n
from .core.pipeline import REFINED_REQUIRED, check_refined_rules, clean_guide


def validate_items(items: list[dict]) -> dict:
    ok, errors, clean = [], [], {}
    for it in items:
        sid = it.get("source_id") or it.get("id") or it.get("name")
        missing = [k for k in REFINED_REQUIRED if not str(it.get(k) or "").strip()]
        if missing:
            errors.append({"source_id": sid, "error": f"필수 항목 누락: {missing}"})
            continue
        cat = it.get("category")
        if cat and cat not in n.CATEGORIES:
            errors.append({"source_id": sid, "error": f"category 는 {n.CATEGORIES} 중 하나"})
            continue
        rule_errs = check_refined_rules(it)
        if rule_errs:
            errors.append({"source_id": sid, "error": f"규칙 위반: {rule_errs}"})
            continue
        guide, guide_errs = clean_guide(it.get("guide"))
        if guide_errs:
            errors.append({"source_id": sid, "error": f"guide 규격 오류: {guide_errs}"})
            continue
        refined = {
            k: it.get(k) for k in (*REFINED_REQUIRED, "category", "refine_notes", "title") if it.get(k) is not None
        }
        if guide:
            refined["guide"] = guide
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
