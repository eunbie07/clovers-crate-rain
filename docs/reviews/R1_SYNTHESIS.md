# Round 1 비판 검토 — 종합 및 재검증 (2026-12-05 22:00 KST)

리뷰어 (서로 다른 모델/관점):
| 파일 | 모델 | 관점 |
|---|---|---|
| r1-codex-judge.md | GPT (gpt-6-sol, Codex) | Reddit 심사위원 — 4개 기준 채점 |
| r1-gemini-gamedesign.md | Gemini 4 Neon High | 모바일 캐주얼 퍼즐 게임 디자이너 |
| (세션 기록) | Claude Opus (architect) | 실현 가능성 / 엔지니어링 |
| r1-claude-devils-advocate.md | Claude Sonnet (critic) | Devil's advocate |

## 판정 요약
- GPT 심사위원: **GO WITH CHANGES** (가상 9/20)
- Gemini: 규칙 전면 개편 필요 (뿌요식 → 1×1 드롭 + 3매치)
- Opus: 범위 과다 + 유령 재생 설계 결함, WATCH
- Sonnet: 방향은 치명적이지 않으나 현 계획은 명예상권

## 지적별 재검증 결과
| # | 지적 | 출처 | 재검증 | 결론 |
|---|---|---|---|---|
| 1 | 유령 = 입력 로그 재생이면 왕좌 승계 시 이전 챔피언 공격까지 재귀 재생 필요 | Opus, GPT | 논리 확인: 챔피언 런은 이전 유령의 방해를 받은 상태라 입력만으로 재현 불가 | ✅ 수용 → 유령은 이벤트 타임라인 저장 |
| 2 | 컷 라인이 거꾸로 (차별점이 먼저 잘림) | Opus, GPT, Sonnet | PLAN v0 §7 컷 순서 확인: 유령 재생이 마지막 직전에 잘리고 남는 건 일반 퍼즐 | ✅ 수용 → 컷 순서 반전 |
| 3 | 데모 링크 1개 vs 데일리 포스트 스케줄러 충돌 | Opus | 규정: "link to a post running your game", 심사 ~12/16 | ✅ 수용 → 상시 포스트 + 날짜 시드 |
| 4 | 서버 재검증은 해커톤 대비 가치 낮음 | Opus | 타임스탬프는 클라가 보냄 → 재시뮬로도 봇/조작 방지 불가. 트래픽도 적음 | ✅ 수용 (stretch로 강등). 엔진은 순수 함수 유지 |
| 5 | 뿌요식(빈 보드, 2칸, 4개 연결)은 초보가 60초 내 연쇄 거의 불가 | Gemini | 장르 특성상 타당. 사용자가 원한 건 애니팡식 즉각 연쇄 | ✅ 수용 → 1×1 드롭 + 3매치 + 사전 배치 보드 |
| 6 | 애니팡 손맛은 시간 콤보(빠른 연타)에서도 나옴 | Gemini | 사용자 발언 "연쇄로 터지면 더 콤보"와 일치 | ✅ 수용 → Speed Combo 추가 |
| 7 | 유령 미니 보드는 폰에서 너무 작음 | Gemini, GPT | 5×8 메인 보드만으로 360px 폭 사용. 미니 보드는 12~16px 칸 | ✅ 수용 → 줄다리기 바 + 공격 경고 |
| 8 | 유령이 일방적으로만 때리는 샌드백 구조 + 고수 유령 스노우볼 | Gemini | 비동기 특성상 사실. | ✅ 수용 → 패링 보상, 공격 상한/쿨다운, 하우스 고스트 → 왕좌전 2단계 |
| 9 | 연습 모드 무제한이 3회 제한을 무력화 | Gemini, GPT | 타당 | ✅ 수용 → 연습 모드 삭제 |
| 10 | 데일리 콘텐츠가 시드뿐 | GPT, Sonnet | 타당 | ✅ 수용 → 오늘의 변주(Daily Twist) |
| 11 | Reddit-y 약함 (리더보드의 외형) | GPT, Sonnet | 타당 | ✅ 수용 → Throne Log 노출, 고정 댓글 스레드 |
| 12 | 일정표 요일 오류 (12/5는 토요일) | GPT | `date` 확인: 12/5 토, 12/8 화, 12/9 수 | ✅ 수정 |
| 13 | 비동기 유령 레이스는 이미 수상 전례 (Delta-V Racing) | Sonnet | phaser.io 기사 원문 확인: "race recordings of other players", 명예상 $1,000 | ✅ 사실. 차별점은 "공격↔패링 상호작용"으로 좁혀짐 |
| 14 | 이번 대회는 첫 회차라 과거 수상작 없음 | Sonnet | **틀림**: 2026 1~2월 "Reddit Daily Games Hackathon"(GameMaker 공동) 존재, 수상작 14개 공개 | ❌ 기각 |
| 15 | 순수 점수 퍼즐은 대상 못 받음 (공유세계 계열 편중) | Sonnet | **부분적으로 틀림**: 위 Daily Games 대회 명예상 다수가 순수 퍼즐(Spectrum 6, Totalled, Quipit, XO Math). 대상 BridgeDit = 익숙한 장르(Poly Bridge) + **유저 제작 레벨** + 고퀄 | ⚠️ 수정 수용: 퍼즐도 입상 가능. 단 대상권은 UGC/커뮤니티 + 폴리시 |
| 16 | 대안: 손수 설계한 하루 1퍼즐 (경쟁 제거) | Sonnet | 사용자의 핵심 선호(경쟁) 상실 | ❌ 기각. 단 "설계된 시작 보드" 아이디어는 #5에 흡수 |
| 17 | Phaser는 과함 → Canvas/DOM | Opus | 템플릿이 Devvit 배선을 제공, 트윈/파티클/사운드가 손맛 연출에 유리 | ❌ 기각 (Phaser 템플릿 유지) |

## 과거 수상작에서 얻은 패턴 (Reddit Daily Games Hackathon, 2026 1~2월)
출처: https://redditdailygames2026.devpost.com/project-gallery
- **Best Daily Game: BridgeDit!** — Poly Bridge 계열 다리 건설 퍼즐 + 유저 레벨 제작 + 비용/시간 경쟁 + 3D 고퀄
- Best Mobile Game Play: SerpenTiles (헥스 타일 배치 점수 퍼즐, 4개 모드)
- Best Use of User Contributions: krawlings (가상 펫 + 레벨 에디터)
- 명예상: Iso Chess, Totalled(LinkedIn Zip에서 영감, 20초 안에 끝나는 수학 퍼즐), Just Golf It, Spectrum 6(Kami 영감), ModDesk 98, XO Math Puzzles, Just Meme It, Monster Dating, Fully Packed, Quipit
- **교훈**: ① 익숙한 장르 변주는 감점이 아님 — 완성도와 고유한 비틀기가 관건 ② 짧고 만족스러운 세션 ③ 유저 생성 콘텐츠(UGC)가 상위권 공통점 → 우리 게임은 "내 런이 다음 사람의 보스가 된다"를 UGC로 프레이밍
