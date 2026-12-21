# CLAUDE.md — life-ai 작업 안내

이 파일은 Claude Code가 이 저장소에서 일할 때 지키는 규칙이에요. 사람이 읽어도 같은 내용이에요.
자세한 배포·인증키 설명은 `README.txt`, 폴더 요약은 `README.md`에 있어요.

## 이 앱은
일정·습관·집중 타이머·하루 기록(일기)·취업 공고·자격증 시험일정을 한곳에서 관리하는 개인용 웹앱(PWA)이에요.
빌드 단계가 없는 정적 사이트 + Netlify 서버 함수 구조예요. 사용자 기록은 **폰 브라우저의 localStorage에만** 있어요(서버 동기화 없음).

## 폴더 구조
| 경로 | 내용 |
|---|---|
| `index.html` | 화면과 동작 전체(약 4,500줄, 인라인 `<script>`). 상태 객체 `state`, 저장·복원·백업, 모든 화면 |
| `logic.js` | DOM 없는 계산 함수(`window.LifeLogic` / Node `require`). 날짜·반복 일정·습관 연속·목표 진행률·백업 검사·데이터 정리 |
| `sw.js`, `manifest.json`, `icons/`, `404.html` | 설치형 앱(PWA)·오프라인 |
| `netlify/functions/` | 서버 함수: `qnet-schedule`(Q-Net 시험일정), `link-preview`(공고 링크 읽기), `push-subscribe`·`push-send`(하루 기록 알림). 공용 코드는 `lib/` |
| `netlify.toml` | 배포 설정, 보안 헤더, 공개하면 안 되는 파일 숨김 규칙 |
| `scripts/sync-nested.js` | 루트 → 중첩 배포 폴더 복사 + 버전 지문(`LOGIC_VERSION`, `sw.js`의 `BUILD`) 갱신 |
| `LIFE_AI_v6_2_QNET_LIVE_FIXED (3)/life_ai_v6_2/` | **실제 배포되는 사본.** 자동 생성, 직접 수정 금지, 폴더 삭제 금지 |
| `tests/` | Node 내장 테스트(`node:test`). `tests/helpers/app-harness.js`가 `index.html`을 가짜 브라우저에서 실제로 실행 |
| `.claude/` | Claude Code 설정과 Stop 훅(`hooks/stop-run-tests.js`) |

## 명령
- `npm ci` — 부품 설치(처음 한 번, 서버 함수 시험에 필요)
- `npm test` — 전체 테스트(약 3초)
- `npm run sync` — 루트 변경을 중첩 배포 폴더에 반영하고 버전 지문 갱신 / `npm run sync:check` — 맞는지 확인만
- Node 22 이상(Netlify와 CI가 22 사용)

## 작업 순서 (항상)
1. 새 브랜치에서 작업해요. `main`에 바로 커밋하지 않아요.
2. **루트 파일만** 고쳐요(`index.html`, `logic.js`, `sw.js`, `netlify/functions/…`).
3. `logic.js`·`index.html`·`sw.js`·`404.html`·`manifest.json`·`netlify.toml`·`netlify/functions/`·`icons/`·`package*.json`·`README.txt`를 고쳤으면 `npm run sync`를 실행해요. 안 하면 지문이 어긋나 테스트가 실패하고, 배포에 반영되지 않아요.
4. `npm test`가 모두 통과해야 끝이에요. 실패하면 원인을 찾아 코드를 고치고 다시 돌려요.
5. 동작을 바꾸거나 버그를 고쳤으면 그걸 확인하는 테스트를 함께 추가해요.

작업을 끝내려 하면 Stop 훅이 자동으로 `npm test`와 `sync:check`를 돌려요. 실패하면 멈출 수 없고 실패 내용이 전달되니, 고친 뒤 다시 검증하세요. 3번 연속 실패하면 훅이 놓아 주지만, 그때는 **완료라고 보고하지 말고** 무엇이 실패하는지 사용자에게 알려요.

## 사용자 데이터 보호 규칙 (가장 중요)
사용자 기록은 폰에만 있어서, 한 번 잃으면 되찾을 수 없어요.
- 저장 키 이름을 바꾸지 않아요: `lifeAIPrototypeV5`와 그 파생 키(`.damaged`, `.beforeRestore`, `.beforeRestore.older`), `lifeAIStashedDraft`, `lifeAIPushSent`. 이름에 "Prototype"이 있어도 그대로 둬요. 바꾸면 기존 기록이 전부 안 보여요.
- 저장 형식을 바꿀 때는 `logic.js`의 `STATE_SCHEMA_VERSION`을 올리고 `migrateState`에 옛 형식 → 새 형식 변환을 추가해요. 버전은 절대 낮추지 않아요.
- `sanitizeState`는 **고장 난 칸만 고치거나 빼고 기록 자체는 남기는** 방식이에요. 모르는 칸(새 버전이 만든 칸)도 보존해요. 이 원칙을 바꾸지 않아요.
- 백업 파일 형식(`format: 'life-ai-backup'`, `BACKUP_VERSION`)은 옛 백업도 계속 복원되게 유지해요. 백업 → 복원으로 기록이 하나도 줄면 안 돼요(`tests/core-invariants.test.js`가 확인).
- 복원 전 보관본(두 세대), 저장 실패 시 되돌리기, 손상 원본 보관 같은 안전장치를 없애지 않아요.
- 기록을 지우는 기능·코드, 저장 키, 테스트를 **삭제해야 할 때는 먼저 사용자에게 물어봐요.**

## 지키는 규칙
- 기존 디자인(색, 크기, 배치, 문구 말투)과 기능을 유지해요. 요청받지 않은 화면 변경은 하지 않아요.
- 테스트를 지우거나 `skip`으로 바꿔서 통과시키지 않아요. 기대값을 바꿔야 한다면 이유를 설명하고 사용자 확인을 받아요.
- 기존 설정 파일(`netlify.toml`, `.claude/settings.json`, `package.json`, CI)은 덮어쓰지 말고 필요한 부분만 추가해요.
- `index.html`에서 `LifeLogic.<이름>`을 새로 쓰면 `logic-guard`의 `need` 목록에도 넣어요(테스트가 확인).
- 화면 문구는 쉬운 한국어로 써요. "프로토타입", "구조 보기" 같은 말은 쓰지 않아요(테스트가 확인).
- 작은 버튼도 누르는 영역 44px 이상, 글자 대비를 지켜요(접근성 테스트).
- 루트에 새 파일·폴더를 만들면 사이트에 그대로 공개돼요(`publish = "."`). 앱 화면이 아닌 파일이면 `netlify.toml`에 숨김 규칙(404, `force = true`)을 추가하고 `tests/deploy-config.test.js`에 넣어요.

## 보안
- 이 저장소는 **공개**예요. 인증키·개인 자료를 코드나 커밋에 넣지 않아요. 키는 Netlify 환경변수에만: `DATA_GO_KR_SERVICE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`(선택). `.env`는 `.gitignore`로 막혀 있어요.
- 서버 함수는 같은 출처 요청만 받아요(`lib/own-site.js`). 이 검사를 약하게 만들지 않아요.
- 하루 기록 내용은 서버로 보내지 않아요(알림 설정만 저장).

## 배포
- `main`에 합치면 Netlify가 자동 배포해요. push, PR 병합, 배포는 **사용자 승인 후에만** 해요.
- 운영 사이트는 중첩 폴더를 배포해요. 그래서 `npm run sync` 없이 합치면 고친 내용이 나가지 않아요.
- 고용24(Work24) 연동은 인증키를 받을 수 없어 뺐어요. 되살리지 않아요.
