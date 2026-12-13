/**
 * 서식 다운로드 안내 페이지 — `/post/[slug]/download?i=0`
 *
 * 상세 페이지의 `다운로드 ↗` 가 이 페이지를 새 창으로 연다. 정부(복지로 등) 파일 주소로 바로 보내던 것을
 * 한 번 거쳐 가게 만든 이유는 두 가지다.
 *  - 서식이 어느 사업·어떤 파일인지, 함께 준비할 서류와 놓치기 쉬운 점을 파일 받기 전에 보여 준다
 *  - 받는 사람에게 광고가 노출되는 자리를 우리 사이트 안에 둔다 (정부 사이트에는 광고를 넣을 수 없다)
 *
 * 보안: 쿼리로 주소(url=...)를 받지 않는다. 주소를 받으면 우리 주소로 아무 데나 보내는 오픈 리다이렉트가 된다.
 * 글(slug)과 서식 번호(i)만 받고, 실제 파일 주소는 DB `programs.guide.forms[i]` 에서 찾아 https 인지 확인한다.
 * (blog_posts 에는 guide 가 없어 서식도 없다 — 상세 페이지와 같은 programs 행에서 읽는다)
 *
 * 애드센스: 파일 버튼만 있는 빈 화면은 도어웨이 페이지가 된다. 사업 안내·준비 서류·주의할 점을 함께 두고,
 * 버튼과 광고 사이는 넉넉히 띄운다(my-8). 검색 결과에는 내보내지 않는다(noindex, follow).
 * 2026-11-30: 광고가 위에 있으면 `공식 문서 다운받기` 버튼이 첫 화면 아래로 밀렸다 —
 * 제목 카드·다운로드 카드를 먼저 두고 광고 두 개는 그 아래(첫 번째는 다운로드 카드 다음,
 * 두 번째는 마무리 카드 앞)로 내렸다.
 * 2026-12-03: `?i=` 을 서버에서 읽어 요청마다 SSR 되던 화면(Workers 무료 CPU 10ms 초과 → 503/1102)을
 * 정적으로 바꿨다. 서식 번호로 정해지는 조각(형식 배지·제목·다운로드 카드·서식 정보 두 줄·다른 서식 목록)만
 * `components/FormDownloadParts.tsx` 가 브라우저에서 고른다. 경위: docs/isr-cache.md
 */
import { Breadcrumbs, BreadcrumbItem } from "@astryxdesign/core/Breadcrumbs";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import AdGate from "@/components/AdGate";
import ContactLines from "@/components/ContactLines";
import DocChecklist from "@/components/DocChecklist";
import { CATEGORY_COLORS, categoryLabel } from "@/lib/constants";
import { findProgramForDownload, isExpired, listFormProgramSlugs, listSitemapPrograms } from "@/lib/db";
import { loadOpenProgramCards } from "@/lib/calc-next-steps";
import { resolveDetailBlocks } from "@/lib/detail-blocks";
import { pickForm } from "@/lib/form-download";
import {
  FormCategoryBadge,
  FormDownloadCard,
  FormFactsRows,
  FormKindBadge,
  FormNameHeading,
  OtherFormsCard,
} from "@/components/FormDownloadParts";
import { agencyLabel, sourceLabel } from "@/lib/program-contact";
import { parseGuide } from "@/lib/program-guide";
import { categoryPageByCategory, plainText } from "@/lib/site";

// 배포 때 만든 HTML 을 그대로 보낸다(시간 갱신 없음, docs/isr-cache.md).
// 서식 번호(`?i=`)는 서버가 읽지 않는다 — 그 조각만 브라우저가 고른다(components/FormDownloadParts.tsx).
export const revalidate = false;

