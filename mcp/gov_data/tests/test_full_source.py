"""원문 전문 저장 + 조각으로 나눠 읽기 + 나눠 도는 리필 (2026-12-08).

지키려는 것
  1) 첨부 본문을 자르지 않는다 — 옛 한도(파일 2개·12,000자·합계 20,000자)를 넘는 글도 끝까지 저장한다
  2) 전문은 조각(PART_CHARS)으로 나뉘고, 조각마다 확인표가 붙는다. 저장은 모든 조각의 확인표가 순서대로 와야 받는다
  3) 대기열은 건수와 함께 원문 글자 수 예산으로 끊긴다(최소 1건). MCP 응답은 inline_chars 까지만 본문을 싣는다
  4) 두 경로(MCP·피클 대기열)는 같은 저장본에서 같은 조각·같은 확인표를 만들고, 같은 함수로 검사한다
  5) 리필은 한 번에 예산만큼만 하고, 상태가 DB 에 남아 다음 실행이 이어서 한다

DB·네트워크 없이 돈다 — program_sources 는 가짜 표, 첨부 내려받기는 가짜 함수.
"""

from __future__ import annotations

from datetime import date

import pytest

from gov_data import attachments, validate_cli
from gov_data.core import exchange, pipeline, source, store
from gov_data.core import normalize as n

# 시험 속 '오늘' — 실제 날짜를 쓰면 2027-01-01 부터 마감일(2026-12-31)이 지나 대기열에서 빠졌다
TODAY = date(2026, 12, 20)


@pytest.fixture(autouse=True)
def _fixed_today(monkeypatch):
    monkeypatch.setattr(n, "today", lambda: TODAY)


REFINED = {
    "summary": "월 20만 원을 12개월 동안 주는 청년 월세 지원이에요.",
    "target": "만 19~34세 무주택 청년",
    "amount": "월 최대 20만 원",
    "apply_method": "복지로 온라인 신청",
    "deadline": "상시",
    "content_html": '<section><p>본문</p><a href="https://example.go.kr/1">정부 사이트 원문 보기</a></section>',
}


