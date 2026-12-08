# 현재 상태 (2026-12-09 KST, Clover's Crate Rain)

- 라이브: 0.0.11 (r/crate_rain_dev). 마감 12/9 11:00 KST. 이 문서의 아래쪽은 Throne of Chains의 옛 기록입니다.
- 0.0.3~0.0.11: 캐릭터 확대와 클로버 크레이트, 첫 판 안내 문구, 3판 뒤 Practice(unranked), 패배 카드가 잘한 점부터 말함.
- 승리는 "You beat <상대>!"로 먼저 보이고 Golden Carrot은 서버 확인 뒤에만, 새 Golden Carrot 소리.
- r3 규칙(12/9 00:00 UTC부터): 크레이트 3종, 2초 간격, 초보용 일일 목표. 그 전 날은 r2(4종).
- 느린 프레임이 2초 이어지면 해상도를 낮춤(최대 2번). 음악이 게임 시계를 따라감. 도토리 빨간 잠금 링.
- 검증됨: 단위 테스트 177/177, 하네스 실행, 서버 자가 테스트 14/14, Architect 승인 2회.
- 검증 안 됨: 0.0.11의 실제 폰 플레이, 09:00 KST 전 Reddit에서의 r3 규칙, 팝 빈도 사람 재테스트, 실기기 Sundown.
- 남은 사용자 작업: 폰 확인, 09:00 이후 영상(진짜 승리 권장, 조작 금지), YouTube Unlisted(Pocket Dev Lab), Devpost 입력과 TBD 링크, 두 작품(이것과 Throne of Chains) 제출. 순서는 `docs/SUBMIT-CHECKLIST.md`.

---

# 진행 상황 (핸드오프) — 2026-12-07 09:30 KST

마감 12/9(수) 11:00 KST, 내부 제출 목표 12/9 03:00. Devpost: https://redditgameofday2026.devpost.com/

## 끝난 것
- D0: 규정(`docs/hackathon/RULES_CHECKLIST.md`), 계획 v2(`docs/PLAN.md`), 엔진(07c0def), 폰 인프라 게이트 통과
- D1 (be73d78): Phaser 게임 씬 `src/client/scenes/Play.ts`, 절차적 아트 `textures.ts`, 사운드 `audio.ts`, 시작/결과 카드
- D2 (81e6224): `/api/today`, `/api/run/start`, `/api/run/submit`(validateTimeline+위조검사+왕좌 CAS), `/api/log`, 데일리 크론(`5 0 * * *`) + 모드 메뉴 "Create today's post"
- 하우스 봇 강화 (dd67f0e): 판당 공격 ~4.7회, 근사 인간 승률 59–72%, KO 0. 평가 스크립트 `tools/house-bot-eval.ts`
- D3 (efdd9f2): 고정 Siege Log 댓글, 유저 명의 결과 공유(`/api/share`), 챔피언 플레어, 연속 기록, 서브 구독(`/api/subscribe`), 시작/결과 카드 필수정보, 스플래시 통계(`/api/splash`). Day #1 = 2026-12-07 (`src/shared/social.ts`)
- **업로드 & 테스트 서브 설치: v0.0.4** (r/throne_of_chains_dev). CLI로 직접 가능: `npx devvit upload` 후 `npx devvit install throne_of_chains_dev`
- 로컬 헤드리스 플레이 확인: 시작→힌트 3연쇄→바위 경고/낙하→KO→결과 카드 정상

## 환경 메모
- Node: `export NVM_DIR=$HOME/.nvm; . $NVM_DIR/nvm.sh; nvm use` (exit 3 → `;`로 연결)
- Reddit은 헤드리스 브라우저를 네트워크 보안 차단 → Reddit 내부 확인은 사람이 폰으로
- 로컬 미리보기: `cd dist/client; python3 -m http.server 8765` → /game.html (서버 없으면 오프라인 모드)
- rm은 훅으로 차단 → 템플릿 잔재(`src/client/scenes/{Boot,Game,GameOver,MainMenu,Preloader}.ts`, `public/snoo.png`, `public/assets/*`)는 사용자가 삭제
- Codex 한도 소진 → 리뷰는 Claude 서브에이전트/Gemini(`agy`)

## Reddit 실기기에서 아직 확인 안 된 것 (사용자 필요)
- 새 포스트 생성(메뉴 "Create today's post") 후 게임/서버 동작, 왕좌 획득
- 고정 댓글 sticky, 플레어 설정 권한, runAs USER 공유(승인 전엔 앱 계정으로 올라갈 수 있음), 구독
- 크론 타임존

## 추가 (09:30)
- 디자인 다듬기 459be07, README/Devpost 초안 9d7deb7 (`docs/DEVPOST.md`)
- 서버 자가 테스트 0d852d2: 업그레이드 트리거 + 모드 메뉴 "Run self-test". v0.0.5에서 9/9 통과 (포스트, 고정 댓글, 플레어, Redis CAS: 충돌 시 exec()가 throw)
- Chrome 확장은 연결되지만 reddit.com 도메인은 확장 안전 정책으로 차단 → Reddit 화면 확인은 사람(폰)만 가능

