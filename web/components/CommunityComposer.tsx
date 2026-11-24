"use client";

/**
 * 후기·질문 쓰기/고치기 폼 — 지원사업 상세와 게시판이 같이 쓴다.
 *
 * 로그인 확인은 부모(화면)가 한다. 여기서는 보내기만 하고, 검증·권한은 서버가 다시 본다
 * (POST /api/community/posts, PATCH /api/community/posts/[id]).
 */
import { useEffect, useState } from "react";
import {
  COMMUNITY_CATEGORIES, LIMITS, OUTCOME_CHOICES,
  type CommunityCategory,
} from "@/lib/community-rules";
import type { CommunityPost } from "@/lib/community-types";

interface Props {
  /** 지원사업 상세에서 쓰면 그 사업에 붙는다 */
  programId?: string | null;
  programName?: string | null;
  /** 게시판에서 쓸 때 — 지원사업을 검색해 고르거나 연결을 해제할 수 있다 (상세에서는 고정) */
  allowProgramChange?: boolean;
  defaultCategory?: CommunityCategory;
  /** 수정 모드 — 원래 글을 채워 넣는다 */
  editing?: CommunityPost | null;
  onSaved: (postId: string) => void;
  onCancel?: () => void;
}

interface PickedProgram {
  id: string;
  name: string;
  meta?: string;
}

const inputCls =
  "w-full rounded-xl border border-[var(--border)] bg-white px-3.5 py-2.5 text-[15px] text-[var(--text)] " +
  "outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/15";

