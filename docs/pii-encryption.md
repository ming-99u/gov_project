# 회원 개인정보 암호화 설계 (2026-11-09)

> 결정: **문자 발송·휴대폰 본인확인은 제외**한다(개인 명의라 본인확인기관 계약이 안 되고, 문자는 하루 한도가 걸린다).
> 알림은 **이메일만**. 전화번호는 나중에 쓸 수 있으니 **계속 받되 암호화해서** 보관한다.
> 나머지 개인정보도 암호화한다.

이 문서는 설계만 적는다. 작업 순서는 맨 아래 "단계" 를 따른다.

---

## 1. 먼저 — 왜 생각보다 쉬운가

코드를 전수조사한 결과, **값으로 조회(WHERE)하는 개인정보 칸은 `members.email` 하나뿐**이다.

| 확인한 것 | 결과 |
|---|---|
| `eligible_programs` RPC | `user_profiles` 를 **읽지 않는다**. 소득·나이·조건을 **파라미터로 받아** `programs` 만 필터한다 (`002_eligibility.sql:91`) |
| `user_profiles` 접근 | 읽기 2곳·쓰기 1곳·건수세기 1곳. **값으로 거르는 SQL 이 없다** |
| `members` 접근 | `.eq("email", …)` 하나만 값 조회. 나머지는 전부 `id`·불리언·건수 |
| `name`·`phone` | `WHERE` 에 쓰인 적이 **없다** — 그냥 암호화하면 된다 |

즉 어려운 건 **이메일 하나**다. 나머지는 읽고 쓰는 자리에서 풀고 잠그면 끝난다.

---

## 2. 무엇을 암호화하나

### 암호화한다

| 테이블 | 칸 | 방식 | 비고 |
|---|---|---|---|
| `members` | `email` | AES-GCM + **조회칸(HMAC)** | 로그인 열쇠라 조회칸이 따로 필요 |
| `members` | `name` | AES-GCM | |
| `members` | `phone` | AES-GCM | 지금은 안 쓴다. 나중에 문자 붙일 때 푼다 |
| `user_profiles` | `conditions` | AES-GCM | **민감정보** — 장애·임신·기초수급 |
| `user_profiles` | `monthly_income` | AES-GCM | `INTEGER` → `TEXT` 로 바뀐다 |
| `user_profiles` | `birth_year` | AES-GCM | 〃 |
| `user_profiles` | `household_size` | AES-GCM | 〃 |
| `user_profiles` | `region`·`district` | AES-GCM | 하나만 보면 약하지만 같은 행의 소득·조건과 묶이면 사람이 특정된다 |

### 안 한다 — 이유가 있다

| 칸 | 왜 |
|---|---|
| `members.password_hash` | 이미 bcrypt(일방향). 해시를 암호화해 봐야 얻는 게 없다 |
| `members.id` | 랜덤 uuid. 전 테이블을 잇는 열쇠라 못 건드린다 |
| `email_notify`·`active`·`social_provider` | 개인정보가 아니라 상태값 |
| `agreed_at`·`sensitive_consent_at` | 동의 **기록**이다. 분쟁 때 꺼내 보여야 하고 그 자체로 신원을 드러내지 않는다 |
| `members.social_id` | 소셜 제공자가 준 불투명 id. 지금 소셜은 꺼져 있다. 켤 때 조회칸을 같이 만든다 |

### 이번에 안 하지만 남는 구멍 (정직하게)

- **`notification_log`** — `member_id ↔ program_id` 조합이라 "누가 어떤 지원에 관심 있는지" 가 드러난다.
  암호화하면 중복 발송 방지 UNIQUE 인덱스가 깨져서 뒀다. 정 막으려면 program_id 를 조회칸으로 바꿔야 한다.
- **`push_subscriptions.endpoint`** — 브라우저 푸시 주소(기기 식별자). `UNIQUE` 이고 구독할 때 이걸로 찾아서,
  이메일과 똑같이 조회칸이 필요하다. 2단계로 미룬다.

---

## 3. 어떻게 암호화하나

### 알고리즘 — AES-256-GCM, 의존성 0

`node:crypto` 로 충분하다. 새 라이브러리를 넣지 않는다.

저장 형식 (한 칸에 문자열 하나):

