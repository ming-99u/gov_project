"""원문 출처가 계속 잘못된 값을 줄 때, 사람이 확인한 보정값으로 1차 가공 결과를 덮는다.

2026-12-24: 「인천 아이 꿈 수당 월 5만원 인천e음」(gov24:628000000739)은 정부24 원문이
"상시·기간 제한 없음"으로 남아 있지만, 인천시 2026-12-09 공지(nttNo=2046401)가
  · 신규 신청 마감 2026-12-24(목) 18:00
  · 사업 종료       2026-12-31(목)
을 확정했다. 12-23 SQL 로 프로그램을 고쳤지만, 다음 날 collect 가 원문("상시")으로
staging.normalized 를 다시 덮어 `application_end` 가 NULL 로 돌아가고
'최근 원문 변경(deadline)' 이 매일 반복됐다.

그래서 이 목록을 collect 의 1차 가공 직후에 적용한다. `only_if_open_ended` 가 True 인 항목은
**원문이 아직 상시·기간 미정일 때만** 보정을 덮는다 — 출처가 실제 종료일을 주기 시작하면
원문 값이 이긴다. 보정값은 staging.normalized·programs 에 같은 모양으로 저장되므로
collect → export-pending → apply-refined 어느 단계에서도 되돌아가지 않는다.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import date

from .adapter import NormalizedProgram

# (source, source_id) → 보정할 1차 가공 필드. 메타 키(_META_KEYS)는 값 덮어쓰기에서 뺀다.
MANUAL_OVERRIDES: dict[tuple[str, str], dict] = {
    ("gov24", "628000000739"): {
        "only_if_open_ended": True,
        "application_end": "2026-12-24",
        "deadline_text": "2026.12.24.(목) 18:00까지",
        "recruit_status": "open",
        "note": "인천시 2026-12-09 공지(nttNo=2046401): 신규 신청 2026-12-24 18:00 마감 · 2026-12-31 사업 종료 (정부24 원문은 상시)",
    },
}

_META_KEYS = ("only_if_open_ended", "note")
_DATE_KEYS = ("application_start", "application_end", "registered_at", "source_updated_at")


def apply_manual_override(p: NormalizedProgram) -> NormalizedProgram:
    """이 건에 수동 보정이 있으면 그 값으로 덮은 새 NormalizedProgram 을 돌려준다 (원본은 그대로).

    `only_if_open_ended` 항목은 원문이 상시(recruit_status="always")이거나 종료일이 없을 때만 적용한다.
    """
    ov = MANUAL_OVERRIDES.get((p.source, p.source_id))
    if not ov:
        return p
    if ov.get("only_if_open_ended") and p.recruit_status != "always" and p.application_end is not None:
        return p  # 원문이 실제 종료일을 주기 시작했다 — 원문이 이긴다
    updates: dict = {}
    for k, v in ov.items():
        if k in _META_KEYS:
            continue
        if k in _DATE_KEYS and isinstance(v, str) and v:
            v = date.fromisoformat(v)
        updates[k] = v
    return replace(p, **updates)
