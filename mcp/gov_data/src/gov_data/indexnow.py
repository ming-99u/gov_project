"""IndexNow — 새로 공개·갱신한 URL 을 Bing·네이버·Yandex 등에 즉시 알린다.

왜: 사이트맵 재수집을 기다리면 Bing(ChatGPT Search 의 검색 기반)·네이버 색인이 늦어진다.
IndexNow 는 URL 하나를 POST 하면 참여 검색엔진이 바로 크롤링 대기열에 넣는다.

키
  - 키는 `web/public/<key>.txt` 파일(내용 = 키 문자열)로 사이트 루트에 공개되어야 한다.
    지금 값은 `DEFAULT_KEY` 와 같은 32자리 16진수이고, 파일은 저장소에 들어 있다.
  - 바꾸려면: 새 키로 `web/public/<key>.txt` 를 만들고 `INDEXNOW_KEY` 환경변수(또는 레포 Secret)를
    같은 값으로 넣는다. 파일과 키가 다르면 검색엔진이 403 을 준다.
  - 키가 비어 있으면 코드의 기본 키를 쓴다(파일과 같은 값). 알림을 끄려면 `INDEXNOW_KEY=off`
    — 배포 전·미리보기에서 안전하게 건너뛴다.

사이트 주소
  - `INDEXNOW_HOST`(예: gov.mmiinngg.com) 또는 `SITE_URL`/`NEXT_PUBLIC_URL` 에서 읽는다.
    없으면 기본 운영 주소를 쓴다. 도메인 이전(gov.mmooaa.com) 때 환경변수만 바꾸면 된다.

실패해도 파이프라인은 멈추지 않는다 — 색인 알림은 부수 작업이고, 다음 실행이 다시 보낸다.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow"

# web/public/29342ce88a7f47c168c0fce94c9eadef.txt 와 같은 값 (둘 중 하나만 바꾸면 안 된다)
DEFAULT_KEY = "29342ce88a7f47c168c0fce94c9eadef"
DEFAULT_HOST = "gov.mmiinngg.com"

# 한 번에 보내는 URL 수 — IndexNow 권장 상한(10,000)보다 훨씬 작게 둔다(요청 크기·실패 영향 최소화)
BATCH = 100


_OFF = {"off", "none", "false", "0", "no"}


def indexnow_key() -> str:
    """환경변수 우선. 비어 있으면 기본 키, `off`(또는 none·false·0)면 ''(건너뜀)"""
    raw = (os.environ.get("INDEXNOW_KEY") or "").strip()
    if not raw:
        return DEFAULT_KEY
    if raw.lower() in _OFF:
        return ""
    return raw


def indexnow_host() -> str:
    for name in ("INDEXNOW_HOST", "SITE_URL", "NEXT_PUBLIC_URL"):
        raw = (os.environ.get(name) or "").strip()
        if not raw:
            continue
        host = raw.split("//", 1)[-1].split("/", 1)[0].strip().lower()
        if host:
            return host
    return DEFAULT_HOST


def absolute_urls(paths: list[str], host: str | None = None) -> list[str]:
    """`/post/...` 목록을 `https://<host>/post/...` 로. 이미 절대 주소면 그대로 둔다."""
    base = f"https://{host or indexnow_host()}"
    out: list[str] = []
    for path in paths:
        p = (path or "").strip()
        if not p:
            continue
        if p.startswith(("http://", "https://")):
            out.append(p)
        else:
            out.append(f"{base}/{p.lstrip('/')}")
    return out


def build_payload(urls: list[str], key: str | None = None, host: str | None = None) -> dict:
    k = indexnow_key() if key is None else key
    h = host or indexnow_host()
    return {
        "host": h,
        "key": k,
        "keyLocation": f"https://{h}/{k}.txt",
        "urlList": urls,
    }


def submit(
    paths: list[str], *, key: str | None = None, host: str | None = None, dry_run: bool = False, timeout: float = 10.0
) -> dict:
    """URL 들을 IndexNow 로 알린다. 결과는 요약 dict — 키 값은 로그에 남기지 않는다."""
    urls = absolute_urls(paths, host)
    if not urls:
        return {"sent": 0, "skipped": "no_urls", "status": []}
    k = indexnow_key() if key is None else key
    if not k:
        return {"sent": 0, "skipped": "no_key", "status": []}
    if dry_run:
        return {"sent": 0, "dry_run": True, "would_send": len(urls), "status": []}

    statuses: list[dict] = []
    sent = 0
    for i in range(0, len(urls), BATCH):
        batch = urls[i : i + BATCH]
        data = json.dumps(build_payload(batch, key=k, host=host), ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            INDEXNOW_ENDPOINT,
            data=data,
            method="POST",
            headers={"Content-Type": "application/json; charset=utf-8"},
        )
        sent += len(batch)  # 보낸 건수 — 성공은 ok 로 따로 센다
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:  # noqa: S310 — 고정 https 주소
                statuses.append({"batch": len(batch), "status": res.status})
        except urllib.error.HTTPError as e:  # 4xx·5xx 에도 본문에 이유가 있다
            detail = ""
            try:
                detail = e.read().decode("utf-8", "replace")[:200]
            except Exception:  # noqa: BLE001
                pass
            statuses.append({"batch": len(batch), "status": e.code, "error": detail})
        except Exception as e:  # noqa: BLE001 — 네트워크 오류로 파이프라인을 멈추지 않는다
            statuses.append({"batch": len(batch), "error": f"{type(e).__name__}: {str(e)[:120]}"})
    ok = sum(1 for s in statuses if s.get("status") in (200, 202))
    return {
        "sent": sent,
        "ok": ok,
        "failed": len(statuses) - ok,
        "status": statuses,
        "sample": urls[:3],
    }
