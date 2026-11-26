# web/ 작업 메모

- Astryx(Meta 디자인 시스템)는 **시험 중**이다. 적용 범위는 `app/lab/astryx/` 뿐이고, 나머지 화면은 기존 Tailwind + `globals.css` 토큰으로 짠다.
  아래 AGENTS.md 의 Astryx 규칙("div 금지" 등)은 Astryx 화면을 짤 때만 따른다.
- Astryx CSS 는 `app/lab/astryx/astryx.css` 에서만 싣는다. 레이어 순서(`globals.css` 맨 위 `@layer …`)를 지워서는 안 된다 —
  시험 화면에 들렀다 다른 화면으로 넘어가면 Astryx CSS 가 남는데, 이 순서 덕에 기존 화면 모양이 그대로 유지된다.

@./AGENTS.md
