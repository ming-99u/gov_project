/**
 * /contact 를 Astryx 부품으로 다시 짠 시험 화면. 내용은 app/contact/page.tsx 와 같다.
 * 원본과 나란히 열어 모양·글꼴·간격을 비교하는 용도.
 */
import type { Metadata } from "next";
import { Banner } from "@astryxdesign/core/Banner";
import { BreadcrumbItem, Breadcrumbs } from "@astryxdesign/core/Breadcrumbs";
import { Heading } from "@astryxdesign/core/Heading";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Section } from "@astryxdesign/core/Section";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { OPERATOR } from "@/lib/site";

const TITLE = "문의·오류 신고";

export const metadata: Metadata = { title: `${TITLE} (Astryx 시험)` };

const OFFICIAL = [
  { topic: "복지 서비스 전반", org: "보건복지상담센터", phone: "129", site: "복지로", href: "https://www.bokjiro.go.kr" },
  { topic: "정부 서비스·보조금", org: "정부민원안내 콜센터", phone: "110", site: "정부24", href: "https://www.gov.kr" },
  { topic: "실업급여·육아휴직 급여", org: "고용노동부 고객상담센터", phone: "1350", site: "고용보험", href: "https://www.ei.go.kr" },
  { topic: "창업 지원", site: "K-Startup", href: "https://www.k-startup.go.kr" },
  { topic: "청년 정책", site: "온통청년", href: "https://www.youthcenter.go.kr" },
];

export default function AstryxContactPage() {
  return (
    <Section variant="transparent" maxWidth={768} paddingBlock={10} paddingInline={4} className="mx-auto">
      <VStack gap={8}>
        <VStack gap={3}>
          <Breadcrumbs variant="supporting" label="경로">
            <BreadcrumbItem href="/">홈</BreadcrumbItem>
            <BreadcrumbItem isCurrent>{TITLE}</BreadcrumbItem>
          </Breadcrumbs>
          <Heading level={1}>{TITLE}</Heading>
          <Text as="p" display="block" color="secondary">
            정보가 틀렸거나 바뀐 것을 발견하셨다면 알려 주세요. 원문과 대조해서 고치고, 고친 날짜로 정보 확인일을 바꿔요.
          </Text>
        </VStack>

        <VStack gap={3}>
          <Heading level={2}>연락처</Heading>
          <List hasDividers edge="flush">
            <ListItem
              label="이메일"
              endContent={
                OPERATOR.email ? (
                  <Link href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</Link>
                ) : (
                  <Text color="secondary">준비 중</Text>
                )
              }
            />
            <ListItem label="운영" endContent={<Text color="secondary">{OPERATOR.name}</Text>} />
          </List>
          <Text type="supporting" display="block">보통 영업일 기준 3일 안에 답장해요.</Text>
        </VStack>

        <VStack gap={3}>
          <Heading level={2}>오류 신고할 때 적어 주시면 좋은 것</Heading>
          <List listStyle="decimal" edge="flush">
            <ListItem label="페이지 주소" description={<Text type="supporting">예: gov.mmiinngg.com/post/…</Text>} />
            <ListItem label="틀린 부분" description={<Text type="supporting">예: “신청 기간이 12월 31일까지로 바뀌었어요”</Text>} />
            <ListItem label="바른 정보를 확인한 곳" description={<Text type="supporting">공고문 링크, 담당 기관 안내 등</Text>} />
          </List>
        </VStack>

        <VStack gap={3}>
          <Heading level={2}>이런 문의는 공식 기관으로 해 주세요</Heading>
          <Banner
            status="info"
            collapsible={false}
            title="복지알리미는 공식 정부 사이트가 아니에요"
            description="신청 접수, 자격 심사, 지급 일정, 개인 서류 확인은 할 수 없어요. 아래 기관이나 각 상세 페이지에 적힌 담당 기관으로 문의해 주세요."
          />
          <List hasDividers edge="flush">
            {OFFICIAL.map((o) => (
              <ListItem
                key={o.site}
                label={o.topic}
                description={o.org ? <Text type="supporting">{o.org} {o.phone}</Text> : undefined}
                endContent={<Link href={o.href} isExternalLink newTabLabel="(새 창)">{o.site}</Link>}
              />
            ))}
          </List>
        </VStack>

        <VStack gap={3}>
          <Heading level={2}>개인정보·계정 관련</Heading>
          <Text as="p" display="block">
            회원 탈퇴는 로그인 후 <Link href="/mypage" hasUnderline>찜·알림</Link> 화면 맨 아래에서 바로 할 수 있어요. 그 밖의 내 정보 열람·수정·삭제는
            위 이메일로 가입한 계정(이메일 또는 소셜 로그인 종류)을 적어 보내 주세요. 자세한 내용은{" "}
            <Link href="/privacy" hasUnderline>개인정보처리방침</Link>을 확인해 주세요.
          </Text>
        </VStack>
      </VStack>
    </Section>
  );
}
