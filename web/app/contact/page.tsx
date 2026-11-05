import type { Metadata } from "next";
import Link from "next/link";
import LegalPage, { ContactEmail } from "@/components/LegalPage";
import { OPERATOR, SITE_NAME, SITE_URL } from "@/lib/site";

const TITLE = "문의·오류 신고";
const DESCRIPTION =
  "복지알리미 정보가 틀렸거나 바뀌었을 때, 서비스 이용 중 불편한 점이 있을 때 연락하는 방법을 안내해요. 지원사업 신청·자격 문의는 각 사업의 공식 기관으로 해 주세요.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/contact` },
  openGraph: { title: `${TITLE} | ${SITE_NAME}`, description: DESCRIPTION, url: `${SITE_URL}/contact`, siteName: SITE_NAME },
};

export default function ContactPage() {
  return (
    <LegalPage
      path="/contact"
      title={TITLE}
      lead="정보가 틀렸거나 바뀐 것을 발견하셨다면 알려 주세요. 원문과 대조해서 고치고, 고친 날짜로 정보 확인일을 바꿔요."
    >
      <h2>연락처</h2>
      <ul>
        <li>
          이메일: <ContactEmail email={OPERATOR.email} />
        </li>
        <li>운영: {OPERATOR.name}</li>
      </ul>
      <p>보통 영업일 기준 3일 안에 답장해요.</p>

      <h2>오류 신고할 때 적어 주시면 좋은 것</h2>
      <ol>
        <li>페이지 주소 (예: gov.mmiinngg.com/post/…)</li>
        <li>틀린 부분 (예: &ldquo;신청 기간이 12월 31일까지로 바뀌었어요&rdquo;)</li>
        <li>바른 정보를 확인한 곳 (공고문 링크, 담당 기관 안내 등)</li>
      </ol>

      <h2>이런 문의는 공식 기관으로 해 주세요</h2>
      <p>
        복지알리미는 <strong>공식 정부 사이트가 아니라서</strong> 신청 접수, 자격 심사, 지급 일정, 개인 서류 확인은 할 수 없어요.
        아래 기관이나 각 상세 페이지에 적힌 담당 기관으로 문의해 주세요.
      </p>
      <ul>
        <li>
          복지 서비스 전반: 보건복지상담센터 <strong>129</strong> ·{" "}
          <a href="https://www.bokjiro.go.kr" target="_blank" rel="noopener noreferrer">복지로</a>
        </li>
        <li>
          정부 서비스·보조금: 정부민원안내 콜센터 <strong>110</strong> ·{" "}
          <a href="https://www.gov.kr" target="_blank" rel="noopener noreferrer">정부24</a>
        </li>
        <li>
          실업급여·육아휴직 급여: 고용노동부 고객상담센터 <strong>1350</strong> ·{" "}
          <a href="https://www.ei.go.kr" target="_blank" rel="noopener noreferrer">고용보험</a>
        </li>
        <li>
          창업 지원: <a href="https://www.k-startup.go.kr" target="_blank" rel="noopener noreferrer">K-Startup</a>
        </li>
        <li>
          청년 정책: <a href="https://www.youthcenter.go.kr" target="_blank" rel="noopener noreferrer">온통청년</a>
        </li>
      </ul>

      <h2>개인정보·계정 관련</h2>
      <p>
        회원 탈퇴는 로그인 후 <Link href="/mypage">찜·알림</Link> 화면 맨 아래에서 바로 할 수 있어요. 그 밖의 내 정보 열람·수정·삭제는
        위 이메일로 가입한 계정(이메일 또는 소셜 로그인 종류)을 적어 보내 주세요.
        자세한 내용은 <Link href="/privacy">개인정보처리방침</Link>을 확인해 주세요.
      </p>
    </LegalPage>
  );
}
