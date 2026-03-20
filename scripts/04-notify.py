"""
scripts/04-notify.py
신규 발행 포스트를 감지하여 회원 알림설정에 맞게 이메일/SMS 발송
"""
import os
import re
import sys
from datetime import date

from dotenv import load_dotenv

load_dotenv()

# 로컬 lib 경로 추가
sys.path.insert(0, os.path.dirname(__file__))

from lib.airtable import fetch_records, update_record
from lib.resend_client import send_email
from lib.aligo_client import send_sms


COLOR_MAP = {
    "출산": "#e91e8c",
    "육아": "#10b981",
    "청년": "#3b82f6",
    "주거": "#f59e0b",
    "창업": "#7c3aed",
    "기타복지": "#64748b",
}


def match_member(post: dict, setting: dict) -> bool:
    """회원 알림설정과 포스트 매칭 여부 판단"""
    # 카테고리 필터
    cat_filter = setting.get("카테고리_필터", [])
    if cat_filter and post.get("카테고리") not in cat_filter:
        return False

    # 키워드 필터 (쉼표 구분)
    kw_filter = setting.get("키워드_필터", "")
    if kw_filter:
        keywords = [k.strip() for k in kw_filter.split(",") if k.strip()]
        title = post.get("제목", "")
        if not any(kw in title for kw in keywords):
            return False

    # 최소금액 필터
    min_amt = setting.get("최소금액", 0) or 0
    if min_amt:
        nums = re.findall(r"[\d,]+", post.get("지원금액", ""))
        amt = int(nums[0].replace(",", "")) if nums else 0
        if amt < min_amt:
            return False

    return True


def build_email_html(post: dict) -> str:
    """이메일용 HTML 생성"""
    color = COLOR_MAP.get(post.get("카테고리", "기타복지"), "#64748b")
    site_url = os.environ.get("NEXT_PUBLIC_URL", "https://bokji-alimi.com")
    slug = post.get("슬러그", "")
    return f"""
<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{post.get('제목', '')}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
  <div style="max-width:600px;margin:40px auto;background:white;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)">
    <!-- 헤더 -->
    <div style="background:{color};padding:32px;color:white">
      <span style="font-size:12px;opacity:0.85;font-weight:600;letter-spacing:0.5px;text-transform:uppercase">{post.get('카테고리', '')}</span>
      <h1 style="font-size:20px;font-weight:700;margin:10px 0 8px;line-height:1.4">{post.get('제목', '')}</h1>
      <p style="font-size:15px;opacity:0.9;margin:0;font-weight:600">{post.get('지원금액', '')}</p>
    </div>
    <!-- 본문 -->
    <div style="padding:28px 32px">
      <p style="font-size:15px;color:#4b5563;line-height:1.7;margin:0 0 24px">{post.get('메타설명', '')}</p>
      <a href="{site_url}/post/{slug}"
         style="background:{color};color:white;padding:14px 28px;border-radius:10px;text-decoration:none;display:inline-block;font-weight:600;font-size:15px">
        자세히 보기 →
      </a>
    </div>
    <!-- 푸터 -->
    <div style="padding:20px 32px;background:#f8fafc;border-top:1px solid #e5e7eb">
      <p style="font-size:12px;color:#9ca3af;margin:0;text-align:center">
        복지알리미 | 알림 설정 변경은 <a href="{site_url}/mypage" style="color:{color}">마이페이지</a>에서
      </p>
    </div>
  </div>
</body>
</html>
    """.strip()


def main():
    today = date.today().isoformat()

    # 오늘 발행된 포스트 조회
    new_posts = fetch_records(
        "블로그포스트",
        filter=f"AND({{발행상태}}='published',{{발행일}}='{today}')",
    )

    if not new_posts:
        print("오늘 신규 포스트 없음")
        return

    print(f"신규 포스트: {len(new_posts)}건")

    # 활성 알림 설정 전체 조회
    settings = fetch_records("AlertSettings", filter="{활성상태}=TRUE()")
    print(f"활성 알림 설정: {len(settings)}건")

    sent_count = 0

    for setting in settings:
        sf = setting["fields"]
        member_ids = sf.get("연결_회원", [])
        if not member_ids:
            continue

        # 회원 정보 조회
        members = fetch_records(
            "Members", filter=f"RECORD_ID()='{member_ids[0]}'"
        )
        if not members:
            continue
        mf = members[0]["fields"]

        # 비활성 회원 제외
        if not mf.get("활성상태"):
            continue

        # 포스트별 매칭 확인
        matched = [p for p in new_posts if match_member(p["fields"], sf)]
        if not matched:
            continue

        # 이메일 발송 (최대 3개)
        if sf.get("이메일수신") and mf.get("이메일알림") and mf.get("이메일"):
            for post in matched[:3]:
                pf = post["fields"]
                try:
                    send_email(
                        to=mf["이메일"],
                        subject=f"[복지알리미] {pf.get('제목', '')}",
                        html=build_email_html(pf),
                    )
                    sent_count += 1
                    print(f"  이메일 발송: {mf['이메일']} → {pf.get('제목', '')[:30]}")
                except Exception as e:
                    print(f"  이메일 발송 실패: {e}")

        # SMS 발송 (1개만)
        if sf.get("SMS수신") and mf.get("SMS알림") and mf.get("전화번호"):
            pf = matched[0]["fields"]
            site_url = os.environ.get("NEXT_PUBLIC_URL", "https://bokji-alimi.com")
            msg = (
                f"[복지알리미] {pf.get('제목', '')[:30]}... "
                f"{pf.get('지원금액', '')} "
                f"{site_url}/post/{pf.get('슬러그', '')}"
            )
            try:
                send_sms(to=mf["전화번호"], message=msg[:90])
                sent_count += 1
                print(f"  SMS 발송: {mf['전화번호']}")
            except Exception as e:
                print(f"  SMS 발송 실패: {e}")

        # 마지막 알림 시각 업데이트
        update_record("AlertSettings", setting["id"], {"마지막알림": today})

    print(f"\n알림 발송 완료: {sent_count}건")


if __name__ == "__main__":
    main()
