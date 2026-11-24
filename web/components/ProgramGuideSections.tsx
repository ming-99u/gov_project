/**
 * 상세 페이지 해설 칸 — programs.guide 에 내용이 있는 칸만 그린다.
 * 상단 4문장(GuideQuick)과 본문 아래 칸들(ProgramGuideSections)로 나뉜다.
 */
import Link from "next/link";
import type { ProgramGuide } from "@/lib/program-guide";
import type { DetailBlocks } from "@/lib/detail-blocks";
import DocChecklist from "./DocChecklist";
import PitfallsBlock from "./PitfallsBlock";
import YearChangesBlock from "./YearChangesBlock";

const card = "rounded-2xl border border-[var(--border)] bg-white p-6 shadow-xs";

function Heading({ children, color, id }: { children: React.ReactNode; color: string; id?: string }) {
  return (
    <h2 id={id} className="mb-3 flex items-center gap-2 text-base font-semibold text-[var(--text)]">
      <span className="inline-block h-4 w-0.5 rounded-full" style={{ backgroundColor: color }} />
      {children}
    </h2>
  );
}

/** 상단 4문장 — 누가·얼마·언제·어디서 */
export function GuideQuick({ quick, color }: { quick: NonNullable<ProgramGuide["quick"]>; color: string }) {
  const rows = [
    { k: "누가", v: quick.who },
    { k: "얼마", v: quick.amount },
    { k: "언제", v: quick.when },
    { k: "어디서", v: quick.where },
  ].filter((r) => r.v);
  return (
    <section className={card} aria-label="한눈에 보기">
      <Heading color={color}>한눈에 보기</Heading>
      <dl className="space-y-2.5">
        {rows.map((r) => (
          <div key={r.k} className="flex gap-3 text-[15px] leading-relaxed">
            <dt className="w-12 shrink-0 font-semibold" style={{ color }}>{r.k}</dt>
            <dd className="text-[var(--text-muted)]">{r.v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * 본문 아래 — 자격 체크리스트 · 필요 서류 · 자주 하는 실수 · 유사 제도 비교 · 자주 묻는 질문
 *
 * detail(상세 블록)이 오면 같은 내용을 **인터랙티브 위젯**으로 바꿔 그린다 (상세 페이지):
 * checklist 는 자가진단(위쪽 SelfCheck), documents 는 서류 체크리스트, mistakes 는 함정 블록이 맡는다.
 * 그래서 detail 이 있을 때는 정적 목록을 그리지 않는다 — 같은 말이 두 번 보이지 않게.
 */
export default function ProgramGuideSections({
  guide,
  color,
  name,
  detail,
  slug,
}: {
  guide: ProgramGuide;
  color: string;
  name: string;
  detail?: DetailBlocks;
  slug?: string;
}) {
  // 자가진단은 상세 페이지 위쪽(SelfCheck)에 크게 한 번 — 여기서는 2개 미만이면 그쪽도 안 그리므로 정적 목록을 남긴다
  const interactiveCheck = !!detail && detail.selfChecks.length >= 2;
  const interactiveDocs = !!detail && detail.docs.length > 0 && !!slug;
  const interactivePitfalls = !!detail && detail.pitfalls.length > 0;
  return (
    <>
      {/* 항목이 하나뿐이면 체크리스트로 보여 줄 게 없다 — 본문의 대상 설명으로 충분 */}
      {guide.checklist && guide.checklist.length >= 2 && !interactiveCheck && (
        <section className={card}>
          <Heading color={color} id="check">나도 받을 수 있을까? 체크해 보세요</Heading>
          {guide.checklistMode === "any" && (
            <p className="mb-2 text-xs font-semibold text-[var(--accent-dark)]">이 중 하나에 해당하면 돼요</p>
          )}
          <ul className="space-y-2">
            {guide.checklist.map((c) => (
              <li key={c} className="flex items-start gap-2.5 text-sm leading-relaxed text-[var(--text-muted)]">
                <span aria-hidden="true" className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border border-[var(--border-strong)] text-[13px]">✓</span>
                {c}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-[var(--text-subtle)]">
            {guide.checklistMode === "any" ? "하나라도 해당하면 신청해 볼 만해요." : "모두 해당하면 신청해 볼 만해요."} 최종 자격은 담당 기관 심사로 정해져요.
          </p>
        </section>
      )}

      {guide.examples && (
        <section className={card}>
          <Heading color={color}>이런 분은 받을 수 있어요 · 없어요</Heading>
          <ul className="space-y-2.5">
            {guide.examples.map((e) => (
              <li key={e.case} className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-3">
                <span
                  className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[13px] font-bold ${
                    e.eligible ? "bg-[var(--accent-soft)] text-[var(--accent-dark)]" : "bg-[var(--danger-soft)] text-[var(--danger)]"
                  }`}
                >
                  {e.eligible ? "대상" : "대상 아님"}
                </span>
                <div className="text-sm leading-relaxed">
                  <p className="font-medium text-[var(--text)]">{e.case}</p>
                  <p className="mt-0.5 text-[var(--text-muted)]">{e.reason}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-[var(--text-subtle)]">공고의 조건을 예시에 적용해 본 결과예요. 실제 판단은 담당 기관 심사로 정해져요.</p>
        </section>
      )}

      {interactiveDocs && detail && slug && <DocChecklist docs={detail.docs} slug={slug} />}

      {guide.documents && !interactiveDocs && (
        <section className={card}>
          <Heading color={color} id="docs">준비할 서류</Heading>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-muted)]">
            {guide.documents.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </section>
      )}

      {/* 후기에서 확인한 실무 정보 — 공식 원문과 섞이지 않게 칸을 따로 두고, 항목마다 근거 후기로 간다 */}
      {guide.tips && (
        <section className={card}>
          <Heading color={color} id="tips">신청해 본 분들이 알려 준 점</Heading>
          <ul className="space-y-2.5 text-sm leading-relaxed text-[var(--text)]">
            {guide.tips.map((t) => (
              <li key={t.text} className="flex gap-2">
                <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                <span>
                  {t.text}{" "}
                  <a href={t.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="whitespace-nowrap text-[13px] text-[var(--text-subtle)] underline underline-offset-2">
                    후기 보기
                  </a>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-subtle)]">
            블로그 후기에서 확인한 경험이에요. 지역이나 시기에 따라 다를 수 있으니 신청 전에 담당 기관에 확인해 주세요.
          </p>
        </section>
      )}

      {/* 사이트 회원 후기에서 확인한 점 — 네이버 후기와 칸을 나누고, 바로 아래 회원 후기 칸으로 보낸다 */}
      {guide.siteTips && (
        <section className={`${card} border-[var(--accent-border)] bg-[var(--accent-soft)]`}>
          <Heading color={color}>회원 후기에서 확인한 점</Heading>
          <ul className="space-y-2.5 text-sm leading-relaxed text-[var(--text)]">
            {guide.siteTips.map((t) => (
              <li key={t} className="flex gap-2">
                <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                <span>{t}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[13px] leading-relaxed text-[var(--text-subtle)]">
            이 사이트 회원이 직접 신청하고 남긴 후기에서 정리했어요.{" "}
            <a href="#community" className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">
              회원 후기 전체 보기 →
            </a>
          </p>
        </section>
      )}

      {/* 함정·탈락 사유 — programs.pitfalls 가 있으면 그걸, 없으면 guide.mistakes 를 같은 모양으로 */}
      {interactivePitfalls && detail ? (
        <PitfallsBlock pitfalls={detail.pitfalls} source={detail.pitfallsSource} color={color} />
      ) : guide.mistakes && (
        <section className={card}>
          <Heading color={color}>이런 점을 많이 놓쳐요</Heading>
          <ul className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
            {guide.mistakes.map((m) => (
              <li key={m} className="rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5">{m}</li>
            ))}
          </ul>
        </section>
      )}

      {detail && detail.yearChanges.length > 0 && <YearChangesBlock changes={detail.yearChanges} color={color} />}

      {guide.compare && (
        <section className={card}>
          <Heading color={color}>비슷한 제도와 뭐가 다른가요</Heading>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody>
                {guide.compare.map((c) => (
                  <tr key={c.name} className="border-t border-[var(--border)] align-top first:border-t-0">
                    <th scope="row" className="w-32 py-2.5 pr-3 text-left font-semibold text-[var(--text)]">
                      {c.slug ? <Link href={`/post/${encodeURIComponent(c.slug)}`} className="underline underline-offset-2">{c.name}</Link> : c.name}
                    </th>
                    <td className="py-2.5 leading-relaxed text-[var(--text-muted)]">{c.diff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {guide.faq && (
        <section className={card}>
          <Heading color={color} id="faq">{name} 자주 묻는 질문</Heading>
          <div className="divide-y divide-[var(--border)]">
            {guide.faq.map((f) => (
              <details key={f.q}>
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center py-2.5 text-sm font-semibold text-[var(--text)]">
                  <span className="mr-1.5" style={{ color }}>Q.</span>
                  {f.q}
                </summary>
                <p className="pb-3 text-sm leading-relaxed text-[var(--text-muted)]">{f.a}</p>
              </details>
            ))}
          </div>
        </section>
      )}
      {guide.sources && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5">
          <h2 className="mb-2 text-sm font-semibold text-[var(--text)]">참고한 공식 자료</h2>
          <ul className="space-y-1 text-[14px]">
            {guide.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-[var(--accent-dark)] underline underline-offset-2">
                  {s.label}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[13px] text-[var(--text-subtle)]">원문 공고에 없는 내용은 위 공식 자료로 확인해 보강했어요.</p>
        </section>
      )}
    </>
  );
}
