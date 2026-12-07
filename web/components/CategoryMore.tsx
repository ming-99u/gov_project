"use client";

/**
 * 분야 페이지(`/category/[slug]`)의 '더 보기' — 30건씩 이어서 받는다.
 *
 * 왜: 2026-12-07 점검에서 `/category/welfare` 서버 HTML 이 913KB(카드 99개, 모바일 높이 29,409px)였다.
 * 전체를 한 번에 그리면 휴대폰에서 무겁고 Workers·DB 부담도 크다. 서버는 배포 때 앞 30건만 그리고,
 * 나머지는 방문자가 '더 보기'를 누를 때 `/api/programs`(같은 정렬·같은 공개 조건)로 받아 붙인다.
 *
 * 서버가 그린 카드와 같은 그리드 클래스를 쓰므로 이어 붙은 것처럼 보인다. 화면에는 한 번에 한 묶음만
 * 늘어나고, 다 보면 '모두 봤어요' 로 끝난다.
 */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import ProgramCard from "./ProgramCard";
import type { ProgramRecord } from "@/lib/db";

export default function CategoryMore({
  category,
  startOffset,
  pageSize = 30,
}: {
  /** 분야 이름(programs.category) — /api/programs 의 cat 파라미터와 같은 값 */
  category: string;
  /** 서버가 이미 그린 건수 — 다음 요청의 offset */
  startOffset: number;
  pageSize?: number;
}) {
  const [records, setRecords] = useState<ProgramRecord[]>([]);
  const [next, setNext] = useState<string | null>(startOffset > 0 ? String(startOffset) : null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [finished, setFinished] = useState(false);

  async function load() {
    if (!next || loading) return;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({
        cat: category,
        sort: "deadline",
        pageSize: String(pageSize),
        offset: next,
      });
      const res = await fetch(`/api/programs?${params.toString()}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "목록을 불러오지 못했어요.");
      const more: ProgramRecord[] = data.records || [];
      setRecords((prev) => [...prev, ...more]);
      setNext(data.offset ?? null);
      if (!data.offset) setFinished(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {records.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {records.map((rec) => (
            <ProgramCard key={rec.id} data={rec} />
          ))}
        </div>
      )}

      <div className="mt-6 flex flex-col items-center gap-2">
        {error && (
          <p className="text-sm text-[var(--danger)]" role="alert">
            {error}
          </p>
        )}
        {next ? (
          <Button
            label={loading ? "불러오는 중…" : "더 보기"}
            variant="secondary"
            size="lg"
            onClick={load}
          />
        ) : (
          finished && (
            <Text as="p" display="block" color="secondary">
              이 분야 지원을 모두 봤어요.
            </Text>
          )
        )}
      </div>
    </>
  );
}
