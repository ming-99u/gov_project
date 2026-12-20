// 계산기 페이지 공통 조건 — 모든 /calculator/<slug> 가 ① 구조화 데이터(WebApplication+FAQPage)를 내고
// ② 결과 아래 '지금 접수 중인 지원사업·준비서류' 카드를 그리는지 파일에서 확인한다.
// 계산기를 새로 추가할 때 이 두 가지를 빠뜨리면 여기서 걸린다 (lib/calc-guides.ts 해설이 없으면 연결할 분야도 없다).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const calcRoot = path.join(root, 'app/calculator');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const slugs = fs
  .readdirSync(calcRoot, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

assert.ok(slugs.length >= 9, `계산기가 ${slugs.length}개뿐 — 목록이 줄었다면 파일이 빠진 것`);
assert.deepEqual(
  slugs,
  ['apartment', 'basic-pension', 'earned-income', 'health-insurance', 'jeonse-loan', 'parental-leave', 'salary', 'severance', 'unemployment', 'weekly-holiday-pay', 'welfare', 'year-end-tax'],
  '계산기 목록이 바뀌었다 — lib/calc-guides.ts·app/calculator 목록을 함께 고친다',
);

const guides = read('lib/calc-guides.ts');
const calcGuideComponent = read('components/CalcGuide.tsx');
assert.match(calcGuideComponent, /"@type": "WebApplication"/, 'CalcGuide 가 WebApplication 구조화 데이터를 낸다');
assert.match(calcGuideComponent, /"@type": "FAQPage"/, 'CalcGuide 가 FAQPage 구조화 데이터를 낸다');
assert.match(calcGuideComponent, /application\/ld\+json/, 'CalcGuide 가 ld+json 스크립트를 그린다');

for (const slug of slugs) {
  const layout = read(`app/calculator/${slug}/layout.tsx`);
  assert.match(layout, new RegExp(`calcMetadata\\("${slug}"\\)`), `${slug}: layout 이 calcMetadata("${slug}") 를 쓴다`);
  assert.match(layout, new RegExp(`<CalcGuide slug="${slug}"`), `${slug}: layout 이 해설(CalcGuide)을 그린다 — 구조화 데이터가 여기서 나온다`);

  const page = read(`app/calculator/${slug}/page.tsx`);
  const files = [page, ...fs.readdirSync(path.join(calcRoot, slug)).filter((f) => f.endsWith('.tsx') && f !== 'page.tsx' && f !== 'layout.tsx').map((f) => read(`app/calculator/${slug}/${f}`))];
  assert.ok(
    files.some((src) => src.includes(`<CalcNextSteps items={nextSteps} calc="${slug}"`)),
    `${slug}: 결과 아래 지원사업 카드(CalcNextSteps)가 없다`,
  );

  // 해설이 있어야 분야(relatedCategories)를 알 수 있고, 없으면 카드가 조용히 사라진다
  assert.ok(guides.includes(`slug: "${slug}"`), `${slug}: lib/calc-guides.ts 에 해설이 없다`);
}

// '확인해 볼 만한 지원사업' 은 해설의 분야(relatedCategories)로 고른다.
// 분야가 비어 있는 계산기(실업급여·4대보험·퇴직금)는 lib/calc-next-steps.ts 의 기본 분야가 받쳐 줘야 한다.
const nextStepsLib = read('lib/calc-next-steps.ts');
const blocks = guides.split(/slug: "/).slice(1).map((b) => ({ slug: b.slice(0, b.indexOf('"')), body: b }));
for (const { slug, body } of blocks) {
  const m = body.match(/relatedCategories:\s*\[([^\]]*)\]/);
  const filled = (m && m[1].trim()) || '';
  if (!filled) {
    assert.match(nextStepsLib, new RegExp(`["']?${slug}["']?:\\s*\\[`), `${slug}: 해설의 분야가 비었으면 calc-next-steps 의 기본 분야가 있어야 한다`);
  }
}

// 모음 페이지(/calculator)도 구조화 데이터를 낸다 — 계산기 목록을 ItemList 로
const hub = read('app/calculator/page.tsx');
assert.match(hub, /application\/ld\+json/);
assert.match(hub, /"@type": "CollectionPage"/);
assert.match(hub, /"@type": "ItemList"/);

// 서버에서 읽어 클라이언트 계산기에 prop 으로 넘긴다 (클라이언트가 DB 를 직접 부르지 않는다)
for (const slug of slugs) {
  const page = read(`app/calculator/${slug}/page.tsx`);
  assert.match(page, /loadCalcNextSteps\("/, `${slug}: page 가 loadCalcNextSteps 로 서버에서 읽어야 한다`);

  // 2026-12-02: JS 없는 AI 크롤러가 읽는 법정 기준표(서버가 그리는 <table>)를 모든 계산기가 낸다
  assert.match(page, new RegExp(`buildCalcLookup\\("${slug}"`), `${slug}: page 가 기준표(buildCalcLookup)를 그려야 한다`);
  assert.match(page, /<CalcLookup lookup=\{/, `${slug}: page 가 CalcLookup 컴포넌트를 그려야 한다`);

  // 주소 파라미터 프리필 — AI 에이전트가 답변에 넣은 링크(?household=3&income=450)가 빈 화면으로 열리지 않게
  const clientFiles = fs
    .readdirSync(path.join(calcRoot, slug))
    .filter((f) => f.endsWith(".tsx") && f !== "page.tsx" && f !== "layout.tsx")
    .map((f) => read(`app/calculator/${slug}/${f}`));
  const client = clientFiles.find((src) => src.includes('"use client"'));
  assert.ok(client && client.includes("useCalcPrefill("), `${slug}: 계산기가 useCalcPrefill 로 주소 파라미터를 읽어야 한다`);
}

console.log('Calculator page checks passed');
