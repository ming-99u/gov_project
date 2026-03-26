"use client";

import { Fragment, useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import ProgramCard from "@/components/ProgramCard";
import SearchBar from "@/components/SearchBar";
import AdSlot from "@/components/AdSlot";
import AlertModal from "@/components/AlertModal";
import RegionMap, { REGIONS, GROUP_META } from "@/components/RegionMap";
import SigunguMap from "@/components/SigunguMap";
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
  byRegionByCategory?: Record<string, Record<string, number>>;
}

// 카테고리 + 색상 (전체 포함)
const ALL_CATEGORIES = [
  { name: "전체",   icon: "✦",  color: "#8B5E3C" },
  { name: "출산",   icon: "👶", color: "#C0506A" },
  { name: "육아",   icon: "🧒", color: "#5A8A5A" },
  { name: "청년",   icon: "🎓", color: "#4A7A9A" },
  { name: "주거",   icon: "🏠", color: "#C49030" },
  { name: "창업",   icon: "💼", color: "#7A4A80" },
  { name: "기타복지", icon: "❤️", color: "#7A6050" },
];

export default function HomePage() {
  const { data: session } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();

  // ── 뷰 상태 ──
  const [viewAll, setViewAll] = useState(searchParams.get("all") === "1");

  // ── 데이터 상태 ──
  const [programs, setPrograms] = useState<Program[]>([]);
  const [stats, setStats] = useState<Stats>({ total: 0, byCategory: {} });
  const [statsLoading, setStatsLoading] = useState(true);
  const [loading, setLoading] = useState(false);

  // ── 필터 상태 ──
  const [cat, setCatState] = useState(searchParams.get("cat") || "전체");
  const [region, setRegionState] = useState(searchParams.get("region") || "");
  const [sigungu, setSigunguState] = useState(searchParams.get("sigungu") || "");
  const [query, setQueryState] = useState(searchParams.get("q") || "");
  const [sort, setSortState] = useState(searchParams.get("sort") || "latest");

  // ── 페이지네이션 ──
  const [page, setPage] = useState(0);
  const [pageOffsets, setPageOffsets] = useState<string[]>([]);
  const [hasNextPage, setHasNextPage] = useState(false);

  // ── UI 상태 ──
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [showTip, setShowTip] = useState(true);

  // ── URL 동기화 ──
  const updateUrl = useCallback((
    all: boolean, reg: string, sg: string, c: string, q: string, s: string
  ) => {
    const params = new URLSearchParams();
    if (all) params.set("all", "1");
    if (reg) params.set("region", reg);
    if (sg) params.set("sigungu", sg);
    if (c && c !== "전체") params.set("cat", c);
    if (q) params.set("q", q);
    if (s && s !== "latest") params.set("sort", s);
    const qs = params.toString();
    router.replace(qs ? `/?${qs}` : "/", { scroll: false });
  }, [router]);

  // ── 필터 핸들러 ──
  const setCat = useCallback((v: string) => {
    setCatState(v);
    updateUrl(viewAll, region, sigungu, v, query, sort);
  }, [viewAll, region, sigungu, query, sort, updateUrl]);

  const setRegion = useCallback((v: string) => {
    setRegionState(v);
    updateUrl(viewAll, v, sigungu, cat, query, sort);
  }, [viewAll, sigungu, cat, query, sort, updateUrl]);

  const setSigungu = useCallback((v: string) => {
    setSigunguState(v);
    updateUrl(viewAll, region, v, cat, query, sort);
  }, [viewAll, region, cat, query, sort, updateUrl]);

  const setQuery = useCallback((v: string) => {
    setQueryState(v);
    updateUrl(viewAll, region, sigungu, cat, v, sort);
  }, [viewAll, region, sigungu, cat, sort, updateUrl]);

  const setSort = useCallback((v: string) => {
    setSortState(v);
    updateUrl(viewAll, region, sigungu, cat, query, v);
  }, [viewAll, region, sigungu, cat, query, updateUrl]);

  const clearRegion = useCallback(() => {
    setRegionState("");
    setSigunguState("");
    setViewAll(false);
    updateUrl(false, "", "", cat, query, sort);
  }, [cat, query, sort, updateUrl]);

  const handleSelectRegionFromMap = useCallback((filter: string) => {
    setRegionState(filter);
    setSigunguState("");
    updateUrl(false, filter, "", cat, query, sort);
  }, [cat, query, sort, updateUrl]);

  const handleSelectSigungu = useCallback((sg: string) => {
    setSigunguState(sg);
    updateUrl(viewAll, region, sg, cat, query, sort);
  }, [viewAll, region, cat, query, sort, updateUrl]);

  const handleViewAll = useCallback(() => {
    setRegionState("");
    setSigunguState("");
    setViewAll(true);
    updateUrl(true, "", "", cat, query, sort);
  }, [cat, query, sort, updateUrl]);

  // ── 데이터 로드 ──
  const load = useCallback(async (targetPage: number, offsets: string[]) => {
    setLoading(true);
    try {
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
      if (!res.ok) throw new Error(`API error: ${res.status}`);
      const data = await res.json();
      setPrograms(data.records ?? []);
      setHasNextPage(!!data.offset);
      if (data.offset) {
        setPageOffsets((prev) => {
          const next = [...prev];
          next[targetPage] = data.offset;
          return next;
        });
      }
      setPage(targetPage);
    } catch (e) {
      console.error("프로그램 로드 실패:", e);
      setPrograms([]);
      setHasNextPage(false);
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, query, sort, region, sigungu]);

  useEffect(() => {
    setPage(0);
    setPageOffsets([]);
    setHasNextPage(false);
    load(0, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat, query, sort, region, sigungu]);

  useEffect(() => {
    setStatsLoading(true);
    fetch("/api/stats")
      .then((r) => r.json())
      .then((data) => { setStats(data); setStatsLoading(false); });
  }, []);

  const handleAlertClick = () => {
    if (!session) setShowAlertModal(true);
    else window.location.href = "/mypage";
  };

  const selectedRegionItem = REGIONS.find((r) => r.filter === region);
  const selectedRegionName = selectedRegionItem?.name ?? region;
  const selectedRegionMeta = selectedRegionItem
    ? GROUP_META[selectedRegionItem.group]
    : GROUP_META["수도권"];

  const isMapMode = !region && !query && !viewAll;

  return (
    <main className="min-h-screen bg-[#FAF8F5] flex flex-col">

      {/* ══════════════════════════════════════════
          HERO — 컴팩트 1줄 제목 + 검색 + 카테고리 필터
         ══════════════════════════════════════════ */}
      <section
        className="flex-shrink-0 px-4 pt-4 pb-3.5 border-b border-[#EDE6DC]"
        style={{
          background:
            "linear-gradient(175deg, #EAD9C4 0%, #F2E6D5 45%, #FAF8F5 100%)",
        }}
      >
        <div className="max-w-5xl mx-auto">

          {/* ── 행 1: 배지 + 제목 (한 줄) + 통계 ── */}
          <div className="flex items-center gap-2.5 mb-3 flex-wrap">

            {/* 라이브 배지 */}
            <div className="inline-flex items-center gap-1.5 bg-white/70 backdrop-blur-sm border border-amber-200/50 rounded-full px-3 py-1 shadow-sm flex-shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              <span
                className="text-amber-700 text-[11px] font-semibold"
                style={{ letterSpacing: "-0.01em" }}
              >
                매일 자동 업데이트
              </span>
            </div>

            {/* 제목 — 한 줄 */}
            <h1
              className="text-[1.25rem] sm:text-[1.45rem] lg:text-[1.6rem] font-extrabold text-stone-900 leading-tight"
              style={{ letterSpacing: "-0.04em" }}
            >
              내게 맞는{" "}
              <span style={{ color: "#8B5E3C" }}>지원사업</span>
              , 한번에 찾기
            </h1>

            {/* 통계 — 데스크탑만 */}
            <div
              className="hidden lg:flex items-center gap-3 ml-auto text-xs font-medium"
              style={{ color: "#A8A29E" }}
            >
              <span className="tabular-nums">
                <strong
                  className="text-stone-700 font-extrabold"
                  style={{ letterSpacing: "-0.02em" }}
                >
                  {statsLoading ? "—" : stats.total.toLocaleString()}
                </strong>{" "}
                건
              </span>
              <span className="w-px h-3 bg-stone-200" />
              <span>
                <strong className="text-stone-700">6</strong> 카테고리
              </span>
              <span className="w-px h-3 bg-stone-200" />
              <span>
                <strong className="text-stone-700">17</strong> 시·도
              </span>
            </div>
          </div>

          {/* ── 행 2: 검색바 + 카테고리 칩 (= 필터) ── */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2.5">

            {/* 검색바 */}
            <div
              className="w-full sm:w-72 flex-shrink-0"
              style={{
                filter: "drop-shadow(0 2px 10px rgba(139,94,60,0.12))",
              }}
            >
              <SearchBar value={query} onChange={setQuery} />
            </div>

            {/* 카테고리 칩 — 필터 역할 */}
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide w-full">
              {ALL_CATEGORIES.map((c) => {
                const isActive =
                  c.name === "전체" ? cat === "전체" : cat === c.name;
                const count =
                  c.name !== "전체"
                    ? (stats.byCategory[c.name] ?? 0)
                    : undefined;
                return (
                  <button
                    key={c.name}
                    onClick={() => setCat(c.name)}
                    className="flex-shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-200 whitespace-nowrap"
                    style={
                      isActive
                        ? {
                            backgroundColor: `${c.color}18`,
                            color: c.color,
                            border: `1.5px solid ${c.color}45`,
                            boxShadow: `0 2px 8px ${c.color}20`,
                          }
                        : {
                            backgroundColor: "rgba(255,255,255,0.85)",
                            color: "#78716C",
                            border: "1.5px solid #E8DDD2",
                            backdropFilter: "blur(8px)",
                          }
                    }
                  >
                    <span className="text-sm leading-none">{c.icon}</span>
                    {c.name}
                    {count !== undefined && count > 0 && (
                      <span
                        className="text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums"
                        style={
                          isActive
                            ? {
                                backgroundColor: `${c.color}20`,
                                color: c.color,
                              }
                            : { backgroundColor: "#F0EBE3", color: "#A8A29E" }
                        }
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ══════════════════════════════════════════
          CONTENT — 필터바 + 지도/카드
         ══════════════════════════════════════════ */}
      <div className="flex-1 flex flex-col max-w-5xl mx-auto w-full px-4 pt-3 pb-5">

        {/* ── 필터 툴바 ── */}
        <div className="flex items-center gap-2 mb-3 flex-shrink-0 flex-wrap">

          {/* 왼쪽: 지역 드롭다운 */}
          <div className="flex items-center gap-2 flex-wrap">
            <LocationFilter
              region={region}
              sigungu={sigungu}
              onRegionChange={setRegion}
              onSigunguChange={setSigungu}
            />
          </div>

          {/* 오른쪽 */}
          <div className="flex items-center gap-2 ml-auto">
            <p className="text-xs tabular-nums" style={{ color: "#A8A29E" }}>
              {loading
                ? "검색 중…"
                : programs.length > 0
                ? `${page + 1}p · ${programs.length}개`
                : ""}
            </p>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="text-xs rounded-lg px-3 py-1.5 focus:outline-none bg-white border border-[#E8DDD2] text-stone-600 cursor-pointer"
              style={{ letterSpacing: "-0.01em" }}
            >
              <option value="latest">최신순</option>
              <option value="name">이름순</option>
            </select>

            {/* 알림 버튼 */}
            <div className="relative">
              <button
                onClick={handleAlertClick}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-stone-600 hover:text-stone-900 bg-white border border-[#E8DDD2] hover:border-[#D6CABF] transition-all shadow-sm"
                style={{ letterSpacing: "-0.01em" }}
              >
                <svg
                  className="w-3.5 h-3.5 flex-shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.8}
                    d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                  />
                </svg>
                알림
              </button>

              {!session && showTip && (
                <div className="absolute right-0 top-full mt-2 w-56 z-30">
                  <div className="rounded-2xl px-4 py-3 shadow-xl text-xs bg-white border border-stone-200">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowTip(false);
                      }}
                      className="float-right -mr-1 ml-2 text-stone-400 hover:text-stone-600 text-base leading-none"
                    >
                      ×
                    </button>
                    <p className="font-semibold text-sm mb-1 text-stone-800">
                      📬 맞춤 알림 받기
                    </p>
                    <p className="text-stone-500 leading-5">
                      카테고리·키워드 설정 시
                      <br />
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
        </div>

        {/* ── 메인 콘텐츠 ── */}
        {isMapMode ? (

          <div className="flex flex-col items-center gap-4 py-2">

            {/* 안내 문구 */}
            <p
              className="text-[13px] font-semibold"
              style={{ color: "#A8A29E", letterSpacing: "-0.02em" }}
            >
              지역을 탭해 해당 지원사업을 확인하세요
            </p>

            {/* 지도 카드 */}
            <div
              className="w-full max-w-[400px] rounded-3xl overflow-hidden"
              style={{
                boxShadow:
                  "0 10px 48px rgba(70,44,14,0.16), 0 2px 10px rgba(70,44,14,0.08)",
                border: "1.5px solid rgba(215,195,160,0.65)",
              }}
            >
              <RegionMap
                selected={region}
                onSelect={handleSelectRegionFromMap}
                counts={
                  cat !== "전체" && stats.byRegionByCategory?.[cat]
                    ? stats.byRegionByCategory[cat]
                    : (stats.byRegion ?? {})
                }
                countsLoading={statsLoading}
              />
            </div>

            {/* 전체 보기 */}
            <button
              onClick={handleViewAll}
              className="inline-flex items-center gap-1.5 text-xs font-semibold transition-all duration-200 px-4 py-2 rounded-full"
              style={{
                color: "#8B7355",
                background: "rgba(139,94,60,0.07)",
                border: "1px solid rgba(139,94,60,0.18)",
                letterSpacing: "-0.01em",
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.background = "rgba(139,94,60,0.13)";
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.background = "rgba(139,94,60,0.07)";
              }}
            >
              지역 구분 없이 전체 보기
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>

        ) : (

          /* ─ 카드 화면 ─ */
          <div className="flex gap-5 items-start">

            {/* SigunguMap 사이드바 (데스크탑, 지역 선택 시) */}
            {region && (
              <div className="hidden lg:block w-64 flex-shrink-0">
                <div className="sticky top-20">
                  <SigunguMap
                    region={region}
                    color={selectedRegionMeta.color}
                    glow={selectedRegionMeta.glow}
                    regionDisplayName={selectedRegionName}
                    selectedSigungu={sigungu}
                    onSelect={handleSelectSigungu}
                    onBack={clearRegion}
                    onShowAll={() => setSigungu("")}
                  />
                </div>
              </div>
            )}

            {/* 카드 영역 */}
            <div className="flex-1 min-w-0">

              {/* 지역 선택 브레드크럼 */}
              {region && (
                <div className="flex items-center gap-2 mb-4 flex-wrap">
                  <button
                    onClick={clearRegion}
                    className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-800 font-medium transition-colors"
                  >
                    <svg
                      className="w-3.5 h-3.5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M10 19l-7-7m0 0l7-7m-7 7h18"
                      />
                    </svg>
                    지도로
                  </button>
                  <span className="text-stone-300 text-xs">|</span>
                  <span
                    className="px-2.5 py-1 rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: selectedRegionMeta.color }}
                  >
                    {selectedRegionName}
                  </span>
                  {sigungu && (
                    <>
                      <svg
                        className="w-3 h-3 text-stone-300"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                      <span className="px-2 py-1 rounded-full text-xs font-semibold bg-stone-100 text-stone-700">
                        {sigungu}
                      </span>
                    </>
                  )}
                  <button
                    onClick={clearRegion}
                    className="ml-auto text-xs text-stone-400 hover:text-stone-600 transition-colors"
                  >
                    × 초기화
                  </button>
                </div>
              )}

              {/* 전체 보기 → 지도로 복귀 */}
              {!region && viewAll && (
                <div className="mb-4">
                  <button
                    onClick={clearRegion}
                    className="inline-flex items-center gap-1.5 text-xs text-stone-500 hover:text-stone-800 font-medium transition-colors"
                  >
                    <svg
                      className="w-3.5 h-3.5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M10 19l-7-7m0 0l7-7m-7 7h18"
                      />
                    </svg>
                    지역 선택으로
                  </button>
                </div>
              )}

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
                      className="rounded-2xl overflow-hidden"
                      style={{ height: "200px" }}
                    >
                      <div className="h-[3px] w-full bg-stone-100" />
                      <div className="p-5 space-y-3 bg-white border border-[#F0EBE3] h-full animate-pulse">
                        <div className="flex justify-between">
                          <div className="h-5 w-16 bg-stone-100 rounded-full" />
                          <div className="h-5 w-10 bg-stone-100 rounded-full" />
                        </div>
                        <div className="h-4 w-4/5 bg-stone-100 rounded" />
                        <div className="h-4 w-3/5 bg-stone-100 rounded" />
                        <div className="h-3 w-full bg-stone-100 rounded mt-2" />
                        <div className="h-3 w-4/5 bg-stone-100 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 결과 없음 */}
              {!loading && programs.length === 0 && (
                <div className="text-center py-20">
                  <div className="w-16 h-16 rounded-2xl bg-stone-100 flex items-center justify-center mx-auto mb-5">
                    <svg
                      className="w-7 h-7 text-stone-400"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.5}
                        d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                      />
                    </svg>
                  </div>
                  <p
                    className="text-base font-bold text-stone-500"
                    style={{ letterSpacing: "-0.02em" }}
                  >
                    {region
                      ? sigungu
                        ? `${selectedRegionName} ${sigungu} 지원사업이 아직 없습니다`
                        : `${selectedRegionName} 지원사업이 아직 없습니다`
                      : "검색 결과가 없습니다"}
                  </p>
                  <p className="text-sm text-stone-400 mt-2">
                    다른 키워드나 지역으로 검색해보세요
                  </p>
                  {region && (
                    <button
                      onClick={clearRegion}
                      className="mt-4 text-sm text-amber-700 hover:text-amber-800 font-medium transition-colors"
                    >
                      지역 필터 초기화 →
                    </button>
                  )}
                </div>
              )}

              {/* 페이지네이션 */}
              {!loading && programs.length > 0 && (
                <div className="flex items-center justify-center gap-2 pt-6">
                  <button
                    onClick={() => {
                      load(page - 1, pageOffsets);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    disabled={page === 0}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold bg-white border border-[#E8DDD2] text-stone-600 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-sm"
                    style={{ letterSpacing: "-0.01em" }}
                  >
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M15 19l-7-7 7-7"
                      />
                    </svg>
                    이전
                  </button>
                  <span
                    className="text-sm font-bold text-stone-700 px-5 py-2.5 bg-white rounded-xl border border-[#F0EBE3] shadow-sm min-w-[52px] text-center tabular-nums"
                    style={{ letterSpacing: "-0.02em" }}
                  >
                    {page + 1}
                  </span>
                  <button
                    onClick={() => {
                      load(page + 1, pageOffsets);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    disabled={!hasNextPage}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-semibold bg-white border border-[#E8DDD2] text-stone-600 hover:bg-stone-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-sm"
                    style={{ letterSpacing: "-0.01em" }}
                  >
                    다음
                    <svg
                      className="w-4 h-4"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M9 5l7 7-7 7"
                      />
                    </svg>
                  </button>
                </div>
              )}

              {/* 자격 진단 배너 */}
              {!loading && programs.length > 0 && (
                <a
                  href="/calculator"
                  className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl border transition-all duration-200 group mt-6"
                  style={{
                    background:
                      "linear-gradient(135deg, #FFFBF0 0%, #FFF8E6 100%)",
                    borderColor: "#F0DFA0",
                    boxShadow: "0 1px 3px rgba(196,144,48,0.08)",
                  }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLElement).style.boxShadow =
                      "0 4px 14px rgba(196,144,48,0.16)";
                    (e.currentTarget as HTMLElement).style.transform =
                      "translateY(-1px)";
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLElement).style.boxShadow =
                      "0 1px 3px rgba(196,144,48,0.08)";
                    (e.currentTarget as HTMLElement).style.transform =
                      "translateY(0)";
                  }}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center flex-shrink-0">
                      <svg
                        className="w-4 h-4 text-amber-700"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"
                        />
                      </svg>
                    </div>
                    <div>
                      <p
                        className="text-sm font-bold text-amber-900"
                        style={{ letterSpacing: "-0.02em" }}
                      >
                        내가 받을 수 있는 지원사업 확인하기
                      </p>
                      <p
                        className="text-xs text-amber-700 mt-0.5"
                        style={{ letterSpacing: "-0.01em" }}
                      >
                        소득·가구원 수 입력 → 해당 지원사업 자동 매칭
                      </p>
                    </div>
                  </div>
                  <svg
                    className="w-4 h-4 text-amber-400 group-hover:translate-x-0.5 transition-transform duration-200 flex-shrink-0"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 5l7 7-7 7"
                    />
                  </svg>
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {showAlertModal && (
        <AlertModal onClose={() => setShowAlertModal(false)} />
      )}
    </main>
  );
}
