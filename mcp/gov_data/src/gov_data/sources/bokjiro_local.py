"""복지로 지자체복지서비스 (공공데이터포털 15108347, 한국사회보장정보원)."""

from __future__ import annotations

from ..core import config, http
from ..core import normalize as n
from ..core.adapter import ListPage, NormalizedProgram, SourceAdapter, register

BASE = "https://apis.data.go.kr/B554287/LocalGovernmentWelfareInformations"
PAGE_SIZE = 500


@register
class BokjiroLocal(SourceAdapter):
    name = "bokjiro_local"
    label = "복지로 지자체복지서비스"
    sorted_desc = True  # 목록이 lastModYmd 내림차순
    has_detail = True
    notes = "목록에는 시행기간·지원대상 원문이 없어 상세조회 필요. 모집 여부는 상세의 시행기간(enfcBgngYmd~enfcEndYmd)으로 판단."

    def fetch_list(self, page, recruit):
        r = http.get(
            self.name,
            f"{BASE}/LcgvWelfarelist",
            {
                "serviceKey": config.require("GOV_API_KEY"),
                "pageNo": page,
                "numOfRows": PAGE_SIZE,
            },
        )
        root = http.xml_root(r)
        total = int(root.findtext("totalCount") or 0)
        items = http.xml_items(root, "servList")
        return ListPage(items, has_more=page * PAGE_SIZE < total, total=total)

    def item_id(self, item):
        return item.get("servId", "")

    def item_date(self, item):
        return n.ymd(item.get("lastModYmd"))

    def to_normalized(self, item):
        region, district = n.region(item.get("ctpvNm", ""), item.get("sggNm", ""))
        themes = " ".join(
            filter(None, [item.get("lifeNmArray"), item.get("intrsThemaNmArray"), item.get("trgterIndvdlNmArray")])
        )
        return NormalizedProgram(
            source=self.name,
            source_id=item.get("servId", ""),
            name=n.clean(item.get("servNm")),
            url=n.clean(item.get("servDtlLink")),
            category=n.category(item.get("servNm", ""), themes, item.get("servDgst", "")),
            region=region,
            district=district,
            managing_agency=n.clean(item.get("bizChrDeptNm")),
            provider_name=" ".join(filter(None, [item.get("ctpvNm"), item.get("sggNm")])),
            benefit_type=" / ".join(filter(None, [item.get("srvPvsnNm"), item.get("sprtCycNm")])),
            summary_raw=n.clean(item.get("servDgst")),
            apply_raw=n.clean(item.get("aplyMtdNm")),
            source_updated_at=n.ymd(item.get("lastModYmd")),
            needs_detail=True,
            extra={"themes": themes},
        )

    def fetch_detail(self, source_id):
        r = http.get(
            self.name,
            f"{BASE}/LcgvWelfaredetailed",
            {
                "serviceKey": config.require("GOV_API_KEY"),
                "servId": source_id,
            },
        )
        return http.node_to_dict(http.xml_root(r))

    def merge_detail(self, prog: NormalizedProgram, d: dict) -> NormalizedProgram:
        start, end_raw = n.ymd(d.get("enfcBgngYmd")), d.get("enfcEndYmd", "")
        end = n.ymd(end_raw)
        always = end_raw.startswith("9999")
        prog.application_start = start
        prog.application_end = end
        prog.recruit_status = n.recruit_status(start, end, always=always)
        prog.deadline_text = "상시" if always else " ~ ".join(x.isoformat() for x in (start, end) if x)
        prog.target_raw = n.clean(d.get("sprtTrgtCn"))
        prog.criteria_raw = n.clean(d.get("slctCritCn"))
        prog.benefit_raw = n.clean(d.get("alwServCn"))
        prog.apply_raw = n.clean(d.get("aplyMtdCn")) or prog.apply_raw
        contacts = [
            " ".join(filter(None, [c.get("wlfareInfoReldNm"), c.get("wlfareInfoReldCn")]))
            for c in d.get("inqplCtadrList", [])
            if isinstance(c, dict)
        ]
        prog.contact = ", ".join(filter(None, contacts))
        n.bokjiro_extras(d, prog.extra)  # 근거 법령·서식·관련 홈페이지
        prog.category = n.category(prog.name, prog.extra.get("themes", ""), prog.target_raw, prog.summary_raw)
        prog.needs_detail = False
        return prog
