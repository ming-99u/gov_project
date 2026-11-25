import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { SITE_URL, plainText } from "@/lib/site";
import { daysUntil, deadlineEnd } from "@/lib/deadline";
import { fetchEligibleCandidates, toEligibility, toProgramRecord } from "@/lib/db";
import { toProfile, listAllProfiles, findMemberById } from "@/lib/db-member";
import { incomeRatio, matchEligibility } from "@/lib/eligibility";
import {
  alreadySent,
  logSent,
  listSubscriptions,
  sendPush,
  sendEmail,
  isEmailConfigured,
} from "@/lib/notify";

/** 매일 09:00 크론이 호출한다 — Vercel Cron(vercel.json) 또는 GitHub Actions(notify-cron.yml). 최대 5분. */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** 한 번에 알릴 최대 건수 — 10건씩 오는 알림은 스팸으로 읽힌다 */
const MAX_PER_MEMBER = 3;
/** 신규로 볼 기간 */
const NEW_WITHIN_DAYS = 3;

/**
 * 마감 알림 단계 — 크론이 하루 빠져도 놓치지 않도록 "정확히 그날"이 아니라 구간으로 본다.
 *   d7: 마감 2~7일 전에 한 번, d1: 마감 당일~하루 전에 한 번
 */
const DEADLINE_STAGES = [
  { key: "deadline7", min: 2, max: 7 },
  { key: "deadline1", min: 0, max: 1 },
] as const;

/** 크론 응답에 넣을 계획 — 이메일 주소는 가린다 */
interface PlanItem {
  member: string;
  kind: "new" | "deadline7" | "deadline1";
  channel: "email" | "push";
  programs: string[];
}
/** 새 지원 알림 한 건 — check: 자격 조건을 확인하지 못한 사업 (지역·전국만 맞음) */
interface NewItem { name: string; amount: string; url: string; check: boolean }

/** 알림 제목 — 전부 조건 충족이면 '조건에 맞는', 아니면 지역 기준이라고 정직하게 */
function newTitle(count: number, allLikely: boolean, region: string | null) {
  return allLikely ? `조건에 맞는 새 지원사업 ${count}건` : `${region ? `${region}·` : ""}전국 새 지원사업 ${count}건`;
}

const maskId = (id: string) => (id.length > 6 ? `${id.slice(0, 3)}…${id.slice(-3)}` : "***");

function deadlineEmailHtml(items: { name: string; days: number; url: string }[], siteUrl: string) {
  const rows = items
    .map(
      (it) => `
    <tr><td style="padding:14px 0;border-bottom:1px solid #E9E4DB">
      <span style="display:inline-block;min-width:64px;color:#D6453D;font-weight:800;font-size:13px">${it.days === 0 ? "오늘 마감" : `D-${it.days}`}</span>
      <a href="${it.url}" style="color:#191714;text-decoration:none;font-weight:700;font-size:15px">${it.name}</a>
    </td></tr>`
    )
    .join("");
  return `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif;max-width:560px;margin:0 auto;padding:32px 24px;background:#FBFAF8">
  <p style="font-size:11px;font-weight:700;letter-spacing:.08em;color:#9C958B;margin:0 0 10px">복지알리미</p>
  <h1 style="font-size:22px;font-weight:800;letter-spacing:-.03em;color:#191714;margin:0 0 8px">찜한 지원 마감이 다가와요</h1>
  <p style="font-size:14px;line-height:1.6;color:#635D54;margin:0 0 20px">마감 전에 신청 서류와 자격을 한 번 더 확인해 보세요.</p>
  <table style="width:100%;border-collapse:collapse">${rows}</table>
  <p style="margin:28px 0 0">
    <a href="${siteUrl}/mypage" style="display:inline-block;background:#3569E8;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px">찜한 지원 보기</a>
  </p>
  <p style="font-size:11px;color:#9C958B;margin-top:28px;line-height:1.6">
    알림을 원치 않으시면 <a href="${siteUrl}/mypage" style="color:#3569E8">마이페이지</a>에서 찜을 해제하거나 알림을 끄실 수 있어요.
  </p>
</div>`;
}

