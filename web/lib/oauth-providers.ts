/**
 * 소셜 로그인 provider 정의
 *
 * 서버(auth.ts)와 클라이언트(로그인·가입 화면)가 같은 목록을 봐야 하므로
 * "무엇이 켜져 있는지"를 여기 한곳에서 정한다.
 *
 * 키가 설정되지 않은 provider 는 버튼도 뜨지 않는다 —
 * 눌러봐야 에러만 나는 버튼을 보여주지 않기 위함.
 */
export type ProviderId = "kakao" | "naver" | "google";

export interface ProviderMeta {
  id: ProviderId;
  label: string;
  /** 브랜드 가이드상 지정된 배경·글자색 */
  bg: string;
  fg: string;
  border?: string;
}

export const PROVIDER_META: Record<ProviderId, ProviderMeta> = {
  // 국내 사용자 기준 전환율이 가장 높아 맨 위에 둔다
  kakao: { id: "kakao", label: "카카오로 3초 만에 시작", bg: "#FEE500", fg: "#191600" },
  naver: { id: "naver", label: "네이버로 시작하기", bg: "#03C75A", fg: "#FFFFFF" },
  google: {
    id: "google",
    label: "Google로 시작하기",
    bg: "#FFFFFF",
    fg: "#1F1F1F",
    border: "var(--border-strong)",
  },
};

/** 화면에 노출할 순서 */
export const PROVIDER_ORDER: ProviderId[] = ["kakao", "naver", "google"];
