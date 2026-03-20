"use client";

import { useSession } from "next-auth/react";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

const CATEGORIES = ["출산", "육아", "청년", "주거", "창업", "기타복지"];

const CATEGORY_COLORS: Record<string, string> = {
  출산: "#e91e8c",
  육아: "#10b981",
  청년: "#3b82f6",
  주거: "#f59e0b",
  창업: "#7c3aed",
  기타복지: "#64748b",
};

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

  // welcome 파라미터 감지
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("welcome") === "true") setShowWelcome(true);
  }, []);

  // 미로그인 시 리다이렉트
  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/login?callbackUrl=/mypage");
    }
    if (status !== "loading") {
      setLoading(false);
    }
  }, [status, router]);

  // 기존 설정 로드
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
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-gray-400">로딩 중...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* 온보딩 환영 모달 */}
      {showWelcome && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-7 z-10">
            <div className="text-center mb-6">
              <div className="text-5xl mb-3">🎉</div>
              <h2 className="text-xl font-bold text-gray-900 mb-1">가입을 환영합니다!</h2>
              <p className="text-sm text-gray-500">
                알림 설정을 완료하면 내 조건에 맞는<br />
                새 지원사업이 등록될 때마다 바로 알려드려요
              </p>
            </div>

            <div className="space-y-3 mb-6">
              <div className="flex items-start gap-3 p-3 bg-blue-50 rounded-xl">
                <span className="text-xl mt-0.5">🗂️</span>
                <div>
                  <p className="text-sm font-semibold text-gray-900">관심 카테고리 설정</p>
                  <p className="text-xs text-gray-500">출산·육아·청년·주거·창업 중 원하는 분야만 받을 수 있어요</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 bg-purple-50 rounded-xl">
                <span className="text-xl mt-0.5">🔍</span>
                <div>
                  <p className="text-sm font-semibold text-gray-900">키워드 필터</p>
                  <p className="text-xs text-gray-500">"청년도약계좌", "임대주택" 등 특정 키워드 포함된 사업만 알림</p>
                </div>
              </div>
              <div className="flex items-start gap-3 p-3 bg-green-50 rounded-xl">
                <span className="text-xl mt-0.5">📧</span>
                <div>
                  <p className="text-sm font-semibold text-gray-900">이메일 · SMS 알림</p>
                  <p className="text-xs text-gray-500">원하는 수신 방법을 선택하고 혜택을 놓치지 마세요</p>
                </div>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowWelcome(false)}
                className="flex-1 py-3 border border-gray-200 rounded-xl text-sm text-gray-500 hover:bg-gray-50 transition-colors"
              >
                나중에 하기
              </button>
              <button
                onClick={() => setShowWelcome(false)}
                className="flex-1 py-3 bg-blue-500 text-white rounded-xl text-sm font-semibold hover:bg-blue-600 transition-colors"
              >
                지금 설정하기 →
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-2xl mx-auto px-4 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">알림 설정</h1>
          <p className="text-sm text-gray-500 mt-1">
            관심 있는 지원사업 조건을 설정하면 맞춤 알림을 발송합니다
          </p>
        </div>

        {/* 관심 카테고리 */}
        <section className="bg-white rounded-2xl p-6 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-4">관심 카테고리</h2>
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((cat) => {
              const isSelected = setting.categories.includes(cat);
              const color = CATEGORY_COLORS[cat];
              return (
                <button
                  key={cat}
                  onClick={() => toggleCategory(cat)}
                  className={`px-4 py-2 rounded-full text-sm font-medium transition-all border ${
                    isSelected
                      ? "text-white border-transparent"
                      : "bg-gray-50 text-gray-600 border-gray-200 hover:border-gray-300"
                  }`}
                  style={isSelected ? { backgroundColor: color, borderColor: color } : {}}
                >
                  {cat}
                </button>
              );
            })}
          </div>
          {setting.categories.length === 0 && (
            <p className="text-xs text-gray-400 mt-3">
              선택하지 않으면 모든 카테고리의 알림을 받습니다
            </p>
          )}
        </section>

        {/* 키워드 필터 */}
        <section className="bg-white rounded-2xl p-6 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-2">키워드 필터</h2>
          <p className="text-xs text-gray-500 mb-3">
            쉼표로 구분하여 여러 키워드를 설정할 수 있습니다
          </p>
          <input
            type="text"
            value={setting.keywords}
            onChange={(e) => setSetting((p) => ({ ...p, keywords: e.target.value }))}
            placeholder="예: 아동수당, 청년도약계좌, 임대주택"
            className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
          />
        </section>

        {/* 최소 지원금액 */}
        <section className="bg-white rounded-2xl p-6 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-2">최소 지원금액</h2>
          <p className="text-xs text-gray-500 mb-3">
            설정한 금액 이상의 지원사업만 알림을 받습니다 (0 = 제한 없음)
          </p>
          <div className="flex items-center gap-3">
            <input
              type="number"
              value={setting.minAmount}
              onChange={(e) =>
                setSetting((p) => ({ ...p, minAmount: parseInt(e.target.value) || 0 }))
              }
              min={0}
              step={10}
              className="w-36 px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-300"
            />
            <span className="text-sm text-gray-500">만원 이상</span>
          </div>
        </section>

        {/* 수신 방법 */}
        <section className="bg-white rounded-2xl p-6 shadow-sm">
          <h2 className="font-semibold text-gray-900 mb-4">수신 방법</h2>
          <div className="space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="flex items-center gap-3">
                <span className="text-xl">📧</span>
                <div>
                  <p className="text-sm font-medium text-gray-900">이메일 알림</p>
                  <p className="text-xs text-gray-500">{session?.user?.email}</p>
                </div>
              </div>
              <button
                onClick={() => setSetting((p) => ({ ...p, emailOn: !p.emailOn }))}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  setting.emailOn ? "bg-blue-500" : "bg-gray-200"
                }`}
              >
                <span
                  className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${
                    setting.emailOn ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </label>

            <label className="flex items-center justify-between cursor-pointer">
              <div className="flex items-center gap-3">
                <span className="text-xl">📱</span>
                <div>
                  <p className="text-sm font-medium text-gray-900">SMS 알림</p>
                  <p className="text-xs text-gray-500">마이페이지에서 전화번호 등록 필요</p>
                </div>
              </div>
              <button
                onClick={() => setSetting((p) => ({ ...p, smsOn: !p.smsOn }))}
                className={`relative w-11 h-6 rounded-full transition-colors ${
                  setting.smsOn ? "bg-green-500" : "bg-gray-200"
                }`}
              >
                <span
                  className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform ${
                    setting.smsOn ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </label>
          </div>
        </section>

        {/* 저장 버튼 */}
        <div className="flex gap-3">
          <button
            onClick={save}
            disabled={saving}
            className="flex-1 py-4 bg-blue-500 text-white rounded-2xl font-semibold hover:bg-blue-600 disabled:opacity-50 transition-colors"
          >
            {saving ? "저장 중..." : "알림 설정 저장"}
          </button>
        </div>

        {saved && (
          <div className="text-center text-sm text-green-600 bg-green-50 py-3 rounded-xl">
            ✓ 알림 설정이 저장되었습니다
          </div>
        )}
      </main>
    </div>
  );
}