## 추가 (08:45)
- 1회차 다관점 검토 4명(심사위원 Opus/Gemini, 첫 플레이어, 커뮤니티) → 묶음 A(68a829f)+B(60e9688) 병합 89b9607, v0.0.7 설치, 자가 테스트 10/10
- 아티팩트: 제출 현황 https://claude.ai/artifact/TV7WuJ4zqUWmKGbh58ESAM (원본은 라이브 버전, 로컬 docs/artifacts/checklist.html은 구버전), 플레이 데모 https://claude.ai/artifact/3fsP1XoZTyVauydX72KzEf (dist를 docs/artifacts/demo로 복사해 publish_files)
- 데모 포스트: https://www.reddit.com/r/throne_of_chains_dev/comments/1yenpql/
- 남은 것: 2회차 다관점 검토(규칙: 2회), 하우스 봇 난이도 재측정(느린 사람 기준), 영상/스크린샷, Devpost 최종

## 추가 (09:00)
- 1ecd681 Back to feed(확장 모드만), 2bdd06a 하우스 유령 완화(보통 사람 1.2s/수 승률 57%, 실수하는 초보 39%), 92e4efd 탭 전환 자동 일시정지/제출 재시도/시작 카드 왕좌 기록/Siege Log 링크(navigateTo)/Rush 6s
- v0.0.8 설치, 자가 테스트 10/10. 데모 아티팩트 갱신
- 2회차 다관점 검토 진행 중: docs/reviews/r3-gemini-judge.md, r3-claude-correctness.md, r3-claude-player.md → 재검증 후 반영
- 이후: 스크린샷/영상, Devpost 문구 최종, 제출 현황 아티팩트 갱신

## 추가 (09:30)
- 2회차 다관점 검토(3명: Gemini 심사, Opus 정확성, Sonnet 첫 플레이어) → 20개 재검증 후 반영 ee856f3, f578dd6. 규칙의 2회 검토 완료
- v0.0.9 설치, 자가 테스트 10/10, 테스트 50/50
- Day 1(12/7) Redis 상태는 r2 배포 때 초기화됨(실사용자 없음)
- 남은 것: 스크린샷/영상, Devpost 최종, 사용자 폰 확인, 템플릿 파일 삭제(사용자)

## 추가 (10:00)
- 전략 검토(r4) 반영 b340110: 피드 카드 훅, 일일 미션(src/shared/goal.ts), 데스크톱, 부드러운 패배 카드, 어제 챔피언
- AI 티 줄이기: 글꼴 Cinzel/Alegreya(76554ed), 문구/Old Garran/출시일(e905ba1), 문장 탑·멧돼지·열쇠·떡갈나무(db4237e), 블라인드 재평가 그림 7→4
- README/DEVPOST 1인칭 재작성(c59cb1c), 비공개 메모는 docs/SUBMISSION_NOTES.md
- v0.0.12 설치, 자가 테스트 10/10, 테스트 55/55. 데모 아티팩트 갱신
- 영상 docs/submission/throne-of-chains-demo.webm (53초, 2,123 vs 816 승리로 끝남) + 스크린샷 01–06
- 남은 것: 사용자 폰 확인, 영상 YouTube 업로드(사용자), Devpost 등록/제출(사용자), 템플릿 파일 삭제(사용자)

## 추가 (10:50)
- v0.0.13 (f24e728): Codex gpt-6.2-sol 리뷰(`docs/reviews/r7-codex-sol.md`) 반영. 지난 날짜 화면 방지(stale day), 비로그인 비랭크 플레이(unranked), 일일 목표 변경(goal change), 일 마감 02:05 UTC(day-close), 포스트 생성 멱등성(post idempotency), 시작 nonce(start nonce)
- 비공개 GitHub 저장소: https://github.com/eunbie07/throne-of-chains
- 규정 확인: 영상은 공개여야 하고 실제 기기에서 게임 화면이 보여야 함. 사용자가 폰 화면 녹화 10~20초를 추가해야 함
- 서브레딧은 공개이거나 `devvit-dev-bot` 앱이 설치돼 있어야 함
- 남은 사용자 작업: 폰 실기기 확인, 폰 화면 녹화 10~20초 추가, 영상 YouTube/Vimeo 공개 업로드, Devpost 등록/제출, 템플릿 파일 삭제, 서브레딧 공개 여부 또는 devvit-dev-bot 확인, 피드백 설문 제출(`docs/FEEDBACK_SURVEY.md`)