export default function CommunityComposer({
  programId,
  programName,
  allowProgramChange = false,
  defaultCategory = "review",
  editing,
  onSaved,
  onCancel,
}: Props) {
  const [category, setCategory] = useState<CommunityCategory>(editing?.category ?? defaultCategory);
  const [title, setTitle] = useState(editing?.title ?? "");
  const [content, setContent] = useState(editing?.body ?? "");
  const [outcome, setOutcome] = useState(editing?.tips.outcome ?? "");
  const [duration, setDuration] = useState(editing?.tips.duration ?? "");
  const [docs, setDocs] = useState(editing?.tips.docs ?? "");
  const [program, setProgram] = useState<PickedProgram | null>(
    programId ? { id: programId, name: programName ?? "" } : null,
  );
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedProgram[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isReview = category === "review";

  // 지원사업 검색 — 두 글자부터, 250ms 쉬고 한 번만 (타이핑마다 부르지 않는다)
  useEffect(() => {
    const text = query.trim();
    if (!allowProgramChange || program || text.length < 2) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/programs?q=${encodeURIComponent(text)}&pageSize=8`, { signal: ctrl.signal });
        if (!res.ok) {
          setResults([]);
          return;
        }
        const data = (await res.json()) as { records?: { id: string; fields?: Record<string, unknown> }[] };
        setResults(
          (data.records ?? []).map((r) => ({
            id: r.id,
            name: String(r.fields?.사업명 ?? ""),
            meta: [r.fields?.시도, r.fields?.카테고리].filter(Boolean).map(String).join(" · "),
          })),
        );
      } catch {
        /* 중단·실패는 그냥 결과 없음 */
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, program, allowProgramChange]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 2) return setError("제목을 2자 이상 적어 주세요");
    if (content.trim().length < 10) return setError("내용을 10자 이상 적어 주세요");
    setBusy(true);
    try {
      const res = await fetch(editing ? `/api/community/posts/${editing.id}` : "/api/community/posts", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          title,
          content,
          tipOutcome: isReview ? outcome : null,
          tipDuration: isReview ? duration : null,
          tipDocs: isReview ? docs : null,
          ...(editing ? {} : { program_id: program?.id ?? null }),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error ?? "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요");
        return;
      }
      onSaved(editing?.id ?? data?.id ?? "");
    } catch {
      setError("저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-[var(--text)]">
          {editing ? "글 고치기" : "후기·질문 남기기"}
        </h3>
        {program?.name && !editing && (
          <span className="text-xs text-[var(--text-subtle)] line-clamp-1">{program.name}</span>
        )}
      </div>

      {/* 지원사업 연결 — 게시판에서만 바꿀 수 있다. 고르지 않으면 일반 후기·질문으로 올라간다 */}
      {allowProgramChange && !editing && (
        <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
          <p className="text-[13px] font-semibold text-[var(--text)]">
            지원사업 연결 <span className="font-normal text-[var(--text-subtle)]">— 선택. 하지 않으면 일반 후기·질문으로 올라가요</span>
          </p>
          {program ? (
            <div className="mt-2 flex items-center gap-2 rounded-xl border border-[var(--accent-border)] bg-white px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[var(--accent-dark)]">
                {program.name || "선택한 지원사업"}
              </span>
              <button
                type="button"
                onClick={() => { setProgram(null); setQuery(""); }}
                className="shrink-0 text-[12.5px] text-[var(--text-muted)] underline underline-offset-2"
              >
                연결 해제
              </button>
            </div>
          ) : (
            <>
              <input
                className={`${inputCls} mt-2`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="사업명으로 찾기 — 예: 청년 월세"
                aria-label="지원사업 검색"
              />
              {query.trim().length >= 2 && (
                <ul className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-[var(--border)] bg-white">
                  {searching && <li className="px-3 py-2 text-[13px] text-[var(--text-subtle)]">찾는 중…</li>}
                  {!searching && results.length === 0 && (
                    <li className="px-3 py-2 text-[13px] text-[var(--text-subtle)]">검색 결과가 없어요. 이름을 짧게 적어 보세요.</li>
                  )}
                  {results.map((r) => (
                    <li key={r.id} className="border-t border-[var(--border)] first:border-t-0">
                      <button
                        type="button"
                        onClick={() => { setProgram(r); setQuery(""); }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[var(--surface-subtle)]"
                      >
                        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[var(--text)]">{r.name}</span>
                        {r.meta && <span className="shrink-0 text-[12px] text-[var(--text-subtle)]">{r.meta}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {COMMUNITY_CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            onClick={() => setCategory(c.value)}
            aria-pressed={category === c.value}
            className={`rounded-full border px-3.5 py-2 text-[13.5px] font-semibold transition-colors ${
              category === c.value
                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-dark)]"
                : "border-[var(--border)] bg-white text-[var(--text-muted)] hover:border-[var(--border-strong)]"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-[var(--text-subtle)]">
        {COMMUNITY_CATEGORIES.find((c) => c.value === category)?.hint}
      </p>

      <label className="mt-4 block text-[13px] font-semibold text-[var(--text)]" htmlFor="community-title">제목</label>
      <input
        id="community-title"
        className={`${inputCls} mt-1.5`}
        value={title}
        maxLength={LIMITS.title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={isReview ? "예: 서울 청년월세 지원, 3주 만에 입금됐어요" : "궁금한 점을 한 줄로"}
      />

      <label className="mt-3 block text-[13px] font-semibold text-[var(--text)]" htmlFor="community-content">내용</label>
      <textarea
        id="community-content"
        className={`${inputCls} mt-1.5 min-h-[132px] leading-relaxed`}
        value={content}
        maxLength={LIMITS.content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={
          isReview
            ? "언제 신청했고, 무엇이 걸렸고, 어떻게 해결했는지 적어 주세요. 금액·자격은 공식 공고와 다를 수 있어요."
            : "상황(지역·나이·가구)을 함께 적으면 답을 받기 쉬워요."
        }
      />
      <p className="mt-1 text-right text-xs text-[var(--text-subtle)]">{content.length}/{LIMITS.content}</p>

      {isReview && (
        <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
          <p className="text-[13px] font-semibold text-[var(--text)]">실전 꿀팁 <span className="font-normal text-[var(--text-subtle)]">— 비워도 돼요</span></p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {OUTCOME_CHOICES.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setOutcome(outcome === o ? "" : o)}
                aria-pressed={outcome === o}
                className={`rounded-full border px-3 py-1.5 text-[13px] ${
                  outcome === o
                    ? "border-[var(--accent)] bg-white font-semibold text-[var(--accent-dark)]"
                    : "border-[var(--border)] bg-white text-[var(--text-muted)]"
                }`}
              >
                {o}
              </button>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              className={inputCls}
              value={duration}
              maxLength={LIMITS.tip}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="소요기간 — 예: 신청부터 입금까지 3주"
              aria-label="소요기간"
            />
            <input
              className={inputCls}
              value={docs}
              maxLength={LIMITS.tip}
              onChange={(e) => setDocs(e.target.value)}
              placeholder="막혔던 서류·팁 — 예: 재직증명서 최근 1개월"
              aria-label="막혔던 서류·팁"
            />
          </div>
        </div>
      )}

      {error && <p role="alert" className="mt-3 rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-[13px] text-[var(--danger)]">{error}</p>}

      <div className="mt-4 flex items-center gap-2">
        <button type="submit" disabled={busy} className="btn btn-primary disabled:opacity-60">
          {busy ? "저장 중…" : editing ? "수정 저장" : "등록하기"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn btn-secondary">취소</button>
        )}
        <span className="ml-auto text-xs text-[var(--text-subtle)]">작성자 이름은 김○○ 처럼 가려서 보여요</span>
      </div>
    </form>
  );
}
