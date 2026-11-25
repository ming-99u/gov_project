# Vercel → Cloudflare Workers 전환 계획 (2026-11-25)

브랜치 `feature/cloudflare-static-2026-11-25`. 시험 주소 https://gov-project.bokji-alimi.workers.dev (미리보기 DB) 는 이미 돌고 있다.

## 지금 상태 (확인한 것)

- 운영 DB(`qrxq…`): 마이그레이션 027 까지 들어가 있음. 공개 사업 118건, 회원 3명
- DNS: `mmiinngg.com` 네임서버 = 가비아. 레코드
  - `mmiinngg.com` A ×4 (Google) · `www` CNAME `ghs.google.com` — 사이트가 아닌 다른 서비스, **그대로 옮겨야 함**
  - `gov` CNAME `cname.vercel-dns.com` — 지금 운영 사이트
  - `resend._domainkey.gov` TXT · `send.gov` MX/TXT(SPF) · `_dmarc` TXT — **Resend 메일 발송용, 빠지면 비밀번호 찾기·알림 메일이 안 나감**
- Worker 에 사용자 도메인을 붙이려면 그 도메인의 DNS 가 Cloudflare 에 있어야 한다 → 네임서버 이동이 필요하다(가비아에 CNAME 만 추가하는 방식은 안 됨)

## 진행 기록

- 2026-11-25 **0단계 완료** — Cloudflare 존 `mmiinngg.com`(무료, id `7394cd56dafb37ad8f61bf515f20989a`) 추가.
  가비아 DNS 관리 화면의 레코드 15개를 전부 옮김(전부 DNS only): 루트 A×4, `www`, `gov`, Google 인증 CNAME `2hkuv65liyu2`,
  티스토리 `ming1`~`ming4`, Resend `send.gov`·`rsend.gov`·`resend._domainkey.gov`, `_dmarc`. 두 네임서버에 같은 질의 → 응답 동일 확인.
  새 네임서버: `melnicoff.ns.cloudflare.com`, `wanda.ns.cloudflare.com`

- 2026-11-25 **1단계 — 가비아 네임서버를 Cloudflare 2개로 변경**(안전잠금 해제 + 소유자 인증 필요했음).
  공용 DNS(1.1.1.1·8.8.8.8)가 바로 Cloudflare NS 를 답함. `gov`·`www`·`ming1` 200, Resend 레코드 응답 동일. Cloudflare 존 **active**
  - 변경하면서 꺼진 가비아 안전잠금·기관이전 잠금은 다시 On (확인함)
- 2026-11-25 메일 점검 — Resend 로 시험 발송 접수됨(인증 도메인만 받아 줌) → DNS 이전 후에도 `gov.mmiinngg.com` 발송 정상
- 2026-11-25 **미리보기/운영 Worker 분리** (Vercel Preview·Production 과 같은 구조)

  | | 운영 | 미리보기 |
  |---|---|---|
  | Worker | `gov-project` | `gov-project-preview` (`wrangler --env preview`) |
  | 주소 | gov.mmiinngg.com (전환 뒤) | gov-project-preview.bokji-alimi.workers.dev |
  | DB | 운영 | 프리뷰 |
  | 배포 | main push | 그 밖의 브랜치 push |
  | R2 캐시 | `gov-project-inc-cache` | `gov-project-inc-cache-preview` |
  | 값 | `make env-cf PROD=1` → GitHub 환경 `production` | `make env-cf` → GitHub 환경 `preview` |

  저장소 전체 시크릿에는 배포 토큰만 둔다 — 빌드 값이 빠지면 워크플로가 멈춘다(다른 DB 로 빌드되지 않게).
  `gov-project` Worker 는 지금 시험 때 넣은 프리뷰 값을 갖고 있다 → 2단계에서 `make env-cf PROD=1` 로 운영 값으로 바꾼다
