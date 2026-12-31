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

export type ContactItem = { name: string; phone?: string; /** 원문이 이 번호를 '대표'로 적었는가 */ representative?: boolean };

/** 전화번호 한 덩어리 — "032-422-7833"·"02-2199-7128"·"1588-1234"·원문 오타 "032--564-0252" 까지 */
const PHONE_RE = /(?:0\d{1,2}[\s.\-)]*\d{3,4}[\s.\-)]*\d{4}|1\d{3}[\s.\-)]*\d{4})/;

/** 원문 오타(하이픈 두 번·점)를 한 가지 표기로 — "032--564-0252" → "032-564-0252",
 *  하이픈 없이 붙어 온 번호("0516004783")는 지역번호·국번·가입자 번호로 끊어 준다 (2026-12-10 점검).
 *  부산형 산후조리비 상세가 "0516004783대표" 한 덩어리로 나와 번호를 읽기 어려웠다. */
export function normalizePhone(phone: string): string {
  const base = phone.replace(/[\s.]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "");
  const digits = base.replace(/\D/g, "");
  if (base.includes("-")) return base;
  // 대표번호(1588·1600·1899 등) 8자리 — 4-4
  if (/^1\d{3}\d{4}$/.test(digits)) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  // 서울 02 — 2-3-4(9자리)·2-4-4(10자리)
  if (digits.startsWith("02")) {
    if (digits.length === 9) return `02-${digits.slice(2, 5)}-${digits.slice(5)}`;
    if (digits.length === 10) return `02-${digits.slice(2, 6)}-${digits.slice(6)}`;
    return base;
  }
  // 그 밖의 지역번호 0XX — 3-3-4(10자리)·3-4-4(11자리)
  if (digits.startsWith("0")) {
    if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
    if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
  }
  return base;
}

/** 번호 뒤에 붙어 온 역할·라벨 — "0516004783대표" 의 '대표' 를 번호에서 떼어 낸다.
 *  화면은 이 값을 '대표' 칩으로 따로 보여 준다(ContactLines). */
const PHONE_LABEL_RE = /(대표번호|대표|콜센터|고객센터)$/;

/** 번호 범위 — "063-539-5503~5504" 의 `~5504`. 끝 번호는 2~4자리로 적히기도 한다("…5503~04").
 *  2026-12-11 점검: 정읍시 문의처가 "정읍시청 노인장애인과 ~5504 063-539-5503" 으로 뒤섞여 나왔다 —
 *  첫 번호만 전화번호로 보고 `~5504` 를 부서명에 붙여 버렸다. */
const PHONE_RANGE_RE = /^\s*[~〜∼]\s*(\d{2,4})(?![\d-])/;

/** 문의처를 지점·부서별로 나눈다 — 정부24 전화문의 원문은 "부서/번호||부서/번호" 이고,
 *  쉼표로만 이어진 원문·행으로 나뉜 원문도 같은 목록으로 본다. 이름과 번호를 갈라 둔다. */
export function contactItems(raw?: string | null): ContactItem[] {
  if (!raw) return [];
  const text = plainText(raw);
  const items = text
    .split(/\|\||,|\n/)
    .map((c) => c.trim())
    .filter(Boolean)
    .map((part) => {
      const phone = part.match(PHONE_RE)?.[0];
      if (!phone) {
        return { name: part.replace(/\(?☎\)?/g, "").replace(/^[\s,·/\-]+|[\s,·/\-]+$/g, "").trim() };
      }
      // "…0516004783대표" — 번호 바로 뒤에 붙은 라벨은 번호가 아니라 역할이다
      let after = part.slice(part.indexOf(phone) + phone.length);
      let fullPhone = normalizePhone(phone);
      // "063-539-5503~5504" — 범위 번호는 두 번호를 한 덩어리로 남긴다(끝 번호가 부서명으로 새지 않게)
      const range = after.match(PHONE_RANGE_RE);
      if (range) {
        fullPhone = `${normalizePhone(phone)}~${range[1]}`;
        after = after.slice(range[0].length);
      }
      const label = after.trim().match(PHONE_LABEL_RE)?.[1];
      // 범위 `~5504` 도 이름에서 떼어 낸다 — 떼지 않으면 부서명에 번호 조각이 남는다
      const withoutRange = range ? part.replace(range[0], " ") : part;
      const name = withoutRange
        .replace(phone, " ")
        .replace(PHONE_LABEL_RE, " ")
        .replace(/\(?☎\)?/g, "")
        .replace(/^[\s,·/\-]+|[\s,·/\-]+$/g, "") // "주민센터/-" 처럼 번호 자리가 빈 경우의 구분자도 지운다
        .trim();
      return label ? { name, phone: fullPhone, representative: true } : { name, phone: fullPhone };
    })
    .filter((c) => c.name || c.phone);
  // 같은 번호가 두 번 나오면 한 번만 — "인천전세피해지원센터 032-440-1805, 032-440-1805" (2026-12-31)
  //   ② 번호 없는 첫 줄이 이름을 잃지 않게, 이름 있는 쪽을 남긴다.
  const out: ContactItem[] = [];
  const seenPhone = new Map<string, number>();
  for (const item of items) {
    const key = (item.phone ?? "").replace(/\D/g, "");
    if (key && seenPhone.has(key)) {
      const i = seenPhone.get(key)!;
      if (!out[i].name && item.name) out[i] = { ...item, ...(out[i].representative ? { representative: true } : {}) };
      if (item.representative) out[i].representative = true;
      continue;
    }
    if (key) seenPhone.set(key, out.length);
    out.push(item);
  }
  return out;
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
  const idx = items.findIndex((c) => c.representative || REPRESENTATIVE_RE.test(`${c.name} ${c.phone ?? ""}`));
  if (idx > 0) {
    const lead = items[idx];
    return { lead, rest: items.filter((_, i) => i !== idx), total: items.length, representative: true };
  }
  return { lead: items[0], rest: items.slice(1), total: items.length, representative: idx === 0 };
}
