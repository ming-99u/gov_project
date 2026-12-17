// 2026-12-17 점검 — llms.txt 의 /api/post/{slug} 호출 예시, 후기 0건 글의 후기 칸 접기.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const web = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(web, p), "utf8");

const llms = read("app/llms.txt/route.ts");
assert.match(llms, /\/api\/post\/%EC%84%B1%EB%82%A8%EC%8B%9C-1%EC%9D%B8%EA%B0%80%EA%B5%AC/, "실제 슬러그로 경로형 호출 예시");
assert.match(llms, /호출 예시/, "예시 줄이 설명된다");

const reviews = read("components/CommunityProgramReviews.tsx");
assert.match(reviews, /import \{ Collapsible \} from "@astryxdesign\/core\/Collapsible"/);
assert.match(reviews, /defaultIsOpen=\{false\}/, "후기 0건일 때 기본 접힘");
assert.match(reviews, /아직 회원이 남긴 후기가 없어요/, "접힌 상태 설명은 그대로");

console.log("ui-1217: ok");