- 2026-11-25 **2단계** — `make env-cf PROD=1`, PR #62 머지(squash). main 배포가 미리보기 Worker 로 가던 워크플로 조건식 버그를 PR #63 으로 고침(`&& '' ||` 는 빈 문자열이 거짓). 운영 Worker 점검: 운영 DB 118건, canonical·GA·애드센스·ads.txt 정상
- 2026-11-25 **3단계 전환** — Cloudflare 의 `gov` CNAME(Vercel) 삭제 → Worker `gov-project` 에 사용자 도메인 `gov.mmiinngg.com` 연결(API). `server: cloudflare`, Let's Encrypt 인증서, 주요 페이지·로그인 설정 200. Vercel 크론 삭제(PR)
  - **되돌리기**: Workers → gov-project → 도메인에서 `gov.mmiinngg.com` 삭제 → DNS 에 `gov` CNAME `cname.vercel-dns.com`(DNS only) 추가. Vercel 운영은 그대로 살아 있다
  - 남은 것: `GA_SERVICE_ACCOUNT_JSON`(관리자 방문 통계) 은 Vercel Secret 이라 값을 못 꺼냈다 — 키 파일을 받아 `cd web && npx wrangler secret put GA_SERVICE_ACCOUNT_JSON` 로 넣어야 한다. 유료 플랜 결정
- 도메인 **등록**은 가비아에 그대로 둔다. Cloudflare Registrar 로 이전은 나중에 따로 검토(README 8장 「도메인·DNS」)

## 원칙

**DNS 이동과 사이트 이동을 따로 한다.** 네임서버만 먼저 옮기고(사이트는 계속 Vercel), 며칠 문제없으면 그때 사이트를 옮긴다. 어느 단계에서든 몇 분 안에 되돌릴 수 있게.

## 단계

### 0. 준비 — 영향 없음
| 누가 | 할 일 |
|---|---|
| 형 | Workers 유료 플랜($5/월) 결정 — 무료는 요청당 CPU 10ms 라 운영 트래픽에서 일부 요청이 끊길 수 있다 |
| Claude | Cloudflare 에 `mmiinngg.com` 존 추가(무료 플랜) → 자동으로 읽어 온 레코드를 위 목록과 대조, 빠진 것 추가. `gov` 는 **회색 구름(DNS only)** 으로 Vercel 을 그대로 가리키게 |

### 1. 네임서버 이동 — 사이트는 여전히 Vercel
| 누가 | 할 일 |
|---|---|
| 형 | 가비아 → 도메인 관리 → 네임서버를 Cloudflare 가 알려 준 2개로 변경 |
| Claude | 전파 확인(보통 몇 시간, 최대 48시간): `gov`·`www`·루트 접속, Resend 도메인 인증 유지, 메일 발송 시험 |
| 되돌리기 | 가비아에서 네임서버를 원래 값으로 |

### 2. 운영 값으로 Worker 준비 — 사이트는 여전히 Vercel
| 누가 | 할 일 |
|---|---|
| Claude | PR(브랜치 → main). 배포 워크플로 대상 브랜치를 `main` 으로. Vercel 운영도 같은 코드로 배포된다(호환됨: 챗·`/og` 제거, postgrest) |
| Claude | `make env-cf PROD=1` — Worker 시크릿을 운영 DB·운영 주소로, GitHub 빌드 값에 광고·GA·`NOTIFY_CRON_URL`. main 배포가 운영 값으로 빌드된다 |
| Claude | workers.dev 주소로 공개 페이지·sitemap·광고 스크립트 확인 (로그인은 운영 주소로 돌아가므로 전환 뒤에) |
| 형 | PR 머지 승인 |

알림 크론은 이때부터 GitHub 에서도 돈다(기본 브랜치 + 변수). Vercel 크론과 같은 DB 라 `notification_log` 로 중복 발송은 막힌다.

### 3. 전환 — 몇 분
| 누가 | 할 일 |
|---|---|
| Claude | Worker `gov-project` → 도메인 → `gov.mmiinngg.com` 추가 (Cloudflare 가 `gov` 레코드를 Worker 로 바꾸고 인증서 발급) |
| Claude | 확인: 홈·상세·검색·sitemap·`ads.txt`·로그인·찜·관리자·GA 실시간·푸시 구독 |
| Claude | `web/vercel.json` 크론 삭제 |
| 되돌리기 | Worker 도메인 삭제 → `gov` CNAME `cname.vercel-dns.com`(DNS only) 다시 추가. Vercel 은 손대지 않았으니 몇 분이면 원래대로 |

`AUTH_SECRET` 이 같아 로그인한 회원은 그대로 유지된다. 도메인이 같아 검색엔진·애드센스·소셜 로그인 콜백은 바꿀 것 없음.

### 4. 정리 — 1~2주 뒤
- Vercel 프로젝트 일시정지 → 삭제
- `tools/env_sync.py` 의 Vercel 부분과 README 9·10장 정리
- `wrangler.jsonc` 의 시험 주소·문서의 workers.dev 언급 정리
