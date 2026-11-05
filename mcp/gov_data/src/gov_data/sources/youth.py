"""온통청년 청년정책 (youthcenter.go.kr OpenAPI, 한국고용정보원).

- 키: .env 의 YOUTH_POLICY_API_KEY (청년정책 API 전용. 콘텐츠 API 키 YOUTH_CONTENT_API_KEY 는 게시판 글이라 미사용)
- 목록에 대상·지원내용·신청방법이 모두 있어 상세조회 불필요. 등록일 내림차순 (2026-11 실측).
- 코드 정의: https://www.youthcenter.go.kr/downloadform/API코드정보.xlsx

모집 상태 (신청기간구분 aplyPrdSeCd 우선, 그다음 날짜)
  0057003 마감     → closed
  0057002 상시     → always   (단, 사업기간 종료일이 지났으면 closed)
  0057001 특정기간 → aplyYmd 의 기간들("YYYYMMDD ~ YYYYMMDD", 여러 줄 가능)로 판단
                     오늘이 포함된 기간 → open / 앞으로 열릴 기간만 → upcoming / 전부 지남 → closed
                     날짜가 없거나 이상함 → unknown
  공통: open·upcoming 인데 사업기간 종료일이 이미 지났으면 closed
"""

from __future__ import annotations

import re
from datetime import date

from ..core import config, http
from ..core import normalize as n
from ..core.adapter import ListPage, NormalizedProgram, SourceAdapter, register

URL = "https://www.youthcenter.go.kr/go/ythip/getPlcy"
HOME = "https://www.youthcenter.go.kr/youthPolicy/ythPlcyTotalSearch"
PAGE_SIZE = 500  # 500건 ≈ 2초 (전체 약 3,900건 = 8회)

APLY_FIXED, APLY_ALWAYS, APLY_CLOSED = "0057001", "0057002", "0057003"

# 원문(raw)에서 빼는 필드: 담당자 이름(개인정보) + 조회수(볼 때마다 바뀌어 변경 감지 해시를 흔듦)
DROP_KEYS = ("sprvsnInstPicNm", "operInstPicNm", "inqCnt")

# 법정동 시군구 코드 앞 2자리 → 시도 (12 는 2026 출범 전남광주통합특별시)
ZIP_SIDO = {
    "11": "서울특별시",
    "12": "전남광주통합특별시",
    "26": "부산광역시",
    "27": "대구광역시",
    "28": "인천광역시",
    "29": "광주광역시",
    "30": "대전광역시",
    "31": "울산광역시",
    "36": "세종특별자치시",
    "41": "경기도",
    "42": "강원특별자치도",
    "43": "충청북도",
    "44": "충청남도",
    "45": "전북특별자치도",
    "46": "전라남도",
    "47": "경상북도",
    "48": "경상남도",
    "50": "제주특별자치도",
    "51": "강원특별자치도",
    "52": "전북특별자치도",
}

_RANGE = re.compile(r"(\d{8})\s*~\s*(\d{8})")
_DISTRICT = re.compile(r"^[가-힣]+(시|군|구)$")


def _d8(value) -> date | None:
    """'20261105' → date. 공백·'00010101' 같은 무효값은 None."""
    s = str(value or "").strip()
    if not re.fullmatch(r"\d{8}", s) or s < "19000101":
        return None
    return n.ymd(s)


def apply_periods(text: str) -> list[tuple[date, date]]:
    """aplyYmd → [(시작, 종료)]. 여러 줄('\\N' 또는 줄바꿈 구분)이면 전부."""
    out = []
    for a, b in _RANGE.findall(text or ""):
        start, end = _d8(a), _d8(b)
        if start and end:
            out.append((min(start, end), max(start, end)))
    return sorted(out)


def judge(item: dict, today_: date | None = None) -> tuple[str, date | None, date | None]:
    """(recruit_status, 신청 시작, 신청 종료). 규칙은 모듈 docstring 참고."""
    t = today_ or n.today()
    code = str(item.get("aplyPrdSeCd") or "").strip()
    biz_end = _d8(item.get("bizPrdEndYmd"))
    biz_over = bool(biz_end and biz_end < t)

    if code == APLY_CLOSED:
        return "closed", None, None
    if code == APLY_ALWAYS:
        return ("closed" if biz_over else "always"), None, None

    periods = apply_periods(item.get("aplyYmd") or "")
    if not periods:
        return "unknown", None, None
    current = [p for p in periods if p[0] <= t <= p[1]]
    future = [p for p in periods if p[0] > t]
    if current:
        status, (start, end) = "open", current[0]
    elif future:
        status, (start, end) = "upcoming", future[0]
    else:
        status, (start, end) = "closed", periods[-1]
    if status != "closed" and biz_over:
        status = "closed"
    return status, start, end


def _district(*names: str) -> str:
    for name in names:
        for tok in (name or "").split():
            if _DISTRICT.match(tok) and not re.search(r"(특별|광역|자치|통합)", tok):
                return tok
    return ""


def region_of(item: dict) -> tuple[str, str]:
    """대상 지역 코드(zipCd)로 (시도 약칭, 시군구). 여러 시도에 걸치면 전국."""
    zips = [z.strip() for z in str(item.get("zipCd") or "").split(",") if z.strip()]
    sidos = {ZIP_SIDO.get(z[:2], "") for z in zips}
    if len(sidos) != 1 or "" in sidos:
        return "전국", ""
    sido = sidos.pop()
    district = ""
    if len(zips) == 1:
        district = _district(item.get("sprvsnInstCdNm", ""), item.get("rgtrInstCdNm", ""), item.get("operInstCdNm", ""))
    return n.region(sido, district)


