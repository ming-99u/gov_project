import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import {
  fetchEligibleCandidates,
  toEligibility,
  toProgramRecord,
  toProfile,
  type ProfileRow,
  type MemberRow,
} from "@/lib/db";
import { incomeRatio, matchEligibility } from "@/lib/eligibility";
import {
  alreadySent,
  logSent,
  listSubscriptions,
  sendPush,
  sendEmail,
} from "@/lib/notify";

/** Vercel Cron 이 호출한다. 최대 5분. */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** 한 번에 알릴 최대 건수 — 10건씩 오는 알림은 스팸으로 읽힌다 */
const MAX_PER_MEMBER = 3;
/** 신규로 볼 기간 */
const NEW_WITHIN_DAYS = 3;

function emailHtml(items: { name: string; amount: string; url: string }[], siteUrl: string) {
  const rows = items
    .map(
      (it) => `
    <tr><td style="padding:14px 0;border-bottom:1px solid #E9E4DB">
      <a href="${it.url}" style="color:#191714;text-decoration:none;font-weight:700;font-size:15px">${it.name}</a>
      ${it.amount ? `<div style="color:#635D54;font-size:13px;margin-top:4px">${it.amount}</div>` : ""}
    </td></tr>`
    )
    .join("");

  return `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif;max-width:560px;margin:0 auto;padding:32px 24px;background:#FBFAF8">
  <p style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9C958B;margin:0 0 10px">복지알리미</p>
  <h1 style="font-size:22px;font-weight:800;letter-spacing:-.03em;color:#191714;margin:0 0 8px">
    조건에 맞는 새 지원사업 ${items.length}건
  </h1>
  <p style="font-size:14px;line-height:1.6;color:#635D54;margin:0 0 20px">
    저장하신 조건으로 확인한 결과입니다. 최종 자격은 기관 심사로 결정되니 공고를 꼭 확인해주세요.
  </p>
  <table style="width:100%;border-collapse:collapse">${rows}</table>
  <p style="margin:28px 0 0">
    <a href="${siteUrl}/me" style="display:inline-block;background:#B3541E;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px">
      내 조건으로 전체 보기
    </a>
  </p>
  <p style="font-size:11px;color:#9C958B;margin-top:28px;line-height:1.6">
    알림을 원치 않으시면 <a href="${siteUrl}/mypage" style="color:#8E3F14">마이페이지</a>에서 끄실 수 있습니다.
  </p>
</div>`;
}

export async function GET(req: NextRequest) {
  // Vercel Cron 은 이 헤더를 붙여 호출한다. 외부에서 임의 호출되면 안 된다.
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  if (!secret || authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const siteUrl = process.env.NEXT_PUBLIC_URL || "https://bokji-alimi.com";
  const since = new Date(Date.now() - NEW_WITHIN_DAYS * 864e5).toISOString();

  const stats = { members: 0, emails: 0, pushes: 0, skipped: 0 };

  try {
    // 프로필을 저장한 회원만 대상 — 조건 없이 보내면 그냥 광고다
    const { data: profileRows, error } = await db()
      .from("user_profiles")
      .select("*");
    if (error) throw new Error(error.message);

    for (const row of (profileRows ?? []) as ProfileRow[]) {
      const profile = toProfile(row);
      if (!profile) continue;

      const { data: memberData } = await db()
        .from("members")
        .select("*")
        .eq("id", row.member_id)
        .maybeSingle();
      const member = memberData as MemberRow | null;
      if (!member || member.active === false) continue;

      stats.members++;

      const ratio =
        profile.monthlyIncome !== null
          ? incomeRatio(profile.monthlyIncome, profile.householdSize)
          : null;

      const candidates = await fetchEligibleCandidates({
        incomeRatio: ratio,
        age: profile.age,
        householdSize: profile.householdSize,
        region: profile.region,
        conditions: profile.conditions,
        limit: 40,
      });

      // 조건을 확실히 충족하는 것만 알린다. "확인 필요"까지 보내면 신뢰를 잃는다.
      const matched = candidates
        .filter((row) => matchEligibility(profile, toEligibility(row)).verdict === "likely")
        .filter((row) => !row.created_at || row.created_at >= since);

      if (matched.length === 0) {
        stats.skipped++;
        continue;
      }

      // ── 이메일 ──
      if (member.email && member.email_notify !== false) {
        const sent = await alreadySent(member.id, "email");
        const fresh = matched.filter((m) => !sent.has(m.id)).slice(0, MAX_PER_MEMBER);
        if (fresh.length > 0) {
          const items = fresh.map((m) => {
            const f = toProgramRecord(m).fields;
            return {
              name: f.사업명,
              amount: f.지원금액 ?? "",
              url: f.슬러그 ? `${siteUrl}/post/${encodeURIComponent(f.슬러그)}` : (f.공식URL ?? siteUrl),
            };
          });
          const ok = await sendEmail(
            member.email,
            `조건에 맞는 새 지원사업 ${items.length}건`,
            emailHtml(items, siteUrl)
          );
          if (ok) {
            await logSent(member.id, fresh.map((m) => m.id), "email");
            stats.emails++;
          }
        }
      }

      // ── 웹푸시 ──
      const subs = await listSubscriptions(member.id);
      if (subs.length > 0) {
        const sent = await alreadySent(member.id, "push");
        const fresh = matched.filter((m) => !sent.has(m.id)).slice(0, MAX_PER_MEMBER);
        if (fresh.length > 0) {
          const first = toProgramRecord(fresh[0]).fields;
          const payload = {
            title: `조건에 맞는 지원사업 ${fresh.length}건`,
            body:
              fresh.length === 1
                ? first.사업명
                : `${first.사업명} 외 ${fresh.length - 1}건`,
            url: `${siteUrl}/me`,
            tag: "bokji-match",
          };
          let delivered = false;
          for (const sub of subs) {
            const r = await sendPush(sub, payload);
            if (r === "sent") delivered = true;
          }
          if (delivered) {
            await logSent(member.id, fresh.map((m) => m.id), "push");
            stats.pushes++;
          }
        }
      }
    }

    return NextResponse.json({ ok: true, ...stats });
  } catch (err) {
    console.error("[cron/notify]", err);
    return NextResponse.json({ error: "알림 발송 실패" }, { status: 500 });
  }
}
