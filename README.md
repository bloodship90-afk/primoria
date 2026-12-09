# DURANGO : PRIMORIA

홈에서 오늘 모을 자원을 공유하고 부족원 현황에서 각 구성원의 12개 스킬 레벨을 비교할 수 있습니다. 한 계정에 프로필 하나를 저장하며, 닉네임 중복을 허용합니다.

## 로컬에서 실행

Node.js 24.15 이상(24.x)을 사용합니다. 아래 명령은 이 저장소의 루트에서 실행합니다.

```sh
npm ci
npm run dev:demo
```

터미널에 표시된 로컬 URL을 열어 **데모로 시작**을 누릅니다. 닉네임을 등록하면 홈에서 오늘의 자원 요청을 작성하고 스킬, 부족원 명부, 통계로 이동할 수 있습니다. 데모는 같은 브라우저의 로컬 저장소를 사용합니다.

**부족원 현황** 상단에서 스킬별 주스킬 담당자와 부족원 주무기를 확인할 수 있습니다. **내 스킬 → 주무기**에서 저장한 무기는 무기별 명단에 표시됩니다. 선택을 지우려면 **미설정**을 선택합니다.

대시보드 상단의 **공지사항**에는 현재 공지 제목이 표시됩니다. 제목을 누르면 본문이 펼쳐집니다. 운영자와 운영진은 팝업에서 제목과 내용을 입력해 공지를 관리할 수 있습니다. 제목을 비우면 내용의 첫 줄이 사용됩니다. 운영자와 운영진은 부족원 프로필 삭제와 자원 종류 관리도 할 수 있습니다. 운영자는 **관리자 → 부족원 관리**에서 운영진을 지정하거나 해제할 수 있습니다.

공지 아래 **자원 요청**을 눌러 팝업에서 종류와 희망 레벨을 선택합니다. 자원 이름을 비워 두면 종류가 대표 이름으로 표시되고, 수량을 비워 두면 **제한 없음**으로 등록됩니다. 희망 레벨은 레벨 무관, 45·50·55레벨 이상, 60레벨 중에서 고르고 기본값은 60레벨입니다. 요청자에는 로그인한 구성원의 닉네임이 자동으로 들어갑니다.

종류 목록의 **＋ 종류 추가**로 등록한 자원 종류는 다른 구성원도 선택할 수 있습니다. 로그인한 구성원은 누구나 요청을 추가하고 **납품** 버튼에서 수량을 기록할 수 있습니다. 목표 수량에 도달하면 자동으로 완료되고, 완료한 날까지 추가 납품할 수 있습니다. 한국 시간 자정에 미완료·제한 없음 요청은 납품 내역과 함께 다음 날로 넘어가고, 완료 요청은 목록에서 빠집니다. 요청을 길게 눌러 취소하면 목록과 집계에서 즉시 빠집니다.

운영자와 운영진은 **종류 수정**에서 자원 종류 이름을 바꾸거나 새 요청의 선택 목록에서 삭제할 수 있습니다. 이미 등록한 요청에는 등록 당시 이름이 표시됩니다.

**제작 요청**에서 직업을 고른 뒤 양식 상단의 종류 버튼을 선택하고 요청 내용과 수량을 입력합니다. 무기/도구 제작의 버튼 목록은 무기와 도구별로 나뉩니다. 수량은 1개에서 시작하며 비워 두어도 1개로 등록됩니다. 부족장과 해당 직업이 주스킬인 구성원은 **종류 추가** 또는 **종류 관리**에서 이름과 순서를 바꿀 수 있습니다. 새 이름은 이후 요청에 적용되며, 이미 등록한 요청에는 당시 이름이 표시됩니다. 자신의 주스킬에 해당하는 요청은 자원 요청 아래에 바로 보이고, 다른 직업이나 이전 가공·분류 전 요청은 눌러서 펼쳐볼 수 있습니다.

내 주스킬의 새 제작 요청은 화면 상단에 알림으로 표시됩니다. **작업 요청 보기**를 누르면 대시보드의 내 작업 목록으로 이동합니다. 해당 직업이 주스킬인 부족원이 **완료**를 누르면 요청이 진행 목록에서 **완료한 작업**으로 옮겨지며, 완료자의 닉네임이 기록됩니다.

**내 스킬**에서 카드 아래 `+`와 `−`를 누르면 5레벨씩 바뀝니다. 카드를 선택하면 0~60레벨을 직접 고를 수 있습니다. 변경값은 자동 저장됩니다. **전문 분야 설정**에서 주스킬 1개와 서로 다른 부스킬 1~2개를 선택할 수 있습니다. **부족원 현황**에는 부족원별 스킬 12개가 아이콘과 숫자로 표시되며 **스킬 필터**에서 스킬 종류, 역할, 최소 레벨과 만렙 여부를 조합할 수 있습니다. **부족 통계**는 전체 부족원 기준으로 집계합니다.

