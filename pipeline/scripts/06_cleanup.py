"""06_cleanup.py — 마감된 지원사업 자동 삭제

deadline 컬럼이 오늘 날짜보다 이전인 programs 레코드를 삭제.
연관된 blog_posts(FK)를 먼저 삭제한 뒤 programs를 삭제.

파싱 가능한 날짜 형식:
  - YYYY-MM-DD  (예: 2025-12-31)
  - YYYY.MM.DD  (예: 2025.12.31)
  - YYYY년 MM월 DD일
  - 기간 표기   (예: 2025-01-01 ~ 2025-12-31, ~2025-12-31) → 종료일 기준
파싱 불가 값(상시, 홈페이지 확인, 빈 값 등)은 삭제하지 않음.

환경변수:
  SUPABASE_URL, SUPABASE_SERVICE_KEY
"""
import os
import re
import sys
from datetime import date, datetime

from dotenv import load_dotenv

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
load_dotenv()

from lib import db  # noqa: E402

# 날짜 파싱 패턴 (우선순위 순)
_PATTERNS = [
    # 기간 끝 날짜: "YYYY-MM-DD ~ YYYY-MM-DD" 또는 "~YYYY-MM-DD"
    (re.compile(r"[~～]\s*(\d{4})[-./](\d{1,2})[-./](\d{1,2})"), lambda m: (int(m.group(1)), int(m.group(2)), int(m.group(3)))),
    # YYYY-MM-DD / YYYY.MM.DD / YYYY/MM/DD
    (re.compile(r"(\d{4})[-./](\d{1,2})[-./](\d{1,2})$"), lambda m: (int(m.group(1)), int(m.group(2)), int(m.group(3)))),
    # YYYY년 MM월 DD일
    (re.compile(r"(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일"), lambda m: (int(m.group(1)), int(m.group(2)), int(m.group(3)))),
    # YYYYMMDD
    (re.compile(r"^(\d{4})(\d{2})(\d{2})$"), lambda m: (int(m.group(1)), int(m.group(2)), int(m.group(3)))),
]


def _parse_deadline(value: str) -> date | None:
    """deadline 문자열에서 날짜를 파싱. 파싱 실패 시 None 반환."""
    if not value or not value.strip():
        return None
    text = value.strip()
    for pattern, extractor in _PATTERNS:
        m = pattern.search(text)
        if m:
            try:
                y, mo, d = extractor(m)
                return date(y, mo, d)
            except ValueError:
                continue
    return None


def main() -> None:
    today = date.today()
    print(f"[06_cleanup] 기준일: {today} — 마감된 programs 조회 중...")

    rows = db.select(
        "programs",
        columns=["id", "deadline"],
    )
    print(f"[06_cleanup] 전체 {len(rows)}건 로드")

    expired_ids: list[str] = []
    for row in rows:
        dl = _parse_deadline(row.get("deadline") or "")
        if dl is not None and dl < today:
            expired_ids.append(row["id"])

    if not expired_ids:
        print("[06_cleanup] 삭제 대상 없음, 종료")
        return

    print(f"[06_cleanup] 삭제 대상: {len(expired_ids)}건")

    sb = db._client()

    # 1) 연관 blog_posts 먼저 삭제 (FK 제약)
    bp_res = (
        sb.table("blog_posts")
        .delete()
        .in_("program_id", expired_ids)
        .execute()
    )
    bp_count = len(bp_res.data) if bp_res.data else 0
    print(f"[06_cleanup] blog_posts 삭제: {bp_count}건")

    # 2) programs 삭제 (100건씩 배치)
    BATCH = 100
    deleted = 0
    for i in range(0, len(expired_ids), BATCH):
        chunk = expired_ids[i : i + BATCH]
        res = sb.table("programs").delete().in_("id", chunk).execute()
        deleted += len(res.data) if res.data else 0

    print(f"[06_cleanup] programs 삭제: {deleted}건 — 완료")


if __name__ == "__main__":
    main()
