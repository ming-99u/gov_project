# 복지알리미 (gov_project) — 작업 메모

- **남은 일은 `docs/todo-2026-11-07.md` 에 있다.** 세션을 시작하면 먼저 읽는다. 구조: **A 장 = 사용자가 직접 해야 하는 것**(계정·콘솔·판단),
  **B 장 = Claude 가 할 일**, **C 장 = Claude 가 한 일(날짜별)**, D 장 메모. 항목 앞 `(MM-DD)` 는 올린 날짜.
  끝낸 항목은 지우지 말고 처리 날짜를 붙여 A-2 또는 C 장으로 **옮긴다**.
- 데이터 수집·가공은 Claude Desktop + gov-data MCP(`mcp/gov_data`) + 스킬(`skills/`)로 한다. 구 Python 파이프라인(`pipeline/scripts`)은 삭제됐고 `pipeline/sql`(DB 스키마)만 남았다.
- 2차 가공 규칙의 원본은 DB `refine_rules` (현재 행 `is_current`). `docs/refine-rules.md` 는 참고 사본.
- UI 디자인은 Astryx(Meta 디자인 시스템)로 한다. `frontend-design` 스킬은 쓰지 않는다. 자세한 것은 `web/CLAUDE.md`.
- 검사: `make check` (web ESLint·tsc·테스트 + mcp ruff·pyright·pytest). 커밋 전에 돌린다.
- 상세 설계·문서 목록은 `README.md` 12장.