## 다음 할 일
0. 데모 포스트: 업그레이드 트리거에서 `demo:postId` 없으면 상시 포스트 생성 후 URL 로그 (브라우저 없이 링크 확보)
0. 외부 시각 검토(다른 모델) + 영상(로컬 플레이 녹화)
1. 디자인 다듬기: 판을 화면에 더 크게(위아래 빈 공간), KO 직전 경고, 스플래시 색 네모 → 문장 아이콘
2. 실기기 피드백 반영
3. README(필수, 템플릿 그대로면 거절), 스크린샷, 1분 미만 영상, Devpost 영문 설명, 피드백 설문
4. 데모 포스트 = 상시 포스트 링크 (심사 기간 12/16까지 유지)

## Note: Day 1 state reset at r2 deploy
The RULES r2 version bump was deployed before any real players (launch day had none). Stored
Day-1 throne/house timelines no longer validated under r2, so Day 1 state was effectively reset at
the r2 deploy (house ghost regenerated; no human throne lost).

## 추가 (12:40)
- 커밋 `b2d80ab`: 규칙 r3 (12/9부터 적용) — Last Stand, 체인 단계당 돌 1개만 격파(smash-per-step)
- 커밋 `e9e81d7`: 클라이언트 재미 요소 — 리드 콜아웃("YOU LEAD!"), 더 어려운 체인, 보이는 고스트(체인 플로터), 다음 도전 유도 결과 카드
- 커밋 `9ffbc99`: P0 표시 개선 (리서치 보고서 `reports/일일 게임 재방문 심리와 수상 전략.md` 기반) — 공정성 문구, 공유 우선 결과 카드, 체크포인트 격차, 내일 패널
- 커밋 `2e89208`: 읽을 수 없는 200 응답 본문을 네트워크 실패로 처리해 재시도 경로 노출 (null-body 가드)
- Architect 승인 완료
- v0.0.14 설치 완료, 셀프 테스트 10/10 통과
- 데모 아티팩트(`docs/artifacts/demo`) 갱신 완료
- 제출 미디어 재촬영: 스크린샷 6장(390x844 @2x, 04는 "Won by 1,307" 마진 줄 포함)과 영상(52.9초, Dec 7 Classic Siege에서 2,123 vs 816 승리로 종료). 솔버 플랜은 변동 없음(동일 plan). 영상에 "YOU LEAD!", 고스트 체인 플로터, 5 CHAIN 확인

## 추가 (17:35)
- 대결 중심 문구 + 챔피언 아바타 자리(87b07b0), 명예의 전당(hall), v0.0.20 자가 테스트 12/12 (snoovatar 검사는 참고용)
- 성벽 화면 재디자인 f2f9539 (Play.ts, textures.ts만 변경): 성벽·탑, 상대 천막·투석기, 바위 낙하 칸 표시. Architect 승인(WATCH)
- 배경 1회 베이크 c440b00: 프레임당 인덱스 15,603 → 3,633 (이전 커밋 7,134). KO 직후 표시 숨김, 지연 흔들림 취소
- v0.0.22 설치, 자가 테스트 12/12, 테스트 75/75
- Gemini 복제 인상: 뿌요뿌요 7/10 (재디자인 전 6.5). 원인은 규칙(6열 판, 한계선, 바위 상쇄). `docs/reviews/r11-clone-check-wall.md`
- 영상·스크린샷 01–06 재촬영(v0.0.22). record.mjs는 실시간 탭 지연 때문에 가끔 2,123에서 벗어남(이전 빌드도 3회 중 1회)
- 데모·제출 현황·심사 기준 아티팩트 갱신
- 남은 사용자 작업: 폰 확인(위험 열 빨간 빛이 문장 색을 가리는지 포함), 서브 공개 확인, YouTube 업로드, Devpost 등록/제출, 템플릿 삭제, `git worktree remove /private/tmp/claude-501/s/752904195904/scratchpad/chain-duel-parent`

## 추가 (12/8 10:45)
- 8cca33f: Siege Log 기록 달성 댓글(5/10/25/50/100/250/500/1000, 하루·기준당 1회 HSETNX), 결과 카드 "You fought siege N today", 극적인 공유 문구(근소한 승패, 역전). Architect 승인(CLEAR)
- 결과 카드 기록 문구를 "A milestone for the Siege Log."로 수정
- v0.0.24 설치, 자가 테스트 13/13 (milestone:once 추가), 테스트 84/84
- 영상·스크린샷은 v0.0.22 화면 그대로 유효(결과 카드에 한 줄 추가된 것만 다름)
- 12/8 아침 커널 패닉 2회: 다른 프로젝트(dev-do)의 python 실험이 메모리 48~56GB 사용. 임시 폴더(scratchpad)가 지워짐
- 별도 프로젝트: /Users/a311/Documents/works/throne-3d (Three.js 3D판, 해커톤 제출 아님), 아티팩트 https://claude.ai/artifact/5JgH5pKnd5RMioardghDQP
- look-3d 브랜치(c67c9c3): 2D 입체감 시안, 제출본에 미반영