Firebase를 연결한 로컬 앱은 `npm run dev`로 실행합니다. `npm run build`는 운영 파일을 `dist/`에 생성하며, `npm run preview`로 그 파일을 확인할 수 있습니다. 운영 빌드에서 Firebase 설정이 빠지면 설정 안내 화면이 표시됩니다.

**불안정 섬** 탭은 **내 정보**에 저장한 개척도와 지역별 신체 저항을 사용해 도달 지수와 다음 단계에 필요한 수치를 보여 줍니다. 지수 1~6의 개척도는 부족이 제공한 기준을 적용합니다. 지역과 저항 연결, 필요 및 권장 저항은 저장된 위키의 월드 페이지를 대조했습니다. [프리모리아 위키](https://wiki.primoria-vn.com/world#index)

## 디자인 자료와 라이선스

- Pretendard Variable 1.3.9와 Oswald 웹 글꼴을 프로젝트에 포함했습니다. 배포 파일에는 SIL Open Font License 1.1 고지를 함께 넣습니다. [Pretendard 고지](public/licenses/Pretendard-OFL.txt) · [Oswald 고지](public/licenses/Oswald-OFL.txt)
- 아이콘은 이 사이트용으로 만든 SVG입니다. 로그인과 대시보드의 [개척지 풍경](src/assets/expedition-camp.jpg)은 내장 이미지 생성 도구로 제작했습니다. 프롬프트에는 높은 시점의 안개 낀 숲 계곡, 화면 오른쪽의 목재와 가죽으로 지은 개척지, 황동색 햇빛과 짙은 올리브색 그림자를 지정했습니다.
- 원작 자료의 수치와 상태 막대 배치를 참고했습니다. [Nexon의 Durango: Wild Lands 인게임 자료](https://pdf.irpocket.com/C3659/BbNL/Daer/wxti.pdf#page=6)
- [불안정 섬 풍경](src/assets/islands)은 내장 이미지 생성 도구로 제작했습니다.

<details>
<summary>불안정 섬 삽화 프롬프트</summary>

공통으로 작은 환경 카드에 넣을 3:2 가로 풍경, 화면 중앙에 들어오는 주요 지형, 절제된 색감과 세밀한 자연 표현을 지정했습니다. 글자, 인물, 로고와 UI는 제외했습니다.

- 열대는 야자수와 덩굴, 옥빛 석호가 바다로 열리는 습한 섬.
- 사막은 황토색 모래 언덕과 사암 절벽, 강한 오후 햇빛이 비치는 섬.
- 툰드라는 서리 맺힌 짙은 소나무 숲이 빽빽한 북쪽 섬 계곡. 차가운 호수와 푸른 회색 공기, 지면에는 옅은 눈.
- 설원은 눈더미와 얼음 바위, 거친 바람에 눈이 날리는 푸른 빙하 지대.
- 늪은 물 위로 뿌리가 드러난 뒤틀린 나무와 갈대, 이끼와 안개가 있는 낮은 습지.
- 화산은 검은 현무암, 연기가 오르는 분화구와 붉은 용암 줄기가 있는 섬.

</details>

<details>
<summary>개척지 풍경 생성 프롬프트</summary>

```text
Use case: stylized-concept. Create a wide landscape environment artwork for the hero of an original Korean wilderness settlement field-management interface, without any UI or graphic design. Near-photoreal cinematic environmental concept art, a small believable prehistoric pioneer woodland camp of timber and hide, a wisp of pale smoke, a dirt trail, moss, forested hills and a vast layered valley disappearing into fog. High vantage point looking across the valley. The camp and strongest detail sit toward the right half of the wide image, left third is quieter dark woodland suitable for a gradient behind interface text. A single shaft of muted brass sunlight grazes the valley at late afternoon, deep olive and charcoal shadows, smoky gray-green haze, restrained earth colors. Fine material detail, wet rock, naturally rugged silhouettes, panoramic composition, dark but readable. No people in close up, no logos, no text, no watermark, no interface, no direct reference to any game asset. Aim at 3:2 or wider landscape.
```

</details>

## Firebase와 게시 설정

1. Firebase 콘솔에서 Spark 요금제의 프로젝트를 준비합니다. **프로젝트 설정 → 일반 → 내 앱**에서 웹 앱을 등록합니다. **Authentication → 로그인 방법**에서 Google을 사용 설정하고, **Firestore Database**에서 기본 `(default)` Standard 데이터베이스를 프로덕션 모드로 만듭니다. [Firebase 콘솔](https://console.firebase.google.com) · [Firebase Google 로그인 가이드](https://firebase.google.com/docs/auth/web/google-signin?hl=ko)
2. 로컬 테스트용으로 `.env.example`을 `.env.local`로 복사한 뒤 웹 앱 구성의 `apiKey`, `authDomain`, `projectId`, `appId` 값을 넣습니다. [.env.example](.env.example)의 네 이름을 그대로 사용합니다. 이 값은 웹 앱에 공개되는 설정입니다. 인증과 Firestore 규칙이 접근을 제한합니다. 서비스 계정 키와 토큰은 저장소나 프론트엔드에 넣지 않습니다.
3. **Firestore Database → 규칙**에 [firestore.rules](firestore.rules) 내용을 게시합니다. CLI를 사용하는 경우 프로젝트 ID를 확인한 후 아래 명령을 실행합니다. 이는 운영 프로젝트의 규칙을 적용하는 작업입니다. [Firestore 규칙 배포 가이드](https://firebase.google.com/docs/firestore/security/get-started)

   ```sh
   npx firebase login
   npx firebase deploy --only firestore:rules,firestore:indexes --project YOUR_FIREBASE_PROJECT_ID
   ```

4. 운영 주소는 [illuminati-primoria.web.app](https://illuminati-primoria.web.app/)입니다. Firebase **Authentication → 설정 → 승인된 도메인**에 `illuminati-primoria.web.app`을 등록합니다. 테스트를 마친 뒤 루트 경로용 빌드를 만들어 [Firebase Hosting 설정](firebase.hosting.json)으로 게시합니다.

   ```sh
   npm run build
   npx firebase deploy --only hosting --config firebase.hosting.json --project primoria-f5a59
   ```

5. 이전 GitHub Pages 주소에는 새 주소로 보내는 안내 페이지를 게시합니다. 이 페이지를 변경했을 때 GitHub **Actions → Deploy GitHub Pages redirect → Run workflow**를 실행합니다. [이전 주소 안내 페이지](.github/pages-redirect/index.html)
6. 운영 주소를 열어 새 버전과 Google 로그인 팝업을 확인합니다.
7. 배포 URL에서 운영자 Google 계정으로 한 번 로그인합니다. Firebase **Authentication → 사용자**에서 해당 UID를 확인해 **Firestore**의 `admins/owner` 문서에 문자열 필드 `uid`로 저장합니다. 새 규칙은 이 문서에 등록된 계정에만 삭제 권한을 부여합니다. 운영자 계정을 바꿀 때는 같은 문서의 `uid`를 교체합니다. 앱의 **부족원 현황 → 현황 새로고침**을 누른 뒤 **관리자** 메뉴에서 프로필을 삭제할 수 있습니다. 프로필을 삭제한 계정은 재접속해 프로필을 다시 만들 수 있습니다.
8. 공유 전 실제 계정 두 개로 로그인한 뒤 스킬 저장과 부족원 조회를 확인합니다. 한 계정이 자원 요청을 만들고 다른 계정에서 납품을 기록해 집계, 자동 완료, 취소가 양쪽에 반영되는지 확인합니다. Google로 로그인한 구성원은 부족원 현황을 읽고 자원 요청에 참여할 수 있습니다.

## 데이터와 운영

- `members/{uid}`에 닉네임과 12개 스킬 레벨, 주·부스킬을 저장합니다. 신규 회원은 스킬 편집 시 레벨을 처음 저장합니다. 이전 진로 화면의 기록이 있는 회원 문서도 별도 이전 없이 사용할 수 있습니다.
- 자원 요청과 추가 자원 종류는 `resourceRequests`와 `resourceCategories`에 저장합니다. 제작 요청과 직업별 종류는 `craftRequests`와 `craftCategories`에 저장합니다. 홈에서는 이월 대상과 당일 처리된 요청을 실시간으로 조회합니다. 운영 사이트를 갱신하기 전에 Firestore 규칙을 배포하고 이월 조회용 색인이 준비되었는지 확인합니다. [firestore.rules](firestore.rules) [firestore.indexes.json](firestore.indexes.json)
- Spark 무료 할당량을 기준으로 합니다. 초과하면 일부 기능이 제한될 수 있습니다. [Firebase 요금 및 한도](https://firebase.google.com/pricing)
- 운영을 종료할 때는 보존이 필요한 자료를 Firestore 콘솔에서 확인해 승인된 저장소에 최소한으로 백업합니다. GitHub **Settings → Pages**에서 게시를 중지합니다. Firebase 콘솔에서 회원·관리자 문서, Authentication 사용자, 백업 보관 기한을 확인해 정리합니다. 전용 프로젝트 전체를 종료할 경우 프로젝트 설정의 삭제 절차를 진행합니다.

## 검증 명령

```sh
npm test
npm run test:rules
npx playwright install chromium
npm run test:browser
npm run build
```

`test:rules`는 Java 21 이상을 사용하며, 첫 실행 때 Firestore Emulator를 내려받습니다. 실행 전 `java -version`으로 현재 터미널에서 Java를 사용할 수 있는지 확인합니다. 예제 프로젝트 ID로 실행하며 운영 데이터를 사용하지 않습니다.

`test:browser`는 로컬 데모에서 데스크톱과 360px 모바일 화면을 확인합니다. 설치된 Chrome을 사용하려면 환경 변수 `PLAYWRIGHT_CHANNEL`을 `chrome`으로 지정할 수 있습니다. 실제 Google 로그인과 운영 Firestore 연결은 위 설정을 마친 뒤 배포 URL에서 확인합니다.
