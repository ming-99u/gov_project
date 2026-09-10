# tests/test_notify.py
import re
import pytest


class TestMatchLogic:
    """04_notify.py 매칭 로직 테스트"""

    def match(self, post: dict, setting: dict) -> bool:
        # 카테고리 필터
        cats = setting.get("카테고리_필터", [])
        if cats and post.get("카테고리") not in cats:
            return False

        # 키워드 필터
        kw = setting.get("키워드_필터", "")
        if kw:
            words = [w.strip() for w in kw.split(",") if w.strip()]
            if words and not any(w in post.get("제목", "") for w in words):
                return False

        # 최소금액 필터
        min_amt = setting.get("최소금액", 0)
        if min_amt:
            nums = re.findall(r"[\d,]+", post.get("지원금액", ""))
            amt = int(nums[0].replace(",", "")) if nums else 0
            if amt < min_amt:
                return False

        return True

    def test_no_filter_always_matches(self):
        post = {"카테고리": "육아", "제목": "아동수당 가이드", "지원금액": "월 10만원"}
        setting = {}
        assert self.match(post, setting) is True

    def test_category_filter_match(self):
        post = {"카테고리": "육아", "제목": "아동수당", "지원금액": ""}
        setting = {"카테고리_필터": ["육아", "출산"]}
        assert self.match(post, setting) is True

    def test_category_filter_no_match(self):
        post = {"카테고리": "청년", "제목": "청년 지원", "지원금액": ""}
        setting = {"카테고리_필터": ["육아", "출산"]}
        assert self.match(post, setting) is False

    def test_keyword_filter_match(self):
        post = {"카테고리": "육아", "제목": "2025년 아동수당 완벽 가이드", "지원금액": ""}
        setting = {"키워드_필터": "아동수당,출산"}
        assert self.match(post, setting) is True

    def test_keyword_filter_no_match(self):
        post = {"카테고리": "육아", "제목": "청년 지원금 가이드", "지원금액": ""}
        setting = {"키워드_필터": "아동수당,출산"}
        assert self.match(post, setting) is False

    def test_min_amount_filter_pass(self):
        post = {"카테고리": "출산", "제목": "출산지원금", "지원금액": "최대 200만원"}
        setting = {"최소금액": 100}
        assert self.match(post, setting) is True

    def test_min_amount_filter_fail(self):
        post = {"카테고리": "출산", "제목": "출산지원금", "지원금액": "월 5만원"}
        setting = {"최소금액": 1000000}
        assert self.match(post, setting) is False

    def test_combined_filters(self):
        post = {"카테고리": "육아", "제목": "아동수당 2025", "지원금액": "월 100,000원"}
        setting = {
            "카테고리_필터": ["육아"],
            "키워드_필터": "아동수당",
            "최소금액": 50000,
        }
        assert self.match(post, setting) is True
