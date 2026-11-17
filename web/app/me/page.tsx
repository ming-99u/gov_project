"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import ProfileForm, { type ProfileDraft } from "@/components/ProfileForm";
import { koreanAge } from "@/lib/age";
import MatchCard, { type MatchItem } from "@/components/MatchCard";
import { CONDITION_LABELS, withoutSensitive, type ConditionKey } from "@/lib/eligibility";

const EMPTY: ProfileDraft = {
  householdSize: 1,
  birthDate: null,
  monthlyIncome: null,
  region: null,
  district: null,
  conditions: [],
};

/** 로그인 없이도 써볼 수 있도록 브라우저에 임시 보관 */
const LOCAL_KEY = "bokji.profile.draft";

function loadLocal(): ProfileDraft | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : null;
  } catch {
    return null;
  }
}

function saveLocal(p: ProfileDraft) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(p));
  } catch {
    /* 시크릿 모드 등 — 저장 실패는 무시 */
  }
}

function toQuery(p: ProfileDraft): string {
  const sp = new URLSearchParams();
  sp.set("household", String(p.householdSize));
  if (p.birthDate) sp.set("birth", p.birthDate);
  if (p.monthlyIncome !== null) sp.set("income", String(p.monthlyIncome));
  if (p.region) sp.set("region", p.region);
  if (p.conditions.length) sp.set("cond", p.conditions.join(","));
  return sp.toString();
}

/** 확인 필요 목록에서 먼저 보이는 건수 */
const MAYBE_FIRST = 6;

