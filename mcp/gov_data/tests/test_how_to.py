"""작업 절차(how_to) — 예전 Desktop 스킬 본문을 도구가 준다. 절차가 없는 도구를 가리키지 않는지도 본다."""

from __future__ import annotations

import inspect
import re

from gov_data import server


def tool_names() -> set[str]:
    # @tool 은 functools.wraps 를 쓰므로 서버 모듈의 공개 함수 가운데 __wrapped__ 가 있는 것이 도구다
    return {name for name, fn in inspect.getmembers(server, inspect.isfunction) if hasattr(fn, "__wrapped__")}


def test_topics_and_unknown_topic():
    for topic in ("refine", "daily"):
        out = server.how_to(topic)
        assert out["topic"] == topic and len(out["text"]) > 1000
        assert not out["text"].startswith("---"), "스킬 머리말(front matter)은 뗀다"
    bad = server.how_to("../server")
    assert "error" in bad and bad["topics"] == ["daily", "refine"]


def test_every_tool_call_in_the_text_exists():
    names = tool_names()
    assert {"how_to", "staging_next", "guide_save", "source_refill"} <= names
    for topic in ("refine", "daily"):
        called = set(re.findall(r"`([a-z_]+)\(", server.how_to(topic)["text"]))
        assert called - names == set(), f"{topic}: 없는 도구를 부르라고 적혀 있다"


def test_queue_carries_how_to_with_rules(monkeypatch):
    monkeypatch.setattr(server.pipeline, "staging_next", lambda *a, **k: {"items": []})
    monkeypatch.setattr(server.r, "load_rules", lambda: {"version": 1, "text": "규칙"})
    assert server.staging_next()["how_to"] == server.how_to("refine")["text"]
    assert "how_to" not in server.staging_next(include_rules=False)
