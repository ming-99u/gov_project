"""후기 문장은 **신청한 사람이 자기 일로 쓴 1인칭**이어야 한다 (2026-11-30 사용자 지적).

지키려는 것
  1) 3인칭 해설(\"…여성의 이야기예요\"), 전언(\"…라고 해요\"), 사례 소개(\"…사례입니다\")는 저장 전에 걸러진다
  2) 기존 글의 후기는 review_patch 로만 바꾼다 — 그 사이 누가 고쳤으면 덮어쓰지 않는다
  3) 후기를 바꾸면 그 사업의 후기 게시판 글도 새 문장으로 다시 만든다 (한 사람의 글)
  4) guide 의 다른 칸(forms·faq·tips…)은 그대로 둔다
  5) 2차 가공 규칙(refine_rules)도 같은 파일로 올릴 수 있다 (버전이 다르면 건너뛴다)
  6) 후기를 바꾼 날을 guide.reviews_checked 에 적는다 — 안 적으면 그 글이 재확인 대기열에 또 남는다
"""

from __future__ import annotations

from datetime import date

from gov_data.core import exchange, pipeline

GOOD = "난소 수술을 앞두고 난자를 냉동했어요. 상담부터 채취 뒤 경과 확인까지 병원에 여섯 번 갔고요."


# ── 문장 검사 ───────────────────────────────────────────────
def test_review_text_problem_flags_third_person():
    bad = [
        "난소 수술 앞두고 난자를 냉동한 미혼 여성의 이야기예요. 병원에 여섯 번 갔어요.",
        "주민센터에서 신청하면 2주 걸린다고 해요.",
        "보건소에서 바로 등록해 준다고 합니다.",
        "30대 직장인의 사례입니다.",
        "병원에서 등록해 준 분의 이야기예요.",
    ]
    for text in bad:
        assert pipeline.review_text_problem(text), text
    assert pipeline.review_text_problem(GOOD) is None
    assert pipeline.review_text_problem("") == "비어 있음"


def test_clean_guide_rejects_third_person_review():
    guide, errs = pipeline.clean_guide(
        {
            "reviews": [
                {
                    "summary": "유방 치료를 앞두고 난자를 냉동한 여성의 이야기예요.",
                    "site": "네이버 블로그",
                    "url": "https://b.com/1",
                    "date": "2026-10",
                }
            ]
        }
    )
    assert any("reviews[0].summary" in e and "3인칭" in e for e in errs)
    assert "reviews" not in (guide or {})


def test_clean_guide_accepts_first_person_review():
    guide, errs = pipeline.clean_guide(
        {"reviews": [{"summary": GOOD, "site": "네이버 블로그", "url": "https://b.com/1", "date": "2026-10"}]}
    )
    assert not errs and guide["reviews"][0]["summary"] == GOOD


# ── review_patch (apply-refined) ────────────────────────────
def _install(monkeypatch):
    written: list[dict] = []
    synced: list[dict] = []
    row = {
        "id": "p1",
        "name": "난자·정자 냉동비",
        "slug": "naengdong",
        "guide": {
            "quick": {"who": "영구 불임이 예상되는 사람", "amount": "본인부담 50%", "when": "상시"},
            "reviews": [
                {
                    "summary": "난소 수술 앞두고 난자를 냉동한 미혼 여성의 이야기예요.",
                    "site": "네이버 블로그",
                    "url": "https://b.com/1",
                    "date": "2026-11",
                    "title": "원래 제목",
                    # 2026-11-30 9항 개편 뒤에 찾아본 후기에는 headline 이 있어야 한다 —
                    # 확인일을 명시하지 않은 테스트는 '오늘'로 적히므로 오늘 날짜가 개편일을 넘기면 여기서 막힌다(2026-12-01).
                    "headline": "난자 냉동, 병원 여섯 번 다닌 이야기",
                },
                {
                    "summary": "유방 치료를 앞두고 난자를 냉동했어요. 병원에 다섯 번 갔어요.",
                    "site": "네이버 블로그",
                    "url": "https://b.com/2",
                    "date": "2026-10",
                },
            ],
            "tips": [{"text": "보건소에 먼저 전화해 보세요.", "url": "https://b.com/2"}],
            "forms": ["신청서 https://example.go.kr/f.hwp"],
        },
    }
    monkeypatch.setattr(exchange.store, "program_get", lambda pid, select="id,guide": row)
    monkeypatch.setattr(exchange.store, "programs_update", lambda pid, fields: written.append({"id": pid, **fields}))
    monkeypatch.setattr(
        pipeline,
        "sync_community_summary",
        lambda pid, guide, name=None, slug=None: synced.append(pid) or {"action": "updated"},
    )
    return row, written, synced


