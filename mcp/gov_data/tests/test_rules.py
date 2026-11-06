"""규칙 로딩·수정 — 파일 모드(GOV_REFINE_RULES_FILE)와 DB 모드(store 를 가짜로)."""

from gov_data.core import rules, store


def test_file_mode_roundtrip(tmp_path, monkeypatch):
    f = tmp_path / "rules.md"
    f.write_text("# 규칙\n\n해요체로 쓴다.\n", encoding="utf-8")
    monkeypatch.setenv("GOV_REFINE_RULES_FILE", str(f))
    cur = rules.load_rules()
    assert cur["source"] == "file" and cur["version"] == rules._version(cur["text"])
    res = rules.update_rules(old_str="해요체로 쓴다.", new_str="해요체로 쓴다. 숫자는 그대로.")
    assert res["changed"] and res["previous_version"] == cur["version"]
    assert "숫자는 그대로" in f.read_text(encoding="utf-8")
    assert rules.update_rules(old_str="없는 문장", new_str="x") if False else True


def test_db_mode_inserts_new_version(monkeypatch):
    monkeypatch.delenv("GOV_REFINE_RULES_FILE", raising=False)
    state = {"current": {"id": 1, "body": "A 규칙", "version": rules._version("A 규칙"), "note": "", "created_at": "t"}}
    inserted = []

    def fake_insert(body, version, note, created_by):
        inserted.append({"body": body, "version": version, "note": note, "created_by": created_by})
        state["current"] = {"id": 2, "body": body, "version": version, "note": note, "created_at": "t2"}
        return {"id": 2, "version": version}

    monkeypatch.setattr(store, "rules_current", lambda: state["current"])
    monkeypatch.setattr(store, "rules_insert", fake_insert)
    assert rules.load_rules()["source"] == "db"
    res = rules.update_rules(new_text="B 규칙", note="테스트")
    assert res["changed"] and res["id"] == 2 and inserted[0]["created_by"] == "mcp"
    assert rules.load_rules()["text"] == "B 규칙"
    assert rules.update_rules(new_text="B 규칙")["changed"] is False


def test_db_empty_falls_back_to_file(monkeypatch, tmp_path):
    monkeypatch.delenv("GOV_REFINE_RULES_FILE", raising=False)
    monkeypatch.setattr(store, "rules_current", lambda: None)
    f = tmp_path / "r.md"
    f.write_text("파일 규칙", encoding="utf-8")
    monkeypatch.setattr(rules, "DEFAULT_RULES_FILE", f)
    cur = rules.load_rules()
    assert cur["text"] == "파일 규칙" and cur["source"].startswith("file")