function emailHtml(items: NewItem[], title: string, siteUrl: string) {
  const rows = items
    .map(
      (it) => `
    <tr><td style="padding:14px 0;border-bottom:1px solid #E9E4DB">
      <a href="${it.url}" style="color:#191714;text-decoration:none;font-weight:700;font-size:15px">${it.name}</a>
      ${it.amount ? `<div style="color:#635D54;font-size:13px;margin-top:4px">${it.amount}</div>` : ""}
      ${it.check ? `<div style="color:#9C958B;font-size:12px;margin-top:4px">자격 조건은 공고에서 확인해 주세요</div>` : ""}
    </td></tr>`
    )
    .join("");

  return `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo',sans-serif;max-width:560px;margin:0 auto;padding:32px 24px;background:#FBFAF8">
  <p style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9C958B;margin:0 0 10px">복지알리미</p>
  <h1 style="font-size:22px;font-weight:800;letter-spacing:-.03em;color:#191714;margin:0 0 8px">
    ${title}
  </h1>
  <p style="font-size:14px;line-height:1.6;color:#635D54;margin:0 0 20px">
    저장하신 조건(지역·나이·소득 등)으로 고른 최근 3일 새 공고예요. 최종 자격은 기관 심사로 결정되니 공고를 꼭 확인해 주세요.
  </p>
  <table style="width:100%;border-collapse:collapse">${rows}</table>
  <p style="margin:28px 0 0">
    <a href="${siteUrl}/me" style="display:inline-block;background:#3569E8;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px">
      내 조건으로 전체 보기
    </a>
  </p>
  <p style="font-size:11px;color:#9C958B;margin-top:28px;line-height:1.6">
    알림을 원치 않으시면 <a href="${siteUrl}/mypage" style="color:#3569E8">찜·알림</a>에서 끄실 수 있어요.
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

  // ?dry=1 — 보내지 않고 "누구에게 무엇을 보낼지"만 돌려준다 (시험용)
  const dry = req.nextUrl.searchParams.get("dry") === "1";
  const plan: PlanItem[] = [];
  const siteUrl = SITE_URL;
  const since = new Date(Date.now() - NEW_WITHIN_DAYS * 864e5).toISOString();

  const stats = { members: 0, emails: 0, pushes: 0, skipped: 0, deadlineEmails: 0, deadlinePushes: 0 };

  try {
    // 프로필을 저장한 회원만 대상 — 조건 없이 보내면 그냥 광고다
    // 복호화를 거쳐 읽는다 — 직접 테이블을 보면 암호문이 그대로 온다 (lib/db.ts)
    const profileRows = await listAllProfiles();

    for (const row of profileRows) {
      const profile = toProfile(row);
      if (!profile) continue;

      // 회원 행은 복호화를 거쳐 읽는다 — 테이블을 직접 select 하면 email 이 암호문일 때 그대로 온다
      const member = await findMemberById(row.member_id).catch(() => null);
      if (!member || member.active === false) continue;

      stats.members++;

      const ratio =
        profile.monthlyIncome !== null
          ? incomeRatio(profile.monthlyIncome, profile.householdSize)
          : null;

      const candidates = await fetchEligibleCandidates({
        incomeRatio: ratio,
        householdSize: profile.householdSize,
        region: profile.region,
        conditions: profile.conditions,
        limit: 200, // 다른 지역·오래된 사업을 거른 뒤에도 남도록
      });

      // 알릴 대상: 조건 충족(likely) + 확인 필요 중 내 시도·전국 사업. 미해당(다른 시도·자격 미달)은 보내지 않는다.
      // 자격 조건 칸이 아직 대부분 비어 있어 likely 만 보내면 알림이 0건이 된다 → 지역 기준으로 넓히되 메일에 '확인 필요'를 표시.
      const verdicts = new Map<string, ReturnType<typeof matchEligibility>>();
      const matched = candidates
        .filter((row) => row.created_at && row.created_at >= since)
        .filter((row) => {
          const m = matchEligibility(profile, toEligibility(row), { region: row.region, district: row.district });
          verdicts.set(row.id, m);
          return m.verdict === "likely" || (m.verdict === "maybe" && (m.regionFit === "same" || m.regionFit === "national"));
        })
        .sort((a, b) => verdicts.get(b.id)!.score - verdicts.get(a.id)!.score);

      if (matched.length === 0) {
        stats.skipped++;
        continue;
      }

      // ── 이메일 ──
      if (member.email && member.email_notify !== false) {
        const sent = await alreadySent(member.id, "email");
        const fresh = matched.filter((m) => !sent.has(m.id)).slice(0, MAX_PER_MEMBER);
        if (fresh.length > 0) {
          const items: NewItem[] = fresh.map((m) => {
            const f = toProgramRecord(m).fields;
            return {
              name: f.사업명,
              amount: plainText(f.지원금액 ?? "").slice(0, 120),
              url: f.슬러그 ? `${siteUrl}/post/${encodeURIComponent(f.슬러그)}` : (f.공식URL ?? siteUrl),
              check: verdicts.get(m.id)?.verdict !== "likely",
            };
          });
          const title = newTitle(items.length, items.every((i) => !i.check), profile.region);
          if (dry) plan.push({ member: maskId(member.id), kind: "new", channel: "email", programs: items.map((i) => i.name) });
          const ok = dry || (await sendEmail(
            member.email,
            title,
            emailHtml(items, title, siteUrl)
          ));
          if (ok && !dry) {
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
            title: newTitle(fresh.length, fresh.every((m) => verdicts.get(m.id)?.verdict === "likely"), profile.region),
            body:
              fresh.length === 1
                ? first.사업명
                : `${first.사업명} 외 ${fresh.length - 1}건`,
            url: `${siteUrl}/me`,
            tag: "bokji-match",
          };
          if (dry) {
            plan.push({ member: maskId(member.id), kind: "new", channel: "push", programs: fresh.map((m) => toProgramRecord(m).fields.사업명) });
          } else {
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
    }

    // ── 찜한 지원 마감 알림 (D-7, D-1) ───────────────────────
    await notifyDeadlines({ dry, plan, stats, siteUrl });

    // emailConfigured 를 같이 돌려준다 — dry 는 sendEmail 을 아예 안 부르므로,
    // 이게 없으면 "?dry=1 돌려서 멀쩡해 보였는데 실제로는 한 통도 안 나가는" 상태를 못 잡는다
    return NextResponse.json({
      ok: true,
      dry,
      emailConfigured: isEmailConfigured(),
      ...stats,
      ...(dry ? { plan } : {}),
    });
  } catch (err) {
    console.error("[cron/notify]", err);
    return NextResponse.json({ error: "알림 발송 실패" }, { status: 500 });
  }
}

// ── 마감 임박 알림 ─────────────────────────────────────────

interface BookmarkJoinRow {
  member_id: string;
  programs: { id: string; name: string | null; slug: string | null; url: string | null; deadline: string | null; application_end: string | null } | null;
}

async function notifyDeadlines(ctx: {
  dry: boolean;
  plan: PlanItem[];
  stats: { deadlineEmails: number; deadlinePushes: number };
  siteUrl: string;
}) {
  const { dry, plan, stats, siteUrl } = ctx;
  // members 를 조인해 오지 않는다 — members.email 은 017 이후 암호문일 수 있어
  // 조인 결과를 그대로 쓰면 암호문으로 메일을 보내게 된다. 회원은 findMemberById 로 복호화해 읽는다.
  const { data, error } = await db()
    .from("bookmarks")
    .select("member_id, programs(id,name,slug,url,deadline,application_end)");
  if (error) throw new Error(`bookmarks 조회 실패: ${error.message}`);

  // 회원별로 묶기
  const byMember = new Map<string, BookmarkJoinRow[]>();
  for (const row of (data ?? []) as unknown as BookmarkJoinRow[]) {
    if (!row.programs) continue;
    const list = byMember.get(row.member_id) ?? [];
    list.push(row);
    byMember.set(row.member_id, list);
  }

  for (const [memberId, rows] of Array.from(byMember.entries())) {
    // 회원 한 명당 한 번만 조회 — 알림 단계(D-7·D-1)마다 다시 읽지 않는다
    const member = await findMemberById(memberId).catch(() => null);
    if (!member || member.active === false) continue;
    const subs = await listSubscriptions(memberId);

    for (const stage of DEADLINE_STAGES) {
      const due = rows
        .map((r) => {
          const p = r.programs!;
          const end = deadlineEnd(p.application_end, p.deadline);
          return end ? { p, days: daysUntil(end) } : null;
        })
        .filter((x): x is NonNullable<typeof x> => !!x && x.days >= stage.min && x.days <= stage.max)
        .sort((a, b) => a.days - b.days);
      if (due.length === 0) continue;

      const items = due.map(({ p, days }) => ({
        id: p.id,
        name: plainText(p.name) || "찜한 지원사업",
        days,
        url: p.slug ? `${siteUrl}/post/${encodeURIComponent(p.slug)}` : (p.url ?? `${siteUrl}/mypage`),
      }));

      // 이메일
      if (member.email && member.email_notify !== false) {
        const channel = `${stage.key}:email`;
        const sent = await alreadySent(memberId, channel);
        const fresh = items.filter((i) => !sent.has(i.id));
        if (fresh.length > 0) {
          const subject = fresh[0].days === 0
            ? `오늘 마감: ${fresh[0].name}${fresh.length > 1 ? ` 외 ${fresh.length - 1}건` : ""}`
            : `찜한 지원 마감 D-${fresh[0].days}: ${fresh[0].name}${fresh.length > 1 ? ` 외 ${fresh.length - 1}건` : ""}`;
          if (dry) {
            plan.push({ member: maskId(memberId), kind: stage.key, channel: "email", programs: fresh.map((i) => `${i.name} (D-${i.days})`) });
          } else if (await sendEmail(member.email, subject, deadlineEmailHtml(fresh, siteUrl))) {
            await logSent(memberId, fresh.map((i) => i.id), channel);
            stats.deadlineEmails++;
          }
        }
      }

      // 웹푸시
      if (subs.length > 0) {
        const channel = `${stage.key}:push`;
        const sent = await alreadySent(memberId, channel);
        const fresh = items.filter((i) => !sent.has(i.id));
        if (fresh.length > 0) {
          if (dry) {
            plan.push({ member: maskId(memberId), kind: stage.key, channel: "push", programs: fresh.map((i) => `${i.name} (D-${i.days})`) });
            continue;
          }
          const first = fresh[0];
          const payload = {
            title: first.days === 0 ? "오늘 마감이에요" : `찜한 지원 마감 D-${first.days}`,
            body: fresh.length === 1 ? first.name : `${first.name} 외 ${fresh.length - 1}건`,
            url: fresh.length === 1 ? first.url : `${siteUrl}/mypage`,
            tag: `bokji-${stage.key}`,
          };
          let delivered = false;
          for (const sub of subs) {
            if ((await sendPush(sub, payload)) === "sent") delivered = true;
          }
          if (delivered) {
            await logSent(memberId, fresh.map((i) => i.id), channel);
            stats.deadlinePushes++;
          }
        }
      }
    }
  }
}
