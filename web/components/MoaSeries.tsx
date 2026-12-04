/**
 * 모아 시리즈 — 같은 사람이 운영하는 네 사이트를 서로 잇는다.
 *
 * 네 사이트는 주제만 다르고 구조가 같다(복지·소상공인·교직원·공공임대). 한 곳에 들어온 사람이
 * 다른 곳의 자료도 필요할 때가 많아, 푸터에 늘 같은 자리로 두고 문맥이 맞는 화면에는 한 줄 링크를 더 둔다.
 * 사이트 사이 이동이라 next/link 가 아니라 <a> 다 (도메인이 다르다).
 */
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";

export type MoaSiteKey = "gov" | "biz" | "edu" | "home";

export const MOA_SITES: { key: MoaSiteKey; name: string; url: string; desc: string }[] = [
  { key: "gov", name: "복지모아", url: "https://gov.mmiinngg.com", desc: "정부지원사업·복지" },
  { key: "biz", name: "비즈모아", url: "https://biz.mmooaa.com", desc: "소상공인 정책자금" },
  { key: "edu", name: "교원모아", url: "https://edu.mmooaa.com", desc: "교직원 복지·복무" },
  { key: "home", name: "공공임대모아", url: "https://home.mmooaa.com", desc: "공공임대·청약" },
];

/** 푸터의 '모아 시리즈' — 지금 보고 있는 사이트(current)는 링크 없이 표시 */
export function MoaSeriesFooter({ current }: { current: MoaSiteKey }) {
  return (
    <div className="mb-8">
      <Heading level={3} className="eyebrow mb-3">모아 시리즈</Heading>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
        {MOA_SITES.map((s) => (
          <li key={s.key}>
            {s.key === current ? (
              <>
                <Text display="block" size="sm" weight="bold">{s.name}</Text>
                <Text display="block" size="sm" color="secondary">{s.desc}</Text>
              </>
            ) : (
              <a href={s.url} className="group block" rel="noopener">
                <Text display="block" size="sm" weight="semibold" color="secondary" className="group-hover:text-[var(--accent-dark)] group-hover:underline">
                  {s.name} ↗
                </Text>
                <Text display="block" size="sm" color="secondary">{s.desc}</Text>
              </a>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * 문맥 링크 — 이 화면을 보던 사람이 이어서 볼 만한 다른 사이트 한 곳.
 * '주거' 글을 보던 사람에게 공공임대모아, '창업' 글을 보던 사람에게 비즈모아.
 */
const CROSS: Record<string, { to: MoaSiteKey; lead: string; body: string; label: string; href: string }> = {
  housing: {
    to: "home",
    lead: "LH·SH·GH 공공임대 공고까지 찾으세요?",
    body: "공공임대모아에서 보증금↔월세 전환·자격 계산기와 함께 모아 봤어요.",
    label: "공공임대모아에서 공공임대 보기",
    href: "https://home.mmooaa.com/",
  },
  startup: {
    to: "biz",
    lead: "사업자라면 정책자금도 챙기세요",
    body: "비즈모아에서 소상공인 정책자금·지원금 공고를 기업마당에서 모아 정리했어요.",
    label: "비즈모아에서 정책자금 보기",
    href: "https://biz.mmooaa.com/",
  },
  childcare: {
    to: "edu",
    lead: "교직원이시라면 육아휴직·복무 자료도",
    body: "교원모아에서 교육청별 육아휴직·복무·맞춤형복지 자료를 모아 봤어요.",
    label: "교원모아에서 교직원 자료 보기",
    href: "https://edu.mmooaa.com/",
  },
};

export function MoaCrossLink({ kind }: { kind: "housing" | "startup" | "childcare" }) {
  const c = CROSS[kind];
  if (!c) return null;
  return (
    <a
      href={c.href}
      rel="noopener"
      className="group block rounded-xl border border-[var(--border)] bg-[var(--bg-subtle,#faf9f7)] p-4 transition-colors hover:border-[var(--border-strong)]"
    >
      <span className="block text-[13px] font-semibold text-[var(--text-subtle)]">{c.lead}</span>
      <span className="mt-0.5 flex items-center justify-between gap-2 text-[14.5px] font-semibold text-[var(--text)]">
        {c.label} <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">↗</span>
      </span>
      <span className="mt-1 block text-[13px] leading-relaxed text-[var(--text-subtle)]">{c.body}</span>
    </a>
  );
}
