"""모든 시험에 거는 안전장치 — 시험이 실제 DB 에 닿지 않게 한다.

리포 루트에 `.env`(운영 서비스 키)가 있으면 config 가 그것을 읽으므로, 가짜로 바꾸지 않은 store 함수가
불리면 운영 DB 로 요청이 나간다. 여기서 연결 자체를 막고, 원문 전문 저장본(program_sources)은
"저장본 없음" 으로 둔다 — 저장본을 보는 시험은 각자 가짜 표로 바꾼다(test_full_source.py).
"""

from __future__ import annotations

import pytest

from gov_data.core import pipeline, store


@pytest.fixture(autouse=True)
def _no_real_db(monkeypatch):
    def refuse():
        raise RuntimeError("시험에서 실제 DB 에 연결하려 했다 — store 함수를 가짜로 바꿔야 한다")

    monkeypatch.setattr(store, "_c", refuse)
    monkeypatch.setattr(store, "sources_meta", lambda source, ids: {})
    monkeypatch.setattr(store, "source_get", lambda source, source_id, select="*": None)
    monkeypatch.setattr(store, "source_upsert", lambda row: None)
    monkeypatch.setattr(store, "source_refill_done", lambda source, source_id: None)
    pipeline._ATTACHMENT_CACHE.clear()
