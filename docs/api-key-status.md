# 수집 출처 API 신청 현황

gov-data MCP 의 출처 어댑터(`mcp/gov_data/src/gov_data/sources/`)가 쓰는 출처별 API 신청·키 등록 상태를 관리합니다.
**키 값은 여기에 적지 않습니다.** 실제 키는 리포 루트 `.env`(로컬)와 GitHub Secrets(운영)에만 넣습니다.

상태 값: `미신청` → `신청완료` → `승인` → `.env 등록` → `호출 확인`

## 현황

| 순서 | 출처 | 제공처 / 신청 항목 | `.env` 키 | 상태 | 신청일 | 메모 |
|---|---|---|---|---|---|---|
| 1 | K-Startup (창업 공고) | 공공데이터포털 · 창업진흥원_K-Startup 사업공고 | `GOV_API_KEY` | 호출 확인 | 2026-11-04 | |
| 1 | 정부24 (공공서비스) | 공공데이터포털 · 행정안전부_대한민국 공공서비스 정보 | `GOV_API_KEY` | 호출 확인 | 2026-11-04 | K-Startup과 같은 키 |
| 1 | 복지로 (중앙부처 복지) | 공공데이터포털 · 한국사회보장정보원_중앙부처복지서비스 (data.go.kr/data/15090532) | `GOV_API_KEY` | 호출 확인 | 2026-11-04 | 같은 키. 코드의 복지로 엔드포인트를 data.go.kr 주소로 수정 필요 |
| 1 | 복지로 (지자체 복지) | 공공데이터포털 · 한국사회보장정보원_지자체복지서비스 (data.go.kr/data/15108347) | `GOV_API_KEY` | 호출 확인 | 2026-11-04 | 같은 키. 신규 출처(수집기 추가 필요) |
| 2 | 기업마당 (지원사업) | 기업마당(bizinfo.go.kr) API 신청 | `BIZINFO_API_KEY` | 제외 | | 2026-11-04 사용자 결정으로 제외 (기업·소상공인 대상이라 개인 복지 서비스와 결이 다름). 필요 시 재검토 |
| 3 | 온통청년 (청년정책·청년콘텐츠) | 온통청년 OpenAPI · 청년정책API (신청번호 13274) + 청년콘텐츠API | `YOUTH_POLICY_API_KEY` (정책) · `YOUTH_CONTENT_API_KEY` (콘텐츠) | 발급 완료 — 정책 API 수집기 구현 완료 | 2026-11-05 | API 마다 키가 따로 발급됨. 정책 키는 youth 수집기용(`/go/ythip/getPlcy`), 콘텐츠 키(`/go/ythip/getContent`, 청년뉴스·교육모집 등 게시판 글 319건)는 미사용. https://www.youthcenter.go.kr/myPage/openapi/openapiRegFinal/13274 |
| 3 | 온통청년 (청년정책·청년콘텐츠) | 온통청년 OpenAPI · 청년정책API (신청번호 13274) + 청년콘텐츠API | `YOUTH_POLICY_API_KEY` (정책) · `YOUTH_CONTENT_API_KEY` (콘텐츠) | 발급 완료 — 정책 API 수집기 구현 완료 | 2026-11-05 | API 마다 키가 따로 발급됨. 정책 키는 youth 수집기용(`/go/ythip/getPlcy`), 콘텐츠 키(`/go/ythip/getContent`, 청년뉴스·교육모집 등 게시판 글 319건)는 미사용. https://www.youthcenter.go.kr/myPage/openapi/openapiRegFinal/13274 |
| 선택 | 정부지원일자리 (청년인턴 등) | 공공데이터포털 · 한국고용정보원_워크넷 정부지원일자리정보 | `GOV_API_KEY` | 보류 | | 일자리 성격, 우선순위 낮음 |
| – | 아이사랑 (출산지원금) | API 없음 | – | 해당없음 | | Playwright 스크래핑 유지 |

## 공공데이터포털 API 상세 (2026-11-04 호출 확인)

공통: 개발계정 · 자동승인 · 키는 `.env`의 `GOV_API_KEY` (일반 인증키). 2026-11-04 포털 신청 상세 4건 각각 확인 결과 **4건 모두 같은 인증키**

