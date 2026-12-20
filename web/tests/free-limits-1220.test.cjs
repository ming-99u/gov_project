// 무료 한도 지키기 (2026-12-20) — Cloudflare Workers CPU 10ms · Supabase Egress 5GB.
//
// 12-19 Cloudflare 'Workers CPU 한도 100+회 초과' 알림, 12-15 Supabase '사용량 초과(1/14 부터 제한)' 알림.
// Supabase 로그 24시간으로 본 원인 둘을 여기서 지킨다.
//   1) 상세 페이지를 배포 때 앞 400건만 그려, 나머지 410건을 배포마다 Worker 가 요청 중에 다시 그렸다
//      (Worker 가 상세 424건 렌더 588회, 빌드는 400건) → 공개 글은 전부 미리 그린다
//   2) Vercel 이 아직 git push 마다 빌드하면서 운영 DB 를 같은 양만큼 한 번 더 읽었다
//      (운영 도메인은 2026-11-25 부터 Cloudflare) → Vercel 자동 배포를 끈다
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");
/** 주석을 뺀 코드만 본다 */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

// ── 1) 상세 페이지는 공개 글을 전부 미리 그린다 ─────────────────
const detail = code(read("app/post/[slug]/page.tsx"));
const fn = detail.slice(detail.indexOf("export async function generateStaticParams"));
assert.ok(fn.length > 0, "post/[slug] 에 generateStaticParams 가 없다");
assert.ok(
  !/\.slice\(0,\s*400\)/.test(fn.slice(0, 400)),
  "상세 미리 그리기를 400건으로 자르면 나머지 글이 배포마다 Worker 에서 렌더된다(CPU 10ms 초과)",
);
const cap = detail.match(/const MAX_PRERENDER = (\d+)/);
assert.ok(cap, "안전 상한 MAX_PRERENDER 가 없다");
assert.ok(Number(cap[1]) >= 2000, `MAX_PRERENDER(${cap[1]}) 가 공개 글 수(2026-12 기준 810건)보다 넉넉해야 한다`);
assert.match(fn, /listSitemapPrograms\(\)\.catch\(\(\) => \[\]\)/, "빌드 때 DB 를 못 읽어도 배포는 되어야 한다");

// ── 2) Vercel 자동 배포는 꺼 둔다 ────────────────────────────
const vercel = JSON.parse(read("vercel.json"));
assert.equal(
  vercel.git && vercel.git.deploymentEnabled,
  false,
  "Vercel 이 push 마다 빌드하면 운영 DB 를 한 번 더 읽는다 — vercel.json 의 git.deploymentEnabled 를 false 로",
);

console.log("free-limits-1220: ok");
