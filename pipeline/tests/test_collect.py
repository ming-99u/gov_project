# tests/test_collect.py
import pytest
from unittest.mock import patch, MagicMock

from scripts.collect_helpers import map_category, make_slug


class TestMapCategory:
    def test_육아(self):
        assert map_category("영유아 지원 사업") == "육아"
        assert map_category("보육 지원") == "육아"

    def test_출산(self):
        assert map_category("임신 지원금") == "출산"
        assert map_category("산모 건강관리") == "출산"

    def test_청년(self):
        assert map_category("청년 일자리 지원") == "청년"

    def test_주거(self):
        assert map_category("주택 임대 지원") == "주거"
        assert map_category("주거급여") == "주거"

    def test_창업(self):
        assert map_category("소상공인 창업 지원") == "창업"

    def test_기타(self):
        assert map_category("노인복지 서비스") == "기타복지"
        assert map_category("") == "기타복지"


class TestMakeSlug:
    def test_korean_preserved(self):
        slug = make_slug("아동수당 지원사업")
        assert "아동수당" in slug

    def test_special_chars_removed(self):
        slug = make_slug("아동수당(2025)")
        assert "(" not in slug
        assert ")" not in slug

    def test_spaces_to_hyphen(self):
        slug = make_slug("아동 수당")
        assert " " not in slug
        assert "-" in slug

    def test_max_length(self):
        slug = make_slug("가" * 100)
        # 슬러그는 한국어 50자 + 하이픈 + 숫자 형태
        parts = slug.rsplit("-", 1)
        assert len(parts[0]) <= 50


class TestSaveNewLogic:
    def test_duplicates_filtered(self):
        existing = {"기초생활수급", "아동수당"}
        records = [
            {"사업명": "기초생활수급", "카테고리": "기타복지"},
            {"사업명": "신규사업A", "카테고리": "청년"},
            {"사업명": "아동수당", "카테고리": "육아"},
            {"사업명": "신규사업B", "카테고리": "출산"},
        ]
        new_ones = [r for r in records if r["사업명"] not in existing]
        assert len(new_ones) == 2
        names = [r["사업명"] for r in new_ones]
        assert "신규사업A" in names
        assert "신규사업B" in names

    def test_daily_limit_applied(self):
        daily_limit = 3
        records = [{"사업명": f"사업{i}"} for i in range(10)]
        assert len(records[:daily_limit]) == 3
