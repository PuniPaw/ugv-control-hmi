# 실행·시험 안내

UGVC를 로컬 PC에서 빌드하고 띄워 보는 방법, 시험과 검사 도구를 돌리는 방법이다. 프로젝트 소개는 [README](../README.md)에 있다.

Ubuntu 24.04(WSL 포함) 기준이다. 모든 명령은 따로 적지 않으면 저장소 루트에서 실행한다.

## 1. 준비 (처음 한 번)

| 도구 | 버전 | 용도 |
|---|---|---|
| CMake, Ninja, C++17 컴파일러 | CMake 3.20+, GCC 9+ / Clang 10+ / MSVC 2019+ | GW 빌드 |
| Boost 헤더 | 1.83+ | GW (Asio·Beast) |
| libpq 헤더 (`libpq-dev`) | PostgreSQL 12+ | GW 빌드 (DB 로그 저장) |
| Git | | GW 빌드 때 nlohmann/json·GoogleTest를 FetchContent로 받음 |
| PostgreSQL 서버 | 12+ (선택) | DB 로그 저장, DB 통합 시험. 없으면 그 시험만 skip |
| Python + `websockets` | 3.10+, websockets 13+ | SIM, DET, 시험 |
| Node.js | **22.12+** (nvm 권장) | HMI (vite, vitest), 시연 점검 |

```bash
sudo apt-get install -y build-essential cmake ninja-build git libboost-dev libpq-dev python3 python3-venv python3-pip
```

```bash
python3 -m pip install websockets pytest
```

DB 로그 저장을 쓰거나 DB 통합 시험을 돌리려면 PostgreSQL도 설치한다(선택):

```bash
sudo apt-get install -y postgresql postgresql-client
```

