# 복지모아 Makefile
#
# 코드 검사 (polaris 와 같은 구성)
#   make lint          웹 ESLint + MCP ruff(check·format)
#   make typecheck     웹 tsc + MCP pyright
#   make check         lint + typecheck 전부 (push 전 권장)
#   make install-hooks push 전에 바뀐 부분만 자동 검사 (.githooks/pre-push)
#
# 환경변수 (루트 .env 하나만 관리, age 비밀번호 방식으로 암호화)
#   make env-sync  : .env -> web/.env.local 재생성 + Vercel 운영·미리보기에 바뀐 키 업로드
#   make env-check : .env 와 Vercel 이 다른 키만 보여줌 (업로드 안 함)
#   make env-local : web/.env.local 만 재생성
#   make encrypt   : .env -> .env.enc   (키를 바꾼 뒤 git push 전)
#   make decrypt   : .env.enc -> .env + web/.env.local 자동 생성 (git pull 후, Vercel 은 안 건드림)
# 비밀번호는 직접 정하고 비밀번호 관리자에 보관. 키 파일·회사 계정 불필요.
# 필요한 도구: age (brew install age)

SECRET_FILES := .env
ENC_FILE     := .env.enc
HASH_FILE    := .env.enc.sha256

.PHONY: help encrypt decrypt secrets-check env-sync env-check env-local env-cf env-cf-check test \
        lint typecheck check web-lint web-tsc mcp-lint mcp-format mcp-typecheck install-hooks

NPM ?= npm
UV  ?= uv
# uv 는 기본으로 자체 인증서 목록만 본다 — 사내망·백신이 TLS 를 중간에서 바꿔 끼우면
# pypi 조회가 "invalid peer certificate" 로 죽는다. macOS 키체인(OS 신뢰 저장소)을 쓰게 한다.
export UV_SYSTEM_CERTS := 1

help:
	@echo "Code checks:"
	@echo "  make lint          웹 ESLint + MCP ruff"
	@echo "  make typecheck     웹 tsc + MCP pyright"
	@echo "  make check         lint + typecheck 전부"
	@echo "  make mcp-format    MCP 코드 자동 정리 (ruff format + fix)"
	@echo "  make install-hooks push 전 자동 검사 훅 설치"
	@echo ""
	@echo "환경변수 (원본은 루트 .env 하나):"
	@echo "  make env-sync  .env -> web/.env.local + Vercel 운영·미리보기"
	@echo "  make env-check .env 와 Vercel 차이만 보기"
	@echo "  make env-cf    .env -> Cloudflare Worker 시크릿 + GitHub 빌드 값 (PROD=1 이면 운영)"
	@echo "  make env-cf-check  올릴 키 이름만 보기"
	@echo "  make encrypt   .env -> $(ENC_FILE)  (비밀번호 2번 입력)"
	@echo "  make decrypt   $(ENC_FILE) -> .env + web/.env.local  (비밀번호 1번 입력)"

secrets-check:
	@command -v age >/dev/null || { echo "age 가 없습니다: brew install age"; exit 1; }

encrypt: secrets-check
	@files=""; for f in $(SECRET_FILES); do [ -f "$$f" ] && files="$$files $$f" || echo "[skip]    $$f not found"; done; \
	[ -n "$$files" ] || { echo "암호화할 파일이 없습니다"; exit 1; }; \
	hash=$$(cat $$files | shasum -a 256 | cut -d' ' -f1)$$(echo $$files | shasum | cut -c1-8); \
	if [ -f $(ENC_FILE) ] && [ -f $(HASH_FILE) ] && [ "$$(cat $(HASH_FILE))" = "$$hash" ]; then \
		echo "[no-op]   변경 없음 ($$files )"; exit 0; fi; \
	echo "[encrypt] $$files -> $(ENC_FILE)  (사용할 비밀번호를 2번 입력)"; \
	tar -cf - $$files | age -p -a -o $(ENC_FILE).tmp && mv $(ENC_FILE).tmp $(ENC_FILE) && echo "$$hash" > $(HASH_FILE) \
		&& echo "[done]    $(ENC_FILE) 갱신 — 커밋·푸시하세요" || { rm -f $(ENC_FILE).tmp; echo "[fail]    암호화 실패"; exit 1; }

decrypt: secrets-check
	@[ -f $(ENC_FILE) ] || { echo "[skip]    $(ENC_FILE) not found"; exit 1; }
	@tmp=$$(mktemp -d); trap 'rm -rf "$$tmp"' EXIT; \
	echo "[decrypt] $(ENC_FILE)  (비밀번호 입력)"; \
	age -d -o "$$tmp/bundle.tar" $(ENC_FILE) && tar -xf "$$tmp/bundle.tar" -C "$$tmp" \
		|| { echo "[fail]    복호화 실패 (비밀번호 확인)"; exit 1; }; \
	files=""; for f in $(SECRET_FILES); do \
		[ -f "$$tmp/$$f" ] || continue; files="$$files $$f"; \
		if [ -f "$$f" ] && ! cmp -s "$$f" "$$tmp/$$f"; then \
			bak="$$f.bak.$$(date +%Y%m%d-%H%M%S)"; cp "$$f" "$$bak"; echo "[backup]  기존 $$f -> $$bak"; fi; \
		mkdir -p "$$(dirname "$$f")"; cp "$$tmp/$$f" "$$f"; chmod 600 "$$f"; echo "[write]   $$f"; \
	done; \
	[ -n "$$files" ] || { echo "[fail]    $(ENC_FILE) 안에 .env 가 없습니다"; exit 1; }; \
	hash=$$(cat $$files | shasum -a 256 | cut -d' ' -f1)$$(echo $$files | shasum | cut -c1-8); echo "$$hash" > $(HASH_FILE); \
	python3 tools/env_sync.py local

env-sync:
	@python3 tools/env_sync.py push

env-check:
	@python3 tools/env_sync.py check

env-local:
	@python3 tools/env_sync.py local

env-cf:
	@python3 tools/env_sync.py cf $(if $(PROD),--prod)

env-cf-check:
	@python3 tools/env_sync.py cf-check $(if $(PROD),--prod)

# ── 코드 검사 ────────────────────────────────────────────────────────────────
lint: web-lint mcp-lint
typecheck: web-tsc mcp-typecheck
check: lint typecheck test
	@echo "✓ 모든 검사 통과"

test: web/node_modules
	cd web && $(NPM) test
	cd mcp/gov_data && uv run --quiet pytest -q
	python3 tools/test_env_sync.py

web/node_modules:
	cd web && $(NPM) install

web-lint: web/node_modules
	cd web && $(NPM) run lint

web-tsc: web/node_modules
	cd web && $(NPM) run typecheck

mcp-lint:
	cd mcp/gov_data && $(UV) run ruff check src
	cd mcp/gov_data && $(UV) run ruff format --check src

mcp-format:
	cd mcp/gov_data && $(UV) run ruff check src --fix
	cd mcp/gov_data && $(UV) run ruff format src

mcp-typecheck:
	cd mcp/gov_data && $(UV) run pyright

# .githooks/pre-push 를 이 저장소의 git hook 으로 설치.
# 파일 복사 대신 core.hooksPath 를 지정해 .githooks 변경이 바로 반영되게 한다.
install-hooks:
	@test -f .githooks/pre-push || { echo "✗ .githooks/pre-push 없음"; exit 1; }
	@chmod +x .githooks/pre-push
	@git config core.hooksPath .githooks && echo "✓ git hooks path set to .githooks (push 전 자동 검사)"
