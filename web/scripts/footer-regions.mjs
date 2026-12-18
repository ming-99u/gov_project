#!/usr/bin/env node
/**
 * 배포 전에 바닥글 '지역별' 링크에 쓸 **지역별 공개 글 수**를 뽑아 둔다 (`lib/footer-regions.json`).
 *
 * 왜 필요한가 — 2026-12-18 점검
 *  `app/layout.tsx` 가 async 컴포넌트라 **모든 페이지를 그릴 때마다**(요청 중에 다시 그리는 경우 포함)
 *  `getProgramStats()` 를 불렀다. 그 함수는 공개 글 747건을 Supabase 에서 읽어 분야·지역으로 집계한다.
 *  Workers 무료 플랜 CPU 한도가 10ms 인데 그 집계가 렌더 경로에 그대로 얹혀, 캐시가 빗나간 페이지 렌더가
 *  `Worker exceeded CPU time limit`(503)으로 죽었다(하루 218건). 바닥글 지역 링크는 배포 때 정해지면 그만인
 *  값이므로, 배포 전에 한 번 뽑아 JSON 으로 두고 레이아웃은 그 파일만 읽는다(조회·집계 없음).
 *
 * 값의 뜻 — `regions` 는 **DB 표기 그대로의 지역 이름 → 공개 글 수**다. 시도 약칭으로 모으는 일은
 * 웹 코드(lib/stats.ts 의 footerRegions)가 lib/regions.ts 의 normalizeSido 로 한다 — 표기 규칙을 두 곳에
 * 복사하지 않으려고 여기서는 세기만 한다.
 *
 * 환경값이 없거나 DB 가 잠깐 막혀도 빌드는 계속된다 — 그때는 지난 파일을 그대로 두고 넘어간다.
 * (파일이 비면 레이아웃이 예전 고정 목록으로 물러난다.)
 *
 * 실행: node scripts/footer-regions.mjs   (package.json 의 prebuild 가 부른다)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const OUT = join(HERE, "..", "lib", "footer-regions.json");

/** 한 번에 읽는 최대 행 수 — 공개 글이 이보다 많아지면 상한에 닿았는지 로그로 알린다 */
export const LIMIT = 5000;

/** 화면과 같은 공개 조건: 보이는 상태 + 마감이 지나지 않은 글 (lib/program-status.ts·lib/deadline.ts) */
const VISIBLE_STATUS = "in.(published,draft)";

function env(...names) {
  for (const name of names) {
    const value = process.env[name];
    if (value) return value;
  }
  return null;
}

/** 한국 시간 오늘 (YYYY-MM-DD) — 빌드 서버가 UTC 여도 목록 기준일이 어긋나지 않게 */
export function kstToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
}

/** DB 응답(행 배열) → { 지역표기: 건수 } */
export function countsFromRows(rows) {
  const counts = {};
  for (const row of rows ?? []) {
    const region = typeof row === "string" ? row : row?.region;
    if (typeof region !== "string") continue;
    const name = region.trim();
    if (!name) continue;
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return counts;
}

/** 지역별 공개 글 수 — 환경값이 없으면 null(그때는 지난 파일을 그대로 둔다) */
export async function fetchRegions(now = new Date()) {
  const base = env("SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!base || !key) return null;
  const query = new URLSearchParams({
    select: "region",
    status: VISIBLE_STATUS,
    or: `(application_end.is.null,application_end.gte.${kstToday(now)})`,
    limit: String(LIMIT),
  });
  const res = await fetch(`${base.replace(/\/+$/, "")}/rest/v1/programs?${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
  const rows = await res.json();
  if (Array.isArray(rows) && rows.length >= LIMIT) {
    console.warn(`[footer-regions] 행이 상한 ${LIMIT}건에 닿았습니다 — LIMIT 를 올려야 합니다`);
  }
  return countsFromRows(rows);
}

/** 지난 파일 — 실패했을 때 그대로 두기 위해 읽어 둔다 */
export function readExisting(file = OUT) {
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    return data && typeof data.regions === "object" ? data : null;
  } catch {
    return null;
  }
}

export function serialize(counts, now = new Date()) {
  return `${JSON.stringify({ as_of: kstToday(now), regions: counts }, null, 0)}\n`;
}

async function main() {
  let counts = null;
  try {
    counts = await fetchRegions();
  } catch (err) {
    console.warn(`[footer-regions] 지역별 건수를 받지 못했습니다 — 지난 파일을 그대로 둡니다: ${err?.message ?? err}`);
    return;
  }
  if (counts === null) {
    console.warn("[footer-regions] SUPABASE_URL·SUPABASE_SERVICE_KEY 가 없어 지난 파일을 그대로 둡니다.");
    return;
  }
  writeFileSync(OUT, serialize(counts));
  const names = Object.keys(counts).length;
  console.log(`[footer-regions] 지역 ${names}곳의 공개 글 수를 저장했습니다 — ${OUT}`);
}

// 직접 실행했을 때만 돈다 — 테스트가 import 할 때는 파일을 건드리지 않는다
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await main();
}
