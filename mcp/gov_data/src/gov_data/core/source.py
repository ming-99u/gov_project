"""원문 전문 — 조각(part)과 확인표(receipt).

첨부에서 뽑은 본문을 자르지 않고 저장하고(program_sources, migration 036), AI 는 그것을 조각으로 끊어
**끝까지** 읽은 뒤 쓴다. 조각마다 확인표가 붙고, 저장 도구는 모든 조각의 확인표가 순서대로 왔을 때만 받는다.
이름·동작은 자매 저장소(edu·home·biz)의 source.py 와 같다. DB·네트워크를 쓰지 않는 순수 계산이다.
"""

from __future__ import annotations

import hashlib

PART_CHARS = 15_000  # 조각 하나의 글자 수
# 폭주 방지 상한 — 평소에는 닿지 않는다. 닿으면 파일 meta 에 truncated 를 남긴다
MAX_FILES = 12
MAX_TEXT_CHARS = 300_000  # 파일 하나
MAX_ATTACHMENT_CHARS = 600_000  # 한 글의 합계
REFILL_TRIES = 3  # 리필 ① 이 못 읽은 파일을 받아 보는 횟수 — 이만큼 실패하면 못 읽는 파일로 굳힌다


def split(text: str) -> list[str]:
    """줄 경계에서 PART_CHARS 이하로 나눈다. 한 줄이 더 길면 그 줄만 강제로 끊는다. 이어 붙이면 원문과 같다."""
    if not text.strip():
        return []
    out: list[str] = []
    buf = ""
    for line in text.splitlines(keepends=True):
        if len(buf) + len(line) > PART_CHARS and buf:
            out.append(buf)
            buf = ""
        while len(line) > PART_CHARS:
            out.append(line[:PART_CHARS])
            line = line[PART_CHARS:]
        buf += line
    if buf:
        out.append(buf)
    return out


def receipt(program_id: str, n: int, text: str) -> str:
    """그 조각을 받았다는 표 — 본문과 함께만 나간다 (본문 없이 지어낼 수 없다)."""
    return hashlib.sha256(f"{program_id}\n{n}\n{text}".encode()).hexdigest()[:10]


def parts(program_id: str, text: str) -> list[dict]:
    """[{"n": 1, "receipt": "…", "text": "…"}, …] — n 은 1부터."""
    return [{"n": i, "receipt": receipt(program_id, i, t), "text": t} for i, t in enumerate(split(text), 1)]


def info(parts: list[dict], meta: list[dict]) -> dict:
    """대기열 항목에 싣는 요약 — 전체 글자 수·조각 수·파일별 결과(못 읽은 파일 포함)."""
    files = [{k: m[k] for k in ("name", "chars", "ok", "warning") if k in m} for m in meta]
    return {
        "chars": sum(len(p.get("text") or "") for p in parts),
        "parts": len(parts),
        "files": files,
        "truncated": any(m.get("truncated") for m in meta),
    }


def _unread(meta: list[dict]) -> list[dict]:
    """본문을 얻지 못한 파일 — 같은 문서를 다른 형식(hwp·pdf)으로 읽었으면 못 읽은 것으로 치지 않는다."""
    read = {str(m.get("name")).rsplit(".", 1)[0] for m in meta if m.get("ok")}
    return [m for m in meta if not m.get("ok") and str(m.get("name")).rsplit(".", 1)[0] not in read]


def count_tries(meta: list[dict], before: list[dict]) -> None:
    """리필 ① 이 방금 받은 결과(meta)의 못 읽은 파일에 시도 횟수를 잇는다 — 저장본(before)의 같은 url(없으면 같은 name)에서 +1.

    REFILL_TRIES 번째 실패에서 굳힌다(full=true, ok=false). 그 전에는 full=false 로 남아 다음 리필이 다시 받는다.
    """
    for m in _unread(meta):
        old = next((b for b in before if b.get("url") and b.get("url") == m.get("url")), None)
        old = old or next((b for b in before if b.get("name") == m.get("name")), {})
        m["tries"] = (old.get("tries") or 0) + 1
        m["full"] = m["tries"] >= REFILL_TRIES


def is_full(row: dict | None) -> bool:
    """전문이 다 채워졌는가 — 저장본이 있고, 못 읽은 파일은 REFILL_TRIES 번 시도해 굳은 것뿐이다.

    첨부가 없는 글도 빈 저장본이 있어야 한다. 대기열 호출이 그 자리에서 받다 실패한 파일(tries 없음)도 아직 덜 채워진 것이다.
    """
    if row is None:
        return False
    meta = row.get("meta") or []
    return all(m.get("full") for m in meta) and all((m.get("tries") or 0) >= REFILL_TRIES for m in _unread(meta))


def receipts_problem(want: list[str], got: object) -> str | None:
    """받은 확인표(got)가 저장본의 모든 조각 확인표(want)와 순서까지 같은가 — 문제없으면 None.

    조각이 없으면(첨부 본문 없음) 검사하지 않는다. MCP 저장·피클 반영·클라우드 검증 CLI 가 이 함수 하나를 쓴다.
    """
    if not want:
        return None
    have = [str(x) for x in got] if isinstance(got, list) else []
    if have == want:
        return None
    matched = sum(a == b for a, b in zip(have, want, strict=False))
    return (
        f"원문을 끝까지 읽지 않음 (확인표 {matched}/{len(want)}) — source_parts 를 1번부터 끝까지 읽고"
        "(본문 없이 번호만 온 조각은 refine_source 로 받는다) 각 조각의 receipt 를 순서대로 receipts 에 넣는다"
    )
