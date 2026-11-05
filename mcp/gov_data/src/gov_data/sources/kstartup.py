"""K-Startup 사업공고 (창업진흥원, 공공데이터포털)."""

from __future__ import annotations

from ..core import config, http
from ..core import normalize as n
from ..core.adapter import ListPage, NormalizedProgram, SourceAdapter, register

URL = "https://apis.data.go.kr/B552735/kisedKstartupService01/getAnnouncementInformation01"
PAGE_SIZE = 200

_APPLY = [
    ("aply_mthd_onli_rcpt_istc", "온라인"),
    ("aply_mthd_eml_rcpt_istc", "이메일"),
    ("aply_mthd_vst_rcpt_istc", "방문"),
    ("aply_mthd_pssr_rcpt_istc", "우편"),
    ("aply_mthd_fax_rcpt_istc", "팩스"),
    ("aply_mthd_etc_istc", "기타"),
]


@register
class KStartup(SourceAdapter):
    name = "kstartup"
    label = "K-Startup 사업공고"
    sorted_desc = True  # 공고번호 내림차순 ≒ 접수시작일 내림차순
    notes = "모집중 필터는 서버 조건 rcrt_prgs_yn=Y 사용. 증분 기준은 접수시작일(pbanc_rcpt_bgng_dt). 목록에 상세 포함."

    def fetch_list(self, page, recruit):
        params = {
            "serviceKey": config.require("GOV_API_KEY"),
            "page": page,
            "perPage": PAGE_SIZE,
            "returnType": "json",
        }
        if recruit in ("open", "dated"):
            params["cond[rcrt_prgs_yn::EQ]"] = "Y"
        r = http.get(self.name, URL, params)
        try:
            data = r.json()
        except ValueError as e:
            raise http.ApiError(f"JSON 파싱 실패: {r.text[:200]}") from e
        items = data.get("data") or []
        total = data.get("matchCount") or data.get("totalCount") or 0
        return ListPage(items, has_more=page * PAGE_SIZE < total, total=total)

    def item_id(self, item):
        return str(item.get("pbanc_sn", ""))

    def item_date(self, item):
        return n.ymd(item.get("pbanc_rcpt_bgng_dt"))

    def to_normalized(self, item):
        start, end = n.ymd(item.get("pbanc_rcpt_bgng_dt")), n.ymd(item.get("pbanc_rcpt_end_dt"))
        status = n.recruit_status(start, end)
        if item.get("rcrt_prgs_yn") == "N" and status in ("open", "unknown"):
            status = "closed"
        apply = [f"{label}: {n.clean(item[k])}" for k, label in _APPLY if item.get(k)]
        if item.get("biz_aply_url"):
            apply.append(f"신청 페이지: {item['biz_aply_url']}")
        target = "\n".join(
            filter(
                None,
                [
                    n.clean(item.get("aply_trgt_ctnt")),
                    f"대상 구분: {item['aply_trgt']}" if item.get("aply_trgt") else "",
                    f"창업업력: {item['biz_enyy']}" if item.get("biz_enyy") else "",
                    f"대상연령: {item['biz_trgt_age']}" if item.get("biz_trgt_age") else "",
                ],
            )
        )
        region, _ = n.region(item.get("supt_regin", ""))
        return NormalizedProgram(
            source=self.name,
            source_id=str(item.get("pbanc_sn", "")),
            name=n.clean(item.get("biz_pbanc_nm")),
            url=n.clean(item.get("detl_pg_url")),
            category="창업",
            region=region,
            provider_name=n.clean(item.get("pbanc_ntrp_nm")),
            managing_agency=n.clean(item.get("biz_prch_dprt_nm")),
            contact=n.clean(item.get("prch_cnpl_no")),
            benefit_type=n.clean(item.get("supt_biz_clsfc")),
            summary_raw=n.clean(item.get("pbanc_ctnt")),
            target_raw=target,
            criteria_raw=n.clean(item.get("aply_excl_trgt_ctnt"))
            and ("제외대상: " + n.clean(item.get("aply_excl_trgt_ctnt"))),
            benefit_raw=n.clean(item.get("prfn_matr")) and ("우대사항: " + n.clean(item.get("prfn_matr"))),
            apply_raw="\n".join(apply),
            deadline_text=" ~ ".join(x.isoformat() for x in (start, end) if x),
            application_start=start,
            application_end=end,
            recruit_status=status,
            registered_at=start,
            extra={
                "guide_url": item.get("biz_gdnc_url"),
                "supervisor": item.get("sprv_inst"),
                "integrated_biz": item.get("intg_pbanc_biz_nm"),
            },
        )
