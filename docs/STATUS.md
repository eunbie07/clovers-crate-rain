# 진행 상황 (핸드오프) — 2026-12-05 23:25 KST

## 끝난 것
- 대회 규정: `docs/hackathon/RULES_CHECKLIST.md` (마감 12/9(수) 11:00 KST, 내부 제출 12/9 03:00)
- 계획 v2 + 2회 비판 검토: `docs/PLAN.md`, `docs/reviews/R1_SYNTHESIS.md`, `R2_SYNTHESIS.md`
- 테마: **성 공방전** (PLAN §6). 앱 `throne-of-chains`
- 밸런스 시뮬: `tools/balance-sim/`
- Devvit 조사: `docs/DEVVIT_NOTES.md`, 문서 사본 `docs/vendor/devvit-docs/`
- **업로드 완료 (v0.0.1)**: https://developers.reddit.com/apps/throne-of-chains , 테스트 서브 https://www.reddit.com/r/throne_of_chains_dev (설치 시 템플릿 데모 포스트 자동 생성)
- **엔진 완료 (commit 07c0def)**: `src/shared/engine/{board,rules,timeline,game}.ts`, `src/shared/gen/{rng,openings,bot}.ts`, 테스트 20/20. tsc/lint/build 통과
  - API: `createGame(rules, seed, {opponent?})`, `applyInput(s,col,t)`, `advance(s,t)` → events(drop,buffered,reject,pop,resolveEnd,rise,attackIncoming,stonesBlocked,stonesLand,ko,end), `getTimeline`, `validateTimeline(unknown, rules)`, `attacksFromTimeline`, `rulesForTwist`, `twistForDay`, `pickOpening`, `generateHouseTimeline(rules, seed)`
  - 셀: `EMPTY=-1`, `STONE=-2`, row 0 = 바닥

## 환경 메모
- Node: `export NVM_DIR=$HOME/.nvm; . $NVM_DIR/nvm.sh; nvm use` (nvm.sh가 exit 3 반환 → `&&`로 잇지 말 것)
- 업로드: `npx devvit upload` (대화형 질문은 별도 터미널에서). 개발자 계정 설정 완료
- Codex CLI 한도 소진 → 리뷰는 Claude 서브에이전트/Gemini(`agy --model gemini-4-neon-high --print=...`)

## 대기 중
- ✅ D0 게이트 통과 (23:40): 폰 Reddit 앱에서 인라인 스플래시(유저명 표시) → Start → 확장 모드 데모 정상. 확장 모드는 거의 전체화면

## 다음 할 일 (PLAN §8)
1. (D1) 클라이언트: Phaser 게임 씬 — 6×10 렌더(성 테마, 방패/검/왕관/보석 색+모양), 열 탭 입력, engine events 애니메이션 큐, 줄다리기 바, 바위 대기열/카운트다운, 결과 카드. 스플래시(인라인) 경량화
2. (D2) 서버: /api/today(날짜·변주·챔피언·하우스 타임라인 캐시), /api/run/start, /api/run/submit(validateTimeline + 왕좌 CAS), Throne Log zset, 하루 3판
3. 봇 약점: 오프닝 이후 연쇄 거의 없음 → 공격이 판 초반 1회뿐. D2에 봇 강화/공격 빈도 조정
