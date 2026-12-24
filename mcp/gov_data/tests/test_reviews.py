"""후기 후보 수집 — 네트워크 없이: 주소 변환, 본문 추출, 9항 필터."""

from datetime import date

from gov_data.core import reviews as rv

TODAY = date(2026, 11, 9)


def test_mobile_url_and_site_name():
    assert rv.mobile_url("https://blog.naver.com/abc_1/223456789012") == "https://m.blog.naver.com/abc_1/223456789012"
    assert rv.mobile_url("https://blog.naver.com/PostView.naver?blogId=abc&logNo=12345") == "https://m.blog.naver.com/abc/12345"
    assert rv.mobile_url("https://m.blog.naver.com/abc/12345") == "https://m.blog.naver.com/abc/12345"
    assert rv.mobile_url("https://x.tistory.com/77") == "https://x.tistory.com/77"
    assert rv.site_name("https://m.blog.naver.com/a/1") == "네이버 블로그"
    assert rv.site_name("https://x.tistory.com/77") == "티스토리"
    assert rv.site_name("https://brunch.co.kr/@a/1") == "브런치"


def test_clean_title():
    assert rv.clean_title("제주 <b>청년 이사비</b> 신청 후기 &amp; 꿀팁") == "제주 청년 이사비 신청 후기 & 꿀팁"


SE_HTML = """<html><head><script>var x=1</script><style>.a{}</style></head><body>
<div class="header">메뉴 로그인</div>
<div class="se-main-container">
  <div class="se-component"><p class="se-text-paragraph">정부24에서 <b>신청했</b>어요.</p>
  <p>2주 만에 입금 받았습니다.<br>영수증은 미리 챙기세요.</p>
  <script>trackme()</script></div>
  <ul><li>사다리차 영수증</li><li>통장 사본</li></ul>
</div>
<div class="footer">댓글 공감</div></body></html>"""


def test_extract_text_prefers_editor_container_and_skips_scripts():
    t = rv.extract_text(SE_HTML)
    assert "정부24에서 신청했어요." in t
    assert "2주 만에 입금 받았습니다." in t
    assert "사다리차 영수증" in t and "통장 사본" in t
    assert "trackme" not in t and "var x" not in t
    assert "메뉴 로그인" not in t and "댓글 공감" not in t


def test_extract_text_falls_back_to_body():
    t = rv.extract_text("<html><body><p>그냥 글</p><script>no()</script></body></html>")
    assert t == "그냥 글"


def test_classify_filters():
    recent = {"title": "이사비 신청 후기", "description": "", "link": "https://blog.naver.com/a/1", "postdate": "20260601"}
    body = "정부24에서 신청했고 2주 만에 입금 받았어요. " * 10
    c = rv.classify(recent, body, TODAY)
    assert c["excluded_reason"] is None and c["experience"] is True and c["date"] == "2026-06"

    old = {**recent, "postdate": "20240101"}
    assert "2년 넘은" in rv.classify(old, body, TODAY)["excluded_reason"]

    sponsored = rv.classify(recent, body + " 본 포스팅은 업체로부터 소정의 원고료를 제공받아 작성했습니다.", TODAY)
    assert sponsored["sponsored"] is True and "협찬" in sponsored["excluded_reason"]

    official = {**recent, "link": "https://www.jeju.go.kr/news/1"}
    assert "공식" in rv.classify(official, body, TODAY)["excluded_reason"]

    short = rv.classify(recent, "짧은 글", TODAY)
    assert "짧음" in short["excluded_reason"]


def test_queries_add_region_once():
    assert rv.queries_for("신혼부부 주택자금 대출이자 지원", "음성군")[0] == '"음성군 신혼부부 주택자금 대출이자 지원" 후기'
    assert rv.queries_for("충주시 다자녀 입학지원금", "충주시")[1] == "충주시 다자녀 입학지원금 신청 후기"
    assert len(rv.queries_for("부모급여")) == 3


def test_relevant_needs_program_words():
    name = "청년미래센터 자기돌봄비"
    assert rv.relevant(name, "가족돌봄청년 지원금", "청년미래센터에서 상담 뒤 자기돌봄비를 받았어요")
    assert rv.relevant(name, "자기돌봄비 후기", "신청하고 한 달 걸렸어요")  # 절반이면 통과
    assert not rv.relevant(name, "설교2", "주일 아침 예배에 관한 일입니다")
    assert rv.relevant("", "아무 글", "본문")  # 낱말이 없으면 거르지 않는다


def test_search_blog_follows_api_hub_spec(monkeypatch):
    """NAVER API HUB 스펙(2027-01-25 16:00 KST~): display 최대 20 — 넘으면 오류, sort=date 없음."""
    import httpx

    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(dict(request.url.params))
        return httpx.Response(200, json={"items": []})

    monkeypatch.setattr(rv, "_credentials", lambda: ("cid", "secret"))
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        rv.search_blog("부모급여 후기", display=50, sort="date", client=client)
    assert seen["display"] == "20"
    assert seen["sort"] == "sim"

    seen.clear()
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        rv.search_blog("부모급여 후기", client=client)
    assert seen["display"] == "10"  # 기본값은 그대로
    assert seen["sort"] == "sim"
    assert "start" not in seen
