# Devvit Web 기술 노트 (2026-12-05 조사)

출처: `reddit/devvit-docs` (main, 2026-12-04 커밋), `reddit/devvit-template-phaser`. developers.reddit.com은 자동 접근 불가라 문서 저장소 원본을 읽음.
로컬 사본: `docs/vendor/devvit-docs/` (git 제외)

## 스캐폴딩
- `npm create devvit@latest --template=phaser` (또는 developers.reddit.com/new 마법사). 템플릿: React / Phaser / Three.js / Hello World
- Phaser 템플릿: Hono + Vite(`@devvit/start/vite`) + Phaser 4.2.1 + devvit 0.15.4 + TS 6
- 구조: `src/client`(splash.html, game.html), `src/server`(index.ts, routes/{api,menu,forms,triggers}.ts), `src/shared`, 루트 `devvit.json`
- `devvit.json`: `name`(3–20자 소문자), `post.entrypoints.{default,game}`(entry, height: short|regular|tall, inline), `server`(CJS 번들), `permissions`, `scheduler`, `menu`, `triggers` …
- **Node 24 이상** (quickstart 기준). 현재 로컬은 v22.20.0 → nvm으로 24 설치 필요

## 개발 루프
- `devvit login` (안 되면 `--copy-paste`)
- `npm run dev` = `devvit playtest` → 테스트 서브레딧에 설치, 저장 시 재설치, 서버 로그 터미널로
- 클라 로그/라이브리로드: 서브레딧 URL에 `?playtest=<app>`
- `devvit upload` → 앱은 비공개(본인만), **테스트 서브레딧 자동 생성**(u/devvit-dev-bot, 200명 미만 유지)
- `devvit publish` = 심사 신청 → **대회 규정상 하지 말 것**

## 클라 ↔ 서버
- 클라: `fetch('/api/...')` (모든 클라 엔드포인트는 `/api/` 접두사, 인증 자동)
- 서버: Hono/Express, 서버리스. **요청 30초 제한**, 요청 4MB/응답 10MB, 웹소켓·스트리밍 없음, `fs`/네이티브 모듈 불가
- `/api/`는 공개 엔드포인트 → **서버에서 검증 필수** (MVP: 그럴듯함 검사. 입력 재생 재시뮬레이션은 stretch — PLAN §3)
- 서버 컨텍스트: `import { context, redis, reddit } from '@devvit/web/server'` → `context.postId/subredditName/userId`, `reddit.getCurrentUsername()`, `reddit.getSnoovatarUrl(name)`(없을 수 있음 → 대체 이미지)
- `localStorage`는 앱 버전마다 초기화

## Redis
- 지원: string, hash(`hSet/hGetAll/hIncrBy`…), **sorted set(`zAdd/zRange/zRank/zScore`…)**, 트랜잭션(`watch/multi/exec`), `expire`
- **미지원: 일반 set, list, 파이프라이닝, 키 목록 조회** → 키 인덱스는 직접 관리
- 미출시 앱 100MB/설치, 요청당 5MB, 트랜잭션 동시 20개(5초 타임아웃)
- 데이터는 서브레딧 설치 단위로 분리

## 실시간
- `permissions.realtime: true`, `connectRealtime` / `realtime.send`. 채널명에 `:` 불가. 비동기 유령 대결엔 불필요 (새 챔피언 토스트 정도)

## 스케줄러 (데일리 포스트)
```json
"scheduler": { "tasks": { "daily-post": { "endpoint": "/internal/scheduler/daily-post", "cron": "0 0 * * *" } } }
```
- 핸들러는 POST, `{status:'ok'}` 반환, 안에서 `reddit.submitCustomPost()`
- 크론 타임존 문서에 없음 → UTC로 가정, 플레이테스트에서 확인
- 테스트용으로 **모더레이터 메뉴 "Create today's post"** 도 만들 것 (템플릿에 있음)

## Reddit API
- 기본은 앱 계정으로 글/댓글
- 유저 명의: `permissions.reddit.asUser: ["SUBMIT_COMMENT"]` + `runAs:'USER'`
  - 조건: **명시적 버튼 클릭**, 진행 조건으로 강요 금지, 다른 동작과 합치기 금지, 점수 댓글은 **고정 댓글 하나에 답글로**
- `reddit.setUserFlair()` 가능 → 👑 챔피언 플레어 OK (내 서브레딧이므로)
- 쪽지(PM)는 스팸 규정 위험 → **"왕좌 뺏김" 알림 PM 하지 않음**. 푸시 알림은 승인 필요 베타 → 계획에서 제외

## 인터랙티브 포스트 UI
- **inline(피드 안)**: 탭/클릭만, 스크롤 가로채기 금지(`touch-action:none`, touchmove preventDefault 금지) → 인라인은 가벼운 스플래시만
- **expanded(모바일 전체화면)**: 유저 클릭에서 동기적으로 `requestExpandedMode(event,'game')` → 게임은 여기서
- 높이: regular 320px / tall 512px, 폭 약 288–880px
- 인라인 요구: 초기 로드 1초 미만, Lighthouse 80+
- `_direct_launch` 엔트리포인트: Daily Games 영역에서 바로 확장 실행 (CLI 0.15.3+) → 데일리 게임에 적합
- **CSP: 클라는 자기 오리진만** → 외부 CDN/폰트/스크립트 불가, 전부 번들링. 인라인 `<script>` 불가

## Devvit Rules 관련
- README 필수 (기본 템플릿 그대로면 거절), 개요 1000단어 이하
- 도박 금지, 유저 데이터 판매/프로파일링 금지, 외부 앱 링크 금지
- 유저 콘텐츠 삭제 존중(delete trigger)

## 게임 개발 주의
- 오디오: 유저 상호작용 후 재생, 음소거 버튼, `visibilitychange` 시 음소거
- `window.alert` 등 차단 → `showToast`
- WebGL/iOS 웹뷰 성능 문서 없음 → **실기기 테스트 일찍**. Canvas 2D가 안전
- 결정성: 고정 틱 + 시드 PRNG, 로직/렌더 분리, 입력은 틱 기준 기록
- 서버 재검증은 30초 안에 끝나야 함 → 엔진 가볍게

## 플레이테스트에서 확인할 것
- 크론 타임존 / Node 22 vs 24 / `context.username` 안정성 / iOS 웹뷰 WebGL
