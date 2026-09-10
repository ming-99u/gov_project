/**
 * examples/nextjs-search/route.ts
 *
 * Vercel Next.js API Route — 복지 사업 시멘틱 검색
 * 위치: app/api/search/route.ts
 *
 * 설치:
 *   npm install @supabase/supabase-js @xenova/transformers
 *
 * 환경변수 (.env.local):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY   (Publishable 키)
 *
 * 사용 예:
 *   GET /api/search?q=임신부 의료비 지원
 *   GET /api/search?q=청년 창업 자금&topK=5
 *
 * 임베딩 모델: paraphrase-multilingual-MiniLM-L12-v2 (Xenova, 브라우저/엣지 실행)
 * → Python 파이프라인과 동일 모델 → 벡터 호환
 *
 * match_programs 반환 필드:
 *   id, name, category, target, amount, url, deadline,
 *   region, district, apply_method, similarity
 */
import { createClient } from "@supabase/supabase-js";
import { pipeline } from "@xenova/transformers";
import { NextRequest, NextResponse } from "next/server";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

// 모델 싱글턴 (Vercel 워커 재사용)
let embedder: Awaited<ReturnType<typeof pipeline>> | null = null;

async function getEmbedder() {
  if (!embedder) {
    embedder = await pipeline(
      "feature-extraction",
      "Xenova/paraphrase-multilingual-MiniLM-L12-v2"
    );
  }
  return embedder;
}

async function embed(text: string): Promise<number[]> {
  const model = await getEmbedder();
  const output = await model(text, { pooling: "mean", normalize: true });
  return Array.from(output.data as Float32Array);
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q");
  if (!q?.trim()) {
    return NextResponse.json({ error: "q 파라미터가 필요합니다." }, { status: 400 });
  }

  const topK = Math.min(
    parseInt(request.nextUrl.searchParams.get("topK") ?? "10", 10),
    30
  );

  const queryEmbedding = await embed(q.trim());

  const { data, error } = await supabase.rpc("match_programs", {
    query_embedding: queryEmbedding,
    match_count: topK,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ query: q, results: data ?? [] });
}
