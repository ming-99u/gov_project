/**
 * 문의처 — 지점·부서가 여러 곳이면 한 곳만 보이고 나머지는 접는다 (2026-12-05).
 *
 * 왜: 정부24 원문의 '전화문의'는 지점 20곳을 한 줄로 늘어놓기도 한다(도담도담 장난감월드).
 * 상세의 문의 칸과 신뢰 박스가 그 20곳을 그대로 그려서 휴대폰 화면에서 문의 칸이 다섯 줄을 먹고,
 * 정작 연락할 번호는 스크롤 속에 묻혔다. 대표(또는 첫 지점) 하나를 앞에 세우고 나머지는 <details> 로 접는다.
 * JS 없이 동작하는 <details> 라 정적 페이지·크롤러에서도 번호가 다 남는다(색인·AI 인용 손해 없음).
 */
import { contactItems, contactView } from "@/lib/program-contact";

export default function ContactLines({
  raw,
  className,
}: {
  /** DB 원문 문의처 (programs.contact) */
  raw?: string | null;
  className?: string;
}) {
  const { lead, rest, total, representative } = contactView(raw);
  if (!lead) return null;

  const leadText = [lead.name, lead.phone].filter(Boolean).join(" ");

  // 한두 곳이면 접을 것이 없다 — 예전처럼 한 줄로
  if (rest.length === 0 || total <= 2) {
    const items = contactItems(raw);
    return (
      <span className={className}>
        {items.map((c) => [c.name, c.phone].filter(Boolean).join(" ")).join(", ")}
      </span>
    );
  }

  return (
    <div className={className}>
      <p className="min-w-0">
        {leadText}
        {representative && (
          <span className="ml-1.5 rounded bg-[var(--surface-subtle,#f1f5f9)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-subtle)]">
            대표
          </span>
        )}
      </p>
      <details className="group mt-1">
        <summary className="cursor-pointer list-none text-[13px] font-medium text-[var(--accent-dark)] underline underline-offset-2 [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">
            {representative ? "지점별 문의" : "문의처"} {total - 1}곳 더 보기
          </span>
          <span className="hidden group-open:inline">접기</span>
        </summary>
        <ul className="mt-1.5 space-y-0.5">
          {rest.map((c, i) => (
            <li key={`${c.name}-${c.phone ?? i}`} className="text-[13px] leading-relaxed text-[var(--text-muted)]">
              {[c.name, c.phone].filter(Boolean).join(" ")}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
