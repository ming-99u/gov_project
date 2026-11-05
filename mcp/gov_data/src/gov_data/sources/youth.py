"""온통청년 청년정책 (youthcenter.go.kr OpenAPI) — 키 발급 완료, 수집 구현 전이라 비활성.

활성화 절차 (docs/api-key-status.md 참고):
  1. 온통청년 마이페이지 → OPEN API → 청년정책API 승인 확인, 인증키를 .env 의 YOUTH_POLICY_API_KEY 에 등록 (콘텐츠 API 키는 YOUTH_CONTENT_API_KEY, 미사용)
  2. 승인 안내 문서로 URL·파라미터·응답 필드명을 확인해 아래 TODO 를 채운다
  3. implemented = True 로 바꾸고 collect(source="youth", dry_run=True) 로 미리보기
공통 정규화·2차 가공·저장 코드는 수정하지 않아도 된다.
"""

from __future__ import annotations

from ..core import config, http
from ..core import normalize as n
from ..core.adapter import ListPage, NormalizedProgram, SourceAdapter, register

URL = "https://www.youthcenter.go.kr/go/ythip/getPlcy"  # TODO: 승인 후 실제 주소 확인
PAGE_SIZE = 100


@register
class Youth(SourceAdapter):
    name = "youth"
    label = "온통청년 청년정책"
    env_keys = ("YOUTH_POLICY_API_KEY",)
    implemented = False  # TODO: 키 승인·필드 확인 후 True
    notes = "키 발급 완료(정책 API). 필드 매핑은 승인 후 실제 응답으로 확정."

    def fetch_list(self, page, recruit):
        r = http.get(
            self.name,
            URL,
            {
                "apiKeyNm": config.require("YOUTH_POLICY_API_KEY"),  # TODO: 파라미터명 확인
                "pageNum": page,
                "pageSize": PAGE_SIZE,
                "rtnType": "json",
            },
        )
        data = r.json()
        result = data.get("result") or data
        items = result.get("youthPolicyList") or []  # TODO
        total = (result.get("pagging") or {}).get("totCount") or 0  # TODO
        return ListPage(items, has_more=page * PAGE_SIZE < total, total=total)

    def item_id(self, item):
        return str(item.get("plcyNo", ""))  # TODO

    def item_date(self, item):
        return n.ymd(item.get("lastMdfcnDt")) or n.ymd(item.get("frstRegDt"))  # TODO

    def to_normalized(self, item):
        # TODO: 실제 필드명으로 교체. 아래는 온통청년 공개 명세 기준 추정치.
        start, end = n.ymd(item.get("bizPrdBgngYmd")), n.ymd(item.get("bizPrdEndYmd"))
        return NormalizedProgram(
            source=self.name,
            source_id=str(item.get("plcyNo", "")),
            name=n.clean(item.get("plcyNm")),
            url=n.clean(item.get("aplyUrlAddr")) or "https://www.youthcenter.go.kr/",
            category="청년",
            provider_name=n.clean(item.get("sprvsnInstCdNm")),
            managing_agency=n.clean(item.get("operInstCdNm")),
            summary_raw=n.clean(item.get("plcyExplnCn")),
            target_raw=n.clean(item.get("addAplyQlfcCndCn")),
            benefit_raw=n.clean(item.get("plcySprtCn")),
            apply_raw=n.clean(item.get("plcyAplyMthdCn")),
            deadline_text=n.clean(item.get("aplyYmd")),
            application_start=start,
            application_end=end,
            recruit_status=n.recruit_status(start, end),
            registered_at=n.ymd(item.get("frstRegDt")),
            source_updated_at=n.ymd(item.get("lastMdfcnDt")),
        )