def test_review_patch_replaces_only_the_review_text(monkeypatch):
    row, written, synced = _install(monkeypatch)
    out = exchange.apply_payload(
        {
            "guides": [
                {
                    "program_id": "p1",
                    "review_patch": [
                        {
                            "url": "https://b.com/1",
                            "expect": "난소 수술 앞두고 난자를 냉동한 미혼 여성의 이야기예요.",
                            "set": GOOD,
                        },
                        {"url": "https://b.com/2", "drop": True},
                    ],
                }
            ]
        }
    )
    assert out["counts"]["guides_applied"] == 1
    guide = written[0]["guide"]
    assert guide["reviews"] == [
        {
            "summary": GOOD,
            "site": "네이버 블로그",
            "url": "https://b.com/1",
            "date": "2026-11",
            "title": "원래 제목",
            "headline": "난자 냉동, 병원 여섯 번 다닌 이야기",
        }
    ]
    # 다른 칸은 그대로
    assert guide["forms"] == row["guide"]["forms"]
    assert guide["tips"] == row["guide"]["tips"]
    assert guide["quick"] == row["guide"]["quick"]
    assert synced == ["p1"]  # 게시판 글도 다시 만든다


def test_review_patch_refuses_when_text_changed(monkeypatch):
    row, written, synced = _install(monkeypatch)
    out = exchange.apply_payload(
        {
            "guides": [
                {
                    "program_id": "p1",
                    "review_patch": [{"url": "https://b.com/1", "expect": "다른 문장", "set": GOOD}],
                }
            ]
        }
    )
    assert out["counts"]["guides_applied"] == 0
    assert "reviews_changed" in out["guides"]["skipped"][0]["why"]
    assert written == [] and synced == []


def test_review_patch_refuses_third_person_replacement(monkeypatch):
    row, written, synced = _install(monkeypatch)
    out = exchange.apply_payload(
        {
            "guides": [
                {
                    "program_id": "p1",
                    "review_patch": [
                        {
                            "url": "https://b.com/1",
                            "expect": "난소 수술 앞두고 난자를 냉동한 미혼 여성의 이야기예요.",
                            "set": "어떤 여성의 이야기예요.",
                        }
                    ],
                }
            ]
        }
    )
    assert out["counts"]["guides_applied"] == 0
    assert "review_voice" in out["guides"]["skipped"][0]["why"]


def test_review_patch_unknown_url_is_skipped(monkeypatch):
    row, written, synced = _install(monkeypatch)
    out = exchange.apply_payload(
        {"guides": [{"program_id": "p1", "review_patch": [{"url": "https://b.com/9", "set": GOOD}]}]}
    )
    assert out["counts"]["guides_applied"] == 0
    assert "review_missing" in out["guides"]["skipped"][0]["why"]


def test_review_patch_dry_run_writes_nothing(monkeypatch):
    row, written, synced = _install(monkeypatch)
    # b.com/2 는 제목(headline)이 없는 옛 후기다 — 9항 개편일 이후로 적히면 제목 요구에 걸리므로 날짜를 고정한다
    _pin_today(monkeypatch)
    out = exchange.apply_payload(
        {"guides": [{"program_id": "p1", "review_patch": [{"url": "https://b.com/2", "set": GOOD}]}]}, dry_run=True
    )
    assert out["counts"]["guides_applied"] == 1
    assert written == [] and synced == []


# ── 바꾼 날(reviews_checked)을 함께 적는다 ───────────────────────
def _pin_today(monkeypatch, ymd: str = "2026-11-30") -> None:
    monkeypatch.setattr(exchange.n, "today", lambda: date.fromisoformat(ymd))


def test_review_patch_records_today_as_reviews_checked(monkeypatch):
    row, written, synced = _install(monkeypatch)
    _pin_today(monkeypatch)
    out = exchange.apply_payload(
        {"guides": [{"program_id": "p1", "review_patch": [{"url": "https://b.com/2", "set": GOOD}]}]}
    )
    assert out["counts"]["guides_applied"] == 1
    assert written[0]["guide"]["reviews_checked"] == "2026-11-30"
    assert out["guides"]["applied"][0]["reviews_checked"] == "2026-11-30"
    # 다른 칸은 그대로 — 확인일만 새로 적힌다
    assert written[0]["guide"]["quick"] == row["guide"]["quick"]


