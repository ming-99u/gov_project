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
 *
 * 2026-12-07: 서버 첫 장과 이 장의 조회 창이 어긋나 같은 카드가 여러 번 붙고, 중간에 조기 종료되던 문제를
 * 고쳤다(첫 장을 /api/programs 와 같은 조회로 통일 + lib/db.ts 의 hasNext 계산). 그래도 한 번 더: 이미
 * 화면에 있는 id 는 붙이지 않고(excludeIds + 이어 받은 카드), 중복만 담긴 장은 건너뛴다.
 */
import { useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import ProgramCard from "./ProgramCard";
import type { ProgramRecord } from "@/lib/db";

export default function CategoryMore({
  category,
  startOffset,
  pageSize = 30,
  excludeIds = [],
}: {
  /** 분야 이름(programs.category) — /api/programs 의 cat 파라미터와 같은 값 */
  category: string;
  /** 서버가 이미 그린 건수 — 다음 요청의 offset */
  startOffset: number;
  pageSize?: number;
  /** 서버가 이미 그린 카드 id — 이어 받을 때 같은 카드를 다시 붙이지 않는다 */
  excludeIds?: string[];
}) {
  const [records, setRecords] = useState<ProgramRecord[]>([]);
  const [next, setNext] = useState<string | null>(startOffset > 0 ? String(startOffset) : null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [finished, setFinished] = useState(false);
  // 화면에 이미 있는 카드 id — 중복 방지의 마지막 방어선
  const seen = useRef<Set<string>>(new Set(excludeIds));

  async function load() {
    if (!next || loading) return;
    setLoading(true);
    setError("");
    try {
      const added: ProgramRecord[] = [];
      let offset: string | null = next;
      // 중복만 담긴 장이 와도 목록이 거기서 멈추지 않게 몇 장까지는 건너뛰며 이어 받는다
      for (let pull = 0; offset !== null && pull < 3; pull += 1) {
        const query = `cat=${encodeURIComponent(category)}&sort=deadline&pageSize=${pageSize}&offset=${encodeURIComponent(offset)}`;
        const res = await fetch(`/api/programs?${query}`);
        const data = (await res.json().catch(() => ({}))) as {
          records?: ProgramRecord[];
          offset?: string | null;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || "목록을 불러오지 못했어요.");
        for (const rec of data.records ?? []) {
          if (seen.current.has(rec.id)) continue;
          seen.current.add(rec.id);
          added.push(rec);
        }
        offset = data.offset ?? null;
        if (added.length > 0) break;
      }
      if (added.length > 0) setRecords((prev) => [...prev, ...added]);
      setNext(offset);
      if (!offset) setFinished(true);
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
