# scripts/02_generate.py
import os
import re
import time
from datetime import date
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

from lib import db
from lib.claude_client import generate_text

DAILY_LIMIT = 10  # 하루 최대 생성 건수 (API 비용 조절)
SYSTEM_PROMPT = Path("prompts/blog_system.txt").read_text(encoding="utf-8")


def _has_api_key() -> bool:
    key = os.environ.get("ANTHROPIC_API_KEY", "")
    return bool(key) and key != "dummy"


def _passthrough_post(program: dict) -> dict:
    """API 키 없을 때: 수집한 content_html을 그대로 블로그 포스트로 저장."""
    year  = date.today().year
    name  = program.get("name", "")
    title = f"{year}년 {name} 안내"
    html  = program.get("content_html", "") or f"<p>{program.get('target', '')}</p>"
    return {"html": html, "title": title, "meta": ""}


def generate_post(program: dict) -> dict:
    if not _has_api_key():
        print("  [API 키 없음] content_html 그대로 저장 (passthrough)")
        return _passthrough_post(program)

    raw_html = program.get("content_html", "")
    raw_text = re.sub(r"<[^>]+>", " ", raw_html).strip() if raw_html else ""
    raw_text = re.sub(r"\s{2,}", " ", raw_text)[:2000]

    region_line = ""
    region = " ".join(filter(None, [program.get("region", ""), program.get("district", "")]))
    if region:
        region_line = f"지역: {region}"

    user_msg = (
        f"사업명: {program.get('name', '')}\n"
        f"카테고리: {program.get('category', '')}\n"
        + (f"{region_line}\n" if region_line else "")
        + f"지원대상: {program.get('target', '')}\n"
        f"지원금액: {program.get('amount', '')}\n"
        f"신청방법: {program.get('apply_method', '')}\n"
        f"마감일: {program.get('deadline', '상시')}\n"
        f"공식URL: {program.get('url', '')}"
        + (f"\n\n[원문 내용]\n{raw_text}" if raw_text else "")
    )
    html = generate_text(system=SYSTEM_PROMPT, user_message=user_msg)

    meta = ""
    if "<!-- META:" in html:
        s = html.index("<!-- META:") + 10
        e = html.index("-->", s)
        meta = html[s:e].strip()

    year = date.today().year
    title = f"{year}년 {program.get('name', '')} 신청방법 완벽 가이드"
    if "<h1>" in html:
        s = html.index("<h1>") + 4
        e = html.index("</h1>", s)
        title = re.sub(r"<[^>]+>", "", html[s:e]).strip()

    return {"html": html, "title": title, "meta": meta}


def make_slug(name: str) -> str:
    slug = re.sub(r"[^\uAC00-\uD7A3a-zA-Z0-9\s]", "", name)
    slug = re.sub(r"\s+", "-", slug.strip())
    return f"{slug[:50]}-{int(time.time()) % 100000}"


def main():
    print("=== 02_generate 시작 ===")
    drafts = db.select(
        "programs",
        filters={"status": "draft"},
        limit=DAILY_LIMIT,
        order_by="name",
        ascending=False,
    )
    print(f"처리 대상: {len(drafts)}건")

    for rec in drafts:
        name = rec.get("name", "Unknown")
        print(f"  생성 중: {name}")
        try:
            result = generate_post(rec)
            slug = make_slug(name)
            db.insert(
                "blog_posts",
                {
                    "title":            result["title"],
                    "slug":             slug,
                    "content_html":     result["html"],
                    "meta_description": result["meta"],
                    "category":         rec.get("category", ""),
                    "amount":           rec.get("amount", ""),
                    "target":           rec.get("target", ""),
                    "url":              rec.get("url", ""),
                    "status":           "ready",
                    "program_id":       rec["id"],
                },
            )
            db.update("programs", rec["id"], {"status": "published"})
            print(f"  완료: {result['title']}")
            time.sleep(2)
        except Exception as e:
            print(f"  오류 ({name}): {e}")
            db.update("programs", rec["id"], {"status": "error"})

    print("=== 02_generate 완료 ===")


if __name__ == "__main__":
    main()
