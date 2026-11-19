// lib/guides.ts · lib/compares.ts — 내용·링크 무결성 (node tests/guides.test.cjs)
// 새 가이드·비교를 추가했는데 계산기 주소가 틀리거나 표 칸이 비는 일을 막는다.
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const path = require("node:path");

function loadTs(rel) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", rel), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const m = { exports: {} };
  new Function("exports", "require", "module", code)(m.exports, require, m);
  return m.exports;
}

const { GUIDES, GUIDE_SLUGS, guide } = loadTs("lib/guides.ts");
const { COMPARES, COMPARE_SLUGS, compare } = loadTs("lib/compares.ts");

const calcDirs = fs.readdirSync(path.join(__dirname, "../app/calculator")).filter((d) =>
  fs.existsSync(path.join(__dirname, "../app/calculator", d, "page.tsx"))
);

function checkHref(href, where) {
  assert.ok(href.startsWith("/"), `${where}: 내부 링크가 아니에요 (${href})`);
  if (href.startsWith("/calculator/")) {
    const slug = href.slice("/calculator/".length);
    assert.ok(calcDirs.includes(slug), `${where}: 없는 계산기 주소 (${href})`);
  } else if (href.startsWith("/guide/")) {
    assert.ok(GUIDE_SLUGS.includes(href.slice("/guide/".length)), `${where}: 없는 가이드 주소 (${href})`);
  } else if (href.startsWith("/compare/")) {
    assert.ok(COMPARE_SLUGS.includes(href.slice("/compare/".length)), `${where}: 없는 비교 주소 (${href})`);
  } else if (href.startsWith("/category/")) {
    assert.ok(fs.existsSync(path.join(__dirname, "../app/category/[slug]")), `${where}: 분야 페이지가 없어요`);
  } else {
    const allowed = ["/", "/me", "/guide", "/compare", "/latest", "/glossary"];
    assert.ok(allowed.includes(href), `${where}: 확인되지 않은 주소 (${href})`);
  }
}

// ── 가이드 ──────────────────────────────────────────────────
assert.equal(new Set(GUIDE_SLUGS).size, GUIDES.length, "가이드 slug 중복");
assert.ok(GUIDES.length >= 5, "상황별 가이드는 5개 이상");

for (const g of GUIDES) {
  assert.ok(g.title && g.description && g.intro, `${g.slug}: 제목·설명·소개가 비었어요`);
  assert.ok(g.description.length <= 200, `${g.slug}: 설명이 너무 길어요`);
  assert.ok(g.steps.length >= 3, `${g.slug}: 단계가 3개 미만`);
  for (const s of g.steps) {
    assert.ok(s.phase && s.items.length >= 1, `${g.slug}: 단계 내용이 비었어요`);
  }
  assert.ok(g.documents.length >= 3, `${g.slug}: 준비서류가 3개 미만`);
  assert.ok(g.faqs.length >= 3, `${g.slug}: FAQ가 3개 미만`);
  for (const f of g.faqs) assert.ok(f.q && f.a, `${g.slug}: FAQ 빈 항목`);
  assert.ok(g.calculators.length >= 2, `${g.slug}: 계산기 링크가 2개 미만`);
  assert.ok(g.programs.length >= 2, `${g.slug}: 관련 사업 링크가 2개 미만`);
  [...g.calculators, ...g.compares, ...g.programs].forEach((l) => checkHref(l.href, g.slug));
  assert.match(g.updatedAt, /^\d{4}-\d{2}-\d{2}$/, `${g.slug}: 확인일 형식`);
  assert.match(g.color, /^#[0-9A-Fa-f]{6}$/, `${g.slug}: 색 형식`);
  assert.equal(guide(g.slug).slug, g.slug);
}

// ── 비교 ────────────────────────────────────────────────────
assert.equal(new Set(COMPARE_SLUGS).size, COMPARES.length, "비교 slug 중복");
assert.ok(COMPARES.length >= 3, "비교 페이지는 3개 이상");

for (const c of COMPARES) {
  assert.ok(c.title && c.description && c.intro && c.verdict, `${c.slug}: 필수 문장이 비었어요`);
  assert.equal(c.table.head.length, 3, `${c.slug}: 비교표 머리글은 3칸`);
  assert.ok(c.table.rows.length >= 5, `${c.slug}: 비교표 행이 5개 미만`);
  for (const row of c.table.rows) {
    assert.equal(row.length, 3, `${c.slug}: 표 행 칸 수`);
    row.forEach((cell) => assert.ok(String(cell).trim().length > 0, `${c.slug}: 표에 빈 칸 (${row[0]})`));
  }
  assert.ok(c.overlap.points.length >= 2, `${c.slug}: 중복 수혜 설명이 부족해요`);
  assert.ok(c.choose.length >= 3, `${c.slug}: 상황별 선택이 3개 미만`);
  assert.ok(c.faqs.length >= 2, `${c.slug}: FAQ가 2개 미만`);
  [...c.calculators, ...c.guides].forEach((l) => checkHref(l.href, c.slug));
  assert.match(c.updatedAt, /^\d{4}-\d{2}-\d{2}$/, `${c.slug}: 확인일 형식`);
  assert.equal(compare(c.slug).slug, c.slug);
}

console.log("Guide/compare content checks passed");