/**
 * 배포 때 서식 다운로드 안내도 미리 그려 둔다 — 첫 방문 요청에서 그리면 Workers 무료 CPU 10ms 를 넘겨
 * 503(1102)이 날 수 있다(상세 페이지의 generateStaticParams 와 같은 이유). 서식이 없는 글은 404 로 남고
 * (예전과 같은 응답), 배포 뒤 새로 들어온 글은 요청 때 그려진다. 빌드 때 DB 를 못 읽으면 미리 그리기를 건너뛴다.
 */
export async function generateStaticParams() {
  // 서식이 있는 글만 미리 그린다 (2026-12-12) — 예전에는 공개 글 앞 400건을 전부 그렸고,
  // 서식이 없는 글은 그린 뒤 notFound() 로 버려졌다. 그 400건을 배포마다 전 칸으로 읽던 것이
  // Supabase 전송량의 큰 몫이라, 서식(`guide.forms`)이 있는 글만 골라 그린다.
  // 조건을 못 쓰는 DB 면 빈 목록이 오므로 그때는 예전처럼 공개 글 앞 400건으로 물러선다.
  const formSlugs = await listFormProgramSlugs().catch(() => []);
  if (formSlugs.length) return formSlugs.map((slug) => ({ slug }));
  const rows = await listSitemapPrograms().catch(() => []);
  return rows.filter((row) => !!row.slug).slice(0, 400).map((row) => ({ slug: row.slug }));
}

/** 화면에서 보여 줄 만큼만 자른 한 줄 — 원문 문장을 새로 쓰지 않는다 */
function clip(text: string | null | undefined, max: number): string {
  const t = plainText(text ?? "");
  return t.length > max ? `${t.slice(0, max - 1).trim()}…` : t;
}

/**
 * generateMetadata 와 본문이 같은 요청에서 두 번 읽는다 — cache 로 DB 조회를 한 번만 한다.
 * slug 를 못 찾거나 쓸 수 있는 서식이 하나도 없으면 null → 페이지는 notFound().
 */
