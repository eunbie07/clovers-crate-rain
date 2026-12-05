# 진행 상황 (재시작 대비 핸드오프) — 2026-12-05 23:40 KST

## 끝난 것
- 대회 규정 정리: `docs/hackathon/RULES_CHECKLIST.md` (마감 12/9(수) 11:00 KST)
- 계획 v2 + 2회 비판 검토: `docs/PLAN.md`, `docs/reviews/R1_SYNTHESIS.md`, `docs/reviews/R2_SYNTHESIS.md`
- 테마 확정: **성 공방전** (PLAN §6). 앱 이름 `throne-of-chains` (업로드 전이라 변경 가능)
- 밸런스 시뮬: `tools/balance-sim/` → 6×10, 4색, 시작 3행, 7초마다 상승 채택
- Devvit 조사: `docs/DEVVIT_NOTES.md`, 문서 사본 `docs/vendor/devvit-docs/`
- Node 24 설치(nvm, `.nvmrc`=24). Phaser 템플릿 복사, `npm install`, `npm run build`, `tsc --build` 통과
- `devvit login` 완료

## 지금 막힌 것 (사용자 작업)
1. https://developers.reddit.com/create-account?cli=true 에서 개발자 계정 설정
2. `cd /Users/a311/Documents/works/chain-duel && source ~/.nvm/nvm.sh && nvm use && npx devvit upload`
   - "What would you like to do?" → "I have finished setting up my developer account; check again"

## 다음 할 일 (PLAN §8 순서)
1. 업로드 후 테스트 서브레딧에서 포스트 생성(모더레이터 메뉴 "Create a new post") → **폰 Reddit 앱에서 인라인→확장 전환 확인** (D0 게이트 01:00)
2. 엔진: `src/shared/engine` 순수 TS + 유닛 테스트 (`npm run test:unit`)
3. Codex CLI 한도 소진 → 리뷰는 Claude 서브에이전트/Gemini(`agy --model gemini-4-neon-high --print=...`)만 사용
