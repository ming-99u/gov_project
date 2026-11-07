"use client";

/**
 * 2차 가공 규칙 편집기 — 휴대폰 브라우저에서도 고칠 수 있게 단순한 textarea.
 * 저장하면 새 버전이 되고, 이전 버전은 오른쪽(아래) 이력에서 불러와 되돌릴 수 있다.
 */
import { useEffect, useState } from "react";

interface Version {
  id: number;
  version: string;
  note: string | null;
  is_current: boolean;
  created_by: string | null;
  created_at: string;
}

export default function RulesEditor() {
  const [body, setBody] = useState("");
  const [loadedBody, setLoadedBody] = useState("");
  const [current, setCurrent] = useState<Version | null>(null);
  const [history, setHistory] = useState<Version[]>([]);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch("/api/admin/rules");
    if (!res.ok) {
      setStatus(res.status === 403 ? "운영자 계정으로 로그인해야 해요." : "불러오지 못했어요.");
      return;
    }
    const data = await res.json();
    setCurrent(data.current ?? null);
    setHistory(data.history ?? []);
    const text = data.current?.body ?? "";
    setBody(text);
    setLoadedBody(text);
  }

  useEffect(() => {
    load();
  }, []);

  const dirty = body !== loadedBody;

  async function save() {
    if (!dirty) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/admin/rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "저장 실패");
      setStatus(data.changed ? `저장했어요 — 새 버전 ${data.version} (이전 ${data.previous ?? "없음"})` : "바뀐 내용이 없어요.");
      setNote("");
      await load();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "저장 실패");
    } finally {
      setBusy(false);
    }
  }

  async function loadVersion(id: number) {
    const res = await fetch(`/api/admin/rules?id=${id}`);
    if (!res.ok) return;
    const { version } = await res.json();
    setBody(version.body);
    setStatus(`버전 ${version.version} 을 불러왔어요. 저장하면 이 내용이 새 현재 버전이 돼요.`);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[var(--text-subtle)]">
          <span>
            현재 버전 <strong className="text-[var(--text)]">{current?.version ?? "—"}</strong>
            {current && <> · {current.created_at.slice(0, 16).replace("T", " ")} · {current.created_by}</>}
          </span>
          <span>{body.length.toLocaleString()}자{dirty && <strong className="ml-2 text-[var(--danger)]">수정됨</strong>}</span>
        </div>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          spellCheck={false}
          className="h-[70vh] w-full resize-y rounded-xl border border-[var(--border)] bg-white p-4 font-mono text-[13px] leading-[1.6] outline-none focus:border-[var(--accent)]"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="무엇을 왜 바꿨나요 (이력에 남아요)"
            className="min-w-[200px] flex-1 rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
          />
          <button type="button" onClick={save} disabled={!dirty || busy} className="btn btn-primary text-sm disabled:opacity-40">
            {busy ? "저장 중…" : "새 버전으로 저장"}
          </button>
          <button type="button" onClick={() => setBody(loadedBody)} disabled={!dirty || busy} className="btn btn-secondary text-sm disabled:opacity-40">
            되돌리기
          </button>
        </div>
        {status && (
          <p className="mt-2 text-[13px] text-[var(--text-muted)]" role="status">
            {status}
          </p>
        )}
      </section>

      <aside>
        <h2 className="mb-2 text-sm font-semibold text-[var(--text)]">버전 이력</h2>
        <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-white">
          {history.map((v) => (
            <li key={v.id} className="px-3 py-2.5 text-[12.5px]">
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-[var(--text)]">
                  {v.version}
                  {v.is_current && <span className="ml-1.5 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[12px] text-[var(--accent-dark)]">현재</span>}
                </span>
                {!v.is_current && (
                  <button type="button" onClick={() => loadVersion(v.id)} className="text-[var(--accent-dark)] underline underline-offset-2">
                    불러오기
                  </button>
                )}
              </div>
              <div className="mt-0.5 text-[var(--text-subtle)]">
                {v.created_at.slice(0, 16).replace("T", " ")} · {v.created_by}
              </div>
              {v.note && <div className="mt-0.5 text-[var(--text-muted)]">{v.note}</div>}
            </li>
          ))}
          {!history.length && <li className="px-3 py-3 text-[12.5px] text-[var(--text-subtle)]">아직 이력이 없어요.</li>}
        </ul>
      </aside>
    </div>
  );
}
