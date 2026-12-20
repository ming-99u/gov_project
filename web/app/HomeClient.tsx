"use client";

import { Heading } from "@astryxdesign/core/Heading";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TabList, Tab } from "@astryxdesign/core/TabList";
import { Button } from "@astryxdesign/core/Button";
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import Link from "next/link";
import { useEffect, useRef, useState, Fragment } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useUrlParams } from "./useUrlParams";
import ProgramCard from "@/components/ProgramCard";
import RegionMap, { REGIONS, SIGUNGU_MAP } from "@/components/RegionMap";
import CategoryIcon from "@/components/CategoryIcon";
import { ALL_CATEGORIES, categoryLabel } from "@/lib/constants";
import { normalizeSido } from "@/lib/regions";
import AdGate from "@/components/AdGate";
import { showsListAdAfter } from "@/lib/ad-policy";
import { CATEGORY_PAGES } from "@/lib/site";
import { homeFilterKey, HOME_PAGE_SIZE } from "@/lib/home-filter";
import { nextYearInfo } from "@/lib/next-year";
import { scrollToElementTop } from "@/lib/scroll";
import type { ProgramStats } from "@/lib/stats";

type Program = React.ComponentProps<typeof ProgramCard>["data"];
// 1월 대목용 — '2027 ○○ 계산기'를 찾는 사람이 많은 계산기를 앞에 둔다 (2026-12-20).
// 3월쯤 예전 묶음(복지 자격 진단·실업급여·육아휴직 급여)으로 되돌린다.
const CALCS = [
  {title: "2027 실업급여 계산", desc: "최저임금 10,700원 기준 하루 금액·수급 기간", href: "unemployment", icon: "₩"},
  {title: "2027 연봉 실수령액", desc: "4대 보험·소득세 빼고 매달 받는 월급", href: "salary", icon: "%"},
  {title: "연말정산 환급 예상", desc: "카드·연금저축·월세로 13월의 월급 어림", href: "year-end-tax", icon: "↺"},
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

const CALC_HINTS = [["실업급여", "unemployment"], ["구직급여", "unemployment"], ["연봉", "salary"], ["실수령", "salary"], ["연말정산", "year-end-tax"], ["주휴수당", "weekly-holiday-pay"], ["최저시급", "weekly-holiday-pay"], ["퇴직금", "severance"], ["육아휴직", "parental-leave"], ["건강보험", "health-insurance"], ["청약", "apartment"], ["중위소득", "welfare"]] as const;

export default function HomeClient({ initial }: { initial?: HomeInitial }) {
  const { status } = useSession();
  const router = useRouter();
  // 주소 조건은 브라우저에서만 읽는다 — useSearchParams 는 정적 페이지의 HTML 에서 목록을 떼어 낸다 (app/useUrlParams.ts)
  const [params, setParams] = useUrlParams();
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
  const [stats, setStats] = useState<ProgramStats | null>(initial?.stats ?? null);
  // 검색을 실행하면 결과 영역으로 내려간다 (주소만 바뀌고 첫 화면 그대로라 "검색이 안 된 것처럼" 보이던 문제)
  const scrollToResults = useRef(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const explicitRegion = params.has("region") || params.get("all") === "1";
  const region = explicitRegion ? normalizeSido(params.get("region") || "") || "" : defaultRegion.region;
  const district = explicitRegion ? params.get("sigungu") || "" : defaultRegion.district;
  const category = params.get("cat") || "전체";
  const query = params.get("q") || "";
  const sort = params.get("sort") || "deadline";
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
        if (scrollToResults.current) { scrollToResults.current = false; requestAnimationFrame(() => scrollToElementTop(resultsRef.current)); }
      })
      .catch(err => { if (err.name !== "AbortError") setError(err.message || "지원 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- initial 은 처음 한 번만 쓴다
  }, [ready, explicitRegion, region, district, category, query, sort, offset, retry]);

  function update(values: Record<string, string>, opts?: {scroll?: boolean}) {
    // 목록 위로 올라가야 하는 이동(검색·페이지)은 결과를 기다리지 않고 바로 움직인다 —
    // 목록이 비었다가 다시 차면서 화면이 줄어도, 사용자는 이미 목록 제목 위에 있다.
    if (opts?.scroll) {
      scrollToResults.current = true;
      requestAnimationFrame(() => scrollToElementTop(resultsRef.current));
    }
    const p = new URLSearchParams(qs);
    p.delete("offset");
    Object.entries(values).forEach(([k,v]) => v ? p.set(k,v) : p.delete(k));
    // router.push 는 popstate 를 쏘지 않는다 — 바뀐 주소를 바로 알려 다시 불러오게 한다
    setParams(p.toString());
    router.push(`/?${p.toString()}`, {scroll: false});
  }
  function selectRegion(value: string, sg = "") {
    update({region: value, sigungu: sg, all: "1"});
    if (status === "unauthenticated") {
      try { localStorage.setItem("bokji.browse.region", JSON.stringify({region: value, district: sg})); } catch { /* optional */ }
    }
    setMapOpen(false);
  }

  // 글은 없어도 계산기는 있는 검색어 (실업급여·퇴직금…) — 빈 결과에서 계산기로 이어 준다
  const calcHint = query ? CALC_HINTS.find(([word]) => query.includes(word)) : undefined;
  return <div className="home-shell">
    <section className="home-hero">
      <div className="hero-copy">
        <Heading level={1}>몰라서 놓치는 혜택,<br />이제 없도록.</Heading>
        <p>{stats ? <>지금 신청할 수 있는 정부·지자체 지원 <strong>{stats.total}건</strong>을 한곳에 모았어요.</> : "흩어져 있던 정부·지자체 지원을 한곳에 모았어요."}</p>
        <form className="mt-6 flex items-center gap-2" onSubmit={e => {
          e.preventDefault();
          const q = search.trim();
          if (q === query) { scrollToElementTop(resultsRef.current); return; } // 주소가 안 바뀌면 바로 내려간다
          update({q}, {scroll: true});
        }}>
          <TextInput label="지원사업 검색" isLabelHidden type="search" size="lg" startIcon="search" width="100%" value={search} onChange={setSearch} placeholder="사업명·지역·분야 검색" enterKeyHint="search" />
          <Button type="submit" variant="primary" size="lg" label="검색" className="shrink-0" />
        </form>
        {/* 검색은 카테고리 탭과 AND 로 묶인다 — 그 사실을 말해 주지 않으면 "검색이 고장 났다"고 느낀다.
            결과가 적을 때(예: '출산' 탭 + '청년') 무엇 때문에 적은지 여기서 바로 알리고, 한 번에 풀 길을 준다 (2026-12-04) */}
        {query && !loading && !error && (
          <p className="search-result-hint" aria-live="polite">
            {category !== "전체" && <span className="search-scope">‘{categoryLabel(category)}’ 카테고리 안</span>}
            ‘{query}’ 검색 결과 <strong>{records.length}{next ? "+" : ""}건</strong>
            {category !== "전체" && (
              <Button variant="ghost" size="sm" label="전체에서 다시 검색" className="shrink-0" onClick={() => update({cat: "", q: query})} />
            )}
            {records.length > 0
              ? <Button variant="ghost" size="sm" label="결과 보기 ↓" className="shrink-0" onClick={() => scrollToElementTop(resultsRef.current)} />
              : <Button variant="ghost" size="sm" label="검색어 지우기" className="shrink-0" onClick={() => update({q: ""})} />}
          </p>
        )}
      </div>
      {/* 그림 대신 실제 숫자 — 올 때마다 달라지는 칸 */}
      <aside className="hero-week" aria-label="이번 주 소식">
        <Heading level={2}>이번 주</Heading>
        {initial?.week ? (
          <dl>
            <div><dt>새로 올라온 지원</dt><dd>{initial.week.fresh}건</dd></div>
            <div><dt>7일 안에 마감</dt><dd className={initial.week.closing ? "is-soon" : undefined}>{initial.week.closing}건</dd></div>
          </dl>
        ) : <p>새로 올라온 지원과 마감이 가까운 지원을 모아 봤어요.</p>}
        <Link href="/latest" className="week-link"><span>이번 주 목록 </span>보기</Link>
        <Link href="/me" className="week-me">내 조건에 맞는 것만 보기</Link>
        <Link href="/open" className="week-open">지금 신청 가능한 지원 전체 보기 →</Link>
      </aside>
    </section>

    {/* 휴대폰에서는 6칸 그리드가 390px 에 안 들어가 마지막 칩('생활·복지')이 잘렸다 —
        가로로 밀어 보는 띠로 바꾸고, 오른쪽 끝에 옅은 페이드로 "더 있다"를 알린다 (2026-12-04) */}
    <div className="quick-categories-wrap">
      <section className="quick-categories" aria-label="생활 상황별 지원">
        {CATEGORY_PAGES.map((c,i) => { const n = stats ? (stats.byCategory[c.category] ?? 0) : null; return <Link key={c.slug} href={`/category/${c.slug}`} className={n === 0 ? "is-empty" : undefined} aria-label={n !== null ? `${c.label} 지원사업 ${n}건` : `${c.label} 지원사업`}>
          <span className={`category-tile tile-${i}`}><CategoryIcon name={c.category} className="h-6 w-6" /></span><span>{c.label}{n !== null && <small className="category-count">{n}</small>}</span>
        </Link>; })}
      </section>
    </div>

    <section className="explore-section" id="explore">
      <div className="section-heading"><div><Heading level={2}>어떤 지원을 찾으세요?</Heading></div></div>
      <div className="explore-grid">
        <aside className="region-panel">
          <div className="region-panel-heading"><Heading level={3}>지역으로 찾기</Heading><Button variant="ghost" size="sm" label="전국 보기" className="shrink-0" onClick={() => selectRegion("")} /></div>
          <p>지도를 눌러 우리 지역 혜택을 살펴보세요.</p>
          <div className="region-selects"><Selector label="시도 선택" isLabelHidden presentation="adaptive" width="100%" options={[{value: "__all", label: "전국 모든 지역"}, ...REGIONS.map(r => ({value: r.filter, label: `${r.name}${regionCounts ? ` (${regionCounts[r.filter] ?? 0})` : ""}`}))]} value={region || "__all"} onChange={v => selectRegion(!v || v === "__all" ? "" : v)} />
          {region && <Selector label="시군구 선택" isLabelHidden presentation="adaptive" width="100%" options={[{value: "__all", label: "시·군·구 전체"}, ...(SIGUNGU_MAP[region] || []).map(x => ({value: x, label: x}))]} value={district || "__all"} onChange={v => selectRegion(region, !v || v === "__all" ? "" : v)} />}</div>
          <Button variant="ghost" className="mobile-map-toggle" aria-expanded={mapOpen} aria-controls="region-map-panel" onClick={() => setMapOpen(!mapOpen)} label={mapOpen ? "지도 접기 −" : "지도에서 고르기 +"} />
          <div id="region-map-panel" className={`map-container ${mapOpen ? "map-open" : ""}`}><RegionMap selected={region} onSelect={selectRegion} counts={regionCounts} countsLoading={!stats}/></div>
          <div className="region-note"><span>⌖</span><div><strong>{region ? `${region} ${district}` : "어디에 살든, 놓치지 않게"}</strong><p>{region ? "전국 공통 지원도 함께 보여드려요." : "지역을 선택하면 공통 지원도 함께 찾아요."}{regionCounts && nationwideCount > 0 && <> 지도 숫자는 그 지역 전용 지원이고, 전국 공통 지원 {nationwideCount}건은 어느 지역에서나 함께 보여요.</>}</p></div></div>
          <Link href="/me" className="save-region-link">내 지역·조건 설정 <span>→</span></Link>
        </aside>
        <div className="results-panel">
          {/* 탭이 폭을 넘으면 가로 스크롤 + 양 끝 페이드(overflow="scroll") — 예전에는 마지막 탭이 잘린 채 멈춰 있었다 */}
          <TabList value={category} onChange={v => update({cat: v === "전체" ? "" : v})} hasDivider overflow="scroll">{ALL_CATEGORIES.map(c => <Tab key={c.name} value={c.name} label={categoryLabel(c.name)} />)}</TabList>
          <div ref={resultsRef} className="results-toolbar" style={{scrollMarginTop: 80}}><div><strong>{region ? `${region} ${district}` : "전국"}</strong><span>{query ? `‘${query}’ 검색 결과` : `지원사업${!region && stats ? ` ${categoryTotal}건` : ""}`}</span>{query && category !== "전체" && <small className="filter-chip">‘{categoryLabel(category)}’ 카테고리 안에서 검색 중 · <button type="button" onClick={() => update({cat: "", q: query})}>전체에서 다시 검색</button></small>}{region && !query && <small>{regionCounts && !district ? `지역 전용 ${regionCounts[region] ?? 0}건 먼저, 전국 공통 ${nationwideCount}건 포함` : "지역 전용 먼저, 전국 공통 포함"}</small>}</div><Selector label="정렬 방식" isLabelHidden variant="ghost" size="sm" presentation="adaptive" options={[{value: "deadline", label: "마감임박순"}, {value: "latest", label: "최신순"}, {value: "views", label: "인기순(조회순)"}]} value={sort} onChange={v => v && update({sort: v})} /></div>
          <div aria-live="polite" aria-busy={loading}>
            {loading ? <div className="program-grid">{/* 한 쪽과 같은 수만큼 자리만 잡아 둔다 — 4개만 그리면 목록이 줄어
                페이지를 넘기거나 뒤로 올 때 화면이 위로 튄다 */}{Array.from({length: HOME_PAGE_SIZE},(_,i) => <div className="program-skeleton" key={i}><i/><i/><i/><i/></div>)}</div> : error ? <Banner status="error" title="잠시 연결이 어려워요" description={error} endContent={<Button label="다시 불러오기" variant="secondary" className="shrink-0" onClick={() => setRetry(v => v+1)} />} /> : records.length ? <div className="program-grid">{records.map((r, i) => <Fragment key={r.id}><ProgramCard data={r}/>{showsListAdAfter(i, records.length) && records.length > 4 && <div className="col-span-full"><AdGate surface="grid" slot="list-feed" className="ad-banner-wrap ad-infeed"/></div>}</Fragment>)}</div> : <Card padding={8}><EmptyState headingLevel={3} title="조건에 맞는 지원이 아직 없어요" description={query ? (category !== "전체" ? `‘${categoryLabel(category)}’ 카테고리 안에 ‘${query}’ 글이 없어요. 전체 카테고리에서 다시 찾아보세요.` : `‘${query}’ 관련 글은 아직 없어요. 정부24 에서 바로 찾아볼 수 있어요.`) : "검색어를 바꾸거나 지역과 분야를 넓혀보세요."} actions={<div className="flex flex-wrap justify-center gap-2">{query && category !== "전체" && <Button label="전체 카테고리에서 다시 검색" variant="primary" onClick={() => update({cat: "", q: query})} />}{query && <Button label={`정부24 에서 ‘${query.slice(0, 12)}’ 찾기 ↗`} variant={category === "전체" ? "primary" : "secondary"} href={`https://www.gov.kr/search?srhQuery=${encodeURIComponent(query)}`} target="_blank" rel="noopener noreferrer" />}{calcHint && <Button label={`${calcHint[0]} 계산기로 금액 보기`} href={`/calculator/${calcHint[1]}`} />} <Button label="전체 지원 보기" variant="secondary" onClick={() => update({region: "", sigungu: "", all: "1", cat: "", q: ""})} /></div>} /></Card>}
          </div>
          {!loading && !error && (offset !== "0" || next) && <div className="results-pagination"><Button label="← 이전" className="shrink-0" isDisabled={offset === "0"} onClick={() => update({offset: String(Math.max(0, Number(offset)-HOME_PAGE_SIZE))}, {scroll: true})} /><span>{Math.floor(Number(offset || 0)/HOME_PAGE_SIZE)+1} 페이지</span><Button label="다음 →" className="shrink-0" isDisabled={!next} onClick={() => update({offset: next || ""}, {scroll: true})} /></div>}
          {/* 결과가 확정되고 한 페이지가 찼을 때만 인피드 광고. 0건 화면이어도 히어로·계산기·지역 패널이 콘텐츠라
              페이지 전체 광고(푸터·레일)는 거두지 않는다 — 로딩 중 억제를 풀었다 걸었다 하면 광고를 요청했다 버리게 된다 */}

        </div>
      </div>
    </section>

    {/* 상황으로 찾기 — 가이드·비교는 상세 페이지 하단에만 있던 진입점이라 첫 화면에도 둔다 */}
    <section className="home-pathways">
      <div className="section-heading"><div><Heading level={2}>상황으로 찾아보세요</Heading></div><Link href="/guide">가이드 전체 보기 →</Link></div>
      <div className="pathway-links">
        <Link href="/guide"><span className="pathway-symbol">☑</span><div><Heading level={3}>상황별 지원 가이드</Heading><p>신혼·퇴사·전세·청년·육아 — 준비서류와 신청 순서를 체크리스트로 정리했어요.</p></div><span>↗</span></Link>
        <Link href="/compare"><span className="pathway-symbol">⇄</span><div><Heading level={3}>제도 비교</Heading><p>버팀목 vs 신생아 특례처럼 헷갈리는 제도를 조건·금액·중복 수혜로 비교했어요.</p></div><span>↗</span></Link>
        <Link href="/next-year"><span className="pathway-symbol">📅</span><div><Heading level={3}>{nextYearInfo().year}년 달라지는 점</Heading><p>기준 중위소득·기초연금·최저임금 — 확정된 것과 발표 예정인 것을 구분해 정리했어요.</p></div><span>↗</span></Link>
      </div>
    </section>
    <section className="home-calculators"><div className="section-heading"><div><Heading level={2}>신청 전, 미리 계산해 보세요</Heading></div><Link href="/calculator">계산기 전체 보기 →</Link></div><div className="calculator-links">{CALCS.map(c => <Link href={`/calculator/${c.href}`} key={c.href}><span className="calc-symbol">{c.icon}</span><div><Heading level={3}>{c.title}</Heading><p>{c.desc}</p></div><span>↗</span></Link>)}</div></section>
    <section className="home-alert"><div><Heading level={2}>필요한 지원 소식만 받아보세요.</Heading><p>내 지역과 관심 조건을 저장하고, 새로운 지원을 확인하세요.</p></div><div className="flex flex-wrap gap-2"><Button label="이번 주 새 지원·마감 임박 →" href="/latest" /><Button label="내 조건·알림 설정 →" variant="primary" href="/me" /></div></section>
  </div>;
}
