# scripts/03_publish.py
import os
import time
from datetime import date

from dotenv import load_dotenv

load_dotenv()

from lib import db
from lib.blogger import get_access_token, publish_post

ADSENSE_CLIENT = os.environ.get("ADSENSE_CLIENT_ID", "")
ADSENSE_SLOT = os.environ.get("ADSENSE_SLOT_MID", "")

AD_CODE = f"""
<div style="text-align:center;margin:24px 0">
  <ins class="adsbygoogle" style="display:block"
       data-ad-client="{ADSENSE_CLIENT}"
       data-ad-slot="{ADSENSE_SLOT}"
       data-ad-format="auto"
       data-full-width-responsive="true"></ins>
  <script>(adsbygoogle=window.adsbygoogle||[]).push({{}});</script>
</div>
"""


def inject_ads(html: str) -> str:
    return html.replace(
        '<div class="ad-slot" id="ad-mid"><!-- AdSense --></div>',
        AD_CODE,
    )


def main():
    print("=== 03_publish 시작 ===")
    ready = db.select("blog_posts", filters={"status": "ready"}, limit=20)
    print(f"발행 대상: {len(ready)}건")

    access_token = get_access_token()

    for rec in ready:
        title = rec.get("title", "")
        print(f"  발행 중: {title}")
        try:
            final_html = inject_ads(rec.get("content_html", ""))
            url = publish_post(
                access_token=access_token,
                title=title,
                html=final_html,
                labels=[rec.get("category", "")],
            )
            db.update(
                "blog_posts",
                rec["id"],
                {
                    "status":       "published",
                    "blogger_url":  url,
                    "published_at": date.today().isoformat(),
                },
            )
            print(f"  완료: {url}")
            time.sleep(1)
        except Exception as e:
            print(f"  오류 ({title}): {e}")
            db.update("blog_posts", rec["id"], {"status": "publish_error"})

    print("=== 03_publish 완료 ===")


if __name__ == "__main__":
    main()
