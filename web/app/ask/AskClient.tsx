"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { prevInAppPath } from "@/components/RouteTracker";

type Msg = { role: "user" | "assistant"; content: string };
type Status = { enabled: boolean; loggedIn?: boolean; remaining?: number; limit?: number };

const EXAMPLES = [
  // 지금 올라와 있는 글로 답할 수 있는 질문만 (답이 없는 예시를 누르면 첫인상이 '없어요' 가 된다)
  "임신했는데 받을 수 있는 지원 뭐 있어요?",
  "월급이 밀렸는데 도움받을 곳이 있나요?",
  "예비창업자가 받을 수 있는 지원금이 궁금해요",
  "아픈 가족을 돌보는 20대인데 받을 수 있는 지원 있어요?",
];
const MAX = 500;
/** 서버(lib/chat.ts statusLine)가 \u001e…\u001e 로 감싸 보내는 진행 상태 — 본문·대화 기록에서는 뺀다 */
const STATUS_RE = /\u001e([^\u001e]*)\u001e/g;
function splitStream(acc: string): { text: string; progress: string } {
  let progress = "";
  acc.replace(STATUS_RE, (_, p: string) => ((progress = p), ""));
  // 아직 닫히지 않은 상태 줄 조각은 숨긴다
  const text = acc.replace(STATUS_RE, "").replace(/\u001e[^\u001e]*$/, "");
  return { text: text.replace(/^\s+/, ""), progress };
}

export default function AskClient() {
  const { status: authStatus } = useSession();
  const [status, setStatus] = useState<Status | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true); // 사용자가 위로 올려 읽는 중이면 자동으로 내리지 않는다

  // 메인 검색창(AI 모드)에서 넘어온 질문 — /ask?q=…
  const [pendingQ, setPendingQ] = useState("");
  useEffect(() => {
    setPendingQ((new URLSearchParams(window.location.search).get("q") || "").trim().slice(0, MAX));
  }, []);

  useEffect(() => {
    if (authStatus === "loading") return;
    fetch("/api/chat").then((r) => r.json()).then(setStatus).catch(() => setStatus({ enabled: false }));
  }, [authStatus]);

  // 쓸 수 있는 상태면 바로 보내고, 횟수를 다 썼으면 입력칸에만 넣는다.
  // 로그인 전이면 주소의 q 를 남겨 로그인 후 돌아와서 이어 보낸다. 보낸 뒤엔 주소에서 지워 새로고침해도 다시 안 보낸다.
  useEffect(() => {
    if (!pendingQ || !status?.enabled || !status.loggedIn || authStatus !== "authenticated") return;
    const q = pendingQ;
    setPendingQ("");
    window.history.replaceState(null, "", "/ask");
    if (status.remaining === 0) setInput(q);
    else void send(q);
    // send 는 매 렌더 새로 만들어지지만 한 번만 실행되면 된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQ, status, authStatus]);

  // 대화창 안에서만 스크롤 — 페이지 전체는 움직이지 않는다
  useEffect(() => {
    const el = logRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [msgs, progress]);

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    if (q.length > MAX) return setNotice(`질문은 ${MAX}자까지 쓸 수 있어요.`);
    setNotice("");
    stickRef.current = true; // 새 질문을 보내면 맨 아래로
    const history: Msg[] = [...msgs, { role: "user", content: q }];
    setMsgs([...history, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.ok || !res.body) {
        const d = await res.json().catch(() => ({}));
        setMsgs(history.slice(0, -1)); // 보낸 질문은 입력칸으로 되돌린다
        setInput(q);
        setNotice(d.error || "답변을 받지 못했어요. 잠시 후 다시 시도해 주세요.");
        if (typeof d.remaining === "number") setStatus((s) => (s ? { ...s, remaining: d.remaining } : s));
        return;
      }
      const rem = res.headers.get("X-Chat-Remaining");
      if (rem !== null) setStatus((s) => (s ? { ...s, remaining: Number(rem) } : s));
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        const { text, progress: p } = splitStream(acc);
        setProgress(p);
        setMsgs([...history, { role: "assistant", content: text }]);
      }
      if (!splitStream(acc).text.trim()) setMsgs([...history, { role: "assistant", content: "답변을 만들지 못했어요. 다시 물어봐 주세요." }]);
    } catch {
      setNotice("연결이 끊겼어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
      setProgress("");
      // 실패한 질문은 서버가 횟수를 되돌리므로 남은 횟수를 다시 읽는다
      fetch("/api/chat").then((r) => r.json()).then((s: Status) => s.enabled && setStatus(s)).catch(() => {});
    }
  }

  // ── 상태별 화면 ──
  if (authStatus === "loading" || status === null) {
    return <Shell><div className="skeleton-shimmer h-40 rounded-2xl" /></Shell>;
  }
  if (!status.enabled) {
    return (
      <Shell>
        <Card title="AI 상담은 준비 중이에요" body="곧 열 예정이에요. 그동안 지원 찾기와 맞춤 혜택에서 찾아보세요.">
          <Link href="/" className="btn btn-primary">지원 찾기로 가기</Link>
        </Card>
      </Shell>
    );
  }
  if (authStatus !== "authenticated" || !status.loggedIn) {
    // 로그인 후 쓰던 질문을 이어서 보내도록 돌아올 주소에 q 를 담는다
    const back = encodeURIComponent(pendingQ ? `/ask?q=${encodeURIComponent(pendingQ)}` : "/ask");
    return (
      <Shell>
        <Card title="회원 전용 기능이에요" body="로그인하면 내 상황을 말하고 받을 수 있는 지원사업을 물어볼 수 있어요. 가입은 1분이면 돼요.">
          <div className="flex gap-2">
            <Link href={`/auth/login?callbackUrl=${back}`} className="btn btn-primary">로그인</Link>
            <Link href={`/auth/signup?callbackUrl=${back}`} className="btn btn-secondary">가입하기</Link>
          </div>
        </Card>
      </Shell>
    );
  }

  const out = status.remaining === 0;
  return (
    <Shell remaining={status.remaining} limit={status.limit}>
      <div
        className="ask-log"
        aria-live="polite"
        ref={logRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        {msgs.length === 0 ? (
          <div className="ask-empty">
            <p>사는 지역, 나이, 가족 상황처럼 알려주실수록 더 잘 찾아드려요.</p>
            <div className="ask-examples">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" onClick={() => send(e)} disabled={busy || out}>{e}</button>
              ))}
            </div>
          </div>
        ) : (
          msgs.map((m, i) => (
            <div key={i} className={`ask-msg ${m.role === "user" ? "is-user" : "is-bot"}`}>
              {m.role === "assistant" && !m.content ? (
                <span className="ask-wait" aria-live="polite">
                  <span className="ask-typing" aria-hidden="true"><i /><i /><i /></span>
                  <span>{i === msgs.length - 1 && progress ? `🔎 ${progress}` : "답변 쓰는 중"}</span>
                </span>
              ) : <Rich text={m.content} />}
            </div>
          ))
        )}
      </div>

      {notice && <p className="ask-notice" role="alert">{notice}</p>}
      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder={out ? "오늘 질문을 모두 썼어요. 내일 다시 만나요." : "예) 부산 사는 40대 한부모인데 받을 수 있는 지원이 있나요?"}
          maxLength={MAX}
          rows={2}
          disabled={busy || out}
          aria-label="질문 입력"
        />
        <button type="submit" className="btn btn-primary" disabled={busy || out || !input.trim()}>
          {busy ? "답변 중…" : "보내기"}
        </button>
      </form>
      <p className="ask-foot">AI 답변은 틀릴 수 있어요. 신청 전에 공고와 담당 기관에서 꼭 확인해 주세요.</p>
    </Shell>
  );
}

