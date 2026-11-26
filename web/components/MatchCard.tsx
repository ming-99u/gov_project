"use client";

import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import Link from "next/link";
import CategoryIcon from "./CategoryIcon";
import { CATEGORY_COLORS, categoryLabel } from "@/lib/constants";
import { deadlineDisplay } from "@/lib/deadline";
import type { MatchResult, Confidence } from "@/lib/eligibility";

export interface MatchItem {
  program: {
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
  };
  match: MatchResult;
  confidence: Confidence;
  basis: string | null;
}

const CONFIDENCE_NOTE: Record<Confidence, string> = {
  high: "공고문에서 자격 요건을 확인했습니다",
  medium: "일부 요건만 확인됐습니다",
  low: "요건을 자동으로 읽어내지 못했습니다",
};

export default function MatchCard({ item }: { item: MatchItem }) {
  const f = item.program.fields;
  const color = CATEGORY_COLORS[f.카테고리] || CATEGORY_COLORS["기타복지"];
  const { match } = item;
  const region = [f.시도, f.시군구].filter(Boolean).join(" ");
  // 마감은 판단보다 먼저다 — 조건이 맞아도 내일 마감이면 오늘 알아야 한다
  const dl = deadlineDisplay(f.마감일);
  const deadlineBadge = !f.마감일 ? null : dl.days !== null && dl.days >= 0 && dl.days <= 7 ? (
    <Badge variant="error" label={dl.dday} />
  ) : (
    <Badge variant="neutral" label={dl.closed ? "마감" : dl.days === null ? "상시모집" : dl.dday} />
  );
  // '확인 필요' 세 갈래 중 어느 것인지 — 카드마다 다음에 할 일을 말해 준다
  const checkNote =
    match.verdict !== "maybe"
      ? null
      : match.checkKind === "no_data"
        ? "공고문의 자격 요건을 자동으로 읽지 못했어요. 상세에서 확인하세요."
        : match.checkKind === "needs_check"
          ? "공고문에만 적힌 요건이 있어요. 신청 전에 직접 확인하세요."
          : null;
  const unseenNeeds = match.needsCheck.length > 2 ? match.needsCheck.length - 2 : 0;

  const href = f.슬러그 ? `/post/${encodeURIComponent(f.슬러그)}` : f.공식URL;
  const external = !f.슬러그 && !!f.공식URL;

  const body = (
    <Card elevation="low" className="card-hover group flex h-full flex-col p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 text-[13px] font-bold"
          style={{ color }}
        >
          <CategoryIcon name={f.카테고리} className="h-3.5 w-3.5" />
          {categoryLabel(f.카테고리)}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {deadlineBadge}
          <Badge variant={match.verdict === "likely" ? "info" : "neutral"} label={match.verdict === "likely" ? "조건 충족" : "확인 필요"} />
        </span>
      </div>

      <Heading level={3} maxLines={2} hasTruncateTooltip={false} className="mb-3">
        {f.사업명}
      </Heading>

      {f.지원금액 && (
        <div className="mb-3">
          <Text display="block" color="secondary" weight="semibold">
            지원금액
          </Text>
          <Text display="block" weight="bold" maxLines={3} hasTruncateTooltip={false} className="mt-0.5 text-[15px]">
            {f.지원금액}
          </Text>
        </div>
      )}

      {/* 왜 이 결과인지 — 근거를 숨기지 않는다 */}
      <div className="flex-1 space-y-1.5">
        {match.passed.slice(0, 3).map((p) => (
          <p key={p} className="flex items-start gap-1.5 text-[var(--text-subtle)]">
            <svg className="mt-[3px] h-3 w-3 shrink-0 text-[var(--accent)]" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            <Text color="secondary">{p}</Text>
          </p>
        ))}
        {item.confidence === "low" && match.unknown.length === 0 && match.passed.length === 0 && !checkNote && (
          <p className="flex items-start gap-1.5 text-[var(--text-subtle)]">
            <svg className="mt-[3px] h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path strokeLinecap="round" d="M12 8v5M12 16.5v.01" />
            </svg>
            <Text color="secondary">자격 조건을 아직 읽어내지 못했어요 — 상세에서 확인하세요</Text>
          </p>
        )}
        {match.unknown.slice(0, 2).map((u) => (
          <p key={u} className="flex items-start gap-1.5 text-[var(--text-subtle)]">
            <svg className="mt-[3px] h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path strokeLinecap="round" d="M12 8v5M12 16.5v.01" />
            </svg>
            <Text color="secondary">{u} 미입력</Text>
          </p>
        ))}
        {/* 공고문에만 적힌 요건 — 구조화된 값이 아니라 원문 문구 그대로 보여 준다 */}
        {match.needsCheck.slice(0, 2).map((n) => (
          <p key={n} className="flex items-start gap-1.5 text-[var(--text-subtle)]">
            <svg className="mt-[3px] h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6M9 16h6M7 3h7l5 5v13H7z" />
            </svg>
            <Text color="secondary">
              <Text weight="semibold" color="primary">공고문 요건</Text>: {n}
            </Text>
          </p>
        ))}
        {unseenNeeds > 0 && (
          <Text as="p" display="block" color="secondary" className="pl-[18px]">공고문 요건 {unseenNeeds}개 더 있음</Text>
        )}
        {/* 실패 사유 — 지금은 카드에 올리지 않는 판정이지만, 카드가 직접 보여 줘도 말이 되게 남긴다 */}
        {match.failed.slice(0, 2).map((x) => (
          <p key={x} className="flex items-start gap-1.5 text-[var(--text-subtle)]">
            <svg className="mt-[3px] h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
            </svg>
            <Text color="secondary">{x}</Text>
          </p>
        ))}
        {checkNote && (
          <Text as="p" display="block" color="secondary">{checkNote}</Text>
        )}
      </div>

      <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
        {item.basis && (
          <Text as="p" display="block" color="secondary" maxLines={1} hasTruncateTooltip={false}>
            근거: {item.basis}
          </Text>
        )}
        <div className="flex items-center justify-between">
          <Text color="secondary">
            {region || CONFIDENCE_NOTE[item.confidence]}
          </Text>
          <span className="flex items-center gap-0.5 text-[13px] font-bold text-[var(--text-subtle)] transition-colors group-hover:text-[var(--accent-dark)]">
            <Text color="inherit" weight="bold">{external ? "공고 보기" : "자세히"}</Text>
            <svg className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth={2.4} viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </span>
        </div>
      </div>
    </Card>
  );

  if (!href) return body;

  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="block h-full rounded-[var(--r-lg)]" aria-label={`${f.사업명} 공고 보기 (새 창)`}>
      {body}
    </a>
  ) : (
    <Link href={href} className="block h-full rounded-[var(--r-lg)]" aria-label={`${f.사업명} 자세히 보기`}>
      {body}
    </Link>
  );
}
