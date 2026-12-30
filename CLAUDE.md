# UGVC — AI 표적 탐지 기반 UGV 원격 관제 시스템

방산 SW/AI 직무 취업용 포트폴리오 프로젝트. 1인 개발.
실시간 텔레메트리와 AI 탐지 결과를 통합해 운용자가 빠르게 판단하도록 돕는 무인체계 관제 HMI를 만든다.
코드만큼 **방산형 개발 프로세스(요구사항 → 설계 → 구현 → 시험 추적)**를 보여 주는 것이 목적이다.

- 마감: **2026-12-31 MVP 완성** (README, 시연 영상, 포트폴리오 PDF 포함). 1월부터 지원서에 사용.
- 개발자 배경: 프론트엔드(Vue/TS) 실무 경험 있음. **C++은 복습·학습 중**이므로 게이트웨이 코드는 설계 의도와 C++ 관용구를 짧게 설명하며 진행한다.

---

## 1. 시스템 구성

```
[SIM 차량 시뮬레이터, Python] ──UDP IF-01a (TELEMETRY, ACK, ROUTE)──▶ [GW 통신 게이트웨이, C++17]
                              ◀─UDP IF-01b (COMMAND, HEARTBEAT)─
[DET AI 탐지 노드, Python]   ──UDP IF-02 (DETECTION)─────────▶ [GW]
[GW] ◀──WebSocket JSON IF-03──▶ [HMI 관제 화면, Vue 3 + TS]
[DET] ──WebSocket 바이너리 IF-04 (JPEG 프레임)──▶ [HMI]
[GW] ──▶ [PostgreSQL 로그 DB]
```

| CSCI | 언어 | 역할 | 포트 |
|---|---|---|---|
| SIM | Python | 경로점 주행 모사, 10Hz 텔레메트리, 명령 수행, Failsafe | 수신 UDP 15010 |
| DET | Python | 영상 재생, 객체 탐지(부트캠프 모델), 탐지 결과·영상 송신 | WS 8081 `/video` |
| GW | C++17 | 패킷 검증, 링크 상태 판정, HMI 중계, 명령 재전송, DB 저장 | UDP 15001(SIM), 15002(DET), WS 8080 `/ws` |
| HMI | Vue 3 + TS | 지도(Leaflet), 영상+박스, 상태 패널, 경고, 명령, 사후 재생 | — |

### 기술 스택 (확정)
- GW: C++17, CMake, Boost.Asio(UDP·타이머) + Boost.Beast(WebSocket, ADR-003), GoogleTest, cppcheck, libpq(PostgreSQL 로그, 선택 근거 SDD 5.1)
  - Boost는 시스템 패키지(`libboost-dev` 1.83+, 헤더 전용)를 `find_package(Boost CONFIG)`로 쓴다. 클라우드 환경 setup script가 설치한다(`libpq-dev`도 같이)
- SIM/DET: Python 3, `struct.pack(">...")`로 직렬화
- HMI: Vue 3 + TypeScript, Vite, Leaflet (고도화 단계에서 오프라인 타일), vitest, 시연 점검은 Playwright(전역 설치 chromium)
- 저장소: 모노레포 `sim/ detector/ gateway/ hmi/ docs/` + `python/`(ugvc_proto, SIM·DET 공용 codec), `testdata/vectors/`(C++·Python 공용 벡터), `tools/`
- 테스트 벡터는 `tools/vectors/gen_vectors.py`가 표준 라이브러리만으로 생성한다 (우리 codec을 import하지 않음 → 독립 기준)
- C++ 의존성(FetchContent, git): nlohmann/json v3.11.3(IF-03 JSON·벡터 로드), GoogleTest v1.15.2
- 통합 시험 Python 의존성: pytest, websockets
- 통합 시험: `tests/integration/` (pytest가 GW를 subprocess로 실행)

---

## 2. 핵심 규격 요약 (원본은 docs/02_ICD.md)

- **Big-endian, 정수 고정소수점, 필드별 명시 직렬화. 구조체 memcpy·`#pragma pack` 금지** (ADR-002)
- 헤더 18B + payload N + CRC16 2B = 20 + N 바이트, 최대 1200B
  - `sync u16 = 0xAA55 | version u8 = 0x01 | msg_type u8 | seq u32 | timestamp u64(ms) | payload_len u16`
- CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, 반사 없음, xorout 0). 범위: 헤더 시작~payload 끝
  - 테스트 벡터: ASCII `"123456789"` → `0x29B1`
