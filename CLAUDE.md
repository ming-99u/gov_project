# 복지알리미 (gov_project) — 작업 메모

- **남은 일(코드 밖 설정·데이터·운영 판단)은 `docs/todo-2026-11-07.md` 에 있다.** 세션을 시작하면 먼저 읽고, 끝낸 항목은 거기서 체크한다.
- 데이터 수집·가공은 Claude Desktop + gov-data MCP(`mcp/gov_data`) + 스킬(`skills/`)로 한다. 구 Python 파이프라인(`pipeline/scripts`)은 삭제됐고 `pipeline/sql`(DB 스키마)만 남았다.
- 2차 가공 규칙의 원본은 DB `refine_rules` (현재 행 `is_current`). `docs/refine-rules.md` 는 참고 사본.
- 검사: `make check` (web ESLint·tsc·테스트 + mcp ruff·pyright·pytest). 커밋 전에 돌린다.
- 상세 설계·문서 목록은 `README.md` 12장.
