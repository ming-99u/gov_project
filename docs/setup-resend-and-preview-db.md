# 직접 해야 하는 설정 2개 — Resend 메일 · 프리뷰 DB 분리 (2026-11-10)

둘 다 계정·콘솔 작업이라 Claude 가 못 한다. 순서대로 따라 하면 된다.
코드를 고쳐야 하는 단계는 **[Claude]** 로 표시했다 — 그 단계만 말하면 바로 해 준다.

---

# A. Resend — 지금 메일이 한 통도 안 나간다

## 왜 급한가

`sendEmail` 은 키가 없으면 아무것도 안 하고 끝낸다. 그래서 지금:

- **비밀번호 찾기가 동작하지 않는다** (11-09 에 만든 기능)
- **이메일 알림도 안 나간다** (11-09 에 "알림은 이메일만" 으로 정했는데)
- 웹푸시는 VAPID 키가 있어서 **정상 동작한다**

## 지금 상태

| 변수 | 상태 |
|---|---|
| `RESEND_API_KEY` | **없음** — `.env` 도 비었고 Vercel 에도 키 자체가 없다 |
| `RESEND_FROM` | **플레이스홀더** — 아직 `@example.com` 이다. 이것도 바꿔야 한다 |

## 순서

### 1) Resend 가입 + 도메인 인증

