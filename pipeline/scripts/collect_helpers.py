# scripts/collect_helpers.py
# 01_collect.py에서 사용하는 순수 함수 모음 (테스트 가능하도록 분리)
import re
import time


def map_category(s: str) -> str:
    if re.search(r"아동|영유아|육아|보육", s):
        return "육아"
    if re.search(r"출산|임신|산모", s):
        return "출산"
    if re.search(r"청년", s):
        return "청년"
    if re.search(r"주거|주택", s):
        return "주거"
    if re.search(r"창업|사업", s):
        return "창업"
    return "기타복지"


def make_slug(name: str) -> str:
    slug = re.sub(r"[^\uAC00-\uD7A3a-zA-Z0-9\s]", "", name)
    slug = re.sub(r"\s+", "-", slug.strip())
    return f"{slug[:50]}-{int(time.time()) % 100000}"