export default function MyConditionsPage() {
  const { status } = useSession();
  const isAuthed = status === "authenticated";

  const [draft, setDraft] = useState<ProfileDraft>(EMPTY);
  const [editing, setEditing] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<MatchItem[] | null>(null);
  const [ratio, setRatio] = useState<number | null>(null);

  // 저장된 프로필 → 없으면 로컬 초안
  useEffect(() => {
    if (status === "loading") return;
    let cancelled = false;

    (async () => {
      if (isAuthed) {
        try {
          const res = await fetch("/api/profile");
          if (res.ok) {
            const { profile } = await res.json();
            if (profile && !cancelled) {
              setDraft({ ...EMPTY, ...profile });
              setEditing(false);
              return;
            }
          }
        } catch {
          /* 아래 로컬 초안으로 진행 */
        }
      }
      const local = loadLocal();
      if (local && !cancelled) {
        setDraft(local);
        setEditing(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [status, isAuthed]);

  const runMatch = useCallback(async (p: ProfileDraft) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/match?${toQuery(p)}`);
      if (!res.ok) throw new Error(`match ${res.status}`);
      const data = await res.json();
      setItems(data.results ?? []);
      setRatio(data.incomeRatio ?? null);
    } catch (e) {
      console.error("매칭 실패:", e);
      setError("결과를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.");
      setItems(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // 조건이 준비되면 자동으로 결과를 가져온다
  useEffect(() => {
    if (!editing) runMatch(draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const handleSubmit = async () => {
    // 건강 관련 조건은 별도 동의가 있을 때만 저장·매칭에 쓴다 (서버도 같은 규칙으로 한 번 더 거른다)
    const toSave: ProfileDraft = draft.sensitiveConsent
      ? draft
      : { ...draft, conditions: withoutSensitive(draft.conditions) };
    if (toSave !== draft) setDraft(toSave);
    saveLocal(toSave);
    setSaving(true);
    if (isAuthed) {
      try {
        await fetch("/api/profile", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(toSave),
        });
      } catch (e) {
        console.error("프로필 저장 실패:", e);
      }
    }
    setSaving(false);
    setEditing(false);
    runMatch(toSave);
  };

  const likely = items?.filter((i) => i.match.verdict === "likely") ?? [];
  const maybe = items?.filter((i) => i.match.verdict === "maybe") ?? [];

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {/* 헤더 */}
      <section className="border-b border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto max-w-5xl px-4 pb-8 pt-10 sm:pt-14">
          <span className="eyebrow">내 조건</span>
          <h1 className="display mt-3 text-[var(--text)]">
            받을 수 있는 것만
            <br />
            골라서 보기
          </h1>
          <p className="lead mt-4">
            나이·소득·가구 상황을 한 번 입력하면, 조건에 맞는 지원사업만 추려서 보여드립니다.
            정부 사이트를 하나씩 돌며 자격을 확인하지 않아도 됩니다.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-4 py-8">
        {/* 조건 입력 / 요약 */}
        {editing ? (
          <div className="card mx-auto max-w-2xl p-6 sm:p-8">
            <ProfileForm
              value={draft}
              onChange={setDraft}
              onSubmit={handleSubmit}
              saving={saving}
            />
          </div>
        ) : (
          <div className="card mb-8 flex flex-wrap items-center gap-x-5 gap-y-2 p-4 sm:px-5">
            <Summary label="가구" value={`${draft.householdSize}인`} />
            {koreanAge(draft.birthDate) !== null && (
              <Summary label="나이" value={`만 ${koreanAge(draft.birthDate)}세`} />
            )}
            {ratio !== null && <Summary label="소득" value={`중위 ${ratio}%`} />}
            {draft.region && <Summary label="지역" value={draft.region} />}
            {draft.conditions.length > 0 && (
              <Summary
                label="조건"
                value={draft.conditions
                  .map((c) => CONDITION_LABELS[c as ConditionKey])
                  .join(" · ")}
              />
            )}
            <button
              onClick={() => setEditing(true)}
              className="btn btn-secondary ml-auto h-8 px-3 text-[13.5px]"
            >
              조건 수정
            </button>
          </div>
        )}

        {/* 알림 안내 — 설정은 찜·알림 화면 한곳에서 */}
        {!editing && isAuthed && (
          <Link
            href="/mypage"
            className="mb-8 -mt-4 flex items-center gap-3 rounded-[var(--r-md)] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-[14px] text-[var(--text)] transition-colors hover:border-[var(--accent)]"
          >
            <span aria-hidden="true">🔔</span>
            <span className="flex-1">이 조건에 맞는 새 지원이 올라오면 알림으로 받아보세요.</span>
            <span className="shrink-0 font-semibold text-[var(--accent)]">알림 설정 →</span>
          </Link>
        )}

        {/* 결과 */}
        {!editing && (
          <>
            {loading && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-[var(--r-lg)] border border-[var(--border)] bg-[var(--surface)] p-5"
                    style={{ height: "230px" }}
                  >
                    <div className="skeleton-shimmer mb-3 h-4 w-16" />
                    <div className="skeleton-shimmer mb-2 h-4 w-4/5" />
                    <div className="skeleton-shimmer mb-4 h-4 w-2/5" />
                    <div className="skeleton-shimmer h-3 w-full" />
                  </div>
                ))}
              </div>
            )}

            {error && (
              <div className="card border border-[var(--danger-border)] bg-[var(--danger-soft)] p-5 text-[14px] text-[var(--danger)]">
                {error}
              </div>
            )}

            {!loading && !error && items && (
              <>
                {likely.length > 0 && (
                  <section className="mb-10">
                    <div className="section-head">
                      <h2>조건 충족</h2>
                      <span className="text-[13px] tabular-nums text-[var(--text-subtle)]">
                        {likely.length}건
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {likely.map((item, i) => (
                        <MatchCard key={`${item.program.id}-${i}`} item={item} />
                      ))}
                    </div>
                  </section>
                )}

                {maybe.length > 0 && (
                  <section className="mb-10">
                    <div className="section-head">
                      <h2>확인 필요</h2>
                      <span className="text-[13px] tabular-nums text-[var(--text-subtle)]">
                        {maybe.length}건
                      </span>
                    </div>
                    <p className="mb-4 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                      공고문에서 자격 요건을 모두 읽어내지 못했거나, 입력하지 않은 항목이 있는
                      사업입니다. 해당될 수도 있으니 공고를 직접 확인해보세요.
                    </p>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {maybe.slice(0, MAYBE_FIRST).map((item, i) => (
                        <MatchCard key={`${item.program.id}-${i}`} item={item} />
                      ))}
                    </div>
                    {/* 확인 필요는 길다(휴대폰에서 1만 px) — 점수 높은 것만 먼저, 나머지는 접어 둔다 */}
                    {maybe.length > MAYBE_FIRST && (
                      <details className="mt-4">
                        <summary className="btn btn-secondary w-full cursor-pointer list-none">
                          나머지 {maybe.length - MAYBE_FIRST}건 더 보기
                        </summary>
                        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                          {maybe.slice(MAYBE_FIRST).map((item, i) => (
                            <MatchCard key={`${item.program.id}-${i}`} item={item} />
                          ))}
                        </div>
                      </details>
                    )}
                  </section>
                )}

                {items.length === 0 && (
                  <div className="card p-10 text-center">
                    <p className="text-[15px] font-semibold text-[var(--text)]">
                      조건에 맞는 사업을 찾지 못했습니다
                    </p>
                    <p className="mx-auto mt-2 max-w-md text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                      조건을 조금 넓혀보시거나, 전체 목록에서 직접 찾아보세요.
                      매일 새 공고가 올라옵니다.
                    </p>
                    <div className="mt-5 flex justify-center gap-2">
                      <button onClick={() => setEditing(true)} className="btn btn-secondary">
                        조건 수정
                      </button>
                      <Link href="/" className="btn btn-primary">
                        전체 목록 보기
                      </Link>
                    </div>
                  </div>
                )}

                {/* 정확성에 대한 정직한 안내 — 신뢰의 근거 */}
                <div className="mt-10 rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-[13px] leading-relaxed text-[var(--text-muted)]">
                  이 결과는 공고문에 적힌 자격 요건을 자동으로 읽어 대조한 <b className="text-[var(--text)]">추정</b>입니다.
                  최종 자격은 기관 심사로 결정되므로, 신청 전 각 사업의 공식 공고를 반드시 확인해주세요.
                  {!isAuthed && (
                    <>
                      {" "}
                      <Link href="/auth/signup" className="font-semibold text-[var(--accent-dark)] underline underline-offset-2">
                        가입
                      </Link>
                      하시면 조건을 저장해두고 새 공고가 열릴 때 알림을 받을 수 있습니다.
                    </>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="text-[13px] font-semibold uppercase tracking-[0.07em] text-[var(--text-subtle)]">
        {label}
      </span>
      <span className="text-[14px] font-bold text-[var(--text)]">{value}</span>
    </span>
  );
}
