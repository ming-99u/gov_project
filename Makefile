# 시크릿 관리 (SOPS + age)
#   make encrypt : .env -> .env.enc (git push 전)
#   make decrypt : .env.enc -> .env (git pull 후)
# 비밀키: ~/.config/sops/age/keys.txt (컴퓨터마다 1번 복사)

export SOPS_AGE_KEY_FILE ?= $(HOME)/.config/sops/age/keys.txt
SOPS := sops --input-type binary --output-type binary

.PHONY: help encrypt decrypt

help:
	@echo "Secrets (sops + age):"
	@echo "  make encrypt   .env -> .env.enc (git push 전)"
	@echo "  make decrypt   .env.enc -> .env (git pull 후)"

encrypt:
	@if [ ! -f .env ]; then echo "[skip]    .env not found"; \
	elif [ -f .env.enc ] && $(SOPS) -d .env.enc 2>/dev/null | diff -q .env - >/dev/null 2>&1; then \
		echo "[no-op]   .env unchanged"; \
	else echo "[encrypt] .env -> .env.enc"; \
		$(SOPS) --filename-override .env.enc -e .env > .env.enc.tmp && mv .env.enc.tmp .env.enc; fi

decrypt:
	@if [ ! -f .env.enc ]; then echo "[skip]    .env.enc not found"; exit 1; fi
	@if [ -f .env ] && ! $(SOPS) -d .env.enc | diff -q .env - >/dev/null 2>&1; then \
		cp .env .env.bak.$$(date +%Y%m%d-%H%M%S); echo "[backup]  기존 .env 를 .env.bak.* 로 백업"; fi
	@echo "[decrypt] .env.enc -> .env"; $(SOPS) -d .env.enc > .env.tmp && mv .env.tmp .env && chmod 600 .env
