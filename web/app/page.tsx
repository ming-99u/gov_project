"use client";

import { Fragment, useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import ProgramCard from "@/components/ProgramCard";
import CategoryTabs from "@/components/CategoryTabs";
import SearchBar from "@/components/SearchBar";
import AdSlot from "@/components/AdSlot";
import AlertModal from "@/components/AlertModal";
import RegionMap, { GROUP_META, REGIONS, SIGUNGU_MAP } from "@/components/RegionMap";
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
}

export default function HomePage() {
  const { data: session } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const programsRef = useRef<HTMLDivElement>(null);

  // URL에서 초기 상태 읽기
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
  const [offset, setOffset] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [showTip, setShowTip] = useState(true);

  // URL 업데이트 헬퍼 (history 오염 없이 현재 URL만 교체)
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

  const setViewMode = useCallback(
    (v: "map" | "submap" | "list") => {
      setViewModeState(v);
      updateUrl(v, region, sigungu, cat, query, sort);
    },
    [region, sigungu, cat, query, sort, updateUrl]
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
    async (reset = false) => {
      setLoading(true);
      const params = new URLSearchParams({
        cat,
        q: query,
        sort,
        ...(region ? { region } : {}),
        ...(sigungu ? { sigungu } : {}),
        ...(reset ? {} : { offset: offset || "" }),
      });
      const res = await fetch(`/api/programs?${params}`);
      const data = await res.json();
      setPrograms((prev) =>
        reset ? data.records : [...prev, ...data.records]
      );
      setOffset(data.offset || null);
      setLoading(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cat, query, sort, region, sigungu]
  );

  // 목록 모드일 때만 프로그램 로드
  useEffect(() => {
    if (viewMode === "list") {
      load(true);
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

  // 지역(시도) 선택 → 시군구 맵 화면으로 전환
  const handleRegionSelect = (filter: string) => {
    setRegionState(filter);
    setSigunguState("");
    if (filter) {
      setViewModeState("submap");
      updateUrl("submap", filter, "", cat, query, sort);
    }
  };

  // 시군구 선택 → 목록 화면으로 전환
  const handleSigunguSelect = (sg: string) => {
    setSigunguState(sg);
    setViewModeState("list");
    updateUrl("list", region, sg, cat, query, sort);
  };

  // 해당 시도 전체 보기 (시군구 선택 없이)
  const handleShowRegion = () => {
    setSigunguState("");
    setViewModeState("list");
    updateUrl("list", region, "", cat, query, sort);
  };

  // 전체 보기 → 목록 화면으로 전환 (지역 필터 없음)
  const handleShowAll = () => {
    setRegionState("");
    setSigunguState("");
    setViewModeState("list");
    updateUrl("list", "", "", cat, query, sort);
  };

  // 목록 → 지도로 (지역 선택된 경우 submap, 아니면 map)
  const handleBackToMap = () => {
    const newView = region ? "submap" : "map";
    setViewModeState(newView);
    updateUrl(newView, region, sigungu, cat, query, sort);
  };

  // 시군구 맵 → 전국 지도로 (지역 초기화)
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

  const regionCount = region
    ? (stats.byRegion?.[region] ?? programs.length)
    : null;

  const sigunguList = region ? (SIGUNGU_MAP[region] ?? []) : [];

  const selectedRegionMeta = region
    ? GROUP_META[REGIONS.find((r) => r.filter === region)?.group ?? "수도권"]
    : null;

  // ── 시군구 맵 화면 ──
  if (viewMode === "submap" && region && selectedRegionMeta) {
    return (
      <>
        <main className="min-h-screen bg-gradient-to-b from-slate-950 to-slate-800 flex flex-col items-center justify-center px-4 py-12">
          <div className="w-full max-w-4xl mx-auto flex flex-col lg:flex-row items-center gap-10 lg:gap-16">

            {/* 시군구 맵 */}
            <div className="w-full max-w-[300px] lg:max-w-[320px] flex-shrink-0">
              <SigunguMap
                region={region}
                color={selectedRegionMeta.color}
                glow={selectedRegionMeta.glow}
                regionDisplayName={selectedRegionName}
                onSelect={handleSigunguSelect}
                onBack={handleBackToMainMap}
                onShowAll={handleShowRegion}
              />
            </div>

            {/* 오른쪽 안내 패널 */}
            <div className="flex-1 text-center lg:text-left">
              <button
                onClick={handleBackToMainMap}
                className="text-white/40 hover:text-white/80 text-xs transition-colors mb-4 block"
              >
                ← 전체 지도로
              </button>

              <div
                className="inline-block px-3 py-1 rounded-full text-xs font-bold mb-4"
                style={{ backgroundColor: selectedRegionMeta.color, color: "#fff" }}
              >
                {selectedRegionName}
              </div>

              <h2 className="text-2xl font-extrabold text-white mb-2 leading-tight">
                세부 지역을<br />선택하세요
              </h2>
              <p className="text-slate-400 text-sm leading-relaxed mb-6">
                지도에서 시·군·구를 선택하면<br />
                해당 지역의 지원사업만 모아볼 수 있어요
              </p>

              {/* 전체 시도 보기 */}
              <button
                onClick={handleShowRegion}
                className="w-full lg:w-auto px-8 py-3.5 bg-white text-slate-900 font-bold rounded-2xl hover:bg-slate-100 transition-colors text-sm mb-3"
              >
                전체 {selectedRegionName} 보기 →
              </button>

              {/* 시군구 수 안내 */}
              <p className="text-slate-500 text-xs">
                {sigunguList.length}개 시·군·구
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
        <main className="min-h-screen bg-gradient-to-b from-slate-950 to-slate-800 flex flex-col items-center justify-center px-4 py-10">
          <div className="w-full max-w-5xl mx-auto flex flex-col lg:flex-row items-center gap-8 lg:gap-14">

            {/* 지도 — 크게 */}
            <div className="w-full max-w-[380px] lg:max-w-[460px] flex-shrink-0">
              <RegionMap
                selected={region}
                onSelect={handleRegionSelect}
                counts={stats.byRegion ?? {}}
                countsLoading={statsLoading}
              />
            </div>

            {/* 오른쪽 패널 */}
            <div className="flex-1 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 bg-white/10 rounded-full px-3 py-1 mb-5">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                <span className="text-blue-300 text-xs font-semibold tracking-wide">
                  매일 자동 업데이트
                </span>
              </div>

              <h1 className="text-3xl lg:text-4xl font-extrabold text-white mb-3 leading-tight">
                우리 지역<br />
                지원사업 찾기
              </h1>
              <p className="text-slate-400 text-sm leading-relaxed mb-8">
                지도에서 지역을 선택하면<br />
                해당 지역의 지원사업만 모아서 보여드려요
              </p>

              {/* 통계 */}
              <div className="flex items-center gap-6 mb-8 justify-center lg:justify-start">
                <div className="text-center">
                  <div className="text-3xl font-extrabold text-white">
                    {statsLoading ? (
                      <span className="inline-block w-10 h-7 bg-white/10 rounded animate-pulse" />
                    ) : stats.total}
                  </div>
                  <div className="text-slate-400 text-xs mt-1">전체 사업</div>
                </div>
                <div className="w-px h-10 bg-white/10" />
                <div className="text-center">
                  <div className="text-3xl font-extrabold text-white">6</div>
                  <div className="text-slate-400 text-xs mt-1">카테고리</div>
                </div>
              </div>

              {/* 전체 보기 버튼 */}
              <button
                onClick={handleShowAll}
                className="w-full lg:w-auto px-8 py-4 bg-white text-slate-900 font-bold rounded-2xl hover:bg-slate-100 transition-colors text-sm"
              >
                전체 지원사업 보기 →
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
      <main className="min-h-screen bg-[#09090b]">

        {/* 목록 헤더 */}
        <div className="border-b border-white/[0.06] px-4 py-3" style={{ background: "rgba(255,255,255,0.02)" }}>
          <div className="max-w-5xl mx-auto flex items-center gap-3">
            <button
              onClick={handleBackToMap}
              className="flex items-center gap-1.5 text-zinc-500 hover:text-zinc-200 text-xs transition-colors flex-shrink-0"
            >
              ← 지도로
            </button>
            <div className="w-px h-3.5 bg-white/10 flex-shrink-0" />
            <span className="text-zinc-300 font-medium text-sm">
              {region
                ? sigungu
                  ? `📍 ${selectedRegionName} › ${sigungu}`
                  : `📍 ${selectedRegionName}`
                : "전체 지원사업"}
            </span>
          </div>
        </div>

        {/* 프로그램 목록 */}
        <div ref={programsRef} className="max-w-5xl mx-auto px-4 py-6 space-y-4">

          {/* 검색 + 알림 버튼 */}
          <div className="flex gap-2">
            <div className="flex-1">
              <SearchBar value={query} onChange={setQuery} />
            </div>
            <div className="relative flex-shrink-0">
              <button
                onClick={handleAlertClick}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors h-full"
                style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                    d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
                알림 설정
              </button>

              {!session && showTip && (
                <div className="absolute right-0 top-full mt-2 w-56 z-30">
                  <div
                    className="rounded-2xl px-4 py-3 shadow-2xl text-xs leading-relaxed"
                    style={{
                      background: "#1a1a2e",
                      border: "1px solid rgba(59,130,246,0.3)",
                      boxShadow: "0 8px 32px rgba(59,130,246,0.15)",
                    }}
                  >
                    <button
                      onClick={(e) => { e.stopPropagation(); setShowTip(false); }}
                      className="float-right -mr-1 ml-2 text-zinc-600 hover:text-zinc-300 text-base leading-none"
                    >
                      ×
                    </button>
                    <p className="font-semibold text-sm mb-1 text-zinc-100">📬 맞춤 알림 받기</p>
                    <p className="text-zinc-400 leading-5">
                      카테고리·키워드 설정 시<br />
                      이메일·SMS로 바로 알림
                    </p>
                    <button
                      onClick={handleAlertClick}
                      className="mt-3 w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-semibold text-xs transition-colors"
                    >
                      무료로 시작하기 →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 필터 박스 */}
          <div
            className="rounded-2xl px-4 py-3 space-y-3"
            style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)" }}
          >
            <LocationFilter
              region={region}
              sigungu={sigungu}
              onRegionChange={setRegion}
              onSigunguChange={setSigungu}
            />
            <div className="border-t border-white/[0.06]" />
            <CategoryTabs
              active={cat}
              onChange={setCat}
              counts={stats.byCategory}
            />
          </div>

          {/* 정렬 */}
          <div className="flex items-center justify-between">
            <p className="text-xs text-zinc-600">
              {loading ? "검색 중..." : `${programs.length}개의 지원사업`}
            </p>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="text-xs rounded-lg px-3 py-1.5 focus:outline-none text-zinc-400"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}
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
                  className="rounded-2xl h-52 animate-pulse"
                  style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
                />
              ))}
            </div>
          )}

          {/* 더 보기 버튼 */}
          {offset && !loading && (
            <div className="text-center">
              <button
                onClick={() => load()}
                className="px-8 py-2.5 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
                style={{ border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.03)" }}
              >
                더 보기
              </button>
            </div>
          )}

          {/* 결과 없음 */}
          {!loading && programs.length === 0 && (
            <div className="text-center py-20">
              <div className="text-4xl mb-4 opacity-30">{region ? "📍" : "🔍"}</div>
              <p className="text-base font-medium text-zinc-500">
                {region
                  ? sigungu
                    ? `${selectedRegionName} ${sigungu} 지원사업이 아직 없습니다`
                    : `${selectedRegionName} 지원사업이 아직 없습니다`
                  : "검색 결과가 없습니다"}
              </p>
              <p className="text-sm mt-2">
                {region ? (
                  <button onClick={handleBackToMap} className="text-blue-400 hover:text-blue-300 transition-colors">
                    지도로 돌아가기 →
                  </button>
                ) : (
                  <span className="text-zinc-600">다른 키워드로 검색해보세요</span>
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
