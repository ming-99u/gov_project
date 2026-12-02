"""IndexNow 색인 알림 — 주소·키 처리와 실패 시 동작 (네트워크 없이 확인)."""

from __future__ import annotations

import json

from gov_data import indexnow


def test_absolute_urls_uses_host_and_keeps_absolute():
    urls = indexnow.absolute_urls(["/post/abc", "post/def", "https://example.com/x"], host="gov.example.com")
    assert urls == [
        "https://gov.example.com/post/abc",
        "https://gov.example.com/post/def",
        "https://example.com/x",
    ]


def test_absolute_urls_drops_blank():
    assert indexnow.absolute_urls(["", "  "], host="gov.example.com") == []


def test_host_from_env(monkeypatch):
    monkeypatch.setenv("INDEXNOW_HOST", "gov.mmooaa.com")
    assert indexnow.indexnow_host() == "gov.mmooaa.com"
    monkeypatch.delenv("INDEXNOW_HOST")
    monkeypatch.setenv("SITE_URL", "https://gov.mmiinngg.com/")
    assert indexnow.indexnow_host() == "gov.mmiinngg.com"


def test_key_default_and_off_switch(monkeypatch):
    monkeypatch.delenv("INDEXNOW_KEY", raising=False)
    assert indexnow.indexnow_key() == indexnow.DEFAULT_KEY
    monkeypatch.setenv("INDEXNOW_KEY", "")
    assert indexnow.indexnow_key() == indexnow.DEFAULT_KEY  # 빈 값은 기본 키
    monkeypatch.setenv("INDEXNOW_KEY", "off")
    assert indexnow.indexnow_key() == ""  # 끄기
    monkeypatch.setenv("INDEXNOW_KEY", "abc123")
    assert indexnow.indexnow_key() == "abc123"  # 직접 넣은 키


def test_payload_shape():
    payload = indexnow.build_payload(["https://gov.example.com/post/a"], key="k" * 32, host="gov.example.com")
    assert payload["host"] == "gov.example.com"
    assert payload["key"] == "k" * 32
    assert payload["keyLocation"] == f"https://gov.example.com/{'k' * 32}.txt"
    assert payload["urlList"] == ["https://gov.example.com/post/a"]
    json.dumps(payload)  # JSON 으로 보낼 수 있어야 한다


def test_submit_skips_without_urls(monkeypatch):
    monkeypatch.setenv("INDEXNOW_KEY", "k" * 32)
    assert indexnow.submit([])["skipped"] == "no_urls"


def test_submit_skips_without_key(monkeypatch):
    monkeypatch.setenv("INDEXNOW_KEY", "off")
    out = indexnow.submit(["/post/a"])
    assert out["sent"] == 0 and out["skipped"] == "no_key"


def test_submit_dry_run_sends_nothing(monkeypatch):
    monkeypatch.setenv("INDEXNOW_KEY", "k" * 32)
    out = indexnow.submit(["/post/a", "/post/b"], dry_run=True)
    assert out["sent"] == 0 and out["would_send"] == 2 and out["dry_run"] is True


def test_submit_sends_batches(monkeypatch):
    monkeypatch.setenv("INDEXNOW_KEY", "k" * 32)
    for name in ("INDEXNOW_HOST", "SITE_URL", "NEXT_PUBLIC_URL"):
        monkeypatch.delenv(name, raising=False)

    class Res:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    calls = []

    def fake_urlopen(req, timeout=10.0):  # noqa: ANN001
        calls.append(json.loads(req.data.decode("utf-8")))
        return Res()

    monkeypatch.setattr(indexnow.urllib.request, "urlopen", fake_urlopen)
    out = indexnow.submit(["/post/a", "/post/b"])
    assert out["sent"] == 2 and out["ok"] == 1
    assert calls[0]["urlList"] == [
        "https://gov.mmiinngg.com/post/a",
        "https://gov.mmiinngg.com/post/b",
    ]


def test_submit_reports_http_error_without_raising(monkeypatch):
    monkeypatch.setenv("INDEXNOW_KEY", "k" * 32)

    def fake_urlopen(req, timeout=10.0):  # noqa: ANN001
        raise indexnow.urllib.error.HTTPError(
            url="https://api.indexnow.org/indexnow",
            code=403,
            msg="Forbidden",
            hdrs=None,
            fp=__import__("io").BytesIO(b"wrong key location"),
        )

    monkeypatch.setattr(indexnow.urllib.request, "urlopen", fake_urlopen)
    out = indexnow.submit(["/post/a"])
    assert out["sent"] == 1 and out["ok"] == 0 and out["failed"] == 1
    assert out["status"][0]["status"] == 403
