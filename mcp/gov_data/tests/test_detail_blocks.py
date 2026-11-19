"""상세 페이지 인터랙티브 칸 — pitfalls·year_changes·self_check_items·checklist_docs 검사와 컬럼 분리 (네트워크 없이).

규격: docs/refine-rules.md 6항 · 웹 web/lib/detail-blocks.ts (같은 모양을 읽는다).
"""

from gov_data.core import store
from gov_data.core.pipeline import clean_guide, detail_columns


def test_blocks_validated_and_kept_in_guide():
    g, errs = clean_guide(
        {
            "pitfalls": [
                {"title": "총소득을 근로소득으로만 계산", "detail": "이자·배당·연금소득까지 더해야 해요."},
                {"title": "재산에서 부채를 빼고 신고", "detail": "부채는 차감하지 않아요."},
            ],
            "year_changes": [{"item": "최저임금", "before": "10,030원", "after": "10,320원", "note": "2026년 1월부터"}],
            "self_check_items": [{"question": "만 19~34세인가요?"}, "부모와 따로 살고 있나요?"],
            "checklist_docs": ["주민등록등본 1통", "통장 사본 1부", "주민등록등본 1통"],
        }
    )
    assert errs == []
    assert [p["title"] for p in g["pitfalls"]] == ["총소득을 근로소득으로만 계산", "재산에서 부채를 빼고 신고"]
    assert g["year_changes"][0] == {"item": "최저임금", "before": "10,030원", "after": "10,320원", "note": "2026년 1월부터"}
    assert g["self_check_items"][1] == {"question": "부모와 따로 살고 있나요?"}
    assert g["checklist_docs"] == ["주민등록등본 1통", "통장 사본 1부"]  # 중복은 한 번만


def test_limits_and_shapes():
    # 함정은 3개까지 — 넘으면 자르지 않고 오류로 돌려 다시 쓰게 한다
    _, errs = clean_guide({"pitfalls": [{"title": f"함정 {i}"} for i in range(4)]})
    assert any("최대 3개" in e for e in errs)

    # 기준 변경은 무엇이 어떻게 바뀌었는지가 있어야 한다
    _, errs = clean_guide({"year_changes": [{"item": "선정기준액"}]})
    assert any("before·after·note" in e for e in errs)

    # 자가진단은 2개 이상 — 하나뿐이면 화면이 숨긴다
    _, errs = clean_guide({"self_check_items": ["만 65세 이상인가요?"]})
    assert any("2개 이상" in e for e in errs)

    # 배열이 아니거나, 길이를 넘거나, 마크업이 섞이면 오류
    _, errs = clean_guide({"checklist_docs": "주민등록등본"})
    assert any("배열" in e for e in errs)
    _, errs = clean_guide({"checklist_docs": ["가" * 130]})
    assert any("120자" in e for e in errs)
    _, errs = clean_guide({"pitfalls": [{"title": "<b>탈락</b>"}]})
    assert any("HTML" in e for e in errs)


def test_empty_blocks_are_dropped():
    g, errs = clean_guide({"pitfalls": [], "self_check_items": [], "checklist_docs": [""]})
    assert g is None and errs == []


def test_detail_columns_split_from_guide():
    guide = {
        "mistakes": ["중복 지원은 안 돼요."],
        "pitfalls": [{"title": "중복 지원", "detail": ""}],
        "year_changes": [{"item": "최저임금", "before": "10,030원", "after": "10,320원"}],
        "self_check_items": [{"question": "재직 중인가요?"}, {"question": "만 19세 이상인가요?"}],
        "checklist_docs": ["신분증"],
    }
    cols = detail_columns(guide)
    assert set(cols) == {"pitfalls", "year_changes", "self_check_items", "checklist_docs"}
    # 없는 칸은 키를 빼서 이미 채운 컬럼을 지우지 않는다
    assert detail_columns({"pitfalls": None, "mistakes": ["x"]}) == {}
    assert detail_columns(None) == {}


class _BadResp:
    status_code = 400
    text = '{"code":"PGRST204","message":"Could not find the \'pitfalls\' column of \'programs\' in the schema cache"}'


class _FakeClient:
    """022 를 아직 적용하지 않은 DB — 상세 블록 컬럼이 없어 첫 요청이 PGRST204 로 떨어진다."""

    def __init__(self):
        self.posts = []
        self.patches = []

    def post(self, path, headers=None, json=None):
        self.posts.append(json)
        return _BadResp() if any(k in row for row in json for k in store.DETAIL_COLUMNS) else _OkResp()

    def patch(self, path, params=None, headers=None, json=None):
        self.patches.append(json)
        return _BadResp() if any(k in json for k in store.DETAIL_COLUMNS) else _OkResp()


class _OkResp:
    status_code = 201
    text = ""


def test_insert_retries_without_detail_columns(monkeypatch):
    c = _FakeClient()
    monkeypatch.setattr(store, "_c", lambda: c)
    monkeypatch.setattr(store, "_detail_columns_missing", False)
    store.programs_insert([{"name": "a", "pitfalls": [{"title": "x"}]}])
    assert len(c.posts) == 2  # 첫 요청 실패 → 컬럼 뺀 요청
    assert "pitfalls" not in c.posts[1][0]
    assert store.detail_columns_missing() is True
    monkeypatch.setattr(store, "_detail_columns_missing", False)


def test_update_retries_without_detail_columns(monkeypatch):
    c = _FakeClient()
    monkeypatch.setattr(store, "_c", lambda: c)
    monkeypatch.setattr(store, "_detail_columns_missing", False)
    store.programs_update("pid", {"guide": {"pitfalls": [{"title": "x"}]}, "pitfalls": [{"title": "x"}]})
    assert len(c.patches) == 2
    assert "pitfalls" not in c.patches[1] and "guide" in c.patches[1]  # 해설은 남고 컬럼만 빠진다
    monkeypatch.setattr(store, "_detail_columns_missing", False)
