"""원문 전문 저장본에 제어문자(NUL)가 섞여 들어가지 않는지.

2026-12-10·12-11 아침 수집이 `② 2차 가공 대기열 내보내기`에서
`Supabase 400: 22P05 "\\u0000 cannot be converted to text"` 로 실패했다 — 첨부에서 뽑은 본문에 NUL 이
남아 program_sources 저장이 거절되고, 그 한 건이 대기열 내보내기 전체를 멈췄다.
추출 단계(attachments)와 저장 단계(store.source_upsert) 두 곳에서 막는다.
"""

from __future__ import annotations

from gov_data import attachments
from gov_data.core import store
from gov_data.core.store import source_upsert as real_source_upsert


def test_source_upsert_strips_nul_from_parts_and_meta(monkeypatch):
    sent: dict = {}

    class Response:
        status_code = 201

        def json(self):
            return []

    def fake_sources(method, **kwargs):
        sent.update(kwargs.get("json") or {})
        return Response()

    monkeypatch.setattr(store, "_sources", fake_sources)
    real_source_upsert(
        {
            "source": "bokjiro_local",
            "source_id": "1",
            "parts": [{"i": 1, "text": "월 20만 원\x00 지원", "receipt": "abc\x00"}],
            "meta": [{"name": "신청서.hwp", "chars": 5, "ok": True, "warning": "본문\x00일부"}],
            "receipts": ["abc\x00"],
            "chars": 10,
            "basis": "x\x00y",
            "refill": False,
        }
    )
    assert sent["parts"][0]["text"] == "월 20만 원 지원"
    assert sent["parts"][0]["receipt"] == "abc"
    assert sent["meta"][0]["warning"] == "본문일부"
    assert sent["receipts"] == ["abc"]
    assert sent["basis"] == "xy"


def test_extract_text_drops_control_chars_but_keeps_newlines(monkeypatch):
    monkeypatch.setattr(
        attachments,
        "extract_pdf",
        lambda data: attachments.Extraction(text="첫 줄\x00\n둘째 줄\x1f", method="pdf"),
    )
    result = attachments.extract_text("공고.pdf", b"%PDF-1.4")
    assert result.text == "첫 줄\n둘째 줄"
