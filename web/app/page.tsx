"use client";

import Link from "next/link";
import { Fragment, useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import ProgramCard from "@/components/ProgramCard";
import SearchBar from "@/components/SearchBar";
import CategoryIcon from "@/components/CategoryIcon";
import AdGate from "@/components/AdGate";
import { shouldInsertGridAd } from "@/lib/ad-policy";
import AlertModal from "@/components/AlertModal";
import LatestPanel from "@/components/LatestPanel";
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
        <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] flex items-center justify-center flex-shrink-0">
          <svg className="w-4 h-4 text-[var(--accent-dark)]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
          </svg>
        </div>
        <div>
          <p className="text-sm font-bold text-[var(--text)]" style={{ letterSpacing: "-0.02em" }}>
            내가 받을 수 있는 지원사업 확인하기
          </p>
          <p className="text-xs text-[var(--accent-dark)] mt-0.5" style={{ letterSpacing: "-0.01em" }}>
            소득·가구원 수 입력 → 해당 지원사업 자동 매칭
          </p>
        </div>
      </div>
      <svg className="w-4 h-4 text-[var(--accent)] group-hover:translate-x-0.5 transition-transform duration-200 flex-shrink-0"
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
  /** 마지막으로 보낸 요청 번호 — 응답 순서가 뒤바뀌어도 최신 것만 반영 */
  const reqIdRef = useRef(0);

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
    // 필터를 바꾸면 이전 결과가 남아있지 않도록 즉시 비웁니다 (스켈레톤 노출)
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setPrograms([]);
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
      // 응답이 늦게 도착한 이전 요청이면 버립니다 (경합 방지)
      if (reqId !== reqIdRef.current) return;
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
      if (reqId !== reqIdRef.current) return;
      console.error("프로그램 로드 실패:", e);
      setPrograms([]);
      setHasNextPage(false);
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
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
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`stats ${r.status}`))))
      .then((data) => {
        setStats({
          total: data?.total ?? 0,
          byCategory: data?.byCategory ?? {},
          byRegion: data?.byRegion ?? {},
          byRegionByCategory: data?.byRegionByCategory ?? {},
        });
        setStatsLoading(false);
      })
      .catch((e) => {
        // 통계 실패가 홈 전체를 죽이지 않도록 — 숫자는 "—" 로 유지
        console.error("통계 로드 실패:", e);
        setStats({ total: 0, byCategory: {}, byRegion: {}, byRegionByCategory: {} });
      });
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
    <main className="min-h-screen bg-[var(--bg)] flex flex-col overflow-x-hidden">

      {/* ══════════════════════════════════════════
          HERO — 좌: 메시지·행동 / 우: 방금 올라온 공고
          한 화면 안에서 "무엇을 하는 곳인지"와 "지금 뭐가 있는지"를
          동시에 보여준다. 제목만으로 첫 화면을 채우지 않는다.
         ══════════════════════════════════════════ */}
      <section className="flex-shrink-0 border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto max-w-5xl px-4 pb-6 pt-8 sm:pt-10">
          <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-10">

            {/* ── 좌 ── */}
            <div className="min-w-0">
              <span className="eyebrow animate-fade-in-up">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] opacity-50 motion-safe:animate-ping" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                </span>
                매일 아침 자동 업데이트
              </span>

              <h1 className="display mt-3 text-[var(--text)] animate-fade-in-up animate-delay-100">
                정부지원사업, 놓치지 않게.
              </h1>

              <p className="lead mt-3 animate-fade-in-up animate-delay-200">
                출산·육아·청년·주거·창업 지원사업{" "}
                {statsLoading ? (
                  <span className="skeleton-shimmer inline-block h-[1em] w-12 align-middle" />
                ) : (
                  <span className="figure-inline">{(stats.total ?? 0).toLocaleString()}건</span>
                )}
                을 매일 모아 정리합니다. 조건을 저장해두면 새 공고가 열릴 때 알려드려요.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 animate-fade-in-up animate-delay-300">
                <Link href="/me" className="btn btn-primary h-11 px-5 text-[14px]">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M12 3a9 9 0 100 18 9 9 0 000-18z" />
                  </svg>
                  내가 받을 수 있는 것 찾기
                </Link>
                <p className="text-[12.5px] text-[var(--text-subtle)]">
                  1분이면 됩니다 · 가입 없이도 가능
                </p>
              </div>

              <div className="mt-4">
                <SearchBar value={query} onChange={setQuery} />
              </div>
            </div>

            {/* ── 우 — 데스크탑에서만. 모바일은 아래 목록이 곧 최신순이라 중복 ── */}
            <div className="hidden lg:block">
              <LatestPanel />
            </div>
          </div>

          {/* 카테고리 — 전체 너비를 쓴다 */}
          <div className="scrollbar-hide -mx-4 mt-5 overflow-x-auto px-4 pb-1">
            <div className="segmented" role="group" aria-label="카테고리 필터">
              {ALL_CATEGORIES.map((c) => {
                const isActive = cat === c.name;
                const count =
                  c.name !== "전체" ? (stats.byCategory?.[c.name] ?? 0) : undefined;
                return (
                  <button
                    key={c.name}
                    onClick={() => setCat(c.name)}
                    aria-pressed={isActive}
                    className="segmented-item"
                  >
                    <CategoryIcon name={c.name} className="h-3.5 w-3.5" />
                    {c.name}
                    {count !== undefined && count > 0 && (
                      <span className="seg-count">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 모바일 — 기본 화면이 지도라 목록을 안 보게 된다.
          신규 공고를 여기서 한 번 보여준다. */}
      <div className="mx-auto w-full max-w-5xl px-4 pt-4 lg:hidden">
        <LatestPanel />
      </div>

      {/* ══════════════════════════════════════════
          CONTENT — 필터바 + 지도/카드
         ══════════════════════════════════════════ */}
      <div className="flex-1 flex flex-col max-w-5xl mx-auto w-full px-4 pt-2 pb-5">

        {/* ── 필터 & 정렬 바 ── */}
        <div className="flex flex-col gap-2 mb-3 flex-shrink-0">

          {/* 활성 필터 태그 — 필터가 하나라도 적용됐을 때만 표시 */}
          {(cat !== "전체" || region || query) && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-[var(--text-subtle)] font-medium">적용된 필터:</span>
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
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--surface-subtle)] text-[var(--text-muted)] border border-[var(--border)] transition-all hover:opacity-80"
                >
                  🔍 &ldquo;{query}&rdquo; <span className="opacity-60">×</span>
                </button>
              )}
              <button
                onClick={() => { setCat("전체"); clearRegion(); setQuery(""); }}
                className="text-[11px] text-[var(--text-subtle)] hover:text-[var(--text)] underline underline-offset-2 transition-colors ml-1"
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
                <span className="text-[11px] text-[var(--text-subtle)] font-medium hidden sm:block">지역</span>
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
              <div className="flex items-center gap-1">
                <span className="text-[11px] text-[var(--text-subtle)] hidden sm:block">정렬</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  aria-label="정렬 기준"
                  className="chip cursor-pointer pr-2 font-medium"
                >
                  <option value="latest">최신순</option>
                  <option value="name">이름순</option>
                </select>
              </div>

              {/* 알림 버튼 */}
              <div className="relative">
                <button
                  onClick={handleAlertClick}
                  className="chip font-semibold"
                >
                  <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                      d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                  </svg>
                  알림
                </button>

                {!session && showTip && (
                  <div className="absolute right-0 top-full mt-2 w-56 z-30">
                    <div className="card rounded-[var(--r-lg)] border border-[var(--border)] px-4 py-3 text-xs" style={{ boxShadow: "var(--shadow-lg)" }}>
                      <button
                        onClick={(e) => { e.stopPropagation(); setShowTip(false); }}
                        aria-label="닫기"
                        className="float-right -mr-1 ml-2 text-[var(--text-subtle)] hover:text-[var(--text)] text-base leading-none"
                      >×</button>
                      <p className="mb-1 text-sm font-bold text-[var(--text)]">맞춤 알림 받기</p>
                      <p className="leading-5 text-[var(--text-muted)]">
                        카테고리·키워드 설정 시<br />이메일·SMS로 바로 알림
                      </p>
                      <button
                        onClick={handleAlertClick}
                        className="btn btn-primary mt-3 h-8 w-full text-xs"
                      >
                        무료로 시작하기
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
            <p className="text-[12.5px] font-medium text-[var(--text-subtle)]">
              지역을 선택하면 해당 지역 지원사업만 모아 보여드립니다
            </p>

            {/* 지도 카드 */}
            <div
              className="card w-full max-w-[400px] overflow-hidden rounded-[var(--r-xl)]"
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
                    <AdGate surface="side" slot="sidebar-sticky" />
                  </div>
                </div>
              </div>
            )}

            {/* 광고 사이드바 — 지역 미선택 카드뷰 (데스크탑) */}
            {!region && (
              <div className="hidden lg:block w-52 flex-shrink-0">
                <div className="sidebar-sticky">
                  <AdGate surface="side" slot="sidebar-sticky" />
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
                    className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)] font-medium transition-colors"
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
                  <span className="text-[var(--text-subtle)] text-xs">|</span>
                  <span
                    className="px-2.5 py-1 rounded-full text-xs font-bold text-white"
                    style={{ backgroundColor: selectedRegionMeta.color }}
                  >
                    {selectedRegionName}
                  </span>
                  {sigungu && (
                    <>
                      <svg
                        className="w-3 h-3 text-[var(--text-subtle)]"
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
                      <span className="px-2 py-1 rounded-full text-xs font-semibold bg-[var(--surface-subtle)] text-[var(--text)]">
                        {sigungu}
                      </span>
                    </>
                  )}
                  <button
                    onClick={clearRegion}
                    className="ml-auto text-xs text-[var(--text-subtle)] hover:text-[var(--text)] transition-colors"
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
                    className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)] font-medium transition-colors"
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

              {/* 섹션 헤더 — 지금 무엇을 보고 있는지 한 줄로 */}
              <div className="section-head">
                <h2>
                  {[region, sigungu].filter(Boolean).join(" ") || (cat === "전체" ? "전체 지원사업" : "")}
                  {region && cat !== "전체" && (
                    <span className="text-[var(--text-subtle)]"> · </span>
                  )}
                  {cat !== "전체" && cat}
                </h2>
                <span className="shrink-0 text-[12px] tabular-nums text-[var(--text-subtle)]">
                  {loading
                    ? "불러오는 중"
                    : programs.length > 0
                      ? `${programs.length}건${hasNextPage ? " +" : ""}`
                      : ""}
                </span>
              </div>

              {/* 자격 진단 배너 — 카드 목록 상단 */}
              <div className="mb-4">
                <CalcBanner />
              </div>

              {/* 카드 그리드 */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {programs.map((p, i) => (
                  <Fragment key={p.id}>
                    <ProgramCard data={p} />
                    {/* 첫 화면은 비워두고, 이후 모바일 6장·데스크탑 12장마다 */}
                    {shouldInsertGridAd(i, true) && (i + 1) % 12 !== 0 && (
                      <div className="block sm:hidden">
                        <AdGate surface="grid" slot="grid" />
                      </div>
                    )}
                    {shouldInsertGridAd(i, false) && (
                      <div className="hidden sm:block sm:col-span-2 lg:col-span-3">
                        <AdGate surface="grid" slot="grid" />
                      </div>
                    )}
                  </Fragment>
                ))}
              </div>

              {/* 로딩 스켈레톤 */}
              {loading && programs.length === 0 && (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="overflow-hidden rounded-[var(--r-lg)] border border-[var(--border)] bg-[var(--surface)]"
                      style={{ height: "196px" }}
                    >
                      <div className="skeleton-shimmer h-[3px] w-full rounded-none" />
                      <div className="space-y-3 p-4">
                        <div className="flex justify-between">
                          <div className="skeleton-shimmer h-4 w-14" />
                          <div className="skeleton-shimmer h-4 w-10 rounded-full" />
                        </div>
                        <div className="skeleton-shimmer h-4 w-4/5" />
                        <div className="skeleton-shimmer h-4 w-2/5" />
                        <div className="skeleton-shimmer h-3 w-full" />
                        <div className="skeleton-shimmer h-3 w-3/5" />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* 결과 없음 */}
              {!loading && programs.length === 0 && (
                <div className="text-center py-20">
                  <div className="w-16 h-16 rounded-2xl bg-[var(--surface-subtle)] flex items-center justify-center mx-auto mb-5">
                    <svg
                      className="w-7 h-7 text-[var(--text-subtle)]"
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
                    className="text-base font-bold text-[var(--text-muted)]"
                    style={{ letterSpacing: "-0.02em" }}
                  >
                    {region
                      ? sigungu
                        ? `${selectedRegionName} ${sigungu} 지원사업이 아직 없습니다`
                        : `${selectedRegionName} 지원사업이 아직 없습니다`
                      : "검색 결과가 없습니다"}
                  </p>
                  <p className="text-sm text-[var(--text-subtle)] mt-2">
                    다른 키워드나 지역으로 검색해보세요
                  </p>
                  {region && (
                    <button
                      onClick={clearRegion}
                      className="mt-4 text-sm text-[var(--accent-dark)] hover:text-[var(--accent-dark)] font-medium transition-colors"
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
                const btnIdle = `${btnBase} bg-white border border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--surface-subtle)]`;
                const btnActive = `${btnBase} text-white border border-[var(--accent)]`;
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
