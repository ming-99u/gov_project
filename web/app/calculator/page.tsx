import Link from "next/link";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "계산기 모음 | 복지알리미",
  description:
    "퇴직금, 실업급여, 청약 가점, 건강보험료, 육아휴직 급여, 복지 자격 진단까지 — 생활에 필요한 계산기를 한곳에서 이용하세요.",
  keywords: ["퇴직금 계산기", "실업급여 계산기", "청약 가점", "건강보험료", "육아휴직 급여", "중위소득 계산기"],
};

const CALCULATORS = [
  {
    href: "/calculator/severance",
    emoji: "💼",
    title: "퇴직금 계산기",
    desc: "입사일·퇴사일·월급으로 퇴직금을 계산합니다",
    color: "#6366f1",
    bg: "#eef2ff",
    tag: "인기",
  },
  {
    href: "/calculator/unemployment",
    emoji: "📋",
    title: "실업급여 계산기",
    desc: "고용 기간·급여로 구직급여 일액과 총 수령액을 계산합니다",
    color: "#0891b2",
    bg: "#ecfeff",
    tag: "인기",
  },
  {
    href: "/calculator/apartment",
    emoji: "🏢",
    title: "청약 가점 계산기",
    desc: "무주택 기간·부양가족·청약통장으로 청약 가점을 계산합니다",
    color: "#059669",
    bg: "#ecfdf5",
    tag: "단가 높음",
  },
  {
    href: "/calculator/health-insurance",
    emoji: "🏥",
    title: "건강보험료 계산기",
    desc: "월 보수로 건강보험료·장기요양·고용보험료를 계산합니다",
    color: "#dc2626",
    bg: "#fef2f2",
    tag: null,
  },
  {
    href: "/calculator/parental-leave",
    emoji: "👶",
    title: "육아휴직 급여 계산기",
    desc: "통상임금으로 월별 육아휴직 급여 상·하한을 계산합니다",
    color: "#d97706",
    bg: "#fffbeb",
    tag: null,
  },
  {
    href: "/calculator/welfare",
    emoji: "📊",
    title: "복지 자격 진단",
    desc: "소득·가구원 수로 받을 수 있는 정부 지원사업을 찾아드립니다",
    color: "#2563eb",
    bg: "#eff6ff",
    tag: null,
  },
];

export default function CalculatorHubPage() {
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-3xl mx-auto px-4 py-10">

        {/* 헤더 */}
        <div className="text-center mb-10">
          <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200 text-slate-500 text-xs font-semibold px-3 py-1 rounded-full mb-4 shadow-sm">
            2025년 기준
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 mb-2">
            생활 계산기 모음
          </h1>
          <p className="text-slate-500 text-sm">
            퇴직금부터 청약 가점까지, 자주 쓰는 계산기를 한곳에서
          </p>
        </div>

        {/* 계산기 카드 그리드 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {CALCULATORS.map((c) => (
            <Link
              key={c.href}
              href={c.href}
              className="group bg-white rounded-2xl border border-slate-100 shadow-sm p-5 flex gap-4 items-start hover:shadow-md hover:-translate-y-0.5 transition-all duration-200"
            >
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl flex-shrink-0"
                style={{ backgroundColor: c.bg }}
              >
                {c.emoji}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-bold text-slate-900 text-sm group-hover:text-blue-600 transition-colors">
                    {c.title}
                  </span>
                  {c.tag && (
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                      style={{ backgroundColor: c.bg, color: c.color }}
                    >
                      {c.tag}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">{c.desc}</p>
              </div>
              <svg
                className="w-4 h-4 text-slate-300 group-hover:text-blue-400 flex-shrink-0 mt-1 transition-colors"
                fill="none" stroke="currentColor" viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </Link>
          ))}
        </div>

        {/* 안내 */}
        <p className="text-center text-xs text-slate-400 mt-8">
          모든 계산 결과는 참고용이며, 정확한 금액은 관련 기관에 문의하세요.
        </p>
      </div>
    </div>
  );
}
