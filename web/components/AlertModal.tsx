"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface AlertModalProps {
  onClose: () => void;
}

export default function AlertModal({ onClose }: AlertModalProps) {
  const router = useRouter();

  const handleSignup = () => {
    onClose();
    router.push("/auth/signup");
  };

  const handleLogin = () => {
    onClose();
    router.push("/auth/login");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* 배경 오버레이 */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* 모달 */}
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 z-10">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-gray-400 hover:text-gray-600"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>

        <div className="text-center mb-6">
          <div className="text-4xl mb-3">🔔</div>
          <h2 className="text-xl font-bold text-gray-900 mb-2">
            맞춤 알림 받기
          </h2>
          <p className="text-sm text-gray-500">
            회원가입 후 관심 카테고리와 키워드를 설정하면<br />
            신규 지원사업이 등록될 때 바로 알려드립니다
          </p>
        </div>

        <div className="space-y-3">
          <div className="flex items-center gap-3 p-3 bg-blue-50 rounded-xl">
            <span className="text-2xl">📧</span>
            <div>
              <p className="text-sm font-medium text-gray-900">이메일 알림</p>
              <p className="text-xs text-gray-500">신규 정책을 이메일로 즉시 전달</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 bg-green-50 rounded-xl">
            <span className="text-2xl">📱</span>
            <div>
              <p className="text-sm font-medium text-gray-900">SMS 알림</p>
              <p className="text-xs text-gray-500">중요 혜택을 문자로 놓치지 않게</p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex gap-3">
          <button
            onClick={handleLogin}
            className="flex-1 py-3 border border-gray-200 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            로그인
          </button>
          <button
            onClick={handleSignup}
            className="flex-1 py-3 bg-blue-500 rounded-xl text-sm font-semibold text-white hover:bg-blue-600 transition-colors"
          >
            무료 회원가입
          </button>
        </div>
      </div>
    </div>
  );
}
