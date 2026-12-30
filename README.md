# UGVC — AI 표적 탐지 기반 UGV 원격 관제 시스템

무인지상차량(UGV)의 실시간 텔레메트리와 AI 탐지 결과를 한 화면에 통합해, 운용자가 빠르게 판단하고 명령하도록 돕는 관제 시스템입니다.
요구사항 → 설계 → 구현 → 시험을 ID로 추적하는 **방산형 개발 프로세스**를 1인 개발로 끝까지 적용하는 것을 목표로 했습니다.

![관제 화면: 지도(궤적·남은 경로점), 영상 위 탐지 박스, 신규 표적 경고, 링크·차량 상태, 명령 패널](docs/images/hmi.png)

<sub>실제 GW·SIM·DET·HMI를 띄워 찍은 화면입니다(`hmi/e2e/screenshot.mjs`). 지도 타일 대신 격자 배경을 썼고, 탐지기는 결정적 스텁입니다(ADR-004).</sub>

## 무엇을 하는가

- **통신 게이트웨이(C++17)**: 차량·탐지 노드의 UDP 바이너리 패킷을 9단계 규칙으로 검증하고, 실패하면 즉시 폐기하고 원인별로 셉니다. 송신원별 링크 상태(0.5s DEGRADED, 1.0s LOST)와 유실률을 판정해 WebSocket으로 관제 화면에 중계합니다.
- **명령과 안전**: 명령은 운용자 확인을 거쳐서만 나갑니다. GW는 ACK를 1.0s 기다리며 같은 cmd_id로 최대 3회 재전송하고, 차량은 중복 명령을 다시 실행하지 않습니다. HEARTBEAT가 3.0s 끊기면 차량이 스스로 정지(Failsafe)하고, 링크가 돌아와도 새 명령 없이 다시 움직이지 않습니다.
- **영상과 탐지 결과 매칭**: 영상은 제어 링크를 거치지 않고 탐지 노드에서 HMI로 바로 갑니다(ADR-001). HMI는 (frame_id, capture_ts)로 영상과 탐지 결과를 맞춰 박스를 그리고, 0.5s 안에 결과가 없으면 박스 없이 표시합니다. 느린 HMI가 탐지 노드나 다른 HMI를 늦추지 않습니다.
- **관제 화면(Vue 3 + TS)**: 지도(위치·진행 방향·궤적·남은 경로점), 영상 + 탐지 박스, 상태 패널, 등급별 경고(WARNING·CAUTION·ADVISORY), 명령 패널. GW와 HMI의 시계가 달라도 데이터 신선도를 판정하고, 연결이 끊기면 스스로 다시 접속합니다.
- **기록**: GW는 텔레메트리·탐지·이벤트를 PostgreSQL에 비동기로 저장합니다. DB가 멈춰도 중계는 막히지 않습니다.

## 시스템 구성

```mermaid
flowchart LR
  SIM["SIM 차량 시뮬레이터<br/>Python"] -- "UDP IF-01a<br/>TELEMETRY·ACK·ROUTE" --> GW["GW 통신 게이트웨이<br/>C++17"]
  GW -- "UDP IF-01b<br/>COMMAND·HEARTBEAT" --> SIM
  DET["DET AI 탐지 노드<br/>Python"] -- "UDP IF-02<br/>DETECTION" --> GW
  GW <-->|"WebSocket JSON IF-03"| HMI["HMI 관제 화면<br/>Vue 3 + TS"]
  DET -- "WebSocket 바이너리 IF-04<br/>JPEG 프레임" --> HMI
  GW --> DB[("PostgreSQL<br/>로그")]
```

| 구성요소 | 기술 | 핵심 |
|---|---|---|
| GW `gateway/` | C++17, Boost.Asio·Beast, GoogleTest, libpq, cppcheck | 단일 io 스레드 + 출력·DB 전용 스레드. 시계 주입으로 시간 의존 로직을 가짜 시계로 시험 |
| SIM `sim/` | Python 3 | 경로점 주행 모사, 10Hz 텔레메트리, 명령 수행, Failsafe. 소켓·시계 없는 순수 핵심 `Simulator` |
| DET `detector/` | Python 3, asyncio, websockets | 10Hz 프레임마다 DETECTION 송신, IF-04 영상 서버. 탐지기 자리를 분리해 모델 교체 가능 |
| HMI `hmi/` | Vue 3, TypeScript, Vite, Leaflet, vitest | 경계에서만 검증하는 파서, 순수 함수로 된 상태 갱신·화면 판정 |
| 공용 `python/`, `testdata/vectors/` | | SIM·DET 공용 codec, C++·Python이 함께 쓰는 바이트 시험 벡터 |

