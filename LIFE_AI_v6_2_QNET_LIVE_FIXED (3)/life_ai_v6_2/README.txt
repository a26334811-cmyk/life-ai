LIFE AI v6 — 실데이터 베타

연결 대상
1) 고용24 채용정보 API (지금은 앱 화면에서 쓰지 않아요)
   - 인증키를 받을 수 없어서 2026-12-09에 화면의 '고용24 공고 조회'를 뺐습니다. 서버 함수(work24-jobs)만 남아 있어요.
   - 인증키가 생기면 Netlify 환경변수 WORK24_AUTH_KEY를 넣고 화면을 다시 붙여야 합니다.

2) 한국산업인력공단 Q-Net 국가자격
   - 국가자격 종목목록에서 사용자가 입력한 자격명을 종목코드로 찾습니다.
   - 국가자격 시험일정 API에서 실제 원서접수/시험/합격발표 일정을 조회합니다.
   - Netlify 환경변수: DATA_GO_KR_SERVICE_KEY

3) 하루 기록 알림 (앱이 꺼져 있어도 오는 알림, 웹 푸시)
   - 서버 함수: push-subscribe(폰 저장), push-send(10분마다 도는 예약 함수, 운영 배포에서만 동작)
   - Netlify 환경변수: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (npx web-push generate-vapid-keys 로 만든 한 쌍)
   - 서버에는 알림 주소·시간·요일·문구·'오늘 썼는지'만 저장하고 기록 내용은 보내지 않습니다.

중요
- 인증키를 index.html에 직접 넣지 마세요. 친구에게 링크를 공유하면 노출됩니다.
- 반드시 Netlify 환경변수에 넣습니다.
- 고용24 OPEN API는 기업회원 전용이며 신청/심사 후 인증키가 발급됩니다.
- 공공데이터포털 Q-Net 시험일정은 활용신청 후 인증키가 필요합니다.
- 공식 데이터라도 변경될 수 있으므로 LIFE AI 화면에서 원문 확인 안내를 유지해야 합니다.

Netlify 배포
1. 이 폴더 전체를 Git 저장소 또는 Netlify 배포 대상으로 사용
2. Netlify > Site configuration > Environment variables
3. DATA_GO_KR_SERVICE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY 등록 (VAPID 키는 `npx web-push generate-vapid-keys`로 만든 한 쌍. 고용24 키는 지금 필요 없어요)
4. 새 Deploy 실행
5. 자격증 화면 → '시험일정 확인'
6. 하루 기록 화면 → 알림을 켜서 폰에서 확인

배포 순서 (깃허브 연결 배포)
1) 루트에서 고치고 테스트: `node --test tests/*.test.js`
2) `node scripts/sync-nested.js`로 중첩 폴더에 반영 (운영은 이 폴더를 배포)
3) 커밋 → main에 합치기 → Netlify가 자동 배포
- 서버 함수에서 쓰는 부품(web-push, @netlify/blobs)은 `npm ci`로 설치됩니다.

실제 배포되는 폴더 (꼭 읽어 주세요)
- 운영 사이트는 중첩 폴더 "LIFE_AI_v6_2_QNET_LIVE_FIXED (3)/life_ai_v6_2"를 배포합니다. 이 폴더는 지우면 안 됩니다.
- 앱 파일은 항상 루트(이 폴더 바로 아래)에서 고칩니다. 고친 뒤 `node scripts/sync-nested.js`를 실행해야 중첩 폴더에 반영되어 배포에 나갑니다.
- 중첩 폴더 안 파일은 자동으로 만들어지는 사본이라 직접 고치지 않습니다. 직접 고치면 다음 동기화 때 사라집니다.

주의: Netlify Drop의 단순 정적 폴더 업로드 방식에서는 Functions 배포가 제한될 수 있습니다.
가장 안정적인 방식은 GitHub 저장소와 Netlify를 연결하여 배포하는 것입니다.

v6.1 Q-Net 수정사항
- 공공데이터포털 화면의 URL 인코딩된 일반 인증키를 환경변수에 그대로 넣어도 되도록 1회 디코딩 처리
- 국가자격 종목 목록 공식 응답 태그(jmcd, jmfldnm, qualgbcd, qualgbnm) 반영
- 국가자격 종목 목록 API 활용신청이 별도로 필요함
- Q-Net 시험일정 공식 HTTPS 요청주소 사용
- API 오류 메시지 표시 개선

필수 활용신청 2개
1. 한국산업인력공단_국가자격 시험일정 조회 서비스
2. 한국산업인력공단_국가자격 종목 목록 정보


v6.2 핵심 수정
- Q-Net 시험일정 JSON 응답에서 body.items를 직접 배열로 읽도록 수정
- 과거/다른 형식의 body.items.item 구조도 호환
- totalCount 진단값 추가
- 인증키/종목코드 변환은 v6.1 방식 유지

정상 테스트 예:
https://<내사이트>.netlify.app/.netlify/functions/qnet-schedule?name=전기기사&year=2026

정상 시 qualification.name = 전기기사, totalCount > 0, items 안에 2026년 회차별 일정이 표시됩니다.

v7 공고 링크 자동 채우기 (link-preview)
- 공고 저장 화면에서 링크를 넣고 "링크에서 정보 가져오기"를 누르면 netlify/functions/link-preview.js가 그 한 페이지의
  공개 정보(제목, 회사·마감일·지역은 페이지가 구조화 데이터로 제공할 때만)를 읽어 빈 칸만 채웁니다. 키는 필요 없습니다.
- 구조화 데이터에 회사명이 없으면 페이지 작성자(author) 정보로 회사명을 추정해 채우고, 추정한 값은 화면에 표시해 알려줍니다.
  (공고 제목에 같은 이름이 들어 있을 때만 쓰며, 사람인 같은 구직 사이트 이름은 제외합니다.)
- 안전 장치: http/https 기본 포트만, localhost·내부망 주소 차단(이동 경로마다 재검사), 최대 3번 이동, 7초, 앞 1.5MB만 읽음.
  페이지 원문은 돌려주지 않고 요약만 돌려줍니다. 막힌 사이트는 직접 입력하면 됩니다.
- 공고 글을 복사해 붙여넣으면 "마감 / ~ / 까지" 같은 단서가 있는 날짜만 마감일로 제안합니다. 단서가 없으면 비워 둡니다.
- 폰에서 공유: manifest.json의 share_target 덕분에 설치한 앱(안드로이드 크롬)이 공유 목록에 나타나고,
  공고 링크를 공유하면 공고 저장 화면이 열리고 링크가 채워집니다. 정보는 자동으로 읽지 않아요.
  '링크에서 정보 가져오기'를 눌러야 회사명·마감일을 찾아 옵니다.
  (아이폰 사파리는 이 기능을 지원하지 않습니다.)
