import pytest

from gov_data.core import http


@pytest.fixture(autouse=True)
def clean():
    http._used.clear()
    yield
    http._used.clear()


def test_remaining_leaves_a_margin():
    assert http.remaining("bokjiro_national") == 90  # 한도 100 의 90%
    assert http.remaining("youth") is None  # 한도를 모르는 출처는 막지 않는다


def test_calls_stop_before_the_daily_limit(monkeypatch):
    sent = []

    class Ok:
        status_code = 200

    monkeypatch.setattr(http._client, "get", lambda url, params=None: sent.append(url) or Ok())
    http.usage_restore({"bokjiro_national": (http._today(), 89)})  # 다른 실행이 오늘 이미 89회 썼다
    http.get("bokjiro_national", "https://x", {})  # 90번째는 나간다
    with pytest.raises(http.ApiError, match="한도 보호"):
        http.get("bokjiro_national", "https://x", {})
    assert len(sent) == 1  # 막힌 호출은 실제로 나가지 않는다


def test_yesterdays_count_does_not_carry_over():
    http.usage_restore({"gov24": ("2000-01-01", 9999)})
    assert http.used_today("gov24") == 0
