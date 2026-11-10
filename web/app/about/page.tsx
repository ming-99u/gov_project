import type { Metadata } from "next";
import Link from "next/link";
import LegalPage, { ContactEmail } from "@/components/LegalPage";
import { OPERATOR, SITE_NAME, SITE_URL } from "@/lib/site";

const TITLE = "서비스 소개";
const DESCRIPTION =
  "복지알리미가 어떤 곳인지, 지원사업 정보를 어디서 가져와 어떻게 정리하고 갱신하는지, 누가 운영하는지 안내해요. 공식 정부 사이트가 아닌 민간 정보 서비스예요.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: `${SITE_URL}/about` },
  openGraph: { title: `${TITLE} | ${SITE_NAME}`, description: DESCRIPTION, url: `${SITE_URL}/about`, siteName: SITE_NAME },
};

const SOURCES = [
  { name: "복지로 — 중앙부처 복지서비스", via: "공공데이터포털(한국사회보장정보원) 오픈 API" },
  { name: "복지로 — 지자체 복지서비스", via: "공공데이터포털(한국사회보장정보원) 오픈 API" },
  { name: "정부24 공공서비스(혜택) 정보", via: "공공데이터포털(행정안전부) 오픈 API" },
  { name: "K-Startup 사업공고", via: "공공데이터포털(창업진흥원) 오픈 API" },
  { name: "온통청년 청년정책", via: "온통청년 오픈 API" },
];

export default function AboutPage() {
  return (
    <LegalPage
      path="/about"
      title={TITLE}
      lead="복지알리미는 여러 정부 사이트에 흩어진 출산·육아·청년·주거·창업·생활 지원사업을 한곳에 모아, 누구나 읽기 쉬운 말로 정리하는 민간 정보 서비스예요."
    >
      <div className="not-prose mb-8 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-[14.5px] leading-relaxed text-[var(--text)]">
        <strong>복지알리미는 공식 정부 사이트가 아니에요.</strong> 정부·지자체와 관계없는 민간에서 운영하고, 신청은 받지
        않아요. 실제 신청과 최종 자격 판단은 각 사업의 공식 기관에서 해 주세요.
      </div>

      <h2>왜 만들었나요</h2>
      <p>
        정부 지원사업은 복지로, 정부24, K-Startup, 온통청년, 시·군·구청 홈페이지처럼 여러 곳에 나뉘어 있어요. 공고문은
        행정 용어로 쓰여 있어서 &ldquo;내가 받을 수 있는지&rdquo;를 알기 어렵고요. 복지알리미는 이 정보를 한곳에 모으고, 대상·금액·
        기간·신청 방법을 나눠서 한 번에 읽히도록 정리해요. 내 조건(나이·지역·가구원 수 등)을 저장하면 맞는 지원을 골라 주고,
        새 지원이 올라오면 알려 드려요.
      </p>

      <h2>정보는 어디서 가져오나요</h2>
      <p>아래 공공 데이터를 오픈 API로 받아 와요. 각 상세 페이지에는 원문 출처와 공식 신청 링크를 함께 적어 둬요.</p>
      <div className="overflow-x-auto">
        <table>
          <thead>
            <tr>
              <th>출처</th>
              <th>받는 방법</th>
            </tr>
          </thead>
          <tbody>
            {SOURCES.map((s) => (
              <tr key={s.name}>
                <td>{s.name}</td>
                <td>{s.via}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>어떻게 정리하고 갱신하나요</h2>
      <ol>
        <li>
          <strong>매일 자동 수집</strong> — 하루 한 번 위 출처에서 새로 올라오거나 바뀐 공고를 받아 와요.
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
          <strong>오류 바로잡기</strong> — 틀린 내용을 알려 주시면 원문과 대조해서 고치고, 고친 날짜로 확인일을 바꿔요.
        </li>
      </ol>

      <h2>계산기는 어떤 기준인가요</h2>
      <p>
        <Link href="/calculator">생활 계산기</Link>(퇴직금·실업급여·청약 가점·건강보험료·육아휴직 급여·복지 자격 진단)는 각
        계산기에 적어 둔 연도의 법령·고시 기준으로 계산해요. 결과는 이해를 돕기 위한 <strong>참고값</strong>이고, 실제 지급액은
        개인 사정과 심사에 따라 달라질 수 있어요. 정확한 금액은 각 계산기 아래의 공식 모의계산 링크에서 확인해 주세요.
      </p>

      <h2>광고에 대해</h2>
      <p>
        복지알리미는 무료로 운영되고, 운영비는 Google 애드센스 광고로 충당해요. 광고는 &lsquo;광고&rsquo;로 표시하고, 로그인·조건
        입력·자격 결과 화면처럼 판단이 필요한 화면에는 넣지 않아요. 광고 내용은 복지알리미가 추천하거나 보증하는 것이 아니에요.
      </p>

      <h2>운영자</h2>
      <ul>
        <li>운영: {OPERATOR.name}</li>
        <li>
          문의: <ContactEmail email={OPERATOR.email} /> · <Link href="/contact">문의·오류 신고 안내</Link>
        </li>
      </ul>
    </LegalPage>
  );
}
