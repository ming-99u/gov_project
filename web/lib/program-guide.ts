/**
 * 지원사업 상세 해설(programs.guide) — 2차 가공 때 채우는 선택 필드.
 *
 * 규격은 docs/refine-rules.md 6항과 같다. DB 값은 사람이 아닌 가공 파이프라인이 넣으므로
 * 화면에 쓰기 전에 모양·길이를 한 번 거른다 (이상한 값은 버리고, 비면 해당 칸을 숨긴다).
 */
import { plainText } from "./site";

export interface ProgramGuide {
  /** 상단 4문장 — 누가 · 얼마 · 언제 · 어디서 */
  quick?: { who?: string; amount?: string; when?: string; where?: string };
  /** 자격 체크리스트 (질문형) */
  checklist?: string[];
  /** 필요 서류 */
  documents?: string[];
  /** 자주 하는 실수 */
  mistakes?: string[];
  /** 유사 제도 비교 */
  compare?: { name: string; diff: string; slug?: string }[];
  faq?: { q: string; a: string }[];
}

const str = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const t = plainText(v);
  return t ? t.slice(0, max) : undefined;
};

const list = (v: unknown, max: number, each: number): string[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = v.map((x) => str(x, each)).filter((x): x is string => !!x).slice(0, max);
  return out.length ? out : undefined;
};

/** DB jsonb → 화면용. 쓸 만한 내용이 하나도 없으면 null */
export function parseGuide(raw: unknown): ProgramGuide | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const g = raw as Record<string, unknown>;
  const q = (g.quick && typeof g.quick === "object" ? g.quick : {}) as Record<string, unknown>;
  const quick = { who: str(q.who, 200), amount: str(q.amount, 200), when: str(q.when, 200), where: str(q.where, 200) };
  const hasQuick = Object.values(quick).filter(Boolean).length >= 3; // 4문장 중 3개 이상일 때만

  const compare = Array.isArray(g.compare)
    ? g.compare
        .map((c) => {
          const o = (c ?? {}) as Record<string, unknown>;
          const name = str(o.name, 60);
          const diff = str(o.diff, 300);
          const slug = typeof o.slug === "string" && /^[\w가-힣-]{1,200}$/.test(o.slug) ? o.slug : undefined;
          return name && diff ? { name, diff, ...(slug ? { slug } : {}) } : null;
        })
        .filter((c): c is NonNullable<typeof c> => !!c)
        .slice(0, 4)
    : [];

  const faq = Array.isArray(g.faq)
    ? g.faq
        .map((f) => {
          const o = (f ?? {}) as Record<string, unknown>;
          const qq = str(o.q, 120);
          const a = str(o.a, 600);
          return qq && a ? { q: qq, a } : null;
        })
        .filter((f): f is NonNullable<typeof f> => !!f)
        .slice(0, 10)
    : [];

  const guide: ProgramGuide = {
    ...(hasQuick ? { quick } : {}),
    checklist: list(g.checklist, 8, 150),
    documents: list(g.documents, 10, 120),
    mistakes: list(g.mistakes, 5, 250),
    ...(compare.length ? { compare } : {}),
    ...(faq.length ? { faq } : {}),
  };
  const filled = Object.values(guide).some((v) => v !== undefined);
  return filled ? guide : null;
}
