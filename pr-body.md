## 무엇을 고쳤나

### 1) 분야 페이지(/category/*) '더 보기' — 카드 중복·조기 종료
2026-12-07 점검에서 `/category/welfare` 라이브 실측:
- 서버가 그린 첫 30장과 '더 보기'(offset 30) 응답의 카드 **4건이 겹쳤다**
- offset 60 응답이 `offset: null` 로 **조기 종료**됐다(헤더는 99건, 실제로는 더 있음)

원인과 수정:
- **원인 A** 첫 장은 `listProgramsByCategory`(SQL 날짜 필터 없이 100건 → JS 거르기), '더 보기'는 `/api/programs`(SQL 날짜 필터) — 두 조회 창이 어긋났다.
  → 첫 장도 `listPrograms({ cat, sort: "deadline", pageSize: 30, offset: "0" })` 로 **같은 조회**를 쓴다. 헤더 총 건수·얇은 페이지 판정·JSON-LD 는 `countVisibleProgramsByCategory` 기준으로 유지.
- **원인 B** `lib/db.ts` 의 `hasNext = rows.length > pageSize` 를 JS 필터 **뒤에** 계산 — 다음 장 확인용으로 1건 더 받아 온 그 1건이 지난 공고면 결과가 딱 30건이 되어 '다음 없음'이 됐다.
  → 거르기 **전** 행 수(`rawCount > pageSize`)로 계산. offset 은 DB 행 위치라 원래 기준이 맞다.
- **방어** `CategoryMore` 가 서버 첫 장 id(`excludeIds`)와 이어 받은 id 를 기억해 중복 카드를 붙이지 않고, 중복만 담긴 장은 건너뛰어 이어 받는다.

### 2) 옛 시·도 전체명 지역 주소 404 → 301
`/region/제주도`·`/region/서울특별시` 등이 404 였다(정식 주소는 `/region/제주` 약칭).
`next.config.js` redirects 에 **20개 표기 → 약칭 301 영구 이동**을 추가하고, `lib/regions.ts` 의 alias 가 빠지지 않게 테스트를 넣었다.
`?cat=` 같은 쿼리는 그대로 따라간다.

## 검증 (로컬)
- `npm run typecheck` · `npm run lint`(오류 0) · `npm test` 전부 통과
- 새 테스트 `web/tests/region-redirects.test.cjs` — SIDO_ALIASES 의 모든 옛 표기 → 약칭 301 검사
- `next dev` 실측: `/region/%EC%A0%9C%EC%A3%BC%EB%8F%84` → `301 /region/%EC%A0%9C%EC%A3%BC`, `?cat=` 유지
