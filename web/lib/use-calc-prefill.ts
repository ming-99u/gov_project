"use client";

/**
 * 계산기 주소 파라미터를 **브라우저가 붙은 뒤 한 번** 읽어 입력칸에 채운다 — lib/calc-params.ts 와 함께 쓴다.
 *
 * 서버 렌더에서 주소를 읽으면(useSearchParams·searchParams) 계산기 페이지가 정적(ISR)에서 빠지고
 * Workers 무료 플랜에서 매 요청 서버 렌더가 돈다. 그래서 첫 HTML 은 늘 빈 계산기 그대로 두고,
 * 하이드레이션 뒤에 주소만 반영한다. 값이 없으면 아무 것도 하지 않는다.
 */
import { useEffect, useRef } from "react";
import { calcSearchParams } from "./calc-params";

export function useCalcPrefill(apply: (params: URLSearchParams) => void): void {
  // 렌더마다 새 함수가 와도 마운트 효과를 다시 돌리지 않도록 최신 함수만 ref 에 담아 둔다.
  // (ref 를 렌더 중에 쓰지 않는다 — React 규칙. 효과 안에서만 갱신한다)
  const applyRef = useRef(apply);
  const done = useRef(false);

  useEffect(() => {
    applyRef.current = apply;
  }, [apply]);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const search = window.location.search;
    if (!search || search === "?") return;
    applyRef.current(calcSearchParams(search));
  }, []);
}
