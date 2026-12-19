"use client";

/**
 * 지역 허브(`/region/[sido]`)의 목록 — **분야 탭(`?cat=`)으로 정해지는 부분**만 브라우저가 고른다.
 *
 * 왜: 이 페이지가 `searchParams.cat` 을 서버에서 읽으면 요청마다 SSR 이 되어 Workers 무료 플랜 CPU 10ms 를
 * 넘겼다(503 error code 1102, docs/isr-cache.md). 이제 서버는 분야와 무관한 목록(그 지역 전체)을
 * 배포 때 한 번 그려 두고, 브라우저가 주소의 `?cat=` 을 읽어 걸러 낸다 — 홈의 `?cat=`·`?q=` 와 같은 방식
 * (app/useUrlParams.ts: 정적 HTML 에서 목록을 떼어 내지 않으려고 `useSearchParams` 대신 주소를 직접 읽는다).
 *
 * 2026-12-19 점검 — **첫 화면 카드 수를 줄이고 '더 보기'로 넘긴다**
 *  `/region/경기` HTML 이 566KB(카드 50장)였다. 카드 한 장이 5~6KB 라 목록만 300KB 가까이 됐고,
 *  모바일 LCP·Workers CPU·광고 노출에 모두 불리했다. 서버는 이제 앞 `FIRST`장만 그려 보내고,
 *  나머지는 방문자가 '더 보기'를 누를 때 `/api/programs`(같은 조회·같은 정렬)로 받아 붙인다.
 *  그래서 화면은 그 지역 **전체**(경기 103건처럼 50건이 넘는 지역 포함)를 끝까지 볼 수 있고,
 *  첫 HTML 은 카드 12장 분량으로 줄어든다.
 *
 *  분야 탭도 같은 조회로 다시 받는다 — 첫 12장만 걸러 보여 주면 탭의 건수(서버가 센 값)와 화면이 어긋난다.
 *  서버 첫 장과 '더 보기'의 조회 창이 어긋나 같은 카드가 두 번 붙지 않게, 이미 화면에 있는 id 는 붙이지 않는다.
 */
import { Fragment, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Text } from "@astryxdesign/core/Text";
import { usePathname, useRouter } from "next/navigation";
import ProgramCard from "@/components/ProgramCard";
import RegionCategoryTabs from "@/components/RegionCategoryTabs";
import AdGate from "@/components/AdGate";
import NoAds from "@/components/NoAds";
import { useUrlParams } from "@/app/useUrlParams";
import { showsListAdAfter, isThinListing } from "@/lib/ad-policy";
import { CATEGORIES } from "@/lib/constants";
import type { ProgramRecord } from "@/lib/db";

