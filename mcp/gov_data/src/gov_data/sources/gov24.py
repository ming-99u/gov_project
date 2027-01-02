"""정부24 대한민국 공공서비스(혜택) 정보 (행정안전부, api.odcloud.kr)."""

from __future__ import annotations

import re

from ..core import config, http
from ..core import normalize as n
from ..core.adapter import ListPage, NormalizedProgram, SourceAdapter, register

URL = "https://api.odcloud.kr/api/gov24/v3/serviceList"
DETAIL_URL = "https://api.odcloud.kr/api/gov24/v3/serviceDetail"
CONDITIONS_URL = "https://api.odcloud.kr/api/gov24/v3/supportConditions"

# 상세 응답에서 쓸 칸 — 공개 명세를 확인하지 못해 이름 후보를 둔다. 실제 응답은 raw_detail 에 그대로 남는다.
_DOC_KEYS = ("구비서류", "본인확인필요구비서류", "공무원확인구비서류")
_LAW_KEYS = ("법령", "행정규칙", "자치법규")
PAGE_SIZE = 1000


def _int(v) -> int:
    try:
        return int(v)
    except (TypeError, ValueError):
        return 0


@register
class Gov24(SourceAdapter):
    name = "gov24"
    label = "정부24 공공서비스(혜택)"
    # 매일 바뀌어 내용 변경으로 오판하던 키 — 수정일시만 올라도 해시가 바뀌어 재큐되던 문제 (2026-12-24 시흥시)
    volatile_keys = ("조회수", "수정일시")
    notes = (
        "목록에 대상·기준·내용·신청방법이 모두 있어 상세조회 불필요. 수정일 정렬이 아니어서 전체 페이지(약 11회)를 훑는다. "
        "신청기한유형: 상시신청→always, 기간설정/직접입력은 본문 날짜로 판단, 날짜 없으면 unknown."
    )

    def views(self, item):
        v = item.get("조회수")
        return None if v is None or v == "" else _int(v)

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
        name = n.clean(item.get("서비스명"))
        target = n.clean(item.get("지원대상"))
        summary = n.clean(item.get("서비스목적요약"))
        benefit = n.clean(item.get("지원내용"))
        apply_text = n.clean(item.get("신청방법"))
        phone = n.clean(item.get("전화문의"))
        # 통합특별시(전남광주) 사업은 사업명·대상·요약에 '광주' 가 없어도 지원내용·문의처에만
        # 단서가 있는 경우가 있다 — 함께 넘겨 광주/전남을 가른다 (2027-01-02)
        region_details = (benefit, apply_text, phone)
        if n.national_scheme(name, provider=agency):
            # 법령상 전국 제도·중앙부처의 지역 없는 사업 — 지자체 창구가 올렸어도 지역 사업이 아니다.
            # (2026-12-09: 동작구가 올린 첫만남이용권 → 전국, 2026-12-17: 국가유산청 4대궁 → 산청군 오분류)
            region, district = "전국", ""
        elif agency_type in ("시군구", "광역시도", "시도"):
            parts = agency.split()
            region, district = n.region(
                parts[0] if parts else "",
                parts[1] if len(parts) > 1 else "",
                name,
                target,
                summary,
                details=region_details,
            )
        else:
            region, district = "전국", ""
            # 도시공사·시설관리공단·지방의료원·문화재단처럼 소관기관유형이 시군구가 아닌 지자체 산하기관은
            # 소관기관명에 지역이 드러나도 전국으로 들어온다 — 이름으로 보정한다 (2026-12-01)
            guess = n.infer_region(agency, name)
            if guess:
                region, district = guess
            else:
                # 시·도 교육청 사업도 소관기관유형이 달라 '전국' 으로 들어온다 — 관할 시·도로 (2027-01-01)
                edu = n.education_office_region(agency)
                if edu:
                    region, district = edu
        # 통합특별시(전남광주)는 시·군·구가 없으면 '전남' 으로 떨어진다 — 사업명·지원대상이
        # '광주' 로 시작하면 광주 사업이다 (2026-12-17: 광주 독립유공자 의료비)
        if agency.strip().startswith("전남광주") and region == "전남" and not district:
            region, district = n.region(
                agency.split()[0] if agency.split() else "",
                "",
                name,
                target,
                summary,
                details=region_details,
            )
        deadline_type = item.get("신청기한유형", "")
        deadline = n.clean(item.get("신청기한"))
        start, end = n.period(deadline)
        always = deadline_type == "상시신청" or (not (start or end) and bool(re.search(r"상시|수시|연중", deadline)))
        return NormalizedProgram(
            source=self.name,
            source_id=str(item.get("서비스ID", "")),
            name=name,
            url=n.clean(item.get("상세조회URL")),
            # 분야 태그(서비스분야)·지원대상 나열은 넘기지 않는다 — 제목 우선 분류 (normalize.category, 2026-12-30)
            category=n.category(name, target, summary),
            region=region,
            district=district,
            provider_name=n.clean(agency),
            managing_agency=n.clean(item.get("부서명")),
            contact=n.contact(item.get("전화문의"), region),
            benefit_type=" / ".join(
                filter(None, [item.get("서비스분야"), (item.get("지원유형") or "").replace("||", ", ")])
            ),
            summary_raw=summary,
            target_raw=target,
            criteria_raw=n.clean(item.get("선정기준")),
            benefit_raw=benefit,
            apply_raw="\n".join(
                filter(
                    None,
                    [
                        apply_text,
                        ("접수기관: " + n.clean(item.get("접수기관"))) if item.get("접수기관") else "",
                    ],
                )
            ),
            deadline_text="상시" if always else n.deadline_text(deadline),
            application_start=start,
            application_end=end,
            recruit_status=n.recruit_status(start, end, always=always),
            registered_at=n.ymd(item.get("등록일시")),
            source_updated_at=n.ymd(item.get("수정일시")),
            extra={
                "user_type": item.get("사용자구분", ""),
                "deadline_type": deadline_type,
                "views": self.views(item),
            },
        )

    def _one(self, url: str, source_id: str) -> dict | None:
        r = http.get(
            self.name,
            url,
            {
                "serviceKey": config.require("GOV_API_KEY"),
                "page": 1,
                "perPage": 1,
                "returnType": "JSON",
                "cond[서비스ID::EQ]": source_id,
            },
        )
        try:
            rows = (r.json() or {}).get("data") or []
        except ValueError as e:
            raise http.ApiError(f"JSON 파싱 실패: {r.text[:200]}") from e
        return rows[0] if rows else None

    def fetch_detail(self, source_id):
        """서비스 상세 + 지원조건. collect 는 부르지 않고(has_detail=False) staging_pick 이 고른 건만 보강한다."""
        detail = self._one(DETAIL_URL, source_id)
        try:
            conditions = self._one(CONDITIONS_URL, source_id)
        except http.ApiError:
            conditions = None
        if not detail and not conditions:
            return None
        return {"detail": detail or {}, "conditions": conditions or {}}

    def merge_detail(self, prog: NormalizedProgram, d: dict) -> NormalizedProgram:
        det = d.get("detail") or {}
        docs = [f"{k}: {n.clean(det[k])}" for k in _DOC_KEYS if n.clean(det.get(k))]
        if docs:
            prog.documents_raw = "\n".join(docs)
        apply = n.clean(det.get("신청방법"))
        if len(apply) > len(prog.apply_raw):
            prog.apply_raw = apply
        office = n.clean(det.get("접수기관명") or det.get("접수기관"))
        if office and office not in prog.apply_raw:
            prog.apply_raw = "\n".join(filter(None, [prog.apply_raw, f"접수기관: {office}"]))
        # 2026-12-21: "공공의료팀/041-570-7381||공공의료팀/041-570-7382" 처럼 부서명이 되풀이되면 한 번만 남긴다
        contact = n.contact(det.get("문의처"), prog.region)
        if contact:
            prog.contact = contact
        if n.clean(det.get("온라인신청사이트URL")):
            prog.extra["apply_url"] = n.clean(det["온라인신청사이트URL"])
        laws = [n.clean(det[k]) for k in _LAW_KEYS if n.clean(det.get(k))]
        if laws:
            prog.extra["laws"] = laws
        for k, field in (("지원대상", "target_raw"), ("선정기준", "criteria_raw"), ("지원내용", "benefit_raw")):
            v = n.clean(det.get(k))
            if len(v) > len(getattr(prog, field)):
                setattr(prog, field, v)
        # 지원조건 응답: 필드 이름을 확인하지 못해 '값이 있는 칸'만 "이름: 값" 으로 선정기준 뒤에 붙인다
        # (서비스ID·코드 같은 식별 칸 제외). 원본은 raw_detail 에 그대로 있으니 staging_inspect 로 보고 매핑을 다듬는다.
        cond = d.get("conditions") or {}
        pairs = [
            f"{k}: {n.clean(v)}"
            for k, v in cond.items()
            if isinstance(v, (str, int, float))
            and n.clean(v) not in ("", "N", "0")
            and not re.search(r"ID|코드|일시", str(k))
        ]
        if pairs:
            prog.extra["conditions"] = pairs
            prog.criteria_raw = "\n".join(filter(None, [prog.criteria_raw, "지원조건: " + ", ".join(pairs[:40])]))
        prog.needs_detail = False
        return prog