```
v1.<base64url(iv 12B)>.<base64url(authTag 16B)>.<base64url(암호문)>
```

- `v1` 접두사 — 나중에 알고리즘이나 열쇠를 바꿀 때 **섞여 있어도 읽을 수 있게**. 접두사 없는 값은 평문(이행기)으로 본다.
- IV 는 칸마다 매번 새로 뽑는다. 같은 값이라도 암호문이 달라진다 → 암호문만 보고 "이 둘은 같은 사람" 을 알 수 없다.
- GCM 의 `authTag` 가 변조를 잡는다. 한 글자라도 바뀌면 복호화가 **실패**한다(조용히 쓰레기를 돌려주지 않는다).

### 칸 바꿔치기 방지 — AAD

GCM 의 추가인증데이터(AAD)에 **`<테이블>.<칸>.<member_id>`** 를 넣는다.

```
encrypt(평문, aad = "members.phone.<memberId>")
```

이러면 DB 를 쓸 수 있는 사람이 **A 회원의 암호문을 B 회원 행에 복사해도 복호화가 깨진다.**
칸끼리 옮기는 것도 막힌다(`name_enc` 를 `phone_enc` 에 넣기). 비용은 0 인데 막는 건 꽤 된다.

### 이메일 조회 — 조회칸(blind index)

이메일만 특별 대우한다. 로그인·중복가입 차단에 꼭 필요하기 때문이다.

```
email_lookup = base64url( HMAC-SHA256( PII_INDEX_KEY, trim(lower(email)) ) )
```

- `members.email` 의 `UNIQUE` 를 **`email_lookup` 으로 옮긴다** → 중복 가입 차단 유지
- `findMemberByEmail` 은 `.eq("email_lookup", …)` 로 바뀐다
- **정규화를 반드시 통일한다.** `trim` + 소문자. 안 맞으면 "가입은 됐는데 로그인이 안 되는" 사고가 난다

알아 둘 것: HMAC 은 결정적이라 **"이 두 행은 같은 이메일" 이라는 사실은 드러난다.** 그게 목적이다.
열쇠가 없으면 원문은 못 얻고, 흔한 이메일 목록을 넣어 보는 사전공격도 열쇠 없이는 불가능하다.

---

## 4. 열쇠

```
PII_ENC_KEY     = openssl rand -base64 32   # 암·복호화
PII_INDEX_KEY   = openssl rand -base64 32   # 조회칸 HMAC
```

**두 개로 나누는 이유**: 조회칸 열쇠만 새어도 본문은 안 열린다. 반대로 본문 열쇠만 새면 조회는 못 해도 읽히긴 한다.
어차피 같은 곳에 두지만, 나중에 한쪽만 바꿀 수 있는 여지를 남긴다.

둘 다 `.env` → `make env-sync`(Vercel) → `make encrypt`(`.env.enc`).

> **제일 큰 운영 위험은 해킹이 아니라 열쇠 분실이다.**
> `PII_ENC_KEY` 를 잃으면 **회원 데이터를 영영 못 읽는다.** `.env.enc` 가 git 에 있지만, 그걸 푸는 열쇠도 같이 잃으면 끝이다.
> 암호화를 켜기 전에 열쇠를 git 밖(비밀번호 관리자 등)에 한 벌 더 둔다.

### 막는 것과 못 막는 것 — 2026-11-09 재평가

처음엔 "Vercel 환경변수가 새면 끝" 이라고만 적었는데, 실제 확률을 따져 보니 **이 설계의 이득은 그보다 좁다.**
정직하게 다시 적는다.

**Vercel 환경변수 자체는 잘 지켜진다.** 암호화 저장·접근 통제가 걸려 있고, 플랫폼이 뚫려서 새는 건 드물다.
현실적인 유출 경로는 Vercel 이 아니라 **우리 쪽 실수**다 — `NEXT_PUBLIC_` 접두사 오타(브라우저 번들에 그대로 들어간다),
로그에 섞여 나가기, npm 의존성 오염(그 함수 안에서 `process.env` 를 다 읽는다), 계정 탈취, 노트북의 `.env`.

