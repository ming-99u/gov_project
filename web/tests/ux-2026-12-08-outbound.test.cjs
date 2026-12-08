// 2026-12-08 외부 이탈 링크 위치 정리 — 상세 페이지의 '신청·원문' 은 글 맨 끝 한 곳에만
//
// 지키려는 것
//  1) 첫 화면 제목 카드(히어로)에서 정부 사이트로 내보내지 않는다
//  2) '신청 방법 보기 ↓' 같은 안내는 사이트 안 이동(앵커)이라 그대로 둔다
//  3) 원문·신청 링크 자체는 없애지 않는다 — 글의 맨 끝 '신청 안내' 카드에서 한 번
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const page = fs.readFileSync(path.join(__dirname, "..", "app/post/[slug]/page.tsx"), "utf8");
const at = (needle) => page.indexOf(needle);

// ── 1) 제목 카드의 외부 버튼을 걷었다 ────────────────────────────────────
assert.equal(at('place: "header"'), -1, "제목 카드의 신청 버튼(GA place=header)은 걷었다");
assert.equal(at('place: "header-source"'), -1, "제목 카드의 '공고 원문 보기' 링크도 걷었다");

const headerEnd = at("</Card></header>");
assert.ok(headerEnd > 0, "제목 카드 경계를 찾는다");
const header = page.slice(0, headerEnd);
assert.ok(!/href=\{primaryHref\}/.test(header), "제목 카드 안에 외부 신청 링크가 없다");
assert.ok(!/href=\{post\.공식URL\}/.test(header), "제목 카드 안에 원문 링크가 없다");
assert.match(header, /신청 방법 보기 ↓/, "첫 화면에는 사이트 안 이동 버튼만 남긴다");

// ── 2) 링크는 글의 맨 끝 한 곳 ───────────────────────────────────────────
const bodyCta = at('<Card id="apply-cta"');
assert.ok(bodyCta > 0, "본문 끝 '신청 안내' 카드가 있다");
assert.ok(bodyCta > at("<AlertCta"), "알림 카드 뒤 — 마지막 블록이다");
assert.ok(bodyCta > at("<TrustBox"), "신뢰 박스(출처·확인일) 뒤");
assert.ok(bodyCta > at("<DetailPrograms"), "비슷한 지원사업 카드 뒤");
assert.ok(bodyCta > at("신청 전에 같이 보면 좋아요"), "계산기·가이드 카드 뒤");
assert.equal(page.match(/place: "body"/g)?.length, 1, "외부 신청 링크는 한 번만 둔다");

// 본문 끝 카드의 링크는 그대로 살아 있다(실제 신청은 여기서 한다)
const ctaBlock = page.slice(bodyCta, page.indexOf("</Card>", bodyCta));
assert.match(ctaBlock, /href=\{primaryHref\}/, "신청 페이지·원문으로 가는 버튼");
assert.match(ctaBlock, /공고 원문 보기 ↗/, "신청 페이지가 따로 있을 때 원문 링크도 함께");

// ── 3) 원문만 있는 글의 안내 배너도 밖으로 내보내지 않는다 ────────────────
assert.ok(!/endContent=\{post\.공식URL/.test(page), "배너의 '원문 보기' 링크는 걷었다");
assert.match(page, /공고 원문은 글 맨 끝 ‘신청 안내’에서 확인할 수 있어요/, "배너는 글 끝을 가리킨다");

console.log("ux-2026-12-08-outbound: ok");