export default function RegionProgramList({
  sido,
  programs,
  counts,
  total,
  emptyTitle,
  pageSize = 30,
}: {
  sido: string;
  /** 서버가 배포 때 그린 첫 장(앞 `FIRST`장) — '더 보기'는 이 뒤부터 받는다 */
  programs: ProgramRecord[];
  counts: Record<string, number>;
  /** 그 지역에 지금 신청 가능한 전체 건수(서버가 센 값) — 탭 건수와 같은 기준 */
  total: number;
  emptyTitle: string;
  /** '더 보기' 한 번에 받는 건수 */
  pageSize?: number;
}) {
  // 주소 조건은 브라우저에서만 읽는다 — 서버·첫 하이드레이션은 "전체"로 같은 결과
  const [params, setParams] = useUrlParams();
  const router = useRouter();
  const pathname = usePathname();
  const cat = params.get("cat") ?? "";
  const activeCat = (CATEGORIES as readonly string[]).includes(cat) ? cat : "전체";

  const [records, setRecords] = useState<ProgramRecord[]>(programs);
  const [next, setNext] = useState<string | null>(total > programs.length ? String(programs.length) : null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [finished, setFinished] = useState(total <= programs.length);
  // 화면에 이미 있는 카드 id — 첫 장과 '더 보기'가 같은 카드를 두 번 붙이지 않게
  const seen = useRef<Set<string>>(new Set(programs.map((rec) => rec.id)));

  /** 이 목록의 전체 건수 — 서버가 센 탭 건수(없으면 받아 둔 목록 길이) */
  const shownTotal = activeCat === "전체" ? total : counts[activeCat] ?? records.length;

  async function fetchPage(category: string, offset: string | null, append: boolean) {
    if (!offset || loading) return;
    setLoading(true);
    setError("");
    try {
      const added: ProgramRecord[] = [];
      let cursor: string | null = offset;
      // 중복만 담긴 장이 와도 목록이 거기서 멈추지 않게 몇 장까지는 건너뛰며 이어 받는다
      for (let pull = 0; cursor !== null && pull < 3; pull += 1) {
        const query = [
          `region=${encodeURIComponent(sido)}`,
          category === "전체" ? "" : `cat=${encodeURIComponent(category)}`,
          "sort=deadline",
          `pageSize=${pageSize}`,
          `offset=${encodeURIComponent(cursor)}`,
        ]
          .filter(Boolean)
          .join("&");
        const res = await fetch(`/api/programs?${query}`);
        const data = (await res.json().catch(() => ({}))) as {
          records?: ProgramRecord[];
          offset?: string | null;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || "목록을 불러오지 못했어요.");
        for (const rec of data.records ?? []) {
          if (seen.current.has(rec.id)) continue;
          seen.current.add(rec.id);
          added.push(rec);
        }
        cursor = data.offset ?? null;
        if (added.length > 0) break;
      }
      if (added.length > 0) {
        setRecords((prev) => (append ? [...prev, ...added] : added));
      } else if (!append) {
        setRecords([]);
      }
      setNext(cursor);
      setFinished(cursor === null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  }

  const select = (nextCat: string) => {
    if (nextCat === activeCat) return;
    const query = nextCat === "전체" ? "" : `?cat=${encodeURIComponent(nextCat)}`;
    // router.push 는 popstate 를 쏘지 않는다 — 바뀐 주소를 바로 알려 다시 그리게 한다
    setParams(query.replace(/^\?/, ""));
    router.push(`${pathname}${query}`, { scroll: false });
    // 분야를 바꾸면 그 분야의 첫 장을 같은 조회로 다시 받는다(탭 건수와 화면이 어긋나지 않게)
    setError("");
    if (nextCat === "전체") {
      seen.current = new Set(programs.map((rec) => rec.id));
      setRecords(programs);
      setNext(total > programs.length ? String(programs.length) : null);
      setFinished(total <= programs.length);
      return;
    }
    seen.current = new Set();
    setRecords([]);
    setNext("0");
    setFinished(false);
    void fetchPage(nextCat, "0", false);
  };

  return (
    <>
      {/* 보이는 목록이 얇으면 광고를 거둔다 (lib/ad-policy.ts) — 지금 받아 둔 장이 아니라 전체 건수로 판단 */}
      {isThinListing(shownTotal) && <NoAds />}

      {/* 카테고리 탭 */}
      <div className="mb-6">
        <RegionCategoryTabs activeCat={activeCat} counts={counts} onSelect={select} />
      </div>

      {/* 결과 수 */}
      <Text as="p" display="block" color="secondary" className="mb-4">
        {activeCat === "전체" ? `${sido} 전체` : `${sido} · ${activeCat}`} {shownTotal}건
        {records.length < shownTotal && !loading ? ` (${records.length}건 표시 중)` : ""}
      </Text>

      {/* 카드 그리드 */}
      {records.length === 0 && !loading ? (
        <EmptyState
          headingLevel={2}
          title={emptyTitle}
          actions={<Button href={`/region/${encodeURIComponent(sido)}`} label="전체 보기" />}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {records.map((rec, i) => (
            <Fragment key={rec.id}>
              <ProgramCard data={rec as Parameters<typeof ProgramCard>[0]["data"]} />
              {/* 4번째·8번째 카드 뒤 — 목록 흐름의 쉼표 (LIST_AD_AFTER) */}
              {showsListAdAfter(i, records.length) && (
                <div className="col-span-full">
                  <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap ad-infeed" />
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}

      {/* 더 보기 — 서버가 그린 12장 뒤의 카드는 누를 때 받는다(첫 HTML 을 가볍게) */}
      <div className="mt-6 flex flex-col items-center gap-2">
        {error && (
          <p className="text-sm text-[var(--danger)]" role="alert">
            {error}
          </p>
        )}
        {next ? (
          <Button
            label={loading ? "불러오는 중…" : `${sido} 지원 더 보기`}
            variant="secondary"
            size="lg"
            onClick={() => fetchPage(activeCat, next, true)}
          />
        ) : (
          finished &&
          shownTotal > 0 && (
            <Text as="p" display="block" color="secondary">
              {sido} 지원을 모두 봤어요.
            </Text>
          )
        )}
      </div>
    </>
  );
}
