"""refine_spec — 클로드 데스크톱이 받는 규격이 피클(대기열 `detail_blocks`)이 받는 규격과 같다.

두 쪽이 다른 안내를 받으면 한쪽만 상세 위젯·후기 팁을 채운 채로 남는다(2026-11-24 대조에서 드러난 비대칭).
"""

import pytest

from gov_data import server
from gov_data.core import pipeline
from gov_data.core import rules as r


@pytest.fixture(autouse=True)
def _rules(monkeypatch):
    monkeypatch.setattr(r, "load_rules", lambda: {"version": 1})  # DB 없이 규격만 본다


def test_refine_spec_documents_detail_blocks():
    guide = server.refine_spec()["guide"]
    for key in pipeline.DETAIL_KEYS:  # pitfalls·year_changes·self_check_items·checklist_docs
        assert key in guide, f"refine_spec 안내에 {key} 가 빠졌다"
    assert server.refine_spec()["detail_blocks"] == {
        "keys": list(pipeline.DETAIL_KEYS),
        "max": dict(pipeline.DETAIL_LIMITS),
    }


def test_refine_spec_documents_tips_and_checklist_mode():
    guide = server.refine_spec()["guide"]
    assert "tips" in guide and "reviews" in guide
    assert "checklist_mode" in guide


def test_guide_detail_next_is_exposed():
    # 대기열의 detail_missing 과 같은 대상을 데스크톱도 도구로 받을 수 있어야 한다
    assert callable(server.guide_detail_next)
    assert server.guide_detail_next.__doc__.startswith("해설(guide)은 있지만")