- 메시지: `0x01` TELEMETRY(16B), `0x02` DETECTION(17+11×count, count ≤ 32), `0x03` ROUTE(1+8×count, count ≤ 32), `0x10` COMMAND(13B), `0x11` ACK(5B), `0x20` HEARTBEAT(0B)
- GW 수신 검증 순서 (ICD 9장): 길이≥20 → sync → version → 길이==20+N → CRC → 포트별 허용 type → type별 길이 → 필드 범위 → seq 순서(RFC 1982). 실패 시 즉시 폐기 + 원인별 계수
- 링크 상태: 마지막 유효 패킷 후 0.5s DEGRADED, 1.0s LOST. LOST 후 첫 유효 패킷은 seq 기준값 재설정
- 명령: ACK 1.0s 대기, 같은 cmd_id로 최대 3회 재전송 후 TIMEOUT. SIM은 중복 cmd_id 재실행 금지
- Failsafe: SIM은 HEARTBEAT 3.0s 미수신 시 STOPPED + FAILSAFE_ACTIVE, 링크 복구돼도 명령 없이 재개 금지
- 영상은 GW를 거치지 않음. HMI가 frame_id로 영상과 탐지 결과를 매칭, 0.5s 안에 결과 없으면 박스 없이 표시 (ADR-001)

---

## 3. 작업 규칙 (추적성 유지)

- **언어**: 사용자에게 하는 답변, PR·이슈 코멘트, 커밋 메시지 본문은 한국어로 쓴다. 영어로 된 스킬·서브에이전트 결과도 한국어로 옮겨 전달한다. 코드 식별자, 명령어, 원문 인용은 그대로 둔다
- **ID 체계**: `REQ-<영역>-NNN` (영역: COM, CMD, AI, HMI, LOG, PERF, SAFE, QUAL), 시험 `TC-<영역>-NNN-NN`, 결정 `ADR-NNN`, 미확정 `TBD-NN`
- **브랜치**: `main`이 기준. 작업마다 `main`에서 `feat/...`, `fix/...`, `docs/...` 브랜치를 만들어 작업한다
- **커밋 메시지**: Conventional Commits + 관련 요구사항 ID
  - 예: `feat(gateway): 통신 두절 감지 [REQ-COM-003]`
