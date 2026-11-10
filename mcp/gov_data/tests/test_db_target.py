"""GOV_DATA_DB 로 대상 DB(운영/프리뷰)를 고른다 — 프리뷰면 PREVIEW_SUPABASE_* 를 읽는다."""

import pytest

from gov_data.core import config


@pytest.fixture(autouse=True)
def _env(monkeypatch):
    config._loaded = True  # .env 파일을 읽지 않게
    monkeypatch.setenv("SUPABASE_URL", "https://prod.example")
    monkeypatch.setenv("SUPABASE_SERVICE_KEY", "prod-key")
    monkeypatch.setenv("PREVIEW_SUPABASE_URL", "https://preview.example")
    monkeypatch.setenv("PREVIEW_SUPABASE_SERVICE_KEY", "preview-key")
    monkeypatch.setenv("GOV_API_KEY", "same-either-way")
    monkeypatch.delenv("GOV_DATA_DB", raising=False)
    yield
    config._loaded = False


def test_default_is_prod():
    assert config.db_target() == "prod"
    assert config.env("SUPABASE_URL") == "https://prod.example"
    assert config.env("SUPABASE_SERVICE_KEY") == "prod-key"


def test_preview_switches_only_db_keys(monkeypatch):
    monkeypatch.setenv("GOV_DATA_DB", "preview")
    assert config.db_target() == "preview"
    assert config.env("SUPABASE_URL") == "https://preview.example"
    assert config.env("SUPABASE_SERVICE_KEY") == "preview-key"
    assert config.env("GOV_API_KEY") == "same-either-way"  # 공공 API 키는 공통


def test_preview_without_keys_errors(monkeypatch):
    monkeypatch.setenv("GOV_DATA_DB", "preview")
    monkeypatch.delenv("PREVIEW_SUPABASE_URL")
    with pytest.raises(RuntimeError, match="PREVIEW_SUPABASE_URL"):
        config.require("SUPABASE_URL")


def test_unknown_target_errors(monkeypatch):
    monkeypatch.setenv("GOV_DATA_DB", "staging")
    with pytest.raises(RuntimeError, match="GOV_DATA_DB"):
        config.db_target()
