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

/** 제외된 사업 — API 가 이유와 함께 돌려준다 (app/api/match/route.ts) */
interface ExcludedItem {
  id: string;
  slug: string | null;
  name: string;
  category: string | null;
  region: string | null;
  district: string | null;
  reason: string;
  reasons: string[];
}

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
  // 시군구는 시도를 고른 뒤에만 의미가 있다 — 서버도 같은 규칙으로 자른다
  if (p.region && p.district) sp.set("district", p.district);
  if (p.conditions.length) sp.set("cond", p.conditions.join(","));
  return sp.toString();
}

/** 확인 필요 목록에서 묶음마다 먼저 보이는 건수 */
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
  const [excluded, setExcluded] = useState<ExcludedItem[]>([]);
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
      setExcluded(data.excluded ?? []);
      setRatio(data.incomeRatio ?? null);
    } catch (e) {
      console.error("매칭 실패:", e);
      setError("결과를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.");
      setItems(null);
      setExcluded([]);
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
  // '확인 필요'를 세 갈래로 — 사용자가 다음에 할 일이 갈래마다 다르다 (lib/eligibility.ts checkKind)
  const maybeNoData = maybe.filter((i) => i.match.checkKind === "no_data");
  const maybeNeedInput = maybe.filter((i) => i.match.checkKind === "need_input");
  const maybeNeedsCheck = maybe.filter((i) => i.match.checkKind === "needs_check");

  /** 내가 비워 둔 항목 — 있으면 "이걸 넣으면 판정된다"고 말할 수 있다 */
  const missing = [
    draft.monthlyIncome === null ? "소득" : null,
    draft.birthDate === null ? "나이" : null,
    draft.region && !draft.district ? "시군구" : null,
  ].filter((x): x is string => !!x);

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
            {draft.region && (
              <Summary
                label="지역"
                value={[draft.region, draft.district].filter(Boolean).join(" ")}
              />
            )}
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
                {/* 요약 — 셋을 한 줄에. 제외도 숫자로 보여야 "내가 왜 못 보는지"가 남지 않는다 */}
                <div className="mb-6 rounded-[var(--r-lg)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
                  <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                    <Stat label="조건 충족" value={likely.length} tone="accent" />
                    <span aria-hidden="true" className="text-[var(--text-subtle)]">
                      ·
                    </span>
                    <Stat label="확인 필요" value={maybe.length} />
                    <span aria-hidden="true" className="text-[var(--text-subtle)]">
                      ·
                    </span>
                    <Stat label="제외" value={excluded.length} />
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-subtle)]">
                    같은 조건을 공고문에 적힌 자격 요건과 하나씩 대조한 결과예요. 공고문에만 적힌
                    요건은 자동으로 판정하지 못합니다.
                  </p>
                </div>

                {likely.length > 0 && (
                  <section className="mb-10">
                    <div className="section-head">
                      <h2>조건 충족</h2>
                      <span className="text-[13px] tabular-nums text-[var(--text-subtle)]">
                        {likely.length}건
                      </span>
                    </div>
                    <p className="mb-4 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                      입력한 조건을 공고문 요건과 대조해 모두 넘긴 사업입니다.
                    </p>
                    <CardGrid items={likely} />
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
                    <p className="mb-5 text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                      아직 판정을 마치지 못한 사업입니다. 이유가 세 가지라, 할 일도 세 갈래로
                      나눠 두었습니다.
                    </p>

                    {maybeNeedInput.length > 0 && (
                      <MaybeGroup
                        title="내 정보를 넣으면 판정할 수 있어요"
                        hint={
                          missing.length > 0
                            ? `${missing.join("·")}를 넣으면 이 ${maybeNeedInput.length}건을 바로 판정할 수 있어요.`
                            : "비워 둔 항목을 넣으면 판정이 끝납니다."
                        }
                        items={maybeNeedInput}
                        onEdit={() => setEditing(true)}
                      />
                    )}

                    {maybeNeedsCheck.length > 0 && (
                      <MaybeGroup
                        title="공고문 요건을 직접 확인하세요"
                        hint="나이·소득처럼 숫자로 적히지 않은 요건(진단·자격증·거주 기간 등)이 있어 자동으로 판정하지 않았습니다. 카드에 적힌 공고문 요건을 확인해보세요."
                        items={maybeNeedsCheck}
                      />
                    )}

                    {maybeNoData.length > 0 && (
                      <MaybeGroup
                        title="공고문 자격 요건을 읽지 못했어요"
                        hint="공고문에서 자격 요건을 구조화해 뽑아내지 못한 사업입니다. 해당될 수도 있으니 관심 가는 사업은 직접 확인해보세요. (매일 새로 가공하면서 채워집니다)"
                        items={maybeNoData}
                      />
                    )}
                  </section>
                )}

                {(excluded.length > 0 || items.length === 0) && (
                  <div className="mb-10">
                    {items.length === 0 && (
                      <div className="card p-10 text-center">
                        <p className="text-[15px] font-semibold text-[var(--text)]">
                          조건에 맞는 사업을 찾지 못했습니다
                        </p>
                        <p className="mx-auto mt-2 max-w-md text-[13.5px] leading-relaxed text-[var(--text-muted)]">
                          조건을 조금 넓혀보시거나, 전체 목록에서 직접 찾아보세요. 매일 새 공고가
                          올라옵니다.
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

                    {excluded.length > 0 && (
                      <details className="mt-6 rounded-[var(--r-lg)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                          <span className="text-[14.5px] font-bold text-[var(--text)]">
                            제외된 사업과 이유 보기
                          </span>
                          <span className="shrink-0 text-[13px] tabular-nums text-[var(--text-subtle)]">
                            {excluded.length}건
                          </span>
                        </summary>
                        <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--text-muted)]">
                          내 조건과 맞지 않아 뺀 사업입니다. 나이·소득·거주 지역이 바뀌면 다시
                          해당될 수 있으니, 조건을 고친 뒤 다시 확인해보세요.
                        </p>
                        <ul className="mt-2 divide-y divide-[var(--border)]">
                          {excluded.map((x) => (
                            <li
                              key={x.id}
                              className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 py-2.5"
                            >
                              {x.slug ? (
                                <Link
                                  href={`/post/${encodeURIComponent(x.slug)}`}
                                  className="text-[14px] font-semibold text-[var(--text)] underline-offset-2 hover:underline"
                                >
                                  {x.name}
                                </Link>
                              ) : (
                                <span className="text-[14px] font-semibold text-[var(--text)]">
                                  {x.name}
                                </span>
                              )}
                              <span className="text-[13px] text-[var(--text-muted)]">{x.reason}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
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

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "accent";
}) {
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="text-[13px] font-semibold text-[var(--text-subtle)]">{label}</span>
      <span
        className={
          tone === "accent"
            ? "text-[17px] font-extrabold tabular-nums text-[var(--accent-dark)]"
            : "text-[17px] font-extrabold tabular-nums text-[var(--text)]"
        }
      >
        {value}
      </span>
      <span className="text-[12.5px] text-[var(--text-subtle)]">건</span>
    </span>
  );
}

function CardGrid({ items }: { items: MatchItem[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item, i) => (
        <MatchCard key={`${item.program.id}-${i}`} item={item} />
      ))}
    </div>
  );
}

/** 확인 필요 한 갈래 — 이유 설명 + (필요하면) 조건 수정 CTA + 카드. 길면 접어 둔다 */
function MaybeGroup({
  title,
  hint,
  items,
  onEdit,
}: {
  title: string;
  hint: string;
  items: MatchItem[];
  onEdit?: () => void;
}) {
  return (
    <div className="mb-8">
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h3 className="text-[15px] font-bold text-[var(--text)]">{title}</h3>
        <span className="text-[13px] tabular-nums text-[var(--text-subtle)]">{items.length}건</span>
      </div>
      <p className="mb-3 text-[13px] leading-relaxed text-[var(--text-muted)]">{hint}</p>
      {onEdit && (
        <button onClick={onEdit} className="btn btn-secondary mb-4 h-8 px-3 text-[13px]">
          조건 수정하고 다시 보기
        </button>
      )}
      <CardGrid items={items.slice(0, MAYBE_FIRST)} />
      {items.length > MAYBE_FIRST && (
        <details className="mt-4">
          <summary className="btn btn-secondary w-full cursor-pointer list-none">
            나머지 {items.length - MAYBE_FIRST}건 더 보기
          </summary>
          <div className="mt-4">
            <CardGrid items={items.slice(MAYBE_FIRST)} />
          </div>
        </details>
      )}
    </div>
  );
}
