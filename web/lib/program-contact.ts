/**
 * 출처 표기·문의처 정리 — 상세 페이지와 서식 다운로드 안내 페이지가 같은 말을 쓰게 한 곳에 둔다.
 *
 * 같은 값을 화면마다 다르게 다듬으면(한쪽은 "복지로", 다른 쪽은 "bokjiro_local") 같은 사업인데
 * 출처가 달라 보인다. DB 로우(programs)를 읽는 두 화면이 이 파일을 같이 쓴다.
 */
import { plainText } from "./site";

/** programs.source → 화면에 쓰는 출처 이름 */
export const SOURCE_LABEL: Record<string, string> = {
  bokjiro_local: "복지로 (지자체 복지서비스)",
  bokjiro_national: "복지로 (중앙부처 복지서비스)",
  gov24: "정부24",
  kstartup: "K-Startup",
  youth: "온통청년",
  childcare: "아이사랑",
};

/** 출처 코드를 화면 문구로 — 모르는 코드는 그대로 보여 준다(빈칸으로 숨기지 않는다) */
export function sourceLabel(source?: string | null): string | undefined {
  const code = (source ?? "").trim();
  if (!code) return undefined;
  return SOURCE_LABEL[code] ?? code;
}

/** "제주특별자치도" + "주택토지과" → "제주특별자치도 주택토지과". 부서명에 기관이 이미 들어 있으면 그대로 */
export function agencyLabel(provider?: string | null, agency?: string | null): string | undefined {
  const p = (provider ?? "").trim();
  const a = (agency ?? "").trim();
  if (p && a) return a.includes(p) ? a : `${p} ${a}`;
  return a || p || undefined;
}

/** 출처 문의처 표기 정리 — "기획요금과/042-715-6083||동부사업소/042-715-6661" → "기획요금과 042-715-6083, 동부사업소 042-715-6661".
 *  번호가 없는 "주민센터/-" 는 이름만 남긴다. */
export function contactText(raw: string): string {
  return plainText(raw)
    .split("||")
    .map((c) => c.trim().replace(/\/-?$/, "").replace(/\/(?=[\d(])/, " "))
    .filter(Boolean)
    .join(", ");
}

export type ContactItem = { name: string; phone?: string };

/** 전화번호 한 덩어리 — "032-422-7833"·"02-2199-7128"·"1588-1234"·원문 오타 "032--564-0252" 까지 */
const PHONE_RE = /(?:0\d{1,2}[\s.\-)]*\d{3,4}[\s.\-)]*\d{4}|1\d{3}[\s.\-)]*\d{4})/;

/** 원문 오타(하이픈 두 번·점)를 한 가지 표기로 — "032--564-0252" → "032-564-0252" */
export function normalizePhone(phone: string): string {
  return phone.replace(/[\s.]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "");
}

/** 문의처를 지점·부서별로 나눈다 — 정부24 전화문의 원문은 "부서/번호||부서/번호" 이고,
 *  쉼표로만 이어진 원문·행으로 나뉜 원문도 같은 목록으로 본다. 이름과 번호를 갈라 둔다. */
export function contactItems(raw?: string | null): ContactItem[] {
  if (!raw) return [];
  const text = plainText(raw);
  return text
    .split(/\|\||,|\n/)
    .map((c) => c.trim())
    .filter(Boolean)
    .map((part) => {
      const phone = part.match(PHONE_RE)?.[0];
      const name = (phone ? part.replace(phone, " ") : part)
        .replace(/\(?☎\)?/g, "")
        .replace(/^[\s,·/\-]+|[\s,·/\-]+$/g, "") // "주민센터/-" 처럼 번호 자리가 빈 경우의 구분자도 지운다
        .trim();
      return phone ? { name, phone: normalizePhone(phone) } : { name };
    })
    .filter((c) => c.name || c.phone);
}

export type ContactView = {
  /** 먼저 보여 줄 한 곳 — 대표·콜센터가 있으면 그것, 없으면 첫 지점 */
  lead?: ContactItem;
  /** 접어 두는 나머지 지점·부서 */
  rest: ContactItem[];
  total: number;
  /** lead 가 실제 '대표번호'인가 (지점명이 아니라) */
  representative: boolean;
};

const REPRESENTATIVE_RE = /대표|콜센터|고객센터|통합|1588|1600|1899/;

/** 문의처가 여러 곳이면 대표(또는 첫 곳) 하나만 앞에 세우고 나머지는 접을 수 있게 나눈다.
 *  지점 20곳이 한 줄로 늘어진 도담도담 상세(2026-12-05)처럼 모바일에서 문의 칸이 화면을 다 먹는 것을 막는다. */
export function contactView(raw?: string | null): ContactView {
  const items = contactItems(raw);
  if (items.length === 0) return { rest: [], total: 0, representative: false };
  const idx = items.findIndex((c) => REPRESENTATIVE_RE.test(`${c.name} ${c.phone ?? ""}`));
  if (idx > 0) {
    const lead = items[idx];
    return { lead, rest: items.filter((_, i) => i !== idx), total: items.length, representative: true };
  }
  return { lead: items[0], rest: items.slice(1), total: items.length, representative: idx === 0 };
}
