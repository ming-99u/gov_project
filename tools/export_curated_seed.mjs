#!/usr/bin/env node
/**
 * 정적 큐레이션 데이터 → DB 시드 JSON
 *
 *   node tools/export_curated_seed.mjs
 *
 * web/lib/guides.ts · lib/compares.ts · lib/calc-rules.ts 를 그대로 읽어 pipeline/sql/seed/curated_pages.json 을 만든다.
 * gov-data MCP 의 `curated_seed` 가 이 파일을 curated_pages 에 넣는다(마이그레이션 020).
 * calc_rule 은 계산기 법정 수치의 **기본값**(lib/calc-rules.ts DEFAULT_CALC_RULES)이다 — DB 에서 고치기 전 상태를 그대로 담는다.
 * 정적 데이터를 고쳤는데 시드가 낡는 일을 막으려고 web/tests/curated-seed.test.cjs 가 같은 계산을 해서 비교한다.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const web = path.join(root, "web");
const outFile = path.join(root, "pipeline", "sql", "seed", "curated_pages.json");

const require = createRequire(path.join(web, "package.json"));
const ts = require("typescript");

/** 아주 작은 TS 로더 — 상대 경로 import 만 따라간다 (웹 코드는 @/ 별칭을 쓰지 않는 lib 안에서만 읽는다) */
const cache = new Map();
function loadTs(file) {
  const abs = file.endsWith(".ts") ? file : `${file}.ts`;
  if (cache.has(abs)) return cache.get(abs);
  const code = ts.transpileModule(fs.readFileSync(abs, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  cache.set(abs, mod.exports); // 순환 import 대비 — 평가 중에도 부분 exports 를 돌려준다
  const localRequire = (id) => {
    if (!id.startsWith(".")) throw new Error(`상대 경로가 아닌 import 는 읽지 않는다: ${id} (${abs})`);
    return loadTs(path.resolve(path.dirname(abs), id));
  };
  new Function("exports", "require", "module", code)(mod.exports, localRequire, mod);
  cache.set(abs, mod.exports);
  return mod.exports;
}

export function buildSeed() {
  const { GUIDES } = loadTs(path.join(web, "lib", "guides.ts"));
  const { COMPARES } = loadTs(path.join(web, "lib", "compares.ts"));
  const { guideCategoryTags, compareCategoryTags } = loadTs(path.join(web, "lib", "curated-tags.ts"));
  const { DEFAULT_CALC_RULES, CALC_RULE_META } = loadTs(path.join(web, "lib", "calc-rules.ts"));

  const guides = GUIDES.map((g) => {
    const { slug, title, short, description, keywords, updatedAt, ...rest } = g;
    return {
      kind: "guide",
      slug,
      title,
      short,
      description,
      keywords,
      payload: rest, // who·intro·steps·documents·calculators·compares·programs·faqs·official·color
      linked_program_slugs: [],
      category_tags: guideCategoryTags(g),
      source_urls: [g.official.href],
      verified_at: updatedAt,
      status: "published",
    };
  });

  const compares = COMPARES.map((c) => {
    const { slug, title, short, description, keywords, updatedAt, ...rest } = c;
    return {
      kind: "compare",
      slug,
      title,
      short,
      description,
      keywords,
      payload: rest, // intro·a·b·verdict·table·overlap·choose·calculators·guides·faqs·official·color
      linked_program_slugs: [],
      category_tags: compareCategoryTags(c),
      source_urls: [c.official.href],
      verified_at: updatedAt,
      status: "published",
    };
  });

  return [...guides, ...compares, ...buildCalcRules(DEFAULT_CALC_RULES, CALC_RULE_META)];
}

/** 계산기 법정 수치(calc_rule) — slug 는 /calculator/<slug>. payload = 기본값 그대로 */
function buildCalcRules(defaults, metaMap) {
  return Object.entries(defaults).map(([slug, payload]) => {
    const meta = metaMap[slug];
    return {
      kind: "calc_rule",
      slug,
      title: meta.title,
      short: meta.short,
      description: meta.description,
      keywords: [],
      payload, // 숫자·배열·객체만 (계산기가 쓰는 모양 그대로)
      linked_program_slugs: [],
      category_tags: [], // 계산기는 분야와 무관 — curated_stale 도 이 kind 는 분야를 보지 않는다
      source_urls: meta.sourceUrls,
      verified_at: meta.verifiedAt,
      status: "published",
    };
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && process.env.CURATED_SEED_STDOUT === "1") {
  // 테스트(web/tests/curated-seed.test.cjs)가 파일과 같은지 비교할 때 — 쓰지 않고 찍기만 한다
  process.stdout.write(`${JSON.stringify(buildSeed(), null, 2)}\n`);
} else if (isMain) {
  const rows = buildSeed();
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, `${JSON.stringify(rows, null, 2)}\n`, "utf8");
  const guides = rows.filter((r) => r.kind === "guide").length;
  const compares = rows.filter((r) => r.kind === "compare").length;
  const calcRules = rows.filter((r) => r.kind === "calc_rule").length;
  console.log(`[curated] ${outFile} — 가이드 ${guides} · 비교 ${compares} · 계산기 수치 ${calcRules} (${rows.length}건)`);
}
