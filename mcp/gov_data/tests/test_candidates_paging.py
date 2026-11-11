"""staging_candidates — 1000 행 제한을 넘겨 나눠 받고, 이름은 서버에서 거른다."""

from gov_data.core import store


class _Resp:
    status_code = 200

    def __init__(self, rows):
        self._rows = rows

    def json(self):
        return self._rows


class _Client:
    def __init__(self, total):
        self.total, self.calls = total, []

    def get(self, _path, params):
        self.calls.append(params)
        off, lim = int(params["offset"]), int(params["limit"])
        return _Resp([{"source_id": str(i)} for i in range(off, min(off + lim, self.total))])


def test_pages_past_1000(monkeypatch):
    c = _Client(2500)
    monkeypatch.setattr(store, "_c", lambda: c)
    monkeypatch.setattr(store, "_check", lambda r: r)
    rows = store.staging_candidates("gov24", ["normalized"], ["open"], names=["아동수당", "기초(연금)"])
    assert len(rows) == 2500 and len(c.calls) == 3
    assert c.calls[0]["or"] == "(normalized->>name.ilike.*아동수당*,normalized->>name.ilike.*기초연금*)"