1. [resend.com](https://resend.com) 가입
2. **Domains → Add Domain** → `mmiinngg.com` 입력
   (메일 전용으로 나누고 싶으면 `mail.mmiinngg.com` 같은 서브도메인도 된다)
3. 화면에 뜨는 **DNS 레코드(SPF·DKIM)** 를 `mmiinngg.com` 의 DNS 관리 화면에 그대로 추가
4. Resend 로 돌아와 **Verify** — 반영에 몇 분~1시간 걸릴 수 있다

> **도메인 인증을 미루고 먼저 테스트만 하고 싶다면**: Resend 는 인증 없이 `onboarding@resend.dev` 를
> 발신자로 쓸 수 있게 해 준다. 단 **가입할 때 쓴 본인 메일로만** 보내진다.
> 그 경우 `RESEND_FROM=onboarding@resend.dev` 로 두고 형 메일로만 시험해 볼 수 있다.
> 실제 회원에게 보내려면 결국 도메인 인증이 필요하다.

### 2) API 키 발급

**API Keys → Create API Key** → 권한 `Sending access` 면 충분 → 값 복사 (**한 번만 보인다**)

### 3) `.env` 에 넣기

```
RESEND_API_KEY=re_...                       # 2) 에서 복사한 값
RESEND_FROM="복지알리미 <noreply@mmiinngg.com>"   # 1) 에서 인증한 도메인의 주소
```

`RESEND_FROM` 의 도메인은 **반드시 인증한 도메인**이어야 한다. 아니면 Resend 가 거부한다.

### 4) 반영

```bash
make env-sync
```

```bash
make encrypt
```

`make encrypt` 는 비밀번호를 입력해야 해서 **별도 터미널 창**에서 돌린다 (`!` 로 하면 `/dev/tty` 오류).
그다음 `.env.enc` 를 커밋한다.

### 5) 배포 — 이걸 빠뜨리기 쉽다

**Vercel 환경변수는 새 배포부터 적용된다.** 지금 떠 있는 배포는 여전히 키가 없는 상태다.

```bash
cd web && vercel redeploy
```

또는 main 에 머지해서 새로 배포한다.

### 6) 확인

```bash
curl -i -X POST https://gov.mmiinngg.com/api/auth/forgot -H 'Content-Type: application/json' -d '{"email":"아무거나@example.com"}'
```

- **503** 이면 아직 키가 안 먹은 것 (배포를 안 했거나 값이 잘못됨)
- **200 `{"ok":true}`** 면 설정이 먹은 것

그다음 형 계정 이메일로 `/auth/forgot` 을 실제로 돌려서 메일함을 확인한다.

크론 쪽은 이걸로 본다 (`emailConfigured` 가 `true` 여야 한다):

```bash
curl -H "Authorization: Bearer <CRON_SECRET>" "https://gov.mmiinngg.com/api/cron/notify?dry=1"
```

---

# B. 프리뷰 DB 분리

## 왜 하나

지금 **로컬 개발 · 프리뷰 배포 · 운영이 같은 Supabase 프로젝트 하나**를 본다.
프리뷰 URL 에서 가입하거나 조건을 저장하면 **운영 `members`·`user_profiles` 에 그대로 들어간다.**

특히 **PII 3단계 전환이 평문 칸을 비우는 단계**라, 그 코드가 프리뷰에서 먼저 돌면
운영 데이터의 평문이 지워진다. 백필·3단계 전에는 분리해 두는 게 좋다.

분리하면 덤으로 **Claude 가 가입·저장 같은 쓰기 테스트를 실제로 돌려볼 수 있다**
(지금은 운영 DB 라서 막혀 있다 — '가입 → 암호문 저장' 이 아직 실물로 확인되지 않은 이유).

## 순서

### 1) Supabase 프로젝트 새로 만들기

[supabase.com/dashboard](https://supabase.com/dashboard) → **New project**

- 이름: `gov-project-preview` 같은 걸로
- **Region 은 운영과 같게** (시간차로 헷갈릴 일을 줄인다)
- DB 비밀번호는 비밀번호 관리자에 보관
- 무료 플랜은 보통 프로젝트 2개까지다 — 콘솔에서 확인

### 2) 스키마 올리기

새 프로젝트의 **SQL Editor** 에서 이 순서로 붙여 넣고 실행한다:

1. `pipeline/sql/schema.sql`
2. `pipeline/sql/migrations/001_web_supabase.sql` 부터 `021_calc_rule.sql` 까지 **번호순으로**
   (020 은 가이드·비교 페이지 본문 표, 021 은 거기에 계산기 법정 수치(`kind='calc_rule'`)를 허용하는 제약이다.
   적용 전에도 사이트는 정적 데이터·기본 수치로 뜨고, 적용 뒤 `curated_seed(dry_run=False)` 로 채운다)

중간에 `already exists` 류 경고는 무시해도 된다 (대부분 `IF NOT EXISTS` 다).

### 3) RLS 확인 — 빠뜨리면 안 된다

운영과 **같은 상태**여야 한다: 회원 테이블에 **RLS 켜짐 + 정책 0개**
(그래야 anon 키로 한 행도 못 읽는다. service_role 만 통과).

SQL Editor 에서:

```sql
SELECT c.relname, c.relrowsecurity AS rls_on,
       (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) AS policies
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname='public' AND c.relkind='r' ORDER BY 1;
```

`rls_on` 이 `false` 인 테이블이 있으면:

```sql
ALTER TABLE <테이블> ENABLE ROW LEVEL SECURITY;
```

### 4) 접속 정보 복사

**Project Settings → API** 에서:

- **Project URL**
- **service_role** 키 (`anon` 아님 — RLS 를 우회하는 키다)

### 5) `.env` 에 추가

```
PREVIEW_SUPABASE_URL=https://xxxx.supabase.co
PREVIEW_SUPABASE_SERVICE_KEY=eyJ...
```

이름을 `PREVIEW_` 로 시작하게 두는 게 핵심이다 — 운영 값과 섞이지 않는다.

### 6) **[Claude]** `tools/env_sync.py` 수정

`PREVIEW_OVERRIDES` 를 추가해서, 프리뷰 환경에만 `SUPABASE_URL`·`SUPABASE_SERVICE_KEY` 를
`PREVIEW_*` 값으로 갈아끼우게 한다. `PREVIEW_*` 키 자체는 Vercel 에 올리지 않는다.
`web/.env.local`(로컬 개발)도 프리뷰 DB 를 보게 바꾼다 — 로컬에서 운영 데이터를 안 건드리도록.

말만 하면 바로 해 준다. 직접 하기엔 잔손이 많은 부분이다.

### 7) 반영

```bash
make env-sync
```

출력에서 **production 과 preview 의 `SUPABASE_URL` 이 서로 다르게** 올라가는지 확인한다.

```bash
make encrypt
```

### 8) 확인

```bash
make env-check
```

프리뷰 배포가 새로 뜬 뒤(환경변수는 새 배포부터 적용), 프리뷰 URL 에서 **회원가입을 해 보고**
운영 DB 의 `members` 건수가 **안 늘었는지** 본다. 안 늘었으면 분리된 것이다.

## 데이터는 옮기나

**회원 데이터는 옮기지 않는다** — 개인정보를 복사할 이유가 없다.

다만 프리뷰 화면이 텅 비면 테스트가 안 되니, `programs` 정도만 복사해 두면 편하다.
운영 SQL Editor 에서 몇 건 뽑아 `INSERT` 로 옮기거나, 프리뷰에서 수집을 한 번 돌리면 된다.

프리뷰에서 수집을 돌리려면 Desktop 에 `gov-data-preview` 서버를 등록해 두고(README 4-1, `GOV_DATA_DB=preview` 한 줄 차이)
대화에서 "프리뷰에 수집해줘" 라고 하면 된다. `refine_rules` 는 프리뷰에도 현재 행이 있어야 `staging_next` 가 돈다.

---

# 끝나면

- `docs/todo-2026-11-07.md` A-1 의 해당 항목을 A-2 로 옮기고 날짜를 적는다
- 프리뷰 DB 가 분리되면 **PII 백필 → 3단계 전환**을 진행할 수 있다