바이너리 메시지는 big-endian 정수 고정소수점으로 필드마다 명시적으로 직렬화합니다(구조체 memcpy·`#pragma pack` 금지, ADR-002). 헤더 18B + payload + CRC-16/CCITT-FALSE 2B입니다.

## 개발 프로세스와 추적성

| 단계 | 산출물 | 내용 |
|---|---|---|
| 요구사항 | [SRS](docs/01_SRS.md) | 요구사항 39개 (`REQ-<영역>-NNN`), 요구사항마다 검증 방법(T 시험·D 시연·I 검사·A 분석) |
| 인터페이스 | [ICD](docs/02_ICD.md) | 메시지 바이트 배치, 수신 검증 규칙 9단계, IF-03·IF-04 연결 규약 |
| 설계 | [SDD](docs/03_SDD.md), [ADR](docs/adr/) | 모듈·스레드 구조, 상태도, 설계 결정 4건 |
| 시험 계획 | [STP](docs/04_STP.md) | 시험 케이스(`TC-<영역>-NNN-NN`), 수준 U·I·R·D. 개수와 요구사항별 연결은 [RTM](docs/06_RTM.md) |
| 시험 결과 | [STR](docs/05_STR.md) | 탐지 지연·텔레메트리 지연 실측 (전체 결과는 작성 중) |

요구사항 하나가 문서·코드·시험을 어떻게 잇는지, REQ-COM-003(링크 상태 판정)으로 보면 이렇습니다.

```
SRS  REQ-COM-003  마지막 유효 패킷 후 0.5s 이상 DEGRADED, 1.0s 이상 LOST
 └ SDD 4장        링크 상태도 (전이는 반환값으로)
   └ 코드          gateway/include/ugvc/link/link_monitor.hpp
     └ 시험        LinkFixture.REQ_COM_003_lost_at_1s 등 (가짜 시계로 0.499s·0.500s·0.999s·1.000s 경계)
       └ STP 3.3   TC-COM-003-01 ~ 09
```

추적이 문서에만 머물지 않도록 도구로 강제합니다.

- **시험 이름에 REQ ID를 하나만 답니다.** `tools/check_stp_tests.py`가 STP의 시험 이름을 실제 시험 목록(gtest·pytest·vitest)과 맞춰 보고, 없는 이름이나 SRS에 없는 REQ ID가 있으면 실패합니다. 추적표(RTM)는 이 규칙 위에서 grep으로 만듭니다.
- **규격을 바꿀 때는 ICD → C++ → Python을 함께 고치고**, 문서마다 개정 이력에 버전을 올려 남깁니다(SRS v0.18, ICD v0.23, STP v0.47).
- **C++·Python 구현과 독립된 기준**: 시험 벡터는 우리 codec이 아니라 Python 표준 라이브러리로 만듭니다.
- **PR마다 독립 리뷰**: 구현과 다른 세션이 리뷰합니다. 지적은 심각도와 구분(제품 동작 / 시험·도구·문서)으로 나누고, 높음과 제품 동작 중간 지적이 0이고 기준 시험이 모두 통과해야 병합합니다. 남긴 지적은 PR 코멘트에 조치 결과나 이슈 번호로 기록합니다.

## 품질 지표

| 항목 | 값 |
|---|---|
| 자동 시험 | 537개: GW ctest 147, HMI vitest 120, pytest 270 (codec 34, SIM 79, DET 27, 통합 61 + slow 4, 도구 65) |
| 시연 점검 | 실제 GW·SIM·DET·HMI + headless chromium 13단계, GW·HMI 시계 차 0 / +3s / −5s로 통과 |
| 정적 분석 | cppcheck 경고 0 (예외는 사유와 함께 기록) |
| TC가 가리키는 시험 이름 | TC 314개가 가리키는 시험 373개, 코드에 없는 이름 0개 |
| 요구사항 추적 | 요구사항 39개 중 추적됨 34, 범위 밖(고도화) 5 ([RTM](docs/06_RTM.md)) |
| 탐지 결과 표시 지연 | p50 4~7ms, p95 5~9ms, 건너뛴 프레임 0 (스텁 탐지기, 한 PC, 영상 크기 2종, [STR 2장](docs/05_STR.md)) |
| 텔레메트리 송신 → 화면 반영 지연 | p95 7~18ms, 최대 56ms (기준 p95 100ms, 한 PC, 60초 4회·시연 점검 3회, [STR 3장](docs/05_STR.md)) |

