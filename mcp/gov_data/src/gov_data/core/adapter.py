"""출처 어댑터 인터페이스 + 레지스트리.

새 출처 추가 = sources/ 에 파일 하나 만들고 SourceAdapter 를 상속해 @register 붙이기.
공통 정규화·2차 가공·저장 코드는 수정할 필요 없다.
"""

from __future__ import annotations

import importlib
import pkgutil
from collections.abc import Iterator
from dataclasses import asdict, dataclass, field
from datetime import date
from typing import ClassVar

from . import config


@dataclass
class NormalizedProgram:
    """1차 가공 결과. 원문 텍스트는 *_raw 에 그대로 둔다."""

    source: str
    source_id: str
    name: str
    url: str
    category: str = "기타복지"
    region: str = "전국"
    district: str = ""
    provider_name: str = ""  # 소관기관
    managing_agency: str = ""  # 담당부서·수행기관
    contact: str = ""
    benefit_type: str = ""  # 지원유형·분야
    summary_raw: str = ""  # 원문 요약/개요
    target_raw: str = ""  # 지원대상
    criteria_raw: str = ""  # 선정기준
    benefit_raw: str = ""  # 지원내용·금액
    apply_raw: str = ""  # 신청방법
    deadline_text: str = ""  # 신청기간 원문
    documents_raw: str = ""  # 구비서류 원문 (정부24 상세 등)
    application_start: date | None = None
    application_end: date | None = None
    recruit_status: str = "unknown"  # open | always | upcoming | closed | unknown
    registered_at: date | None = None
    source_updated_at: date | None = None
    needs_detail: bool = False  # 상세 API 호출이 아직 필요한지
    extra: dict = field(default_factory=dict)

    def to_json(self) -> dict:
        d = asdict(self)
        for k, v in d.items():
            if isinstance(v, date):
                d[k] = v.isoformat()
        return d


@dataclass
class ListPage:
    items: list[dict]
    has_more: bool
    total: int | None = None


class SourceAdapter:
    name: ClassVar[str]
    label: ClassVar[str]
    env_keys: ClassVar[tuple[str, ...]] = ("GOV_API_KEY",)
    implemented: ClassVar[bool] = True
    # 목록이 '수정일/등록일 내림차순'이면 True → since 보다 오래된 항목이 나오면 페이지 넘김 중단
    sorted_desc: ClassVar[bool] = False
    has_detail: ClassVar[bool] = False
    # 내용 변경 판단(content_hash)에서 뺄 목록 키 — 조회수처럼 매일 바뀌는 값
    volatile_keys: ClassVar[tuple[str, ...]] = ()
    notes: ClassVar[str] = ""

    # ── 출처별 구현 ──────────────────────────────
    def fetch_list(self, page: int, recruit: str) -> ListPage:
        raise NotImplementedError

    def item_id(self, item: dict) -> str:
        raise NotImplementedError

    def item_date(self, item: dict) -> date | None:
        """증분 수집 기준 날짜 (수정일 우선, 없으면 등록일)."""
        return None

    def to_normalized(self, item: dict) -> NormalizedProgram:
        raise NotImplementedError

    def fetch_detail(self, source_id: str) -> dict | None:
        return None

    def supports_detail(self) -> bool:
        """상세 조회를 구현한 출처인지 (collect 가 자동으로 부르는 has_detail 과 별개 — staging_pick 이 보강할 때 쓴다)."""
        return type(self).fetch_detail is not SourceAdapter.fetch_detail

    def content_key(self, item: dict) -> dict:
        """내용 변경 판단용 — 매일 바뀌는 키는 뺀다."""
        return {k: v for k, v in item.items() if k not in self.volatile_keys}

    def views(self, item: dict) -> int | None:
        """목록 항목의 출처 조회수 (programs.views). 출처가 주지 않으면 None.
        조회수 키 이름은 출처마다 다르므로 여기서만 안다 — 공통 코드는 이 메서드로만 읽는다."""
        return None

    def merge_detail(self, prog: NormalizedProgram, detail: dict) -> NormalizedProgram:
        return prog

    # ── 공통 ────────────────────────────────────
    @classmethod
    def missing_env(cls) -> list[str]:
        return [k for k in cls.env_keys if not config.env(k)]

    @classmethod
    def enabled(cls) -> bool:
        return cls.implemented and not cls.missing_env()

    def iter_items(self, recruit: str, since: date | None, max_pages: int) -> Iterator[dict]:
        page = 1
        while page <= max_pages:
            lp = self.fetch_list(page, recruit)
            if not lp.items:
                return
            old = 0
            for item in lp.items:
                d = self.item_date(item)
                if since and d and d < since:
                    old += 1
                    continue
                yield item
            # 내림차순 출처: 한 페이지가 전부 기준일 이전이면 더 볼 필요 없음
            if self.sorted_desc and since and old == len(lp.items):
                return
            if not lp.has_more:
                return
            page += 1


REGISTRY: dict[str, type[SourceAdapter]] = {}


def register(cls: type[SourceAdapter]) -> type[SourceAdapter]:
    REGISTRY[cls.name] = cls
    return cls


def load_sources() -> dict[str, type[SourceAdapter]]:
    from .. import sources

    for mod in pkgutil.iter_modules(sources.__path__):
        importlib.import_module(f"{sources.__name__}.{mod.name}")
    return REGISTRY
