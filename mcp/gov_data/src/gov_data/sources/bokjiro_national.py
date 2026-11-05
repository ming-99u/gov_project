"""복지로 중앙부처복지서비스 (공공데이터포털 15090532, 한국사회보장정보원)."""

from __future__ import annotations

from ..core import config, http
from ..core import normalize as n
from ..core.adapter import ListPage, NormalizedProgram, SourceAdapter, register

BASE = "https://apis.data.go.kr/B554287/NationalWelfareInformationsV001"
PAGE_SIZE = 500


@register
class BokjiroNational(SourceAdapter):
    name = "bokjiro_national"
    label = "복지로 중앙부처복지서비스"
    has_detail = True
    notes = "전국 공통 상시 복지(모집기간 없음 → always). 목록에 수정일이 없어 증분 기준은 최초등록일(svcfrstRegTs). 내용 변경은 content_hash로 감지."

    def fetch_list(self, page, recruit):
        r = http.get(
            self.name,
            f"{BASE}/NationalWelfarelistV001",
            {
                "serviceKey": config.require("GOV_API_KEY"),
                "callTp": "L",
                "pageNo": page,
                "numOfRows": PAGE_SIZE,
                "srchKeyCode": "001",
            },
        )
        root = http.xml_root(r)
        total = int(root.findtext("totalCount") or 0)
        return ListPage(http.xml_items(root, "servList"), has_more=page * PAGE_SIZE < total, total=total)

    def item_id(self, item):
        return item.get("servId", "")

    def item_date(self, item):
        return n.ymd(item.get("svcfrstRegTs"))

    def to_normalized(self, item):
        themes = " ".join(
            filter(None, [item.get("lifeArray"), item.get("intrsThemaArray"), item.get("trgterIndvdlArray")])
        )
        return NormalizedProgram(
            source=self.name,
            source_id=item.get("servId", ""),
            name=n.clean(item.get("servNm")),
            url=n.clean(item.get("servDtlLink")),
            category=n.category(item.get("servNm", ""), themes, item.get("servDgst", "")),
            region="전국",
            provider_name=n.clean(item.get("jurMnofNm")),
            managing_agency=n.clean(item.get("jurOrgNm")),
            contact=n.clean(item.get("rprsCtadr")),
            benefit_type=" / ".join(filter(None, [item.get("srvPvsnNm"), item.get("sprtCycNm")])),
            summary_raw=n.clean(item.get("servDgst")),
            deadline_text="상시",
            recruit_status="always",
            registered_at=n.ymd(item.get("svcfrstRegTs")),
            needs_detail=True,
            extra={"themes": themes, "online_apply": item.get("onapPsbltYn") == "Y"},
        )

    def fetch_detail(self, source_id):
        r = http.get(
            self.name,
            f"{BASE}/NationalWelfaredetailedV001",
            {
                "serviceKey": config.require("GOV_API_KEY"),
                "callTp": "D",
                "servId": source_id,
            },
        )
        return http.node_to_dict(http.xml_root(r))

    def merge_detail(self, prog: NormalizedProgram, d: dict) -> NormalizedProgram:
        prog.target_raw = n.clean(d.get("tgtrDtlCn"))
        prog.criteria_raw = n.clean(d.get("slctCritCn"))
        prog.benefit_raw = n.clean(d.get("alwServCn"))
        prog.summary_raw = n.clean(d.get("wlfareInfoOutlCn")) or prog.summary_raw
        steps = [
            n.clean(x.get("servSeDetailLink"))
            for x in d.get("applmetList", [])
            if isinstance(x, dict) and x.get("servSeDetailLink")
        ]
        prog.apply_raw = "\n".join(f"{i}. {s}" for i, s in enumerate(steps, 1))
        contacts = [
            " ".join(filter(None, [x.get("servSeDetailNm"), x.get("servSeDetailLink")]))
            for x in d.get("inqplCtadrList", [])
            if isinstance(x, dict)
        ]
        prog.contact = ", ".join(filter(None, contacts)) or prog.contact
        homepages = [x.get("servSeDetailLink") for x in d.get("inqplHmpgReldList", []) if isinstance(x, dict)]
        if homepages:
            prog.extra["homepages"] = homepages
        if d.get("crtrYr"):
            prog.extra["base_year"] = d["crtrYr"]
        prog.category = n.category(prog.name, prog.extra.get("themes", ""), prog.target_raw, prog.summary_raw)
        prog.needs_detail = False
        return prog
