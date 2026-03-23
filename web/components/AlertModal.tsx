"use client";

import { useRouter } from "next/navigation";

interface AlertModalProps {
  onClose: () => void;
}

export default function AlertModal({ onClose }: AlertModalProps) {
  const router = useRouter();

  const handleSignup = () => { onClose(); router.push("/auth/signup"); };
  const handleLogin  = () => { onClose(); router.push("/auth/login"); };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />

      <div
        className="relative w-full max-w-sm p-6 rounded-2xl z-10"
        style={{
          background: "#111113",
          border: "1px solid rgba(255,255,255,0.10)",
          boxShadow: "0 24px 80px rgba(0,0,0,0.7)",
        }}
      >
        {/* 닫기 */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-zinc-600 hover:text-zinc-300 transition-colors"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        {/* 헤더 */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/20 flex items-center justify-center mx-auto mb-4">
            <svg className="w-6 h-6 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
            </svg>
          </div>
          <h2 className="text-lg font-semibold text-zinc-100 mb-1.5">맞춤 알림 받기</h2>
          <p className="text-sm text-zinc-500 leading-relaxed">
            관심 카테고리와 키워드를 설정하면<br />
            신규 지원사업 등록 시 바로 알려드립니다
          </p>
        </div>

        {/* 특징 */}
        <div className="space-y-2 mb-6">
          {[
            { icon: "📧", title: "이메일 알림", desc: "신규 정책을 즉시 전달" },
            { icon: "📱", title: "SMS 알림",   desc: "중요 혜택을 문자로" },
          ].map((item) => (
            <div
              key={item.title}
              className="flex items-center gap-3 p-3 rounded-xl"
              style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
            >
              <span className="text-lg">{item.icon}</span>
              <div>
                <p className="text-sm font-medium text-zinc-200">{item.title}</p>
                <p className="text-xs text-zinc-600">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>

        {/* 버튼 */}
        <div className="flex gap-2">
          <button
            onClick={handleLogin}
            className="flex-1 py-2.5 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
            style={{ border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.03)" }}
          >
            로그인
          </button>
          <button
            onClick={handleSignup}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-colors"
          >
            무료 회원가입
          </button>
        </div>
      </div>
    </div>
  );
}
