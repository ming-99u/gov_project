import { ImageResponse } from "next/og";
import { findProgramBySlug } from "@/lib/db";
import { categoryLabel } from "@/lib/constants";
import { SITE_URL } from "@/lib/site";

/**
 * 글마다 다른 공유 이미지 — 카카오톡·SNS 미리보기에 사업 이름과 한 줄 요약이 보인다.
 * /og?slug=… (제목을 주소로 받지 않는다 — 우리 도메인으로 아무 글자나 찍은 이미지를 만들 수 없게)
 * 글자체를 못 받거나 글이 없으면 기본 이미지로 보낸다.
 */
export const runtime = "edge";

const fallback = () => Response.redirect(`${SITE_URL}/og-default.png`, 302);

/** 이미지에 쓰는 글자만 담은 Noto Sans KR — 전체 글자체(수 MB)를 싣지 않는다 */
async function loadFont(text: string): Promise<ArrayBuffer | null> {
  const css = await fetch(
    `https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@700&text=${encodeURIComponent(text)}`,
  ).then((r) => (r.ok ? r.text() : ""));
  const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
  if (!url) return null;
  const res = await fetch(url);
  return res.ok ? res.arrayBuffer() : null;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export async function GET(req: Request) {
  try {
    const slug = new URL(req.url).searchParams.get("slug");
    const program = slug ? await findProgramBySlug(slug) : null;
    if (!program?.name) return fallback();

    const brand = "복지알리미";
    const title = clip(program.name, 44);
    const summary = clip((program.summary ?? "").trim(), 76);
    const tag = [categoryLabel(program.category ?? ""), [program.region, program.district].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
    const foot = "대상·금액·신청 방법을 쉬운 말로 정리했어요";
    const font = await loadFont(brand + title + summary + tag + foot + "gov.mmiinngg.com");
    if (!font) return fallback();

    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#ffffff", color: "#182336", fontFamily: "NotoKR" }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 34 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 56, height: 56, borderRadius: 14, background: "#3569E8", color: "#fff", marginRight: 16 }}>복</div>
            {brand}
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            {tag ? <div style={{ display: "flex", fontSize: 30, color: "#2454C6", marginBottom: 20 }}>{tag}</div> : null}
            <div style={{ display: "flex", fontSize: title.length > 24 ? 60 : 74, lineHeight: 1.25, letterSpacing: -2 }}>{title}</div>
            {summary ? <div style={{ display: "flex", fontSize: 32, lineHeight: 1.45, color: "#5d6a7d", marginTop: 26 }}>{summary}</div> : null}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, color: "#667489", borderTop: "2px solid #e3e8ef", paddingTop: 24 }}>
            <span>{foot}</span>
            <span>gov.mmiinngg.com</span>
          </div>
        </div>
      ),
      {
        width: 1200,
        height: 630,
        fonts: [{ name: "NotoKR", data: font, weight: 700, style: "normal" }],
        headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
      },
    );
  } catch {
    return fallback();
  }
}
