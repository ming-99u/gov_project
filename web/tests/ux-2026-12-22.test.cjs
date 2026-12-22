// 복지모아 2026-12-22 점검에서 고친 것 (node tests/ux-2026-12-22.test.cjs)
//   · /llms-full.txt 분할 — 300건씩 /llms-full-1.txt, -2.txt … + /llms-full.txt·/llms.txt 목차
//   · (배포 워밍 307 다중 홉 테스트는 워크플로 파일 변경과 함께 별도 반영 — workflows 권한으로 PR 에서 뺐다)
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { lib } = require("./_load-ts.cjs");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");

// ── 1) /llms-full.txt 분할 (lib/llms-full.ts) ────────────────────
const llmsFull = lib("llms-full");
const SITE = "https://gov.mmiinngg.com";

test("llmsFullParts — 866건을 300건씩 3개 파일로 나눈다", () => {
  const parts = llmsFull.llmsFullParts(866, SITE);
  assert.equal(parts.length, 3);
  assert.deepEqual(
    parts.map((p) => [p.part, p.start, p.end, p.count]),
    [
      [1, 1, 300, 300],
      [2, 301, 600, 300],
      [3, 601, 866, 266],
    ]
  );
  assert.equal(parts[0].href, `${SITE}/llms-full-1.txt`);
  assert.equal(parts[2].href, `${SITE}/llms-full-3.txt`);
  assert.deepEqual(llmsFull.llmsFullParts(0, SITE), []);
  assert.equal(llmsFull.llmsFullParts(300, SITE).length, 1);
  assert.equal(llmsFull.llmsFullParts(301, SITE).length, 2);
});

test("llmsFullIndexLines — 목차는 파일 수·범위·주소와 첫 파일 링크를 담는다", () => {
  const lines = llmsFull.llmsFullIndexLines(866, SITE);
  const text = lines.join("\n");
  assert.match(text, /공개된 지원사업 866건을 300건씩 3개 파일로/);
  assert.match(text, /1\/3 · 1–300번째 300건: https:\/\/gov\.mmiinngg\.com\/llms-full-1\.txt/);
  assert.match(text, /3\/3 · 601–866번째 266건: https:\/\/gov\.mmiinngg\.com\/llms-full-3\.txt/);
  assert.match(text, /첫 파일: https:\/\/gov\.mmiinngg\.com\/llms-full-1\.txt/);
  assert.match(text, /api\/programs\?pageSize=100&offset=0/);
});

test("llmsFullPartLines — 한 파일은 300건·앞뒤 파일 링크를 담고 없는 번호는 null", () => {
  const programs = Array.from({ length: 605 }, (_, i) => ({
    slug: `slug-${i + 1}`,
    name: `지원사업 ${i + 1}`,
    category: "주거",
    region: "서울",
    district: "강남구",
    summary: "요약",
    amount: "월 10만원",
    deadline: null,
    application_end: null,
  }));
  const first = llmsFull.llmsFullPartLines(programs, 1, SITE).join("\n");
  assert.match(first, /\(1\/3 · 1–300번째 · 300건\)/);
  assert.match(first, /공개된 지원사업 605건 중 1–300번째 300건/);
  assert.match(first, /다음 파일: https:\/\/gov\.mmiinngg\.com\/llms-full-2\.txt/);
  assert.doesNotMatch(first, /이전 파일:/);
  assert.match(first, /\/post\/slug-1\)/);
  assert.doesNotMatch(first, /\/post\/slug-301\)/);
  const second = llmsFull.llmsFullPartLines(programs, 2, SITE).join("\n");
  assert.match(second, /이전 파일: .*llms-full-1\.txt · 다음 파일: .*llms-full-3\.txt/);
  const third = llmsFull.llmsFullPartLines(programs, 3, SITE).join("\n");
  assert.match(third, /\(3\/3 · 601–605번째 · 5건\)/);
  assert.match(third, /이전 파일: .*llms-full-2\.txt/);
  assert.doesNotMatch(third, /다음 파일:/);
  assert.match(third, /\/post\/slug-605\)/);
  assert.equal(llmsFull.llmsFullPartLines(programs, 4, SITE), null);
  assert.equal(llmsFull.llmsFullPartLines(programs, 0, SITE), null);
  assert.equal(llmsFull.llmsFullPartLines(programs, NaN, SITE), null);
});

test("/llms-full.txt 는 목차, /api/llms-full/[part] 는 파일 한 장, rewrite·엣지 캐시가 잇는다", async () => {
  const indexRoute = read("app/llms-full.txt/route.ts");
  assert.match(indexRoute, /llmsFullIndexLines/);
  assert.match(indexRoute, /export const revalidate = false/);
  assert.doesNotMatch(indexRoute, /programLine/, "목차 파일에는 전수 목록을 다시 싣지 않는다");

  const partRoute = read("app/api/llms-full/[part]/route.ts");
  assert.match(partRoute, /llmsFullPartLines/);
  assert.match(partRoute, /generateStaticParams/);
  assert.match(partRoute, /status: 404/);

  const config = read("next.config.js");
  assert.match(config, /source: `\/llms-full-\$\{i \+ 1\}\.txt`/);
  assert.match(config, /destination: `\/api\/llms-full\/\$\{i \+ 1\}`/);

  const rules = await import(pathToFileURL(path.join(web, "edge-cache-rules.mjs")).href);
  const partRule = rules.dataRule("/llms-full-2.txt");
  assert.ok(partRule, "/llms-full-2.txt 가 엣지 캐시 대상이어야 한다");
  assert.equal(partRule.ttl, 3600);
  assert.ok(rules.dataRule("/llms-full.txt"));
  assert.equal(rules.dataRule("/llms-full-abc.txt"), null);

  const llmsRoute = read("app/llms.txt/route.ts");
  assert.match(llmsRoute, /llms-full-1\.txt/, "llms.txt 가 첫 분할 파일을 안내한다");
  assert.match(llmsRoute, /llms-full\.txt/, "llms.txt 가 llms-full 목차를 안내한다");
  assert.match(llmsRoute, /300건씩/);
});

console.log("ux-2026-12-22: ok");
