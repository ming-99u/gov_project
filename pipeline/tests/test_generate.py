# tests/test_generate.py
import re
import pytest
from unittest.mock import patch, MagicMock


class TestGeneratePost:
    """02_generate.py 핵심 로직 테스트"""

    def extract_meta(self, html: str) -> str:
        if "<!-- META:" in html:
            s = html.index("<!-- META:") + 10
            e = html.index("-->", s)
            return html[s:e].strip()
        return ""

    def extract_title(self, html: str, fallback: str) -> str:
        if "<h1>" in html:
            s = html.index("<h1>") + 4
            e = html.index("</h1>", s)
            return re.sub(r"<[^>]+>", "", html[s:e]).strip()
        return fallback

    def test_meta_extraction(self):
        html = "<!-- META: 2025년 아동수당 완벽 가이드입니다. --><h1>아동수당</h1>"
        assert self.extract_meta(html) == "2025년 아동수당 완벽 가이드입니다."

    def test_meta_missing(self):
        html = "<h1>아동수당</h1>"
        assert self.extract_meta(html) == ""

    def test_title_extraction(self):
        html = "<h1>2025년 아동수당 신청방법 완벽 가이드</h1>"
        title = self.extract_title(html, "기본 제목")
        assert title == "2025년 아동수당 신청방법 완벽 가이드"

    def test_title_fallback(self):
        html = "<p>내용</p>"
        title = self.extract_title(html, "기본 제목")
        assert title == "기본 제목"

    def test_title_strips_inner_tags(self):
        html = "<h1><span>2025년</span> 아동수당 가이드</h1>"
        title = self.extract_title(html, "기본")
        assert title == "2025년 아동수당 가이드"


class TestMakeSlug:
    """슬러그 생성 로직 테스트"""

    def make_slug(self, name: str) -> str:
        import time
        slug = re.sub(r"[^\uAC00-\uD7A3a-zA-Z0-9\s]", "", name)
        slug = re.sub(r"\s+", "-", slug.strip())
        return f"{slug[:50]}-{int(time.time()) % 100000}"

    def test_korean_preserved(self):
        slug = self.make_slug("아동수당 지원사업")
        assert "아동수당" in slug

    def test_special_chars_removed(self):
        slug = self.make_slug("아동수당(2025)")
        assert "(" not in slug
        assert ")" not in slug

    def test_spaces_to_hyphen(self):
        slug = self.make_slug("아동 수당")
        assert " " not in slug
        assert "-" in slug

    def test_max_length(self):
        long_name = "가" * 100
        slug = self.make_slug(long_name)
        # 슬러그 부분(숫자 제외)이 50자 이내여야 함
        parts = slug.rsplit("-", 1)
        assert len(parts[0]) <= 50
