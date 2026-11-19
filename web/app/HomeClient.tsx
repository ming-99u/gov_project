"use client";

import Link from "next/link";
import { useEffect, useRef, useState, Fragment } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import ProgramCard from "@/components/ProgramCard";
import RegionMap, { REGIONS, SIGUNGU_MAP } from "@/components/RegionMap";
import CategoryIcon from "@/components/CategoryIcon";
import { ALL_CATEGORIES, categoryLabel } from "@/lib/constants";
import { normalizeSido } from "@/lib/regions";
import AdGate from "@/components/AdGate";
import { CATEGORY_PAGES } from "@/lib/site";
import { homeFilterKey, HOME_PAGE_SIZE } from "@/lib/home-filter";
import type { ProgramStats } from "@/lib/stats";

type Program = React.ComponentProps<typeof ProgramCard>["data"];
const CALCS = [
  {title: "복지 자격 진단", desc: "가구원 수로 알아보는 복지 기준", href: "welfare", icon: "≋"},
  {title: "실업급여 계산", desc: "예상 금액과 수급 기간 알아보기", href: "unemployment", icon: "₩"},
  {title: "육아휴직 급여", desc: "휴직 전, 월별 예상 급여 확인", href: "parental-leave", icon: "♡"},
];

/** 서버에서 미리 그린 첫 목록 — key 가 지금 조건과 같으면 다시 불러오지 않는다 */
export interface HomeInitial {
  key: string;
  records: Program[];
  next?: string;
  stats: ProgramStats | null;
  /** 최근 7일 새 지원·7일 안 마감 건수 — 첫 화면 오른쪽 "이번 주" 칸 */
  week?: { fresh: number; closing: number } | null;
}

const CALC_HINTS = [["실업급여", "unemployment"], ["구직급여", "unemployment"], ["퇴직금", "severance"], ["육아휴직", "parental-leave"], ["건강보험", "health-insurance"], ["청약", "apartment"], ["중위소득", "welfare"]] as const;