**여기서 이 설계의 약점을 인정해야 한다.** `SUPABASE_SERVICE_KEY` 도 같은 환경변수에 있다.
환경변수가 새는 시나리오에서는 **DB 키와 암호화 열쇠가 함께 샌다** — 암호화가 아무것도 못 막는다.

그래서 암호화가 실제로 값어치를 하는 건 **환경변수는 멀쩡한데 DB 만 새는 경우**뿐이다:

- Supabase 계정 탈취 (Vercel 과 **다른** credential) → 대시보드에서 테이블 열람·백업 다운로드
- Supabase 플랫폼 쪽 사고
- 백업 파일을 내려받아 어딘가에 두고 잃어버림
- 나중에 누군가에게 DB 읽기 권한만 줄 때
- **RLS 설정 실수** — Supabase 에서 제일 흔한 사고

### 지금 DB 설정은 안전하다 (2026-11-09 확인)

마지막 항목이 걱정돼서 실제로 확인했다.

| 확인한 것 | 결과 |
|---|---|
| 브라우저가 Supabase 에 직접 붙나 | **안 붙는다.** anon key 가 코드에 아예 없고, 클라이언트를 만드는 곳은 `lib/supabase.ts`(서버 전용) 하나뿐 |
| `members`·`user_profiles`·`bookmarks`·`push_subscriptions`·`notification_log` | **RLS 켜짐 + 정책 0개** → anon·authenticated 는 **한 행도 못 읽는다.** service_role 만 통과 |
| `rls_auto_enable()` (린터가 경고한 함수) | Supabase 가 깔아 둔 **이벤트 트리거** — 새 테이블에 RLS 를 자동으로 켜 준다. REST 로 불러도 아무 일도 안 난다 |

린터가 `rls_enabled_no_policy` 를 INFO 로 띄우지만, **정책을 만들다 만 게 아니라 의도적으로 다 막은 것**이라 맞는 설정이다.
`anon` 에 SELECT **권한(grant)** 은 있지만 RLS 가 행을 전부 거른다. 다만 GraphQL 스키마에 테이블·칸 **이름**은 보인다
(`monthly_income`, `conditions` 같은 이름이 드러난다) — 데이터는 아니고 구조만이다.

### 그래서 우선순위

암호화보다 **먼저** 해야 효과가 큰 것들이 있다. 순서대로:

1. **Vercel·Supabase·GitHub 계정 2FA** — 공짜인데 위에 적은 경로를 거의 다 막는다. 제일 먼저
2. **`NEXT_PUBLIC_` 접두사 점검** — 비밀이 브라우저로 새는 유일한 흔한 경로.
   2026-11-09 확인: 지금 `NEXT_PUBLIC_*` 는 애드센스 ID·GA ID·문의 이메일·사이트 주소·VAPID **공개**키뿐이라 문제없다
3. **로그에 개인정보가 안 찍히는지** — `console.error(err)` 에 행 내용이 섞일 수 있다
4. **그다음 이 문서의 암호화**

그래도 암호화를 하는 이유는, 들어 있는 게 **장애·임신·기초생활수급**이기 때문이다.
이름·이메일만이면 "굳이" 라고 할 만한데, 수급 이력이 한 줄로 나오는 건 사고가 났을 때 피해의 성격이 다르다.
**"지금 뚫릴 것 같아서" 가 아니라 "나중에 실수로 열었을 때의 안전망" 으로 하는 것**이다.

더 막으려면 KMS 같은 외부 금고가 필요한데 지금 규모엔 과하다.

---

## 5. 코드 변경 지점 (전수)

핵심: **복호화를 `lib/db.ts` 어댑터 한 곳에 몰면 호출부는 안 바뀐다.**
`findMemberByEmail` 이 지금도 `MemberRow` 를 돌려주니, 그 안에서 풀어 **평문 `MemberRow`** 를 주면
`lib/auth.ts`·`forgot`·`notify` 같은 호출부 코드는 그대로다. 이게 가장 작은 diff 다.