- **테스트 이름**: 요구사항 ID 포함 → 추적표(RTM)를 grep 스크립트로 자동 생성할 예정
  - 예: `TEST(LinkMonitor, REQ_COM_003_lost_after_1s)`
  - 시험 이름에 REQ ID는 **하나만** 단다. 서로 다른 ID가 둘 이상이면 `tools/check_stp_tests.py`가 실패로 본다. 시험 하나는 TC 하나에만 적고, 이름의 ID는 그 TC의 요구사항과 같아야 한다(STP 2.7, 어기면 같은 도구가 실패). TC에 적지 않은 REQ 시험은 보조 시험(RTM 4.3)
  - 예외: 검사 도구 자체 시험(`tools/tests/`), SIM 운동 모사 시험(`sim/tests/test_vehicle.py`), 측정 도구(`hmi/e2e/`) 자체 시험(`hmi/tests/telemetryLatency.test.ts`)은 제품 요구사항의 증거가 아니므로 REQ ID를 달지 않는다 (STP 2.7). 이 예외는 아직 도구가 위치로 검사하지 않는다(이슈 #43)
- **규격 변경 시**: ICD 표 → C++ 코드 → Python 코드를 함께 수정하고, 문서 맨 위 개정 이력에 기록. 결정이 바뀌면 ADR 추가
- **시간 의존 로직**(링크 판정, 재전송)은 시계를 주입 가능하게 만들어 단위 시험에서 가짜 시계로 검증
- 문서는 마크다운 + Mermaid. 문서 원본은 `docs/`에 두고 Git으로 형상관리
- 문서 머리의 **작성일은 최초 작성일**이다(바꾸지 않음). 개정 날짜는 개정 이력에 적고, 개정 이력은 오래된 것부터(새 행은 맨 아래)
- 규범 문구(요구사항·인터페이스·시험 기준)가 바뀌면 PR 병합 전이라도 **버전을 올리고 새 행**을 쓴다(기존 행에 덧붙이지 않음). 리뷰 차수마다 무엇이 바뀌었는지 이력에서 보이게 하기 위해서다

### 병합 기준 (PR 독립 리뷰, `.claude/skills/review-pr/`)

지적은 심각도와 구분(**제품 동작**: GW·SIM·HMI 동작, ICD 위반, 안전 관련 / **시험·도구·문서**: 시험 강도, 검사 도구, 문서 정밀도)으로 처리한다.

| 지적 | 처리 |
|---|---|
| 높음 (전부) | 반드시 수정 후 재리뷰 |
| 중간 · 제품 동작 | 반드시 수정 후 재리뷰 |
| 중간 · 시험·도구·문서 | 이 PR에서 수정하되 재리뷰 없이 병합 가능 (크면 이슈로) |
| 낮음 (전부) | 바로 고칠 수 있는 것만 수정, 나머지는 이슈로. 병합을 막지 않음 |

- **재리뷰 범위·횟수**: 재리뷰는 직전 조치분(이전 리뷰 시점..HEAD)만 본다. PR당 최대 3차. 3차에도 제품 동작 중간 지적이 남으면 PR을 쪼개거나 사용자가 판단한다
- **병합 조건**: 높음 0건, 제품 동작 중간 0건, 기준 시험 전부 통과(ctest, vitest, HMI 빌드, `tools/check_stp_tests.py`, `tools/rtm.py <ugvc_tests> --check`, pytest, smoke), 남긴 지적은 모두 PR 코멘트 "조치 결과" 칸에 반영 / 이슈 번호 / 미반영 사유 중 하나로 기록

---

## 4. 문서 현황 (`docs/`)

| 문서 | 상태 | 비고 |
|---|---|---|
| 00_overview.md | 미작성 | 시스템 개요·용어. README와 함께 마지막에 정리 |
| 01_SRS.md (UGVC-SRS-001) | **v0.18** | 요구사항 39개. v0.2: REQ-CMD-006 신설, COM·SAFE 판정 규칙 명확화. v0.3: REQ-COM-008(IF-03 WebSocket 중계). v0.4: REQ-HMI-006(IF-03 연결 감시·재접속·신선도), REQ-HMI-007(IF-03 수신 검증). v0.5: 기준선 재설정(연결 끊김 아님), stats 없는 연결. v0.6: REQ-COM-006에서 ACK 스트림 제외. v0.7: REQ-COM-005 유실 계산에서도 ACK 제외, REQ-CMD-002에 req_id 재송신 금지. v0.8: REQ-SAFE-002 Failsafe 해제 조건(HEARTBEAT 수신 중 수락한 COMMAND만 해제, STOP은 정지 유지, 두절 중 RTB·WAYPOINT는 REJECTED_STATE). v0.9: 표 3-1에 Failsafe·GW 연결 끊김(WARNING)·GW 데이터 지연·명령 결과 미확인(CAUTION), 표 3-2 경고 수명, REQ-LOG-001 경고 원인 범위, REQ-LOG-003 신설(DB가 중계를 막지 않음). v0.10: 표 3-2 명령 결과 경고는 조건마다·명령마다 1개. v0.11~v0.12: 저장 실패한 기록은 그 행만 버리고 재접속, 재접속 중 대기열 유지·실패 시 db_down·간격 0.5→5s. v0.13: REQ-HMI-001 경로점은 SIM이 보고한 남은 경로, REQ-CMD-007(경로 보고·상한 32), REQ-SAFE-003(STANDBY 기동). v0.14~v0.17: DET 연결 빈칸 확정(PR #70, 리뷰 3차). REQ-AI-001·002 매칭 키 (frame_id, capture_ts)·최대 0.5s 보류, 검증 D→T. REQ-AI-004(프레임마다 DETECTION, count 0, 임계값 0.5)·REQ-AI-005(IF-04 송신, 느린 HMI 격리)·REQ-HMI-008(IF-04 연결 감시·수신 검증·영상 수신 없음) 신설. REQ-PERF-002 단일 PC 전제, 최근 10s p50·p95 + 결과 없이 표시한 수. 표 3-1 탐지 노드 링크 조건(한 번도 받지 않았을 때만 경고 안 함), 신규 표적은 class_id별 HMI 수신 시각 1.0s. v0.18: TBD-01은 탐지 모델 적용 뒤 확정(ADR-004와 맞춤), 스텁 기준선 기록 |
| 02_ICD.md (UGVC-ICD-001) | **v0.23** | v0.2: 스트림 단위 seq, stats.lost_count, 최대 1200B, SIM의 REJECTED_INVALID. v0.3: 7.1 공학 단위는 JSON 텍스트가 아니라 값(가장 가까운 double)으로 정의. v0.4: 7장 IF-03 연결 규약(404, 접속 직후 상태, HMI별 대기열). v0.5: HMI 신선도는 연결별 기준선 대비(시계 차 무관), 접속 5s·무수신 4s 제한. v0.6: 늦은 도착 5s면 기준선 재설정 재접속(실패로 세지 않음), capture_ts 정밀도. v0.7: 재설정 시점(5~6.25s)·궤적 유지, capture_ts u64 범위. v0.8: 재설정 시계는 stats에서만, 느린 재설정 접속은 궤적 분리, link_status null 규칙. v0.9: 궤적은 텔레메트리 seq 간격(위치 없이 10표본)으로 끊음(v0.8의 접속 시간 기준 대체). v0.10: seq 역행, 재설정 창 안의 차량 LOST 한계. v0.11: 명령 중계(7.2 command 검증, 7.3 재전송 규약, cmd_result cmd_id null, SIM ACK 송신처). v0.12: cmd_id 시작값은 시각(GW 재시작 대비), req_id 규칙(대기 중·최근 60초는 다시 보내지 않음), 재전송은 예정 시각 기준, ACK는 규칙 ⑨ 제외. v0.13: 거절한 req_id도 기억, 재시도는 새 req_id, GW 재시작 시 기억 소실 한계·HMI 자동 재송신 금지, 1s 넘게 늦은 판정은 그 시각부터, ACK는 유실 계산 제외. v0.14: 거절 기록은 상한 따로, 늦은 판정은 max(예정 + 1.0s, 실제 송신 + 0.95s). v0.15: FAILSAFE_ACTIVE 설정·해제 시점, SIM의 REJECTED_STATE(두절 중 RTB·WAYPOINT), 6.5 Failsafe 해제 규칙. v0.16: 6.6 ROUTE(0x03, 바뀔 때 + 1Hz, 최대 32개), 7.1 `route`, STANDBY 기동, 경로가 가득 찬 WAYPOINT는 REJECTED_STATE. v0.17~v0.20: 6.2 DET 송신 규칙(10Hz, frame_id 0부터, img_w·img_h = JPEG 크기, 신뢰도 반올림 뒤 0.5 미만 제외, 상위 32개, 표에 없는 클래스는 UNKNOWN). 8장을 8.1 연결 규약(동시 4개, HMI별 최신 1프레임, ping 2.0s), 8.2 형식·HMI 수신 검증(16B~1MiB, SOI, 디코드 실패는 폐기. 유효한 프레임은 디코드가 끝난 시각에 받은 것), 8.3 매칭·표시·지연(대기 32·보류 8·디코드 중 2, 순서는 연결별 도착 순서, 버림과 폐기 구분)으로 나눔. v0.21~v0.22(PR #75): 디코드 중 2개면 새 디코드를 시작하지 않고 디코드 대기는 가장 최근 1개(넘치면 앞 것을 버리던 v0.20 대체. 디코드가 프레임 간격 2배를 넘으면 한 장도 표시되지 않던 결함), 닫힌 연결의 진행 중 디코드도 상한에 셈. v0.23: 8.1 HMI 의무 "받은 메시지를 바로 비운다"(#79) |
| 03_SDD.md (UGVC-SDD-001) | **v0.10.16 초안** | 모듈 구조, 수신 흐름, 링크 상태도(전이는 반환값), 단일 io 스레드 + 출력 전용 `LineSink` 스레드, WebSocket 세션(io 스레드, 세션별 대기열). v0.3: 6장 명령 재전송 구현(`CommandTracker`, `parse_command`, SIM `CommandResponder`). v0.3.1: req_id 규칙·시각 기반 cmd_id·ACK ⑨ 제외. v0.2: 8장 HMI 구조(`HmiController`, 경계 파서, 순수 `receiveText`·`apply`·`view`·`trackSync.planDraw`, 연결 범위 `session`, 재접속·신선도·기준선 재설정 `resync`(접속 이유 `cause`), 화면 판정 `present()`(상태 패널 행 포함), 궤적 조각 그리기, 궤적 끊김은 마지막 유효 위치와의 seq 간격 `lastFixSeq`). v0.4: 6.2 SIM 한 프로세스(`python -m ugvc_sim`, 단일 스레드, 순수 `Simulator` = 차량 상태 + HEARTBEAT 감시 + 명령 처리, 시각 주입, 명령을 주행 모사에 반영, Failsafe 진입·해제). v0.4.1~v0.4.2: 송신 OSError에도 계속 돎, 늦으면 몰아 보내지 않음, 처리 시각 기준 판정 한계, 기동 상태는 시연용 선택(이슈 #39). v0.5: 8.6 HMI 명령 패널(확인 절차 `draft`, PENDING·UNCONFIRMED·DONE, 끊김·재설정 뒤 결과 미확인, 자동 재송신 금지). v0.5.1~v0.5.4: 이 연결에서 받은 link_status로만 송신 판정, 행별 다시 보내기·결과 기한 제거(다시 시도는 경고가 붙은 새 명령), 재설정은 끊김과 같이 다룸. v0.6~v0.6.1: 8.7 HMI 경고 체계(순수 `alertConditions`·`reconcile`·`acknowledge`, 배너와 경고가 `gwHealth()` 공유, 받은 적 없는 링크 상태는 null, DET 관련 경고는 12월 3주로). v0.7~v0.7.3: 5.1 DB 로그 저장(비동기 `DbSink` 전용 스레드 + 상한 5000 대기열, libpq `PgSession`, 행 단위 확정, 저장 실패는 종류를 가리지 않고 그 행만 `write_error`·대기열 유지·재접속, 원인 `queue_full`·`db_down`·`write_error`, `--db`, 한계 #57). v0.8~v0.8.1: 8.3·8.5 HMI 경로점(`route` 경계 파서, 지도 경로점·현재 목표, 연결 범위 `routeSeen` 전에는 흐림). v0.9~v0.9.2: 6.2 SIM STANDBY 기동, `RouteReporter`(바뀔 때 + 1Hz, 송신 전에 Failsafe 판정), 32개 상한, 공용 `Schedule`. 5장 GW `route` 중계(DB 저장 안 함). v0.10~v0.10.2(PR #75): 8.8 HMI 영상(경계 `parseFrame`, 순수 매칭 `state/video.ts`, 영상 경로 `app/videoFeed.ts`(`VideoFeed`: 연결·디코드·이미지 해제), 경과는 단조 시계·지연 값만 벽시계), 8.7 DET 경고. v0.10.3~v0.10.5(PR #74): 10장 DET(`python -m ugvc_det`, asyncio 단일 스레드, 탐지기 자리 `Detector.detect` + 송신 규칙 `to_detection`, frame_id만 보는 결정적 스텁, JPEG 50장 `testdata/video/stub`(생성기 `tools/gen_det_frames.py`, 실행 의존성에 Pillow 없음), IF-04 서버는 앞 프레임이 DET를 다 떠난 뒤(라이브러리 버퍼 + 커널 SIOCOUTQ = 0)에만 슬롯에서 꺼냄. 한계: HMI가 onmessage에서 메인 스레드를 막으면 HMI 쪽에 쌓여 ping timeout, #79). v0.10.6: 8.9 시연 점검에 DET. v0.10.7: 10.5 한계를 실측으로 갱신(별도 네임스페이스 건너뜀 0, 원격 배치 #82). v0.10.8: 7장에 `tools/rtm.py`. v0.10.9~v0.10.11·v0.10.13~v0.10.15: 관련 문서 버전. v0.10.12: 8.9 시연 점검 2단계 텔레메트리 지연(상태 패널 `data-seq`). v0.10.16: 8.7 한계 #51(GW 재시작 직후 LOST 경고)은 사용자 결정으로 MVP에서 유지 |
| 04_STP.md (UGVC-STP-001) | **v0.56 초안** | TC-COM-001~008(GW), TC-HMI-001~004·006~008, TC-AI-001·002·004·005, TC-PERF-001·002, TC-LOG-001·003, TC-CMD-001~007, TC-SAFE-001~003, TC-QUAL-001. v0.17~v0.18: 시험 이름에 REQ ID는 하나만(PR #34). v0.19~v0.21: TC-SAFE(PR #36), SIM 운동 모사 시험 예외. v0.22~v0.26: TC-CMD-001·004(PR #35). v0.27: TC-HMI-003·004(PR #49), REQ-HMI-004 2.0s 측정 구간(마지막 유효 패킷 `last_rx_ts` → LOST 경고 DOM 반영, smoke 실측 약 1.0~1.05s). v0.28~v0.31: TC-LOG-001·003(PR #50, 실제 PostgreSQL 통합 시험, `DbSink` 스레드 시험은 완료·계수로 판정하는 예외 2.2). v0.32~v0.33: TC-HMI-001 경로점·TC-HMI-007 `route` 검증(PR #62). v0.34~v0.36: TC-CMD-007(ROUTE 보고·상한·중계)·TC-SAFE-003(STANDBY 기동), smoke는 WAYPOINT로 출발하고 각 단계 끝에 HMI 폐기 0 확인(PR #63). v0.37~v0.38: TC-HMI-001-13(D) 경로점 번호·현재 목표·Leaflet pane 실제 class `stale`, smoke 11단계(PR #71). v0.39~v0.41: TC-AI-001·002(매칭·보류·디코드 상한), TC-HMI-008(IF-04 연결·검증·이미지 해제), TC-PERF-002(p50·p95), DET 경고(PR #75). smoke는 DET 없이 DETECTOR_LOST 경고와 영상 끊김을 기대. v0.42~v0.44: TC-AI-004(DET 송신 규칙·스텁·10Hz·DET → GW 통합)·TC-AI-005(IF-04 서버, 느리게 읽는 HMI 격리, 실제 소켓 예외 2.2)(PR #74). v0.45: smoke DET 통합(1b DET 기동·7 DET 정지, 13단계), TC-AI-001-04·TC-HMI-004-12·TC-HMI-008-15·TC-PERF-002-02(D), v0.46 리뷰 반영(PR #81). v0.47: TC-HMI-008-16(D, IF-04 onmessage 10ms 미만), 4장 "탐지 지연 실측"(`hmi/e2e/latency.mjs`). v0.48: 2.6 RTM은 `tools/rtm.py`가 SRS 표·TC 표·실제 시험 목록으로 만듦(TC ID로 연결, 통과 여부는 STR), 2.7 어긋남은 RTM 4장에 기록. v0.49(PR #86 리뷰): TC-QUAL-001-01 절차를 실제 확인 방법으로, 스크립트만 가리키는 TC는 RTM에서 "시험 없음". v0.50: 시험 하나는 TC 하나에만(#52, TC-HMI-006-14 삭제), TC와 다른 REQ ID·TC 둘 이상은 `check_stp_tests.py`가 실패, TC에 없는 REQ 시험은 보조 시험. TC-QUAL-001-02~04(U, 공용 벡터) 추가. v0.51(PR #87 리뷰): 시험을 옮긴 뒤 원래 TC에 남은 기대 결과 정리(TC-CMD-001-04·05, TC-CMD-002-07), TC-COM-007-04·05(출력이 막혀도 HEARTBEAT, 보조 시험 3개를 TC로). `check_stp_tests.py`는 같은 TC ID가 두 행이면 실패. v0.52~v0.53(PR #89): TC-PERF-001-01(U, `e2e/telemetryLatency.mjs` 짝짓기·판정, 100ms 넘게 반영 안 된 송신도 표본)·TC-PERF-001-02(D, smoke 2단계, SIM 헤더 timestamp → 상태 패널 `data-seq` 화면 프레임 p95 100ms), 4장 "지연 실측"에 텔레메트리 지연. v0.54(#90): 측정 도구(`hmi/e2e/`) 자체 시험도 2.7 예외(REQ ID 없음), TC-PERF-001-01(U)을 지우고 smoke 점검을 TC-PERF-001-01(D)로 되돌림. v0.55(PR #91 리뷰): 읽은 시각은 화면 기록과 같은 시계로 한 번에(`__readTelemetryShown`). v0.56: 관련 문서 버전. 수준 U/I/R + D(시연 점검, `hmi/e2e/smoke.mjs`, 시계 차 ±로도 실행). `tools/check_stp_tests.py`가 STP 이름(C++ gtest 목록·`pytest --collect-only`·`vitest list --json`)과 시험 이름의 REQ ID(형식, SRS 존재 여부)를 검사하고 TC 표 "테스트" 열에서 해석하지 못한 항목이 있으면 실패(자체 시험 `tools/tests/`). HMI 시험은 describe 없이 it 제목 = 시험 이름 |
| 05_STR.md (UGVC-STR-001) | **v0.8 초안** | 1장 MVP 기준선 전체 시험 결과(커밋 `c721a7d`, 자동 시험 537개·느린 통합 4개·cppcheck·시연 점검 시계 차 0/±3s/−5s 모두 통과, TC 314개 수준별 판정). 2장 탐지 지연 실측(스텁 기준선: 한 PC p50 4~7ms·p95 5~9ms, 별도 네트워크 네임스페이스에서도 건너뜀 0). 3장 텔레메트리 화면 반영 지연(REQ-PERF-001: p95 7~18ms, 최대 56ms, 지연 대부분은 화면 프레임 대기, p50은 위상에 따라 실행마다 1~15ms). v0.5(#90): v0.4 이력 정정, 3.4 최대 범위를 60초 실측으로. v0.6~v0.7: 관련 문서 버전. v0.8: 1장 |
| 06_RTM.md (UGVC-RTM-001) | **생성** | `tools/rtm.py <ugvc_tests>`가 만든다. 손으로 고치지 않음. 요구사항 → TC(TC ID로 연결) → 시험, 상태(추적됨·TC 없음·시험 없음·범위 밖), 4장 정합성 점검(TC와 다른 REQ ID·TC 둘 이상에 적힌 시험은 `check_stp_tests.py`가 막으므로 정상이면 없음, 4.3 보조 시험). README "품질 지표"의 자동 시험·TC가 가리키는 시험 이름·요구사항 추적 행도 이 스크립트가 쓴다(나머지 행은 손으로). `--check`는 낡으면 실패. 커밋 메시지는 읽지 않음(#33). 개정 이력을 두지 않음(입력 문서 이력·Git 이력으로 대신, 사용자 결정 PR #86 리뷰). 시험이나 SRS·STP를 바꾸면 다시 생성 |
| setup.md | 작성 | 안내서라 문서번호 표·개정 이력을 두지 않는다(규범 문서가 아님, 사용자 결정 PR #85). 실행·시험 안내(설치, 4개 구성요소 실행, DB 로그, 문제 해결, 기준 시험 명령, 시연 점검·지연 측정·화면 캡처). README는 포트폴리오 첫 화면(화면 캡처 `docs/images/hmi.png` ← `hmi/e2e/screenshot.mjs`, 추적 예시, 품질 지표 날짜 기준) |
| adr/ADR-001 영상 전송 경로 분리 | **승인** | |
| adr/ADR-002 big-endian·고정소수점·명시 직렬화 | **승인** | |
| adr/ADR-003 WebSocket은 Boost.Beast, GW Asio는 Boost.Asio로 | **승인** | 시제품 3종 비교 |
| adr/ADR-004 교체 가능한 탐지기, MVP는 결정적 스텁 | **승인** | 탐지기 자리 분리, 스텁은 frame_id만으로 결과. TBD-01은 모델을 꽂은 뒤 다시 잰 값으로 |
| CHANGELOG.md | 미작성 | |

### 문서에 아직 반영할 것
- 없음

### 미확정 사항
- TBD-01: 영상-탐지 종단 지연 목표값 (탐지 모델 적용 후, ADR-004. 스텁 기준선은 STR 2장)
- TBD-02: class_id 목록 (부트캠프 모델 확정 시, 현재 PERSON/VEHICLE/ARMORED_VEHICLE/UNKNOWN)
- TBD-03: 다중 경로점 일괄 전송 메시지 (고도화)
- TBD-04: HMI 화면 처리 지연을 GW가 감지할 방법. 지금은 HMI가 IF-03 `ts`로 신선도를 감시 (ICD 7장, REQ-HMI-006 구현됨. 경고 체계에서 경고로 연결)

---

## 5. 일정과 현재 위치

| 기간 | 할 일 | 상태 |
|---|---|---|
| 11/4–11/9 | 범위 확정, SRS·ICD v0.1, ADR, 저장소 구성 | 완료 |
| 11/10–11/16 | SIM TELEMETRY 송신, C++ UDP 수신·헤더 파싱, CRC 단위 시험, STP(TC-COM) 초안 | 완료 (PR #1, #2) |
| 11/17–11/23 | 검증 규칙 9단계 완성, 링크 상태 판정, seq 유실률, cmd 시뮬 수신부, cppcheck 적용 | 완료 (PR #3~#9, 독립 리뷰·리팩터링 포함). 이어서 SRS·ICD v0.2, SDD 초안, ADR-003(PR #10), thermos·interrogate 검증과 출력 경로 수정·추적성 정리·구조 개편(PR #11~#13). 11/11 기준 일정보다 앞섬 |
| 11/24–11/30 | GW → HMI WebSocket 중계(Boost.Beast 전환 포함), HMI 뼈대(지도, 상태 패널) | 완료: WebSocket 중계 (PR #16), HMI 뼈대 (PR #19, 독립 리뷰 8차. 연결 감시·재접속·신선도 REQ-HMI-006, 수신 검증 REQ-HMI-007 신설). 이 과정에서 병합 기준을 정함(3장) |
| 12월 1–2주 | COMMAND/ACK 재전송, HEARTBEAT·Failsafe, 경고 체계, PostgreSQL 로그 | 완료: COMMAND/ACK 재전송(PR #24), SIM HEARTBEAT·Failsafe와 한 프로세스 통합(PR #36, 리뷰 2차), HMI 명령 패널(PR #35, 리뷰 4차, 4차는 사용자 예외 허용), STP 이름 검사 REQ ID 하나 규칙(PR #34). 이 단계부터 브랜치별 세션 병렬 개발 + 조율 세션의 리뷰 순환으로 진행. 병렬 라운드 1(11/25~26): SRS v0.9 규격 빈칸 확정(PR #48) 뒤 HMI 경고 체계(PR #49, 리뷰 1차)와 GW PostgreSQL 로그(PR #50, 리뷰 3차) 완료. 이어서 경로점 규격(SRS v0.13·ICD v0.16, PR #60, STANDBY 기동 #39 결정) 뒤 병렬 라운드 2(11/27~28): HMI 경로점 표시(PR #62, 리뷰 1차)와 SIM ROUTE 송신·GW 중계·STANDBY 기동(PR #63, 리뷰 2차) 완료. 병렬 라운드 3(11/29): smoke 경로점 DOM 확인(PR #71, 리뷰 1차, #64 종료)과 DET 연결 규격 빈칸 확정(PR #70, 리뷰 3차. 2차에서 같은 전제의 결함이 이어져 디코드를 판정 앞으로 옮기는 재설계) 완료 |
| 12월 3주 | DET 연결, 영상 오버레이, 지연 측정 → MVP 완성 | 규격 확정(SRS v0.17·ICD v0.20·ADR-004, PR #70). 병렬 라운드 4(12/2, 일정보다 앞당김): DETECTION codec·DET 노드(PR #74, 리뷰 2차)와 HMI 영상 패널·매칭·지연·DET 경고(PR #75, 리뷰 2차, 리뷰 중 ICD v0.21~v0.22 디코드 상한 개정) 완료. 이어서 smoke DET 통합(PR #81, STP v0.45~v0.46)과 지연 실측(스텁 기준선 STR 2장, TBD-01은 모델 적용 뒤로, ICD 8.1 HMI 의무 #79) |
| 12월 4주 | README, 시연 영상, 포트폴리오 PDF, STR·RTM 정리 | 진행: README 개편과 실행·시험 안내 분리(PR #85), RTM 생성 스크립트(12/7), #51 한계 유지 결정(PR #94), STR 1장 MVP 기준선 시험 결과(12/30) |

## 6. 바로 다음 할 일

1. 12월 4주: 00_overview·CHANGELOG, 시연 영상, 포트폴리오 PDF. 탐지 모델을 꽂으면 `hmi/e2e/latency.mjs`로 다시 재 TBD-01·TBD-02 확정
2. 후속 이슈
   - GW: #25(명령 대기 목록 상한), #26(명령 코드 정리), #28(ACK seq), #29(repeated 로그), #30(io 스레드 지연 시 판정 순서), DB 로그 #54(저장 지연 진단)·#55(LineSink·DbSink 공용 워커)·#56(dblog 정리)·#57(저장 불가 행 뒤 지연, 사용자 결정으로 유지)·#58(재접속 알림·상태 구조)
   - HMI: #23(재설정 창 안 SIM 재시작 궤적), #37(송신 판정 위치·시험 중복), #44(같은 종류 경고 정밀도·결과 미확인 상한), #65(route 스트림만 끊길 때 흐림), #66(MapView 경로점 prop 구조), #67(IF-03 시험 픽스처 공용화), #72(smoke 경로 점선·번호별 좌표), #78(영상 경로 구조·시험 하네스), #84(IF-04 격리 의무를 onmessage 밖 메인 스레드 작업까지, 표시 늦음 상한 시험)
   - SIM: #40(구조 정리), #42(날짜변경선), #68(ROUTE 구조 정리)
   - DET: #77(VideoServer 세션·접속 관리, FrameSource, SIM과 중복 코드), #82(원격 HMI 배치 프레임 건너뜀 실측, SIOCOUTQNSD)
   - 시험·도구: #17, #18, #31(통합 시험 헬퍼), #38(smoke 정리), #41(불안정 시험: sim 쪽은 PR #92, 통합 시험 첫 실행 1건은 미재현), #43(REQ ID 예외 위치 검사), #88(rtm·check_stp 표 해석 중복), #76(이미지 해제 시험의 REQ-HMI-008 대응)
   - 문서: #53(TBD-04 확정 시점), #93(STP 2.2 시계 주입 예외에 SIM 실제 소켓 시험)

---

## Agent skills

### Issue tracker

작업 티켓은 GitHub Issues(`PuniPaw/ugv-control-hmi`)에서 관리한다. See `docs/agents/issue-tracker.md`.

### Triage labels

기본 다섯 라벨(`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`)을 그대로 쓴다. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: 루트 `GLOSSARY.md` + `docs/adr/`. See `docs/agents/domain.md`.

### PR 리뷰

PR 독립 리뷰는 새 세션에서 `/review-pr <PR 번호>`로 실행한다 (`.claude/skills/review-pr/`). 위험도 등급별 리뷰 조합, 지적 구분(제품 동작 / 시험·도구·문서)과 병합 판정(3장 "병합 기준"), PR 코멘트 양식이 들어 있다.

### 병렬 개발

여러 브랜치를 별개의 세션에서 동시에 개발할 때는 `/parallel-dev [작업 목록]`으로 조율 세션을 시작한다. 규칙과 이유는 `docs/agents/parallel-dev.md`.

### 구현 세션 시작 (pstack poteto-mode)

구현 작업(`feat/...`, `fix/...` 브랜치) 세션은 다른 일보다 먼저 Skill 도구로 `pstack:poteto-mode`를 실행한다. 첫 메시지가 `/pstack:poteto-mode`로 시작하면 이미 실행된 것이므로 다시 실행하지 않는다. `/review-pr` 리뷰 세션과 `docs/...` 문서 작업은 대상이 아니다. poteto-mode와 이 문서가 다르면 이 문서를 따른다 (답변 언어, 커밋 형식, 병합 기준).
