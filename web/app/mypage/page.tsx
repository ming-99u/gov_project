"use client";

import { useSession } from "next-auth/react";
import BookmarkList from "@/components/BookmarkList";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { safeRedirect } from "@/lib/safe-url";
import { CATEGORIES, CATEGORY_COLORS } from "@/lib/constants";

interface AlertSetting {
  categories: string[];
  keywords: string;
  minAmount: number;
  emailOn: boolean;
  smsOn: boolean;
}

export default function MyPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const [setting, setSetting] = useState<AlertSetting>({
    categories: [],
    keywords: "",
    minAmount: 0,
    emailOn: true,
    smsOn: false,
  });
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);
  const [afterWelcome, setAfterWelcome] = useState("/");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("welcome") === "true") {
      setShowWelcome(true);
      setAfterWelcome(safeRedirect(params.get("next")));
      // 새로고침해도 환영 창이 다시 뜨지 않게 주소에서 지운다
      window.history.replaceState(null, "", "/mypage");
    }
  }, []);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/login?callbackUrl=/mypage");
    }
    if (status !== "loading") {
      setLoading(false);
    }
  }, [status, router]);

  useEffect(() => {
    if (status !== "authenticated") return;
    setLoading(true);
    fetch("/api/alert")
      .then((r) => r.json())
      .then((d) => {
        if (d.setting) setSetting(d.setting);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [status]);

  const toggleCategory = (cat: string) => {
    setSetting((prev) => ({
      ...prev,
      categories: prev.categories.includes(cat)
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat],
    }));
  };

  const save = async () => {
    setSaving(true);
    await fetch("/api/alert", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(setting),
    });
    setSaved(true);
    setSaving(false);
    setTimeout(() => setSaved(false), 3000);
  };

  if (status === "loading" || loading) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex items-center justify-center">
        <div className="text-[var(--text-subtle)] text-sm">로딩 중...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {/* 환영 모달 */}
      {showWelcome && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-[var(--text)]/40 backdrop-blur-sm" />
          <div className="relative bg-white rounded-2xl w-full max-w-md p-7 z-10 shadow-2xl border border-[var(--border)]">
            <div className="text-center mb-6">
              <div className="text-4xl mb-3">🎉</div>
              <h2 className="text-lg font-semibold text-[var(--text)] mb-1.5">가입을 환영합니다!</h2>
              <p className="text-sm text-[var(--text-muted)]">
                알림 설정을 완료하면 내 조건에 맞는<br />새 지원사업이 등록될 때 바로 알려드려요
              </p>
            </div>
            <div className="space-y-2 mb-6">
              {[
                { e: "🗂️", t: "관심 카테고리 설정", d: "원하는 분야만 골라서 받을 수 있어요" },
                { e: "🔍", t: "키워드 필터",        d: "특정 키워드 포함된 사업만 알림" },
                { e: "📧", t: "이메일 · SMS 알림",  d: "원하는 수신 방법 선택" },
              ].map((item) => (
                <div key={item.t} className="flex items-start gap-3 p-3 rounded-xl bg-[var(--bg)] border border-[var(--border)]">
                  <span className="text-lg mt-0.5">{item.e}</span>
                  <div>
                    <p className="text-sm font-medium text-[var(--text)]">{item.t}</p>
                    <p className="text-xs text-[var(--text-subtle)]">{item.d}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setShowWelcome(false); router.push(afterWelcome); }}
                className="flex-1 py-2.5 rounded-xl text-sm text-[var(--text-muted)] hover:text-[var(--text)] border border-[var(--border)] hover:bg-[var(--bg)] transition-all">
                나중에 하기
              </button>
              <button onClick={() => setShowWelcome(false)}
                className="flex-1 py-2.5 bg-[var(--text)] hover:bg-[var(--text)] text-white rounded-xl text-sm font-semibold transition-colors shadow-sm">
                지금 설정하기 →
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-xl mx-auto px-4 py-8 space-y-4">
        <div className="mb-6">
          <h1 className="text-xl font-semibold text-[var(--text)]">찜·알림 설정</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">찜한 지원의 마감과, 관심 조건에 맞는 새 지원을 알려드려요</p>
        </div>

        {/* 찜한 지원 — 마감 임박 알림 대상 */}
        <BookmarkList />

        {/* 관심 카테고리 */}
        <section className="bg-white rounded-2xl p-5 border border-[var(--border)] shadow-sm">
          <h2 className="text-sm font-semibold text-[var(--text)] mb-4">관심 카테고리</h2>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => {
              const isSelected = setting.categories.includes(cat);
              const color = CATEGORY_COLORS[cat];
              return (
                <button key={cat} onClick={() => toggleCategory(cat)}
                  className="px-4 py-1.5 rounded-full text-sm font-medium transition-all"
                  style={isSelected
                    ? { backgroundColor: `${color}15`, color, border: `1px solid ${color}35` }
                    : { background: "var(--bg)", color: "var(--text-muted)", border: "1px solid var(--border)" }
                  }>
                  {cat}
                </button>
              );
            })}
          </div>
          {setting.categories.length === 0 && (
            <p className="text-xs text-[var(--text-subtle)] mt-3">선택하지 않으면 모든 카테고리의 알림을 받습니다</p>
          )}
        </section>

        {/* 키워드 */}
        <section className="bg-white rounded-2xl p-5 border border-[var(--border)] shadow-sm">
          <h2 className="text-sm font-semibold text-[var(--text)] mb-1.5">키워드 필터</h2>
          <p className="text-xs text-[var(--text-subtle)] mb-3">쉼표로 구분하여 여러 키워드를 설정할 수 있습니다</p>
          <input type="text" value={setting.keywords}
            onChange={(e) => setSetting((p) => ({ ...p, keywords: e.target.value }))}
            placeholder="예: 아동수당, 청년도약계좌, 임대주택"
            className="w-full px-4 py-3 rounded-xl text-sm text-[var(--text)] placeholder-stone-400 bg-white border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all" />
        </section>

        {/* 최소금액 */}
        <section className="bg-white rounded-2xl p-5 border border-[var(--border)] shadow-sm">
          <h2 className="text-sm font-semibold text-[var(--text)] mb-1.5">최소 지원금액</h2>
          <p className="text-xs text-[var(--text-subtle)] mb-3">설정한 금액 이상의 지원사업만 알림 받습니다 (0 = 제한 없음)</p>
          <div className="flex items-center gap-3">
            <input type="number" value={setting.minAmount}
              onChange={(e) => setSetting((p) => ({ ...p, minAmount: parseInt(e.target.value) || 0 }))}
              min={0} step={10}
              className="w-32 px-4 py-2.5 rounded-xl text-sm text-[var(--text)] bg-white border border-[var(--border)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]/20 focus:border-[var(--accent)] transition-all" />
            <span className="text-sm text-[var(--text-muted)]">만원 이상</span>
          </div>
        </section>

        {/* 수신 방법 */}
        <section className="bg-white rounded-2xl p-5 border border-[var(--border)] shadow-sm">
          <h2 className="text-sm font-semibold text-[var(--text)] mb-4">수신 방법</h2>
          <div className="space-y-4">
            {[
              { icon: "📧", label: "이메일 알림", sub: session?.user?.email, key: "emailOn" as const, activeColor: "#8B5E3C" },
              { icon: "📱", label: "SMS 알림", sub: "전화번호 등록 필요", key: "smsOn" as const, activeColor: "#5A8A5A" },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-lg">{item.icon}</span>
                  <div>
                    <p className="text-sm font-medium text-[var(--text)]">{item.label}</p>
                    <p className="text-xs text-[var(--text-subtle)]">{item.sub}</p>
                  </div>
                </div>
                <button
                  onClick={() => setSetting((p) => ({ ...p, [item.key]: !p[item.key] }))}
                  className="relative rounded-full transition-colors flex-shrink-0"
                  style={{
                    backgroundColor: setting[item.key] ? item.activeColor : "var(--border)",
                    width: "2.5rem",
                    height: "1.375rem",
                  }}
                >
                  <span
                    className="absolute top-0.5 w-4 h-4 bg-white rounded-full shadow-sm transition-transform"
                    style={{ transform: setting[item.key] ? "translateX(1.125rem)" : "translateX(0.125rem)" }}
                  />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* 저장 */}
        <button onClick={save} disabled={saving}
          className="w-full py-3.5 bg-[var(--text)] hover:bg-[var(--text)] text-white rounded-2xl text-sm font-semibold disabled:opacity-50 transition-colors shadow-sm">
          {saving ? "저장 중..." : "알림 설정 저장"}
        </button>

        {saved && (
          <div className="text-center text-xs text-[var(--accent-dark)] py-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)]">
            ✓ 알림 설정이 저장되었습니다
          </div>
        )}
      </main>
    </div>
  );
}