| 파일 | 지점 | 할 일 |
|---|---|---|
| `lib/pii.ts` | 신규 | `encryptField`·`decryptField`·`blindIndex`·`normalizeEmail` |
| `lib/db.ts:502` `findMemberByEmail` | 조회 | `.eq("email_lookup", blindIndex(email))` + 복호화 |
| `lib/db.ts:516` `findMemberBySocial` | 읽기 | 복호화 |
| `lib/db.ts:528` `createMember` | 쓰기 | 암호화 + `email_lookup` |
| `lib/db.ts:563` `findMemberById` | 읽기 | 복호화 |
| `lib/db.ts:688` `getProfile` | 읽기 | 복호화 |
| `lib/db.ts:710` `saveProfile` | 쓰기 | 암호화 |
| `app/api/cron/notify:134` | 전체 읽기 | 행마다 복호화 |
| `app/api/cron/notify:143` | 읽기 | `findMemberById` 로 바꾸면 자동 |
| `app/api/notify-prefs:15` | 읽기 | 복호화 |

**안 건드려도 되는 곳** — 전부 위를 거치기 때문이다:
`lib/auth.ts`(로그인·소셜·jwt), `api/auth/signup`(중복확인), `api/auth/forgot`, `api/auth/reset`,
`lib/db.ts:940` 통계(건수만 센다), `eligible_programs` RPC(값을 파라미터로 받는다).

---

## 6. 단계 — 한 번에 바꾸지 않는다

한 번에 바꾸면 **배포되는 순간 로그인이 깨진다**(암호문 칸은 비어 있는데 조회는 암호문으로 하니까).
세 번에 나눠서, 중간에 멈춰도 사이트가 살아 있게 한다.

### 1단계 — 칸 추가 + 양쪽 쓰기 (배포 1)

- 마이그레이션 `017_pii_encryption.sql`: `email_enc`·`email_lookup`·`name_enc`·`phone_enc`,
  `user_profiles` 쪽 `*_enc` 칸을 **전부 NULL 허용**으로 추가. 기존 칸은 그대로 둔다
- 코드: **쓸 때는 평문·암호문 양쪽에 다 쓰고, 읽을 때는 평문을 먼저 본다**
- 이 시점엔 아무것도 안 깨지고 **롤백도 된다**

### 2단계 — 백필 (1회 스크립트)

- 기존 행을 읽어 `*_enc`·`email_lookup` 을 채운다. 회원 수가 적어 한 번에 끝난다
- 끝나고 **`email_lookup` 에 UNIQUE 인덱스**를 건다 (중복이 있으면 여기서 걸린다)
- 검증: `email_enc IS NULL` 인 행이 0 인지 센다

### 3단계 — 전환 (배포 2)

- 읽기를 **암호문 우선**으로 바꾼다 (`v1.` 접두사가 없으면 평문으로 간주 — 이행기 호환)
- 평문 칸을 비운다: `UPDATE members SET email = NULL, name = NULL, phone = NULL`
- `members.email` 의 UNIQUE 제약 제거
- 며칠 지켜본 뒤 **다음 배포에서 평문 칸 DROP** (바로 지우지 않는다 — 되돌릴 여지를 남긴다)

---

## 7. 검사

`web/tests/pii.test.cjs` — 비밀번호 토큰 테스트와 같은 방식(순수 로직만).

- 왕복: 넣은 값이 그대로 나오는지
- **AAD 바꿔치기 거부**: `members.phone.<A>` 로 만든 암호문을 `members.phone.<B>` 로 풀면 실패해야 한다
- **변조 거부**: 암호문 한 글자를 바꾸면 던져야 한다 (조용히 쓰레기를 돌려주면 안 된다)
- 같은 평문을 두 번 암호화하면 **암호문이 달라야** 한다 (IV 가 매번 새로우므로)
- `blindIndex`: 같은 이메일은 같은 값, 대소문자·앞뒤 공백이 달라도 같은 값
- `v1.` 접두사 판별: 평문과 암호문을 섞어 넣어도 구분하는지 (이행기)
- 열쇠가 없으면 명확히 던지는지 (조용히 평문 저장하면 안 된다)

---

## 8. 성능

cron 알림이 전 회원 프로필을 읽어 전부 복호화한다. AES-GCM 은 초당 수만 건이라 지금 회원 수에선 티도 안 난다.
회원이 수만 명이 되면 그때 측정한다.

---

## 9. 같이 손봐야 하는 문서

- `app/privacy/page.tsx` — "암호화하여 보관" 문구와 항목을 실제에 맞춘다
- `docs/todo-2026-11-07.md` B-2
