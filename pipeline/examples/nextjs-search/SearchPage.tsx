/**
 * examples/nextjs-search/SearchPage.tsx
 *
 * 복지 사업 시멘틱 검색 UI 컴포넌트
 * 위치: app/search/page.tsx (또는 원하는 라우트)
 *
 * 기능:
 *   - 자연어 검색 입력창 (300ms 디바운스)
 *   - 유사도 순 결과 카드 목록
 *   - 카테고리 배지, 지원금액, 지역, 공식URL 링크
 */
"use client";

import { useState, useEffect, useRef } from "react";

interface SearchResult {
  id: string;
  score: number;
  title: string;
  category: string;
  region: string;
  amount: string;
  eligibility: string;
  url: string;
  deadline: string;
}

const CATEGORY_COLORS: Record<string, string> = {
  육아: "#4A90D9",
  출산: "#E87DAD",
  청년: "#5BC3A5",
  주거: "#F5A623",
  창업: "#9B59B6",
  기타: "#95A5A6",
};

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      search(query.trim());
    }, 300);
  }, [query]);

  async function search(q: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&topK=10`);
      if (!res.ok) throw new Error("검색 실패");
      const data = await res.json();
      setResults(data.results ?? []);
    } catch {
      setError("검색 중 오류가 발생했습니다. 다시 시도해주세요.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "2rem 1rem" }}>
      <h1 style={{ fontSize: "1.5rem", fontWeight: 700, marginBottom: "1rem" }}>
        복지 사업 검색
      </h1>

      {/* 검색 입력 */}
      <input
        type="search"
        placeholder="예: 임신부 의료비 지원, 청년 창업 자금..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{
          width: "100%",
          padding: "0.75rem 1rem",
          fontSize: "1rem",
          border: "1px solid #ddd",
          borderRadius: 8,
          boxSizing: "border-box",
        }}
      />

      {/* 상태 메시지 */}
      {loading && (
        <p style={{ marginTop: "1rem", color: "#888" }}>검색 중...</p>
      )}
      {error && (
        <p style={{ marginTop: "1rem", color: "#e74c3c" }}>{error}</p>
      )}

      {/* 결과 목록 */}
      <ul style={{ listStyle: "none", padding: 0, marginTop: "1.25rem" }}>
        {results.map((item) => (
          <li
            key={item.id}
            style={{
              border: "1px solid #eee",
              borderRadius: 10,
              padding: "1rem 1.25rem",
              marginBottom: "0.75rem",
              background: "#fff",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              {/* 카테고리 배지 */}
              <span
                style={{
                  background: CATEGORY_COLORS[item.category] ?? CATEGORY_COLORS["기타"],
                  color: "#fff",
                  borderRadius: 4,
                  padding: "2px 8px",
                  fontSize: "0.75rem",
                  fontWeight: 600,
                }}
              >
                {item.category || "기타"}
              </span>
              {/* 유사도 점수 */}
              <span style={{ fontSize: "0.75rem", color: "#aaa" }}>
                유사도 {(item.score * 100).toFixed(1)}%
              </span>
            </div>

            {/* 사업명 */}
            <h2 style={{ fontSize: "1rem", fontWeight: 700, margin: "0 0 4px" }}>
              {item.url ? (
                <a href={item.url} target="_blank" rel="noopener noreferrer" style={{ color: "#2c3e50", textDecoration: "none" }}>
                  {item.title}
                </a>
              ) : (
                item.title
              )}
            </h2>

            {/* 세부 정보 */}
            <div style={{ fontSize: "0.875rem", color: "#555", lineHeight: 1.6 }}>
              {item.eligibility && <div>대상: {item.eligibility}</div>}
              {item.amount && <div>지원금액: {item.amount}</div>}
              {item.region && <div>지역: {item.region}</div>}
              {item.deadline && <div>마감일: {item.deadline}</div>}
            </div>
          </li>
        ))}
      </ul>

      {/* 결과 없음 */}
      {!loading && query && results.length === 0 && (
        <p style={{ color: "#888", marginTop: "1rem" }}>
          관련 복지 사업을 찾지 못했습니다.
        </p>
      )}
    </main>
  );
}
