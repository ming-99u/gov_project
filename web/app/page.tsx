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
import { ALL_CATEGORIES } from "@/lib/constants";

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

/** 자격진단 CTA 배너 — 지도 모드·카드 모드 상단 두 곳에서 공유 */
function CalcBanner() {
  return (
    <a
      href="/calculator"
      className="flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl border transition-all duration-200 group"
      style={{
        background: "linear-gradient(135deg, #FFFBF0 0%, #FFF8E6 100%)",
        borderColor: "#F0DFA0",
        boxShadow: "0 1px 3px rgba(196,144,48,0.08)",
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = "0 4px 14px rgba(196,144,48,0.16)";
        (e.currentTarget as HTMLElement).style.transform = "translateY(-1px)";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = "0 1px 3px rgba(196,144,48,0.08)";
        (e.currentTarget as HTMLElement).style.transform = "translateY(0)";
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center flex-shrink-0">
          <svg className="w-4 h-4 text-amber-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
          </svg>
        </div>
        <div>
          <p className="text-sm font-bold text-amber-900" style={{ letterSpacing: "-0.02em" }}>
            내가 받을 수 있는 지원사업 확인하기
          </p>
          <p className="text-xs text-amber-700 mt-0.5" style={{ letterSpacing: "-0.01em" }}>
            소득·가구원 수 입력 → 해당 지원사업 자동 매칭
          </p>
        </div>
      </div>
      <svg className="w-4 h-4 text-amber-400 group-hover:translate-x-0.5 transition-transform duration-200 flex-shrink-0"
        fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
      </svg>
    </a>
  );
}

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

  // ── URL → 상태 동기화 (로고 클릭·뒤로가기 등 외부 네비게이션 대응) ──
  useEffect(() => {
    setCatState(searchParams.get("cat") || "전체");
    setRegionState(searchParams.get("region") || "");
    setSigunguState(searchParams.get("sigungu") || "");
    setQueryState(searchParams.get("q") || "");
    setSortState(searchParams.get("sort") || "latest");
    setViewAll(searchParams.get("all") === "1");
  }, [searchParams]);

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
  const maxKnownPage = hasNextPage ? page + 1 : page;

  /** 슬라이딩 윈도우 페이지 번호 배열 */
  function getPaginationRange(maxVisible: number): number[] {
    const total = maxKnownPage + 1;
    if (total <= maxVisible) return Array.from({ length: total }, (_, i) => i);
    let start = Math.max(0, page - Math.floor((maxVisible - 1) / 2));
    const end = Math.min(maxKnownPage, start + maxVisible - 1);
    start = Math.max(0, end - maxVisible + 1);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }

  return (
    <main className="min-h-screen bg-[#FAF8F5] flex flex-col overflow-x-hidden">

      {/* ══════════════════════════════════════════
          HERO — 임팩트 있는 히어로 + 검색 + 카테고리 필터
         ══════════════════════════════════════════ */}
      <section
        className="flex-shrink-0 px-4 pt-5 pb-4 border-b border-[#EDE6DC] animate-fade-in-up"
        style={{
          background:
            "linear-gradient(175deg, var(--hero-from) 0%, var(--hero-mid) 35%, #F5EAD8 65%, var(--hero-to) 100%)",
        }}
      >
        <div className="max-w-5xl mx-auto">

          {/* ── 행 1: 배지 + 제목 ── */}
          <div className="mb-3">
            {/* 라이브 배지 */}
            <div className="inline-flex items-center gap-1.5 bg-white/75 backdrop-blur-sm border border-amber-200/60 rounded-full px-3 py-1 shadow-sm mb-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              <span
                className="text-amber-700 text-[11px] font-semibold"
                style={{ letterSpacing: "-0.01em" }}
              >
                매일 자동 업데이트
              </span>
            </div>

            {/* 제목 */}
            <h1
              className="text-[1.45rem] sm:text-[1.7rem] lg:text-[2rem] font-extrabold text-stone-900 leading-tight mb-3"
              style={{ letterSpacing: "-0.045em" }}
            >
              내게 맞는{" "}
              <span className="gradient-text-warm">지원사업</span>
              , 한번에 찾기
            </h1>

            {/* 통계 pill — 항상 표시 */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="stat-pill animate-fade-in-up animate-delay-100">
                <strong>{statsLoading ? "—" : stats.total.toLocaleString()}</strong>건
              </div>
              <div className="stat-pill animate-fade-in-up animate-delay-200">
                <strong>6</strong>카테고리
              </div>
              <div className="stat-pill animate-fade-in-up animate-delay-300">
                <strong>17</strong>시·도
              </div>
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
            <div className="relative w-full min-w-0 flex-1 overflow-hidden">
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide">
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
            {/* 우측 스크롤 페이드 인디케이터 */}
            <div className="pointer-events-none absolute right-0 top-0 bottom-0.5 w-8 bg-gradient-to-l from-[#EED9BC] to-transparent" />
            </div>
          </div>
        </div>
      </section>

      {/* ── 히어로 아래 배너 광고 — 태블릿/데스크탑 전용 ── */}
      <div className="hidden sm:block max-w-5xl mx-auto w-full px-4 pt-3">
        <div className="ad-banner-wrap">
          <AdSlot slot="header-banner" />
        </div>
      </div>

      {/* ══════════════════════════════════════════
          CONTENT — 필터바 + 지도/카드
         ══════════════════════════════════════════ */}
      <div className="flex-1 flex flex-col max-w-5xl mx-auto w-full px-4 pt-3 pb-5">

        {/* ── 필터 & 정렬 바 ── */}
        <div className="flex flex-col gap-2 mb-3 flex-shrink-0">

          {/* 활성 필터 태그 — 필터가 하나라도 적용됐을 때만 표시 */}
          {(cat !== "전체" || region || query) && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-stone-400 font-medium">적용된 필터:</span>
              {cat !== "전체" && (
                <button
                  onClick={() => setCat("전체")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all hover:opacity-80"
                  style={{ backgroundColor: "#FEF3C7", color: "#92400E", border: "1px solid #FDE68A" }}
                >
                  {cat} <span className="opacity-60">×</span>
                </button>
              )}
              {region && (
                <button
                  onClick={clearRegion}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200 transition-all hover:opacity-80"
                >
                  📍 {selectedRegionName}{sigungu ? ` · ${sigungu}` : ""} <span className="opacity-60">×</span>
                </button>
              )}
              {query && (
                <button
                  onClick={() => setQuery("")}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-stone-100 text-stone-600 border border-stone-200 transition-all hover:opacity-80"
                >
                  🔍 &ldquo;{query}&rdquo; <span className="opacity-60">×</span>
                </button>
              )}
              <button
                onClick={() => { setCat("전체"); clearRegion(); setQuery(""); }}
                className="text-[11px] text-stone-400 hover:text-stone-700 underline underline-offset-2 transition-colors ml-1"
              >
                전체 초기화
              </button>
            </div>
          )}

          {/* 지역 드롭다운 + 우측 정렬·알림 */}
          <div className="flex items-center gap-2 flex-wrap">

            {/* 지역 필터 — 카드뷰에서만 (지도 모드엔 지도로 선택) */}
            {!isMapMode && (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-stone-400 font-medium hidden sm:block">지역</span>
                <LocationFilter
                  region={region}
                  sigungu={sigungu}
                  onRegionChange={setRegion}
                  onSigunguChange={setSigungu}
                />
              </div>
            )}

            {/* 오른쪽: 결과 수 + 정렬 + 알림 */}
            <div className="flex items-center gap-2 ml-auto">
              <p className="text-xs tabular-nums" style={{ color: "#A8A29E" }}>
                {loading ? "검색 중…" : programs.length > 0 ? `${programs.length}개` : ""}
              </p>

              <div className="flex items-center gap-1">
                <span className="text-[11px] text-stone-400 hidden sm:block">정렬</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="text-xs rounded-lg px-3 py-1.5 focus:outline-none bg-white border border-[#E8DDD2] text-stone-600 cursor-pointer"
                  style={{ letterSpacing: "-0.01em" }}
                >
                  <option value="latest">최신순</option>
                  <option value="name">이름순</option>
                </select>
              </div>

              {/* 알림 버튼 */}
              <div className="relative">
                <button
                  onClick={handleAlertClick}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-stone-600 hover:text-stone-900 bg-white border border-[#E8DDD2] hover:border-[#D6CABF] transition-all shadow-sm"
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
                    <div className="rounded-2xl px-4 py-3 shadow-xl text-xs bg-white border border-stone-200">
                      <button
                        onClick={(e) => { e.stopPropagation(); setShowTip(false); }}
                        className="float-right -mr-1 ml-2 text-stone-400 hover:text-stone-600 text-base leading-none"
                      >×</button>
                      <p className="font-semibold text-sm mb-1 text-stone-800">📬 맞춤 알림 받기</p>
                      <p className="text-stone-500 leading-5">
                        카테고리·키워드 설정 시<br />이메일·SMS로 바로 알림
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

            {/* 자격 진단 배너 — 지도 모드 하단 */}
            <div className="w-full max-w-[400px]">
              <CalcBanner />
            </div>
          </div>

        ) : (

          /* ─ 카드 화면 ─ */
          <div className="flex gap-5 items-start">

            {/* SigunguMap 사이드바 (데스크탑, 지역 선택 시) */}
            {region && (
              <div className="hidden lg:block w-64 flex-shrink-0">
                <div className="sidebar-sticky">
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
                  <div className="mt-3">
                    <AdSlot slot="sidebar-sticky" />
                  </div>
                </div>
              </div>
            )}

            {/* 광고 사이드바 — 지역 미선택 카드뷰 (데스크탑) */}
            {!region && (
              <div className="hidden lg:block w-52 flex-shrink-0">
                <div className="sidebar-sticky">
                  <AdSlot slot="sidebar-sticky" />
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

              {/* 자격 진단 배너 — 카드 목록 상단 */}
              <div className="mb-4">
                <CalcBanner />
              </div>

              {/* 카드 그리드 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {programs.map((p, i) => (
                  <Fragment key={p.id}>
                    <ProgramCard data={p} />
                    {/* 모바일 전용: 4번째 카드마다 광고 (10의 배수 제외, 데스크탑 광고와 중복 방지) */}
                    {(i + 1) % 4 === 0 && (i + 1) % 10 !== 0 && (
                      <div className="block sm:hidden">
                        <AdSlot slot="grid" />
                      </div>
                    )}
                    {/* 태블릿/데스크탑: 10번째 카드마다 광고 */}
                    {(i + 1) % 10 === 0 && (
                      <div className="hidden sm:block sm:col-span-2 lg:col-span-3">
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
                      className="rounded-2xl overflow-hidden bg-white border border-[#F0EBE3]"
                      style={{ height: "200px" }}
                    >
                      <div className="h-[4px] w-full skeleton-shimmer" />
                      <div className="p-5 space-y-3 h-full">
                        <div className="flex justify-between">
                          <div className="h-5 w-16 rounded-full skeleton-shimmer" />
                          <div className="h-5 w-10 rounded-full skeleton-shimmer" />
                        </div>
                        <div className="h-4 w-4/5 rounded skeleton-shimmer" />
                        <div className="h-4 w-3/5 rounded skeleton-shimmer" />
                        <div className="h-3 w-full rounded mt-2 skeleton-shimmer" />
                        <div className="h-3 w-4/5 rounded skeleton-shimmer" />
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

              {/* ── 번호 페이지네이션 ── */}
              {!loading && programs.length > 0 && (() => {
                const goTo = (p: number) => {
                  load(p, pageOffsets);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                };
                const btnBase = "flex items-center justify-center w-9 h-9 rounded-xl text-sm font-semibold transition-all shadow-sm tabular-nums";
                const btnIdle = `${btnBase} bg-white border border-[#E8DDD2] text-stone-600 hover:bg-stone-50`;
                const btnActive = `${btnBase} text-white border border-amber-600`;
                const desktopPages = getPaginationRange(5);
                const mobilePages  = getPaginationRange(3);

                return (
                  <div className="flex items-center justify-center gap-1.5 pt-6">
                    {/* 이전 */}
                    <button
                      onClick={() => goTo(page - 1)}
                      disabled={page === 0}
                      className={`${btnIdle} disabled:opacity-30 disabled:cursor-not-allowed`}
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                      </svg>
                    </button>

                    {/* 데스크탑: 최대 5개 */}
                    {desktopPages.map((p) => (
                      <button
                        key={`d-${p}`}
                        onClick={() => goTo(p)}
                        className={`hidden sm:flex ${p === page ? btnActive : btnIdle}`}
                        style={p === page ? { background: "linear-gradient(135deg, #D97706, #92400E)" } : {}}
                      >
                        {p + 1}
                      </button>
                    ))}

                    {/* 모바일: 최대 3개 */}
                    {mobilePages.map((p) => (
                      <button
                        key={`m-${p}`}
                        onClick={() => goTo(p)}
                        className={`flex sm:hidden ${p === page ? btnActive : btnIdle}`}
                        style={p === page ? { background: "linear-gradient(135deg, #D97706, #92400E)" } : {}}
                      >
                        {p + 1}
                      </button>
                    ))}

                    {/* 다음 */}
                    <button
                      onClick={() => goTo(page + 1)}
                      disabled={!hasNextPage}
                      className={`${btnIdle} disabled:opacity-30 disabled:cursor-not-allowed`}
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  </div>
                );
              })()}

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
