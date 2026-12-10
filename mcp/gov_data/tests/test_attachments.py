"""첨부 공고문 텍스트 추출 — 네트워크 없이 4가지 실제 형식과 서식 목록 파싱.

HWP5 는 복지로에서 실제로 받은 서식(fixture)으로 OLE 레코드 파서까지 확인하고,
HWPX·HWPML·PDF 는 시험용 바이트를 만들어 각 경로를 확인한다.
"""

from __future__ import annotations

import io
import pathlib
import zipfile

import pytest

from gov_data import attachments
from gov_data.core import pipeline
from gov_data.core.normalize import parse_forms

FIXTURES = pathlib.Path(__file__).parent / "fixtures"

HWPX_SECTION = """<?xml version="1.0" encoding="UTF-8"?>
<hp:sec xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">
  <hp:p><hp:run><hp:t>2026년 청년월세 지원 공고문</hp:t></hp:run></hp:p>
  <hp:p><hp:run><hp:t>월 20만 원씩 최대 12개월 지원해요.</hp:t></hp:run></hp:p>
  <hp:tbl>
    <hp:tr><hp:tc><hp:subList><hp:p><hp:run><hp:t>제출서류</hp:t></hp:run></hp:p></hp:subList></hp:tc>
            <hp:tc><hp:subList><hp:p><hp:run><hp:t>주민등록등본 1통</hp:t></hp:run></hp:p></hp:subList></hp:tc></hp:tr>
  </hp:tbl>
</hp:sec>
"""

HWPML_DOC = """<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE HWPML [
    <!ENTITY nbsp "&#160;">
]>
<HWPML Version="2.1"><HEAD SecCnt="1"><DOCSUMMARY><TITLE></TITLE></DOCSUMMARY></HEAD>
<BODY><SECTION Id="0">
<P ParaShape="16"><TEXT CharShape="10"><CHAR>고창군 복지급여 등 지원에 관한 조례</CHAR></TEXT></P>
<P ParaShape="23"><TEXT CharShape="6"><CHAR>제4조(급여의 종류)</CHAR></TEXT><TEXT CharShape="5"><CHAR> 주거환경개선비, 건강보험료 지원&nbsp;등</CHAR></TEXT></P>
<TABLE><ROW><CELL><P><TEXT><CHAR>구분</CHAR></TEXT></P></CELL><CELL><P><TEXT><CHAR>지원 금액</CHAR></TEXT></P></CELL></ROW>
<ROW><CELL><P><TEXT><CHAR>월세</CHAR></TEXT></P></CELL><CELL><P><TEXT><CHAR>월 20만 원</CHAR></TEXT></P></CELL></ROW></TABLE>
<P ParaShape="2"><TEXT CharShape="5"><CHAR>부칙 &lt;2019. 8. 9 조례2457 일괄개정&gt;</CHAR></TEXT></P>
</SECTION></BODY><TAIL></TAIL></HWPML>
"""


def build_hwpx() -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("mimetype", "application/hwp+zip")
        archive.writestr("Contents/section0.xml", HWPX_SECTION)
    return buffer.getvalue()


def build_pdf(text: str = "Youth Housing Allowance") -> bytes:
    content = f"BT /F1 12 Tf 20 100 Td ({text}) Tj ET".encode("latin-1")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length " + str(len(content)).encode() + b" >>\nstream\n" + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for index, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{index} 0 obj\n".encode() + body + b"\nendobj\n"
    xref_at = len(out)
    out += f"xref\n0 {len(objects) + 1}\n".encode()
    out += b"0000000000 65535 f \n"
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_at}\n%%EOF\n".encode()
    return bytes(out)


