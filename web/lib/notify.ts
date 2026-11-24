/**
 * 알림 발송 — 이메일(Resend) + 웹푸시(VAPID)
 *
 * 카카오 알림톡은 사업자등록·비즈니스 채널 심사가 필요해 제외했다.
 * 두 채널 모두 무료이고 사업자등록 없이 쓸 수 있다.
 *
 * 발송 로직을 파이프라인(Python)이 아니라 웹에 둔 이유:
 * 자격 매칭기(lib/eligibility.ts)가 여기 있어서, 알림 대상 판정과
 * 화면에 보여주는 판정이 같은 코드를 쓰게 된다. 두 벌로 나뉘면
 * "화면엔 떴는데 알림은 안 온다"가 생긴다.
 */
import { sendNotification, setVapidDetails } from "web-push";
import { db } from "./supabase";

// ── 웹푸시 ────────────────────────────────────────────────

let vapidReady = false;

function initVapid(): boolean {
  if (vapidReady) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:noreply@example.com";
  if (!pub || !priv) return false;
  setVapidDetails(subject, pub, priv);
  vapidReady = true;
  return true;
}

export interface PushSubscriptionRow {
  id: string;
  member_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

/**
 * 한 구독에 푸시를 보낸다.
 * 410/404 는 구독이 죽은 것이므로 조용히 정리한다 — 재시도해도 살아나지 않는다.
 */
export async function sendPush(
  sub: PushSubscriptionRow,
  payload: PushPayload
): Promise<"sent" | "gone" | "failed"> {
  if (!initVapid()) return "failed";

  try {
    await sendNotification(
      {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.p256dh, auth: sub.auth },
      },
      JSON.stringify(payload),
      { TTL: 60 * 60 * 24 }
    );
    return "sent";
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await db().from("push_subscriptions").delete().eq("id", sub.id);
      return "gone";
    }
    console.error("[push] 발송 실패:", status, err);
    return "failed";
  }
}

export async function listSubscriptions(memberId: string): Promise<PushSubscriptionRow[]> {
  const { data, error } = await db()
    .from("push_subscriptions")
    .select("*")
    .eq("member_id", memberId);
  if (error) return [];
  return (data ?? []) as PushSubscriptionRow[];
}

// ── 이메일 ────────────────────────────────────────────────

/**
 * 메일을 보낼 수 있는 상태인지 — 키가 없으면 `sendEmail` 은 아무것도 안 하고 false 를 돌려준다.
 * 호출부가 "보냈다" 고 말하기 전에 이걸 먼저 봐야 한다 (api/auth/forgot 처럼).
 */
export function isEmailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.RESEND_FROM;
}

/** 설정 누락 경고는 프로세스당 한 번만 — 크론이 회원 수만큼 같은 줄을 찍지 않게 */
let warnedNoEmailConfig = false;

export async function sendEmail(
  to: string,
  subject: string,
  html: string
): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!key || !from) {
    // 조용히 false 만 돌려주면 "메일 보냈어요" 화면 뒤에서 아무 일도 안 일어난 걸 아무도 모른다
    if (!warnedNoEmailConfig) {
      warnedNoEmailConfig = true;
      console.error(
        `[email] 발송하지 않음 — ${!key ? "RESEND_API_KEY" : "RESEND_FROM"} 가 없습니다. ` +
        "메일이 필요한 기능(비밀번호 찾기·알림)이 전부 멈춘 상태입니다."
      );
    }
    return false;
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html }),
    });
    if (!res.ok) {
      console.error("[email] 발송 실패:", res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error("[email] 발송 오류:", err);
    return false;
  }
}

// ── 발송 이력 ─────────────────────────────────────────────

/** 이미 보낸 사업 id 집합 — 같은 걸 두 번 보내지 않기 위해 */
export async function alreadySent(
  memberId: string,
  channel: string
): Promise<Set<string>> {
  const { data, error } = await db()
    .from("notification_log")
    .select("program_id")
    .eq("member_id", memberId)
    .eq("channel", channel);
  if (error) return new Set();
  return new Set((data ?? []).map((r: { program_id: string }) => r.program_id));
}

export async function logSent(
  memberId: string,
  programIds: string[],
  channel: string
): Promise<void> {
  if (programIds.length === 0) return;
  await db()
    .from("notification_log")
    .upsert(
      programIds.map((program_id) => ({ member_id: memberId, program_id, channel })),
      { onConflict: "member_id,program_id,channel", ignoreDuplicates: true }
    );
}
