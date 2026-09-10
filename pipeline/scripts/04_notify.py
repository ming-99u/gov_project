# scripts/04_notify.py
import os
import re
from datetime import date

from dotenv import load_dotenv

load_dotenv()

from lib import db
from lib.resend_client import send_email
from lib.aligo_client import send_sms

SITE_DOMAIN = os.environ["SITE_DOMAIN"]  # 예: bokji-alimi.com (프로토콜 제외)


def match(post: dict, setting: dict) -> bool:
    """포스트가 회원 알림 설정 조건에 부합하는지 판단"""
    cats = setting.get("category_filter") or []
    if cats and post.get("category") not in cats:
        return False

    kw = setting.get("keyword_filter", "")
    if kw:
        words = [w.strip() for w in kw.split(",") if w.strip()]
        if words and not any(w in post.get("title", "") for w in words):
            return False

    min_amt = setting.get("min_amount", 0)
    if min_amt:
        nums = re.findall(r"[\d,]+", post.get("amount", ""))
        amt = int(nums[0].replace(",", "")) if nums else 0
        if amt < min_amt:
            return False

    return True


def email_html(post: dict) -> str:
    colors = {
        "출산": "#e91e8c",
        "육아": "#10b981",
        "청년": "#3b82f6",
        "주거": "#f59e0b",
        "창업": "#7c3aed",
        "기타복지": "#64748b",
    }
    c = colors.get(post.get("category", "기타복지"), "#64748b")
    url = f"https://{SITE_DOMAIN}/post/{post.get('slug', '')}"
    return f"""
<div style="font-family:sans-serif;max-width:600px;margin:0 auto">
  <div style="background:{c};padding:28px;border-radius:12px;color:#fff">
    <p style="font-size:12px;opacity:.8;margin:0 0 8px">{post.get("category", "")}</p>
    <h1 style="font-size:20px;margin:0 0 8px">{post.get("title", "")}</h1>
    <p style="font-size:14px;opacity:.9;margin:0">{post.get("amount", "")}</p>
  </div>
  <div style="padding:20px">
    <p>{post.get("meta_description", "")}</p>
    <a href="{url}" style="background:{c};color:#fff;padding:12px 24px;
       border-radius:8px;text-decoration:none;display:inline-block;margin-top:16px">
      자세히 보기 →</a>
  </div>
</div>"""


def main():
    print("=== 04_notify 시작 ===")
    today = date.today().isoformat()
    new_posts = db.select(
        "blog_posts",
        filters={"status": "published", "published_at": today},
    )

    if not new_posts:
        print("오늘 신규 포스트 없음 — 알림 생략")
        return

    print(f"신규 포스트: {len(new_posts)}건")
    settings = db.select("alert_settings", filters={"active": True})
    sent = 0

    for sf in settings:
        mid = sf.get("member_id")
        if not mid:
            continue

        members = db.select("members", filters={"id": mid})
        if not members:
            continue
        mf = members[0]

        matched = [p for p in new_posts if match(p, sf)]
        if not matched:
            continue

        # 이메일
        if sf.get("email_receive") and mf.get("email_notify") and mf.get("email"):
            for post in matched[:3]:
                try:
                    send_email(
                        to=mf["email"],
                        subject=f"[복지알리미] {post['title']}",
                        html=email_html(post),
                    )
                    sent += 1
                except Exception as e:
                    print(f"  이메일 오류 ({mf['email']}): {e}")

        # SMS
        if sf.get("sms_receive") and mf.get("sms_notify") and mf.get("phone"):
            pf = matched[0]
            msg = (
                f"[복지알리미] {pf.get('title', '')[:30]}... "
                f"{pf.get('amount', '')} "
                f"{SITE_DOMAIN}/post/{pf.get('slug', '')}"
            )
            try:
                send_sms(to=mf["phone"], message=msg[:90])
                sent += 1
            except Exception as e:
                print(f"  SMS 오류 ({mf['phone']}): {e}")

        db.update("alert_settings", sf["id"], {"last_notified_at": today})

    print(f"알림 발송 완료: {sent}건")
    print("=== 04_notify 완료 ===")


if __name__ == "__main__":
    main()
