// canonical 상속 회귀 방지 — 2026-12-12 서치콘솔 '대체 페이지(적절한 표준 태그 포함)' 정리 (node tests/seo-canonical.test.cjs)
//
// 루트 레이아웃의 alternates.canonical 은 자기 canonical 이 없는 모든 하위 페이지(404 포함)로 내려간다.
// "/" 를 두면 그 페이지들이 홈을 가리켜 색인에서 빠진다 → 홈 canonical 은 app/page.tsx 가 정한다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const layout = read("app/layout.tsx");
assert.doesNotMatch(layout, /canonical\s*:/, "루트 레이아웃에 canonical 을 두지 않는다");
assert.match(layout, /application\/rss\+xml/, "RSS 링크는 레이아웃에 남긴다");

const home = read("app/page.tsx");
assert.match(home, /canonical:\s*"\/"/, "홈은 자기 canonical(\"/\")을 직접 정한다");

// /calculator 허브는 자기 주소를 canonical 로 (라이브에서 홈을 가리키던 곳)
const calcHub = read("app/calculator/page.tsx");
assert.match(calcHub, /canonical:\s*`\$\{SITE_URL\}\/calculator`/, "/calculator 허브는 자기 canonical");
// 레이아웃에 두면 하위 계산기가 허브를 가리키게 되므로 레이아웃에는 두지 않는다
assert.doesNotMatch(read("app/calculator/layout.tsx"), /canonical\s*:/, "계산기 레이아웃에는 canonical 을 두지 않는다");

console.log("seo-canonical: ok");