| API | End Point / 호출 예 | 형식 | 총 건수 | 비고 |
|---|---|---|---|---|
| K-Startup 사업공고 | `https://apis.data.go.kr/B552735/kisedKstartupService01/getAnnouncementInformation01?serviceKey=…&page=1&perPage=100&returnType=json` | JSON | 30,502 | 활용기간 ~2028-11-04. 참고문서: K-Startup 조회서비스 가이드(250108).zip. 필드: `biz_pbanc_nm`, `aply_trgt_ctnt`, `aply_mthd_*` 등 |
| 정부24 공공서비스 | `https://api.odcloud.kr/api/gov24/v3/serviceList?serviceKey=…&page=1&perPage=100&returnType=JSON` | JSON | 10,942 | 활용기간 2026-11-04 ~ (만료일 없음). Swagger: https://infuser.odcloud.kr/api/stages/44436/api-docs . 한글 필드(`서비스명`, `서비스목적요약`, `상세조회URL` 등) |
| 복지로 중앙부처복지서비스 | `https://apis.data.go.kr/B554287/NationalWelfareInformationsV001/NationalWelfarelistV001?serviceKey=…&callTp=L&pageNo=1&numOfRows=100&srchKeyCode=001` | XML | 461 | 활용기간 ~2028-11-04. 참고문서: 활용가이드_중앙부처복지서비스(v2.2).doc. 상세: `NationalWelfaredetailedV001` |
| 복지로 지자체복지서비스 | `https://apis.data.go.kr/B554287/LocalGovernmentWelfareInformations/LcgvWelfarelist?serviceKey=…&pageNo=1&numOfRows=100` | XML | 4,828 | 활용기간 ~2028-11-04. 상세: `LcgvWelfaredetailed`. 코드표: 지자체복지서비스_코드표(v1.0).doc |

## 하루 호출 한도 (2026-11-11 각 API 안내 페이지 '신청 가능 트래픽 — 개발계정')

| API | 하루 한도 | 비고 |
|---|---|---|
| 정부24 공공서비스 (15113968) | 10,000 | 전체 목록 한 번 = 약 11회 |
| K-Startup (15125364) | 10,000 | |
| 복지로 지자체복지서비스 (15108347) | 1,000 | 상세조회 글당 1회 |
| 복지로 중앙부처복지서비스 (15090532) | **100** | 상세조회 글당 1회 — 가장 빡빡하다. 운영계정 전환(활용사례 등록 후 신청) 검토 |
| 온통청년 청년정책 | 미확인 | 온통청년 마이페이지 → OPEN API 에서 확인해 `core/http.py` `DAILY_LIMIT["youth"]` 에 적는다 |

코드의 값은 `mcp/gov_data/src/gov_data/core/http.py` `DAILY_LIMIT`. 한도가 바뀌면(운영계정 전환 등) 거기를 고친다. 실제 적용 한도는 마이페이지 → Open API → 활용신청 현황의 '일일 트래픽' 이 정확하다.

## 키 위치

- 공공데이터포털: 마이페이지 → 데이터활용 → Open API → 활용신청 현황 → 일반 인증키(Decoding)
- 온통청년: 마이페이지 → OPEN API → 목록의 [조회하기] (승인 후 인증키·유효기간 표시)
- 기업마당: 마이페이지 → API 신청 내역

## 변경 기록

- 2026-11-04: K-Startup(공공데이터포털), 온통청년 OpenAPI 신청
- 2026-11-04: 정부24(행정안전부_대한민국 공공서비스 정보) 신청
- 2026-11-04: 복지로 지자체복지서비스(한국사회보장정보원_지자체복지서비스) 신청
- 2026-11-04: 복지로 중앙부처복지서비스(한국사회보장정보원_중앙부처복지서비스) 신청 — 공공데이터포털 4건 모두 신청 완료
- 2026-11-04: 기업마당 API 제외 결정
- 2026-11-04: 공공데이터포털 인증키 `.env` 등록, 4개 API 호출 성공 (GitHub Secrets 등록은 아직)
- 2026-11-04: 포털 신청 상세 4건 키 개별 확인(모두 동일) + API별 테스트 호출 1회씩 성공 (HTTP 200)
- 2026-11-04: 온통청년 OPEN API 목록 확인 — 청년정책API·청년콘텐츠API 2건 모두 '신청' 상태(승인 대기, 키 미발급)
