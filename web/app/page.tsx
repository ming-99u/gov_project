/**
 * 메인 — 서버에서 첫 목록(12건)과 통계를 미리 조회해 HTML 에 카드를 담아 보낸다.
 * 검색엔진·AI 크롤러가 자바스크립트 없이도 지원사업 목록을 읽을 수 있게 하기 위함.
 * 필터·검색·페이지 이동은 HomeClient 가 브라우저에서 처리한다.
 */
import HomeClient, { type HomeInitial } from "./HomeClient";
import { listPrograms, listLatestAndClosing } from "@/lib/db";
import { getProgramStats } from "@/lib/stats";
import { homeFilterKey, HOME_PAGE_SIZE } from "@/lib/home-filter";
import { normalizeSido, VALID_REGIONS } from "@/lib/regions";
import { CATEGORIES } from "@/lib/constants";

// 주소 조건(?cat=, ?q=)을 읽어서 요청마다 그리지만, DB 조회는 5분 캐시(publicDb)를 쓴다
export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function loadInitial(sp: SP): Promise<HomeInitial | undefined> {
  // HomeClient 와 같은 규칙으로 조건을 만든다. 지역을 직접 고르지 않았으면 전국 목록
  // (로그인 사용자의 저장 지역은 브라우저에서 읽은 뒤 다시 불러온다).
  const explicitRegion = !!one(sp.region) || one(sp.all) === "1";
  const region = explicitRegion ? normalizeSido(one(sp.region)) || "" : "";
  const district = explicitRegion ? one(sp.sigungu) : "";
  const category = one(sp.cat) || "전체";
  const query = one(sp.q);
  const sort = one(sp.sort) || "latest";
  const offset = String(Math.max(0, parseInt(one(sp.offset) || "0", 10) || 0));

  const validCat = category !== "전체" && (CATEGORIES as readonly string[]).includes(category) ? category : null;
  const validRegion = region && VALID_REGIONS.has(region) ? region : null;

  const [list, stats, week] = await Promise.all([
    listPrograms({
      includeCommon: true,
      cat: validCat,
      q: query,
      region: validRegion,
      sigungu: district,
      sort,
      pageSize: HOME_PAGE_SIZE,
      offset,
    }).catch((err) => {
      console.error("[home] 첫 목록 조회 실패", err);
      return null;
    }),
    getProgramStats().catch(() => null),
    listLatestAndClosing(7).then((w) => ({ fresh: w.freshTotal, closing: w.closingTotal })).catch(() => null),
  ]);
  if (!list) return undefined; // 실패하면 브라우저가 다시 시도한다

  return {
    key: homeFilterKey({ category, query, sort, region, district, offset }),
    records: list.records,
    next: list.offset,
    stats,
    week,
  };
}

export default async function HomePage({ searchParams }: { searchParams: Promise<SP> }) {
  const initial = await loadInitial(await searchParams);
  return <HomeClient initial={initial} />;
}