def _text(chars: int, tag: str = "가") -> str:
    """줄바꿈이 섞인 본문 — 100자짜리 줄을 이어 붙인다 (끝은 글자로 — 앞뒤 공백 정리에 길이가 줄지 않게)."""
    line = (tag * 99) + "\n"
    return (line * (chars // 100 + 1))[: chars - 1] + tag


class Sources:
    """program_sources 가짜 표 + 첨부 내려받기 가짜."""

    def __init__(self, monkeypatch, files: dict[str, str | None] | None = None):
        self.rows: dict[tuple[str, str], dict] = {}
        self.files = files or {}  # url → 본문 (None 이면 내려받기 실패)
        self.fetched: list[str] = []
        monkeypatch.setattr(store, "sources_meta", self.meta)
        monkeypatch.setattr(store, "source_get", self.get)
        monkeypatch.setattr(store, "source_upsert", self.upsert)
        monkeypatch.setattr(store, "source_refill_done", self.refill_done)
        monkeypatch.setattr(store, "sources_missing", lambda: False)
        monkeypatch.setattr(pipeline.attach, "fetch_attachment", self.fetch)
        monkeypatch.setattr(
            pipeline.attach,
            "extract_text",
            lambda name, data, **kw: attachments.Extraction(text=data.decode(), method="fake"),
        )
        pipeline._reset_attachment_budget()
        pipeline._ATTACHMENT_CACHE.clear()  # 같은 주소에 다른 본문을 쓰는 시험끼리 섞이지 않게

    def meta(self, src, ids):
        return {
            sid: {k: v for k, v in row.items() if k != "parts"}
            for (s, sid), row in self.rows.items()
            if s == src and sid in ids
        }

    def get(self, src, sid, select="*"):
        row = self.rows.get((src, sid))
        return dict(row) if row else None

    def upsert(self, row):
        self.rows[(row["source"], row["source_id"])] = dict(row)

    def refill_done(self, src, sid):
        if (src, sid) in self.rows:
            self.rows[(src, sid)]["refill"] = False

    def fetch(self, url, **kwargs):
        self.fetched.append(url)
        body = self.files.get(url)
        if body is None:
            raise attachments.AttachmentError("첨부 요청이 실패했습니다(HTTP 404)")

        class Downloaded:
            name = ""
            data = body.encode()

        return Downloaded()


def _norm(sid: str, forms: list[str] | None = None, **kw) -> dict:
    return {
        "source": "bokjiro_local",
        "source_id": sid,
        "name": f"사업 {sid}",
        "url": f"https://example.go.kr/{sid}",
        "recruit_status": "open",
        "application_end": "2026-12-31",
        "extra": {"forms": forms or []},
        **kw,
    }


def _form(n: int, name: str | None = None) -> str:
    return f"{name or f'공고문{n}.hwp'} https://www.bokjiro.go.kr/f{n}"


def _queue(monkeypatch, norms: list[dict], changed: list[dict] | None = None) -> None:
    """staging 대기열 가짜 — 넣은 순서 그대로 나오게 등록일을 하루씩 늦춘다."""

    def row(i: int, norm: dict, prev: dict | None) -> dict:
        return {
            "source": norm["source"],
            "source_id": norm["source_id"],
            "content_hash": f"h-{norm['source_id']}",
            "normalized": norm,
            "prev_normalized": prev,
            "refined": None,
            "recruit_status": "open",
            "item_date": f"2026-12-{28 - i:02d}",
        }

    fresh = [row(i, nm, None) for i, nm in enumerate(norms)]
    updates = [row(i, nm, {**nm, "_requeue": "full_source"}) for i, nm in enumerate(changed or [])]

    def staging_select(stage, source=None, limit=10, select="*", extra=None, **kw):
        if select == "source_id":
            return fresh + updates
        return updates if (extra or {}).get("prev_normalized") == "not.is.null" else fresh

    monkeypatch.setattr(store, "staging_select", staging_select)
    monkeypatch.setattr(store, "programs_live", lambda src, ids: {})


# ── 조각·확인표 ──────────────────────────────────────────────
def test_split_joins_back_and_keeps_part_size():
    text = _text(40_000) + "\n\n" + "나" * 20_000 + "\n끝"
    parts = source.split(text)
    assert "".join(parts) == text  # 이어 붙이면 원문 그대로
    assert all(len(p) <= source.PART_CHARS for p in parts)
    assert len(parts) >= 4
    # 줄 경계에서 끊는다 — 한 줄이 조각보다 긴 경우만 강제로 끊긴다
    assert all(p.endswith("\n") for p in parts[:2])
    assert source.split("   \n ") == []


def test_receipt_depends_on_id_number_and_text():
    a = source.receipt("gov24:1", 1, "본문")
    assert a == source.receipt("gov24:1", 1, "본문") and len(a) == 10
    assert (
        len(
            {
                a,
                source.receipt("gov24:2", 1, "본문"),
                source.receipt("gov24:1", 2, "본문"),
                source.receipt("gov24:1", 1, "본문."),
            }
        )
        == 4
    )
    parts = source.parts("gov24:1", _text(31_000))
    assert [p["n"] for p in parts] == [1, 2, 3]
    assert parts[1]["receipt"] == source.receipt("gov24:1", 2, parts[1]["text"])


def test_receipts_must_be_complete_and_in_order():
    want = ["a", "b", "c"]
    assert source.receipts_problem(want, ["a", "b", "c"]) is None
    assert source.receipts_problem([], None) is None  # 조각이 없으면 검사하지 않는다
    assert "확인표 2/3" in (source.receipts_problem(want, ["a", "b"]) or "")
    assert "확인표 1/3" in (source.receipts_problem(want, ["a", "c", "b"]) or "")
    assert "확인표 0/3" in (source.receipts_problem(want, None) or "")


# ── 전문 저장 ────────────────────────────────────────────────
def test_attachments_are_stored_without_the_old_limits(monkeypatch):
    """파일 3개·파일당 50,000자 — 옛 방식이면 2개·12,000자·합계 20,000자에서 잘렸다."""
    db = Sources(monkeypatch, {f"https://www.bokjiro.go.kr/f{i}": _text(50_000, str(i)) for i in (1, 2, 3)})
    norm = _norm("1", [_form(1), _form(2), _form(3)])
    item: dict = {}
    assert pipeline._with_source("bokjiro_local", "1", norm, item) is True

    row = db.rows[("bokjiro_local", "1")]
    assert row["chars"] > 150_000 and item["source_info"]["chars"] == row["chars"]
    assert [m["chars"] for m in row["meta"]] == [50_000, 50_000, 50_000]
    assert all(m["full"] and m["ok"] for m in row["meta"])
    assert item["source_info"]["truncated"] is False
    assert row["receipts"] == [p["receipt"] for p in item["source_parts"]]
    assert all(len(p["text"]) <= source.PART_CHARS for p in item["source_parts"])
    # 저장본이 있으면 다시 내려받지 않는다
    again: dict = {}
    pipeline._with_source("bokjiro_local", "1", norm, again, db.meta("bokjiro_local", ["1"])["1"])
    assert len(db.fetched) == 3 and again["source_parts"] == item["source_parts"]


def test_same_document_in_two_formats_is_read_once(monkeypatch):
    """이름이 같고 확장자만 다른 파일 — 앞의 것을 읽었으면 뒤는 건너뛰고, 못 읽었으면 뒤를 읽는다."""
    db = Sources(
        monkeypatch,
        {
            "https://www.bokjiro.go.kr/f1": "공고 본문",
            "https://www.bokjiro.go.kr/f2": "같은 공고 본문",
            "https://www.bokjiro.go.kr/f3": None,
            "https://www.bokjiro.go.kr/f4": "신청서 본문",
        },
    )
    forms = [_form(1, "공고문.hwp"), _form(2, "공고문.pdf"), _form(3, "신청서.hwp"), _form(4, "신청서.pdf")]
    item: dict = {}
    pipeline._with_source("bokjiro_local", "1", _norm("1", forms), item)
    assert db.fetched == [f"https://www.bokjiro.go.kr/f{i}" for i in (1, 3, 4)]
    assert [(f["name"], f["ok"]) for f in item["source_info"]["files"]] == [
        ("공고문.hwp", True),
        ("신청서.hwp", False),
        ("신청서.pdf", True),
    ]
    # 같은 문서를 다른 형식으로 읽었으니 못 읽은 hwp 는 다시 받을 파일이 아니다
    assert source.is_full(db.rows[("bokjiro_local", "1")])


def test_runaway_cap_marks_truncated(monkeypatch):
    db = Sources(monkeypatch, {"https://www.bokjiro.go.kr/f1": "가" * 500, "https://www.bokjiro.go.kr/f2": "나" * 500})
    monkeypatch.setattr(source, "MAX_TEXT_CHARS", 300)
    monkeypatch.setattr(source, "MAX_ATTACHMENT_CHARS", 400)
    item: dict = {}
    pipeline._with_source("bokjiro_local", "1", _norm("1", [_form(1), _form(2)]), item)
    assert [(m["chars"], m.get("truncated")) for m in db.rows[("bokjiro_local", "1")]["meta"]] == [
        (300, True),
        (100, True),
    ]
    assert item["source_info"]["truncated"] is True


def test_changed_form_list_is_read_again(monkeypatch):
    db = Sources(
        monkeypatch, {"https://www.bokjiro.go.kr/f1": "처음 공고", "https://www.bokjiro.go.kr/f2": "정정 공고"}
    )
    pipeline._with_source("bokjiro_local", "1", _norm("1", [_form(1)]), {})
    item: dict = {}
    pipeline._with_source("bokjiro_local", "1", _norm("1", [_form(2)]), item, db.meta("bokjiro_local", ["1"])["1"])
    assert "정정 공고" in item["source_parts"][0]["text"]
    # 서식이 사라지면 옛 저장본을 비운다 — 없는 첨부의 확인표를 요구하지 않게
    gone: dict = {}
    pipeline._with_source("bokjiro_local", "1", _norm("1"), gone, db.meta("bokjiro_local", ["1"])["1"])
    assert "source_parts" not in gone and db.rows[("bokjiro_local", "1")]["receipts"] == []


def test_long_field_cut_by_text_limit_is_readable_in_full(monkeypatch):
    """대기열에서 8,000자로 잘리는 원문 칸 — 조각 흐름에 통째로 실려 끝까지 볼 수 있다."""
    Sources(monkeypatch)
    criteria = _text(pipeline.TEXT_LIMIT + 5_000, "선")
    norm = {**_norm("1"), "source": "gov24", "criteria_raw": criteria}
    _queue(monkeypatch, [norm])
    item = pipeline.staging_next(limit=1)["items"][0]
    assert item["truncated"] == ["criteria_raw"] and len(item["criteria_raw"]) < len(criteria)
    assert criteria in "".join(p["text"] for p in item["source_parts"])


# ── 대기열: 글자 수 예산·inline ───────────────────────────────
def _three(monkeypatch, sizes: tuple[int, int, int]) -> Sources:
    db = Sources(
        monkeypatch, {f"https://www.bokjiro.go.kr/f{i}": _text(size, str(i)) for i, size in enumerate(sizes, 1)}
    )
    _queue(monkeypatch, [_norm(str(i), [_form(i)]) for i in (1, 2, 3)])
    return db


def test_budget_cuts_the_batch_but_keeps_at_least_one(monkeypatch):
    _three(monkeypatch, (250_000, 60_000, 1_000))
    out = pipeline.staging_next(limit=10)
    assert [it["source_id"] for it in out["items"]] == ["1"]  # 긴 글 다음에서 끊긴다 (25만 + 6만 > 30만)
    assert out["remaining_including_these"] == 3 and out["source_chars"] > 250_000
    # 한 건이 예산보다 커도 최소 1건은 담는다
    assert [it["source_id"] for it in pipeline.staging_next(limit=10, budget_chars=100_000)["items"]] == ["1"]

    _three(monkeypatch, (1_000, 2_000, 3_000))
    assert pipeline.staging_next(limit=10)["count"] == 3  # 짧은 글은 여러 건
    assert pipeline.staging_next(limit=10, budget_chars=3_500)["count"] == 2  # 예산을 넘는 건 앞에서 끊는다


def test_inline_chars_ships_text_only_up_to_the_cap(monkeypatch):
    db = _three(monkeypatch, (40_000, 1_000, 1_000))
    out = pipeline.staging_next(limit=10, inline_chars=20_000)
    first, second = out["items"][0]["source_parts"], out["items"][1]["source_parts"]
    assert "text" in first[0] and "receipt" in first[0]
    # 넘는 조각부터는 번호만 — 확인표는 본문과 함께만 나간다
    assert first[1] == {"n": 2} and first[2] == {"n": 3} and second == [{"n": 1}]
    assert "source_how" in out and "refine_source" in out["source_how"]

    got = pipeline.source_part(out["items"][0]["source_info"]["id"], 2)
    stored = db.rows[("bokjiro_local", "1")]["parts"][1]
    assert got == {"id": "bokjiro_local:1", "n": 2, "of": 3, "receipt": stored["receipt"], "text": stored["text"]}
    assert "error" in pipeline.source_part("bokjiro_local:1", 9)


def test_item_whose_attachments_do_not_fit_the_call_is_deferred(monkeypatch):
    """첨부를 다 못 읽은 글은 이번 묶음에서 빠지고(자른 전문을 주지 않는다) 다음 호출이 이어서 읽는다."""
    db = _three(monkeypatch, (1_000, 1_000, 1_000))
    real = pipeline._reset_attachment_budget
    monkeypatch.setattr(pipeline, "_reset_attachment_budget", lambda: real(files=1))
    out = pipeline.staging_next(limit=10)
    assert [it["source_id"] for it in out["items"]] == ["1"] and out["source_deferred"] == 2
    assert list(db.rows) == [("bokjiro_local", "1")]  # 못 읽은 글은 저장하지 않는다
    assert [it["source_id"] for it in pipeline.staging_next(limit=10)["items"]] == ["1", "2"]


# ── 저장 검사: 확인표 ─────────────────────────────────────────
def test_save_refined_requires_every_receipt_in_order(monkeypatch):
    _three(monkeypatch, (31_000, 1_000, 1_000))
    item = pipeline.staging_next(limit=1)["items"][0]
    receipts = [p["receipt"] for p in item["source_parts"]]
    assert len(receipts) == 3
    saved: list[tuple] = []
    monkeypatch.setattr(store, "staging_patch", lambda src, sid, fields: saved.append((src, sid, fields["stage"])))
    monkeypatch.setattr(pipeline, "_rules_version", lambda: "rules-v1")
    base = {"source": "bokjiro_local", "source_id": "1", **REFINED}

    out = pipeline.staging_save_refined([base])  # 확인표 없음
    assert out["saved"] == 0 and "원문을 끝까지 읽지 않음 (확인표 0/3)" in out["errors"][0]["error"]
    out = pipeline.staging_save_refined([{**base, "receipts": receipts[:2]}])  # 마지막 조각을 안 읽음
    assert out["saved"] == 0 and "확인표 2/3" in out["errors"][0]["error"]
    out = pipeline.staging_save_refined([{**base, "receipts": receipts[::-1]}])  # 순서가 다름
    assert out["saved"] == 0 and saved == []
    out = pipeline.staging_save_refined([{**base, "receipts": receipts}])
    assert out == {"saved": 1, "errors": []} and saved == [("bokjiro_local", "1", "refined")]
    # 첨부 본문이 없는 글은 확인표를 요구하지 않는다
    assert pipeline.staging_save_refined([{**base, "source": "gov24", "source_id": "9"}])["saved"] == 1


def _guide_fixture(monkeypatch, db: Sources, guide: dict) -> list[dict]:
    written: list[dict] = []
    program = {"id": "p1", "name": "사업", "slug": "s", "guide": guide, "source": "bokjiro_local", "source_id": "1"}
    monkeypatch.setattr(store, "program_get", lambda pid, select="id,guide": program)
    monkeypatch.setattr(store, "program_guide", lambda pid: guide)
    monkeypatch.setattr(store, "programs_update", lambda pid, fields: written.append(fields))
    monkeypatch.setattr(store, "detail_columns_missing", lambda: False)
    monkeypatch.setattr(pipeline, "sync_community_summary", lambda *a, **k: {"action": "skipped"})
    pipeline._with_source("bokjiro_local", "1", _norm("1", [_form(1)]), {}, None, published=True)
    return written


GUIDE = {"quick": {"who": "청년", "amount": "월 20만 원", "when": "상시"}, "documents": ["신분증"]}


def test_guide_save_checks_receipts_only_for_source_written_fields(monkeypatch):
    db = Sources(monkeypatch, {"https://www.bokjiro.go.kr/f1": _text(20_000)})
    written = _guide_fixture(monkeypatch, db, GUIDE)
    receipts = db.rows[("bokjiro_local", "1")]["receipts"]
    assert len(receipts) == 2

    # 후기 재확인 — 원문을 읽는 일이 아니다. 받은 해설을 통째로 다시 보내도(바뀐 칸은 확인일뿐) 통과한다
    assert pipeline.guide_save([{"id": "p1", "guide_patch": {"reviews_checked": "2026-12-08"}}])["saved"] == 1
    assert pipeline.guide_save([{"id": "p1", "guide": {**GUIDE, "reviews_checked": "2026-12-08"}}])["saved"] == 1
    # 원문을 보고 쓰는 칸 — 전문을 끝까지 읽었어야 한다
    patch = {"checklist_docs": ["신분증", "임대차계약서"]}
    out = pipeline.guide_save([{"id": "p1", "guide_patch": patch}])
    assert out["saved"] == 0 and "원문을 끝까지 읽지 않음" in out["errors"][0]["error"]
    assert pipeline.guide_save([{"id": "p1", "guide_patch": patch, "receipts": receipts}])["saved"] == 1
    assert len(written) == 3


# ── 두 경로: 같은 조각·같은 확인표·같은 검사 ────────────────────
def test_pair_mcp_and_queue_file_give_the_same_parts_and_verdict(monkeypatch):
    db = _three(monkeypatch, (31_000, 1_000, 1_000))
    mcp = pipeline.staging_next(limit=3)["items"]
    report: dict = {}
    pickle, _, _, _ = exchange._refine_items(3, report=report)
    assert len(db.fetched) == 3  # 두 경로가 같은 저장본을 읽는다 — 두 번째는 내려받지 않는다
    assert [it["source_parts"] for it in pickle] == [it["source_parts"] for it in mcp]
    assert [it["source_info"] for it in pickle] == [it["source_info"] for it in mcp]
    assert report == {"source_chars": 33_000 + 3 * len("[공고문1.hwp]\n"), "source_deferred": 0}

    # 같은 확인표 누락 → 두 경로 모두 같은 말로 거절
    monkeypatch.setattr(pipeline, "_rules_version", lambda: "rules-v1")
    monkeypatch.setattr(store, "staging_patch", lambda *a, **k: None)
    applied: list[str] = []
    monkeypatch.setattr(store, "staging_apply_refined", lambda src, sid, h, refined: applied.append(sid) or 1)
    monkeypatch.setattr(pipeline, "publish_keys", lambda keys, dry_run=False: {"counts": {}, "paths": []})
    for name in ("detail_columns_missing", "skip_columns_missing"):
        monkeypatch.setattr(store, name, lambda: False)
    monkeypatch.setattr(
        store, "staging_get", lambda src, sid: {"stage": "normalized", "content_hash": f"h-{sid}", "normalized": {}}
    )
    item = {"source": "bokjiro_local", "source_id": "1", "content_hash": "h-1", **REFINED}
    short = [p["receipt"] for p in pickle[0]["source_parts"]][:-1]
    via_mcp = pipeline.staging_save_refined([{**item, "receipts": short}])["errors"][0]["error"]
    via_file = exchange.apply_payload({"items": [{**item, "receipts": short}]})["errors"][0]["error"]
    assert via_mcp == via_file and "확인표 2/3" in via_file and applied == []

    # 끝까지 읽었으면 둘 다 받는다 — 그리고 리필 대상에서 빠진다
    db.rows[("bokjiro_local", "1")]["refill"] = True
    full = [p["receipt"] for p in pickle[0]["source_parts"]]
    assert exchange.apply_payload({"items": [{**item, "receipts": full}]})["counts"]["applied"] == 1
    assert applied == ["1"] and db.rows[("bokjiro_local", "1")]["refill"] is False
    assert pipeline.staging_save_refined([{**item, "receipts": full}])["saved"] == 1


def test_validate_cli_uses_the_same_receipt_check():
    item = {"source": "bokjiro_local", "source_id": "1", **REFINED, "source_receipts": ["a", "b"]}
    assert "확인표 1/2" in validate_cli.validate_items([{**item, "receipts": ["a"]}])["errors"][0]["error"]
    assert validate_cli.validate_items([{**item, "receipts": ["a", "b"]}])["errors"] == []
    assert validate_cli.validate_items([{"source": "bokjiro_local", "source_id": "2", **REFINED}])["errors"] == []


def test_validate_cli_matches_mcp_save_path():
    """CLI 검증은 MCP 저장과 같은 함수를 탄다 — 목록형 칸은 글로 펴고(12-05 카드 JSON 버그), source 없는 건은 거른다."""
    listy = {"source": "bokjiro_local", "source_id": "3", **REFINED, "target": ["- 18세 이상", "- 등록 장애인"]}
    result = validate_cli.validate_items([listy])
    assert result["errors"] == [] and isinstance(result["clean"]["3"]["target"], str)
    assert "source" in validate_cli.validate_items([{"source_id": "4", **REFINED}])["errors"][0]["error"]


# ── 나눠 도는 리필 ────────────────────────────────────────────
def _published(monkeypatch, db: Sources, count: int) -> dict[tuple[str, str], dict]:
    """공개 글 count 건 — 조회수 순(1번이 가장 높다). staging 은 모두 published."""
    programs = [
        {"id": f"p{i}", "name": f"사업 {i}", "source": "bokjiro_local", "source_id": str(i)}
        for i in range(1, count + 1)
    ]
    staging = {
        ("bokjiro_local", str(i)): {"stage": "published", "normalized": _norm(str(i), [_form(i)])}
        for i in range(1, count + 1)
    }
    monkeypatch.setattr(store, "programs_published_keys", lambda: programs)
    monkeypatch.setattr(
        store, "staging_normalized", lambda src, ids: {sid: staging[(src, sid)]["normalized"] for sid in ids}
    )
    monkeypatch.setattr(store, "staging_get", lambda src, sid: staging.get((src, sid)))
    monkeypatch.setattr(store, "staging_patch", lambda src, sid, fields: staging[(src, sid)].update(fields))
    return staging


def test_source_refill_runs_in_slices_and_resumes(monkeypatch):
    db = Sources(monkeypatch, {f"https://www.bokjiro.go.kr/f{i}": _text(1_000 * i) for i in range(1, 6)})
    db.files["https://www.bokjiro.go.kr/f4"] = None  # 4번은 내려받기 실패
    _published(monkeypatch, db, 5)

    assert pipeline.source_refill(limit=2, dry_run=True)["remaining"] == 5 and db.rows == {}
    first = pipeline.source_refill(limit=2)
    assert (first["filled"], first["remaining"]) == (2, 3)
    assert sorted(db.rows) == [("bokjiro_local", "1"), ("bokjiro_local", "2")]  # 조회수 높은 글부터
    second = pipeline.source_refill(limit=2)  # 다음 실행이 이어서 한다 — 채운 글은 다시 받지 않는다
    assert (second["filled"], second["remaining"], second["retry"]) == (1, 2, ["사업 4"])  # 못 읽은 4번은 남는다
    assert second["refill_pending"] == 2  # 앞 실행에서 본문이 채워진 공개 글 — AI 다시 쓰기 대상
    third = pipeline.source_refill(limit=2)
    assert [d["name"] for d in third["items"]] == ["사업 5", "사업 4"]  # 한 번 실패한 글은 아직 시도 안 한 글 뒤
    assert (third["filled"], third["remaining"]) == (1, 1)
    fourth = pipeline.source_refill(limit=2)  # 3번째 실패 — 못 읽는 파일로 굳는다
    assert (fourth["filled"], fourth["remaining"], fourth["failed"], fourth["retry"]) == (1, 0, ["사업 4"], [])
    assert pipeline.source_refill(limit=2)["filled"] == 0 and len(db.fetched) == 7  # 굳은 뒤에는 다시 받지 않는다
    assert [db.rows[("bokjiro_local", str(i))]["refill"] for i in range(1, 6)] == [True, True, True, False, True]


def test_refill_retries_unread_files_three_times_before_settling(monkeypatch):
    """못 읽은 파일이 있는 글 — 1·2번째 실패는 대상에 남고 리필 ② 에 안 오른다. 3번째에 굳고, 읽힌 부분만으로 ② 에 오른다."""
    f9 = "https://www.bokjiro.go.kr/f9"
    db = Sources(monkeypatch, {"https://www.bokjiro.go.kr/f1": _text(1_000), f9: None})
    staging = _published(monkeypatch, db, 1)
    key = ("bokjiro_local", "1")
    staging[key]["normalized"] = _norm("1", [_form(1), _form(9, "신청서.hwp")])

    for tries in (1, 2):
        out = pipeline.source_refill()
        assert (out["filled"], out["remaining"], out["retry"]) == (0, 1, ["사업 1"])
        assert db.rows[key]["chars"] > 0 and db.rows[key]["refill"] is False  # 일부만 읽힌 전문이다
        assert [(m["ok"], m["full"], m.get("tries")) for m in db.rows[key]["meta"]] == [
            (True, True, None),
            (False, False, tries),
        ]
        preview = pipeline.requeue_published(reason="full_source")
        assert (preview["requeued"], preview["source_pending"]) == (0, 1)

    out = pipeline.source_refill()
    assert (out["filled"], out["remaining"], out["retry"], out["failed"]) == (1, 0, [], ["사업 1"])
    unread = db.rows[key]["meta"][1]
    assert (unread["ok"], unread["full"], unread["tries"]) == (False, True, source.REFILL_TRIES)
    assert db.rows[key]["refill"] is True
    assert pipeline.requeue_published(reason="full_source")["requeued"] == 1
    assert pipeline.source_refill()["filled"] == 0 and db.fetched.count(f9) == 3


def test_refill_retry_covers_queue_stored_failures_and_stops_on_success(monkeypatch):
    f1 = "https://www.bokjiro.go.kr/f1"
    db = Sources(monkeypatch, {f1: None, "https://www.bokjiro.go.kr/f2": "본문"})
    staging = _published(monkeypatch, db, 2)
    key = ("bokjiro_local", "1")
    # 대기열 호출(guide_next 등)이 그 자리에서 받다 실패한 저장본 — 시도 횟수 없이 저장돼 있다
    pipeline._with_source("bokjiro_local", "1", staging[key]["normalized"], {}, None, True)
    assert "tries" not in db.rows[key]["meta"][0]

    first = pipeline.source_refill(limit=1)  # 아직 시도 안 한 2번이 먼저
    assert ([d["name"] for d in first["items"]], first["remaining"]) == (["사업 2"], 1)
    second = pipeline.source_refill(limit=1)
    assert second["retry"] == ["사업 1"] and db.rows[key]["meta"][0]["tries"] == 1
    db.files[f1] = _text(500)  # 이번에는 받아진다 — 바로 대상에서 빠지고 리필 ② 에 오른다
    third = pipeline.source_refill(limit=1)
    assert (third["filled"], third["remaining"], third["retry"]) == (1, 0, [])
    assert db.rows[key]["refill"] is True and "tries" not in db.rows[key]["meta"][0]


def test_source_refill_stops_when_time_budget_is_spent(monkeypatch):
    db = Sources(monkeypatch, {f"https://www.bokjiro.go.kr/f{i}": "본문" for i in range(1, 4)})
    _published(monkeypatch, db, 3)
    out = pipeline.source_refill(limit=3, budget=-1)  # 시간이 이미 지났다 — 그래도 한 건은 나아간다
    assert (out["filled"], out["remaining"]) == (1, 2)


def test_requeue_full_source_takes_only_filled_posts_within_budget(monkeypatch):
    db = Sources(monkeypatch, {f"https://www.bokjiro.go.kr/f{i}": _text(10_000) for i in range(1, 5)})
    staging = _published(monkeypatch, db, 4)
    pipeline.source_refill(limit=3)  # 4번은 아직 전문이 없다

    preview = pipeline.requeue_published(limit=10, dry_run=True, reason="full_source")
    assert (preview["requeued"], preview["remaining"], preview["source_pending"]) == (3, 3, 1)
    assert all(row["stage"] == "published" for row in staging.values())

    out = pipeline.requeue_published(limit=10, dry_run=False, reason="full_source", budget_chars=25_000)
    assert [it["name"] for it in out["items"]] == ["사업 1", "사업 2"]  # 글자 수 예산에서 끊긴다
    assert staging[("bokjiro_local", "1")]["stage"] == "normalized"
    assert staging[("bokjiro_local", "1")]["prev_normalized"]["_requeue"] == "full_source"
    assert staging[("bokjiro_local", "3")]["stage"] == "published"
    assert staging[("bokjiro_local", "4")]["stage"] == "published"  # 전문이 없는 글은 대상이 아니다

    # 대기열에는 이유가 full_source 로 나온다 — 전문을 끝까지 읽고 저장하면 리필 대상에서 빠진다
    _queue(monkeypatch, [], changed=[staging[("bokjiro_local", "1")]["normalized"]])
    item = pipeline.staging_next(limit=1)["items"][0]
    assert item["update_of"]["reason"] == "full_source"
    monkeypatch.setattr(pipeline, "_rules_version", lambda: "rules-v1")
    saved = {
        "source": "bokjiro_local",
        "source_id": "1",
        **REFINED,
        "receipts": [p["receipt"] for p in item["source_parts"]],
    }
    assert pipeline.staging_save_refined([saved])["saved"] == 1
    after = pipeline.requeue_published(limit=10, dry_run=True, reason="full_source")
    assert after["remaining"] == 2  # 2번(대기 중)·3번(아직 안 올림)


def test_rules_requeue_still_works_and_bad_reason_is_refused(monkeypatch):
    db = Sources(monkeypatch)
    staging = _published(monkeypatch, db, 1)
    monkeypatch.setattr(pipeline, "_rules_version", lambda: "rules-v2")
    monkeypatch.setattr(
        store,
        "programs_old_rules",
        lambda version, limit: [
            {"name": "사업 1", "source": "bokjiro_local", "source_id": "1", "rules_version": "rules-v1"}
        ],
    )
    out = pipeline.requeue_published(limit=5, dry_run=False)
    assert out["requeued"] == 1 and out["current"] == "rules-v2"
    assert staging[("bokjiro_local", "1")]["prev_normalized"]["_requeue"] == "rules"
    with pytest.raises(ValueError):
        pipeline.requeue_published(reason="everything")


# ── 036 을 아직 적용하지 않은 DB ───────────────────────────────
def test_missing_table_means_no_saved_copy_not_a_crash(monkeypatch):
    class Response:
        status_code = 404
        text = '{"code":"PGRST205","message":"Could not find the table \'public.program_sources\' in the schema cache"}'

    class Client:
        calls = 0

        def request(self, method, url, **kwargs):
            Client.calls += 1
            return Response()

    monkeypatch.undo()  # conftest 의 기본값(저장본 없음)을 걷고 진짜 store 함수로 본다
    monkeypatch.setattr(store, "_c", lambda: Client())
    monkeypatch.setattr(store, "_sources_missing", False)
    assert store.sources_meta("gov24", ["1"]) == {}
    assert store.source_get("gov24", "1") is None
    store.source_upsert({"source": "gov24", "source_id": "1"})
    assert store.sources_missing() is True and Client.calls == 1  # 한 번 알면 다시 묻지 않는다
    # 저장본이 없으니 확인표를 요구하지 않는다 — 수집·가공은 예전처럼 돈다
    assert pipeline.receipts_problem("gov24", "1", None) is None
    assert pipeline.source_part("gov24:1", 1)["error"].endswith(f"({store.SOURCES_MIGRATION_HINT})")


# ── 해설 대기열(공개 글) ──────────────────────────────────────
def _guide_queue(monkeypatch, db: Sources, guide: dict | None) -> None:
    rows = [{"id": "p1", "name": "사업 1", "source": "bokjiro_local", "source_id": "1", "guide": guide}]
    monkeypatch.setattr(store, "programs_without_guide", lambda limit, category=None: rows)
    monkeypatch.setattr(store, "programs_with_guide", lambda limit, category=None, order=None: rows if guide else [])
    monkeypatch.setattr(store, "programs_with_reviews", lambda category=None, limit=1000: [])
    monkeypatch.setattr(store, "programs_review_due", lambda limit, category=None: rows)
    monkeypatch.setattr(store, "staging_normalized", lambda src, ids: {"1": _norm("1", [_form(1)])})
    monkeypatch.setattr(pipeline, "community_review_next", lambda limit: {"count": 0, "items": []})
    monkeypatch.setattr(pipeline, "community_reviews_by_program", lambda ids: {})


def test_guide_queues_carry_the_full_source_and_review_refresh_only_numbers(monkeypatch):
    db = Sources(monkeypatch, {"https://www.bokjiro.go.kr/f1": _text(31_000)})
    _guide_queue(monkeypatch, db, None)
    item = pipeline.guide_next(limit=1)["items"][0]
    assert item["source_info"]["parts"] == 3 and all("text" in p for p in item["source_parts"])
    assert db.rows[("bokjiro_local", "1")]["refill"] is True  # 공개 글 — 본문은 아직 잘린 첨부로 쓴 것이다
    # MCP 응답은 앞쪽만 본문을 싣는다
    inline = pipeline.guide_next(limit=1, inline_chars=20_000)["items"][0]["source_parts"]
    assert "text" in inline[0] and inline[1:] == [{"n": 2}, {"n": 3}]
    # 후기 재확인은 원문을 읽는 일이 아니다 — 조각 번호만 온다
    refresh = pipeline.guide_next(limit=1, refresh=True)
    assert refresh["items"][0]["source_parts"] == [{"n": 1}, {"n": 2}, {"n": 3}] and refresh["source_chars"] == 0


def test_queue_file_guides_carry_parts_and_apply_checks_receipts(monkeypatch):
    db = Sources(monkeypatch, {"https://www.bokjiro.go.kr/f1": _text(20_000)})
    _guide_queue(monkeypatch, db, None)
    monkeypatch.setattr(pipeline, "guide_detail_next", lambda limit, category=None: {"items": []})
    entry = exchange._guide_items(1)[0]
    receipts = [p["receipt"] for p in entry["source_parts"]]
    assert entry["reasons"] == ["missing_guide", "stale_reviews"] and len(receipts) == 2  # 먼저 온 본문이 남는다

    written = _guide_fixture(monkeypatch, db, None)
    monkeypatch.setattr(
        store,
        "program_get",
        lambda pid, select="id,guide": {
            "id": "p1",
            "name": "사업",
            "slug": "s",
            "guide": None,
            "source": "bokjiro_local",
            "source_id": "1",
        },
    )
    ready = {"program_id": "p1", "guide_hash": None, "guide": GUIDE}
    out = exchange._apply_guides([ready], dry_run=False)
    assert "원문을 끝까지 읽지 않음 (확인표 0/2)" in out["errors"][0]["error"] and written == []
    out = exchange._apply_guides([{**ready, "receipts": receipts}], dry_run=False)
    assert len(out["applied"]) == 1 and written[0]["guide"]["documents"] == ["신분증"]
