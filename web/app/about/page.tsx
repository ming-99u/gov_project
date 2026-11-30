import { Banner } from "@astryxdesign/core/Banner";
import type { Metadata } from "next";
import Link from "next/link";
import LegalPage, { ContactChannel } from "@/components/LegalPage";
import { OPERATOR, SITE_NAME, SITE_URL } from "@/lib/site";

const TITLE = "서비스 소개";
const DESCRIPTION =
  "복지알리미는 공공 데이터를 바탕으로 지원 조건·준비서류·자주 놓치는 포인트와 공식 신청 링크까지 한곳에서 찾아볼 수 있게 정리하는 서비스예요.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/about` },
  openGraph: { title: `${TITLE} | ${SITE_NAME}`, description: DESCRIPTION, url: `${SITE_URL}/about`, siteName: SITE_NAME },
};

export default function AboutPage() {
  return (
    <LegalPage
      path="/about"
      title={TITLE}
      lead="복지알리미는 공공 데이터를 바탕으로, 흩어져 있던 출산·육아·청년·주거·창업·생활 지원사업을 지원 조건·준비서류·자주 놓치는 포인트·공식 신청 링크까지 한곳에서 쉽게 찾아볼 수 있게 정리하는 서비스예요."
    >
      <h2>무엇을 볼 수 있나요</h2>
      <ul>
        <li>
          <strong>지원 조건</strong> — 나이·지역·소득·가구원 수처럼 &ldquo;내가 받을 수 있는지&rdquo;를 가르는 기준을 한눈에 볼 수 있어요.
        </li>
        <li>
          <strong>얼마를, 언제까지</strong> — 지원 금액과 신청 기간을 따로 정리해서, 마감이 지나기 전에 확인할 수 있어요.
        </li>
        <li>
          <strong>준비서류와 신청 절차</strong> — 신청할 때 무엇을 챙겨야 하는지, 어디서 어떻게 신청하는지 순서대로 안내해요.
        </li>
        <li>
          <strong>자주 놓치는 포인트</strong> — 소득 기준의 예외, 중복 수급 제한, 신청 시점처럼 실제로 탈락하는 이유를 미리 짚어 드려요.
        </li>
        <li>
          <strong>원문 출처와 공식 신청 링크</strong> — 모든 글에서 원문과 신청 페이지로 바로 갈 수 있고, 정보 확인일도 함께 표시해요.
        </li>
      </ul>

      <h2>왜 만들었나요</h2>
      <p>
        정부 지원사업은 여러 정부 사이트와 시·군·구청 홈페이지에 나뉘어 있고, 공고문은 행정 용어로 쓰여 있어서 &ldquo;내가 받을 수
        있는지&rdquo;를 알기 어려워요. 복지알리미는 이 정보를 한곳에 모아 대상·금액·기간·신청 방법을 나눠서 한 번에 읽히도록
        정리해요. 내 조건(나이·지역·가구원 수 등)을 저장하면 맞는 지원을 골라 주고, 새 지원이 올라오면 알려 드려요.
      </p>

      <h2>정보는 어디서 가져오나요</h2>
      <p>
        복지로(중앙부처·지자체 복지서비스), 정부24, K-Startup, 온통청년이 공개한 데이터를 오픈 API로 받아 와요. 모든 상세
        페이지에는 원문 출처와 공식 신청 링크를 함께 적어 둬요.
      </p>

      <h2>어떻게 정리하고 갱신하나요</h2>
      <ol>
        <li>
          <strong>매일 자동 수집</strong> — 하루 한 번 새로 올라오거나 바뀐 공고를 받아 와요.
        </li>
        <li>
          <strong>쉬운 말로 다시 쓰기</strong> — 원문을 읽고 대상·금액·기간·신청 방법을 나눠서 해요체로 다시 써요.{" "}
          <em>사실(대상·금액·기간·방법)은 원문 그대로 지키고</em>, 말투와 설명 방식만 바꿔요. 원문에 없는 내용은 추측해서
          넣지 않아요.
        </li>
        <li>
          <strong>확인일 표기</strong> — 상세 페이지마다 출처와 &lsquo;정보 확인일&rsquo;을 적어서, 언제 기준 정보인지 알 수 있게 해요.
        </li>
        <li>
          <strong>오류 바로잡기</strong> — 틀린 내용을 알려 주시면 원문과 대조해서 고치고, 고친 날짜로 확인일을 바꿔요.{" "}
          <Link href="/contact">문의·오류 신고</Link>에 남겨 주세요.
        </li>
      </ol>

      <h2>계산기는 어떤 기준인가요</h2>
      <p>
        <Link href="/calculator">생활 계산기</Link>(퇴직금·실업급여·청약 가점·건강보험료·육아휴직 급여·복지 자격 진단)는 각
        계산기에 적어 둔 연도의 법령·고시 기준으로 계산해요. 결과는 이해를 돕기 위한 <strong>참고값</strong>이고, 실제 지급액은
        개인 사정과 심사에 따라 달라질 수 있어요. 정확한 금액은 각 계산기 아래의 공식 모의계산 링크에서 확인해 주세요.
      </p>

      <h2>운영자</h2>
      <div className="not-prose mt-2">
        <Banner status="info" title="신청 접수와 최종 자격 판단은 각 사업의 공식 기관에서 해요. 복지알리미는 그 정보를 읽기 쉽게 정리해 보여 드리는 곳이에요." />
      </div>
      <ul>
        <li>운영: {OPERATOR.name}</li>
        <li>
          문의: <ContactChannel email={OPERATOR.email} /> · <Link href="/contact">문의·오류 신고 안내</Link>
        </li>
      </ul>
    </LegalPage>
  );
}
