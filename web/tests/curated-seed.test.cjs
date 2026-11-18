// pipeline/sql/seed/curated_pages.json 가 web/lib/guides.ts·lib/compares.ts 와 같은지 (node tests/curated-seed.test.cjs)
// 정적 데이터를 고치고 시드를 다시 만들지 않으면 DB 에는 옛 본문이 들어간다 — 그 어긋남을 여기서 잡는다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..", "..");
const seedFile = path.join(root, "pipeline", "sql", "seed", "curated_pages.json");
assert.ok(fs.existsSync(seedFile), "시드 파일이 없어요 — node tools/export_curated_seed.mjs");

const run = spawnSync(process.execPath, [path.join(root, "tools", "export_curated_seed.mjs")], {
  env: { ...process.env, CURATED_SEED_STDOUT: "1" },
  encoding: "utf8",
});
assert.equal(run.status, 0, `시드 생성 실패: ${run.stderr}`);

const fresh = JSON.parse(run.stdout);
const saved = JSON.parse(fs.readFileSync(seedFile, "utf8"));

assert.deepEqual(
  saved,
  fresh,
  "시드가 정적 데이터와 다릅니다 — `node tools/export_curated_seed.mjs` 로 다시 만드세요"
);

// 최소 규격 — DB에 들어가기 전에 걸러 준다 (curated_seed 도 같은 것을 본다)
for (const row of saved) {
  assert.ok(["guide", "compare"].includes(row.kind), `${row.slug}: kind`);
  assert.match(row.slug, /^[a-z0-9][a-z0-9-]*$/, `${row.slug}: slug`);
  assert.ok(row.title && row.short && row.description, `${row.slug}: 제목·한 줄·설명`);
  assert.match(row.verified_at, /^\d{4}-\d{2}-\d{2}$/, `${row.slug}: 확인일`);
  assert.equal(row.status, "published");
  assert.ok(row.source_urls.every((u) => u.startsWith("https://")), `${row.slug}: 공식 링크는 https`);
  assert.ok(row.category_tags.length >= 1, `${row.slug}: 분야가 하나도 없어요`);
  assert.ok(Array.isArray(row.linked_program_slugs), `${row.slug}: linked_program_slugs`);
  assert.ok(row.payload && typeof row.payload === "object", `${row.slug}: payload`);
  if (row.kind === "guide") {
    assert.ok(row.payload.steps.length >= 3, `${row.slug}: 단계 3개 이상`);
    assert.ok(row.payload.faqs.length >= 3, `${row.slug}: FAQ 3개 이상`);
  } else {
    assert.equal(row.payload.table.head.length, 3, `${row.slug}: 비교표 머리글 3칸`);
  }
}

const slugs = new Set(saved.map((r) => `${r.kind}/${r.slug}`));
assert.equal(slugs.size, saved.length, "kind/slug 중복");
console.log(`Curated seed checks passed (${saved.length}건)`);
