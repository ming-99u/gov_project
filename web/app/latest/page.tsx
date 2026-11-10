/**
 * 이번 주 새 지원·마감 임박 — 올 때마다 달라지는 페이지 (재방문 이유).
 * 최근 7일 새로 올라온 지원 + 7일 안에 마감하는 지원. 둘 다 적으면 광고·색인을 거둔다.
 */
import type { Metadata } from "next";
import Link from "next/link";
import ProgramCard from "@/components/ProgramCard";
import AdGate from "@/components/AdGate";
import NoAds from "@/components/NoAds";
import AlertCta from "@/components/AlertCta";
import { listLatestAndClosing } from "@/lib/db";
import { isThinListing } from "@/lib/ad-policy";
import { dDayLabel } from "@/lib/deadline";
import { SITE_NAME, SITE_URL } from "@/lib/site";

export const revalidate = 300;

const TITLE = "이번 주 새 정부지원사업·마감 임박 지원";
const DESCRIPTION =
  "최근 7일 동안 새로 올라온 정부·지자체 지원사업과 7일 안에 신청이 끝나는 지원을 한곳에 모았어요. 매일 새로 확인하니 놓치기 쉬운 마감을 먼저 챙겨 보세요.";

export async function generateMetadata(): Promise<Metadata> {
  const data = await listLatestAndClosing(7).catch(() => null);
  const thin = data !== null && isThinListing(data.fresh.length + data.closing.length);
  return {
    ...(thin ? { robots: { index: false, follow: true } } : {}),
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: `${SITE_URL}/latest` },
    openGraph: { title: TITLE, description: DESCRIPTION, url: `${SITE_URL}/latest`, siteName: SITE_NAME },
  };
}

export default async function LatestPage() {
  const { fresh, closing, freshTotal, closingTotal } = await listLatestAndClosing(7).catch(() => ({ fresh: [], closing: [], freshTotal: 0, closingTotal: 0 }));
  const total = fresh.length + closing.length;
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      {isThinListing(total) && <NoAds />}
      <nav aria-label="경로" className="mb-4 text-[14px] text-[var(--text-subtle)]">
        <Link href="/" className="hover:text-[var(--text)]">홈</Link>
        <span className="mx-1.5">›</span>
        <span className="text-[var(--text-muted)]">이번 주 새 소식</span>
      </nav>

      <header className="mb-8">
        <h1 className="text-2xl font-bold text-[var(--text)]" style={{ letterSpacing: "-0.03em" }}>{TITLE}</h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-[1.75] text-[var(--text-muted)]">{DESCRIPTION}</p>
        <p className="mt-2 text-[13.5px] text-[var(--text-subtle)]">{today} 기준</p>
      </header>

      <section className="mb-10" aria-labelledby="closing">
        <h2 id="closing" className="mb-3 text-lg font-bold text-[var(--text)]">
          마감 임박 <span className="text-[var(--danger)]">{closingTotal}</span>
        </h2>
        {closing.length ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {closing.map((p) => (
              <div key={p.id} className="relative">
                <span className="absolute -top-2 right-3 z-10 rounded-full bg-[var(--danger)] px-2 py-0.5 text-[13px] font-bold text-white">
                  {dDayLabel(p.dday)}
                </span>
                <ProgramCard data={p} />
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-[var(--border)] bg-white px-4 py-6 text-center text-sm text-[var(--text-subtle)]">7일 안에 마감하는 지원이 없어요.</p>
        )}
      </section>

      {closing.length > 0 && fresh.length > 0 && <AdGate surface="grid" slot="list-feed" className="ad-banner-wrap mb-10" />}

      <section className="mb-10" aria-labelledby="fresh">
        <h2 id="fresh" className="mb-1 text-lg font-bold text-[var(--text)]">
          이번 주 새 소식 <span className="text-[var(--accent)]">{freshTotal}</span>
          {freshTotal > fresh.length && <span className="ml-2 text-[13px] font-normal text-[var(--text-subtle)]">최근 {fresh.length}건을 보여 드려요</span>}
        </h2>
        <p className="mb-3 text-[13.5px] text-[var(--text-subtle)]">
          <strong className="text-[var(--accent)]">새 공고</strong>는 최근 7일 안에 공고·접수가 시작된 지원,{" "}
          <strong>새로 정리</strong>는 공고는 전부터 있었지만 이번 주에 쉬운 말로 정리해 올린 지원이에요.
        </p>
        {fresh.length ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {fresh.map((p) => (
              <div key={p.id} className="relative">
                <span className={`absolute -top-2 right-3 z-10 rounded-full px-2 py-0.5 text-[13px] font-bold ${p.kind === "new" ? "bg-[var(--accent)] text-white" : "bg-white text-[var(--text-muted)] border border-[var(--border)]"}`}>
                  {p.kind === "new" ? "새 공고" : "새로 정리"}
                </span>
                <ProgramCard data={p} />
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-[var(--border)] bg-white px-4 py-6 text-center text-sm text-[var(--text-subtle)]">
            이번 주에 새로 올라온 지원이 아직 없어요. <Link href="/" className="underline">전체 지원 보기</Link>
          </p>
        )}
      </section>

      <AlertCta topic="내 조건에 맞는" hideLatest />
    </main>
  );
}
