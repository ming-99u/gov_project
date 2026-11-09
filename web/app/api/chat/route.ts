/**
 * AI 채팅 API (로그인 회원 전용)
 *   POST { messages: [{ role: "user" | "assistant", content: string }] }
 *   → 답변 글자를 실시간으로 흘려보내는 text/plain 스트림
 *   헤더 X-Chat-Remaining: 오늘 남은 질문 수
 */
import { NextRequest, NextResponse } from "next/server";
import type Anthropic from "@anthropic-ai/sdk";
import { APIError, RateLimitError } from "@anthropic-ai/sdk";
import { auth } from "@/lib/auth";
import { db } from "@/lib/supabase";
import { findMemberByEmail } from "@/lib/db-member";
import {
  CHAT_DAILY_LIMIT,
  CHAT_MAX_HISTORY,
  CHAT_MAX_QUESTION,
  CHAT_MAX_TOOL_ROUNDS,
  CHAT_MODEL,
  FINAL_ROUND_NOTE,
  SEARCH_TOOL,
  chatClient,
  chatEnabled,
  parseSearchInput,
  runSearch,
  statusLine,
  systemPrompt,
} from "@/lib/chat";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

function bad(status: number, error: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status });
}

/** 클라이언트가 보낸 대화를 검증·정리 */
function cleanHistory(raw: unknown): Anthropic.MessageParam[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return "질문을 입력해 주세요";
  const msgs = raw
    .filter((m): m is { role: "user" | "assistant"; content: string } =>
      !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim() !== "")
    .slice(-CHAT_MAX_HISTORY)
    .map((m) => ({ role: m.role, content: m.content.slice(0, m.role === "user" ? CHAT_MAX_QUESTION : 3000) }));
  while (msgs.length && msgs[0].role !== "user") msgs.shift(); // 첫 메시지는 user
  const last = msgs[msgs.length - 1];
  if (!last || last.role !== "user") return "질문을 입력해 주세요";
  if ((raw[raw.length - 1] as { content: string }).content.length > CHAT_MAX_QUESTION) {
    return `질문은 ${CHAT_MAX_QUESTION}자까지 쓸 수 있어요`;
  }
  return msgs;
}

