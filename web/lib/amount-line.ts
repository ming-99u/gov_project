import { plainText } from "./site";

/**
 * 지원 내용은 카드 한 줄에 맞게 자른다 — 금액 문장이 길면 첫 문장만.
 *
 * 문장 끝은 마침표·물음표·느낌표, 또는 '…니다' 로 끝나는 곳만 본다.
 * (2026-12-20: 예전엔 '다' 뒤 띄어쓰기를 모두 문장 끝으로 봐서 "매달 부금을 낼 때마다 …"가
 *  "매달 부금을 낼 때마다"에서 끊겼다 — 퇴직금 계산기의 충남 노란우산공제 장려금 카드)
 * 첫 문장이 60자를 넘거나 문장 끝을 못 찾아 자르면 끝에 '…'를 붙여 끊긴 게 보이게 한다.
 */
export function amountLine(raw: string | null | undefined): string {
  const text = plainText(raw ?? "").trim();
  if (!text) return "";
  const end = /(?:[.!?]|니다)(?=\s|$)/.exec(text);
  const first = end ? text.slice(0, end.index + end[0].length) : text;
  return first.length > 60 ? `${first.slice(0, 59).trim()}…` : first;
}