# ── 형식 판별 ─────────────────────────────────────────────────
def test_kind_by_content_not_just_extension():
    # 복지로는 파일 이름 없이(attachment.bin) 내려 준다 — 내용으로 알아봐야 한다
    assert attachments.kind_of("download.do", build_hwpx()) == "hwpx"
    assert attachments.kind_of("download.do", build_pdf()) == "pdf"
    assert attachments.kind_of("download.do", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1rest") == "hwp"
    assert attachments.kind_of("download.do", HWPML_DOC.encode()) == "hwpml"
    assert attachments.kind_of("메모.txt", b"plain") == "unknown"


# ── HWP5 (실제 복지로 서식) ───────────────────────────────────
def test_hwp5_extracts_body_and_tables():
    data = (FIXTURES / "hwp5_form.hwp").read_bytes()
    result = attachments.extract_text("서식.hwp", data)
    assert result.method == "hwp5"
    assert result.ok
    assert "보훈영예수당 지급 신청서" in result.text
    assert result.tables >= 1, "표를 행 단위로 펼쳐 읽어야 한다"


# ── HWPX ─────────────────────────────────────────────────────
def test_hwpx_extracts_paragraphs_and_table_cells():
    result = attachments.extract_text("공고.hwpx", build_hwpx())
    assert result.method == "hwpx"
    assert "청년월세" in result.text
    assert "주민등록등본 1통" in result.text
    assert " | " in result.text, "표는 셀을 | 로 이어 붙인다"


def test_broken_hwpx_is_reported_not_raised():
    result = attachments.extract_text("공고.hwpx", b"PK not really a zip")
    assert not result.ok
    assert result.warnings


# ── HWPML (옛 한글 XML) ──────────────────────────────────────
def test_hwpml_extracts_text_table_and_entities():
    result = attachments.extract_text("download.do", HWPML_DOC.encode())
    assert result.method == "hwpml"
    assert result.ok
    assert "고창군 복지급여" in result.text
    assert "주거환경개선비, 건강보험료 지원 등" in result.text, "&nbsp; 엔티티를 공백으로 푼다"
    assert "구분 | 지원 금액" in result.text, "표는 행 단위로 이어 붙인다"
    assert "&lt;2019" not in result.text and "부칙 <2019. 8. 9 조례2457 일괄개정>" in result.text


def test_hwpml_parse_error_falls_back_to_characters():
    broken = HWPML_DOC.replace("</TEXT></P>\n<TABLE>", "</TEXT></P>\n<TABLE><BROKEN>")
    result = attachments.extract_text("download.do", broken.encode())
    assert result.method == "builtin-hwpml"
    assert "고창군 복지급여" in result.text
    assert any("부분 추출" in why for why in result.warnings)


def test_hwpml_real_bokjiro_file():
    # 실제 복지로 첨부(조례 HWPML, DTD 엔티티 포함) — 실패 없이 조문이 읽혀야 한다
    data = (FIXTURES / "hwpml_ordinance.hwpml").read_bytes()
    result = attachments.extract_text("download.do", data)
    assert result.method == "hwpml"
    assert not result.warnings
    assert "고창군 복지급여 등 지원에 관한 조례" in result.text
    assert "제1조(목적)" in result.text


# ── PDF ──────────────────────────────────────────────────────
def test_pdf_extracts_text():
    result = attachments.extract_text("공고.pdf", build_pdf())
    assert result.ok
    assert "Youth Housing Allowance" in result.text
    assert result.method in ("pypdf", "builtin-pdf")


def test_max_chars_cuts_and_warns():
    result = attachments.extract_text("공고.hwpx", build_hwpx(), max_chars=10)
    assert len(result.text) <= 11  # … 포함
    assert any("잘랐" in why for why in result.warnings)


def test_control_chars_are_stripped(monkeypatch):
    # PDF 안에 NUL이 섬여 나오면 program_sources 저장이 Supabase 22P05로 막혀 대기열 내보내기가 통째로 멈춘다
    # (2026-12-10·12-11 수집 실패). 추출 단계에서 지운다 — 줄바꿈은 남긴다
    monkeypatch.setattr(
        attachments,
        "extract_pdf",
        lambda data: attachments.Extraction(text="월 20만 원\x00\n둘째 줄\x07", method="pdf"),
    )
    result = attachments.extract_text("공고.pdf", build_pdf())
    assert "\x00" not in result.text
    assert "\x07" not in result.text
    assert "월 20만 원" in result.text
    assert "\n" in result.text


# ── 서식 목록(extra.forms) → guide.forms ──────────────────────
def test_parse_forms_splits_name_and_url():
    forms = parse_forms(
        [
            "신청서 https://www.bokjiro.go.kr/ssis-tbu/CmmFileUtil/a.do?atcflId=1&atcflSn=1",
            "조례 https://www.bokjiro.go.kr/file/b.hwp",
            "주소 없는 서식",
            "http://insecure.example.com/c.hwp",
        ]
    )
    assert forms == [
        {
            "name": "신청서",
            "url": "https://www.bokjiro.go.kr/ssis-tbu/CmmFileUtil/a.do?atcflId=1&atcflSn=1",
        },
        {"name": "조례", "url": "https://www.bokjiro.go.kr/file/b.hwp"},
    ]


def test_parse_forms_accepts_objects_and_names_from_url():
    forms = parse_forms(
        [
            {"name": "이미 나뉜 항목", "url": "https://example.go.kr/x.pdf"},
            {"url": "https://example.go.kr/files/안내문.hwp"},
            {"name": "주소 없음"},
        ]
    )
    assert forms == [
        {"name": "이미 나뉜 항목", "url": "https://example.go.kr/x.pdf"},
        {"name": "안내문.hwp", "url": "https://example.go.kr/files/안내문.hwp"},
    ]


def test_parse_forms_dedupes_and_caps():
    items = [f"서식{i} https://example.go.kr/f{i}.hwp" for i in range(12)]
    items.append(items[0])
    assert len(parse_forms(items)) == 8
    assert parse_forms(None) == []
    assert parse_forms({"name": "하나", "url": "https://example.go.kr/a.hwp"})


def test_parse_forms_drops_placeholder_names():
    # 복지로 상세는 첨부가 없어도 `첨부파일없음.hwp` 같은 자리표시 줄을 준다 — 다운로드 버튼이 되면 안 된다
    forms = parse_forms(
        [
            "첨부파일없음.hwp https://www.bokjiro.go.kr/ssis-tbu/CmmFileUtil/siteQnaInfoDownload.do?atcflId=1&atcflSn=1",
            "첨부파일 없음.pdf https://www.bokjiro.go.kr/file/b.pdf",
            "서식없음 https://example.go.kr/c.hwp",
            "서식 없음.hwp https://example.go.kr/c2.hwp",
            "해당없음.hwp https://example.go.kr/d.hwp",
            {"name": "첨부없음(1).hwp", "url": "https://example.go.kr/e.hwp"},
            {"name": "없음", "url": "https://example.go.kr/f.hwp"},
            "신청서 https://example.go.kr/ok.hwp",
        ]
    )
    assert forms == [{"name": "신청서", "url": "https://example.go.kr/ok.hwp"}]


def test_parse_forms_drops_placeholder_name_even_with_url():
    # 이름이 자리표시면 주소에 파일명이 붙어 있어도 실제 서식이 아니다 (복지로 내려받기 주소는 .do 로 끝나기도 한다)
    assert (
        parse_forms(
            [
                "첨부파일없음 https://example.go.kr/files/2026신청서.hwp",
                {"name": "첨부파일없음.hwp", "url": "https://example.go.kr/files/"},
                {"name": "", "url": "https://example.go.kr/files/첨부파일없음.hwp"},
            ]
        )
        == []
    )


def test_clean_guide_drops_placeholder_forms():
    guide, errs = pipeline.clean_guide(
        {
            "checklist": ["만 19~34세인가요?", "무주택인가요?"],
            "forms": ["첨부파일없음.hwp https://www.bokjiro.go.kr/ssis-tbu/CmmFileUtil/a.do?atcflId=1"],
        }
    )
    assert errs == []
    assert guide is not None
    assert "forms" not in guide


def test_clean_guide_keeps_forms_and_drops_bad_urls():
    guide, errs = pipeline.clean_guide(
        {
            "checklist": ["만 19~34세인가요?", "무주택인가요?"],
            "forms": [
                "신청서 https://www.bokjiro.go.kr/a.hwp",
                "가짜 http://example.com/b.hwp",
                "javascript:alert(1)",
            ],
        }
    )
    assert errs == []
    assert guide is not None
    assert guide["forms"] == [{"name": "신청서", "url": "https://www.bokjiro.go.kr/a.hwp"}]


def test_clean_guide_rejects_non_list_forms():
    _, errs = pipeline.clean_guide({"checklist": ["a?", "b?"], "forms": "신청서 https://x.go.kr/a.hwp"})
    assert any("guide.forms" in e for e in errs)


# ── 대기열 항목·저장 경로 ────────────────────────────────────
# 첨부 본문은 attachment_text 가 아니라 source_parts(전문을 조각으로)로 온다 — 자세한 시험은 test_full_source.py
def test_with_source_adds_forms_and_parts(monkeypatch):
    class Downloaded:
        name = "신청서.hwp"
        data = b""

    def fake_fetch(url, **kwargs):
        return Downloaded()

    def fake_extract(filename, data, **kwargs):
        return attachments.Extraction(text="월 20만 원씩 12개월", method="hwpx")

    monkeypatch.setattr(pipeline.attach, "fetch_attachment", fake_fetch)
    monkeypatch.setattr(pipeline.attach, "extract_text", fake_extract)
    pipeline._reset_attachment_budget()

    norm = {"extra": {"forms": ["신청서 https://www.bokjiro.go.kr/a.hwp"]}}
    item: dict = {"id": "1"}
    assert pipeline._with_source("bokjiro_local", "1", norm, item) is True
    assert item["forms"] == [{"name": "신청서", "url": "https://www.bokjiro.go.kr/a.hwp"}]
    text = "".join(p["text"] for p in item["source_parts"])
    assert "월 20만 원씩 12개월" in text
    assert "[신청서]" in text
    assert item["source_info"]["id"] == "bokjiro_local:1"
    assert item["source_info"]["files"] == [{"name": "신청서", "chars": 13, "ok": True}]


def test_with_source_records_warning_instead_of_raising(monkeypatch):
    def fake_fetch(url, **kwargs):
        raise attachments.AttachmentError("첨부 요청이 실패했습니다(HTTP 404)")

    monkeypatch.setattr(pipeline.attach, "fetch_attachment", fake_fetch)
    pipeline._reset_attachment_budget()

    item: dict = {}
    pipeline._with_source("bokjiro_local", "1", {"extra": {"forms": ["신청서 https://www.bokjiro.go.kr/a.hwp"]}}, item)
    assert item["source_parts"] == []
    assert item["source_info"]["files"][0]["ok"] is False
    assert item["attachment_warnings"] and "HTTP 404" in item["attachment_warnings"][0]


def test_with_source_noop_without_forms():
    item = {"id": "1"}
    assert pipeline._with_source("gov24", "1", {"extra": {}}, item) is True
    assert item == {"id": "1"}


def test_program_row_keeps_source_forms_when_refiner_omits_them():
    norm = {
        "name": "청년월세 지원",
        "source": "bokjiro_local",
        "source_id": "x-1",
        "extra": {"forms": ["신청서 https://www.bokjiro.go.kr/a.hwp"]},
    }
    ref = {
        "target": "무주택 청년",
        "amount": "월 20만 원",
        "apply_method": "복지로",
        "deadline": "2026-12-31",
        "content_html": "<a href='https://www.bokjiro.go.kr'>원문</a>",
        "summary": "월세를 지원해요",
        "guide": {"checklist": ["무주택인가요?", "만 19~34세인가요?"]},
    }
    row = pipeline._program_row(norm, ref)
    assert row["guide"]["forms"] == [{"name": "신청서", "url": "https://www.bokjiro.go.kr/a.hwp"}]


def test_program_row_does_not_create_guide_from_nothing():
    norm = {"name": "사업", "source": "bokjiro_local", "source_id": "x-2", "extra": {"forms": []}}
    ref = {
        "target": "대상",
        "amount": "금액",
        "apply_method": "방문",
        "deadline": "상시",
        "content_html": "<a href='https://www.bokjiro.go.kr'>원문</a>",
        "summary": "요약",
    }
    row = pipeline._program_row(norm, ref)
    assert "guide" not in row


@pytest.mark.parametrize(
    "url,expected",
    [
        ("https://www.bokjiro.go.kr/a.hwp", True),
        ("http://www.bokjiro.go.kr/a.hwp", False),
        ("https://127.0.0.1/a.hwp", False),
        ("https://user:pass@example.go.kr/a.hwp", False),
        ("", False),
    ],
)
def test_is_form_url(url, expected):
    from gov_data.core.normalize import is_form_url

    assert is_form_url(url) is expected
