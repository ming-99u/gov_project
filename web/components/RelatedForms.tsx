/**
 * 관련 서식 · 공고문 — programs.guide.forms 의 다운로드 버튼.
 *
 * 복지로·정부24 첨부는 로그인·쿠키 없이 바로 받아지므로 파일을 R2 에 복사해 두지 않고
 * 출처 사이트 주소로 새 창에서 연다(target=_blank rel=noopener noreferrer).
 *
 * 두 군데에 둔다 (2026-11-29)
 *  - inline: 휴대폰 — 서류 준비 체크리스트를 읽은 자리(본문 흐름)에 파일 목록으로
 *  - side: 넓은 화면 — 오른쪽 카드의 신청 기간 카드 바로 아래, 후기 미리보기·어려운 말 풀이 위
 *    (서식을 챙기는 일은 신청 준비라, 마감·신청 카드와 이어 두는 편이 찾기 쉽다)
 */
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import type { ProgramForm } from "@/lib/program-guide";

export default function RelatedForms({ forms, variant }: { forms: ProgramForm[]; variant: "side" | "inline" }) {
  if (!forms.length) return null;
  const side = variant === "side";
  return (
    <section aria-label="관련 서식 · 공고문">
      <Card elevation="low" padding={side ? 4 : 6}>
        <Heading level={2} className="mb-1.5">관련 서식 · 공고문</Heading>
        <p className={side ? "text-[12.5px] leading-relaxed text-[var(--text-subtle)]" : "text-[13px] text-[var(--text-subtle)]"}>
          내려받아 미리 적어 두면 신청할 때 빨라요. 출처 사이트에서 바로 받아요.
        </p>
        <ul className={side ? "mt-2 divide-y divide-[var(--border)]" : "mt-3 divide-y divide-[var(--border)]"}>
          {forms.map((form) => (
            <li key={form.url} className="flex items-center justify-between gap-3 py-2.5">
              <span
                className={`min-w-0 flex-1 truncate ${side ? "text-[13.5px]" : "text-sm"} text-[var(--text)]`}
                title={form.name}
              >
                {form.name}
              </span>
              <a
                href={form.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${form.name} 다운로드 (새 창)`}
                className="shrink-0 rounded-lg border border-[var(--border-strong)] px-2.5 py-1.5 text-[13px] font-semibold text-[var(--accent-dark)] transition-colors hover:bg-[var(--surface-subtle)]"
              >
                다운로드 ↗
              </a>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
