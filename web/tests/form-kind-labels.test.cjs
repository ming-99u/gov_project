// 첨부 파일 이름 → 화면에 적을 이름 (lib/form-download.ts)
// 2026-12-13 점검: 청주시 입양축하금 글의 "2026년 아동분야사업안내(1권).pdf" 처럼 안내서인데도
// 다운로드 안내 화면이 '서식 다운로드' 배지와 "신청에 쓰는 서식이에요" 문구를 붙였다.
// 파일 이름에 서식/신청서/양식/별지가 있으면 서식, 공고/안내/지침/계획 등이면 공고문·안내서로 나눈다.
const test = require("node:test");
const assert = require("node:assert/strict");
const { lib } = require("./_load-ts.cjs");

const { attachmentKind, attachmentBadge, attachmentNoun } = lib("form-download");

test("attachmentKind — 서식·신청서·별지가 든 이름은 서식", () => {
  assert.equal(attachmentKind("입양축하금 신청서.hwp"), "form");
  assert.equal(attachmentKind("2026년 신청서(개정).hwpx"), "form");
  assert.equal(attachmentKind("별지 제1호 서식.hwp"), "form");
  assert.equal(attachmentKind("개인정보 동의서.pdf"), "form");
  assert.equal(attachmentKind("사업 참여 신청 양식.hwp"), "form");
});

test("attachmentKind — 공고문·안내·지침·계획이 든 이름은 공고문·안내서", () => {
  assert.equal(attachmentKind("2026년 아동분야사업안내(1권).pdf"), "document");
  assert.equal(attachmentKind("2026년 청년월세지원 사업 공고문.hwp"), "document");
  assert.equal(attachmentKind("2026년 사업 시행지침.pdf"), "document");
  assert.equal(attachmentKind("붙임1. 2027년 사업계획.hwp"), "document");
  assert.equal(attachmentKind("사업 안내 리플릿.pdf"), "document");
});

test("attachmentKind — 둘 다 걸리면 서식, 아무 낱말도 없으면 기타", () => {
  assert.equal(attachmentKind("입양축하금 신청서 및 사업안내.hwp"), "form");
  assert.equal(attachmentKind("자료집.zip"), "other");
  assert.equal(attachmentKind(""), "other");
});

test("attachmentBadge — 화면에 붙는 이름", () => {
  assert.equal(attachmentBadge("입양축하금 신청서.hwp"), "서식 다운로드");
  assert.equal(attachmentBadge("2026년 아동분야사업안내(1권).pdf"), "공고문·안내서");
  assert.equal(attachmentBadge("자료집.zip"), "첨부 파일");
  assert.equal(attachmentNoun("2026년 아동분야사업안내(1권).pdf"), "공고문·안내서");
  assert.equal(attachmentNoun("입양축하금 신청서.hwp"), "서식");
});
