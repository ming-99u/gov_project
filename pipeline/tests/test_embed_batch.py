# tests/test_embed_batch.py
from unittest.mock import MagicMock, patch

from lib import db


def _fake_client(calls):
    sb = MagicMock()

    def rpc(name, params):
        calls.append((name, params))
        res = MagicMock()
        res.execute.return_value = MagicMock(data=len(params["p_rows"]))
        return res

    sb.rpc.side_effect = rpc
    return sb


class TestSetEmbeddings:
    def test_배치당_rpc_1회(self):
        calls = []
        pairs = [(f"id{i}", [0.1, 0.2]) for i in range(450)]
        with patch.object(db, "_client", return_value=_fake_client(calls)):
            saved = db.set_embeddings(pairs, batch=200)

        assert [len(p["p_rows"]) for _, p in calls] == [200, 200, 50]
        assert saved == 450
        assert all(name == "set_embeddings" for name, _ in calls)

    def test_행_형태(self):
        calls = []
        with patch.object(db, "_client", return_value=_fake_client(calls)):
            db.set_embeddings([("abc", [0.5, 0.25])])

        assert calls[0][1]["p_rows"] == [{"id": "abc", "embedding": [0.5, 0.25]}]

    def test_빈_입력은_호출하지_않음(self):
        calls = []
        with patch.object(db, "_client", return_value=_fake_client(calls)):
            assert db.set_embeddings([]) == 0
        assert calls == []