def category_of(item: dict) -> str:
    big, mid = item.get("lclsfNm") or "", item.get("mclsfNm") or ""
    if "주거" in big:
        return "주거"
    if "창업" in mid:
        return "창업"
    return "청년"


def _url(item: dict) -> str:
    for k in ("aplyUrlAddr", "refUrlAddr1", "refUrlAddr2"):
        v = n.clean(item.get(k))
        if v.startswith("http"):
            return v
    return HOME


def _target(item: dict) -> str:
    lines = []
    lo, hi = str(item.get("sprtTrgtMinAge") or "0").strip(), str(item.get("sprtTrgtMaxAge") or "0").strip()
    if hi not in ("", "0"):
        lines.append(f"연령: 만 {lo}~{hi}세")
    earn = str(item.get("earnCndSeCd") or "").strip()
    if earn == "0043002":
        lines.append(f"소득: 연소득 {item.get('earnMinAmt') or 0}~{item.get('earnMaxAmt') or 0}(만원)")
    if n.clean(item.get("earnEtcCn")):
        lines.append("소득: " + n.clean(item.get("earnEtcCn")))
    if n.clean(item.get("addAplyQlfcCndCn")):
        lines.append(n.clean(item.get("addAplyQlfcCndCn")))
    if n.clean(item.get("ptcpPrpTrgtCn")):
        lines.append("참여 제한: " + n.clean(item.get("ptcpPrpTrgtCn")))
    return "\n".join(lines)


@register
class Youth(SourceAdapter):
    name = "youth"
    label = "온통청년 청년정책"
    env_keys = ("YOUTH_POLICY_API_KEY",)
    sorted_desc = True  # 등록일 내림차순 → 기간 지정 수집 시 기준일 이전 페이지에서 멈춤
    notes = (
        "목록에 모든 내용이 있어 상세조회 불필요. 등록일 내림차순이라 기간 지정 수집은 '새로 등록된' 정책만 잡는다 "
        "(기간 연장 등 수정분은 since 없이 전체 수집, 500건×8회). 모집상태: 신청기간구분(마감/상시/특정기간) + 신청기간 날짜 + 사업기간 종료일."
    )

    def fetch_list(self, page, recruit):
        r = http.get(
            self.name,
            URL,
            {
                "apiKeyNm": config.require("YOUTH_POLICY_API_KEY"),
                "pageNum": page,
                "pageSize": PAGE_SIZE,
                "rtnType": "json",
            },
        )
        try:
            data = r.json()
        except ValueError as e:
            raise http.ApiError(f"JSON 파싱 실패: {r.text[:200]}") from e
        if str(data.get("resultCode")) != "200":
            raise http.ApiError(f"API 오류 {data.get('resultCode')}: {data.get('resultMessage')}")
        result = data.get("result") or {}
        items = [{k: v for k, v in it.items() if k not in DROP_KEYS} for it in (result.get("youthPolicyList") or [])]
        # 다른 출처 키로 부르면 빈 항목이 온다 — 키 확인용
        if items and not items[0].get("plcyNo"):
            raise http.ApiError("빈 응답 — YOUTH_POLICY_API_KEY 가 청년정책 API 키인지 확인")
        total = int((result.get("pagging") or {}).get("totCount") or 0)
        return ListPage(items, has_more=page * PAGE_SIZE < total, total=total)

    def item_id(self, item):
        return str(item.get("plcyNo", ""))

    def item_date(self, item):
        # sorted_desc 판정과 맞추기 위해 등록일 기준 (수정일은 정렬 기준이 아님)
        return n.ymd(item.get("frstRegDt"))

    def to_normalized(self, item):
        status, start, end = judge(item)
        region, district = region_of(item)
        always = status == "always"
        biz = " ~ ".join(
            filter(None, [str(item.get("bizPrdBgngYmd") or "").strip(), str(item.get("bizPrdEndYmd") or "").strip()])
        )
        apply_lines = [
            n.clean(item.get("plcyAplyMthdCn")),
            ("심사 방법: " + n.clean(item.get("srngMthdCn"))) if n.clean(item.get("srngMthdCn")) else "",
            ("제출 서류: " + n.clean(item.get("sbmsnDcmntCn"))) if n.clean(item.get("sbmsnDcmntCn")) else "",
        ]
        return NormalizedProgram(
            source=self.name,
            source_id=self.item_id(item),
            name=n.clean(item.get("plcyNm")),
            url=_url(item),
            category=category_of(item),
            region=region,
            district=district,
            provider_name=n.clean(item.get("sprvsnInstCdNm")),
            managing_agency=n.clean(item.get("operInstCdNm")),
            benefit_type=" > ".join(filter(None, [n.clean(item.get("lclsfNm")), n.clean(item.get("mclsfNm"))])),
            summary_raw=n.clean(item.get("plcyExplnCn")),
            target_raw=_target(item),
            criteria_raw=n.clean(item.get("etcMttrCn")),
            benefit_raw=n.clean(item.get("plcySprtCn")),
            apply_raw="\n".join(filter(None, apply_lines)),
            deadline_text="상시" if always else n.clean(str(item.get("aplyYmd") or "").replace("\\N", "\n")),
            application_start=start,
            application_end=end,
            recruit_status=status,
            registered_at=n.ymd(item.get("frstRegDt")),
            source_updated_at=n.ymd(item.get("lastMdfcnDt")),
            extra={
                "aply_period_code": str(item.get("aplyPrdSeCd") or "").strip(),
                "biz_period": biz or n.clean(item.get("bizPrdEtcCn")),
                "keywords": n.clean(item.get("plcyKywdNm")),
                "age": [item.get("sprtTrgtMinAge"), item.get("sprtTrgtMaxAge")],
            },
        )
