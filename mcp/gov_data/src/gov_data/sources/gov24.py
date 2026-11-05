"""정부24 대한민국 공공서비스(혜택) 정보 (행정안전부, api.odcloud.kr)."""

from __future__ import annotations

import re

from ..core import config, http
from ..core import normalize as n
from ..core.adapter import ListPage, NormalizedProgram, SourceAdapter, register

URL = "https://api.odcloud.kr/api/gov24/v3/serviceList"
PAGE_SIZE = 1000


@register
class Gov24(SourceAdapter):
    name = "gov24"
    label = "정부24 공공서비스(혜택)"
    notes = (
        "목록에 대상·기준·내용·신청방법이 모두 있어 상세조회 불필요. 수정일 정렬이 아니어서 전체 페이지(약 11회)를 훑는다. "
        "신청기한유형: 상시신청→always, 기간설정/직접입력은 본문 날짜로 판단, 날짜 없으면 unknown."
    )

    def fetch_list(self, page, recruit):
        r = http.get(
            self.name,
            URL,
            {
                "serviceKey": config.require("GOV_API_KEY"),
                "page": page,
                "perPage": PAGE_SIZE,
                "returnType": "JSON",
            },
        )
        try:
            data = r.json()
        except ValueError as e:
            raise http.ApiError(f"JSON 파싱 실패: {r.text[:200]}") from e
        items = data.get("data") or []
        total = data.get("totalCount") or 0
        return ListPage(items, has_more=page * PAGE_SIZE < total, total=total)

    def item_id(self, item):
        return str(item.get("서비스ID", ""))

    def item_date(self, item):
        return n.ymd(item.get("수정일시")) or n.ymd(item.get("등록일시"))

    def to_normalized(self, item):
        agency_type = item.get("소관기관유형", "")
        agency = item.get("소관기관명", "")
        if agency_type in ("시군구", "광역시도", "시도"):
            parts = agency.split()
            region, district = n.region(parts[0] if parts else "", parts[1] if len(parts) > 1 else "")
        else:
            region, district = "전국", ""
        deadline_type = item.get("신청기한유형", "")
        deadline = n.clean(item.get("신청기한"))
        start, end = n.period(deadline)
        always = deadline_type == "상시신청" or (not (start or end) and bool(re.search(r"상시|수시|연중", deadline)))
        name = n.clean(item.get("서비스명"))
        target = n.clean(item.get("지원대상"))
        summary = n.clean(item.get("서비스목적요약"))
        return NormalizedProgram(
            source=self.name,
            source_id=str(item.get("서비스ID", "")),
            name=name,
            url=n.clean(item.get("상세조회URL")),
            category=n.category(name, item.get("서비스분야", ""), target, summary),
            region=region,
            district=district,
            provider_name=n.clean(agency),
            managing_agency=n.clean(item.get("부서명")),
            contact=n.clean(item.get("전화문의")),
            benefit_type=" / ".join(
                filter(None, [item.get("서비스분야"), (item.get("지원유형") or "").replace("||", ", ")])
            ),
            summary_raw=summary,
            target_raw=target,
            criteria_raw=n.clean(item.get("선정기준")),
            benefit_raw=n.clean(item.get("지원내용")),
            apply_raw="\n".join(
                filter(
                    None,
                    [
                        n.clean(item.get("신청방법")),
                        ("접수기관: " + n.clean(item.get("접수기관"))) if item.get("접수기관") else "",
                    ],
                )
            ),
            deadline_text="상시" if always else (deadline or ""),
            application_start=start,
            application_end=end,
            recruit_status=n.recruit_status(start, end, always=always),
            registered_at=n.ymd(item.get("등록일시")),
            source_updated_at=n.ymd(item.get("수정일시")),
            extra={"user_type": item.get("사용자구분", ""), "deadline_type": deadline_type},
        )
