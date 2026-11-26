/**
 * 운영자 화면 — 방문 통계 (/admin/analytics). GA4 데이터 API 로 읽는다 (lib/ga-report.ts).
 * GA 태그는 운영 배포에서만 켜지므로 여기 숫자는 운영 사이트 방문만이다.
 * 색인·광고 없음.
 */
import { Button } from "@astryxdesign/core/Button";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentAdmin } from "@/lib/admin";
import { getGaReport, type GaSummary } from "@/lib/ga-report";
import BackButton from "@/components/BackButton";

export const metadata: Metadata = { title: "방문 통계 (운영자)", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
const fmtDur = (sec: number) => {
  const s = Math.round(sec);
  return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`;
};
const fmtKst = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

const PAGE_TYPE_LABEL: Record<string, string> = {
  home: "홈", detail: "상세", calculator: "계산기", category: "분야", region: "지역", sigungu: "시군구",
  latest: "새 소식", glossary: "용어", trust: "소개·약관", account: "계정", other: "기타",
};

function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (!prev) return <span className="text-[var(--text-subtle)]">지난주 데이터 없음</span>;
  const pct = Math.round(((cur - prev) / prev) * 100);
  const color = pct > 0 ? "text-[var(--accent-dark)]" : pct < 0 ? "text-[var(--danger)]" : "text-[var(--text-subtle)]";
  return <span className={color}>{pct > 0 ? "▲" : pct < 0 ? "▼" : "–"} {Math.abs(pct)}% <span className="text-[var(--text-subtle)]">지난주 대비</span></span>;
}

function Stat({ label, value, cur, prev, k }: { label: string; value: string; cur: GaSummary; prev: GaSummary; k: keyof GaSummary }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-xs">
      <p className="text-xs text-[var(--text-subtle)]">{label}</p>
      <p className="mt-1 text-2xl font-bold text-[var(--text)]">{value}</p>
      <p className="mt-0.5 text-xs"><Delta cur={cur[k]} prev={prev[k]} /></p>
    </div>
  );
}

function Card({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-xs">
      <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">{title}</h2>
      {children}
      {note && <p className="mt-2 text-[13px] text-[var(--text-subtle)]">{note}</p>}
    </div>
  );
}

function Bars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-1.5 text-[14px]">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[7rem_1fr_3.5rem] items-center gap-2">
          <span className="truncate text-[var(--text-muted)]">{r.label}</span>
          <span className="h-2 rounded-full bg-[var(--bg-subtle,#f1f3f5)]">
            <span className="block h-2 rounded-full bg-[var(--accent)]" style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className="text-right font-semibold text-[var(--text)]">{fmt(r.value)}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function AdminAnalyticsPage({ searchParams }: { searchParams: { fresh?: string } }) {
  const admin = await currentAdmin();
  if (!admin) redirect("/auth/login?callbackUrl=/admin/analytics");
  const res = await getGaReport({ fresh: searchParams.fresh === "1" });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <BackButton fallback="/admin" className="mb-4" />
      <nav aria-label="경로" className="mb-3 text-[14px] text-[var(--text-subtle)]">
        <Link href="/" className="hover:text-[var(--text)]">홈</Link>
        <span className="mx-1.5">›</span>
        <Link href="/admin" className="hover:text-[var(--text)]">운영자</Link>
        <span className="mx-1.5">›</span>
        <span className="text-[var(--text-muted)]">방문 통계</span>
      </nav>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text)]" style={{ letterSpacing: "-0.03em" }}>방문 통계</h1>
          <p className="mt-1 text-[14px] text-[var(--text-subtle)]">
            Google 애널리틱스 · 운영 사이트 방문만{res.ok && ` · ${fmtKst(res.report.fetchedAt)} 기준 (10분마다 갱신)`}
          </p>
        </div>
        <nav className="flex flex-wrap gap-2 text-[14px]">
          <Button label="지금 새로 불러오기" variant="secondary" href="/admin/analytics?fresh=1" />
          <Button label="GA 열기 ↗" variant="secondary" href="https://analytics.google.com/" target="_blank" rel="noopener noreferrer" />
        </nav>
      </header>

      {!res.ok && res.reason === "not_configured" && (
        <p className="rounded-xl border border-[var(--border)] bg-white px-4 py-3 text-sm text-[var(--text-muted)]">
          환경변수 <code>{res.missing.join(", ")}</code> 가 없어 통계를 불러올 수 없어요. Vercel 운영·미리보기에 넣고 다시 배포해 주세요.
        </p>
      )}
      {!res.ok && res.reason === "error" && (
        <div className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm">
          <p className="font-semibold">통계를 불러오지 못했어요</p>
          <p className="mt-1 break-all text-[14px]">{res.message}</p>
          {res.serviceEmail && /permission|PERMISSION_DENIED|권한/i.test(res.message) && (
            <p className="mt-2 text-[14px]">
              GA 관리 › 속성 액세스 관리에서 <code className="break-all">{res.serviceEmail}</code> 에 <b>뷰어</b> 권한을 주세요.
            </p>
          )}
        </div>
      )}

      {res.ok && (() => {
        const r = res.report;
        const maxDay = Math.max(1, ...r.daily.map((d) => d.pageViews));
        return (
          <>
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="최근 7일 요약">
              <div className="col-span-2 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] p-5 shadow-xs sm:col-span-4">
                <p className="text-xs text-[var(--accent-dark)]">지금 접속 중 (최근 30분)</p>
                <p className="mt-1 text-2xl font-bold text-[var(--text)]">{r.realtimeUsers === null ? "—" : `${fmt(r.realtimeUsers)}명`}</p>
              </div>
              <Stat label="방문자 (7일)" value={fmt(r.current.activeUsers)} cur={r.current} prev={r.previous} k="activeUsers" />
              <Stat label="방문 수 (7일)" value={fmt(r.current.sessions)} cur={r.current} prev={r.previous} k="sessions" />
              <Stat label="페이지뷰 (7일)" value={fmt(r.current.pageViews)} cur={r.current} prev={r.previous} k="pageViews" />
              <Stat label="평균 머문 시간" value={fmtDur(r.current.avgSessionSec)} cur={r.current} prev={r.previous} k="avgSessionSec" />
            </section>

            <section className="mt-6">
              <Card title="최근 28일 일별 페이지뷰" note="막대에 마우스를 올리면 방문자·페이지뷰가 보여요.">
                {r.daily.length ? (
                  <div className="flex h-36 items-end gap-[3px]">
                    {r.daily.map((d) => (
                      <div
                        key={d.date}
                        className="group relative flex-1 rounded-t bg-[var(--accent)] opacity-80 hover:opacity-100"
                        style={{ height: `${Math.max(2, (d.pageViews / maxDay) * 100)}%` }}
                        title={`${d.date.slice(4, 6)}/${d.date.slice(6)} · 방문자 ${fmt(d.users)} · 페이지뷰 ${fmt(d.pageViews)}`}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-[14px] text-[var(--text-subtle)]">아직 쌓인 데이터가 없어요.</p>
                )}
                {r.daily.length > 0 && (
                  <div className="mt-1 flex justify-between text-[13px] text-[var(--text-subtle)]">
                    <span>{r.daily[0].date.slice(4, 6)}/{r.daily[0].date.slice(6)}</span>
                    <span>오늘</span>
                  </div>
                )}
              </Card>
            </section>

            <section className="mt-6 grid gap-4 lg:grid-cols-2">
              <Card title="많이 본 페이지 (7일)">
                {r.topPages.length ? (
                  <ol className="divide-y divide-[var(--border)] text-[14px]">
                    {r.topPages.map((p) => (
                      <li key={p.path} className="flex items-center justify-between gap-3 py-1.5">
                        <Link href={p.path} className="min-w-0 truncate text-[var(--text)] hover:underline" title={p.path}>
                          {p.title?.replace(/ \| 복지알리미$/, "") || p.path}
                        </Link>
                        <span className="shrink-0 text-[var(--text-subtle)]">
                          <b className="text-[var(--text)]">{fmt(p.pageViews)}</b> 뷰 · {fmt(p.users)}명
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-[14px] text-[var(--text-subtle)]">아직 쌓인 데이터가 없어요.</p>
                )}
              </Card>

              <div className="grid gap-4">
                <Card title="어디서 왔나 (7일, 방문 수)">
                  {r.channels.length ? (
                    <Bars rows={r.channels.map((c) => ({ label: c.channel, value: c.sessions }))} />
                  ) : (
                    <p className="text-[14px] text-[var(--text-subtle)]">아직 쌓인 데이터가 없어요.</p>
                  )}
                </Card>
                <Card
                  title="페이지 유형별 페이지뷰 (7일)"
                  note={r.pageTypes === null ? "GA 관리 › 맞춤 정의에 page_type 을 '이벤트' 범위 맞춤 측정기준으로 등록하면 보여요 (docs/measurement.md)." : undefined}
                >
                  {r.pageTypes?.length ? (
                    <Bars rows={r.pageTypes.map((t) => ({ label: PAGE_TYPE_LABEL[t.type] ?? t.type, value: t.pageViews }))} />
                  ) : (
                    <p className="text-[14px] text-[var(--text-subtle)]">{r.pageTypes === null ? "맞춤 측정기준 미등록" : "아직 쌓인 데이터가 없어요."}</p>
                  )}
                </Card>
              </div>
            </section>
          </>
        );
      })()}
    </div>
  );
}
