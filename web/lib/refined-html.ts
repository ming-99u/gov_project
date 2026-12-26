/**
 * 2차 가공 content_html 손질 — 화면이 그릴 때 하는 표시 보정만 둔다.
 *
 * promoteAmountUnitNote (2026-12-26, 포항시 시민안전보험)
 *  원문에 금액 단위가 없어 `… 사망한 경우 2000` 처럼 숫자만 나오는 글이 있다.
 *  단위를 추측하지 않고(원문 문제), 2차 가공이 목록 맨 끝에 둔 "원문에 금액 단위가 빠져 있어요…" 안내를
 *  금액 목록 **맨 위**로 올려 첫 숫자(2000)를 보기 전에 단서를 보게 한다. 문장은 그대로 옮긴다.
 */
const AMOUNT_HEAD = /(<h2 id="amount">[\s\S]*?<\/h2>)(\s*<ul>)([\s\S]*?)<\/ul>/;

export function promoteAmountUnitNote(html: string): string {
  if (!html.includes('id="amount"')) return html;
  return html.replace(AMOUNT_HEAD, (whole, head: string, _ulOpen: string, list: string) => {
    const items = list.match(/<li[^>]*>[\s\S]*?<\/li>/g);
    if (!items || items.length === 0) return whole;
    const noteIdx = items.findIndex((li) => /금액\s*단위/.test(li) && /(빠져|없|누락|생략)/.test(li));
    if (noteIdx < 0) return whole;
    const note = items[noteIdx].replace(/^<li[^>]*>|<\/li>$/g, "").trim();
    const rest = items.filter((_, i) => i !== noteIdx).join("");
    return `${head}\n<p class="amount-unit-note">${note}</p>${rest ? `\n<ul>${rest}</ul>` : ""}`;
  });
}
