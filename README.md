# life-ai

일정·습관·집중·하루 기록·취업·자격증을 한곳에서 관리하는 개인용 웹앱입니다. (배포·인증키 설명은 `README.txt`)

## 폴더 구조
- `index.html` — 앱 화면과 동작(한 파일). `logic.js` — 계산 함수. `sw.js`·`manifest.json`·`icons/` — 설치형 앱(PWA).
- `netlify/functions/` — 서버 함수(Q-Net 시험일정 조회 `qnet-schedule`, 공고 링크 읽기 `link-preview`, 하루 기록 알림 `push-subscribe`·`push-send`). 고용24 조회는 화면과 함께 뺐어요. `netlify.toml` — 배포 설정.
- `tests/` — 시험. `tests/helpers/app-harness.js`가 `index.html`을 가짜 화면에서 실제로 돌립니다.
- `scripts/` — `sync-nested.js`(중첩 폴더 맞추기), `make-icons.js`(아이콘 만들기).

## 자주 쓰는 명령
- `npm test` — 전체 시험 (먼저 `npm ci`로 부품 설치)
- `npm run sync` — 중첩 폴더를 루트에 맞춤 / `npm run sync:check` — 맞는지 확인만
- `npm run icons` — 아이콘 다시 만들기

## 꼭 지킬 규칙
- 실제 배포되는 곳은 중첩 폴더 `LIFE_AI_v6_2_QNET_LIVE_FIXED (3)/life_ai_v6_2` 입니다. 그 안은 자동으로 만들어지는 사본이라 **직접 고치지 않습니다.** 루트 파일을 고친 뒤 `npm run sync`를 실행하세요. 직접 고치면 다음 동기화 때 사라집니다.
- 환경변수는 이름만 적습니다(값은 Netlify에만): `DATA_GO_KR_SERVICE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`(선택). 고용24 키(`WORK24_AUTH_KEY`)는 지금 필요 없어요.
