// 복지모아 2026-12-26 — Workers CPU 초과 완화(시군구 허브 프리렌더·엣지 TTL 24시간) ·
// 금액 단위 누락 안내 위치. (아침 수집 예약 크론 제거는 워크플로 권한 때문에 웹 편집으로 따로 반영)
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { lib } = require("./_load-ts.cjs");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");

function req(method = "GET", headers = {}) {
  const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    method,
    headers: {
      get: (name) => map.get(String(name).toLowerCase()) ?? null,
      has: (name) => map.has(String(name).toLowerCase()),
    },
  };
}

(async () => {
  // ── 1) 엣지 캐시 TTL 24시간 (edu·home 과 통일) ──────────────────────────
  const rules = await import(pathToFileURL(path.join(web, "edge-cache-rules.mjs")).href);
  assert.equal(rules.HTML_TTL, 86400, "HTML_TTL 은 86400 이어야 한다 — 1시간이면 하루 24번 Worker 가 다시 그린다");
  const html = rules.cacheRule(req("GET", { Accept: "text/html" }), new URL("https://gov.mmiinngg.com/region/%EA%B2%BD%EA%B8%B0/%EC%88%98%EC%9B%90%EC%8B%9C"));
  assert.equal(html.kind, "html");
  assert.equal(html.ttl, 86400);
  const rsc = rules.cacheRule(
    req("GET", { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-State-Tree": "t" }),
    new URL("https://gov.mmiinngg.com/open?_rsc=abc"),
  );
  assert.equal(rsc.ttl, 86400);

  // ── 2) 시군구 허브 프리렌더 + 조회 1회화 ────────────────────────────────
  const hub = read("app/region/[sido]/[sigungu]/page.tsx");
  assert.match(hub, /export async function generateStaticParams\(\)/, "시군구 허브는 배포 때 미리 그려야 한다(ƒ → ●·SSG)");
  assert.match(hub, /sigunguListFor\(sido\)/, "미리 그릴 목록은 시군구 목록(sigunguListFor)에서 가져온다");
  assert.match(hub, /isThinListing\(/, "사이트맵과 같은 얇은 목록 기준으로 색인 대상만 미리 그린다");
  assert.match(hub, /countProgramsByDistrict\(/, "건수는 목록 조회가 아니라 시군구 집계로 판단한다(빌드 쿼리 절약)");
  const db = read("lib/db.ts");
  assert.match(
    db,
    /export const listProgramsBySigungu = cache\(async function listProgramsBySigungu\(/,
    "generateMetadata 와 본문이 같은 요청에서 두 번 조회하지 않게 React cache() 로 감싼다",
  );

  // ── 3) 금액 단위 누락 안내를 금액 목록 맨 위로 ────────────────────────────
  const { promoteAmountUnitNote } = lib("refined-html");
  const poh = [
    '<h2 id="who">이런 분이 받을 수 있어요</h2><ul><li>포항시에 주민등록이 된 주민 모두</li></ul>',
    '<h2 id="amount">이만큼 받아요</h2><ul>',
    "<li>자연재해로 사망한 경우 2000</li>",
    "<li>개물림으로 응급실 진료를 받은 경우 20(가입기간 중 1회 한도)</li>",
    "<li>원문에 금액 단위가 빠져 있어요. 정확한 금액 단위는 포항시 안전총괄과에 확인하면 돼요.</li>",
    "</ul>",
  ].join("\n");
  const fixed = promoteAmountUnitNote(poh);
  const noteAt = fixed.indexOf('<p class="amount-unit-note">원문에 금액 단위가 빠져 있어요');
  const firstItemAt = fixed.indexOf("<li>자연재해로 사망한 경우 2000</li>");
  assert.ok(noteAt > 0, "안내가 금액 섹션 머리에 문단으로 올라와야 한다");
  assert.ok(noteAt < firstItemAt, "첫 숫자(2000)를 보기 전에 안내가 보여야 한다");
  assert.equal(fixed.split("원문에 금액 단위가 빠져 있어요").length - 1, 1, "같은 안내가 두 번 나오면 안 된다");
  assert.ok(!/<li>원문에 금액 단위가 빠져/.test(fixed), "목록 끝 안내 항목은 걷어 낸다");
  // 정상 금액 글은 그대로
  const normal =
    '<h2 id="amount">이만큼 받아요</h2><ul><li>월 100만 원</li><li>월 50만 원</li></ul>';
  assert.equal(promoteAmountUnitNote(normal), normal);
  // 금액 섹션이 없으면 그대로
  assert.equal(promoteAmountUnitNote("<h2>기타</h2><ul><li>금액 단위 없음</li></ul>"), "<h2>기타</h2><ul><li>금액 단위 없음</li></ul>");

  // ── 4) (예정) 아침 수집 예약 크론 제거는 .github/workflows/daily-collect.yml —
  //    GitHub App 에 workflows 권한이 없어 이 PR에 넣지 못하고 브라우저 웹 편집으로 따로 반영한다.
  //    워크플로가 바뀐 뒤 이 파일에 schedule: 없음 검사를 더한다.

  console.log("1226-fixes: ok");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
