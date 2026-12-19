// 복지모아 2026-12-19 점검 — 지역 허브 HTML 다이어트 · /open 검색창 · 배포 뒤 엣지 캐시 워밍.
//
// 12-19 점검(라이브): `/region/경기` HTML 566KB(카드 50장, 카드 한 장 5~6KB). 목록만 300KB 가까이 됐고,
// '/open' 에는 검색창이 없어 홈으로 돌아가야 했다. 그리고 배포 직후 엣지 캐시가 비어(키에 배포 판이 들어간다)
// 첫 방문이 모두 콜드 미스로 Worker 를 때려 12-18 에 CPU 10ms 초과(503)가 났다.
// 여기서 지키는 것: ① 지역 허브는 앞 12장만 그리고 나머지는 '더 보기'(/api/programs)로 ② /open 검색창은 홈으로
// 주소만 넘긴다 ③ 배포 워크플로가 배포 뒤 주요 화면을 순서대로 불러 캐시를 채운다.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const web = path.join(__dirname, "..");
const repo = path.join(web, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");
/** 주석을 뺀 코드만 본다 — "예전에는 이렇게 했다" 설명에 걸리지 않게 */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

test("지역 허브 — 배포 때 그리는 카드는 앞 12장까지만", () => {
  const page = code(read("app/region/[sido]/page.tsx"));
  const first = Number((page.match(/const FIRST_PAGE = (\d+);/) || [])[1]);
  assert.ok(Number.isFinite(first) && first > 0 && first <= 12, `첫 장은 12장 이하여야 한다(지금 ${first})`);
  // 첫 장은 '더 보기'가 부르는 /api/programs 와 **같은 조회·같은 정렬**이어야 창이 어긋나지 않는다
  assert.match(page, /listPrograms\(\{\s*region: sido,\s*sort: "deadline",\s*pageSize: FIRST_PAGE/, "첫 장은 /api/programs 와 같은 조회로 그린다");
  // 탭 건수·전체 건수는 서버가 센 값 — 받아 둔 장 수로 세면 '더 보기' 전에는 숫자가 틀린다
  assert.match(page, /countVisibleProgramsByRegion\(sido\)/, "전체 건수는 서버가 센다");
  assert.match(page, /<RegionProgramList[\s\S]*total=\{totalCount\}/, "RegionProgramList 에 전체 건수를 넘긴다");
});

test("지역 목록 — '더 보기'는 /api/programs 로 이어 받고, 같은 카드는 두 번 붙이지 않는다", () => {
  const list = code(read("components/RegionProgramList.tsx"));
  assert.match(list, /fetch\(`\/api\/programs\?\$\{query\}`\)/, "다음 장은 /api/programs 에서 받는다");
  assert.match(list, /region=\$\{encodeURIComponent\(sido\)\}/, "그 지역 조건을 함께 보낸다");
  assert.match(list, /offset=\$\{encodeURIComponent\(cursor\)\}/, "offset 으로 이어 받는다");
  assert.match(list, /seen\.current\.has\(rec\.id\)/, "이미 화면에 있는 카드 id 는 건너뛴다");
  assert.match(list, /더 보기/, "버튼 이름이 '더 보기'로 보인다");
  // 분야 탭을 바꾸면 그 분야 첫 장을 같은 조회로 다시 받는다(탭 건수와 화면이 어긋나지 않게)
  assert.match(list, /fetchPage\(nextCat, "0", false\)/, "분야를 바꾸면 그 분야 첫 장을 새로 받는다");
});

test("/open — 검색창이 있고, 결과는 홈(/?q=)이 그린다", () => {
  const page = code(read("app/open/page.tsx"));
  assert.match(page, /<OpenSearch \/>/, "/open 에 검색 상자를 둔다");
  const box = code(read("components/OpenSearch.tsx"));
  assert.match(box, /action="\/"/, "검색은 홈으로 보낸다(결과 화면은 홈 하나)");
  assert.match(box, /name="q"/, "검색어를 q 로 넘긴다(홈의 검색과 같은 주소)");
  assert.match(box, /type="search"/, "모바일에서 검색 키보드가 뜬다");
});

test("배포 워크플로 — 배포 뒤 주요 화면을 하나씩 불러 엣지 캐시를 채운다", () => {
  const wf = fs.readFileSync(path.join(repo, ".github/workflows/cloudflare-deploy.yml"), "utf8");
  assert.match(wf, /엣지 캐시 워밍/, "배포 뒤 워밍 스텝이 있다");
  assert.match(wf, /paths=\(\/ \/open \/latest/, "홈·/open·/latest 를 먼저 데운다");
  assert.match(wf, /api\/programs\?sort=latest&pageSize=30/, "오늘 올라온 글을 찾아 상세까지 데운다");
  assert.match(wf, /Next-Router-Prefetch: 1/, "RSC 프리페치 요청도 데운다(방문자가 가장 먼저 보내는 요청)");
  assert.match(wf, /sleep 0\.5/, "요청 사이에 쉼을 둔다 — 사이트에 부담을 주지 않는다");
  // 워밍은 최적화다 — 실패해도 배포를 실패로 만들지 않는다
  const warmStep = wf.slice(wf.indexOf("엣지 캐시 워밍") - 200);
  assert.match(warmStep, /exit 0/, "워밍 실패가 배포 실패가 되지 않는다");
});