Node는 apt 패키지(Ubuntu 24.04는 v18)가 아니라 nvm으로 설치한다. apt의 Node는 HMI 도구가 요구하는 버전보다 낮고, apt의 npm은 전역 설치(`npm install -g`)에 sudo가 필요하다.

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
```

터미널을 새로 연 뒤:

```bash
nvm install 22 && nvm alias default 22
```

```bash
node -v && which node npm      # v22.x, 경로가 ~/.nvm/... 이어야 한다
```

## 2. 빌드 (처음 한 번, 코드가 바뀌면 다시)

여기서는 아무것도 띄우지 않는다. GW를 컴파일하고 HMI 의존성 패키지를 설치만 한다.

```bash
cmake -S gateway -B gateway/build -G Ninja && cmake --build gateway/build
```

```bash
cd hmi && npm install
```

## 3. 실행 (GW + SIM + DET + HMI)

터미널 네 개를 저장소 루트에서 열고 이 순서로 띄운다. SIM은 GW의 HEARTBEAT를 3초 넘게 받지 못하면 정지(Failsafe)하므로 **GW를 먼저** 띄운다.

```bash
gateway/build/ugvc_gateway                              # 터미널 1: GW
```

```bash
cd sim && PYTHONPATH=../python:. python3 -m ugvc_sim       # 터미널 2: SIM
```

```bash
cd detector && PYTHONPATH=../python:. python3 -m ugvc_det  # 터미널 3: DET
```

```bash
cd hmi && npm run dev                                   # 터미널 4: HMI
```

브라우저에서 http://127.0.0.1:5173 을 연다. HMI는 GW·DET가 늦게 떠도 스스로 다시 접속하므로 HMI 순서는 엄격하지 않지만, GW → SIM 순서는 지켜야 한다. SIM은 시작 위치에 STANDBY로 서 있다가, 명령 패널에서 경로점 이동(WAYPOINT)을 보내면 주행한다.

DET는 결정적 스텁 탐지기로 `testdata/video/stub/`의 JPEG 50장을 10Hz로 순환 재생한다(ADR-004). 5초 주기로 사람 1명, 객체 3개(VEHICLE·ARMORED_VEHICLE, 그리고 표에 없는 클래스를 UNKNOWN으로 보내는 것), 탐지 없음이 번갈아 나온다.

### 3.1 화면에서 확인할 것

| 해 볼 것 | 보이는 것 |
|---|---|
| 그대로 둔다 | 지도에 차량 마커·진행 방향, 상태 패널에 차량·탐지 노드 링크 CONNECTED, 유실률, 모드, 배터리, 속도, 위치 |
| 명령 패널에서 경로점 이동 | 버튼은 확인 창만 연다. "보내기"를 눌러야 송신되고 결과(수락·거절)가 표시된다. 차량이 그쪽으로 선회하고 지도에 남은 경로점 번호와 궤적이 그려진다 |
| 영상 패널을 본다 | 영상 위에 탐지 박스와 클래스·신뢰도. 표적이 1초 넘게 사라졌다 다시 나타나면 "신규 표적 탐지" 경고(ADVISORY) |
| SIM 중지 (터미널 2에서 Ctrl+C) | 1초 뒤 차량 링크 LOST와 WARNING 경고, 차량 값이 "이전 값"으로 흐려지고 명령 버튼이 사유와 함께 막힌다 |
| DET 중지 (터미널 3에서 Ctrl+C) | 탐지 노드 링크 LOST와 CAUTION 경고, 영상 연결 끊김, 마지막 프레임은 흐리게 남는다 |
| GW 중지 후 다시 실행 | "GW 연결 끊김 · N초 후 재접속" 뒤 자동 재접속 |
| GW만 중지하고 SIM은 둔다 | 3초 뒤 SIM이 STOPPED (터미널 2에 `failsafe` 줄). GW를 다시 띄워도 명령을 보내기 전까지 정지 상태 유지 |

지도 타일은 기본이 격자 배경이고 `VITE_TILE_URL`로 지정한다([hmi/README](../hmi/README.md)).

### 3.2 DB 로그 저장 (선택)

GW에 `--db <libpq 접속 문자열>`을 주면 TELEMETRY·DETECTION·이벤트(링크 전이, 명령)를 PostgreSQL에 저장한다. 빈 DB를 하나 만들어 두면 GW가 접속하면서 테이블을 만든다(스키마는 SDD 5.1).

```bash
sudo -u postgres createuser -s "$USER" && createdb ugvc   # 처음 한 번
```

```bash
gateway/build/ugvc_gateway --db "dbname=ugvc"           # 터미널 1: GW (DB 저장 켬)
```

- `--db`가 없으면 저장하지 않고 그대로 중계한다. DB가 꺼져 있거나 멈춰도 GW는 중계를 계속하고, 버린 기록 수를 stderr에 `db log dropped ...`로 남기며 다시 접속을 시도한다.
- 접속 사용자에게 테이블 생성 권한이 필요하다(GW가 접속할 때마다 `CREATE TABLE IF NOT EXISTS`를 실행). PostgreSQL 15부터는 DB 소유자로 접속하거나 `GRANT CREATE ON SCHEMA public`을 준다.
- 비밀번호는 명령줄에 넣지 말고 `~/.pgpass`나 `PGPASSWORD`로 준다(명령줄은 `ps`로 보인다).
- 저장된 내용 보기: `psql ugvc -c "SELECT kind, source, detail FROM event ORDER BY id DESC LIMIT 10"`

### 3.3 출력과 옵션

GW는 IF-03 메시지를 WebSocket `ws://127.0.0.1:8080/ws`(HMI용)와 stdout(한 줄에 JSON 하나)에 똑같이 보낸다: 유효 TELEMETRY·DETECTION·ROUTE는 받는 즉시, 송신원별 `stats`·`link_status`는 1Hz와 상태 전이 시. HMI가 접속하면 현재 `stats`·`link_status`를 먼저 보낸다. HEARTBEAT는 1Hz로 UDP 15010에 보낸다. DET는 영상(IF-04)을 `ws://127.0.0.1:8081/video`에서 HMI에 직접 보낸다(ADR-001).