export default function HomeClient({ initial }: { initial?: HomeInitial }) {
  const { status } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const qs = params.toString();
  const [defaultRegion, setDefaultRegion] = useState({region: "", district: ""});
  const [ready, setReady] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [records, setRecords] = useState<Program[]>(initial?.records ?? []);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [next, setNext] = useState<string | undefined>(initial?.next);
  const initialUsed = useRef(!initial);
  const [search, setSearch] = useState(params.get("q") || "");
  // 검색창 모드 — 기본은 키워드 검색, AI 모드면 보낼 때 AI 상담 화면으로 넘어간다
  const [searchMode, setSearchMode] = useState<"search" | "ai">("search");
  const [aiQuestion, setAiQuestion] = useState("");
  const [stats, setStats] = useState<ProgramStats | null>(initial?.stats ?? null);
  // 검색을 실행하면 결과 영역으로 내려간다 (주소만 바뀌고 첫 화면 그대로라 "검색이 안 된 것처럼" 보이던 문제)
  const scrollToResults = useRef(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const explicitRegion = params.has("region") || params.get("all") === "1";
  const region = explicitRegion ? normalizeSido(params.get("region") || "") || "" : defaultRegion.region;
  const district = explicitRegion ? params.get("sigungu") || "" : defaultRegion.district;
  const category = params.get("cat") || "전체";
  const query = params.get("q") || "";
  const sort = params.get("sort") || "latest";
  const offset = String(Math.max(0, parseInt(params.get("offset") || "0", 10) || 0));

  useEffect(() => { setSearch(query); }, [query]);
  // 지도·지역 선택에 보여줄 지역별 지원사업 수 — 서버가 미리 준 값이 없을 때만 불러온다 (5분 캐시)
  useEffect(() => {
    if (stats) return;
    fetch("/api/stats").then(r => r.ok ? r.json() : null).then(d => { if (d && !d.error) setStats(d); }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 한 번만
  }, []);
  const regionCounts = stats ? (category === "전체" ? stats.byRegion : stats.byRegionByCategory[category] || {}) : undefined;
  const categoryTotal = stats ? (category === "전체" ? stats.total : stats.byCategory[category] || 0) : 0;
  const nationwideCount = regionCounts ? Math.max(0, categoryTotal - Object.values(regionCounts).reduce((a, b) => a + b, 0)) : 0;
  useEffect(() => {
    if (status === "loading") return;
    let cancelled = false;
    setReady(false);
    (async () => {
      let saved = {region: "", district: ""};
      try {
        if (status === "authenticated") {
          const res = await fetch("/api/profile");
          if (!res.ok) throw new Error("profile");
          const { profile } = await res.json();
          saved = {region: normalizeSido(profile?.region || "") || "", district: profile?.district || ""};
        } else {
          const local = JSON.parse(localStorage.getItem("bokji.browse.region") || "null");
          if (local) saved = {region: normalizeSido(local.region || "") || "", district: local.district || ""};
        }
      } catch { /* Browsing remains available when saved preferences cannot load. */ }
      if (!cancelled) { setDefaultRegion(saved); setReady(true); if (saved.region) setMapOpen(false); }
    })();
    return () => { cancelled = true; };
  }, [status]);

  useEffect(() => {
    // 저장된 지역을 읽는 동안에는 서버가 그린 첫 목록을 그대로 보여준다
    if (!ready && !explicitRegion) return;
    const filter = homeFilterKey({category, query, sort, region, district, offset});
    if (!initialUsed.current) {
      initialUsed.current = true;
      if (initial && filter === initial.key) return;   // 서버 목록과 같은 조건 → 다시 불러오지 않음
    }
    const controller = new AbortController();
    setLoading(true); setError(""); setRecords([]); setNext(undefined);
    fetch(`/api/programs?${filter}`, {signal: controller.signal})
      .then(async res => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "load");
        return data;
      })
      .then(data => {
        setRecords(data.records || []); setNext(data.offset);
        if (scrollToResults.current) { scrollToResults.current = false; requestAnimationFrame(() => resultsRef.current?.scrollIntoView({behavior: "smooth", block: "start"})); }
      })
      .catch(err => { if (err.name !== "AbortError") setError(err.message || "지원 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- initial 은 처음 한 번만 쓴다
  }, [ready, explicitRegion, region, district, category, query, sort, offset, retry]);

  function update(values: Record<string, string>, opts?: {scroll?: boolean}) {
    if (opts?.scroll) scrollToResults.current = true;
    const p = new URLSearchParams(qs);
    p.delete("offset");
    Object.entries(values).forEach(([k,v]) => v ? p.set(k,v) : p.delete(k));
    router.push(`/?${p.toString()}`, {scroll: false});
  }
  function selectRegion(value: string, sg = "") {
    update({region: value, sigungu: sg, all: "1"});
    if (status === "unauthenticated") {
      try { localStorage.setItem("bokji.browse.region", JSON.stringify({region: value, district: sg})); } catch { /* optional */ }
    }
    setMapOpen(false);
  }

  /** AI 모드 검색 → AI 상담 화면으로 넘어가 그 질문을 바로 보낸다 */
  function askAi(text: string) {
    const q = text.trim().slice(0, 500);
    if (q) router.push(`/ask?q=${encodeURIComponent(q)}`);
  }

  // 글은 없어도 계산기는 있는 검색어 (실업급여·퇴직금…) — 빈 결과에서 계산기로 이어 준다
  const calcHint = query ? CALC_HINTS.find(([word]) => query.includes(word)) : undefined;
  return <div className="home-shell">
    <section className="home-hero">
      <div className="hero-copy">
        <h1>몰라서 놓치는 혜택,<br />이제 없도록.</h1>
        <p>{stats ? <>지금 신청할 수 있는 정부·지자체 지원 <strong>{stats.total}건</strong>을 한곳에 모았어요.</> : "흩어져 있던 정부·지자체 지원을 한곳에 모았어요."}</p>
        <div className="search-mode" role="group" aria-label="검색 방식">
          <button type="button" aria-pressed={searchMode === "search"} className={searchMode === "search" ? "on" : ""} onClick={() => setSearchMode("search")}>검색</button>
          <button type="button" aria-pressed={searchMode === "ai"} className={searchMode === "ai" ? "on" : ""} onClick={() => setSearchMode("ai")}>✦ AI에게 물어보기 <small className="tab-badge">회원</small></button>
        </div>
        {searchMode === "search" ? <>
          <form className="hero-search" onSubmit={e => {
            e.preventDefault();
            const q = search.trim();
            if (q === query) { resultsRef.current?.scrollIntoView({behavior: "smooth", block: "start"}); return; } // 주소가 안 바뀌면 바로 내려간다
            update({q}, {scroll: true});
          }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
            <input aria-label="지원사업 검색" value={search} onChange={e => setSearch(e.target.value)} placeholder="사업명·지역·분야로 검색" />
            <button type="submit">검색</button>
          </form>
          {query && !loading && !error && (
            <p className="search-result-hint" aria-live="polite">
              ‘{query}’ 검색 결과 <strong>{records.length}{next ? "+" : ""}건</strong>
              {records.length > 0
                ? <button type="button" onClick={() => resultsRef.current?.scrollIntoView({behavior: "smooth", block: "start"})}>결과 보기 ↓</button>
                : <button type="button" onClick={() => update({q: ""})}>검색어 지우기</button>}
            </p>
          )}
        </> : <>
          {status === "unauthenticated" && (
            <p className="search-result-hint" role="note">AI 답변은 회원만 쓸 수 있어요 (하루 20회). 질문을 보내면 로그인 뒤 이어서 답해 드려요. <Link href="/auth/login?callbackUrl=/">로그인</Link></p>
          )}
          <form className="hero-search is-ai" onSubmit={e => {e.preventDefault(); askAi(aiQuestion);}}>
            <span className="ai-spark" aria-hidden="true">✦</span>
            <input aria-label="AI에게 질문" value={aiQuestion} onChange={e => setAiQuestion(e.target.value)} maxLength={500} placeholder="예) 임신했는데 받을 수 있는 지원 있어요?" autoFocus={status === "authenticated"} />
            <button type="submit" disabled={!aiQuestion.trim()}>물어보기</button>
          </form>
          <div className="search-suggestions"><span>이렇게 물어보세요</span>{["월급이 밀렸는데 도움받을 곳 있어?", "예비창업자 지원금 뭐 있어?"].map(q => <button key={q} onClick={() => askAi(q)}>{q} ↗</button>)}<em>회원 전용 · 하루 20회</em></div>
        </>}
      </div>
      {/* 그림 대신 실제 숫자 — 올 때마다 달라지는 칸 */}
      <aside className="hero-week" aria-label="이번 주 소식">
        <h2>이번 주</h2>
        {initial?.week ? (
          <dl>
            <div><dt>새로 올라온 지원</dt><dd>{initial.week.fresh}건</dd></div>
            <div><dt>7일 안에 마감</dt><dd className={initial.week.closing ? "is-soon" : undefined}>{initial.week.closing}건</dd></div>
          </dl>
        ) : <p>새로 올라온 지원과 마감이 가까운 지원을 모아 봤어요.</p>}
        <Link href="/latest" className="week-link"><span>이번 주 목록 </span>보기</Link>
        <Link href="/me" className="week-me">내 조건에 맞는 것만 보기</Link>
      </aside>
    </section>

    <section className="quick-categories" aria-label="생활 상황별 지원">
      {CATEGORY_PAGES.map((c,i) => { const n = stats ? (stats.byCategory[c.category] ?? 0) : null; return <Link key={c.slug} href={`/category/${c.slug}`} className={n === 0 ? "is-empty" : undefined} aria-label={n !== null ? `${c.label} 지원사업 ${n}건` : `${c.label} 지원사업`}>
        <span className={`category-tile tile-${i}`}><CategoryIcon name={c.category} className="h-6 w-6" /></span><span>{c.label}{n !== null && <small className="category-count">{n}</small>}</span>
      </Link>; })}
    </section>

    <section className="explore-section" id="explore">
      <div className="section-heading"><div><h2>어떤 지원을 찾으세요?</h2></div></div>
      <div className="explore-grid">
        <aside className="region-panel">
          <div className="region-panel-heading"><h3>지역으로 찾기</h3><button onClick={() => selectRegion("")}>전국 보기</button></div>
          <p>지도를 눌러 우리 지역 혜택을 살펴보세요.</p>
          <div className="region-selects"><select aria-label="시도 선택" value={region} onChange={e => selectRegion(e.target.value)}><option value="">전국 모든 지역</option>{REGIONS.map(r => <option value={r.filter} key={r.filter}>{r.name}{regionCounts ? ` (${regionCounts[r.filter] ?? 0})` : ""}</option>)}</select>
          {region && <select aria-label="시군구 선택" value={district} onChange={e => selectRegion(region,e.target.value)}><option value="">시·군·구 전체</option>{(SIGUNGU_MAP[region] || []).map(s => <option key={s}>{s}</option>)}</select>}</div>
          <button className="mobile-map-toggle" aria-expanded={mapOpen} aria-controls="region-map-panel" onClick={() => setMapOpen(!mapOpen)}>{mapOpen ? "지도 접기 −" : "지도에서 고르기 +"}</button>
          <div id="region-map-panel" className={`map-container ${mapOpen ? "map-open" : ""}`}><RegionMap selected={region} onSelect={selectRegion} counts={regionCounts} countsLoading={!stats}/></div>
          <div className="region-note"><span>⌖</span><div><strong>{region ? `${region} ${district}` : "어디에 살든, 놓치지 않게"}</strong><p>{region ? "전국 공통 지원도 함께 보여드려요." : "지역을 선택하면 공통 지원도 함께 찾아요."}{regionCounts && nationwideCount > 0 && <> 지도 숫자는 그 지역 전용 지원이고, 전국 공통 지원 {nationwideCount}건은 어느 지역에서나 함께 보여요.</>}</p></div></div>
          <Link href="/me" className="save-region-link">내 지역·조건 설정 <span>→</span></Link>
        </aside>
        <div className="results-panel">
          <div className="result-tabs" aria-label="지원 분야">{ALL_CATEGORIES.map(c => <button key={c.name} aria-pressed={category === c.name} className={category === c.name ? "active" : ""} onClick={() => update({cat: c.name === "전체" ? "" : c.name})}>{categoryLabel(c.name)}</button>)}</div>
          <div ref={resultsRef} className="results-toolbar" style={{scrollMarginTop: 80}}><div><strong>{region ? `${region} ${district}` : "전국"}</strong><span>{query ? `‘${query}’ 검색 결과` : `지원사업${!region && stats ? ` ${categoryTotal}건` : ""}`}</span>{region && !query && <small>{regionCounts && !district ? `지역 전용 ${regionCounts[region] ?? 0}건 먼저, 전국 공통 ${nationwideCount}건 포함` : "지역 전용 먼저, 전국 공통 포함"}</small>}</div><select aria-label="정렬 방식" value={sort} onChange={e => update({sort: e.target.value})}><option value="latest">최신 등록순</option><option value="deadline">마감 임박순</option><option value="name">이름순</option></select></div>
          <div aria-live="polite" aria-busy={loading}>
            {loading ? <div className="program-grid">{Array.from({length: 4},(_,i) => <div className="program-skeleton" key={i}><i/><i/><i/><i/></div>)}</div> : error ? <div className="result-empty"><span>↻</span><h3>잠시 연결이 어려워요</h3><p>{error}</p><button className="btn btn-secondary" onClick={() => setRetry(v => v+1)}>다시 불러오기</button></div> : records.length ? <div className="program-grid">{records.map((r, i) => <Fragment key={r.id}><ProgramCard data={r}/>{i === 3 && records.length > 4 && <div className="col-span-full"><AdGate surface="grid" slot="list-feed" className="ad-banner-wrap"/></div>}</Fragment>)}</div> : <div className="result-empty"><span>⌕</span><h3>조건에 맞는 지원이 아직 없어요</h3><p>{query ? `‘${query}’ 관련 글은 아직 없어요. 정부24 에서 바로 찾아볼 수 있어요.` : "검색어를 바꾸거나 지역과 분야를 넓혀보세요."}</p><div className="flex flex-wrap justify-center gap-2">{query && <a className="btn btn-primary" href={`https://www.gov.kr/search?srhQuery=${encodeURIComponent(query)}`} target="_blank" rel="noopener noreferrer">정부24 에서 ‘{query.slice(0, 12)}’ 찾기 ↗</a>}{calcHint && <Link className="btn btn-secondary" href={`/calculator/${calcHint[1]}`}>{calcHint[0]} 계산기로 금액 보기</Link>} <button className="btn btn-secondary" onClick={() => update({region: "", sigungu: "", all: "1", cat: "", q: ""})}>전체 지원 보기</button></div></div>}
          </div>
          {!loading && !error && (offset !== "0" || next) && <div className="results-pagination"><button disabled={offset === "0"} onClick={() => update({offset: String(Math.max(0, Number(offset)-HOME_PAGE_SIZE))})}>← 이전</button><span>{Math.floor(Number(offset || 0)/HOME_PAGE_SIZE)+1} 페이지</span><button disabled={!next} onClick={() => update({offset: next || ""})}>다음 →</button></div>}
          {/* 결과가 확정되고 한 페이지가 찼을 때만 인피드 광고. 0건 화면이어도 히어로·계산기·지역 패널이 콘텐츠라
              페이지 전체 광고(푸터·레일)는 거두지 않는다 — 로딩 중 억제를 풀었다 걸었다 하면 광고를 요청했다 버리게 된다 */}

        </div>
      </div>
    </section>

    {/* 상황으로 찾기 — 가이드·비교는 상세 페이지 하단에만 있던 진입점이라 첫 화면에도 둔다 */}
    <section className="home-pathways">
      <div className="section-heading"><div><h2>상황으로 찾아보세요</h2></div><Link href="/guide">가이드 전체 보기 →</Link></div>
      <div className="pathway-links">
        <Link href="/guide"><span className="pathway-symbol">☑</span><div><h3>상황별 지원 가이드</h3><p>신혼·퇴사·전세·청년·육아 — 준비서류와 신청 순서를 체크리스트로 정리했어요.</p></div><span>↗</span></Link>
        <Link href="/compare"><span className="pathway-symbol">⇄</span><div><h3>제도 비교</h3><p>버팀목 vs 신생아 특례처럼 헷갈리는 제도를 조건·금액·중복 수혜로 비교했어요.</p></div><span>↗</span></Link>
      </div>
    </section>
    <section className="home-calculators"><div className="section-heading"><div><h2>신청 전, 미리 계산해 보세요</h2></div><Link href="/calculator">계산기 전체 보기 →</Link></div><div className="calculator-links">{CALCS.map(c => <Link href={`/calculator/${c.href}`} key={c.href}><span className="calc-symbol">{c.icon}</span><div><h3>{c.title}</h3><p>{c.desc}</p></div><span>↗</span></Link>)}</div></section>
    <section className="home-alert"><div><h2>필요한 지원 소식만 받아보세요.</h2><p>내 지역과 관심 조건을 저장하고, 새로운 지원을 확인하세요.</p></div><div className="flex flex-wrap gap-2"><Link href="/latest" className="btn btn-secondary">이번 주 새 지원·마감 임박 <span>→</span></Link><Link href="/me" className="btn btn-primary">내 조건·알림 설정 <span>→</span></Link></div></section>
  </div>;
}