function Shell({ children, remaining, limit }: { children: React.ReactNode; remaining?: number; limit?: number }) {
  const router = useRouter();
  // 사이트 안에서 왔으면 이전 화면으로(필터·스크롤 유지), 밖에서 바로 왔거나 로그인 직후면 홈으로
  const goBack = () => (prevInAppPath() ? router.back() : router.push("/"));
  return (
    <main className="ask-shell">
      <button type="button" className="ask-back" onClick={goBack} aria-label="이전 화면으로">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
        뒤로
      </button>
      <header className="ask-head">
        <div>
          <h1>AI에게 물어보기</h1>
          <p>내 상황을 말하면 받을 수 있는 지원사업을 찾아드려요.</p>
        </div>
        {typeof remaining === "number" && limit ? <span className="ask-quota">오늘 {remaining}/{limit}회 남음</span> : null}
      </header>
      {children}
    </main>
  );
}

function Card({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="ask-card">
      <h2>{title}</h2>
      <p>{body}</p>
      {children}
    </div>
  );
}

/** 답변 표시 — [글](링크), **굵게**, 줄바꿈만 지원. 링크는 이 사이트 주소만 클릭되게 한다 */
function Rich({ text }: { text: string }) {
  const site = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <>
      {text.split("\n").map((line, li) => (
        <p key={li}>
          {line.split(/(\[[^\]]+\]\([^)\s]+\)|\*\*[^*]+\*\*)/g).map((part, pi) => {
            const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
            if (link) {
              const [, label, href] = link;
              let path: string | null = null;
              try {
                const u = new URL(href, site || "https://gov.mmiinngg.com");
                if (u.origin === site || u.hostname === "gov.mmiinngg.com" || u.hostname === "localhost") path = u.pathname + u.search;
              } catch { /* 잘못된 주소는 글자로 */ }
              return path ? <Link key={pi} href={path}>{label}</Link> : <span key={pi}>{label}</span>;
            }
            const bold = part.match(/^\*\*([^*]+)\*\*$/);
            if (bold) return <strong key={pi}>{bold[1]}</strong>;
            return <span key={pi}>{part}</span>;
          })}
        </p>
      ))}
    </>
  );
}
