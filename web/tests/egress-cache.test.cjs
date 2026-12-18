// Supabase 전송량(egress) 줄이기 — 캐시 머리표와 무거운 칸 분리를 지킨다 (2026-12-12).
//
// 왜: Supabase Egress 가 6.8GB/5GB 로 넘쳤다(2026-12-12 진단). 공고 데이터는 하루 한 번(수집 뒤
// 재배포)만 바뀌는데, 크롤러·에이전트가 같은 주소를 거듭 부를 때마다 캐시가 짧아 다시 읽었고,
// 서식 안내 화면은 서식이 없는 글까지 전 칸(원문 HTML 포함)으로 읽어 그린 뒤 버렸다.
// 여기서 지키는 것:
//  1) 공개 읽기 응답은 1시간 이상 캐시한다(사이트맵·프로그램·통계·본문·추천).
//  2) 서식 안내는 원문 본문(content_html)을 빼고 읽고, 미리 그릴 대상은 서식이 있는 글만 고른다.
//  3) 자격 매칭 후보 풀은 캐시되는 공개 읽기(publicDb)로 받는다 — 요청마다 600행을 다시 읽지 않는다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const web = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(web, p), 'utf8');

/** 응답 헤더에서 s-maxage 숫자 (없으면 0) */
function sMaxAge(src) {
  const m = src.match(/s-maxage=(\d+)/);
  return m ? Number(m[1]) : 0;
}

// ── 1) 공개 읽기 캐시 ────────────────────────────────────────
const CACHED = [
  'app/api/sitemap/route.ts',
  'app/api/programs/route.ts',
  'app/api/stats/route.ts',
  // 2026-12-16: 글 한 건 조회는 쿼리형(/api/post?slug=)과 경로형(/api/post/{slug})이 같은 응답을 쓰도록
  // lib/post-api.ts 로 옮겼다 — 캐시 머리표도 그 파일에 있다.
  'lib/post-api.ts',
  'app/api/post/related/route.ts',
];
for (const rel of CACHED) {
  const src = read(rel);
  const ttl = sMaxAge(src);
  assert.ok(ttl >= 3600, `${rel} 의 s-maxage 는 3600 이상이어야 한다(지금 ${ttl}) — 공고는 하루 한 번만 바뀐다`);
  assert.match(src, /stale-while-revalidate=\d+/, `${rel} 에 stale-while-revalidate 가 없다`);
}

// ── 2) 서식 안내 페이지 — 원문 본문을 빼고 읽는다 ─────────────
const db = read('lib/db.ts');
const downloadFn = db.slice(db.indexOf('const DOWNLOAD_COLUMNS'), db.indexOf('export async function findProgramForDownload'));
assert.ok(downloadFn.length > 0, 'lib/db.ts 에 DOWNLOAD_COLUMNS 가 없다');
assert.ok(/guide/.test(downloadFn), '서식 파일 주소는 guide.forms 에 있으므로 guide 는 남긴다');
assert.ok(!/content_html/.test(downloadFn), '서식 안내는 본문을 그리지 않는다 — DOWNLOAD_COLUMNS 에서 content_html 을 빼야 한다');
assert.match(db, /export async function findProgramForDownload\(/, 'findProgramForDownload 가 없다');

const downloadPage = read('app/post/[slug]/download/page.tsx');
assert.match(downloadPage, /findProgramForDownload/, '서식 안내 화면은 가벼운 조회(findProgramForDownload)를 써야 한다');
assert.ok(
  !/findProgramForDetail/.test(downloadPage),
  '서식 안내 화면이 상세용 전 칸 조회를 쓰면 배포마다 400쪽 × 전 칸을 다시 읽는다',
);
assert.match(downloadPage, /listFormProgramSlugs/, '미리 그릴 대상은 서식이 있는 글만 골라야 한다(listFormProgramSlugs)');
assert.match(
  downloadPage,
  /if \(formSlugs\.length\) return formSlugs\.map/,
  '서식 목록이 비었을 때(조건을 못 쓰는 DB)는 예전처럼 전체 목록으로 물러선다',
);

// ── 3) 자격 매칭 후보 풀은 캐시되는 공개 읽기 ──────────────────
const pool = db.slice(db.indexOf('export async function fetchMatchPool'), db.indexOf('export async function fetchEligibleCandidates'));
assert.ok(pool.length > 0, 'fetchMatchPool 을 찾지 못했다');
assert.match(pool, /await publicDb\(\)/, '매칭 후보 풀은 publicDb()(캐시)로 읽는다 — 요청마다 600행을 다시 읽으면 전송량이 커진다');
assert.ok(!/await db\(\)/.test(pool), 'fetchMatchPool 에 캐시 없는 db() 가 남아 있다');

// ── 5) 요청마다 DB 를 읽던 공개 파일·API 를 정적/엣지 캐시로 (2026-12-17) ──
//  llms.txt 는 revalidate 가 없어 요청마다 공고 목록(최대 1,000행)·시군구 집계·분야 건수 6회를
//  다시 읽었다. 크롤러·AI 에이전트가 거듭 가져가면서 전송량·CPU 가 그대로 늘었다.
const llmsRoute = read('app/llms.txt/route.ts');
assert.match(llmsRoute, /export const revalidate = false/, 'llms.txt 는 배포 때 만들어 두는 정적 파일이어야 한다');
assert.ok(
  !/export const dynamic = ["']force-dynamic["']/.test(llmsRoute),
  'llms.txt 가 요청마다 다시 그려지면 안 된다',
);

//  엣지 캐시: Worker 가 만든 응답은 Cache-Control 만으로 CDN 에 남지 않는다 — Cache API 에 직접 담는다.
//  2026-12-18: 판단 규칙을 edge-cache-rules.mjs 로 나눴다(테스트가 직접 부를 수 있게) — 목록은 그 파일에 있다.
const edge = read('edge-cache.mjs');
const edgeRules = read('edge-cache-rules.mjs');
for (const target of ['sitemap', 'llms', 'llms-full', 'api/programs', 'api/post/related', 'api/community/counts']) {
  // 정규식 표기는 슬래시를 이스케이프해 적는다(\/) — 글자만 보고 찾는다
  assert.ok(edgeRules.replace(/\\/g, '').includes(target), `엣지 캐시 목록에 ${target} 이 없다`);
}
assert.match(edgeRules, /request\.headers\.get\("Origin"\)/, 'CORS 요청(Origin 헤더)은 캐시하지 않는다');
assert.match(edge, /stale-while-revalidate/, '캐시 응답에 stale-while-revalidate 를 붙인다');

//  시도 허브 metadata 가 500행을 받아 length 만 보던 것 → head count
const regionPage = read('app/region/[sido]/page.tsx');
assert.match(regionPage, /countVisibleProgramsByRegion/, '지역 metadata 는 건수만 센다(행을 받지 않는다)');
assert.ok(
  !/listProgramsByRegion\(sido, null, 500\)/.test(regionPage),
  '배포마다 17쪽 x 500행을 헛되게 읽으면 안 된다',
);

// ── 4) 파이프라인 — 이어서 처리할 때 대용량 칸을 빼고 읽는다 ────
const pipelinePy = fs.readFileSync(path.join(web, '..', 'mcp/gov_data/src/gov_data/core/pipeline.py'), 'utf8');
assert.match(
  pipelinePy,
  /staging_select\(\s*"pending_detail",\s*ad\.name,\s*limit=detail_budget,\s*select="source_id,normalized"/,
  'pending_detail 조회는 select 를 좁혀 raw_detail(원문 HTML)까지 받지 않는다',
);

console.log('Egress cache checks passed');
