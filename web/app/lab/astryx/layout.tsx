/**
 * Astryx(Meta 디자인 시스템) 시험 구역. 실제 화면은 건드리지 않고 여기서만 모양을 비교한다.
 * 색인 제외. 본 적용 여부는 docs/todo 에서 판단한다.
 */
import type { Metadata } from "next";
import "./astryx.css";
import AstryxProviders from "./providers";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AstryxLabLayout({ children }: { children: React.ReactNode }) {
  return <AstryxProviders>{children}</AstryxProviders>;
}
