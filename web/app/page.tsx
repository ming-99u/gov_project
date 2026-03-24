"use client";
// 테스트

import { Fragment, useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import ProgramCard from "@/components/ProgramCard";
import CategoryTabs from "@/components/CategoryTabs";
import SearchBar from "@/components/SearchBar";
import AdSlot from "@/components/AdSlot";
import AlertModal from "@/components/AlertModal";
import RegionMap, { GROUP_META, REGIONS, SIGUNGU_MAP } from "@/components/RegionMap";
import LocationFilter from "@/components/LocationFilter";

interface Program {
  id: string;
  fields: {
    사업명: string;
    카테고리: string;
    지원대상: string;
    지원금액: string;
    마감일?: string;
    슬러그?: string;
    공식URL?: string;
    시도?: string;
    시군구?: string;
  };
}

interface Stats {
  total: number;
  byCategory: Record<string, number>;
  byRegion?: Record<string, number>;
}

export default function HomePage() {
  const { data: session } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const programsRef = useRef<HTMLDivElement>(null);

  const [viewMode, setViewModeState] = useState<"map" | "submap" | "list">(
    (searchParams.get("view") as "map" | "submap" | "list") || "map"
  );
  const [programs, setPrograms] = useState<Program[]>([]);
  const [stats, setStats] = useState<Stats>({ total: 0, byCategory: {} });
  const [statsLoading, setStatsLoading] = useState(true);
  const [cat, setCatState] = useState(searchParams.get("cat") || "전체");
  const [region, setRegionState] = useState(searchParams.get("region") || "");
  const [sigungu, setSigunguState] = useState(searchParams.get("sigungu") || "");
  const [query, setQueryState] = useState(searchParams.get("q") || "");
  const [sort, setSortState] = useState(searchParams.get("sort") || "latest");
  const [page, setPage] = useState(0);
  const [pageOffsets, setPageOffsets] = useState<string[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [showTip, setShowTip] = useState(true);

  const updateUrl = useCallback(
    (
      newView: string,
      newRegion: string,
      newSigungu: string,
      newCat: string,
      newQuery: string,
      newSort: string
    ) => {
      const params = new URLSearchParams();
      if (newView !== "map") params.set("view", newView);
      if (newRegion) params.set("region", newRegion);
      if (newSigungu) params.set("sigungu", newSigungu);
      if (newCat && newCat !== "전체") params.set("cat", newCat);
      if (newQuery) params.set("q", newQuery);
      if (newSort && newSort !== "latest") params.set("sort", newSort);
      const qs = params.toString();
      router.replace(qs ? `/?${qs}` : "/", { scroll: false });
    },
    [router]
  );

  const setCat = useCallback(
    (v: string) => {
      setCatState(v);
      updateUrl(viewMode, region, sigungu, v, query, sort);
    },
    [viewMode, region, sigungu, query, sort, updateUrl]
  );

  const setRegion = useCallback(
    (v: string) => {
      setRegionState(v);
      updateUrl(viewMode, v, sigungu, cat, query, sort);
    },
    [viewMode, sigungu, cat, query, sort, updateUrl]
  );

  const setSigungu = useCallback(
    (v: string) => {
      setSigunguState(v);
      updateUrl(viewMode, region, v, cat, query, sort);
    },
    [viewMode, region, cat, query, sort, updateUrl]
  );

  const setQuery = useCallback(
    (v: string) => {
      setQueryState(v);
      updateUrl(viewMode, region, sigungu, cat, v, sort);
    },
    [viewMode, region, sigungu, cat, sort, updateUrl]
  );

  const setSort = useCallback(
    (v: string) => {
      setSortState(v);
      updateUrl(viewMode, region, sigungu, cat, query, v);
    },
    [viewMode, region, sigungu, cat, query, updateUrl]
  );

  const load = useCallback(
    async (targetPage: number, offsets: string[]) => {
      setLoading(true);
      const pageOffset = targetPage === 0 ? "" : (offsets[targetPage - 1] ?? "");
      const params = new URLSearchParams({
        cat,
        q: query,
        sort,
        pageSize: "9",
        ...(region ? { region } : {}),
        ...(sigungu ? { sigungu } : {}),
        ...(pageOffset ? { offset: pageOffset } : {}),
      });
      const res = await fetch(`/api/programs?${params}`);
      const data = await res.json();
      setPrograms(data.records);
      setHasNextPage(!!data.offset);
      if (data.offset) {
        setPageOffsets((prev) => {
          const next = [...prev];
          next[targetPage] = data.offset;
          return next;
        });
      }
      setPage(targetPage);
      setLoading(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cat, query, sort, region, sigungu]
  );

  useEffect(() => {
    if (viewMode === "list") {
      setPage(0);
      setPageOffsets([]);
      setHasNextPage(false);
      load(0, []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, query, sort, region, sigungu, viewMode]);

  useEffect(() => {
    setStatsLoading(true);
    fetch("/api/stats")
      .then((r) => r.json())
      .then((data) => {
        setStats(data);
        setStatsLoading(false);
      });
  }, []);

  const handleRegionSelect = (filter: string) => {
    setRegionState(filter);
    setSigunguState("");
    if (filter) {
      setViewModeState("submap");
      updateUrl("submap", filter, "", cat, query, sort);
    }
  };

  const handleSigunguSelect = (sg: string) => {
    setSigunguState(sg);
    setViewModeState("list");
    updateUrl("list", region, sg, cat, query, sort);
  };

  const handleShowRegion = () => {
    setSigunguState("");
    setViewModeState("list");
    updateUrl("list", region, "", cat, query, sort);
  };

  const handleShowAll = () => {
    setRegionState("");
    setSigunguState("");
    setViewModeState("list");
    updateUrl("list", "", "", cat, query, sort);
  };

  const handleBackToMap = () => {
    const newView = region ? "submap" : "map";
    setViewModeState(newView);
    updateUrl(newView, region, sigungu, cat, query, sort);
  };

  const handleBackToMainMap = () => {
    setRegionState("");
    setSigunguState("");
    setViewModeState("map");
    updateUrl("map", "", "", cat, query, sort);
  };

  const handleAlertClick = () => {
    if (!session) {
      setShowAlertModal(true);
    } else {
      window.location.href = "/mypage";
    }
  };

  const selectedRegionName =
    REGIONS.find((r) => r.filter === region)?.name ?? region;

  const sigunguList = region ? (SIGUNGU_MAP[region] ?? []) : [];

  const selectedRegionMeta = region
    ? GROUP_META[REGIONS.find((r) => r.filter === region)?.group ?? "수도권"]
    : null;

  // ── 시군구 목록 화면 ──
  if (viewMode === "submap" && region && selectedRegionMeta) {
    return (
      <>
        <main className="min-h-screen bg-gradient-to-br from-[#FAF8F5] via-[#F5EBE0] to-[#EDE0CF] flex flex-col items-center justify-center px-4 py-12">
          <div className="w-full max-w-4xl mx-auto flex flex-col lg:flex-row items-start gap-8 lg:gap-14">

            {/* 왼쪽: 시군구 목록 카드 */}
            <div className="w-full lg:w-72 flex-shrink-0">
              <button
                onClick={handleBackToMainMap}
                className="flex items-center gap-1 text-stone-400 hover:text-stone-600 text-xs transition-colors mb-5"
              >
                ← 전체 지도로
              </button>

              <div className="bg-white rounded-3xl shadow-md overflow-hidden border border-stone-100">
                {/* 카드 헤더 */}
                <div className="px-5 py-4 bg-stone-50 border-b border-stone-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm">📍</span>
                    <span className="font-bold text-stone-800 text-sm">{selectedRegionName}</span>
                  </div>
                  <span className="text-xs text-stone-400 bg-stone-100 px-2 py-0.5 rounded-full">
                    {sigunguList.length}개 지역
                  </span>
                </div>

                <div className="px-3 py-3 space-y-1 max-h-[58vh] overflow-y-auto">
                  {/* 전체 보기 */}
                  <button
                    onClick={handleShowRegion}
                    className="w-full flex items-center justify-between px-4 py-3 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors group mb-2"
                  >
                    <span className="text-sm font-bold text-amber-800">전체 {selectedRegionName}</span>
                    <span className="text-amber-400 text-xs group-hover:translate-x-0.5 transition-transform">→</span>
                  </button>

                  {/* 시군구 목록 */}
                  {sigunguList.map((sg) => (
                    <button
                      key={sg}
                      onClick={() => handleSigunguSelect(sg)}
                      className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl hover:bg-stone-50 border border-transparent hover:border-stone-100 transition-all group"
                    >
                      <span className="text-sm text-stone-600 group-hover:text-stone-900">{sg}</span>
                      <span className="text-stone-200 text-xs group-hover:text-stone-400 group-hover:translate-x-0.5 transition-all">→</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 오른쪽: 안내 */}
            <div className="flex-1 pt-0 lg:pt-14 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 bg-amber-100 rounded-full px-3 py-1 mb-5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                <span className="text-amber-700 text-xs font-semibold tracking-wide">
                  {selectedRegionName} 지원사업
                </span>
              </div>
              <h2 className="text-2xl lg:text-3xl font-extrabold text-stone-800 mb-3 leading-tight">
                세부 지역을<br />선택하세요
              </h2>
              <p className="text-stone-500 text-sm leading-relaxed">
                시·군·구를 선택하면<br />
                해당 지역의 지원사업만 모아볼 수 있어요
              </p>
            </div>
          </div>
        </main>

        {showAlertModal && (
          <AlertModal onClose={() => setShowAlertModal(false)} />
        )}
      </>
    );
  }

  // ── 전국 지도 화면 ──
  if (viewMode === "map") {
    return (
      <>
        <main className="min-h-screen bg-gradient-to-br from-[#FAF8F5] via-[#F5EBE0] to-[#EDE0CF] flex flex-col items-center justify-center px-4 py-10">
          <div className="w-full max-w-5xl mx-auto flex flex-col lg:flex-row items-center gap-8 lg:gap-16">

            <div className="w-full max-w-[460px] lg:max-w-[540px] flex-shrink-0">
              <RegionMap
                selected={region}
                onSelect={handleRegionSelect}
                counts={stats.byRegion ?? {}}
                countsLoading={statsLoading}
              />
            </div>

            <div className="flex-1 text-center lg:text-left">
              {/* 라이브 배지 */}
              <div className="inline-flex items-center gap-2 bg-white/70 backdrop-blur-sm border border-amber-200/60 rounded-full px-3.5 py-1.5 mb-6 shadow-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse flex-shrink-0" />
                <span className="text-amber-700 text-xs font-semibold" style={{ letterSpacing: "-0.01em" }}>
                  매일 오전 자동 업데이트
                </span>
              </div>

              <h1
                className="text-[2.4rem] lg:text-5xl font-extrabold text-stone-900 mb-4 leading-[1.1]"
                style={{ letterSpacing: "-0.04em" }}
              >
                우리 지역<br />
                <span style={{ color: "#8B5E3C" }}>지원사업</span> 찾기
              </h1>
              <p className="text-stone-500 text-sm leading-relaxed mb-8" style={{ letterSpacing: "-0.01em" }}>
                지도에서 지역을 선택하면<br />
                해당 지역의 지원사업만 모아서 보여드려요
              </p>

              {/* 통계 */}
              <div className="flex items-center gap-5 mb-8 justify-center lg:justify-start">
                <div className="text-center lg:text-left">
                  <div
                    className="text-3xl font-extrabold text-stone-900 tabular-nums"
                    style={{ letterSpacing: "-0.04em" }}
                  >
                    {statsLoading ? (
                      <span className="inline-block w-12 h-8 bg-stone-200 rounded-lg animate-pulse" />
                    ) : stats.total.toLocaleString()}
                  </div>
                  <div className="text-stone-400 text-xs mt-0.5 font-medium">개의 지원사업</div>
                </div>
                <div className="w-px h-10 bg-stone-200" />
                <div className="text-center lg:text-left">
                  <div
                    className="text-3xl font-extrabold text-stone-900"
                    style={{ letterSpacing: "-0.04em" }}
                  >6</div>
                  <div className="text-stone-400 text-xs mt-0.5 font-medium">개 카테고리</div>
                </div>
                <div className="w-px h-10 bg-stone-200" />
                <div className="text-center lg:text-left">
                  <div
                    className="text-3xl font-extrabold text-stone-900"
                    style={{ letterSpacing: "-0.04em" }}
                  >17</div>
                  <div className="text-stone-400 text-xs mt-0.5 font-medium">개 시·도</div>
                </div>
              </div>

              {/* CTA */}
              <button
                onClick={handleShowAll}
                className="inline-flex items-center gap-2 px-7 py-3.5 text-white font-bold rounded-2xl text-sm transition-all duration-200 group"
                style={{
                  background: "linear-gradient(135deg, #292524 0%, #1C1917 100%)",
                  boxShadow: "0 4px 14px rgba(0,0,0,0.18), 0 1px 3px rgba(0,0,0,0.1)",
                  letterSpacing: "-0.02em",
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLElement).style.transform = "translateY(-1px)";
                  (e.currentTarget as HTMLElement).style.boxShadow = "0 6px 20px rgba(0,0,0,0.22), 0 2px 6px rgba(0,0,0,0.12)";
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLElement).style.transform = "translateY(0)";
                  (e.currentTarget as HTMLElement).style.boxShadow = "0 4px 14px rgba(0,0,0,0.18), 0 1px 3px rgba(0,0,0,0.1)";
                }}
              >
                전체 지원사업 보기
                <svg className="w-4 h-4 group-hover:translate-x-0.5 transition-transform duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M17 8l4 4m0 0l-4 4m4-4H3" />
                </svg>
              </button>
            </div>
          </div>
        </main>

        {showAlertModal && (
          <AlertModal onClose={() => setShowAlertModal(false)} />
        )}
      </>
    );
  }

  // ── 목록 화면 ──
  return (
    <>
      <main className="min-h-screen bg-[#FAF8F5]">

        {/* 목록 헤더 */}
        <div className="bg-white/80 backdrop-blur-sm border-b border-[#F0EBE3] px-4 py-3">
          <div className="max-w-5xl mx-auto flex items-center gap-3">
            <button
              onClick={handleBackToMap}
              className="inline-flex items-center gap-1.5 text-stone-400 hover:text-stone-700 text-xs transition-colors flex-shrink-0 font-medium"
              style={{ letterSpacing: "-0.01em" }}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              지도
            </button>
            <svg className="w-3 h-3 text-stone-300 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            <span
              className="text-stone-700 font-semibold text-sm"
              style={{ letterSpacing: "-0.02em" }}
            >
              {region
                ? sigungu
                  ? `${selectedRegionName} · ${sigungu}`
                  : selectedRegionName
                : "전체 지원사업"}
            </span>
          </div>
        </div>

        <div ref={programsRef} className="max-w-5xl mx-auto px-4 py-6 space-y-4">

          {/* 검색 + 알림 버튼 */}
          <div className="flex gap-2">
            <div className="flex-1">
              <SearchBar value={query} onChange={setQuery} />
            </div>
            <div className="relative flex-shrink-0">
              <button
                onClick={handleAlertClick}
                className="flex items-center gap-1.5 px-4 py-3 rounded-xl text-xs font-semibold text-stone-600 hover:text-stone-900 bg-white border border-[#E8DDD2] hover:border-[#D6CABF] transition-all h-full shadow-sm"
                style={{ letterSpacing: "-0.01em" }}
              >
                <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                    d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
                알림
              </button>

              {!session && showTip && (
                <div className="absolute right-0 top-full mt-2 w-56 z-30">
                  <div className="rounded-2xl px-4 py-3 shadow-xl text-xs leading-relaxed bg-white border border-stone-200">
                    <button
                      onClick={(e) => { e.stopPropagation(); setShowTip(false); }}
                      className="float-right -mr-1 ml-2 text-stone-400 hover:text-stone-600 text-base leading-none"
                    >
                      ×
                    </button>
                    <p className="font-semibold text-sm mb-1 text-stone-800">📬 맞춤 알림 받기</p>
                    <p className="text-stone-500 leading-5">
                      카테고리·키워드 설정 시<br />
                      이메일·SMS로 바로 알림
                    </p>
                    <button
                      onClick={handleAlertClick}
                      className="mt-3 w-full py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-semibold text-xs transition-colors"
                    >
                      무료로 시작하기 →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 자격 진단 배너 */}
          <a
            href="/calculator"
            className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl border transition-all duration-200 group"
            style={{
              background: "linear-gradient(135deg, #FFFBF0 0%, #FFF8E6 100%)",
              borderColor: "#F5DFA0",
              boxShadow: "0 1px 3px rgba(196,144,48,0.08)",
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.boxShadow = "0 4px 12px rgba(196,144,48,0.14)";
              (e.currentTarget as HTMLElement).style.transform = "translateY(-1px)";
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.boxShadow = "0 1px 3px rgba(196,144,48,0.08)";
              (e.currentTarget as HTMLElement).style.transform = "translateY(0)";
            }}
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-amber-100 flex items-center justify-center flex-shrink-0">
                <svg className="w-4 h-4 text-amber-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                </svg>
              </div>
              <div>
                <p
                  className="text-sm font-bold text-amber-900"
                  style={{ letterSpacing: "-0.02em" }}
                >내가 받을 수 있는 지원사업 확인하기</p>
                <p className="text-xs text-amber-700 mt-0.5" style={{ letterSpacing: "-0.01em" }}>
                  소득·가구원 수 입력 → 해당 지원사업 자동 매칭
                </p>
              </div>
            </div>
            <svg className="w-4 h-4 text-amber-500 group-hover:translate-x-0.5 transition-transform duration-200 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </a>

          {/* 필터 박스 */}
          <div className="bg-white rounded-2xl px-4 py-3 space-y-3 border border-[#F0EBE3] shadow-sm">
            <LocationFilter
              region={region}
              sigungu={sigungu}
              onRegionChange={setRegion}
              onSigunguChange={setSigungu}
            />
            <div className="border-t border-[#F0EBE3]" />
            <CategoryTabs
              active={cat}
              onChange={setCat}
              counts={stats.byCategory}
            />
          </div>

          {/* 정렬 */}
          <div className="flex items-center justify-between">
            <p className="text-xs text-stone-400">
              {loading ? "검색 중..." : programs.length > 0 ? `${page + 1}페이지 · ${programs.length}개` : ""}
            </p>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="text-xs rounded-lg px-3 py-1.5 focus:outline-none bg-white border border-stone-200 text-stone-600 cursor-pointer"
            >
              <option value="latest">최신순</option>
              <option value="name">이름순</option>
            </select>
          </div>

          {/* 카드 그리드 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {programs.map((p, i) => (
              <Fragment key={p.id}>
                <ProgramCard data={p} />
                {(i + 1) % 10 === 0 && (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <AdSlot slot="grid" />
                  </div>
                )}
              </Fragment>
            ))}
          </div>

          {/* 로딩 스켈레톤 */}
          {loading && programs.length === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-2xl h-52 animate-pulse bg-stone-100 border border-stone-100"
                />
              ))}
            </div>
          )}

          {/* 페이지네이션 */}
          {!loading && programs.length > 0 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                onClick={() => { load(page - 1, pageOffsets); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                disabled={page === 0}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-medium bg-white border border-[#E8DDD2] text-stone-600 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-sm"
              >
                ← 이전
              </button>
              <span className="text-sm font-semibold text-stone-700 px-4 py-2.5 bg-white rounded-xl border border-[#F0EBE3] shadow-sm min-w-[56px] text-center">
                {page + 1}
              </span>
              <button
                onClick={() => { load(page + 1, pageOffsets); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                disabled={!hasNextPage}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-medium bg-white border border-[#E8DDD2] text-stone-600 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-sm"
              >
                다음 →
              </button>
            </div>
          )}

          {/* 결과 없음 */}
          {!loading && programs.length === 0 && (
            <div className="text-center py-20">
              <div className="text-4xl mb-4 opacity-30">{region ? "📍" : "🔍"}</div>
              <p className="text-base font-medium text-stone-500">
                {region
                  ? sigungu
                    ? `${selectedRegionName} ${sigungu} 지원사업이 아직 없습니다`
                    : `${selectedRegionName} 지원사업이 아직 없습니다`
                  : "검색 결과가 없습니다"}
              </p>
              <p className="text-sm mt-2">
                {region ? (
                  <button onClick={handleBackToMap} className="text-amber-700 hover:text-amber-800 transition-colors">
                    지도로 돌아가기 →
                  </button>
                ) : (
                  <span className="text-stone-400">다른 키워드로 검색해보세요</span>
                )}
              </p>
            </div>
          )}
        </div>
      </main>

      {showAlertModal && (
        <AlertModal onClose={() => setShowAlertModal(false)} />
      )}
    </>
  );
}