export async function POST(req: NextRequest) {
  if (!chatEnabled()) return bad(503, "AI 상담은 준비 중이에요", { code: "CHAT_DISABLED" });

  const session = await auth();
  const email = session?.user?.email;
  if (!email) return bad(401, "로그인한 회원만 쓸 수 있어요", { code: "LOGIN_REQUIRED" });
  const member = await findMemberByEmail(email).catch(() => null);
  if (!member) return bad(401, "회원 정보를 찾을 수 없어요", { code: "LOGIN_REQUIRED" });

  const body = await req.json().catch(() => ({}));
  const history = cleanHistory(body.messages);
  if (typeof history === "string") return bad(400, history);

  // 하루 한도 — 한도 안이면 1 올린 값, 넘었으면 null
  const today = kstToday();
  const { data: used, error: usageErr } = await db().rpc("chat_usage_take", {
    p_member: member.id,
    p_day: today,
    p_limit: CHAT_DAILY_LIMIT,
  });
  if (usageErr) {
    console.error("[api/chat] usage", usageErr);
    return bad(500, "잠시 후 다시 시도해 주세요");
  }
  if (used === null) {
    return bad(429, `오늘 질문 ${CHAT_DAILY_LIMIT}번을 모두 썼어요. 내일 다시 이용해 주세요.`, { code: "DAILY_LIMIT", remaining: 0 });
  }
  const remaining = Math.max(0, CHAT_DAILY_LIMIT - Number(used));

  const client = chatClient();
  const encoder = new TextEncoder();
  const messages: Anthropic.MessageParam[] = [...history];

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (s: string) => controller.enqueue(encoder.encode(s));
      let answered = false; // 모델이 쓴 글자가 하나라도 나갔는지
      let failed = false; // API·서버 오류로 끝났는지
      let needBreak = false; // 앞 회차에 쓴 글 뒤에 이어 쓸 때 줄을 바꾼다
      try {
        for (let round = 0; round <= CHAT_MAX_TOOL_ROUNDS; round++) {
          // 마지막 회차는 도구 호출 없이 답만. tools 목록은 그대로 두고 tool_choice 로 막는다 —
          // 앞 회차의 thinking 블록은 같은 system·tools·messages 에 묶여 있어서 tools 를 빼면 400 이 난다.
          const last = round === CHAT_MAX_TOOL_ROUNDS;
          const s = client.messages.stream({
            model: CHAT_MODEL,
            max_tokens: 2000,
            output_config: { effort: "low" },
            system: systemPrompt(today),
            tools: [SEARCH_TOOL],
            ...(last ? { tool_choice: { type: "none" as const } } : {}),
            messages,
          });
          for await (const event of s) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
              if (needBreak) write("\n\n");
              needBreak = false;
              answered = true;
              write(event.delta.text);
            }
            else if (event.type === "content_block_start" && event.content_block.type === "tool_use") write(statusLine("지원사업 찾는 중…"));
          }
          const msg = await s.finalMessage();

          if (msg.stop_reason === "refusal") {
            write("\n\n이 질문에는 답하기 어려워요. 지원사업에 대해 다시 물어봐 주세요.");
            break;
          }
          const toolUses = msg.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
          // max_tokens 로 끊긴 도구 호출은 입력이 잘렸을 수 있으니 실행하지 않는다
          if (msg.stop_reason !== "tool_use" || toolUses.length === 0) break;

          messages.push({ role: "assistant", content: msg.content });
          needBreak = answered;
          const results: Anthropic.ToolResultBlockParam[] = [];
          for (const t of toolUses) {
            const input = t.name === SEARCH_TOOL.name ? parseSearchInput(t.input) : null;
            if (!input) {
              results.push({ type: "tool_result", tool_use_id: t.id, is_error: true, content: "입력 형식이 잘못됐어요. query, region, category 를 문자열로 주세요." });
              continue;
            }
            const what = [input.region, input.category, input.query && `'${input.query}'`].filter(Boolean).join(" · ");
            write(statusLine(`${what || "전체"} 찾는 중…`));
            try {
              const found = await runSearch(input);
              results.push({ type: "tool_result", tool_use_id: t.id, content: found });
              write(statusLine(`${(JSON.parse(found) as { count: number }).count}건 찾았어요. 정리하는 중…`));
            } catch (err) {
              console.error("[api/chat] search", err);
              results.push({ type: "tool_result", tool_use_id: t.id, is_error: true, content: "검색 중 오류가 났어요." });
            }
          }
          // 다음이 마지막 회차면 검색 결과 뒤에 마무리 안내를 덧붙인다 (도구가 막힌 걸 모르면 검색을 흉내 내며 답이 망가진다).
          // 기존 메시지를 고치지 않고 뒤에 붙이기만 하므로 앞 회차 thinking 블록이 그대로 유효하다.
          const content: Anthropic.MessageParam["content"] =
            round + 1 === CHAT_MAX_TOOL_ROUNDS ? [...results, { type: "text", text: FINAL_ROUND_NOTE }] : results;
          messages.push({ role: "user", content });
        }
      } catch (err) {
        failed = true;
        if (err instanceof RateLimitError) write("\n\n지금 사용하는 분이 많아요. 잠시 후 다시 물어봐 주세요.");
        else if (err instanceof APIError) {
          console.error("[api/chat] api", err.status, err.message);
          write("\n\n답변을 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
        } else {
          console.error("[api/chat]", err);
          write("\n\n답변을 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
        }
      } finally {
        // 답변을 못 만들었으면 오늘 사용 횟수를 되돌린다 (화면은 끝난 뒤 GET 으로 남은 횟수를 다시 읽음)
        if (failed || !answered) {
          const { error } = await db().rpc("chat_usage_refund", { p_member: member.id, p_day: today });
          if (error) console.error("[api/chat] refund", error);
        }
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Chat-Remaining": String(remaining),
    },
  });
}

/** 화면에서 남은 횟수·사용 가능 여부 확인용 */
export async function GET() {
  if (!chatEnabled()) return NextResponse.json({ enabled: false });
  const session = await auth();
  const email = session?.user?.email;
  if (!email) return NextResponse.json({ enabled: true, loggedIn: false });
  const member = await findMemberByEmail(email).catch(() => null);
  if (!member) return NextResponse.json({ enabled: true, loggedIn: false });
  const { data } = await db().from("chat_usage").select("count").eq("member_id", member.id).eq("day", kstToday()).maybeSingle();
  const used = (data as { count: number } | null)?.count ?? 0;
  return NextResponse.json({ enabled: true, loggedIn: true, remaining: Math.max(0, CHAT_DAILY_LIMIT - used), limit: CHAT_DAILY_LIMIT });
}