def test_review_patch_accepts_an_explicit_reviews_checked_date(monkeypatch):
    row, written, synced = _install(monkeypatch)
    _pin_today(monkeypatch)
    out = exchange.apply_payload(
        {
            "guides": [
                {
                    "program_id": "p1",
                    "reviews_checked": "2026-11-28",  # 며칠 전에 찾아본 것을 오늘 반영
                    "review_patch": [{"url": "https://b.com/2", "set": GOOD}],
                }
            ]
        }
    )
    assert out["counts"]["guides_applied"] == 1
    assert written[0]["guide"]["reviews_checked"] == "2026-11-28"


def test_review_patch_refuses_a_bad_or_future_reviews_checked_date(monkeypatch):
    row, written, synced = _install(monkeypatch)
    _pin_today(monkeypatch)
    for value, why in (("2026/11/30", "reviews_checked_invalid"), ("2026-12-09", "reviews_checked_future")):
        out = exchange.apply_payload(
            {
                "guides": [
                    {
                        "program_id": "p1",
                        "reviews_checked": value,
                        "review_patch": [{"url": "https://b.com/2", "set": GOOD}],
                    }
                ]
            }
        )
        assert out["counts"]["guides_applied"] == 0, value
        assert why in out["guides"]["skipped"][0]["why"]
    assert written == [] and synced == []


def test_review_patch_needs_headline_after_the_rule_date(monkeypatch):
    """2026-11-30 뒤에 찾아본 후기에는 제목이 있어야 한다 — 없으면 날짜만 올려 대기열에서 빼지 못한다."""
    row, written, synced = _install(monkeypatch)
    _pin_today(monkeypatch, "2026-12-02")
    # b.com/2 는 옛 후기라 headline 이 없다 — 문장만 바꾸고 날짜를 올리면 거절된다
    out = exchange.apply_payload(
        {"guides": [{"program_id": "p1", "review_patch": [{"url": "https://b.com/2", "set": GOOD}]}]}
    )
    assert out["counts"]["guides_applied"] == 0
    assert "reviews_headline_missing" in out["guides"]["skipped"][0]["why"]
    assert written == [] and synced == []

    # 제목까지 함께 보내면 반영되고, 그 글이 재수집 대상에서 빠진다
    out = exchange.apply_payload(
        {
            "guides": [
                {
                    "program_id": "p1",
                    "review_patch": [
                        {"url": "https://b.com/2", "set": GOOD, "headline": "난자 냉동하고 여섯 번 다녀왔슴"},
                        {"url": "https://b.com/1", "drop": True},
                    ],
                }
            ]
        }
    )
    assert out["counts"]["guides_applied"] == 1
    guide = written[0]["guide"]
    assert guide["reviews"][0]["headline"] == "난자 냉동하고 여섯 번 다녀왔슴"
    assert guide["reviews_checked"] == "2026-12-02"
    assert pipeline.reviews_need_recollect(guide) is False


# ── 규칙(refine_rules) 동기화 ────────────────────────────────
def test_rules_update_replaces_the_current_row(monkeypatch):
    from gov_data.core import rules as rules_mod

    state = {"version": "old12345", "text": "옛 규칙"}

    def load_rules():
        return {"source": "db", "version": state["version"], "text": state["text"]}

    def update_rules(new_text=None, old_str=None, new_str=None, note=None):
        state.update(text=new_text, version="new12345")
        return {"changed": True, "version": "new12345", "previous_version": "old12345"}

    monkeypatch.setattr(rules_mod, "load_rules", load_rules)
    monkeypatch.setattr(rules_mod, "update_rules", update_rules)

    out = exchange._apply_rules({"text": "새 규칙", "note": "9항 개편", "expect_version": "old12345"}, dry_run=False)
    assert out["changed"] is True and out["version"] == "new12345" and state["text"] == "새 규칙"

    # 그사이 누가 바꿨으면 건너뛴다
    state.update(version="other999", text="다른 규칙")
    out = exchange._apply_rules({"text": "또 새 규칙", "expect_version": "old12345"}, dry_run=False)
    assert out["changed"] is False and "rules_changed" in out["error"]
    assert state["text"] == "다른 규칙"


def test_rules_update_is_skipped_when_text_is_same(monkeypatch):
    from gov_data.core import rules as rules_mod

    monkeypatch.setattr(rules_mod, "load_rules", lambda: {"source": "db", "version": "same1234", "text": "같은 규칙"})
    out = exchange._apply_rules({"text": "같은 규칙"}, dry_run=False)
    assert out["changed"] is False and "이미 같은 내용" in out["note"]
