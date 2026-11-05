# 복지알리미 Makefile
#
# 코드 검사 (polaris 와 같은 구성)
#   make lint          웹 ESLint + MCP ruff(check·format)
#   make typecheck     웹 tsc + MCP pyright
#   make check         lint + typecheck 전부 (push 전 권장)
#   make install-hooks push 전에 바뀐 부분만 자동 검사 (.githooks/pre-push)
#
# 시크릿 관리 (age 비밀번호 방식)
#   make encrypt     : 시크릿 파일들 -> .env.enc   (키를 바꾼 뒤 git push 전)
#   make decrypt     : .env.enc -> 시크릿 파일들   (git pull 후)
#   make vercel-pull : Vercel 운영 환경변수 -> web/.env.vercel.production (vercel login 필요)
# 비밀번호는 직접 정하고 비밀번호 관리자에 보관. 키 파일·회사 계정 불필요.
# 필요한 도구: age (brew install age)

SECRET_FILES := .env web/.env.local web/.env.vercel.production
ENC_FILE     := .env.enc
HASH_FILE    := .env.enc.sha256

.PHONY: help encrypt decrypt secrets-check vercel-pull \
        lint typecheck check web-lint web-tsc mcp-lint mcp-format mcp-typecheck install-hooks

NPM ?= npm
UV  ?= uv

help:
	@echo "Code checks:"
	@echo "  make lint          웹 ESLint + MCP ruff"
	@echo "  make typecheck     웹 tsc + MCP pyright"
	@echo "  make check         lint + typecheck 전부"
	@echo "  make mcp-format    MCP 코드 자동 정리 (ruff format + fix)"
	@echo "  make install-hooks push 전 자동 검사 훅 설치"
	@echo ""
	@echo "Secrets (age 비밀번호):"
	@echo "  make encrypt   $(SECRET_FILES) -> $(ENC_FILE)  (비밀번호 2번 입력)"
	@echo "  make decrypt   $(ENC_FILE) -> $(SECRET_FILES)  (비밀번호 1번 입력)"
	@echo "  make vercel-pull  Vercel 운영 환경변수 -> web/.env.vercel.production"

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
	[ -n "$$files" ] || { echo "[fail]    $(ENC_FILE) 안에 파일이 없습니다"; exit 1; }; \
	hash=$$(cat $$files | shasum -a 256 | cut -d' ' -f1)$$(echo $$files | shasum | cut -c1-8); echo "$$hash" > $(HASH_FILE)

vercel-pull:
	@command -v vercel >/dev/null || { echo "vercel CLI 가 없습니다: npm i -g vercel && vercel login"; exit 1; }
	@[ -f web/.vercel/project.json ] || (cd web && vercel link --yes --project gov-project)
	@tmp=$$(mktemp); trap 'rm -f "$$tmp"' EXIT; \
	(cd web && vercel env pull "$$tmp" --environment=production --yes >/dev/null) || { echo "[fail]    vercel env pull 실패"; exit 1; }; \
	python3 tools/vercel_env_annotate.py "$$tmp" web/.env.vercel.production && chmod 600 web/.env.vercel.production

# ── 코드 검사 ────────────────────────────────────────────────────────────────
lint: web-lint mcp-lint
typecheck: web-tsc mcp-typecheck
check: lint typecheck
	@echo "✓ 모든 검사 통과"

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