다른 PC의 HMI가 접속하게 하려면 GW에 `--ws-host 0.0.0.0`, DET에 `--video-host 0.0.0.0`을 준다. 포트를 바꾸려면 GW `--ws-port <port>`, DET `--video-port <port>`를 주고 HMI의 `VITE_GW_URL`·`VITE_VIDEO_URL`을 맞춘다. 화면 없이 IF-03만 보려면:

```bash
python3 -m websockets ws://127.0.0.1:8080/ws
```

구성요소별 옵션은 [sim/README](../sim/README.md), [detector/README](../detector/README.md), [hmi/README](../hmi/README.md)에 있다.

### 3.4 문제 해결

| 증상 | 원인과 조치 |
|---|---|
| `Cannot find module 'playwright'` | playwright 미설치. 5장의 설치를 하고 `NODE_PATH=$(npm root -g)`를 붙여 실행 |
| `npm install -g`가 `EACCES ... /usr/local/lib/node_modules` | apt의 npm을 쓰고 있다. nvm의 Node로 바꾼다. `sudo npm install -g`는 쓰지 않는다 |
| `EBADENGINE ... current: { node: 'v18...' }` | apt의 Node v18이 잡혔다. `which -a node npm`으로 확인 |
| 어떤 터미널은 v22, 어떤 터미널은 v18 | nvm 설치 전에 연 터미널이라 nvm이 로드되지 않았다. `source ~/.bashrc && hash -r` 또는 새 터미널. nvm은 설치한 폴더와 관계없이 `~/.nvm`에 하나만 있다 |
| Node를 바꾼 뒤 `npm run dev`·`npm test`가 이상하다 | `hmi/`에서 `rm -rf node_modules && npm install` |
| 차량 링크 LOST | SIM이 꺼졌거나 다른 포트로 보내고 있다. 터미널 2가 살아 있는지 본다 |
| 차량 링크는 CONNECTED인데 STOPPED로 멈춰 있다 | Failsafe로 정지했다(GW보다 SIM을 먼저 띄웠거나 GW가 잠시 꺼졌음). 터미널 2에 `failsafe` 줄이 있다. 명령 패널에서 경로점 이동이나 복귀를 보내면 다시 주행한다 |
| 영상 패널이 "영상 연결 끊김"·"영상 수신 없음" | DET가 꺼졌거나 IF-04 주소가 다르다. 터미널 3의 `IF-04 ws://...` 배너와 HMI의 `VITE_VIDEO_URL`을 맞춘다 |
| DET가 `ModuleNotFoundError: websockets` | `python3 -m pip install websockets` |

## 4. 시험

기준 시험(CLAUDE.md 병합 기준)은 아래 전부다. Python 시험은 설치 없이 저장소 안에서 바로 실행된다(각 `pyproject.toml`의 `pythonpath` 설정).

| 대상 | 명령 | 비고 |
|---|---|---|
| GW 단위 시험 | `ctest --test-dir gateway/build --output-on-failure` | GoogleTest, 가짜 시계 |
| HMI 단위 시험 | `cd hmi && npm test` | vitest |
| HMI 빌드·타입 검사 | `cd hmi && npm run build` | vue-tsc + vite |
| 공용 codec | `cd python && python3 -m pytest` | C++와 같은 바이트 벡터 |
| SIM | `cd sim && python3 -m pytest` | |
| DET | `cd detector && python3 -m pytest` | 가짜 시계, 실제 소켓 |
| 검사 도구 자체 시험 | `python3 -m pytest tools/tests` | |
| 통합 시험 | `cd tests && python3 -m pytest` | GW를 subprocess로 띄움(빌드 필요) |
| STP ↔ 시험 이름 | `python3 tools/check_stp_tests.py gateway/build/ugvc_tests` | 아래 4.1 |
| 추적표(RTM) 최신 여부 | `python3 tools/rtm.py gateway/build/ugvc_tests --check` | 아래 4.1 |
| 시연 점검 | 5장 | Playwright |

