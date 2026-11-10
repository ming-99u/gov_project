"""programs_insert — 키 모양이 다른 행(guide·elig_* 유무)을 한 요청에 섞지 않는다 (PostgREST PGRST102)."""

from gov_data.core import store


class _Resp:
    status_code = 201

    def raise_for_status(self):
        pass


class _Client:
    def __init__(self):
        self.posts = []

    def post(self, path, headers=None, json=None):
        self.posts.append(json)
        return _Resp()


def test_rows_grouped_by_key_shape(monkeypatch):
    c = _Client()
    monkeypatch.setattr(store, "_c", lambda: c)
    monkeypatch.setattr(store, "_check", lambda r: r)
    store.programs_insert([{"name": "a"}, {"name": "b", "elig_basis": "x"}, {"name": "c"}])
    assert len(c.posts) == 2
    for batch in c.posts:
        assert len({frozenset(r) for r in batch}) == 1
    assert sum(len(b) for b in c.posts) == 3