시험 수와 요구사항 추적 행은 `tools/rtm.py`가 쓰고 병합 기준 시험이 낡았는지 확인합니다. 시연 점검·정적 분석 행은 2026-12-30 MVP 기준선(커밋 `c721a7d`)에서 다시 확인했습니다([STR 1장](docs/05_STR.md)). 탐지 지연은 2026-12-04, 텔레메트리 지연은 2026-12-08에 잰 값입니다.

## 주요 설계 결정

| ADR | 결정 | 이유 |
|---|---|---|
| [ADR-001](docs/adr/ADR-001-영상-전송-경로-분리.md) | 영상은 GW를 거치지 않고 DET → HMI로 직접 | 대역폭이 큰 영상이 제어·텔레메트리 링크를 막지 않게 |
| [ADR-002](docs/adr/ADR-002-바이트순서-big-endian.md) | big-endian, 정수 고정소수점, 필드별 명시 직렬화 | 언어·컴파일러·플랫폼에 상관없이 같은 바이트 |
| [ADR-003](docs/adr/ADR-003-WebSocket-라이브러리-Beast.md) | WebSocket은 Boost.Beast | 시제품 3종을 비교해 결정 |
| [ADR-004](docs/adr/ADR-004-교체-가능한-탐지기-스텁.md) | 탐지기 자리를 분리하고 MVP는 결정적 스텁 | 모델과 무관하게 매칭·표시·지연을 시험으로 고정. 모델은 나중에 꽂음 |

## 빠르게 실행해 보기

Ubuntu 24.04 기준입니다. 도구 설치, DB 로그, 문제 해결, 시험 명령은 [실행·시험 안내](docs/setup.md)에 있습니다.

```bash
cmake -S gateway -B gateway/build -G Ninja && cmake --build gateway/build
```

터미널 네 개에서 이 순서로 띄웁니다(SIM은 GW의 HEARTBEAT가 없으면 3초 뒤 정지하므로 GW가 먼저).

```bash
gateway/build/ugvc_gateway
```

```bash
cd sim && PYTHONPATH=../python:. python3 -m ugvc_sim
```

```bash
cd detector && PYTHONPATH=../python:. python3 -m ugvc_det
```

```bash
cd hmi && npm install && npm run dev
```

브라우저에서 http://127.0.0.1:5173 을 열고, 명령 패널에서 경로점을 보내면 차량이 주행합니다.

## 저장소 구조

```
gateway/    GW (C++17, CMake)             sim/        SIM (Python)
detector/   DET (Python)                  hmi/        HMI (Vue 3 + TS), e2e/ 시연 점검·지연 측정
python/     SIM·DET 공용 codec            testdata/   바이트 시험 벡터, 스텁 영상
tests/      통합 시험 (pytest)            tools/      STP 검사, 벡터 생성, cppcheck
docs/       SRS·ICD·SDD·STP·STR, ADR, 실행·시험 안내
```

구성요소별 설명: GW는 [SDD](docs/03_SDD.md) · [sim](sim/README.md) · [detector](detector/README.md) · [hmi](hmi/README.md) · 용어집 [GLOSSARY](GLOSSARY.md)

## 현재 상태와 한계

MVP 마감은 2026-12-31입니다. 기능 구현과 지연 측정은 끝났고, 시연 영상·시험 결과서(STR 1장)·추적표(RTM)를 정리하고 있습니다.

- 탐지기는 결정적 스텁입니다. 탐지 모델을 꽂으면 같은 절차(`hmi/e2e/latency.mjs`)로 다시 재서 종단 지연 목표값(TBD-01)과 클래스 목록(TBD-02)을 확정합니다.
- 지연 측정은 한 PC 기준입니다. RTT가 큰 원격 배치는 재지 않았습니다(STR 2.5).
- 남은 개선 과제와 알려진 한계는 [GitHub Issues](https://github.com/PuniPaw/ugv-control-hmi/issues)에 정리되어 있습니다.
