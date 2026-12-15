# 코인 먹기 대작전 — 클라우드 배포판 ☁️🪙

v4 게임을 **인터넷에 공개**할 수 있게 고친 버전이에요.
배포하면 `https://coin-game-xxxx.onrender.com` 같은 주소가 생기고, 친구가 어디서든 접속할 수 있어요.

---

## 0. 배포 전에 알아둘 용어
| 용어 | 뜻 |
|---|---|
| **배포 (Deploy)** | 내 코드를 클라우드 서버에 올려서 실행하는 것 |
| **Git / GitHub** | 코드를 저장하고 버전을 관리하는 도구 / 그 코드를 인터넷에 보관하는 사이트. 클라우드는 GitHub에서 코드를 가져가요 |
| **저장소 (Repository)** | 프로젝트 하나를 담는 GitHub 폴더 |
| **환경변수** | 코드 밖에서 넣어주는 설정값. 클라우드가 `PORT`를 이걸로 알려줘요 |
| **HTTPS / WSS** | 암호화된 HTTP / 암호화된 WebSocket. 클라우드가 자동으로 붙여줘요 |

## 1. 로컬 버전에서 바뀐 점
| 파일 | 바뀐 점 | 이유 |
|---|---|---|
| `server.js` | `process.env.PORT` 사용 | 포트 번호는 클라우드가 정해줘요 |
| `server.js` | `listen(PORT, "0.0.0.0")` | 바깥 인터넷에서 오는 요청도 받아야 해요 |
| `server.js` | `/healthz` 주소 추가 | 클라우드가 서버 상태를 확인하는 용도예요 |
| `server.js` | 이상한 주소 방어, 최대 20명 제한 | 인터넷에는 이상한 요청도 들어와요 |
| `package.json` | **새 파일** | "이건 Node.js 프로젝트고, `npm start`로 실행해"라고 알려줘요 |
| `.node-version` | **새 파일** | Node.js 22 버전을 쓰라고 알려줘요 |
| `.gitignore` | **새 파일** | GitHub에 올리면 안 되는 파일(비밀번호 등) 목록이에요 |

> 내 컴퓨터에서는 여전히 `start-server.bat`로 실행할 수 있어요. 배포 전에 한 번 돌려 보세요.

---

## 2. GitHub에 코드 올리기
1. https://github.com 에서 회원가입해요.
2. 오른쪽 위 **+** → **New repository**를 눌러요.
   - Repository name: `coin-game`
   - **Public**을 선택하고 **Create repository**를 눌러요.
3. 새 저장소 화면에서 **uploading an existing file** 링크를 눌러요.
4. 압축을 푼 `coin-game` 폴더 **안의 내용물 전부**(`public` 폴더, `server.js`, `package.json` 등)를 끌어다 놓아요.
   ⚠️ `coin-game` 폴더 자체가 아니라 **안의 파일들**을 놓아야 해요. 그래야 `package.json`이 저장소의 맨 위에 와요.
5. 아래쪽 **Commit changes**를 누르면 업로드가 끝나요.

## 3. Render에서 서버 만들기
1. https://render.com 에서 **GitHub 계정으로 가입**해요.
2. 대시보드에서 **New +** → **Web Service**를 눌러요.
3. GitHub 저장소 목록에서 `coin-game`을 골라요. 목록에 안 보이면 **Configure GitHub**에서 접근을 허용해 주세요.
4. 설정을 이렇게 넣어요 (화면의 글자는 조금 다를 수 있어요).
   | 항목 | 값 |
   |---|---|
   | Name | `coin-game` (주소에 들어가요) |
   | Region | **Singapore** (한국과 가장 가까워요) |
   | Branch | `main` |
   | Language / Runtime | **Node** |
   | Build Command | `npm install` |
   | Start Command | `npm start` |
   | Instance Type | **Free** |
5. (선택) Advanced에서 **Health Check Path**에 `/healthz`를 넣어요.
6. **Deploy Web Service**를 눌러요.

## 4. 배포 확인하기
- 로그 화면에 `코인 게임 서버가 켜졌어요!`가 보이고 **Live** 표시가 뜨면 성공이에요. 보통 1~3분 걸려요.
- 화면 위쪽의 `https://coin-game-xxxx.onrender.com` 주소로 접속해 보세요.
- 그 주소를 친구에게 보내면 같이 플레이할 수 있어요! (지금은 **키보드가 있는 PC**에서만 조작할 수 있어요)

## 5. 코드를 고쳤을 때 (재배포)
GitHub 저장소에서 파일을 고치거나 다시 업로드하면 Render가 **자동으로 다시 배포**해요.
예를 들어 GitHub에서 `server.js` → 연필 아이콘 → `ROUND_SECONDS`를 `30`으로 바꾸고 Commit하면, 몇 분 뒤 게임에 반영돼요.

---

## 6. 무료 요금제에서 꼭 알아둘 점
- **15분 동안 아무도 접속하지 않으면 서버가 잠들어요.** 다음 사람이 접속하면 1분 정도 로딩 화면이 뜨면서 서버가 깨어나요. 게임 중에는 메시지가 계속 오가니까 잠들지 않아요.
- **서버의 파일은 다시 시작할 때마다 지워져요.** 그래서 v2처럼 SQLite 파일로 저장하면 기록이 사라져요. 기록을 계속 남기려면 따로 운영되는 **데이터베이스 서비스**가 필요해요. 진짜 서비스에서 서버와 DB를 분리하는 이유예요.
- 무료로 시작했다면 카드를 등록하거나 유료로 바꾸지 않는 한 요금이 나가지 않아요. 요금제는 바뀔 수 있으니 Render의 Pricing 페이지를 확인해 주세요.

## 7. 보안 기본 규칙
- 비밀번호, API 키 같은 비밀 값은 **절대 GitHub에 올리지 마세요.** Public 저장소는 전 세계 누구나 볼 수 있어요. 비밀 값은 Render의 **Environment** 메뉴에 환경변수로 넣어요.
- 서버가 이상하면 Render의 **Logs** 메뉴를 보세요. 내 컴퓨터의 검은 창에 나오던 기록이 거기에 나와요.
