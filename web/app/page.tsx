"use client";

import { Fragment, useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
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
  const programsRef = useRef<HTMLDivElement>(null);

  const [viewMode, setViewMode] = useState<"map" | "submap" | "list">("map");
  const [programs, setPrograms] = useState<Program[]>([]);
  const [stats, setStats] = useState<Stats>({ total: 0, byCategory: {} });
  const [statsLoading, setStatsLoading] = useState(true);
  const [cat, setCat] = useState("전체");
  const [region, setRegion] = useState("");
  const [sigungu, setSigungu] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("latest");
  const [offset, setOffset] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [showTip, setShowTip] = useState(true);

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
    setRegion(filter);
    setSigungu("");
    if (filter) {
      setViewMode("submap");
    }
  };

  // 시군구 선택 → 목록 화면으로 전환
  const handleSigunguSelect = (sg: string) => {
    setSigungu(sg);
    setViewMode("list");
  };

  // 해당 시도 전체 보기 (시군구 선택 없이)
  const handleShowRegion = () => {
    setSigungu("");
    setViewMode("list");
  };

  // 전체 보기 → 목록 화면으로 전환 (지역 필터 없음)
  const handleShowAll = () => {
    setRegion("");
    setSigungu("");
    setViewMode("list");
  };

  // 목록 → 지도로 (지역 선택된 경우 submap, 아니면 map)
  const handleBackToMap = () => {
    setViewMode(region ? "submap" : "map");
  };

  // 시군구 맵 → 전국 지도로 (지역 초기화)
  const handleBackToMainMap = () => {
    setRegion("");
    setSigungu("");
    setViewMode("map");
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
        <main className="min-h-screen bg-gradient-to-b from-slate-950 to-slate-800 flex flex-col items-center justify-center px-4 py-12">
          <div className="w-full max-w-4xl mx-auto flex flex-col lg:flex-row items-center gap-10 lg:gap-16">

            {/* 지도 */}
            <div className="w-full max-w-[300px] lg:max-w-[320px] flex-shrink-0">
              <RegionMap
                selected={region}
                onSelect={handleRegionSelect}
                counts={stats.byRegion ?? {}}
                countsLoading={statsLoading}
              />
            </div>

            {/* 오른쪽 소개 패널 */}
            <div className="flex-1 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 bg-white/10 rounded-full px-3 py-1 mb-5">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
                <span className="text-blue-300 text-xs font-semibold tracking-wide">
                  매일 자동 업데이트
                </span>
              </div>

              <h1 className="text-3xl font-extrabold text-white mb-3 leading-tight">
                우리 지역<br />
                지원사업 찾기
              </h1>
              <p className="text-slate-400 text-sm leading-relaxed mb-6">
                지도에서 지역을 선택하면<br />
                해당 지역의 지원사업만 모아서 보여드려요
              </p>

              {/* 지역 그룹 범례 */}
              <div className="grid grid-cols-3 gap-2 mb-6">
                {Object.entries(GROUP_META).map(([group, meta]) => (
                  <div
                    key={group}
                    className="flex items-center gap-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl px-2.5 py-2 transition-colors"
                  >
                    <div
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="text-[11px] text-white/60 font-medium">
                      {group}
                    </span>
                  </div>
                ))}
              </div>

              {/* 통계 */}
              <div className="flex items-center gap-5 mb-8 justify-center lg:justify-start">
                <div className="text-center">
                  <div className="text-2xl font-extrabold text-white">
                    {stats.total}
                  </div>
                  <div className="text-slate-400 text-xs mt-0.5">전체 사업</div>
                </div>
                <div className="w-px h-8 bg-white/10" />
                <div className="text-center">
                  <div className="text-2xl font-extrabold text-white">17</div>
                  <div className="text-slate-400 text-xs mt-0.5">개 지역</div>
                </div>
                <div className="w-px h-8 bg-white/10" />
                <div className="text-center">
                  <div className="text-2xl font-extrabold text-white">6</div>
                  <div className="text-slate-400 text-xs mt-0.5">카테고리</div>
                </div>
              </div>

              {/* 전체 보기 버튼 */}
              <button
                onClick={handleShowAll}
                className="w-full lg:w-auto px-8 py-3.5 bg-white text-slate-900 font-bold rounded-2xl hover:bg-slate-100 transition-colors text-sm"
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
      <main className="min-h-screen bg-gray-50">

        {/* 목록 헤더 */}
        <div className="bg-gradient-to-r from-slate-900 to-slate-800 px-4 py-4">
          <div className="max-w-4xl mx-auto flex items-center gap-3">
            <button
              onClick={handleBackToMap}
              className="flex items-center gap-1.5 text-white/70 hover:text-white text-sm transition-colors flex-shrink-0"
            >
              ← 지도로
            </button>
            <div className="w-px h-4 bg-white/20 flex-shrink-0" />
            <span className="text-white font-semibold text-sm">
              {region
                ? sigungu
                  ? `📍 ${selectedRegionName} › ${sigungu}`
                  : `📍 ${selectedRegionName}`
                : "전체 지원사업"}
            </span>
          </div>
        </div>

        {/* 프로그램 목록 */}
        <div ref={programsRef} className="max-w-4xl mx-auto px-4 py-6 space-y-4">

          {/* 검색 + 알림 버튼 */}
          <div className="flex gap-3">
            <div className="flex-1">
              <SearchBar value={query} onChange={setQuery} />
            </div>
            <div className="relative flex-shrink-0">
              <button
                onClick={handleAlertClick}
                className="flex items-center gap-2 px-4 py-3 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors h-full"
              >
                🔔 알림 설정
              </button>

              {!session && showTip && (
                <div className="absolute left-full top-0 ml-3 w-56 z-30">
                  <div className="absolute -left-1.5 top-4 w-3 h-3 bg-blue-500 rotate-45 rounded-sm" />
                  <div className="bg-blue-500 text-white rounded-2xl rounded-tr-sm px-4 py-3 shadow-xl text-xs leading-relaxed">
                    <button
                      onClick={(e) => { e.stopPropagation(); setShowTip(false); }}
                      className="float-right -mr-1 ml-2 opacity-60 hover:opacity-100 text-lg leading-none"
                    >
                      ×
                    </button>
                    <p className="font-semibold text-sm mb-1">📬 맞춤 알림 받기</p>
                    <p className="opacity-90 leading-5">
                      관심 카테고리·키워드를 설정하면<br />
                      새 지원사업 등록 시 이메일·SMS로<br />
                      바로 알려드려요!
                    </p>
                    <button
                      onClick={handleAlertClick}
                      className="mt-3 w-full py-2 bg-white text-blue-600 rounded-xl font-bold text-xs hover:bg-blue-50 transition-colors"
                    >
                      무료로 시작하기 →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 필터 박스 */}
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm px-4 py-3 space-y-3">
            <LocationFilter
              region={region}
              sigungu={sigungu}
              onRegionChange={setRegion}
              onSigunguChange={setSigungu}
            />
            <div className="border-t border-gray-100" />
            <CategoryTabs
              active={cat}
              onChange={setCat}
              counts={stats.byCategory}
            />
          </div>

          {/* 정렬 */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-500">
              {loading ? "검색 중..." : `${programs.length}개의 지원사업`}
            </p>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white focus:outline-none"
            >
              <option value="latest">최신순</option>
              <option value="name">이름순</option>
            </select>
          </div>

          {/* 카드 그리드 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-white rounded-2xl h-64 animate-pulse border border-gray-100"
                />
              ))}
            </div>
          )}

          {/* 더 보기 버튼 */}
          {offset && !loading && (
            <div className="text-center">
              <button
                onClick={() => load()}
                className="px-8 py-3 bg-white border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                더 보기
              </button>
            </div>
          )}

          {/* 결과 없음 */}
          {!loading && programs.length === 0 && (
            <div className="text-center py-16 text-gray-400">
              <div className="text-4xl mb-4">
                {region ? "📍" : "🔍"}
              </div>
              <p className="text-lg font-medium">
                {region
                  ? sigungu
                    ? `${selectedRegionName} ${sigungu} 지원사업이 아직 없습니다`
                    : `${selectedRegionName} 지원사업이 아직 없습니다`
                  : "검색 결과가 없습니다"}
              </p>
              <p className="text-sm mt-1">
                {region ? (
                  <button
                    onClick={handleBackToMap}
                    className="text-blue-500 hover:underline"
                  >
                    지도로 돌아가기 →
                  </button>
                ) : (
                  "다른 키워드로 검색해보세요"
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
