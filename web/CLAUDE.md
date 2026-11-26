# web/ 작업 메모

- **UI 디자인은 Astryx(Meta 디자인 시스템)로 한다 (11-26 결정).** 새 화면·다시 짜는 화면은 Astryx 부품으로 만든다.
  `frontend-design` 스킬·플러그인은 쓰지 않는다. 부품·템플릿은 `npx astryx build "<만들 것>"`, `npx astryx component <이름>` 으로 먼저 찾는다.
- 아직 옮기지 않은 기존 화면은 Tailwind + `globals.css` 토큰 그대로다. 그 화면을 조금 고칠 때는 기존 방식으로 고치고, 크게 손볼 때 Astryx 로 옮긴다.
  아래 AGENTS.md 의 Astryx 규칙("div 금지" 등)은 Astryx 화면에 적용한다.
- 지금 Astryx CSS 는 `app/lab/astryx/astryx.css` 에서만 싣는다 (다른 화면으로 넓힐 때 루트 layout 으로 옮긴다 — todo B 장).
  `globals.css` 맨 위 `@layer …` 순서는 지우지 않는다 — Astryx CSS 가 섞여도 기존 화면 모양이 유지되는 이유다.

@./AGENTS.md