const loadDownload = cache(async (rawSlug: string) => {
  // 주소에 잘못된 % 인코딩이 섞이면 decodeURIComponent 가 던진다 — 500 대신 없는 글로 본다
  let slug: string;
  try {
    slug = decodeURIComponent(rawSlug);
  } catch {
    return null;
  }
  // 상세 페이지와 같은 공개 범위(published·draft·expired). 마감된 글도 서식은 참고용으로 남긴다.
  // 이 화면은 원문 본문을 그리지 않으므로 content_html 을 빼고 읽는다(lib/db.ts findProgramForDownload).
  const program = await findProgramForDownload(slug).catch(() => null);
  if (!program) return null;
  const guide = parseGuide(program.guide);
  const forms = guide?.forms;
  if (!pickForm(forms, 0)) return null;
  return { program, guide, forms: forms ?? [], slug: program.slug ?? slug };
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await loadDownload(slug);
  // 없는 글·서식 — 404 화면(noindex)이 뜬다. 메타데이터만 먼저 요청되는 경우에도 색인되지 않게 둔다
  if (!data) return { title: "서식을 찾을 수 없어요", robots: { index: false, follow: true } };
  const { program } = data;
  return {
    // 서식 이름은 주소(`?i=`)에 따라 달라진다 — 서버가 만드는 제목은 사업 단위까지만 적는다(색인 제외 화면)
    title: `${program.name} 첨부 파일 안내`,
    description: `${program.name} 신청에 딸린 서식·공고문 파일을 공식 사이트에서 다운로드하는 방법과 함께 준비할 서류, 놓치기 쉬운 점을 안내합니다.`,
    // 같은 내용이 상세 페이지에 이어지는 화면이라 검색 결과에서 중복으로 잡히지 않게 한다.
    // follow 는 남긴다 — 상세·출처로 가는 링크는 따라가게.
    robots: { index: false, follow: true },
  };
}

export default async function FormDownloadPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await loadDownload(slug);
  if (!data) notFound();

  const { program, guide, forms, slug: postSlug } = data;
  const detailHref = `/post/${encodeURIComponent(postSlug)}`;
  const color = CATEGORY_COLORS[program.category ?? ""] || "#64748b";
  const catPage = categoryPageByCategory(program.category ?? "");
  const source = sourceLabel(program.source);
  const agency = agencyLabel(program.provider_name, program.managing_agency);
  const checkedAt = (program.collected_at ?? program.source_updated_at ?? "").slice(0, 10);
  const expired = isExpired(program.status);
  // 함정·서류는 상세 페이지와 같은 규칙으로 채운다 — guide 가 비어 있어도 원문(체크리스트·요약)에서 뽑은 값이 있으면 쓴다
  const detail = resolveDetailBlocks(program, guide);
  const docs = detail.docs.slice(0, 6);
  const pitfalls = detail.pitfalls.slice(0, 3);
  const summary = clip(program.summary, 400);
  // 관련 공고 동선 — 같은 분야에서 지금 접수 중인 사업 3건(모자라면 전체에서). 서식만 받고 나가지 않게 한다.
  const related = await loadOpenProgramCards({
    categories: program.category ? [program.category] : [],
    excludeSlugs: [postSlug],
    limit: 3,
  }).catch(() => []);

  // 첫 줄(서식 파일·파일 형식)은 서식 번호에 따라 달라진다 — 브라우저가 고르는 FormFactsRows 가 그린다
  const facts: { label: string; value?: string; node?: React.ReactNode }[] = [
    { label: "지원사업", value: program.name },
    ...(source ? [{ label: "출처", value: source }] : []),
    ...(agency && agency !== source ? [{ label: "담당", value: agency }] : []),
    ...(program.contact ? [{ label: "문의", node: <ContactLines raw={program.contact} /> }] : []),
    ...(checkedAt ? [{ label: "확인일", value: checkedAt }] : []),
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <div className="max-w-5xl mx-auto px-4 py-8">
        <div className="mx-auto max-w-3xl">
          {/* 경로 — 현재 위치(서식 다운로드)까지 4단계. 2026-11-30 부터 사업명은 상세로 가는 링크이고,
              휴대폰에서도 줄이 바뀌지 않게 사업명만 말줄임한다 (globals.css .dl-crumbs). */}
          <Breadcrumbs label="현재 위치" separator="›" variant="supporting" className="dl-crumbs">
            <BreadcrumbItem href="/">홈</BreadcrumbItem>
            {program.category && (
              <BreadcrumbItem href={catPage ? `/category/${catPage.slug}` : `/?cat=${encodeURIComponent(program.category)}&all=1`}>
                {categoryLabel(program.category)} 지원사업
              </BreadcrumbItem>
            )}
            <BreadcrumbItem href={detailHref}>{program.name}</BreadcrumbItem>
            <BreadcrumbItem isCurrent>첨부 파일</BreadcrumbItem>
          </Breadcrumbs>

          <article className="mt-4 space-y-4">
            {expired && (
              <Banner
                status="warning"
                title="신청 기간이 끝난 사업입니다"
                description="파일은 참고용으로 다운로드할 수 있어요. 다음 공고가 나오면 알림으로 알려 드릴게요."
              />
            )}

            {/* 제목 — 어떤 사업의 어떤 파일인지 먼저 보여 준다 */}
            <Card elevation="low" padding={6}>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <FormCategoryBadge forms={forms} />
                {program.category && (
                  <Badge
                    label={categoryLabel(program.category)}
                    style={{ backgroundColor: `${color}15`, color, border: `1px solid ${color}30` }}
                  />
                )}
                <FormKindBadge forms={forms} />
              </div>
              <FormNameHeading forms={forms} />
              <p className="mt-3 text-base leading-relaxed text-[var(--text-muted)]">
                {program.name} 안내에 딸린 파일이에요. 신청서·서식이면 미리 적어 두고, 공고문·안내서면 신청 전에
                한 번 확인해 두면 놓치기 쉬운 조건을 줄일 수 있어요.
              </p>

              <p className="mt-4 text-xs leading-relaxed text-[var(--text-subtle)]">
                이 페이지는 파일을 복사해 두지 않아요. 아래 버튼을 누르면 {source ?? "출처 기관"} 공식 사이트가 열리고,
                파일은 그곳에서 다운로드됩니다.
              </p>
            </Card>

            {/* 파일 다운로드 — 이 페이지의 목적. 2026-11-30 부터 첫 광고보다 위에 둔다.
                전에는 광고(휴대폰 844px)가 먼저 나와, 정작 `공식 문서 다운받기` 버튼이
                첫 화면의 두 배 지점까지 밀렸다. 서식 정보 표(facts)도 이 카드 아래로 내려
                버튼이 휴대폰 첫 화면 안에 들어오게 했다.
                카드 안의 서식 이름·주소·형식 안내는 `?i=` 에 따라 달라진다 — FormDownloadCard 가 고른다. */}
            <FormDownloadCard forms={forms} slug={postSlug} programName={program.name} source={source} />

            {/* 서식 정보 — 누가 낸 서식이고 어느 기관에 물어보는지. 버튼을 누르기 전에 읽어야 하는 내용은 아니라
                다운로드 카드 아래로 내리고(2026-11-30), 광고보다는 위에 두어 광고가 정보를 가리지 않게 했다. */}
            <Card elevation="low" padding={6}>
              <Heading level={2}>첨부 파일 정보</Heading>
              <dl className="mt-4 divide-y divide-[var(--border)] border-y border-[var(--border)]">
                <FormFactsRows forms={forms} />
                {facts.map((f) => (
                  <div key={f.label} className="flex gap-4 py-2.5">
                    <dt className="w-16 shrink-0 pt-px text-[14px] text-[var(--text-subtle)]">{f.label}</dt>
                    <dd className="min-w-0 break-all text-sm leading-relaxed text-[var(--text)]">
                      {f.node ?? f.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>

            {/* 첫 광고 — 다운로드 카드를 지난 지점(버튼과는 mt-8 로 떨어뜨린다) */}
            <AdGate surface="in-article" slot="post-top" className="ad-banner-wrap my-8" />

            {summary && (
              <Card elevation="low" padding={6}>
                <Heading level={2}>어떤 지원사업의 파일인가요</Heading>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">{summary}</p>
                <p className="mt-3 text-[13px]">
                  <Link href={detailHref} className="text-[var(--accent-dark)] underline underline-offset-2">
                    {program.name} 자격·금액·신청 방법 보기 →
                  </Link>
                </p>
              </Card>
            )}

            {docs.length > 0 && (
              <section>
                <p className="mb-2 px-1 text-[13.5px] text-[var(--text-subtle)]">
                  이 사업 공고에서 확인한 서류예요. 신청하기 전에 미리 챙겨 두면 한 번에 끝낼 수 있어요.
                </p>
                {/* 상세 페이지와 같은 체크리스트(localStorage 키 = 글 slug) — 어디서 체크해도 이어서 보인다 */}
                <DocChecklist docs={docs} slug={postSlug} />
                {detail.docs.length > docs.length && (
                  <p className="mt-2 px-1 text-[13px] text-[var(--text-subtle)]">
                    외 {detail.docs.length - docs.length}개는{" "}
                    <Link href={`${detailHref}#doccheck`} className="underline underline-offset-2">
                      지원사업 안내의 서류 체크리스트
                    </Link>
                    에서 볼 수 있어요.
                  </p>
                )}
              </section>
            )}

            {pitfalls.length > 0 && (
              <Card elevation="low" padding={6}>
                <Heading level={2}>작성·제출할 때 자주 놓치는 점</Heading>
                <ul className="mt-3 space-y-3">
                  {pitfalls.map((p) => (
                    <li key={p.title}>
                      <p className="text-sm font-semibold leading-snug text-[var(--text)]">{p.title}</p>
                      {p.detail && <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--text-muted)]">{p.detail}</p>}
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {/* 같은 글의 다른 서식 — 목록은 고른 서식에 따라 달라진다(FormDownloadsParts) */}
            <OtherFormsCard forms={forms} slug={postSlug} />

            {/* 관련 공고 동선 — 이 사업과 같은 분야에서 지금 접수 중인 글. 서식만 받고 사이트를 떠나지 않게
                내부 링크를 둔다(이 화면 자체는 noindex 라 검색 유입이 아니라 이동 동선이 목적이다). */}
            {related.length > 0 && (
              <Card elevation="low" padding={6}>
                <Heading level={2}>지금 접수 중인 다른 지원사업</Heading>
                <p className="mt-1 text-[13.5px] text-[var(--text-subtle)]">
                  파일을 챙기는 김에 함께 살펴보세요. 마감이 가까운 순서예요.
                </p>
                <ul className="mt-3 divide-y divide-[var(--border)]">
                  {related.map((p) => (
                    <li key={p.slug} className="py-3">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/post/${encodeURIComponent(p.slug)}`}
                          className="min-w-0 break-all text-sm font-semibold leading-snug text-[var(--text)] underline-offset-2 hover:underline"
                        >
                          {p.name}
                        </Link>
                        <Badge variant={p.dday.startsWith("D-") && Number(p.dday.slice(2)) <= 7 ? "error" : "neutral"} label={p.dday} />
                      </div>
                      {p.amount && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[var(--text-muted)]">{p.amount}</p>}
                      <p className="mt-1 text-[12.5px] text-[var(--text-subtle)]">{p.deadlineText}</p>
                    </li>
                  ))}
                </ul>
                {catPage && (
                  <p className="mt-3 text-[13px]">
                    <Link href={`/category/${catPage.slug}`} className="text-[var(--accent-dark)] underline underline-offset-2">
                      {categoryLabel(program.category ?? "")} 지원사업 전체 보기 →
                    </Link>
                  </p>
                )}
              </Card>
            )}

            {/* 둘째 광고 — 본문 카드를 다 읽고 마무리로 넘어가는 자리. 다운로드 버튼과는 여러 화면 떨어져 있고,
                첫 광고와도 카드 여러 장으로 떨어져 있다 */}
            <AdGate surface="in-article" slot="post-mid" className="ad-banner-wrap my-8" />

            {/* 마무리 — 어디로 돌아가고, 무엇을 믿어야 하는지 */}
            <Card elevation="low" padding={6}>
              <Heading level={2}>다운로드한 파일, 이렇게 쓰세요</Heading>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[var(--text-muted)]">
                <li>· 서식에 적는 내용은 공고의 신청 자격·기간과 같은지 먼저 확인하세요.</li>
                <li>· 제출처와 제출 방법은 사업마다 달라요. {agency ?? source ?? "공고의 안내"}에 적힌 방법을 따라 주세요.</li>
                <li>· 파일이 개정되면 예전 파일과 내용이 다를 수 있어요. 신청 직전에 이 페이지에서 다시 다운받는 편이 안전해요.</li>
              </ul>
              <p className="mt-4 text-xs leading-relaxed text-[var(--text-subtle)]">
                복지모아는 정부 공식 사이트가 아니에요. 최신 공고문과 제출 방법은 {agency ?? source ?? "출처 기관"} 안내를 따르세요.
                {checkedAt ? ` 이 글의 정보는 ${checkedAt} 에 확인했어요.` : ""}
              </p>
              <div className="mt-4">
                <Button label="← 지원사업 상세로 돌아가기" variant="secondary" size="lg" href={detailHref} />
              </div>
            </Card>
          </article>
        </div>
      </div>
    </div>
  );
}