- DB 로그 시험(`tests/integration/test_db_log.py`)은 임시 PostgreSQL 클러스터를 띄운다. PostgreSQL 서버가 없으면 그 시험만 skip하고 요약 끝에 사유를 출력한다(STP 2.8).
- STP 통합 TC(10Hz 600개 × 3회, HEARTBEAT 주기)는 약 3.5분 걸려 기본 실행에서 빠진다: `cd tests && python3 -m pytest -m slow`

### 4.1 STP ↔ 시험 이름 검사

```bash
python3 tools/check_stp_tests.py gateway/build/ugvc_tests
```

STP "테스트" 열의 이름이 실제 시험(C++ gtest 목록, `pytest --collect-only`, `vitest list`)에 없거나, 시험 이름의 REQ ID가 형식에 맞지 않거나 SRS에 없으면 실패한다. 시험 이름에 REQ ID는 하나만 단다. 시험이 TC 둘 이상에 적히거나 이름의 REQ ID가 그 TC의 요구사항과 달라도 실패한다. 이 규칙이 요구사항 추적표(RTM)를 grep으로 만들 수 있게 하는 전제다. 통합 시험(`tests/`)에도 같은 검사가 들어 있다.

시험이나 SRS·STP를 바꾸면 요구사항 추적표(`docs/06_RTM.md`)와 README "품질 지표"의 시험 수 행을 다시 만든다.

```bash
python3 tools/rtm.py gateway/build/ugvc_tests
```

`--check`를 붙이면 파일을 쓰지 않고, 저장된 것이 낡았으면 실패한다. 시험 통과 여부는 RTM이 아니라 시험 결과서(STR)에 적는다.

시험이나 SRS·STP를 바꾸면 요구사항 추적표(`docs/06_RTM.md`)와 README "품질 지표"의 시험 수 행을 다시 만든다.

```bash
python3 tools/rtm.py gateway/build/ugvc_tests
```

`--check`를 붙이면 파일을 쓰지 않고, 저장된 것이 낡았으면 실패한다. 시험 통과 여부는 RTM이 아니라 시험 결과서(STR)에 적는다.

### 4.2 정적 분석 (GW)

```bash
tools/cppcheck.sh
```

`gateway/build/compile_commands.json`을 쓰므로 cmake configure를 먼저 해야 한다. 외부 의존성 헤더는 걸러서 우리 파일이 모두 검사되게 한다. 경고가 1건이라도 있으면 실패한다. 예외는 `gateway/cppcheck-suppressions.txt`에 사유와 함께 적는다(REQ-QUAL-002).

### 4.3 테스트 벡터 다시 만들기

```bash
python3 tools/vectors/gen_vectors.py
```

벡터는 우리 codec이 아니라 Python 표준 라이브러리(`struct`, `binascii.crc_hqx`)로 만들어서, C++·Python 구현 양쪽과 독립된 기준이 된다.

## 5. 시연 점검과 지연 측정 (Playwright)

실제 GW·SIM·DET·HMI를 빈 포트로 띄워 headless chromium으로 확인한다(STP 수준 D). 직접 띄운 프로세스와 충돌하지 않는다. GW를 먼저 빌드해 둔다.

처음 한 번 (nvm의 Node 22에서). 브라우저는 반드시 전역 `playwright` 명령으로 받는다(버전이 다르면 브라우저를 찾지 못함):

```bash
npm install -g playwright && playwright install --with-deps chromium
```

`hmi/`에서 시연 점검(13단계, 끝에 `PASS`가 나오면 통과):

```bash
NODE_PATH=$(npm root -g) node e2e/smoke.mjs
```

```bash
NODE_PATH=$(npm root -g) node e2e/smoke.mjs --clock-skew 3000   # HMI 시계를 GW보다 3초 빠르게 (다른 PC 배치)
```

탐지 지연 실측(STP 4장, 결과는 [STR 2장](05_STR.md)):

```bash
NODE_PATH=$(npm root -g) node e2e/latency.mjs --duration 60
```

README 화면 캡처(`docs/images/hmi.png`) 다시 찍기:

```bash
NODE_PATH=$(npm root -g) node e2e/screenshot.mjs
```
