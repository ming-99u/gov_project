// lib/curated.ts · lib/curated-programs.ts — DB 행 → 페이지, 그리고 DB 가 없을 때의 fallback
// (node tests/curated.test.cjs)
const assert = require("node:assert/strict");
const ts = require("typescript");
const fs = require("node:fs");
const path = require("node:path");

/** Supabase 없는 환경(빌드·마이그레이션 전)을 흉내낸다 — publicDb() 가 던진다 */
const noDb = {
  publicDb() {
    throw new Error("SUPABASE_URL / SUPABASE_SERVICE_KEY 환경변수가 설정되지 않았습니다");
  },
};

const cache = new Map();
function load(file, stubs) {
  const abs = path.join(__dirname, "..", `${file}.ts`);
  if (cache.has(file)) return cache.get(file);
  const code = ts.transpileModule(fs.readFileSync(abs, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  cache.set(file, mod.exports);
  const localRequire = (id) => {
    if (id === "./supabase") return noDb;
    // JSON 은 TS 처럼 바꾸지 않고 그대로 읽는다 (lib/merged-duplicates.json — lib/duplicates.ts 가 읽는다)
    if (id.endsWith(".json")) {
      return JSON.parse(fs.readFileSync(path.join(__dirname, "..", path.posix.join(path.posix.dirname(file), id.slice(2))), "utf8"));
    }
    if (id.startsWith("./")) return load(path.posix.join(path.posix.dirname(file), id.slice(2)), stubs);
    return require(id);
  };
  new Function("exports", "require", "module", code)(mod.exports, localRequire, mod);
  cache.set(file, mod.exports);
  return mod.exports;
}

const curated = load("lib/curated");
const tags = load("lib/curated-tags");
const programs = load("lib/curated-programs");

// ── 분야 짐작 (정적 데이터 → category_tags) ────────────────────
assert.deepEqual(tags.guideCategoryTags({ programs: [{ href: "/category/childcare" }, { href: "/guide/x" }] }), ["육아"]);
assert.deepEqual(tags.compareCategoryTags({ calculators: [{ href: "/calculator/jeonse-loan" }] }), ["주거"]);
assert.deepEqual(tags.compareCategoryTags({ calculators: [{ href: "/calculator/unknown" }] }), []);

// ── 낱말 단서 (관련 지원사업) ──────────────────────────────────
assert.ok(tags.compareMatchKeywords("jeonse-loan").includes("버팀목"));
assert.ok(tags.guideMatchKeywords("after-quitting").includes("구직"));
assert.deepEqual(tags.compareMatchKeywords("nope"), []);
assert.deepEqual(tags.guideMatchKeywords("nope"), []);
// 페이지마다 낱말을 빠짐없이 적어 둠 — 분야만으로는 '기타복지'가 섞인다
for (const c of ["jeonse-loan", "unemployment-vs-national", "parental-vs-child-allowance"]) {
  assert.ok(tags.compareMatchKeywords(c).length > 0, `비교 낱말 없음: ${c}`);
}
for (const g of ["newlywed-pregnancy", "after-quitting", "jeonse-home", "single-youth", "childcare"]) {
  assert.ok(tags.guideMatchKeywords(g).length > 0, `가이드 낱말 없음: ${g}`);
}
// 낱말 목록은 두 글자 이상 — 짧은 낱말은 DB ilike 가 너무 넓게 잡는다
for (const k of [...Object.values(tags.COMPARE_MATCH_KEYWORDS).flat(), ...Object.values(tags.GUIDE_MATCH_KEYWORDS).flat()]) {
  assert.ok(k.length >= 2, `짧은 낱말: ${k}`);
}

// ── DB 행 → 가이드 ─────────────────────────────────────────────
const guideRow = {
  kind: "guide",
  slug: "newlywed-pregnancy",
  title: "DB 제목",
  short: "한 줄",
  description: "설명",
  keywords: ["신혼"],
  payload: {
    who: ["결혼 7년 이내"],
    intro: "소개",
    steps: [{ phase: "1단계", items: ["할 일"] }, { phase: "", items: ["버린다"] }],
    documents: ["주민등록등본"],
    calculators: [{ href: "/calculator/welfare", label: "복지 자격 진단" }],
    compares: [],
    programs: [{ href: "/category/childcare", label: "육아", note: "부모급여" }],
    faqs: [{ q: "질문", a: "답" }],
    official: { href: "https://www.bokjiro.go.kr", label: "복지로" },
    color: "#123456",
  },
  linked_program_slugs: ["parental-benefit"],
  category_tags: ["육아", "없는분야"],
  source_urls: ["https://www.bokjiro.go.kr", "http://insecure.example.com"],
  verified_at: "2026-11-01",
  status: "published",
};
const g = curated.rowToGuide(guideRow);
assert.equal(g.slug, "newlywed-pregnancy");
assert.equal(g.title, "DB 제목");
assert.equal(g.steps.length, 1); // phase 가 빈 단계는 버린다
assert.equal(g.updatedAt, "2026-11-01");
assert.deepEqual(g.categoryTags, ["육아"]); // 모르는 분야는 버린다
assert.deepEqual(g.sourceUrls, ["https://www.bokjiro.go.kr"]); // http 는 버린다
assert.deepEqual(g.programSlugs, ["parental-benefit"]);
assert.equal(g.color, "#123456");

// 필수 칸이 빠지면 null — 페이지는 정적 데이터로 간다
assert.equal(curated.rowToGuide({ ...guideRow, payload: { ...guideRow.payload, steps: [] } }), null);
assert.equal(curated.rowToGuide({ ...guideRow, payload: { ...guideRow.payload, official: { href: "javascript:alert(1)" } } }), null);
assert.equal(curated.rowToGuide({ ...guideRow, title: null }), null);
assert.equal(curated.rowToGuide({ ...guideRow, payload: null }), null);

// ── DB 행 → 비교 ───────────────────────────────────────────────
const compareRow = {
  kind: "compare",
  slug: "jeonse-loan",
  title: "A vs B",
  short: "한 줄",
  description: "설명",
  keywords: [],
  payload: {
    intro: "소개",
    a: { name: "A", href: "/calculator/jeonse-loan", summary: "설명 A" },
    b: { name: "B", href: "/calculator/jeonse-loan", summary: "설명 B" },
    verdict: "결론",
    table: { head: ["항목", "A", "B"], rows: [["한도", "1억", "2억"], ["빈칸", "", "x"]] },
    overlap: { title: "겹침", points: ["하나만"] },
    choose: [{ when: "상황", pick: "A" }],
    calculators: [{ href: "/calculator/jeonse-loan", label: "계산기" }],
    guides: [],
    faqs: [{ q: "질문", a: "답" }],
    official: { href: "https://www.bokjiro.go.kr", label: "복지로" },
    color: "#654321",
  },
  linked_program_slugs: [],
  category_tags: ["주거"],
  source_urls: [],
  verified_at: null,
  status: "published",
};
const c = curated.rowToCompare(compareRow);
assert.equal(c.table.rows.length, 1); // 빈 칸이 있는 행은 버린다 (표가 어긋나 보이지 않게)
assert.equal(c.updatedAt, "");
assert.equal(c.overlap.title, "겹침");
assert.equal(curated.rowToCompare({ ...compareRow, payload: { ...compareRow.payload, table: { head: ["a"], rows: [] } } }), null);

// ── 정적 + DB 합치기 — 정적 순서 유지, 같은 slug 는 DB 가 이김 ────
const base = [
  { slug: "a", updatedAt: "2026-01-01", title: "정적 A" },
  { slug: "b", updatedAt: "2026-01-01", title: "정적 B" },
];
const merged = curated.mergeGuides(base, [
  { slug: "b", updatedAt: "2026-11-01", title: "DB B" },
  { slug: "c", updatedAt: "2026-11-02", title: "DB C" },
]);
assert.deepEqual(merged.map((x) => x.slug), ["a", "b", "c"]);
assert.equal(merged[1].title, "DB B");
assert.equal(merged[1].updatedAt, "2026-11-01");
assert.equal(merged[0].title, "정적 A");
// DB 행에 확인일이 비어 있으면 정적 확인일을 남긴다
assert.equal(curated.mergeGuides(base, [{ slug: "a", updatedAt: "", title: "DB A" }])[0].updatedAt, "2026-01-01");
assert.deepEqual(curated.mergeCompares(base, []), base);

// ── 목록 배지용 짧은 마감 문구 — 원문 문장은 배지에 넣지 않는다 ──────
assert.equal(programs.shortDeadlineLabel(null, null, "상시 신청 가능"), "상시");
assert.equal(programs.shortDeadlineLabel(null, null, "예산 소진 시"), "마감일 확인");
// 공고 원문 마감 문장(298px)이 배지로 새지 않는다
assert.equal(programs.shortDeadlineLabel(null, null, "잔금지급일과 전입일 중 빠른 날부터 3개월 이내"), "마감일 확인");
assert.equal(programs.shortDeadlineLabel(-1, "2026-11-20", "마감"), "마감");
assert.equal(programs.shortDeadlineLabel(0, "2026-11-24", "오늘 마감"), "오늘 마감");
assert.equal(programs.shortDeadlineLabel(3, "2026-11-27", "11월 27일까지"), "D-3");
assert.equal(programs.shortDeadlineLabel(45, "2026-12-31", "12월 31일까지"), "12월 31일까지");

// ── DB 가 없을 때: 목록은 빈 배열, 화면은 정적 데이터로 ────────────
(async () => {
  assert.deepEqual(await curated.guidesFromDb(), []);
  assert.deepEqual(await curated.comparesFromDb(), []);
  assert.deepEqual(await programs.listCuratedPrograms({ categories: ["육아"] }), []);
  assert.deepEqual(await programs.listCuratedPrograms({ slugs: ["x"], categories: ["육아"], limit: 3 }), []);
  assert.deepEqual(await programs.listCuratedPrograms({ keywords: ["전세", "버팀목"], categories: ["주거"], limit: 5 }), []);
  console.log("Curated page checks passed");
})();
