# 소프트웨어 설계 기술서 (SDD)

| 항목 | 내용 |
|---|---|
| 문서번호 | UGVC-SDD-001 |
| 시스템 | AI 표적 탐지 기반 UGV 원격 관제 시스템 (가칭 UGVC) |
| 버전 | v0.10.16 (초안) |
| 작성일 | 2026-11-11 |
| 관련 문서 | UGVC-SRS-001 v0.18, UGVC-ICD-001 v0.23, UGVC-STP-001 v0.56, ADR-001, ADR-002, ADR-003, ADR-004 |

## 개정 이력

| 버전 | 날짜 | 변경 내용 |
|---|---|---|
| v0.1 | 2026-11-11 | 최초 작성. GW 모듈 구조, 수신 처리 흐름, 링크 상태도, 스레드·시간 구조, 명령 재전송 설계안 |
| v0.1.1 | 2026-11-11 | 5장 출력 구조 변경: stdout·stderr 모두 `LineSink`(출력 전용 스레드)로. O_NONBLOCK 비동기 쓰기가 `2>&1`에서 stderr를 고장 내던 문제(interrogate 검증) 반영 |
| v0.1.2 | 2026-11-11 | 링크 전이를 콜백(`ILinkTransitionSink`)이 아니라 반환값으로: `LinkMonitor`는 `LinkChange`를 반환하고, `Gateway`가 송신원을 붙여 모으면 `app`이 `take_transitions()`로 꺼낸다. `link`가 `ingress`를 몰라도 된다. 1Hz 상태 보고는 순수 함수 `if03::snapshot` |
| v0.1.3 | 2026-11-11 | 5장 WebSocket(IF-03) 세션 구조와 IF-03 발행 경로 (ADR-003 구현, REQ-COM-008). 느린 HMI 연결 종료, 세션 상한, accept 재시도 (PR #16 리뷰). 지연 상한(ping/pong), 세션 상한 경쟁 조건 (PR #16 2차 리뷰). ping 응답 기한을 실제 2.0s로(idle_timeout = 4s), 종료 사유 기록 (3차 리뷰). 관련 문서 버전 갱신 |
| v0.2 | 2026-11-12 | 8장 HMI 구조 신설 (뼈대: IF-03 수신, 상태 갱신, 재접속, 신선도, 지도·상태 패널). 미정 사항은 9장으로 |
| v0.2.1 | 2026-11-12 | 8장 PR #19 리뷰 반영: 신선도·경과 시간을 연결별 시계 기준선으로 상대 판정, GPS_VALID 없는 위치 무시, 궤적 구간 분리와 조각 그리기(실측 근거), 접속 5s·무수신 4s 제한, 표시 정책을 순수 함수 `view.ts`로, 파서 열거값을 `as const` 배열 하나에서 |
| v0.2.2 | 2026-11-12 | 8장 PR #19 3차 리뷰 반영: 연결 범위 상태를 `session`으로 묶고 연결 이벤트를 판별 유니온으로, 늦은 도착 5초 → 재접속(기준선 재설정), stats 없는 연결 2초 → 지연, GPS 무효 10표본부터 궤적 분리, 파서 범위를 ICD 6장 그대로, 궤적 그리기 연산을 `trackSync.planDraw`가 냄, 폐기 수 경로 `receiveText` |
| v0.2.3 | 2026-11-12 | 8장 PR #19 4차 리뷰 반영: `HmiController`(연결 + 상태 + 주기 판정 한곳), 기준선 재설정은 `GwConnection.resync()`(실패로 세지 않음, 연결 끊김 표시 없음), `ConnView` 판별 유니온, 늦음 판정 `isLate` 하나, 궤적 구간 판정 `samplesSinceFix` 하나, 지도 `data-drawn-points`는 실행한 연산으로 셈, 옛 이름 정리 |
| v0.2.4 | 2026-11-12 | 8장 PR #19 5차 리뷰 반영: 접속 시도 이유 `cause`(first·retry·resync), 연결 이벤트 반영은 `HmiController`가(state/는 net/을 모름), 재설정은 궤적을 끊지 않음(`resyncStarted`), 화면 판정 `present()` 하나에 시계 하나, 재접속 카운트다운은 단조 시계, 지도 점 수는 Leaflet 레이어에서 셈, 배너 목록 |
| v0.2.5 | 2026-11-12 | 8장 PR #19 6차 리뷰 반영: 재설정 접속이 1초 넘게 걸리면 궤적을 끊음(`RESYNC_TRACK_GAP_MS`), 재설정 시계는 stats에서만 시작, 상태 패널 문구까지 `present()`에(`LinkRow`·`VehicleRows`), 컨트롤러가 `onChange(View)`로 넘김, 접속 이유 타입을 `model/connection.ts` 하나에, 지도 점 수는 개발 서버 전용 훅으로 |
| v0.2.6 | 2026-11-12 | 8장 PR #19 7차 리뷰 반영: 궤적 끊김을 접속 시간(`RESYNC_TRACK_GAP_MS`, 삭제)이 아니라 텔레메트리 seq 간격으로 판정(`lastTelemetrySeq`), 상태 패널은 `Presented`만 받음(폐기 수 포함), 시연 점검 훅 정리 |
| v0.2.7 | 2026-11-12 | 8장 PR #19 8차 리뷰 반영: 궤적 상태를 `lastFixSeq` 하나로(`samplesSinceFix`·`lastTelemetrySeq` 삭제, 상수 이름 `NO_FIX_GAP_SAMPLES`), 같은 seq 재수신 무시, seq 역행 설명 |
| v0.3 | 2026-11-14 | 6장 명령 재전송을 설계안에서 구현으로(REQ-CMD-002·003·005·006): `CommandTracker`(대기 목록·이벤트 variant), IF-03 `command` 경계 파서, SIM `CommandResponder`. 2장 모듈 표에 반영 |
| v0.3.1 | 2026-11-14 | 6장 PR #24 1차 리뷰 반영: cmd_id 시작값(시각), req_id 규칙(`recent_`, `reject`, `CommandIgnored`), 예정 시각 기준 재전송, ACK의 규칙 ⑨ 제외, `CommandRequest`를 gateway 소유로(if03 → gateway 한 방향) |
| v0.3.2 | 2026-11-14 | 6.1 PR #24 2차 리뷰 반영: `reject`가 거절한 req_id를 `recent_`에 남김(`request` 없음), 판정이 1.0s 이상 늦으면 `due = now + 1.0s`, ACK는 유실 계산에서도 제외. 형식 오류 응답 주체(`app` → `CommandTracker`)와 유효 ACK 검증 범위(①~⑧) 문구 정정 |
| v0.3.3 | 2026-11-14 | 6.1 PR #24 3차 리뷰 반영: 거절 기록을 `rejected_`로 분리(상한 따로), 늦은 판정 규칙 `due = max(due + 1.0s, now + 1.0s − kJudgePeriod)`, `kJudgePeriod`를 tracker 헤더로. 관련 문서 버전 갱신 |
| v0.4 | 2026-11-20 | 6.2 SIM을 한 프로세스로(`python -m ugvc_sim`, 단일 스레드): 순수 `Simulator`(차량 상태 + HEARTBEAT 감시 + 명령 처리, 시각 주입), 명령을 주행 모사에 반영(`apply_command`), Failsafe 진입·해제(REQ-SAFE-001·002, ICD v0.15 6.5). `CommandResponder`·`telemetry_sender`는 `Simulator`·`app`으로 대체. 2장 그림, 7장 표 |
| v0.4.1 | 2026-11-20 | 6.2 PR #36 1차 리뷰 반영: `app`은 송신 OSError를 기록만 하고 계속 돎(GW 주소는 시작 때 한 번 해석), 한 주기 넘게 늦으면 몰아 보내지 않음, 두절 중 STOP은 `execute = None`, 경과 시간은 처리 시각 기준이라는 한계, 시작 상태(명령 없이 MISSION 주행)는 시연용 선택. 6장 시퀀스의 SIM 처리 이름 정정 |
| v0.4.2 | 2026-11-23 | 6.2 PR #36 2차 리뷰 반영: 주기 중간에 받은 명령은 그때까지 이전 상태로 진행한 뒤 적용, 수신 오류는 실패 시작에만 기록하고 소켓이 없어진 오류(EBADF·ENOTSOCK)는 종료, 시작 시 설정 오류 검사(루프백 바인드에 외부 GW, 이름 해석의 UnicodeError, `--rate`는 유한한 0 초과 1000 이하) |
| v0.5 | 2026-11-20 | 8.6 HMI 명령 패널 신설(REQ-CMD-001·004, 이슈 #27): 확인 절차 `draft`, 보낸 명령 상태(PENDING·UNCONFIRMED·DONE), 연결이 끝나면 결과 미확인으로 두고 자동 재송신하지 않음, 다시 보내기는 확인 후 새 req_id, 송신 가능 판정 `commandBlock`, `cmd_result` 경계 파서. 8.1 모듈 표, 8.2, 시험 절을 8.7로 |
| v0.5.1 | 2026-11-20 | 8.6 PR #35 1차 리뷰 반영: 차량 링크는 이 연결에서 받은 link_status로만 판정(`session.vehicleLinkSeen`, 재접속 직후 이전 값으로 보내지 않음), 기준선 재설정은 명령을 끊김으로 다루지 않고 결과 기한(첫 송신 + 5s, 단조 시계)이 지나야 결과 미확인, IF-03 끊김이면 확인 단계를 닫음, 다시 보내기 판정 `canRetry` 하나(결과 대기 중·이미 다시 보낸 명령 제외)와 경고 문구, 결과 대기 중 명령은 기록 상한으로 밀리지 않음, 경로점 입력은 소수 7자리까지, 브라우저 소켓은 OPEN이 아니면 송신 실패, TIMEOUT은 attempts 4만. GW 미연결 차단 근거, 남는 위험(STALE 중 판정) |
| v0.5.2 | 2026-11-20 | 8.6 PR #35 2차 리뷰 반영: 행별 다시 보내기와 결과 기한(5s)을 없앰. 두 차례 결함(늦은 결과 뒤 다시 보내기 확인으로 이중 실행, 기한이 GW 늦은 판정·IF-03 지연보다 짧음)이 "시간 기준으로 다시 보내기를 연다"는 같은 전제에서 나왔기 때문. 명령 상태는 메시지·연결 이벤트로만 바뀌고(결과 미확인은 IF-03 끊김만), 결과 대기는 경과 초로 표시. 다시 시도는 새 명령의 확인 절차이며, 같은 종류 명령이 결과 전이면 확인 단계가 경고하고(STOP 제외) 그 명령의 결과가 오면 확인 단계를 닫음 |
| v0.5.3 | 2026-11-23 | 8.6 PR #35 3차 리뷰 반영: 기준선 재설정도 명령은 끊김과 같이 다룸(`connectionEnded`: 결과 대기 → 결과 미확인, 확인 단계 닫힘). 버린 적체 안의 cmd_result를 잃으면 영원히 결과 대기로 남던 결함을 고침. 결과를 잃는 두 경우(끊김, 재설정의 버린 적체)를 나눠 적음. 같은 종류 경고는 그 종류의 가장 최근 명령만 봄. v0.5.2에서 설계 본문에 있던 행별 다시 보내기의 이력 문단은 개정 이력(v0.5.2 행)에만 둠 |
| v0.5.4 | 2026-11-23 | 8.6 PR #35 4차 리뷰 반영: 같은 종류에 결과 대기 명령이 있으면 그것을 경고(더 새 명령의 결과로 숨기는 것은 오래된 결과 미확인뿐), "한 번만 보냄"을 "새 연결에 지난 결과를 스스로 다시 보내지 않음"으로, 8.2 재설정 서술(명령도 `connectionEnded`). `main`(PR #36) merge로 이 PR의 이력 행을 v0.5~v0.5.3으로 다시 매기고 관련 문서(SRS v0.8, ICD v0.15, STP v0.26) 갱신. 8.7 시연 점검은 한 프로세스 SIM 사용 |
| v0.6 | 2026-11-25 | 8.7 HMI 경고 체계 신설(REQ-HMI-003·004, SRS v0.9 표 3-1·3-2): 조건 집합 `alertConditions`(기존 판정이 입력)와 수명 규칙 `reconcile`·`acknowledge`(순수 함수), 명령 결과 경고는 풀리지 않음, 등급별 자리와 확인 버튼, 차량 LOST 경고 2.0s 구성. 탐지 노드 조건·신규 표적은 DET 연결 주로 미룸. 받은 적 없는 링크 상태는 LOST가 아니라 `null`(8.3). 8.1 모듈 표, 8.4 마지막 항목, 시험 절을 8.8로, 9장 REQ-HMI-004 측정 행 정리 |
| v0.6.1 | 2026-11-25 | 8.7 PR #49 1차 리뷰 반영: GW 연결 분류를 `view.ts`의 `gwHealth()` 하나로 모아 배너와 경고가 같이 씀(8.4 문구를 실제대로), 확인 가능 여부를 술어 하나(`canAcknowledge`)로, WARNING·CAUTION을 한 띠에 두고 위아래로 나눈 것을 위치 구분으로 보는 근거, GW 재시작 직후 재접속하면 차량 LOST가 잠깐 떴다가 해제됨으로 남는 한계(이슈 #51). 관련 문서 SRS v0.10 |
| v0.7 | 2026-11-25 | 5.1 DB 로그 저장 신설(REQ-LOG-001·003): 9장 미정 "PostgreSQL 저장 방식"을 비동기(전용 DB 스레드, `DbSink`)·트랜잭션 배치(최대 500행)로 확정. 클라이언트 libpq(근거), 스키마(`telemetry`·`detection`·`event`, 인덱스), `--db` 접속 설정, 상한 5000건과 원인별 버림 계수(queue_full·db_down·write_error), 재접속 0.5s→5s(`ReconnectSchedule`, 시계 주입). 2장 모듈 표에 `dblog`, 5장 스레드 수, 6.1 명령 이벤트 저장(`CommandSent`에 WAYPOINT 좌표), 7장 표 |
| v0.7.1 | 2026-11-25 | 5.1 PR #50 1차 리뷰 반영: 저장 실패를 연결 오류와 데이터 오류(`WriteError::Kind`)로 나눔. 행 하나가 거절돼도 연결을 버려 같은 배치의 유효 기록을 잃던 결함 때문에, v0.7의 트랜잭션 배치를 행마다 자동 확정(`synchronous_commit=off`)으로 바꾸고 데이터 오류는 그 행만 `rejected`(새 원인)로 셈. 접속 기본값 `client_encoding=UTF8`. 연결을 잃으면 그 행 `write_error`, 나머지 `db_down`, 재접속은 바로. 알림은 종류 있는 `DbNotice`(문구는 io 스레드), 사유가 바뀌면 다시 알림, 종료 때 남은 기록 계수와 마지막 보고, DB 스레드 예외 처리. 스키마 생성 권한, 접속 시간 상한의 한계, `write_error` 의미, req_id 없는 거부 메시지는 DB에 남지 않음을 적음 |
| v0.7.2 | 2026-11-26 | 5.1 PR #50 2차 리뷰 반영(사용자 결정: 저장 실패의 종류를 가르는 판단을 없앰): v0.7.1의 연결·데이터 오류 분류(`WriteError::Kind`)와 `rejected` 원인을 지움. 분류가 1·2차 결함의 같은 전제였다(2차: 연결이 살아 있는 실패를 모두 행 거절로 봐 테이블 삭제 뒤 회복하지 못함). 어떤 실패든 그 행만 `write_error`로 세고 대기열을 둔 채 다시 접속(`open()`이 DDL·prepare를 다시 해 DB 상태 문제가 풀림). 연결 상태 Down·Reconnecting·Up, 저장 한 번 없이 또 실패하면 재접속 간격, 한 행씩 꺼내는 루프(`max_batch` 삭제), `close()`가 저장 중 행도 세고 두 번째 호출은 바로 돌아옴, 예외는 `Stopped`, 종료 때 최종 누계 줄. SRS v0.11 REQ-LOG-003 |
| v0.7.3 | 2026-11-26 | 5.1 PR #50 3차 리뷰 반영(동작 변경 없음): 저장 불가 행이 이어질 때 뒤 기록이 늦어지고 그사이 종료하면 `db_down`이 되는 한계(사용자 결정으로 유지), 간격은 접속 실패로 늘어난 값을 첫 저장까지 이어 받음, 다시 접속에 실패하면 DB가 살아 있어도 대기열을 `db_down`으로 버림(예: conninfo의 `statement_timeout`과 잠금), `db_down`도 잃은 수의 상한(종료 때 저장 중 행), 재접속마다 `db connected` 알림. SRS v0.12 |
| v0.8 | 2026-11-27 | 8장 HMI 경로점 표시(SRS v0.13 REQ-HMI-001, ICD v0.16 7.1 `route`): 8.1 모듈 표(`parseIf03`의 `route`, 상태 `route`, 화면 판정 `RouteView`, `MapView`), 8.2 route 검증(32개 이하, 좌표 범위, 하나라도 틀리면 메시지 전체 폐기), 8.3 마지막 경로 보관(연결 범위가 아님: 끊김·LOST 뒤 이전 값, 새 route에서만 배열 교체), 8.5 경로점 그리기(전용 pane, 번호 마커·점선, 첫 점 강조, 흐림은 차량 마커와 같은 범위, 화면 속성), 8.8 시험 |
| v0.8.1 | 2026-11-27 | 8.3·8.5 PR #62 1차 리뷰 반영: 연결 범위에 `routeSeen`(이 연결에서 route를 받았는지)을 두고, 받기 전에는 이전 연결의 경로를 흐림(재접속·기준선 재설정 직후 사라진 경로가 현재 값처럼 보이던 결함). 지금 향하는 점 마커는 `zIndexOffset`으로 맨 위에, 흐린 경로로 마운트될 때 pane 클래스를 바로 설정 |
| v0.9 | 2026-11-27 | 경로 보고(SRS v0.13 REQ-CMD-007·REQ-SAFE-003, ICD v0.16 6.6·7.1 `route`, PR #62가 먼저 병합되어 이 PR의 v0.8을 v0.9로 다시 매김). 6.2 SIM: STANDBY 기동(v0.4의 "시연용 MISSION 시작"과 상태도의 시작 전이를 바꿈, 경로 없는 MISSION 직진 삭제), 경로가 32개면 WAYPOINT는 REJECTED_STATE, `RouteReporter`(바뀌면 그 처리 안에, 1.0s 예정 시각마다, 루프가 ROUTE 예정 시각에도 깨어남), `to_route`. 5장 GW: ROUTE를 IF-03 `route`로 중계하고 접속 직후 상태에는 넣지 않음, 5.1 ROUTE는 DB에 저장하지 않음. 2·3장 모듈 표와 `Message`에 `Route` |
| v0.9.1 | 2026-11-27 | 6.2 PR #63 1차 리뷰 반영: `Simulator.route(now)`가 Failsafe 조건을 먼저 평가(1Hz ROUTE가 두절 3.0s 시각에 낡은 경로를 한 번 더 보내던 결함), `app.run`은 사건 하나를 처리한 뒤 `report_route`를 한 곳에서만 부름, TELEMETRY·ROUTE 예정 시각은 공용 `Schedule`(v0.9의 "절대 시각 `t0 + k × 0.1s`" 문구를 실제 구현인 예정 시각 누적으로 고침, 1Hz가 먼저 오면 TELEMETRY가 1 ms까지 늦을 수 있음) |
| v0.9.2 | 2026-11-27 | 6.2 PR #63 2차 리뷰 반영: Failsafe를 먼저 평가하는 메서드에 `route(now)`, 수신 시간 초과·오류 뒤에는 기다린 뒤의 시각으로 판정(빈 ROUTE는 기한 뒤 최대 0.1s), TELEMETRY가 1Hz보다 드물 때 빈 ROUTE가 FAILSAFE TELEMETRY보다 먼저 나가는 한계, `Schedule`은 주기를 받음 |
| v0.10 | 2026-12-02 | HMI 영상 연결(SRS v0.17 REQ-AI-001·002, REQ-HMI-008, REQ-PERF-002, ICD v0.20 8장). 8.8 신설: IF-04 경계 검증 `parseFrame`(규칙 1~3), 순수 매칭 `state/video.ts`(짝 (frame_id, capture_ts), 결과 대기 32·보류 8·디코드 중 2, 도착 순서 `order`, 버림과 폐기 구분, 0.5s 기한은 50ms `videoTick`), 영상 상태, 박스 비율, 최근 10s 지연 p50·p95, 디코드·이미지 해제 주입, 영상 패널은 지도 위에 겹침. 연결 클래스를 IF-03·IF-04 공용 `WsConnection`(`net/wsConnection.ts`, 받은 메시지를 그대로 넘김)으로. 8.7: 탐지 노드 링크 LOST(CAUTION)·DEGRADED(ADVISORY), 신규 표적 `NEW_TARGET:<class>`(HMI 수신 시각 1.0s, `classSeenAt`) 추가, "이번 범위 밖" 문단 삭제. 시험 절을 8.9로. 9장 영상·탐지 매칭 버퍼 행 삭제 |
| v0.10.1 | 2026-12-02 | PR #75 1차 리뷰 반영(ICD v0.21): 8.8 디코드 중 상한은 실제 디코드에 건다. 2개면 새 디코드를 시작하지 않고 디코드 대기(가장 최근 1개)에 두었다가 하나 끝나면 시작한다(전에는 도착마다 디코드를 시작하고 상태에서만 가장 앞을 버려, 디코드가 200ms를 넘으면 한 장도 표시되지 않음). 순수 전이가 시작할 디코드를 돌려주고(`Step.decode`) 영상 경로 `app/videoFeed.ts`(`VideoFeed`: 영상 연결, 상태, 디코드, 이미지 해제)가 그것만 시작한다. 경과 판정(보류 0.5s, 영상 수신 없음 1.0s, 지연 창 10s)은 단조 시계, 지연 값만 벽시계. `stop()`은 화면의 마지막 이미지도 해제. 첫 접속 중 "영상 접속 중"의 근거. 캔버스는 표시 프레임의 이미지가 바뀔 때만 그림. `receiveText` 삭제(시험 도우미로) |
| v0.10.2 | 2026-12-02 | PR #75 2차 리뷰 반영(ICD v0.22): 8.8 닫힌 연결의 진행 중 디코드도 상한에 셈(`orphans`), 동기로 throw하는 decode도 실패로 끝냄, 표시 간격 문구를 평균과 짝지어 끝나는 동작으로 바로잡음(D > 1s면 틈에 영상 수신 없음), 다시 그리기는 `watchShownImage`(다중 소스 watch), `videoStopped`·`idleFeedView`. 8.3 폐기 문단을 `receiveMessage()`로 |
| v0.10.3 | 2026-12-02 | 10장 DET 구조 신설(SRS v0.17 REQ-AI-004·005, ICD v0.20 6.2·8.1·8.2, ADR-004): 한 프로세스(`python -m ugvc_det`, asyncio 단일 스레드), 탐지기 자리(`Detector.detect`)와 그 밖의 송신 규칙(`to_detection`), frame_id만으로 정하는 스텁 패턴(5s 주기), 미리 만든 JPEG 50장(실행에 Pillow 불필요), IF-04 서버(HMI별 최신 1프레임, 접속 수 4는 TCP 수락부터, ping 판정 `PingJudge`). 1장 범위·2장 모듈 그림에 DET 추가 |
| v0.10.4 | 2026-12-02 | 10장 PR #74 1차 리뷰 반영: 10.5 송신 태스크는 앞 프레임이 DET를 다 떠난 뒤(라이브러리 송신 버퍼 + 커널 송신 큐 SIOCOUTQ가 0)에만 슬롯에서 꺼냄(기본 버퍼에 수 초 분량이 쌓여 느린 HMI가 옛 프레임을 받고 ping이 밀려 끊기던 결함), DET 안에 머무는 늦음의 상한과 한계(HMI 쪽 수신 버퍼), 끊김 사유에 거절(404·503)·핸드셰이크 미완료·close code·`server shutdown`, `stop()`은 남은 연결을 바로 끊음, 두 번째 신호는 바로 종료. 10.2 반올림 전에 값을 잘라 넘침이 없음. 10.6 실제 소켓 시험은 판정 주기·대기 함수만 주입 |
| v0.10.5 | 2026-12-02 | 10.5 PR #74 2차 리뷰 반영: 늦음 상한의 한계를 사실대로(HMI가 메시지를 늦게 비우면, 예: 브라우저 `onmessage`가 메인 스레드를 막으면 HMI 쪽에 옛 프레임이 쌓이고 ping이 밀려 끊김. 실제 Chromium 측정 인용, HMI 쪽 요구는 이슈 #79), 다른 PC의 HMI는 프레임마다 RTT·지연 ACK가 더해짐, 닫힌 소켓은 커널 큐를 보지 않음, 종료로 끊은 핸드셰이크 중 연결의 사유는 `server shutdown`, 두 번째 신호는 종료 코드 128 + 신호, 송신 대기도 주입한 대기 함수 |
| v0.10.6 | 2026-12-02 | 8.9 시험 "화면": 시연 점검이 DET(`python3 -m ugvc_det`)도 띄운다. 1단계는 DET 없이, 1b단계에 그 IF-04 포트로 DET를 띄워 영상·박스(스텁 패턴)·신규 표적·탐지 지연을, 마지막 단계에 DET를 멈춰 탐지 노드 LOST와 영상 연결 끊김을 확인(STP v0.45) |
| v0.10.7 | 2026-12-04 | 10.5 한계 두 항목을 실측으로 갱신: HMI가 메시지를 늦게 비우는 경우는 ICD 8.1(v0.23) HMI 의무와 TC-HMI-008-16(이슈 #79), 지연 ACK는 별도 네트워크 네임스페이스 실측(STR 2장, 건너뜀 0)과 남은 원격 배치(이슈 #82). 9장 TBD-01은 탐지 모델 적용 후 |
| v0.10.8 | 2026-12-07 | 7장에 RTM 생성 `tools/rtm.py`(SRS 표·STP TC 표·실제 시험 목록 → `docs/06_RTM.md`와 README 시험 수 행, `--check`) |
| v0.10.9 | 2026-12-08 | PR #86 1차 리뷰 반영: 관련 문서 버전 갱신(STP v0.49) |
| v0.10.10 | 2026-12-08 | 관련 문서 버전 갱신(STP v0.50) |
| v0.10.11 | 2026-12-08 | 관련 문서 버전 갱신(STP v0.51) |
| v0.10.12 | 2026-12-08 | 8.9 시험 "화면": 시연 점검 2단계가 텔레메트리 화면 반영 지연(REQ-PERF-001)을 잰다. 상태 패널 차량 섹션의 `data-seq`(`present().vehicle.seq`)는 실측이 화면에 나온 텔레메트리를 알아보는 데 쓴다. 관련 문서 STP v0.52 |
| v0.10.13 | 2026-12-08 | 관련 문서 버전 갱신(STP v0.53) |
| v0.10.14 | 2026-12-09 | 관련 문서 버전 갱신(STP v0.54) |
| v0.10.15 | 2026-12-09 | 관련 문서 버전 갱신(STP v0.55) |
| v0.10.16 | 2026-12-30 | 8.7 한계(이슈 #51)를 사용자 결정으로 MVP에서 유지한다고 적음. 고치려면 SRS 표 3-1 "GW가 첫 패킷 전이라 보고한 LOST도 LOST다"를 바꿔야 함. 관련 문서 버전 갱신(STP v0.56) |

---

## 1. 범위

이 문서는 통신 게이트웨이(GW, C++17)의 내부 구조를 중심으로, 각 요구사항이 어느 모듈에서 어떻게 구현되는지 설명한다. SIM(Python)은 6.2, DET(Python)는 10장, HMI(Vue 3 + TypeScript)는 8장에서 다룬다.

## 2. 모듈 구조

```mermaid
flowchart LR
    subgraph GW["gateway/ (C++17)"]
        codec["codec<br/>바이트·CRC·메시지"] --> ingress["ingress<br/>검증 ①~⑨"]
        core["core<br/>IClock·Periodic"] --> link["link<br/>링크 상태·유실률"]
        ingress --> gw["gateway<br/>Gateway·HEARTBEAT"]
        link --> gw
        gw --> if03["if03<br/>IF-03 JSON·command 파서"]
        if03 --> app["app<br/>소켓·타이머·출력·DB 저장"]
        gw --> app
        gw --> dblog["dblog<br/>DB 행·스키마·재접속 시각"]
        dblog --> app
    end
    subgraph PY["python/ · sim/ · detector/"]
        proto["ugvc_proto<br/>codec·check_frame"] --> sim["ugvc_sim<br/>Simulator·Failsafe·app"]
        proto --> det["ugvc_det<br/>탐지기 자리·스텁·IF-04"]
    end
    vectors[("testdata/vectors<br/>공용 바이트 벡터")] -.-> codec
    vectors -.-> proto
```

화살표는 "사용한다" 방향이다. 아래 모듈은 위 모듈을 모른다. `app`만 소켓(Asio)과 DB(libpq)를 쓰고, 나머지는 입출력이 없는 순수 로직이라 단위 시험으로 검증한다.

| 모듈 | 책임 | 주요 타입·함수 | 요구사항 |
|---|---|---|---|
| `codec` | big-endian 필드 직렬화, CRC-16, 헤더·메시지 encode/decode, 열거값 이름(`name_of`)과 범위 상수 | `encode_frame`, `decode_telemetry`, `encode_command`, `Telemetry`, `Detection`, `Route`, `Command`, `Ack`, `kMsg*` | REQ-QUAL-001, ADR-002 |
| `ingress` | 검증 규칙 ①~⑧(상태 없음), ⑨ seq 순서·유실(스트림별 상태), 폐기 원인 계수 | `check_frame`, `CheckedFrame{header, Message}`, `SeqTracker`, `ErrorCounters` | REQ-COM-001·002·005·006 |
| `core` | 시계 주입, 주기 작업 예정 시각 | `IClock`, `SystemClock`, `Periodic` | (시험 용이성) |
| `link` | 링크 상태 기계(송신원 하나), 10초 유실률 창 | `LinkMonitor`, `LinkChange`, `LossWindow` | REQ-COM-003·004·005 |
| `gateway` | 수신 처리 순서를 묶는 중심 객체, 송신원별 링크 전이 수집, HEARTBEAT 생성, 명령 재전송 추적 | `Gateway::on_datagram`, `Gateway::poll`, `Gateway::take_transitions`, `HeartbeatSender`, `CommandTracker` | REQ-COM-001~007, REQ-CMD-002·005 |
| `if03` | 정수 LSB → 공학 단위, IF-03 JSON 메시지 생성, HMI 명령 경계 검증 | `if03::telemetry`, `route`, `stats`, `link_status`, `cmd_result`, `parse_command` | ICD 7.1·7.2 |
| `dblog` | 유효 TELEMETRY·DETECTION과 이벤트(링크 전이, 명령)를 DB 행으로 변환, 스키마, 재접속 시각 | `Row`, `telemetry_row`, `link_row`, `command_row`, `schema_sql`, `ReconnectSchedule` | REQ-LOG-001·003 |
| `app` | UDP 수신·송신, 50ms 판정 타이머, stdout·stderr 출력(전용 스레드), DB 저장(전용 스레드, libpq), 명령행 옵션 | `GatewayApp`, `UdpReceiver`, `LineSink`, `DbSink`, `PgSession` | REQ-COM-007, REQ-SAFE-001, REQ-LOG-003 |

## 3. 수신 처리 흐름

datagram 하나는 `Gateway::on_datagram(source, bytes)` 한 번으로 처리된다. 송신원은 수신 포트로 정해진다 (15001 → VEHICLE, 15002 → DETECTOR).

```mermaid
flowchart TD
    rx["UDP datagram<br/>(수신 버퍼 1201B)"] --> chk{"check_frame<br/>규칙 ①~⑧"}
    chk -- "실패" --> cnt1["원인 계수 +1<br/>폐기"]
    chk -- "통과: header + Message" --> lost{"송신원 링크 상태<br/>poll 후 LOST?"}
    lost -- "예" --> rebase["그 송신원의 모든 스트림<br/>seq 기준값 재설정"]
    lost -- "아니오" --> seq
    rebase --> seq{"SeqTracker<br/>규칙 ⑨"}
    seq -- "역순·중복" --> cnt2["order +1<br/>폐기"]
    seq -- "통과: 유실 n" --> valid["rx_count +1, 유실 +n<br/>LossWindow 기록<br/>LinkMonitor.on_valid_packet"]
    valid --> out["std::visit(Message)<br/>→ IF-03 JSON 출력"]
```

설계 근거:

- **한 번만 디코딩한다.** 규칙 ⑦(길이)은 디코딩 성공 여부로 판정하고, 그 결과(`Message` = `std::variant<Telemetry, Detection, Ack, Route>`)를 ⑧과 출력이 그대로 쓴다. 원시 포인터를 넘기지 않으므로 수신 버퍼가 재사용돼도 안전하다.
- **규칙 ⑥⑦은 표 데이터다.** `InboundRule{msg_type, source, decode}` 표 한 줄이 "이 송신원이 이 메시지를 보내고, 이렇게 디코딩한다"를 뜻한다. 새 메시지는 표에 한 줄을 추가하고 `in_range` 오버로드 하나를 쓰면 된다. `std::visit`는 처리하지 않은 메시지 타입을 컴파일 오류로 알려 준다.
- **rebase는 ⑨ 직전에 한다.** 50ms 타이머가 아직 돌지 않았더라도 패킷 처리 직전에 링크 상태를 다시 판정하므로, LOST 후 첫 패킷이 항상 기준값이 된다.
- **폐기된 패킷은 링크 타이머를 갱신하지 않는다.** 링크 상태는 유효 패킷만 본다 (GLOSSARY "유효 패킷").

## 4. 링크 상태도

```mermaid
stateDiagram-v2
    [*] --> LOST: 시작 (이벤트 없음)
    LOST --> CONNECTED: 유효 패킷
    CONNECTED --> DEGRADED: 경과 ≥ 0.5s
    DEGRADED --> CONNECTED: 유효 패킷
    DEGRADED --> LOST: 경과 ≥ 1.0s
    CONNECTED --> LOST: 경과 ≥ 1.0s (판정이 늦은 경우)
```

- 상태는 "마지막 유효 패킷 이후 경과 시간"의 함수다. `LinkMonitor`는 매 판정마다 경과 시간으로 상태를 다시 계산하고, 직전 상태와 다를 때만 전이(`LinkChange`)를 **반환**한다 (`[[nodiscard]]`라 버리면 컴파일 경고).
- `Gateway`는 반환된 전이에 송신원을 붙여 `LinkTransition`으로 모은다. `app`은 `on_datagram`·`poll` 직후 `take_transitions()`로 꺼내 stderr 진단과 IF-03 `link_status`로 낸다. 콜백 인터페이스를 쓰지 않으므로 `link`는 송신원(`ingress`)을 모르고, 시험은 반환값만 보면 된다.
- 경과 시간은 `IClock::now()`(steady clock)로 잰다. 시스템 시각이 NTP 보정으로 바뀌어도 판정이 흔들리지 않는다. 기록용 시각만 `epoch_ms()`를 쓴다.
- 판정 지연은 최대 판정 주기(50ms)다. STP 2.2가 이를 허용 오차로 둔다.

## 5. 스레드·시간 구조

GW의 판정은 **단일 스레드 Boost.Asio `io_context` 하나**로 동작한다. 수신·판정·HEARTBEAT·WebSocket 세션이 모두 이 스레드에서 차례로 실행되므로 `Gateway`에는 잠금이 없다. 그 밖의 스레드는 stdout·stderr에 실제로 쓰는 `LineSink` 쓰기 스레드 2개와, `--db`를 줬을 때 PostgreSQL에 저장하는 `DbSink` DB 스레드 1개(5.1)뿐이다. 이들은 `Gateway` 상태를 만지지 않고 값(문자열, DB 행) 대기열만 공유한다.

| 이벤트 원천 | 주기 | 하는 일 |
|---|---|---|
| UDP 15001·15002 비동기 수신 | 도착 즉시 | `Gateway::on_datagram`, 유효 TELEMETRY·DETECTION·ROUTE를 IF-03 JSON(`route`는 ICD 7.1)으로 출력. ROUTE는 접속 직후 상태(`snapshot`)에 넣지 않는다: SIM이 1Hz로 보내 새 HMI도 1초 안에 받는다 |
| 판정 타이머 `steady_timer` | 50ms | `Gateway::poll`(링크 재판정) 후 전이 출력, `HeartbeatSender::poll`, `if03::snapshot`(stats·link_status 1Hz) |
| WebSocket 수신 대기·세션 (Boost.Beast, `app::WsServer`) | 도착 즉시 | HMI 접속 시 현재 stats·link_status 송신, HMI 메시지 수신(12월 명령 중계 전까지 기록만), IF-03 메시지 송신 (ADR-003) |

시간 관련 설계:

- **판정 타이머는 예정 시각 기준으로 다시 건다** (`expires_at(expiry() + 50ms)`). `expires_after(50ms)`로 걸면 처리 시간만큼 조금씩 밀려 HEARTBEAT 간격이 약 1003ms가 됐다. 지금은 실측 999.8~1000.1ms다.
- **1Hz 작업은 `Periodic`이 정한다.** 다음 예정 시각을 "예정 시각 + 1s"로 잡아 주기가 밀리지 않고, 호출이 늦어져도 밀린 횟수만큼 몰아서 내지 않는다.

**출력은 막히지 않아야 한다.** io 스레드에서는 어떤 블로킹 쓰기든 판정 주기와 HEARTBEAT를 함께 멈춘다. HEARTBEAT가 3.0초 끊기면 SIM이 Failsafe에 들어간다(REQ-SAFE-001). 그래서 io 스레드는 출력을 상한 있는 대기열에 넣기만 하고, 실제 쓰기는 다른 스레드가 한다.

| 출력 | 방식 | 넘칠 때 |
|---|---|---|
| stdout (JSON Lines) | `LineSink`: 전용 스레드가 블로킹 쓰기, 대기열 1000줄 | 새 줄을 버리고 stderr에 1Hz로 개수 보고 |
| stderr (진단: 링크 전이, 오류, 버림 보고) | `LineSink`: 전용 스레드가 블로킹 쓰기, 대기열 200줄 | 새 줄을 버리고 자리가 나면 개수 보고 |
| WebSocket (IF-03, HMI) | `WsServer`: 세션별 쓰기 대기열 1000개, 비동기 쓰기 (io 스레드), 동시 세션 8개, ping 응답 기한 2.0s | 그 세션의 연결을 끊고 사유를 stderr에 기록한다. HMI는 재접속해 현재 상태부터 받는다 |
| HEARTBEAT (UDP) | `send_to` (UDP는 막히지 않음) | 오류만 stderr에 보고 |
| PostgreSQL (DB 로그) | `DbSink`: 전용 DB 스레드가 libpq 블로킹 호출, 대기열 5000건 (5.1) | 새 기록을 버리고 원인별 개수를 stderr에 1Hz로 보고 |

- **읽는 쪽이 사라지면**(EPIPE) 그 뒤 줄은 모두 버린 것으로 센다. SIGPIPE는 무시해 프로세스가 죽지 않는다.
- **O_NONBLOCK 비동기 쓰기를 쓰지 않는 이유:** `dup`한 fd도 원래 fd와 열린 파일 설명(open file description)을 공유한다. 이전 구현은 여기에 O_NONBLOCK을 걸었고, `2>&1`로 같은 설명을 쓰는 stderr까지 non-blocking이 되어 읽는 쪽이 한 번 멈추면 `std::cerr`가 영구히 고장 났다(진단이 조용히 사라짐). 종료 후에도 터미널에 O_NONBLOCK이 남았다. 전용 스레드의 블로킹 쓰기는 fd 플래그를 바꾸지 않는다.
- **IF-03 발행은 한 곳이다.** `GatewayApp::publish`가 메시지를 한 번 직렬화해 `shared_ptr<const string>` 하나로 만들고, stdout `LineSink`와 모든 WebSocket 세션이 그 문자열을 공유한다. 그래서 HMI가 받는 메시지와 통합 시험이 읽는 stdout이 같다 (TC-COM-008-01).
- **느린 HMI는 메시지를 버리지 않고 끊는다.** 메시지를 골라 버리면 HMI 화면에 빈틈이 생긴 채 오래된 데이터를 계속 보여 주게 되므로, 연결을 끊어 HMI가 재접속해 현재 상태부터 받게 한다.
- **끊는 기준은 대기열이 아니라 시간이다 (ping 응답 기한 2.0s).** 처음에는 대기열(1000개)이 넘치면 끊었다. 그런데 2차 리뷰가 실측해 보니, 기본 소켓 버퍼에서는 커널 TCP 버퍼(송신·수신)가 텔레메트리 약 1만 8천~2만 개를 먼저 받아 두었다. 운용 속도(텔레메트리 10Hz + stats·link_status 약 14 msg/s)로는 대기열이 넘치기까지 약 20분이 걸려, 그동안 HMI는 수 분 지난 데이터를 받았다. 그래서 Beast의 WebSocket keep-alive를 지연 상한으로 쓴다. Beast는 `idle_timeout/2`마다 타이머를 돌려, 직전 틱 이후 받은 것이 없으면 ping을 보내고 다음 틱까지도 없으면 끊는다. `idle_timeout = 2 × 2.0s`로 두어 "ping 후 2.0s 안에 응답이 없으면 끊는다"가 되게 했다 (3차 리뷰: 처음에는 `idle_timeout = 2.0s`라 실제 기한이 ping 후 1.0s였고, 1.3s 주기로 답하는 HMI도 끊겼다). 아무것도 보내지 않는 HMI는 무응답 2~4s 사이에 끊긴다 (TC-COM-008-12). 읽지 않는 HMI는 쌓인 데이터 뒤의 ping을 읽지 못하므로 버퍼 크기와 무관하게 끊긴다 (TC-COM-008-11). ping에 1.6s 안에 답하는 HMI는 유지되고 5s 주기로 답하는 HMI는 끊긴다 (TC-COM-008-13·14). 응답 기한 2.0s는 REQ-HMI-004의 경고 표시 예산(2.0s)과 같은 값으로 잡았다. 무응답 탐지는 최대 4s가 걸리므로, HMI 쪽에서도 GW 메시지(1Hz stats)가 끊긴 것을 따로 감시해야 한다 (HMI 설계에서 다룬다).
- **끊을 때마다 사유를 기록한다.** `ws close: lag limit ...`, `ws close: queue full ...`, `ws close: closed by HMI`처럼 한 줄씩 stderr에 남긴다. 사후 분석에서 "GW가 뒤처진 HMI를 끊었다"를 구별할 수 있다 (3차 리뷰).
- **ping 판정이 잡는 것과 못 잡는 것.** Beast는 HMI에게서 받은 바이트가 무엇이든 대기 카운터를 0으로 되돌린다. 그래서 이 판정은 "소켓을 읽지 않고 아무것도 보내지 않는 HMI"만 잡는다. 1초마다 텍스트를 보내면서 읽지 않는 HMI는 10Hz 텔레메트리 아래 15초 동안 끊기지 않았다 (4차 리뷰). 화면 처리가 밀린 브라우저 HMI도 네트워크 계층이 pong을 보내므로 잡지 못한다. 그래서 데이터 신선도는 HMI가 `stats.ts`와 수신 시각으로 직접 감시하고 (ICD 7장), GW 쪽 보장은 TBD-04로 남긴다.
- **대기열 상한(1000개)은 메모리 상한으로 남긴다.** ping 판정보다 짧은 시간에 메시지가 몰리거나, 보내기만 하고 읽지 않는 HMI라면 대기열이 넘쳐 끊긴다 (TC-COM-008-06).
- **핸드셰이크 전 단계도 제한한다.** 업그레이드 요청은 `request_parser<empty_body>`로 헤더 4KB까지만 받고 본문은 받지 않는다. 헤더를 받는 중인 연결은 16개까지이며 넘으면 accept 직후 닫는다. 이전에는 기본 파서가 본문을 1MB까지 받아, 큰 본문을 붙인 요청 400개로 RSS가 4초 만에 5MB → 239MB가 됐다 (4차 리뷰). 지금은 같은 조건에서 5MB로 일정하다 (TC-COM-008-15).
- **메모리 상한:** 세션 8 × 대기열 1000 + 헤더 수신 중 연결 16 × 헤더 4KB (+ 수신 버퍼).
- **세션 상한은 핸드셰이크 중인 연결도 센다.** 상한 검사(HTTP 요청 직후)와 등록(핸드셰이크 완료 후) 사이에 다른 연결의 검사가 끼어들면, 동시에 16개가 들어올 때 대부분이 상한을 통과했다 (2차 리뷰, 20회 중 19회). 검사를 통과하는 순간 자리를 예약하고 핸드셰이크가 끝나면(성공·실패 모두) 예약을 푼다.
- **accept 오류는 100ms 쉬었다가 다시 받는다.** fd가 바닥나면(EMFILE) 곧바로 다시 받아도 같은 오류라, 즉시 재시도하면 CPU를 100% 쓰면서 아무 기록도 남지 않았다 (PR #16 리뷰). 오류는 stderr에 기록한다.
- **WebSocket 세션은 쓰기 스레드를 두지 않는다.** 소켓 쓰기는 Asio 비동기 쓰기(`async_write`)라 io 스레드를 막지 않는다. 멈춘 HMI는 TCP 버퍼가 찬 뒤 그 세션의 쓰기 완료가 오지 않을 뿐이고, 대기열 상한(1000개)이 메모리를 묶는다. 진행 중인 쓰기가 참조하는 문자열을 지우지 않도록, 세션이 닫혀도 대기열을 비우지 않고 `open_` 표시만 내린다.
- **종료:** 소멸 시 남은 줄을 쓰도록 최대 500ms 기다린다. 읽는 쪽이 멈춰 끝나지 않으면 기다리지 않는다(종료가 출력 때문에 막히지 않게).

검증:
- stdout을 아무도 읽지 않아도 40초 동안 HEARTBEAT 40개, 최대 간격 1.02s (`test_REQ_COM_007_heartbeat_continues_when_stdout_reader_stalls`)
- stderr 파이프가 가득 차 있어도 HEARTBEAT 계속 (`test_REQ_COM_007_heartbeat_continues_when_stderr_reader_stalls`)
- `2>&1` 파이프가 멈췄다 돌아와도 링크 전이·버림 보고가 나오고 fd 플래그가 그대로 (`test_diagnostics_survive_shared_pipe_stall`)
- stdout을 읽던 쪽이 닫혀도 버린 줄 보고 (`test_dropped_lines_reported_after_stdout_reader_closes`)
- `LineSink` 단위 시험: 막히지 않음, 쓴 줄 + 버린 줄 = 넣은 줄, EPIPE 계수, fd 플래그 불변

### 5.1 DB 로그 저장 (REQ-LOG-001·003)

`--db <접속 문자열>`을 주면 GW는 유효 TELEMETRY·DETECTION과 이벤트(링크 상태 전이, 명령 송신·재전송·결과·무시·모르는 ACK)를 PostgreSQL에 저장한다. 경고 원인 중 GW가 아는 것(링크 전이, 명령, TELEMETRY의 mode·status_flags)은 이 기록들에 모두 들어 있다(REQ-LOG-001). 옵션이 없으면 저장하지 않고(`db log: disabled (no --db)`), 그 밖의 동작은 같다. ROUTE는 저장하지 않는다(ICD 6.6): 경로의 변화는 저장되는 명령 이벤트와 TELEMETRY로 되짚는다.

```mermaid
flowchart LR
    subgraph io["io 스레드 (단일)"]
        rx["on_datagram<br/>publish_transitions<br/>drain_command_events"] -->|"dblog::*_row (값)"| pub["DbSink::publish<br/>잠금은 대기열 조작 동안만"]
        rep["1Hz report_db"]
    end
    pub --> q[("대기열 ≤ 5000건")]
    q --> th["DB 스레드<br/>접속·재접속·행 저장"]
    th -->|"libpq, 행마다 자동 확정"| pg[("PostgreSQL")]
    th -.->|"알림·계수 (잠금)"| rep
    rep --> err["stderr (LineSink)"]
```

**저장 방식: 비동기, 전용 스레드, 행마다 확정 (9장 미정 사항 확정).**

- io 스레드는 기록을 `dblog::Row`(테이블 + 매개변수 텍스트 값)로 바꿔 대기열에 넣기만 한다. 행 변환은 순수 함수라 단위 시험한다. DB 호출(접속, 저장)은 모두 DB 스레드가 하고, 그동안 잠금을 놓는다. 그래서 DB가 느리거나 응답하지 않거나 없어도 수신·검증·링크 판정·중계·재전송·HEARTBEAT는 기다리지 않는다. 구조는 `LineSink`와 같다(5장 출력 표).
- 동기 저장(io 스레드에서 `INSERT`)은 쓰지 않는다. DB가 한 번 멈추면 io 스레드가 함께 멈추고, 3.0초면 SIM이 Failsafe에 들어간다(REQ-SAFE-001). 비동기 libpq API(`PQsendQuery` + 소켓을 Asio에 등록)는 io 스레드를 막지 않지만, 접속 단계의 이름 해석·TLS 협상까지 비동기로 다뤄야 해 코드가 훨씬 커진다. 스레드 하나로 같은 성질을 얻는다.
- DB 스레드는 대기열에서 한 행씩 꺼내 준비된 문장(`PQexecPrepared`)으로 저장하고 행마다 자동 확정한 뒤, 그 결과를 바로 센다. 확정마다 디스크 동기화를 기다리지 않도록 세션에 `synchronous_commit = off`를 건다. 서버가 죽으면 마지막 1초 미만의 기록을 잃을 수 있지만 DB가 깨지지는 않는다. 로그 용도에 맞는 선택이다. 시연 부하(초당 약 25건)는 행 단위로 충분히 감당한다.
- **저장 실패는 종류를 가리지 않는다.** 어떤 실패든 그 행 하나만 버리고(`write_error`), 대기열은 그대로 둔 채 연결을 닫고 다시 접속한다(SRS v0.11 REQ-LOG-003). 다시 접속하면 `open()`이 스키마(DDL)와 준비된 문장을 다시 만들므로 테이블 삭제 같은 DB 상태 문제도 스스로 풀린다. 행마다 확정하므로 한 행의 실패가 앞뒤 행을 잃게 하지 않는다.
  - 실패 원인을 "연결 오류 / 데이터 오류"로 가르면 그 분류가 틀릴 때마다 기록을 잃는다. 모든 실패를 연결 끊김으로 보고 배치째 버리면 한글 req_id 하나로 같은 배치의 유효 TELEMETRY를 잃었고(PR #50 1차 리뷰), 연결이 살아 있는 실패를 모두 행 거절로 보면 테이블이 지워진 뒤 다시 만들지 못해 이후 기록을 전부 잃었다(2차 리뷰). 다시 접속하는 비용(DDL 몇 문장)은 드문 실패에만 들므로, 분류하지 않고 늘 다시 접속한다.
  - **연결 상태(`DbSink::State::Link`).** `Down`(접속 실패: 들어온 기록은 `db_down`, 대기열은 비어 있음), `Reconnecting`(저장 실패 뒤 다시 접속하는 중: 들어온 기록은 대기열에 쌓고 상한을 넘으면 `queue_full`), `Up`.
  - **간격.** 이번 연결로 한 번이라도 저장했으면 바로 다시 접속한다. 접속한 뒤 한 번도 저장하지 못하고 또 실패하면(접속 직후마다 끊는 서버, 매번 실패하는 행) 재접속 간격(아래 `ReconnectSchedule`)을 적용한다. 그래서 같은 실패가 되풀이돼도 접속과 DDL을 쉬지 않고 반복하지 않는다. 간격은 접속 성공으로 되돌리지 않고 그 연결의 첫 저장 성공에서 되돌리므로, 접속 실패가 이어져 간격이 5s까지 늘었다면 접속 직후 첫 저장이 실패할 때도 5s를 이어 쓴다(SRS v0.12 REQ-LOG-003).
  - **다시 접속에 실패하면** `Down`이 되고 그때 대기열은 `db_down`으로 센다(SRS v0.12). DB 서버가 살아 있어도 `open()`의 DDL·prepare가 실패하면 마찬가지다. 예: 사용자가 conninfo에 `options='-c statement_timeout=300'`을 넣었는데 다른 세션이 테이블을 오래 잠그면, INSERT와 재접속의 DDL이 모두 시간 초과로 실패해 대기열을 잃는다(PR #50 3차 리뷰에서 24건). 기본 conninfo에서는 DDL이 잠금을 기다리므로 잃지 않는다.
  - **한계(사용자 결정으로 유지, 이슈 #57).** 저장할 수 없는 행(예: UTF8이 아닌 DB에 그 인코딩에 없는 문자)이 대기열 맨 앞에 잇달아 오면, 행마다 저장 실패 → 재접속 → 첫 저장 실패가 되어 간격이 0.5 → 1 → 2 → 4 → 5s로 늘고, 뒤의 정상 기록도 그만큼 늦게 저장된다(3차 리뷰: 이런 명령 8개 뒤의 TELEMETRY가 22.6s 뒤 저장). 그사이 GW를 끝내면 Reconnecting 중에는 다시 접속하지 않으므로 대기열이 `db_down`으로 버려지고, 약 40개가 이어지면 대기열이 차 `queue_full`까지 갈 수 있다. 우리 HMI는 UUID req_id를 쓰고 기본 DB는 UTF8이라, 규약 밖 클라이언트가 UTF8이 아닌 DB에 붙을 때만 생긴다.
- **버림과 원인별 계수(`DbStats`).** 다음 세 경우 기록을 버리고 센다. 대기열을 무한정 키우면 DB가 오래 멈춘 동안 메모리가 끝없이 늘기 때문이다.

| 원인 | 언제 |
|---|---|
| `queue_full` | 저장이 밀려 대기열(5000건, 시연 부하로 3분 남짓)이 찼을 때 들어온 기록 |
| `db_down` | 접속하지 못한 동안 들어온 기록, 다시 접속에 실패한 순간 대기열에 있던 기록, 종료 때 저장하지 못한 기록(대기열과 저장 중이던 행). 종료 때 저장 중이던 행은 떼어 낸 스레드가 나중에 저장할 수 있어, 이 수도 잃은 수의 상한이다 |
| `write_error` | 저장에 실패한 그 행. 확정 직후 연결이 끊긴 경우처럼 서버에는 저장됐을 수도 있어, 이 수는 잃은 수의 상한이다 |

- `Down`인 동안 대기열은 비어 있다. 접속하면 그 뒤에 들어온 기록부터 저장한다. 기동 직후 첫 접속이 끝나기 전에 들어온 기록도 `db_down`이다.
- 쉬는 동안 연결이 끊기면 다음 저장에서야 안다. 그때 잃는 것은 그 행 하나(`write_error`)이고, 곧바로 다시 접속한다.
- 넣은 기록 수 = 저장 + `queue_full` + `db_down` + `write_error` + 대기열 + 저장 중인 행. 종료 뒤에는 대기열과 저장 중인 행이 0이다(`close()`가 센다).
- io 스레드는 1Hz로 계수를 읽어, 직전 보고보다 늘었으면 `db log dropped N records (queue_full +a, db_down +b, write_error +c; total queue_full A, db_down B, write_error C)`를 stderr에 쓴다. 종료 때는 버림이 없어도 최종 누계 `db log closed: written W, total queue_full A, db_down B, write_error C`를 쓴다. 버린 수는 GW 진단 기록에만 남긴다. IF-03 `stats`에 넣으려면 ICD를 바꿔야 해 이번 범위에서 뺐다.
- **진단 문구는 io 스레드가 만든다.** DB 스레드는 일어난 일을 종류 있는 알림 `DbNotice{kind, reason, retry_in}`(접속, 접속 실패, 저장 실패, 저장 멈춤)으로 상한 16개 목록에 모은다. io 스레드가 1Hz로 꺼내 문구(`db connected`, `db unavailable: <사유> (retry in Nms)`, `db write failed, dropped 1 record: <사유> (reconnect in Nms)`, `db log stopped: <사유>`)를 만들어 `LineSink`에 쓴다. 종료 때 떼어 낸 DB 스레드가 이미 사라진 `LineSink`를 부르는 일이 없게 하기 위해서다. 접속 실패와 저장 실패는 사유가 직전 알림과 다를 때만 알린다(저장 실패는 저장에 성공하면 다시 알린다). 접속 알림(`db connected`)은 거르지 않아 다시 접속할 때마다 나온다. 저장이 매번 실패하는 연결에서는 `db connected`만 되풀이돼 정상처럼 보이고, 성공과 실패가 번갈아 나오면 알림 상한 16을 채울 수 있다(이슈 #58). 재시도마다 되풀이하지 않으면서, 끊긴 뒤 사유가 인증 실패처럼 바뀌면 알 수 있게 한다. 알림이 상한을 넘으면 버리지만 버린 기록 수는 계수에 남는다. libpq 오류 문구의 개행은 공백으로 바꿔 진단 한 줄을 지킨다.
- **DB 스레드의 예외.** 메모리 부족 같은 예외(`std::exception` 밖의 것도)를 잡아 GW를 내리지 않고 DB 저장만 멈춘다(`db log stopped: ...`, 다시 접속하지 않음). 대기열, 저장 중이던 행과 그 뒤 기록은 `db_down`으로 센다.
- **재접속(`dblog::ReconnectSchedule`).** 첫 시도는 바로 하고, 실패할 때마다 간격을 0.5s → 1s → 2s → 4s → 5s(상한)로 늘린다. 포기하지 않는다. 접속한 뒤 처음으로 저장에 성공하면 처음 간격으로 되돌린다(접속 성공만으로는 되돌리지 않아, 접속 직후마다 실패하는 서버에서도 간격이 늘어난다). 저장이 실패하면 연결을 닫고(`PQfinish`) 위 "간격" 규칙대로 다시 시도한다. 시계를 주입받아 단위 시험은 `FakeClock`으로 경계(499ms / 500ms)를 본다. 시도 한 번은 `connect_timeout=3`으로 접속 대기를 3초로 묶는다. 다만 호스트 이름 해석(getaddrinfo)은 이 상한에 들지 않는다. 이름 해석이 오래 걸려도 DB 스레드만 기다린다.
- **소리 없이 끊긴 연결.** TCP 연결에 `keepalives_idle=5`, `keepalives_interval=2`, `keepalives_count=3`, `tcp_user_timeout=10000`을 기본값으로 준다. 기본값(2시간)이면 네트워크가 끊긴 채 응답을 기다리는 저장이 그만큼 이어지고, 그동안 새 기록은 `queue_full`로 버려진다. 서버 프로세스가 멈춘 경우(시험의 SIGSTOP)는 풀릴 때까지 기다리며, 대기열 상한 안이면 풀린 뒤 모두 저장한다.
- **종료.** GW가 끝날 때 `DbSink::close()`가 남은 기록을 저장하도록 최대 500ms 기다리고, 끝나지 않으면 DB 스레드를 떼어 낸다(GW 종료가 DB 때문에 막히지 않게). 그때 대기열과 저장 중이던 행은 `db_down`으로 센다(떼어 낸 스레드가 그 행을 나중에 마치더라도 다시 세지 않는다). 두 번째 호출은 바로 돌아온다. 이어서 `report_db()`를 한 번 더 불러 마지막 1Hz 보고 이후의 알림과 버림을 남기고, 최종 누계 줄을 쓴다. 대기열과 연결은 DB 스레드와 `shared_ptr`로 공유해 떼어 낸 스레드가 끝날 때까지 살아 있다.

**클라이언트 라이브러리: libpq.** 쓰는 기능은 접속, 준비된 문장, 한 문장 실행뿐이다. libpq는 Ubuntu에서 `libpq-dev` 하나로 끝나고(`libpq5`는 PostgreSQL 클라이언트와 함께 이미 깔려 있다), CMake 기본 모듈 `FindPostgreSQL`로 찾는다. libpqxx는 패키지가 하나 더 늘고, 오류를 예외로 던져 이 계층의 규칙("실패하면 사유를 돌려주고 재접속")과 맞지 않는다. libpq의 C 자원은 `std::unique_ptr` + 삭제자(`PQfinish`, `PQclear`)로 감싸 어느 경로로 나가도 해제되게 했다(RAII). libpq 호출은 `PgSession` 한 파일에만 있고, `DbSink`는 `IDbSession`만 알아 단위 시험은 가짜 세션(멈춤, 저장 실패, 다시 접속할 때까지 계속 실패, 접속 거절, 예외)을 쓴다.

**문자 인코딩.** GW가 보내는 텍스트는 UTF-8이므로 접속 기본값에 `client_encoding=UTF8`을 둔다. 서버 인코딩이 UTF8이 아니어도(예: EUC_KR) 서버가 바꿔 저장한다. 서버 인코딩에 없는 문자(EUC_KR DB의 이모지 등)가 든 행은 저장에 실패하므로 그 행만 버리고 다시 접속한다.

**HMI 입력과 DB.** 명령 이벤트의 req_id는 HMI가 보낸 텍스트다. 매개변수로만 넘기므로(`PQexecPrepared`) SQL 주입은 없다. PostgreSQL의 `text`·`jsonb`는 NUL 문자를 받지 않아, NUL이 든 req_id면 그 행이 늘 저장에 실패해 사건 기록을 잃는다. 저장 전에 NUL을 U+FFFD로 바꾼다. 잘못된 UTF-8도 U+FFFD로 바꿔 직렬화한다. req_id를 읽지 못해 거부한 HMI 메시지는 명령 사건이 생기지 않으므로 DB에 남지 않고 GW 진단 기록(`ws message rejected`)에만 남는다.

**스키마.** GW가 접속할 때마다 `CREATE TABLE IF NOT EXISTS`·`CREATE INDEX IF NOT EXISTS`로 만든다. 몇 번 실행해도 결과가 같으므로 빈 DB를 주면 된다. 접속 사용자에게 테이블 생성 권한이 필요하다(테이블이 이미 있어도 DDL을 실행한다). PostgreSQL 15부터는 `public` 스키마에 일반 사용자의 생성 권한이 없으므로, DB 소유자로 접속하거나 `GRANT CREATE ON SCHEMA public`을 준다. INSERT 권한만 가진 역할로는 접속 단계에서 실패한다. 정수 필드는 ICD의 LSB 값을 그대로 저장한다(공학 단위 변환은 IF-03 경계에서만, ADR-002). 사후 재생(REQ-LOG-002, 고도화)은 수신 시각으로 구간을 찾으므로 각 테이블에 수신 시각 인덱스를 둔다.

| 테이블 | 열 (모두 NOT NULL, `event.source` 제외) | 인덱스 |
|---|---|---|
| `telemetry` | `id` bigserial PK, `rx_ts_ms` bigint(GW 수신 시각, IF-03 `rx_ts`와 같은 값), `seq` bigint, `tx_ts_ms` numeric(20)(헤더 timestamp), `lat`·`lon` integer(1e-7 deg), `heading` integer(0.01 deg), `speed` integer(0.01 m/s), `battery` smallint, `mode` smallint, `status_flags` integer | `rx_ts_ms` |
| `detection` | `id` bigserial PK, `rx_ts_ms` bigint, `seq` bigint, `tx_ts_ms` numeric(20), `frame_id` bigint, `capture_ts_ms` numeric(20), `img_w`·`img_h` integer, `objects` jsonb(`[{class_id, confidence, x, y, w, h}]`, 정수 LSB) | `rx_ts_ms` |
| `event` | `id` bigserial PK, `ts_ms` bigint(사건 시각), `kind` text, `source` text(링크 전이만 `VEHICLE`·`DETECTOR`, 그 밖은 NULL), `detail` jsonb | `ts_ms` |

- u64 시각(헤더 timestamp, capture_ts)은 bigint(i64) 범위를 넘을 수 있어 `numeric(20)`에 둔다. 검증을 통과한 어떤 값이든 그 행이 저장에 실패하지 않게 하기 위해서다.
- `event.kind`와 `detail`:

| kind | detail |
|---|---|
| `link` | `{from, to, last_rx_ts}` (상태 이름, 첫 패킷 전이면 `last_rx_ts` null) |
| `cmd_sent` | `{req_id, cmd_id, cmd_type, attempt}`, WAYPOINT면 `lat`·`lon`(1e-7 deg 정수) 추가 |
| `cmd_result` | `{req_id, cmd_id, result, attempts, repeated}` (형식 오류 거절은 `cmd_id` null) |
| `cmd_ignored` | `{req_id, reason}` |
| `cmd_unknown_ack` | `{cmd_id, result}` (받은 값 그대로) |

**접속 설정.** `--db`의 값은 libpq 접속 문자열(`host=... dbname=...` 또는 `postgresql://...`)이다. GW는 그 앞에 기본값(`connect_timeout=3`, `application_name=ugvc_gateway`, 위 keepalive 값)을 두고, 사용자가 같은 키를 적으면 사용자 값이 우선한다. 비밀번호는 명령줄에 넣지 말고(`ps`로 보인다) `~/.pgpass`나 `PGPASSWORD`로 준다. GW는 접속 문자열을 진단에 찍지 않는다.

검증:
- 행 변환(정수 값 그대로, u64 최댓값, DETECTION 물체 전부, 이벤트 종류별 detail, NUL req_id), 문장의 매개변수 수 (`DbRow.*`)
- 재접속 간격 0.5s 경계, 5s 상한과 100회 뒤에도 계속, 성공 뒤 처음 간격 (`ReconnectSchedule.*`, 가짜 시계)
- `DbSink`(가짜 세션, 시간 상한이 아니라 완료로 판정): 저장이 멈춘 채로 1만 건 publish가 끝나고 상한 초과는 queue_full, DB 없으면 db_down과 같은 사유 알림 1회·재접속 계속·사유가 바뀌면 다시 알림, 저장 실패 → 그 행만 write_error·대기열 유지·바로 재접속, 연결 직후 실패 → 재접속 간격·대기열 유지·상한 초과는 queue_full, 다시 접속도 실패 → 대기열 db_down, 간격은 첫 저장 성공에서 처음 값으로, 멈춘 DB에서도 close()가 끝나고 저장 중 행과 대기열은 db_down으로 한 번만, 예외는 저장 멈춤
- 통합(실제 PostgreSQL): 저장 내용이 IF-03과 같음, 링크·명령 이벤트, DB 내렸다 올리기와 서버 프로세스 정지 중 중계·HEARTBEAT 지속, 없는 DB에서 기동·계수, EUC_KR DB에서 실패한 행만 잃음, 테이블 삭제 뒤 다시 접속해 회복 (STP 3.24·3.25)

## 6. 명령 재전송 (REQ-CMD-002·003·005·006, ICD 6.3·6.4·7.2·7.3)

```mermaid
sequenceDiagram
    participant HMI
    participant GW
    participant SIM
    HMI->>GW: command {req_id, cmd_type, lat?, lon?}
    GW->>GW: parse_command (경계 검증), 실패면 cmd_result REJECTED_INVALID (cmd_id null)
    GW->>GW: CommandTracker.submit: cmd_id 발급, 대기 목록에 추가
    GW->>SIM: COMMAND(cmd_id) 1회차
    Note over GW: 1.0s 안에 ACK 없음 (poll)
    GW->>SIM: COMMAND(같은 cmd_id) 2회차
    SIM->>SIM: Simulator.on_command: 처음 받은 cmd_id면 판정·실행, 이미 받았으면 이전 결과만
    SIM->>GW: ACK(cmd_id, result) → GW 차량 포트
    GW->>HMI: cmd_result {req_id, cmd_id, result, attempts: 2}
    Note over GW: 4회 송신 후 1.0s까지 ACK가 없으면 result TIMEOUT
```

### 6.1 GW

- **경계 검증(`if03::parse_command`).** HMI 텍스트는 여기서만 검사하고 `std::variant<CommandRequest, CommandParseError>`로 돌려준다. 예외를 던지지 않는다(`allow_exceptions=false`, 4096바이트 상한). WAYPOINT 좌표는 도 단위 범위를 먼저 검사하고 `llround`로 1e-7 deg 정수로 바꾸므로 int32 넘침이 없다. 실패해도 req_id를 읽었으면 함께 돌려준다 → `app`이 `CommandTracker::reject`에 넘기고, 응답 여부는 tracker가 정한다.
- **`CommandTracker`(순수 로직, `IClock` 주입).** 대기 목록 `pending_`의 원소는 `{CommandRequest, Command, sends, due}`이고, 결과가 나간 송신 명령은 `recent_`에, 형식 오류 거절은 `rejected_`에 `{optional<CommandRequest>, CommandResult, at}`로 남는다(60초, 각 최근 256개. 거절은 `request`가 없음). 두 목록의 상한을 따로 두어 SIM에 가지 않는 입력이 실행된 명령의 기억을 밀어내지 않는다. `CommandRequest`는 gateway가 가지고 `if03::parse_command`가 만든다(if03이 gateway를 쓰는 한 방향, 2장).
  - cmd_id 시작값은 `initial_cmd_id(epoch_ms) = epoch_ms / 100`(하위 32비트, 0이면 1)이다. GW를 다시 시작해도 SIM이 기억하는 앞 GW의 번호를 다시 쓰지 않는다(ICD 7.3, PR #24 리뷰 #1).
  - `submit`: req_id가 대기 중이면 무시(`CommandIgnored`). `recent_`에 있으면 내용이 같을 때 같은 결과를 `repeated`로 다시 내고, 다르면 무시한다. 그 밖은 cmd_id를 발급하고 바로 보낼 `Command`를 돌려준다.
  - `reject`: 형식 오류 명령의 req_id. 새 req_id면 REJECTED_INVALID(cmd_id 없음, attempts 0) 결과를 내고 `recent_`에 명령 내용 없이(`request` = `nullopt`) 남긴다(`rejected_`). 최근에 형식 오류로 거절한 req_id면 같은 거절을 `repeated`로 다시 내고, 대기 중이거나 올바른 명령에 쓰인 req_id면 무시한다. `submit`도 거절한 req_id로 온 명령은 무시한다. 그래서 한 req_id의 결과는 하나뿐이다.
  - `poll`(50ms 판정 주기): `due`(송신 예정 시각 + 1.0s)가 지난 원소를 송신 횟수 4 미만이면 다시 보내고 `due += 1.0s`, 4이면 TIMEOUT으로 확정한다. 예정 시각 기준이라 판정 주기의 늦음이 쌓이지 않는다. 다만 `due = max(due + 1.0s, now + 1.0s − kJudgePeriod)`로 잡아 판정이 늦어 송신이 늦었을 때도 다음 판정을 실제 송신 0.95s 뒤보다 앞당기지 않는다. 판정 주기 `kJudgePeriod`(50ms)는 `command_tracker.hpp`에 두고 `app`의 타이머가 같은 값을 쓴다. 소켓은 모르고 보낼 명령만 돌려준다.
  - `on_ack`: 대기 중인 cmd_id면 표 6-5 result로 확정해 `recent_`로 옮긴다. 늦은 ACK, 모르는 cmd_id, 정의 밖 result는 `UnknownAck`만 낸다(대기 중 명령은 그대로).
  - 이벤트는 `std::variant<CommandSent, CommandResult, UnknownAck, CommandIgnored>`로 모아 `take_events()`로 꺼낸다. `app`은 `std::visit` + `core::overloaded`로 처리하므로 새 이벤트 종류를 처리하지 않으면 컴파일 오류가 난다(REQ-CMD-005).
- **ACK와 규칙 ⑨.** `Gateway::on_datagram`은 ACK 스트림에 seq 순서 검사와 유실 계산을 하지 않는다(ICD 9장). SIM 수신부만 다시 시작하면 ACK seq가 0부터 시작하는데, 차량 링크는 텔레메트리 때문에 CONNECTED라 기준값 재설정이 일어나지 않아 ACK가 모두 order로 버려졌기 때문이다.
- **`app`.** HMI 명령 → `parse_command` → `submit` → COMMAND 송신(COMMAND 전용 seq, HEARTBEAT와 같은 소켓). 유효 ACK(검증 ①~⑧을 통과한 `Message`의 `Ack`, ACK는 ⑨ 제외) → `on_ack`. 판정 주기 → `poll` 재전송. 매번 이벤트를 꺼내 진단 기록(stderr)에 쓰고, `CommandResult`는 `cmd_result`로 stdout과 모든 HMI에 보낸다. 진단에 쓰는 req_id와 명령 원문은 HMI가 보낸 텍스트이므로 JSON 문자열로 감싸 진단 줄 위조를 막는다.
- **이벤트 DB 저장(REQ-LOG-001).** `drain_command_events`가 꺼낸 사건마다 `dblog::command_row`로 행을 만들어 `DbSink`에 넣는다(5.1). 진단 기록과 같은 사건이 같은 순서로 저장된다. `CommandSent`는 WAYPOINT 좌표(`lat`, `lon`)도 담아 저장된 기록만으로 어느 지점으로 보낸 명령인지 알 수 있다.

### 6.2 SIM (REQ-CMD-003·006·007, REQ-SAFE-001·002·003)

SIM은 한 프로세스(`python -m ugvc_sim`, `app.run`)다. 소켓 하나(기본 15010)에 바인드해 단일 스레드로 돈다. 다음 10Hz TELEMETRY 송신 예정 시각이나 1Hz ROUTE 송신 예정 시각 중 이른 쪽까지 COMMAND·HEARTBEAT를 기다리고, 예정 시각이 되면 상태를 한 주기 진행해 TELEMETRY를 보낸다. 예정 시각(`schedule.py`의 `Schedule`, TELEMETRY·ROUTE 공용)은 처리한 시각이 아니라 이전 예정 시각에 주기를 더하므로 늦음이 쌓이지 않는다. 주기를 부동소수로 더하므로 10Hz 예정 시각은 정수 초보다 아주 조금 늦고, 같은 시작 시각의 1Hz ROUTE 예정 시각이 먼저 온다. 그 경우 TELEMETRY는 최소 대기(1 ms)만큼 늦을 수 있다. 스레드를 나누지 않으므로 차량 상태를 여러 실행 흐름이 공유하지 않는다.

```mermaid
stateDiagram-v2
    [*] --> STANDBY: 시작 (정지, 경로 없음)
    MISSION --> STANDBY: 마지막 경로점 도착
    RTB --> STANDBY: 출발 지점 도착
    MISSION --> STOPPED: STOP
    RTB --> STOPPED: STOP
    STANDBY --> STOPPED: STOP
    STOPPED --> RTB: RTB
    STOPPED --> MISSION: WAYPOINT
    STANDBY --> RTB: RTB
    STANDBY --> MISSION: WAYPOINT
    MISSION --> FAILSAFE: HEARTBEAT 3.0s 두절
    RTB --> FAILSAFE: HEARTBEAT 3.0s 두절
    STANDBY --> FAILSAFE: HEARTBEAT 3.0s 두절
    STOPPED --> FAILSAFE: HEARTBEAT 3.0s 두절
    FAILSAFE --> STOPPED: 수신 중 STOP (플래그 해제)
    FAILSAFE --> RTB: 수신 중 RTB
    FAILSAFE --> MISSION: 수신 중 WAYPOINT
    note right of FAILSAFE: mode STOPPED + FAILSAFE_ACTIVE<br/>HEARTBEAT 복구만으로는 나가지 않음<br/>두절 중 RTB·WAYPOINT는 REJECTED_STATE
```

- **`parse_uplink`(`uplink.py`)**는 COMMAND를 세 가지로 나눈다: cmd_id 0은 폐기(ACK 없음), 필드가 6.3 범위 밖이면 `InvalidCommand`, 그 밖은 `ReceivedCommand`. 별도 형으로 나눠 "범위 밖인데 실행"이 표현되지 않게 했다.
- **`Simulator`(`simulator.py`, 순수 로직)**는 차량 상태(`VehicleState`), 출발 지점, `HeartbeatWatch`, 최근 1024개 cmd_id의 첫 결과(`OrderedDict`)를 가진다. 소켓·시계가 없고 모든 메서드가 시각 `now`(단조 시계 초)를 인자로 받는다. 그래서 시험은 3.0s 경계를 가짜 시각으로 바로 확인한다.
  - `on_heartbeat(now)`, `on_command(msg, now)`, `advance(now, dt)`, `route(now)`는 모두 **맨 앞에서 Failsafe 조건을 먼저 평가**한다(`HeartbeatWatch.expired`: 마지막 HEARTBEAT, 없으면 시작 후 3.0s 이상). 그래서 사건이 어떤 순서로 와도 결과가 같다. 예를 들어 3초 넘게 끊겼다가 처음 온 HEARTBEAT도 감시를 되살리기 전에 먼저 정지를 반영한다.
  - 명령 처리 순서: 이미 처리한 cmd_id면 첫 결과로 ACK만 다시(REQ-CMD-003, REJECTED_STATE도 같음) → `InvalidCommand`면 REJECTED_INVALID(두절 중이어도 필드 오류가 먼저) → 두절 중이면 STOP은 ACCEPTED(상태 그대로), RTB·WAYPOINT는 REJECTED_STATE → 남은 경로가 32개인데 WAYPOINT면 REJECTED_STATE(REQ-CMD-007, 경로·상태 그대로) → 그 밖은 `apply_command` 후 ACCEPTED. 결과는 `CommandOutcome{ack, execute}`이고 `execute`는 이번에 차량 상태에 적용한 명령이다(중복·거절, 상태를 바꾸지 않는 두절 중 STOP이면 `None`). stdout `executed`도 같은 뜻이라 두절 중 STOP이 Failsafe를 푼 것처럼 보이지 않는다.
  - **한계: 경과 시간은 도착 시각이 아니라 처리 시각으로 잰다.** SIM 프로세스 자체가 2초 넘게 멈췄다 재개하면 HEARTBEAT가 소켓에 제때 도착했어도 Failsafe에 들어간다. 제어기가 멈춘 것이므로 안전한 쪽 판정으로 두고, 도착 시각(`SO_TIMESTAMP`)은 쓰지 않는다.
- **`vehicle.py`(순수 함수)**: `VehicleState`는 불변이고 남은 경로점 `route`를 가진다.
  - `enter_failsafe`: 어떤 mode에서든 STOPPED, speed 0, FAILSAFE_ACTIVE, 경로 비움. 이미 켜져 있으면 그대로라 두절 한 번에 전이는 한 번이다.
  - `apply_command`: FAILSAFE_ACTIVE를 지우고 STOP → STOPPED(경로 비움), RTB → 출발 지점으로(경로 비움), WAYPOINT → 경로 끝에 더하고 MISSION. 링크가 살아 있을 때만 불린다.
  - **시작 상태는 STANDBY다(REQ-SAFE-003, ICD 표 6-1).** 시작 위치(출발 지점)에 speed 0, 경로 없음으로 서 있고, WAYPOINT·RTB를 수락해야 움직인다. HEARTBEAT가 한 번도 오지 않으면 그 자리에서 3.0s 뒤 Failsafe(STOPPED)가 된다. 시연 점검은 먼저 WAYPOINT를 보내 주행시킨 뒤 진행 방향·궤적을 본다.
  - `step`: MISSION은 첫 경로점 방향으로 4.5 m/s, 도착하면 그 점에 붙고 다음 점으로, 마지막이면 STANDBY. MISSION에는 WAYPOINT로만 들어오므로 경로가 없는 MISSION은 생기지 않지만, 생기면 움직이지 않고 STANDBY가 된다(경로 없이 달리지 않음). RTB는 출발 지점 도착 시 STANDBY. STOPPED·STANDBY는 움직이지 않고 배터리만 닳는다.
  - `to_route`: 남은 경로점을 ICD 6.6 정수 LSB로 바꾼다. 경로점은 WAYPOINT의 1e-7 deg 정수에서 왔으므로 반올림하면 받은 값 그대로다.
  - STOP·RTB·Failsafe가 경로를 비우는 것은 SIM의 선택이다(ICD에 없음). 정지 뒤 받은 WAYPOINT가 예전 경로 뒤에 붙어 운용자가 모르는 곳으로 가지 않게 한다.
- **`RouteReporter`(`simulator.py`, 순수 로직)**: ROUTE를 보낼 때를 정한다(ICD 6.6, REQ-CMD-007). 마지막으로 보낸 경로와 다음 주기 예정 시각(`due`, `Schedule`로 시작 시각부터 1.0s 간격)을 가진다. 보낼 경로는 `Simulator.route(now)`에서 받는다. 이 메서드도 다른 사건처럼 Failsafe 조건부터 평가하므로, 두절 3.0s가 지난 시각에는 이미 빈 경로다(PR #63 1차 리뷰: 1Hz 송신이 판정 전에 낡은 경로를 보냈음). `poll(now, route)`는 경로가 마지막으로 보낸 것과 다르거나 `now ≥ due`면 참이다. 바뀐 경로 송신은 주기를 밀지 않고, 한 주기 넘게 늦으면 밀린 몫을 몰아 보내지 않고 지금부터 다시 잰다(TELEMETRY와 같은 규칙). 시각을 인자로 받으므로 시험은 가짜 시각으로 확인한다.
- **`app.run`**: TELEMETRY, ACK, ROUTE는 GW 차량 포트(`--gw-port`, 기본 15001)로 보내고 각자 seq 스트림(0부터)을 쓴다. 루프는 한 바퀴에 사건 하나(TELEMETRY 예정 시각이면 `tick`, ROUTE 예정 시각이면 기다리지 않음, 그 밖은 `receive`로 COMMAND·HEARTBEAT 하나)를 처리한 뒤 `report_route`를 **한 곳에서만** 부른다. 그래서 경로가 바뀌면 그 처리 안에서 ROUTE가 나가고(WAYPOINT는 ACK 바로 뒤, 경로점 도착·Failsafe 진입은 그 TELEMETRY 바로 뒤), 판정 순서가 호출 지점마다 갈리지 않는다. 1Hz 송신은 TELEMETRY tick에 묶지 않고 ROUTE 예정 시각에도 깨어나 보낸다. tick에서만 보면 예정 시각을 한 tick 놓쳐 간격이 1.1s가 될 수 있기 때문이다. 수신 시간 초과·오류 뒤에는 기다린 뒤의 시각으로 판정하므로, Failsafe에 들어간 뒤 빈 ROUTE는 기한 뒤 소켓 대기 한 번(최대 0.1s) 안에 나간다. **한계:** TELEMETRY가 1Hz보다 드물면(`--rate` < 1) 빈 ROUTE가 FAILSAFE_ACTIVE가 실린 TELEMETRY보다 최대 한 TELEMETRY 주기 먼저 나가, 그동안 HMI에는 이전 mode와 빈 경로가 함께 보일 수 있다. 기본 10Hz에서는 둘 다 기한 뒤 0.1s 안이다. 시작하자마자 빈 경로를 한 번 보낸다. 첫 TELEMETRY는 시작 상태 그대로이고, 그 뒤 상태는 실제 경과 시간만큼 진행한다. 한 주기 넘게 늦으면 밀린 TELEMETRY를 몰아 보내지 않고 지금부터 다시 잰다. **송신 실패(OSError: 경로 없음 등)는 기록만 하고 계속 돈다.** 두절 상황에서 SIM이 죽으면 Failsafe가 사라지기 때문이다(실패 시작·회복 때만 `send_error`·`send_ok` 한 줄). GW 주소는 시작 때 한 번 해석해 실행 중 이름 해석 실패가 없다. 시작 때 고칠 수 없는 설정(이름 해석 실패, `--host`가 루프백인데 GW가 루프백이 아님, `--rate`가 유한한 0 초과 1000 이하가 아님)은 실행 전에 오류로 끝낸다. 수신 오류도 실패 시작에만 `recv_error` 한 줄을 쓰고 계속 돌며, 소켓 자체가 없어진 경우(EBADF·ENOTSOCK)만 종료한다. 주기 중간에 받은 COMMAND는 받은 시각까지 이전 상태로 진행한 뒤 적용한다(STOP 전 이동이 사라지거나 RTB가 주기 시작부터 적용되지 않게). stdout에는 사건마다 JSON 한 줄(`command`, `heartbeat`, `reject`, `drop`)과 전이(`failsafe`, `mode`)를 쓴다. `--drop-first N`은 첫 송신 유실을 재현하는 시험용 옵션이다.

## 7. 시험 용이성을 위한 설계

| 설계 | 시험에서 얻는 것 |
|---|---|
| 소켓 없는 `Gateway`, 얇은 `app` | 수신 처리 전체를 바이트 배열과 가짜 시계로 단위 시험 (TC-COM-003~006) |
| `IClock` 주입, `FakeClock::advance` | 0.499s / 0.500s 같은 경계값을 실제 대기 없이 시험 |
| SIM `Simulator`가 시각 `now`를 인자로 받음, 소켓은 `app`만 | Failsafe 3.0s 경계, 복구 뒤 재개 금지, 두절 중 명령 처리를 실제 대기 없이 시험 (TC-SAFE-001·002) |
| `testdata/vectors/*.json`을 C++·Python이 함께 읽음, 생성기는 표준 라이브러리만 사용 | 두 언어 구현이 같은 바이트를 만드는지, 구현과 독립된 기준으로 확인 (ADR-002) |
| GW가 IF-03 JSON을 stdout에도 출력 | WebSocket 없이 통합 시험(pytest가 subprocess로 GW 실행) |
| DB 행 변환은 순수 함수, `DbSink`는 `IDbSession`만 앎, `ReconnectSchedule`에 시계 주입 | DB 없이 저장 내용·버림 계수·재접속을 단위 시험. 실제 PostgreSQL은 통합 시험에서 임시 클러스터로 (5.1) |
| `tools/check_stp_tests.py` | STP의 테스트 이름이 실제 테스트(C++·Python·HMI vitest)와 어긋나면 실패 (RTM grep의 전제) |
| `tools/rtm.py` | 같은 수집으로 요구사항 → TC → 시험 추적표(`docs/06_RTM.md`)와 README 시험 수를 만든다. TC 없는 요구사항과 시험 이름·TC 표가 어긋나는 곳을 표에 드러낸다 |
| HMI: 소켓·타이머 주입, 순수 `apply`/`freshness`/`view`/`trackSync` | 재접속 간격, 신선도 경계, 시계 차, 표시 정책을 브라우저 없이 시험 (8.8) |

## 8. HMI 구조

### 8.1 모듈

```mermaid
flowchart LR
    WS["WebSocket<br/>(IF-03)"] -->|텍스트 프레임| CONN["net/wsConnection<br/>WsConnection (GW)"]
    CONN -->|"받은 메시지(텍스트)"| CTRL["app/hmiController<br/>HmiController"]
    CTRL -->|문자열| PARSE["if03/messages<br/>parseIf03"]
    CTRL -->|"If03Message 또는 null"| STATE["state/hmiState<br/>receiveMessage · apply"]
    CONN -->|"ConnEvent"| CTRL
    CTRL -->|"connectionOpened · connectionLost · resyncStarted"| STATE
    VWS["WebSocket<br/>(IF-04)"] -->|바이너리 프레임| VCONN["net/wsConnection<br/>WsConnection (영상)"]
    VCONN -->|"받은 메시지 · ConnEvent"| CTRL
    CTRL -->|"frameArrived · frameDecoded · detectionReceived · videoTick"| VIDEO["state/video<br/>매칭·보류·지연"]
    VIDEO -->|"parseFrame"| F04["if04/frame"]
    STATE -->|"needsResync (tick)"| CTRL
    CTRL -->|"resync()"| CONN
    CTRL -->|"view() = present(...)"| APP["App.vue"]
    APP -->|"requestCommand · cancelCommand · confirmCommand"| CTRL
    CTRL -->|"send(commandText)"| CONN
    STATE --> VIEW["state/view<br/>banner · staleness · 표시 문구"]
    CTRL -->|"alertConditions → reconcile · acknowledge"| ALERTS["state/alerts<br/>경고 목록"]
    STATE --> SYNC["map/trackSync<br/>궤적 그리기 계획"]
    VIEW --> UI["ConnectionBanner · StatusPanel · CommandPanel"]
    VIDEO -->|"videoView · latencyView"| VUI["VideoPanel · StatusPanel 지연"]
    SYNC --> MAP["MapView (Leaflet)"]
```

| 모듈 | 책임 | 요구사항 |
|---|---|---|
| `src/net/wsConnection.ts` | WebSocket 접속·끊김 판정·재접속. IF-03(GW)과 IF-04(영상)가 같은 클래스 `WsConnection`을 따로 하나씩 쓴다(v0.10, 전에는 IF-03 전용 `GwConnection`). 받은 메시지는 해석하지 않고 그대로 넘긴다(텍스트·바이너리 구분은 호출자의 경계에서: IF-03은 텍스트만 쓰고, IF-04는 텍스트를 폐기로 센다). 기준선 재설정 재접속(`resync`, IF-03만, 실패로 세지 않음), 열린 연결로 텍스트 송신(`send`, 열린 연결이 없으면 false, 대기열·재송신 없음). 상태 변화는 판별 유니온 `ConnEvent`로 알린다. 소켓과 타이머는 주입받는다 (`Deps`). 브라우저 WebSocket은 `browserSocket`이 `SocketLike`로 감싼다(`binaryType` arraybuffer) | REQ-HMI-006·008 |
| `src/if04/frame.ts` | IF-04 메시지 경계 검증 `parseFrame`(ICD 8.2 규칙 1~3)과 짝 열쇠 `FrameKey`. 8.8 | REQ-HMI-008 |
| `src/state/video.ts` | 영상 매칭·보류·표시(`frameArrived`·`frameDecoded`·`detectionReceived`·`videoTick`, 연결 `videoOpened`·`videoClosed`), 디코드 시작 결정(`Step.decode`, 디코드 중 2개·디코드 대기 1개), 영상 상태와 박스(`videoView`), 지연(`latencyView`). 순수 함수, 이미지 타입은 정하지 않음. 8.8 | REQ-AI-001·002, REQ-HMI-008, REQ-PERF-002 |
| `src/app/videoFeed.ts` | 영상 경로 한 곳(`VideoFeed`): IF-04 `WsConnection`, `VideoState`, 전이가 돌려준 디코드만 시작, 상태에서 빠진 이미지 해제, `stop()`에서 모두 해제. 8.8 | REQ-AI-002, REQ-HMI-008 |
| `src/if03/messages.ts` | IF-03 JSON을 판별 유니온 `If03Message`로 검증(`cmd_result`·`route` 포함). 틀린 메시지와 모르는 type은 `null`. HMI가 보내는 command 텍스트(`commandText`)도 여기서만 만든다 | REQ-HMI-007, REQ-CMD-001, ICD 7.1·7.2 |
| `src/state/commands.ts` | 명령 확인 절차(`draft`)와 보낸 명령 기록(`CommandLog`): `draftCommand`·`cancelDraft`·`commandSent`·`resultReceived`·`connectionEnded`, 같은 종류 미해결 명령 `sameKindUnresolved`(확인 경고), 경로점 입력 해석 `waypointFromInput` | REQ-CMD-001 |
| `src/state/hmiState.ts` | `receiveMessage()`(`parseIf03` 결과를 반영하거나 폐기 계수). class별 마지막 탐지 수신 시각 `classSeenAt`(신규 표적, 8.7). `apply()`: 메시지 하나를 반영한 새 상태. `connectionOpened()`·`connectionLost()`·`resyncStarted()`: 연결 범위 상태(`session`) 시작·폐기(끊김이면 궤적도 끊음, 재설정이면 궤적 유지). `freshness()`: GW 데이터 신선도. `needsResync()`: 기준선 재설정 필요 여부. 마지막으로 받은 남은 경로 `route`(방문 순서, 8.3). 전송 층(`net/`)을 모른다 | REQ-HMI-001·002·006·007 |
| `src/state/view.ts` | 표시 정책: 화면용 연결 상태 `ConnView`, 배너 등급·문구, 흐림 범위, 상태 패널 행(`LinkRow`·`VehicleRows`: 경과 시간·유실률·배터리·위치 문구), 명령 패널(`commandBlock` 송신 가능 판정과 사유, 확인 문구, 결과 행 `CommandRow`), 지도 경로점 `RouteView`(방문 순서와 흐림, 8.5), 이를 한 시각으로 묶은 `present()` | REQ-HMI-001·002·006, REQ-CMD-001·004 |
| `src/state/alerts.ts` | 경고 체계: 지금 성립한 조건(`alertConditions`, 입력은 기존 판정), 수명 규칙(`reconcile`·`acknowledge`, 표 3-2), 화면 행(`alertRows`). 8.7 | REQ-HMI-003·004 |
| `src/model/connection.ts` | `net/`과 `state/`가 함께 쓰는 접속 이유 타입(`ConnectAttempt`). 두 층은 서로를 import하지 않는다. 그리기 컴포넌트는 `state/view`의 `Presented`만 받는다 | |
| `src/map/trackSync.ts` | 이전에 그린 것과 다음 궤적을 비교해 그리기 연산(`clear`·`newLine`·`extend`) 목록을 낸다 | REQ-HMI-001 |
| `src/app/hmiController.ts` | 연결 + 상태 + 주기 판정 + 화면 판정을 한곳에 묶는다: IF-03 텍스트 → `parseIf03` → `receiveMessage`(detection은 영상 매칭에도), 영상 경로 `VideoFeed`(8.8, `videoTick()` 50ms), 연결 이벤트 → `connectionOpened`·`connectionLost`·`resyncStarted`와 `ConnView`, `tick()` → `needsResync`면 `resync()`, `view()` → `present()`와 경고 목록 맞추기(`reconcile`), `acknowledgeAlert`(운용자 확인). 명령: `requestCommand`(확인 단계 시작)·`cancelCommand`·`confirmCommand`(보낼 수 있을 때만 새 req_id로 송신). 벽시계·단조 시계·소켓·타이머·req_id 발급·JPEG 디코드와 이미지 해제(`video`, 없으면 IF-04에 접속하지 않음)는 주입 | REQ-HMI-003·006·008, REQ-CMD-001·004 |
| `src/components/*.vue` | 그리기만 한다. 위 모듈의 결과를 그대로 쓰고 판정하지 않는다. `MapView`는 차량·궤적(`trackSync` 연산 실행)과 경로점(`RouteView`)을 Leaflet으로 그린다. `VideoPanel`은 표시할 프레임과 박스(`VideoView`)를 캔버스에 그린다(8.8) | REQ-HMI-001, REQ-AI-001 |

판정은 모두 순수 함수(시각은 인자)와 주입받는 `HmiController`에 있고, 실제 시계(`Date.now`, `performance.now`, 250ms 주기 `tick`, 50ms 주기 `videoTick`), WebSocket, JPEG 디코드(`createImageBitmap`)와 해제(`ImageBitmap.close`)는 `App.vue`에서 주입한다. 화면 판정(신선도·배너·흐림)은 `present()`가 한 시각으로 한 번에 하므로 App.vue와 시험이 같은 경로를 쓴다.

### 8.2 경계에서 한 번 검증

GW가 보낸 JSON은 `parseIf03`에서만 검사한다.
- 열거값(송신원, 링크 상태, 모드, 플래그, 오류 계수 키)은 `as const` 배열 하나에서 타입과 검사를 함께 만든다. 목록이 둘로 갈라질 수 없다.
- ICD 6장 바이너리 필드의 범위를 공학 단위로 옮겨 그대로 검사한다: 위도 ±90, 경도 ±180, 방향 0~359.99, 속도 0~30, 배터리 0~100 정수, seq·frame_id u32, 이미지 1~4096, 객체 32개 이하, 상자는 이미지 안(x ≤ img_w−1, 1 ≤ w ≤ img_w−x, y·h도 같음), class는 표 6-3, conf·유실률 0~1, 계수는 0 이상 정수, `errors`의 키 7개. LSB 해상도(예: 0.01°)는 검사하지 않는다(GW가 정수 LSB를 나눠 만든 값이므로).
- 결과 객체는 검사한 필드만으로 새로 조립한다(타입 단언 없음). 정의 밖 필드는 버린다.
- 하나라도 맞지 않으면 메시지 전체를 폐기하고 `discarded`로 센다(상태 패널에 표시). GW는 검증 규칙 ⑧로 범위 밖 값을 이미 거르므로, 여기서 걸리는 것은 GW·HMI 버전 불일치 같은 결함이다. 일부 필드만 살려 쓰지 않는다.
- `route`(v0.8)는 경로점이 32개 이하이고 모든 위도 ±90·경도 ±180(telemetry와 같은 범위), seq u32, rx_ts 0 이상 정수일 때만 받는다(ICD 7.1·6.6). 경로점은 `{lat, lon}`만 남겨 순서 그대로 새로 조립한다. 한 점이라도 틀리면 경로 전체를 버린다(일부 점만 그리면 방문 순서와 현재 목표가 틀어진다).
- `cmd_result`는 유니온의 변형으로 다룬다(v0.4). cmd_id가 null이면 attempts 0·REJECTED_INVALID, 아니면 cmd_id 1~2^32−1·attempts 1~4인 두 모양만 받는다(ICD 7.1·7.3). req_id는 1~64바이트(UTF-8). `apply()`의 `switch`가 모든 변형을 다루므로, 처리를 빠뜨리면 컴파일 오류(TS2366, 반환값 누락)가 난다.

### 8.3 상태 갱신

- `apply(state, msg, receivedAt)`는 새 객체를 반환한다(이전 상태를 바꾸지 않음). `App.vue`는 이를 `shallowRef`에 통째로 넣는다. 10Hz 텔레메트리마다 깊은 반응성 추적을 하지 않기 위해서다. 실측: 궤적 3000점에서 `apply()` 한 번 6.4µs.
- **위치 유효성:** `GPS_VALID`가 없는 텔레메트리(ICD 표 6-2)는 모드·배터리 등은 갱신하지만 위치(`fix`)와 궤적은 바꾸지 않는다. 지도는 마지막 유효 위치를 회색 화살표로 두고 "위치 무효"를 표시한다.
- **궤적 구간:** 궤적은 구간의 목록이다. 차량 링크 LOST, IF-03 연결 끊김 뒤의 첫 유효 위치와, GPS 무효가 **10표본(10Hz 약 1초) 이상** 이어진 뒤의 첫 유효 위치는 새 구간을 시작한다. 판정은 마지막 유효 위치의 seq(`lastFixSeq`) 하나로 한다: 다음 유효 위치와의 seq 차이 d(u32 순환)에서 d−1이 그 사이 위치 없이 지난 표본(GPS 무효 + 받지 못한 것) 수이고, 이것이 `NO_FIX_GAP_SAMPLES`(10) 이상이면 끊는다. GPS 무효 표본은 아무것도 바꾸지 않는다. 같은 seq가 다시 오면 위치를 다시 붙이지 않는다. seq가 뒤로 가면(차량 LOST 뒤 GW의 기준값 재설정, SIM 재시작) 순환해 큰 차이가 되어 끊긴다. 그래서 유실, 기준선 재설정 접속 대기, 재설정으로 버린 처리 적체가 모두 같은 10표본 규칙으로 판정된다(7차 리뷰: 접속 시간만 보면 적체를 버린 재설정을 놓친다). 연결 끊김·차량 LOST·처음에는 `lastFixSeq`를 null로 둔다(다음 유효 위치는 새 구간). 끊긴 곳을 직선으로 잇지 않는다. GPS 무효 한두 표본으로 끊지 않는 이유: 깜박임마다 끊으면 점 하나짜리 구간만 남고, Leaflet은 점 하나짜리 선을 그리지 않아 궤적이 보이지 않는다(3차 리뷰 재현). 1초 미만의 무효 구간은 직선으로 잇는다.
- **계약(trackSync가 의존):** 점이 늘 때 `apply()`는 마지막 구간 배열만 새로 만들고 다른 구간·점 배열은 그대로 옮긴다. 이 계약이 깨지면 매 점이 전체 다시 그리기가 되는데, 6000점 동안 다시 그리기 횟수를 세는 시험이 이를 잡는다.
- **궤적 상한:** 전체 3000점(10Hz 약 5분). 넘으면 가장 오래된 점부터 300점을 한 번에 지운다. 지도의 다시 그리기를 30초에 한 번으로 묶기 위해서다(8.5). 전체 궤적은 사후 재생(PostgreSQL 로그)에서 본다.
- 링크 상태는 송신원마다 마지막으로 받은 `link_status`이고, 받은 적이 없으면 `null`이다(상태 패널은 "—"). 접속 직후 GW가 현재 link_status를 보내므로 곧 실제 값이 된다(ICD 7장). v0.6 전에는 GW 초기값과 같은 LOST를 넣어 두었으나, 경고 체계가 받지 않은 값으로 차량 LOST 경고를 띄우게 되어 바꿨다(8.7). 흐림과 명령 차단은 `null`을 CONNECTED가 아닌 것으로 다룬다.
- **연결 범위 상태(`session`):** 열린 연결 하나에서만 뜻이 있는 값(연 시각, 기준선, 마지막 stats, 늦음 시작 시각)은 `session: {...} | null` 하나로 묶는다. `HmiController`가 연결 이벤트에 따라 OPEN이면 만들고(`connectionOpened`), 재시도 대기·처음·재시도 접속이면 버리며 궤적을 끊고(`connectionLost`), 기준선 재설정 접속이면 버리되 궤적은 끊지 않는다(`resyncStarted`: 재설정은 연결 끊김이 아니다). 두 경우 모두 명령은 `connectionEnded`로 정리한다(결과 대기 → 결과 미확인, 확인 단계 닫힘, 8.6). 재설정 자체로는 궤적을 끊지 않고, 재설정 동안 빠진 표본은 8.3의 seq 간격 규칙이 판정한다. 화면용 연결 상태 `ConnView`는 판별 유니온이며, 재접속 대기는 단조 시계 기준 예정 시각(`retryAtMono`)을 가진다(벽시계가 바뀌어도 카운트다운이 틀리지 않음). 링크·차량·궤적 값은 "이전 값"으로 남는다.
- **경로점(`route`, v0.8):** SIM이 보고한 남은 경로를 `LatLon[]`(방문 순서, `[0]`이 지금 향하는 점, ICD 6.6)로 하나만 보관하고, 받은 적이 없으면 `null`이다. 새 `route`가 오면 통째로 바꾼다(도착·WAYPOINT 추가·STOP·RTB·Failsafe 모두 SIM이 바뀐 목록을 보낸다). seq는 비교하지 않는다: GW가 송신원 스트림 seq 순서를 검증해 넘기고(ICD 9장 규칙 ⑨) WebSocket은 순서를 지킨다. 위치·궤적과 같이 연결 범위 값이 아니므로 `session`에 넣지 않고, IF-03 연결 끊김·기준선 재설정·차량 LOST 뒤에도 "이전 값"으로 남긴다(현재 값이 아님은 8.5 흐림이 나타냄). GW는 접속 직후 상태로 route를 보내지 않지만 SIM이 1Hz로 보내므로 재접속 뒤 1초 안에 새 값으로 바뀐다(ICD 7.1). 그 1초 동안 stats·차량 CONNECTED가 먼저 오면 이전 연결의 경로가 현재 값처럼 보이므로(그사이 SIM이 경로를 비웠을 수 있다), 연결 범위에 `routeSeen`(이 연결에서 route를 받았는지, `vehicleLinkSeen`과 같은 방식)을 두고 받기 전에는 흐린다(v0.8.1). 다른 메시지는 배열 참조를 바꾸지 않으므로 지도는 새 `route`에서만 다시 그린다.
- **폐기:** `receiveMessage()`가 파싱에 실패한(`parseIf03`가 null) 메시지를 `discarded`로 센다(상태 패널에 표시).

### 8.4 연결 감시·재접속·신선도 (REQ-HMI-006, ICD 7장)

```mermaid
stateDiagram-v2
    [*] --> CONNECTING
    CONNECTING --> OPEN: onopen (실패 횟수 0으로)
    CONNECTING --> WAITING_RETRY: onclose / 5s 안에 열리지 않음 / 소켓 생성 예외
    OPEN --> WAITING_RETRY: onclose (GW 종료, 뒤처져서 끊김 1006) / 4s 동안 수신 없음
    OPEN --> CONNECTING: resync() (늦은 도착 5s, 실패로 세지 않음, cause resync)
    WAITING_RETRY --> CONNECTING: 1s, 2s, 4s, 5s, 5s… 후
```

- 타이머는 한 번에 하나다: 접속 제한 5s, 무수신 제한 4s(메시지를 받을 때마다 다시 잰다), 재접속 대기. GW는 송신원마다 1Hz로 stats를 보내므로 정상이면 4s 무수신은 없다. FIN/RST 없이 GW PC가 사라진 경우를 TCP keepalive보다 빨리 알아챈다.
- 소켓을 버릴 때는 처리기 네 개를 모두 떼고 닫는다. 버린 소켓의 이벤트는 전달되지 않는다. `start()`를 다시 부르면 기존 소켓과 타이머부터 정리한다.
- **신선도 `freshness(state, now)`:** GW와 HMI가 다른 PC일 수 있으므로(`ws://<페이지 호스트>:8080/ws`, GW `--ws-host 0.0.0.0`) GW 시각과 HMI 시각을 직접 빼지 않는다.
  - 연결마다 기준선 `session.baseline` = 관측한 (수신 시각 − `ts`)의 최솟값. 두 PC의 시계 차와 최소 전달 지연이 들어 있다. "늦음"은 `isLate(session)` 한 곳에서 판정한다(신선도와 재설정이 같은 정의를 쓴다).
  - 연결이 없거나, 연결 후 2초 안이고 stats를 아직 받지 못함: WAITING
  - 연결 후 2초가 지나도록 stats 없음(모두 폐기된 경우 포함), 마지막 stats를 받은 지 2초 넘음, 또는 그 stats의 (수신 시각 − `ts`)가 기준선보다 2초 넘게 큼: STALE
  - 그 밖: FRESH
  - **기준선 재설정 시점:** `lateSince`는 기준선보다 늦은 첫 stats의 수신 시각이고(제때 온 stats가 오면 지움), stats가 아닌 메시지로는 시작하지 않는다(기준선을 낮춘 telemetry 하나로 재설정이 앞당겨지지 않게). `tick()`은 0.25초마다 본다(화면이 보일 때. 배경 탭에서는 브라우저가 늦출 수 있다). 그래서 실제 재설정은 늦어지기 시작한 뒤 5초 이상 약 6.25초 이하다(ICD 7장).
- **기준선 재설정:** 기준선은 최솟값이라 줄기만 한다. 시계 계단 변화·drift·비정상적으로 큰 `ts` 하나면 제때 온 stats도 계속 늦게 보이고, 메시지는 계속 오므로 무수신 제한도 걸리지 않는다(3차 리뷰 재현: 40초 넘게 "GW 데이터 지연"). 그래서 stats가 기준선보다 2초 넘게 늦은 상태가 5초 이어지면(`needsResync`) `HmiController.tick()`이 IF-03 `WsConnection.resync()`를 부른다. `resync()`는 지금 소켓을 닫고 곧바로 다시 접속한다. 실패 횟수를 올리지 않고 재시도 간격을 기다리지 않으며, 이벤트에 `resync` 표지를 달아 배너는 "GW 데이터 지연 · 기준선 재설정 중"(warn)으로 보인다("GW 연결 끊김"이 아님). 새 연결에서 기준선을 새로 잡는다. 재설정 접속이 실패하면 그때부터 보통의 재시도 경로를 탄다. 실제로 HMI 처리가 밀린 경우에도 재접속은 밀린 메시지를 버리고 현재 상태부터 다시 받으므로 같은 조치로 회복된다.
  - 한계(ICD 7장): 접속할 때마다 기준선을 새로 잡으므로, 접속 직후부터 밀려 있던 지연과 일정하게 유지되는 지연은 시계 차와 구분하지 못한다.
- 링크 경과 시간도 같은 기준선으로 GW 시각(`last_rx_ts`)을 HMI 시각으로 바꿔 계산한다(음수가 나오지 않음).
- **표시 정책(`view.ts`):**
  - 배너(접속 시도는 `cause`로 구분):

    | 연결 상태 | 문구 | 등급 |
    |---|---|---|
    | CONNECTING first | GW 접속 중 | warn |
    | CONNECTING retry | GW 연결 끊김 · 재접속 중 | bad |
    | CONNECTING resync | GW 데이터 지연 · 기준선 재설정 중 | warn |
    | WAITING_RETRY | GW 연결 끊김 · N초 후 재접속 (단조 시계로 남은 초) | bad |
    | OPEN, WAITING | GW 연결됨 · 데이터 대기 중 (재설정 뒤 첫 stats 전에도) | warn |
    | OPEN, STALE | GW 데이터 지연 (2초 이상) | bad |
    | OPEN, FRESH | GW 연결됨 | ok |
  - 흐림: GW 연결이 끊겼거나 신선도가 FRESH가 아니면 패널 전체를, 그에 더해 차량 링크가 CONNECTED가 아니면 차량 섹션("이전 값")과 지도 마커를 흐리게 한다
  - 배터리 경고색은 SIM이 정한 `BATTERY_LOW` 플래그(20% 이하)를 따른다. HMI가 따로 문턱을 두지 않는다
  - 연결 상태와 신선도를 끊김·지연·접속 중·대기·정상으로 나누는 분류는 `gwHealth(conn, fresh)` 하나다. 배너(문구에 카운트다운·재설정 여부를 더함)와 경고(8.7)가 이것을 같이 쓰므로 둘이 어긋나지 않는다

### 8.5 지도

- Leaflet. 타일 주소는 빌드 변수 `VITE_TILE_URL`로 받는다. 없으면 타일 없이 격자 배경만 그린다(외부 인터넷 없이 동작. 오프라인 타일 제공은 REQ-HMI-005 고도화).
- 차량은 `heading_deg`만큼 회전한 화살표로 그린다. 아이콘은 한 번만 만들고, 이후에는 회전(`transform`)과 상태 클래스(흐림, 위치 무효)만 바꾼다. 기본은 차량을 따라 지도를 옮기고, 운용자가 지도를 끌면 따라가기를 끈다("차량 따라가기" 버튼으로 다시 켬).
- **궤적 그리기:** Leaflet은 점을 하나 덧붙여도(`addLatLng`) polyline 전체를 다시 투영한다. chromium 실측 결과:

  | 방법 | 호출당 |
  |---|---|
  | 3000점 SVG polyline `setLatLngs` | 8.7ms |
  | 3000점 SVG polyline `addLatLng` | 16.7ms |
  | 3000점 Canvas polyline `addLatLng` | 14.7ms |
  | 200점 SVG polyline `addLatLng` | 0.14ms |

  그래서 궤적을 200점 이하 조각(끝점 공유)으로 나눠 그리고, 새 점은 마지막 조각에만 덧붙인다. `trackSync.planDraw(drawn, track)`가 그리기 연산(`clear`, `newLine(points)`, `extend(point)`)과 다음 `drawn`(비교 기준 궤적, 마지막 조각의 점 수)을 낸다. 조각 경계와 이음점도 여기서 정하므로 `MapView`는 연산을 실행만 한다. 다시 그리기는 앞쪽 삭제(301점마다, 10Hz면 약 30초에 한 번)에만 일어난다.
- **경로점(REQ-HMI-001, v0.8):** `present().route`(`RouteView`: `waypoints`, `stale`, route를 받기 전이면 `null`)를 그린다. 경로점마다 방문 순서 번호 마커를 두고 점선으로 순서대로 잇는다. 첫 점(지금 향하는 점)은 더 크고 채운 마커(`current`)로 구분한다. RTB의 목적지는 경로점이 아니므로(ICD 6.6) RTB 중에는 경로점이 없다. 경로점은 전용 pane(`route`, z 450: 궤적 위, 차량 아래)에 그리고, 흐림은 pane 클래스 하나로 바꾼다. `stale`은 `staleness().vehicle`(GW 연결이 끊겼거나 신선도가 FRESH가 아니거나 차량 링크가 CONNECTED가 아님)이거나 이 연결에서 아직 route를 받지 못했을 때(`routeSeen`, 8.3) 참이고, 마지막 경로를 현재 값이 아닌 것으로 흐리게 한다(REQ-HMI-006, ICD 7.1). 마운트할 때도 pane 클래스를 바로 맞춘다. Leaflet은 마커를 화면 y좌표로 쌓으므로 지금 향하는 점 마커는 `zIndexOffset`으로 맨 위에 둔다. 다시 그리기는 `waypoints` 참조가 바뀔 때(새 route, 1Hz, 최대 32점)만 한다. 화면 속성: 지도 요소에 `data-route-count`(경로점 수, 받기 전 빈 값)·`data-route-stale`, 경로점마다 `data-testid="waypoint"`·`data-order`(1부터)·`data-current`.
- 시연 점검이 렌더러와 무관하게 확인할 수 있도록, 개발 서버에서만 `window.__ugvcTrackPoints()`(Leaflet 궤적 레이어의 polyline들에 실제로 들어 있는 점 수, 조각 이음점 포함)를 두고 지도 요소에 `data-heading`을 둔다. 점 수는 그릴 때마다 세지 않고 점검 스크립트가 부를 때만 센다. `extend`할 선이 없으면 계획과 실행이 어긋난 결함이므로 예외로 드러낸다.

### 8.6 명령 패널 (REQ-CMD-001·004, ICD 7.2, 이슈 #27)

```mermaid
stateDiagram-v2
    [*] --> 확인대기: 버튼 (requestCommand)
    확인대기 --> [*]: 취소 / IF-03 연결 끝남 / 경고한 명령의 결과 도착
    확인대기 --> PENDING: 보내기 (confirmCommand, 보낼 수 있을 때만, 새 req_id)
    PENDING --> DONE: cmd_result (같은 req_id, 얼마나 늦든)
    PENDING --> UNCONFIRMED: IF-03 연결 끝남 (끊김, 기준선 재설정)
    note right of PENDING: 시간 경과는 상태를 바꾸지 않는다
    UNCONFIRMED --> DONE: 새 연결 뒤에 확정된 cmd_result
```

- **확인 절차(REQ-CMD-001):** 정지·복귀·경로점 버튼은 `HmiState.commands.draft`에 명령 내용(`CommandSpec`: STOP, RTB, 또는 좌표를 가진 WAYPOINT)을 둘 뿐 보내지 않는다. 패널은 확인 문구(경로점은 좌표 7자리)와 보내기·취소를 보인다. `commandSent()`는 draft를 소비해 기록을 만들므로, 확인 없이 보낸 기록은 만들 수 없다. 보내기를 두 번 눌러도 두 번째는 draft가 없어 보내지 않는다.
- **확인 단계의 수명:** 다음 때 확인 단계를 닫는다.
  - IF-03 연결이 끝남(끊김, 기준선 재설정): 끝나기 전 상황(재설정이면 데이터가 5초 넘게 늦던 때)에서 연 확인으로 새 연결에서 보내지 않기 위해서다.
  - 확인 단계가 경고하던 명령(아래 "다시 시도")의 결과 도착: 운용자가 확인하던 상황이 바뀌었으므로(예: 결과 미확인이던 복귀가 수락됨) 바뀐 결과를 보고 다시 판단하게 한다.

  차량 링크가 LOST가 될 때는 닫지 않는다. 그동안은 보내기만 막히고(아래), 운용자가 보는 화면은 그대로이기 때문이다.
- **보낼 수 있는지(REQ-CMD-004):** `commandBlock(state, conn)` 하나가 정한다. 차례로:
  1. IF-03이 열려 있지 않으면 "GW와 연결되지 않아 명령을 보낼 수 없음". SRS는 LOST만 정하지만, GW와 연결되지 않으면 명령을 전달할 길이 없고 링크 값도 이전 값이다.
  2. 이 연결에서 VEHICLE `link_status`를 아직 받지 않았으면 "차량 링크 상태 수신 전 · 명령을 보낼 수 없음"(`session.vehicleLinkSeen`). 재접속 직후의 `link.VEHICLE`은 이전 연결의 값이라, GW가 재시작해 차량 링크가 실제로 LOST여도 CONNECTED로 남아 있을 수 있다. GW는 접속 직후 link_status를 보내므로(ICD 7장) 보통 곧 풀린다. 기준선 재설정 재접속도 같다.
  3. 차량 링크가 LOST면 "차량 링크 LOST · 명령을 보낼 수 없음".

  버튼과 확인 단계의 보내기가 모두 이 판정으로 비활성되고, `confirmCommand()`도 보내기 직전에 다시 판정한다(확인 단계 중에 LOST가 되면 확인 단계는 남기고 보내지 않음). DEGRADED와 데이터 지연(STALE)은 막지 않는다. SRS는 LOST만 정하고, 지연 중에도 정지 명령은 보낼 수 있어야 하기 때문이다. **남는 위험:** STALE 동안의 링크 값은 2초 넘게 늦은 GW 판정이므로, 그사이 차량이 LOST가 됐어도 CONNECTED로 보고 보낼 수 있다. 그 명령은 GW가 SIM에 보내 TIMEOUT으로 끝난다(이때 GW 지연 CAUTION 경고가 떠 있다, 8.7).
- **req_id:** 보낼 때마다 `deps.newReqId()`로 새로 발급한다. 실제 값은 `crypto.getRandomValues` 128비트의 16진 32자다. `crypto.randomUUID`는 보안 맥락(https, localhost)에서만 있어 다른 PC에서 http로 연 HMI에서 쓸 수 없다.
- **결과 상태:** 보낸 명령은 PENDING(결과 대기), DONE(cmd_result 받음), UNCONFIRMED(결과 전에 IF-03 연결이 끝남) 중 하나다. 상태는 메시지와 연결 이벤트로만 바뀌고 **시간으로는 바뀌지 않는다.** GW가 결과를 낼 때까지의 시간에는 상한이 없기 때문이다. 늦은 판정은 max(예정 + 1.0s, 실제 송신 + 0.95s)이고(ICD 7.3), IF-03 전달은 2초까지 늦어도 FRESH이며(ICD 7장), 재설정 직전에는 그보다 늦다.
  - `resultReceived()`는 우리 req_id이고 아직 DONE이 아닌 것(PENDING, UNCONFIRMED)만 바꾼다. 다른 HMI의 명령 결과(ICD 7.1: 모든 HMI에 보냄)와 같은 결과의 재전달은 무시한다(형식이 맞으므로 폐기로 세지 않음).
  - 결과 대기 행은 "결과 대기 중 · N초"(첫 송신부터의 단조 시계 경과)로, 판정하지 않고 경과만 보인다. 운용자는 GW TIMEOUT(약 4초)보다 훨씬 오래 대기 중이면 이상을 알아볼 수 있다.
  - 기록은 최근 20개다. 결과를 아직 받지 못한 것은 늦은 결과를 맞출 수 있게 밀어내지 않는다. 화면은 5개.
- **결과를 받지 못하는 경우:**
  - GW는 접속한 HMI에 지난 `cmd_result`를 스스로 다시 보내지 않는다. 같은 req_id·같은 내용이 다시 올 때만 같은 결과를 다시 보내는데(ICD 7.2), HMI는 같은 req_id를 다시 보내지 않는다. 그래서 연결이 끝나면 그 연결에서 받지 못한 결과는 잃고, 새 연결 뒤에 확정되는 결과만 받는다. 연결이 끝나는 경우는 둘이고 같은 함수(`connectionEnded()`)로 다룬다. PENDING은 곧바로 UNCONFIRMED가 되고 확인 단계는 닫힌다. 화면은 "결과 미확인 · 이미 실행됐을 수 있음 (자동으로 다시 보내지 않음)"이다. 새 연결 뒤에 확정된 결과가 오면 DONE이다.
  - **IF-03 끊김:** GW가 살아 있으면 끊긴 동안 확정된 결과를 잃는다. GW가 다시 시작됐으면 req_id 기억도 사라져 결과가 영영 오지 않는다(ICD 7.2 한계).
  - **기준선 재설정 재접속:** 화면에는 연결 끊김으로 표시하지 않지만(GLOSSARY), 명령은 끊김과 같이 다룬다. 재접속은 밀린 메시지를 버리므로(ICD 7장) 결과를 잃는 창은 재접속 시간만이 아니다. 실제 전달 지연으로 재설정하면 버린 적체 수 초가 창이 된다. 시계 계단 변화로 생긴 거짓 늦음이면 창은 재접속 시간(보통 수 ms)뿐이다. 창이 짧아도 놓쳤는지는 HMI가 알 수 없으므로 같이 결과 미확인으로 둔다. 1차 리뷰 뒤에는 재설정 때 결과 대기를 유지했으나, 버린 적체 안에 결과가 있으면 그 명령이 영원히 결과 대기로 남았다(3차 리뷰 #1).
  - 같은 req_id로 GW에 되물으면 GW가 살아 있을 때는 실행 없이 같은 결과를 받을 수 있다(ICD 7.2). 그러나 이슈 #27의 "새 req_id" 방침과 부딪쳐 이 PR에서는 하지 않는다.
- **자동 재송신 금지(이슈 #27):** HMI는 command를 스스로 다시 보내지 않고, 보낸 명령을 같은 req_id로 다시 보내는 기능도 두지 않는다. 같은 연결에서는 다시 보낼 이유가 없다. GW는 연결된 HMI에 빈틈 없이 보내므로(ICD 7장) 결과는 반드시 오고, GW가 멈추면 무수신 4초에 연결이 끊긴다(8.4). 이슈 #27의 "같은 연결 안에서 응답 지연 때문에 다시 보낼 때만 같은 req_id" 항목은 "같은 req_id로 다시 보내지 않음"으로 대신한다.
- **다시 시도:** 운용자가 다시 시도하려면 패널에서 새 명령으로 확인 절차를 거친다(새 req_id). 확인할 명령과 같은 종류에 결과 대기(PENDING) 명령이 있거나 같은 종류의 가장 최근 명령이 결과 미확인이면(`sameKindUnresolved()`) 확인 단계가 "앞서 보낸 복귀 (RTB)의 결과를 아직 받지 못함 · 이미 실행됐을 수 있어 보내면 두 번 실행될 수 있음"을 경고한다. STOP은 두 번 실행돼도 정지 상태 그대로라 경고하지 않는다(정지를 늦추지 않기 위해서다). 경로점은 좌표와 관계없이 같은 종류로 본다. 더 새 같은 종류 명령이 결과를 받았으면 그보다 오래된 결과 미확인으로는 경고하지 않는다(결과 대기 중인 것은 GW가 아직 재전송 중일 수 있어 계속 경고한다). GW 재시작 등으로 결과가 영영 오지 않는 명령 때문에 경고가 늘 켜져 의미를 잃지 않게 하기 위해서다.
- **송신:** `WsConnection.send()`는 열린 소켓에만 보내고 대기열을 두지 않는다. 열린 연결이 없거나 소켓이 예외를 던지면 false이고, 컨트롤러는 기록을 만들지 않고 확인 단계를 남긴다. 브라우저 WebSocket은 CLOSING·CLOSED에서 예외 없이 버리므로, `browserSocket`은 `readyState`가 OPEN이 아니면 예외를 던져 실패를 알린다. 실패하면 소켓은 닫히는 중이라 곧 끊김으로 처리되고(확인 단계 닫힘, 사유 표시), 따로 실패 문구는 두지 않는다.
- **경로점 입력:** `waypointFromInput()`은 화면 입력 경계다. 부호와 소수점만 있는 소수 7자리 이하 십진수(지수·16진수·NaN·Infinity·쉼표 불가)이고 위도 −90~90, 경도 −180~180이어야 한다(ICD 7.2, 한계값은 `if03/messages.ts`의 `LAT_LIMIT`·`LON_LIMIT`). 7자리로 제한하는 이유: GW는 1e-7 deg 정수로 반올림해 싣는데(ICD 6.3), 8자리 이상이면 확인 화면(7자리)과 실제로 실리는 값이 1 LSB 다를 수 있다. 지도에서 경로점을 고르고 표시하는 일(REQ-HMI-001 경로점)은 이 범위가 아니다.

### 8.7 경고 체계 (REQ-HMI-003·004, SRS 표 3-1·3-2)

**구조:** 두 단계로 나눈다. 둘 다 `state/alerts.ts`의 순수 함수다.

1. `alertConditions(state, conn, fresh, now)`: 지금 성립한 조건의 목록. 이력이 없다. 입력은 이미 있는 판정이다(새 판정을 만들지 않는다). `now`(HMI 벽시계)는 신규 표적의 1.0초 창에만 쓴다.

   | 조건 (표 3-1) | 등급 | 입력 |
   |---|---|---|
   | 차량 링크 LOST | WARNING | 마지막으로 받은 VEHICLE `link_status` |
   | 차량 모드 FAULT | WARNING | 마지막 텔레메트리 `mode` |
   | 차량 Failsafe 정지 | WARNING | 마지막 텔레메트리 `flags`의 `FAILSAFE_ACTIVE` |
   | GW 연결 끊김 | WARNING | `gwHealth()`가 DISCONNECTED: WAITING_RETRY 또는 CONNECTING retry (배너와 같은 분류) |
   | GW 데이터 지연 | CAUTION | `gwHealth()`가 DELAYED: CONNECTING resync, 또는 OPEN이고 `freshness()`가 STALE (배너와 같은 분류) |
   | 명령 결과 TIMEOUT·REJECTED | CAUTION | `commands.sent`의 DONE이고 결과가 ACCEPTED가 아님. 명령마다(req_id) |
   | 명령 결과 미확인 | CAUTION | `commands.sent`의 UNCONFIRMED. 명령마다(req_id) |
   | 배터리 20% 이하 | CAUTION | 마지막 텔레메트리 `flags`의 `BATTERY_LOW`(SIM이 20% 이하로 정함, ICD 표 6-2. HMI는 따로 문턱을 두지 않는다) |
   | 탐지 노드 링크 LOST | CAUTION | 마지막으로 받은 DETECTOR `link_status`. GW가 첫 패킷 전이라 보고한 LOST(`last_rx_ts` null)도 LOST다 |
   | 차량 링크 DEGRADED | ADVISORY | 마지막으로 받은 VEHICLE `link_status` |
   | 탐지 노드 링크 DEGRADED | ADVISORY | 마지막으로 받은 DETECTOR `link_status` (송신원마다 조건 하나) |
   | 신규 표적 탐지 | ADVISORY | `classSeenAt[c]`: class c 객체를 가진 유효한 IF-03 `detection`을 마지막으로 받은 HMI 시각. 지금 − 그 시각 ≤ 1.0초면 성립. class마다(key `NEW_TARGET:<class>`) |

   - GW 연결이 끊겼거나 지연된 동안 차량 조건은 마지막으로 받은 값으로 판정한다(표 3-1 아래 문단). 상태가 연결을 넘어 남으므로(8.3) 그대로 된다.
   - **탐지 노드 링크(v0.10):** 차량 링크와 같은 입력·같은 규칙이다. HMI가 DETECTOR `link_status`를 한 번도 받지 않았으면(`null`) 경고하지 않는다. GW는 접속 직후 송신원별 `link_status`를 보내므로(ICD 7장), DET가 없으면 GW 접속 직후부터 탐지 노드 LOST CAUTION이 뜬다(시연 점검 1단계가 이를 확인한다). 이것은 SRS 표 3-1 그대로다: DET 없이 운용하면 탐지 기능이 없다는 사실을 알린다. v0.6에서 미룬 이유(DET가 없어 늘 떠 있음)는 DET 구현이 생기며 사라졌다.
   - **신규 표적(v0.10):** `apply()`가 유효한 `detection`의 객체 class마다 받은 시각을 `classSeenAt`에 적고(count 0은 아무것도 바꾸지 않음), `alertConditions(…, now)`가 1.0초 창으로 판정한다. 시각은 HMI 수신 시각이며 capture_ts를 쓰지 않는다(탐지 노드가 멈춰도 HMI 시계로 풀림). 영상 연결·박스 표시·탐지 노드 링크와 무관하게 받은 `detection`은 모두 쓴다. 풀림은 시간으로만 일어나므로 `tick`(250ms) 판정에서 반영된다: 마지막 수신 뒤 1.0초 초과 1.25초 이하. 같은 class가 1.0초 안에 이어지면 같은 경고이고, 1.0초 넘게 끊겼다 다시 오면 ADVISORY가 사라졌다 새로 생긴다(표 3-2). 같은 종류 표적 여러 개는 구분하지 않는다(추적 ID 없음). `classSeenAt`은 연결을 넘어 유지한다(IF-03 재접속 직후에도 1.0초 창은 HMI 시계로 이어진다).
   - 받은 적 없는 값으로는 경고하지 않는다. 링크 상태를 받기 전은 `null`이고(8.3), 텔레메트리를 받기 전은 `vehicle`이 `null`이다. 첫 접속 중(CONNECTING first)도 끊김이 아니다(배너도 "GW 접속 중"). 이렇게 하지 않으면 HMI를 열 때마다 첫 `link_status` 전 몇 ms 동안의 거짓 LOST가 "해제됨" 경고로 남아 운용자가 확인해야 한다.
   - 명령 결과 조건은 보낸 순서로 낸다. 한 번에 여러 개가 생겨도(재접속으로 여러 명령이 결과 미확인) 경고 번호가 보낸 순서를 따른다.
2. `reconcile(이전 목록, 조건)` → 새 목록과 `acknowledge(목록, id)` → 새 목록: 수명 규칙(표 3-2)은 이 둘에만 있다. 경고는 조건의 열쇠(`key`: 조건 종류, 명령 결과는 종류 + req_id)로 맞춘다. 등급과 "풀리지 않음" 여부는 종류별 표(`KINDS`) 하나에서 정한다.

```mermaid
stateDiagram-v2
    [*] --> ACTIVE: 조건 성립 (새 번호)
    ACTIVE --> CLEARED: 조건 풀림 (WARNING·CAUTION)
    ACTIVE --> [*]: 조건 풀림 (ADVISORY)
    ACTIVE --> ACKED: 확인 (WARNING·CAUTION)
    CLEARED --> ACTIVE: 조건 다시 성립 (같은 번호)
    CLEARED --> [*]: 확인
    ACKED --> [*]: 조건 풀림
    note right of ACTIVE: 명령 결과 경고는 조건이 풀려도 ACTIVE.<br/>확인하면 ACKED(화면에 안 보임)가 되고<br/>그 명령의 조건이 입력에서 사라질 때 지운다
```

- 화면 문구: ACTIVE는 문구만, CLEARED는 "해제됨", ACKED는 "확인됨". ADVISORY는 확인 버튼이 없다.
- **명령 결과 경고는 풀리지 않는다(표 3-2).** 결과 미확인 명령의 결과가 나중에 와도(UNCONFIRMED → DONE) 그 경고는 남는다. 결과를 확인하지 못했던 때가 있었다는 사실이고, 행의 결과는 명령 패널이 보인다. 결과 미확인 뒤 TIMEOUT이 오면 결과 미확인과 명령 실패는 다른 조건이라 경고가 둘이다.
- **확인한 명령 결과 경고를 다시 띄우지 않는 방법:** 결과 미확인 명령은 GW가 다시 시작되면 영원히 결과 미확인이다(8.6). 확인할 때 경고를 지우면 다음 판정에서 같은 조건으로 새 경고가 생긴다. 그래서 확인하면 ACKED로 두고 화면에서만 숨기며, 그 명령이 기록에서 사라지거나 상태가 바뀌어 조건이 입력에서 사라질 때 지운다. 결과를 받지 못한 기록은 지우지 않으므로(8.6, 이슈 #44의 기록 상한) 숨긴 경고도 그만큼 남는다. 상한은 이슈 #44에서 기록 상한과 함께 정한다.
- **멱등:** 같은 조건 목록으로 다시 부르면 같은 객체를 돌려준다. 그래서 `HmiController.view()`가 화면을 판정할 때마다 부른다. 상태가 바뀔 때(메시지, 연결 이벤트, 명령)와 `tick`(250ms)마다 불리므로, 메시지로 바뀌는 조건(차량 링크, 텔레메트리, 명령 결과, 연결 이벤트)은 그 메시지로 낸 화면에, 시간으로 바뀌는 조건(신선도 STALE)은 250ms 안에 경고가 된다.
- 경고 목록은 `HmiState`가 아니라 `HmiController`가 가진다. 연결 상태(`ConnView`)와 시각에 따른 판정(신선도)이 입력이라, 메시지만으로 바뀌는 `HmiState`의 성질(`apply`가 메시지 하나의 함수)을 깨지 않기 위해서다.
- **자리와 색(REQ-HMI-003):** WARNING·CAUTION은 배너 바로 아래 전체 폭에 WARNING이 위로 오게 놓는다(붉은색·호박색, 같은 등급은 최근 것부터). ADVISORY는 오른쪽 패널 맨 위에 파란색으로 놓는다. WARNING과 CAUTION을 한 띠에 두고 위아래로만 나눈 것은, 확인이 필요한 경고를 운용자가 한곳에서 보고 처리하게 하려는 것이다. 등급마다 띠를 따로 두면 CAUTION이 늘 때 WARNING 띠의 자리가 움직이지는 않지만 지도가 더 줄어든다. 등급 사이의 위치 구분은 "WARNING은 늘 CAUTION보다 위"로 하고, 색과 등급 표지로 함께 구분한다. 확인이 필요 없는 ADVISORY는 다른 자리(오른쪽 패널)에 둔다. 화면 요소는 `data-kind`·`data-level`·`data-state`를 가져 시연 점검이 문구가 아니라 속성으로 판정한다.
- **차량 LOST 경고 2.0s(REQ-HMI-004):** 마지막 유효 패킷부터 GW LOST 판정까지 1.0s + 판정 주기(50ms) 이하, GW는 전이를 그 판정 주기에 `link_status`로 내보낸다. HMI는 그 메시지를 받은 화면에 경고를 낸다(tick을 기다리지 않음). 측정 구간과 방법은 STP 3.23이다. 실측(같은 PC, 시계 차 0·+3s·−5s) 1015·1044·1005ms.
- **한계 (이슈 #51):** 새로 시작한 GW는 SIM 패킷을 받기 전 차량 `link_status` LOST(`last_rx_ts` null)를 보낸다. GW 재시작 직후(약 100ms 안)에 HMI가 재접속하면 차량 LOST WARNING이 떴다가 곧 "해제됨"으로 남아 확인을 요구한다. SIM 없이 접속했을 때의 LOST 경고는 의도한 동작이라, `last_rx_ts` null인 LOST를 일괄로 무시하지 않는다. MVP에서는 이 동작을 유지한다(사용자 결정, 2026-12-30). 고치려면 SRS 표 3-1의 "GW가 첫 패킷 전이라 보고한 LOST도 LOST다"를 바꿔야 한다. 검토한 안은 새 연결에서 처음 받은 `last_rx_ts` null LOST를, 그 전에 알던 상태가 LOST가 아닐 때 1.5초(DEGRADED 0.5초 + 1.0초) 미루는 것이다. 그동안 운용자에게는 "GW 연결 끊김" WARNING이 알린다.
- 영상 상태(연결 끊김, 영상 수신 없음)는 경고로 올리지 않고 영상 패널에만 표시한다(ICD 8.3). 탐지 노드가 멈추면 탐지 노드 링크 LOST 경고가 따로 난다.

### 8.8 영상과 탐지 결과 (REQ-AI-001·002, REQ-HMI-008, REQ-PERF-002, ICD 8장)

**경로.** 영상(IF-04)은 DET에서 HMI로 직접 오고, 탐지 결과(IF-03 `detection`)는 GW를 거쳐 온다(ADR-001). `HmiController`가 IF-03 연결과 영상 경로 `VideoFeed`(`app/videoFeed.ts`, 자기 IF-04 `WsConnection`을 가짐)를 따로 가지며, IF-03 `detection`을 `VideoFeed`에 넘긴다. 두 입력은 순수 모듈 `state/video.ts`의 한 상태 `VideoState`에 들어간다. `VideoState`는 이미지 핸들을 가지고 IF-04 연결 이벤트로도 바뀌므로 `HmiState`에 넣지 않는다(경고 목록과 같은 이유, 8.7). 디코드(`decode(jpeg) → Promise<이미지>`)와 해제(`release`)는 주입한다. 브라우저는 `createImageBitmap(Blob)`과 `ImageBitmap.close()`, 시험은 손으로 끝내는 가짜 디코드다.

```mermaid
stateDiagram-v2
    [*] --> 디코드중: 도착, 규칙 1~3 통과, 디코드 중 2개 미만 (order 발급)
    [*] --> 디코드대기: 도착, 규칙 1~3 통과, 디코드 중 2개
    디코드대기 --> 버림: 새 프레임 도착(대기는 가장 최근 1개) / 연결 닫힘
    디코드대기 --> 디코드중: 디코드 하나가 끝남(성공·실패)
    [*] --> 폐기: 규칙 1~3 위반 (영상 폐기 수)
    디코드중 --> 폐기: 디코드 실패 (규칙 4)
    디코드중 --> 버림: 연결 닫힘
    디코드중 --> 표시: 디코드 끝, 짝인 결과가 이미 있음
    디코드중 --> 버림: 디코드 끝, 화면의 프레임보다 앞
    디코드중 --> 보류: 디코드 끝, 짝 없음 (기한 = 받은 시각 + 0.5s)
    보류 --> 표시: 짝인 결과 도착 (박스와 함께) / 기한 지남, 지난 것 중 가장 뒤 (박스 없이)
    보류 --> 버림: 뒤 프레임 표시 / 연결 닫힘 / 보류 8개 초과(가장 앞)
```

- **경계 검증(`if04/frame.ts` `parseFrame`).** 규칙 1~3(텍스트, 16B 미만·1MiB 초과, SOI `FF D8` 아님)만 본다. 통과하면 frame_id·capture_ts·JPEG 바이트(헤더 뒤 전체, 복사 없이 같은 버퍼의 뷰)를 낸다. capture_ts는 `상위 32비트 × 2^32 + 하위 32비트`다. 곱은 정확하고 더하기에서 한 번만 반올림하므로 정확한 u64에 가장 가까운 double이며, IF-03 JSON을 `JSON.parse`로 읽은 값과 같다(시험은 2^53 넘는 값과 2^64−1로 확인). 규칙 4(디코드 실패)는 디코드가 끝난 뒤 `frameDecoded(…, null)`가 센다. 폐기 수 `discarded`는 IF-03 폐기 수와 따로 영상 패널에 보인다.
- **"받은 시각".** 유효한 프레임은 디코드가 끝난 시각(`frameDecoded`의 `at`)에 받은 것이다(ICD 8.2). 보류 기한, 짝 찾기, 영상 수신 없음, 지연 표본은 모두 이 시각만 쓴다. 그래서 표시하기로 정한 프레임은 이미 디코드되어 있다.
- **순서 `order`.** 규칙 1~3을 통과한 프레임마다 하나씩 늘어나는 번호다. 연결을 넘어 이어지므로 새 연결의 프레임은 앞 연결의 어느 프레임보다도 뒤다(ICD 8.3). frame_id로 정하지 않는다. 디코드는 끝나는 순서가 도착 순서와 다를 수 있으므로 보류 목록은 `order`로 정렬해 둔다.
- **디코드 중 상한(v0.10.1, ICD v0.21).** 순수 전이 `frameArrived`·`frameDecoded`가 시작할 디코드를 `Step.decode`로 돌려주고, `VideoFeed`는 그것만 `decode()`한다. 그래서 상태의 `decoding`(최대 2)이 실제로 진행 중인 디코드와 같다. 디코드 중이 2개일 때 온 프레임은 `waiting`(디코드 대기, 가장 최근 1개, JPEG 바이트를 가짐)에 두고, 새 프레임이 오면 바꾼다(앞의 것은 디코드하지 않고 버림). 디코드가 하나 끝나면(성공·실패) `frameDecoded`가 대기 프레임의 디코드를 돌려준다. 시작한 디코드는 연결이 닫힐 때 말고는 버리지 않는다. v0.10에서는 도착마다 디코드를 시작하고 상태에서만 가장 앞을 버렸다. 디코드 한 번이 프레임 간격의 2배(200ms)를 넘으면 끝나는 디코드마다 이미 뒤 두 프레임에 밀려 버려진 뒤라 한 장도 표시되지 않았고, 실제 진행 중인 디코드는 ⌈D/100ms⌉개로 늘었다(1차 리뷰 재현). 지금은 디코드가 D ms여도 계속 표시된다(시험 D = 50·150·201·250·1000ms). 평균 표시 간격은 대략 max(100ms, D/2)지만, D가 프레임 간격보다 길면 두 디코드가 약 100ms 차이로 짝지어 끝나 간격이 짧게(100ms)·길게(D − 100ms) 번갈아 나온다. 그래서 D가 1.1s를 넘으면 긴 틈마다 "영상 수신 없음"(1.0s 정의)이 잠깐 보인다.
- **닫힌 연결의 디코드(v0.10.2, ICD v0.22).** 연결이 닫혀도 브라우저 디코드는 끝날 때까지 돈다. `videoClosed`는 그 디코드의 order를 `orphans`로 옮기고, 상한은 `decoding + orphans`로 센다. 끝나면 `frameDecoded`가 결과를 버리고(폐기로 세지 않음, 이미지는 해제) 디코드 대기 프레임을 시작한다. v0.10.1은 닫힐 때 `decoding`을 비워, 디코드가 재접속 간격보다 길면 실제 진행 중인 디코드가 2개를 넘었다(2차 리뷰 재현: D = 1500ms에서 한 번 끊기면 4개).
- **동기 예외.** 주입한 `decode`가 Promise를 돌려주지 않고 throw해도 `VideoFeed`가 거부된 Promise로 바꿔 실패(규칙 4)로 끝낸다. 그러지 않으면 그 자리가 영구히 남아 두 번이면 이후 프레임이 모두 대기에 머문다. 끝남은 늘 비동기로 처리해 전이 도중에 다시 들어오지 않는다. 도착 순서 = 디코드를 시작한 순서는 그대로 성립한다: 대기는 가장 최근 1개뿐이고 앞서 도착한 프레임보다 늦게 시작한다.
- **목록과 상한.** 디코드 중 `decoding`(최대 2, 위), 디코드 대기 `waiting`(1개), 보류 `held`(최대 8, 가장 앞을 버림), 짝을 못 찾은 결과 `detections`(최대 32, 가장 먼저 받은 것을 버림), 화면의 프레임 `shown`(그 결과 포함, 결과 없이 표시했으면 `null`). 버림은 어떤 계수에도 넣지 않는다. 이미 버린 디코드의 결과는 `frameDecoded`가 같은 상태를 돌려줘 무시한다(실패여도 폐기로 세지 않음).
- **표시(`show`).** 프레임 하나를 표시하면 그보다 앞인 보류 프레임을 모두 버리고, 결과가 있으면 지연 표본 (표시한 시각 − capture_ts)을, 없으면 결과 없이 표시한 시각을 남긴다. 디코드가 끝난 프레임이 화면보다 앞이면 버리므로 화면은 순서를 거꾸로 가지 않는다. 표시하거나 버린 프레임의 결과(늦은 결과)는 `detections`에 들어가 짝 없이 밀려난다(그리지 않음). 신규 표적 판정은 `HmiState.classSeenAt`이 따로 하므로 늦은 결과도 쓰인다(8.7).
- **기한 판정 `videoTick`.** `App.vue`가 50ms마다 부른다(ICD 8.3 "50ms 이하 간격"). 기한(받은 시각 + 500ms, 경계 포함)이 지난 보류 프레임 중 가장 뒤의 것만 박스 없이 표시한다(앞의 것은 표시 규칙으로 버림). 바뀐 것이 없으면 같은 객체를 돌려주고, 컨트롤러는 그때 화면을 다시 내지 않는다(50ms마다 전체 화면 판정을 하지 않기 위해서다). 그래서 결과 없는 프레임은 받은 뒤 0.5~0.55초에 표시된다.
- **시계(v0.10.1).** 경과 판정(보류 0.5s, 영상 수신 없음 1.0s, 지연 창 10s)은 단조 시계(`monotonic()`)로 잰다. 지연 표본의 값(표시한 시각 − capture_ts)만 벽시계(`now()`, epoch ms)를 쓴다: capture_ts와 같은 시계여야 하기 때문이다. v0.10은 모두 벽시계여서 HMI PC 시계가 뒤로 보정되면 보류 프레임이 표시되지 않고(보류 상한으로만 빠짐) DET가 멈춰도 "영상 수신 중"이 남았다. IF-03 재접속 카운트다운·명령 경과와 같은 방식이다(8.4).
- **연결.** IF-04 연결은 IF-03과 같은 `WsConnection`이므로 접속 제한 5초, 무수신 4초, 재접속 1·2·4·5초가 그대로다(ICD 8.3이 가져오라는 세 가지). 기준선 재설정은 IF-04에 없다. ping 응답(ICD 8.1)은 브라우저가 자동으로 한다. OPEN이면 `videoOpened`, 재시도 대기(닫힘·제한 시간)면 `videoClosed`가 그 연결의 보류·디코드 중·디코드 대기 프레임을 모두 버린다. 화면의 프레임(박스 포함)과 `detections`는 그대로 둔다(결과는 IF-03에서 왔고, IF-03 재접속도 `detections`를 건드리지 않는다).
- **영상 상태(`videoStatus`).** 처음 접속 중은 "영상 접속 중"(ICD 8.3에 없는 문구다. IF-03 배너의 "GW 접속 중"과 같은 취지로, 아직 한 번도 닫히지 않은 첫 시도를 끊김으로 보이지 않는다. 5초 안에 열리지 않으면 "영상 연결 끊김"), 닫힌 뒤 다시 열릴 때까지(재접속 시도 중 포함)는 "영상 연결 끊김", 열린 연결에서 마지막 유효 프레임(없으면 연결 시각)부터 1.0초가 넘으면 "영상 수신 없음", 그 밖은 "영상 수신 중"이다. 수신 중이 아니면 마지막 프레임(박스 포함)을 흐리게 남긴다. 시간으로 바뀌는 "영상 수신 없음"은 `tick`(250ms)의 화면 판정이 반영한다. 영상 상태는 경고로 올리지 않는다(8.7).
- **박스(`boxView`).** 박스는 그 `detection`의 img_w·img_h에 대한 비율(0~1)로 낸다. `VideoPanel`은 캔버스 픽셀 크기를 JPEG 크기로 두고 CSS로 패널 폭에 맞춰 같은 비율로 줄이며(레터박스 없음), 박스는 비율 × 캔버스 크기로 그린다. 그래서 박스는 표시 크기에 비례하고 원점은 영상의 좌상단이다(ICD 8.3). JPEG 실제 크기가 img_w·img_h와 달라도 비율로 그린다. 캔버스는 표시한 프레임의 이미지가 바뀔 때와 캔버스가 생긴 직후에만 다시 그린다(`components/watchShownImage.ts`). 화면 판정마다 `VideoView.frame` 객체는 새로 만들어지므로 이미지 정체성과 캔버스를 다중 소스로 watch한다. v0.10.1의 "getter 하나가 배열을 돌려주는" 형태는 매번 새 배열이라 화면 판정마다 다시 그렸다(2차 리뷰).
- **지연(`latencyView`, REQ-PERF-002).** 표시한 시각이 지금부터 10초 안(경계 포함)인 표본의 p50·p95(최근접 순위: 오름차순 n개 중 ⌈p/100 × n⌉번째, ms 정수)와 표본 수, 같은 창의 결과 없이 표시한 수를 상태 패널에 보인다. 표본이 없으면 "—". 창은 HMI 시계로만 정해 IF-03·IF-04 재접속과 무관하게 이어진다. 표본 목록은 새 표본을 넣을 때 창 밖의 것을 지워 10초분(10Hz면 약 100개)만 둔다. 목표값은 TBD-01(측정 후).
- **이미지 해제.** 상태가 바뀔 때마다 `VideoFeed.commit()`이 이전 상태의 이미지(보류 + 화면)와 방금 디코드된 이미지 중 새 상태에 없는 것을 `release`한다(`imagesOf` 비교 한 곳). 버림, 다음 프레임 표시, 닫힌 연결의 늦은 디코드 결과가 모두 이 경로로 해제된다. `stop()`은 `videoStopped`(`videoClosed`에 더해 화면의 프레임도 비움)로 마지막 이미지까지 해제한다(v0.10.1). 영상 경로가 없는 컨트롤러(`deps.video` 없음)의 화면 값은 `idleFeedView`(접속 중, 프레임·표본 없음)다. 디코드 대기 프레임은 아직 이미지가 아니라 JPEG 바이트라 해제할 것이 없다.
- **화면 배치.** 영상 패널은 지도 영역 오른쪽 위에 겹쳐 둔다(폭은 지도의 45%, 최대 400px). 오른쪽 패널에 넣으면 1280 × 760 화면에서 상태 패널(링크 상태)이 밀려 보이지 않았다(육안 점검). 화면 속성: `data-testid="video-panel"`에 `data-status`(CONNECTING·OK·NO_VIDEO·DISCONNECTED), `data-stale`, `data-frame-id`, `data-box-count`, `data-with-result`. 상태 패널은 `latency-p50`·`latency-p95`·`latency-samples`·`latency-no-result`.
- **IF-04 주소.** 기본은 `ws://<페이지 호스트>:8081/video`이고 빌드 변수 `VITE_VIDEO_URL`로 바꾼다(`VITE_GW_URL`과 같은 방식).

### 8.9 시험

| 대상 | 방법 |
|---|---|
| `parseIf03` | `hmi/tests/fixtures/gw_if03_sample.jsonl`(실제 GW 출력: 위치 유효·무효 telemetry, detection, stats, link_status)을 그대로 넣어 본다. 이 표본은 `capture_gw_if03.py`가 GW를 실행해 만든다. 표본은 생성 시점의 형식이므로, GW의 IF-03 형식을 바꾸면 스크립트를 다시 돌린다. 현재 GW와의 일치는 시연 점검(실제 GW 출력이 파서를 거쳐야 화면이 ok가 됨)이 매번 확인한다 |
| `HmiController` | 가짜 소켓·타이머·벽시계·단조 시계(ms 단위)로 늦음 → 재설정(첫 늦은 stats부터 5~5.25초, 계단부터 ≤6.25초, 계단 위상 4가지) → 새 기준선 FRESH 전체 순환, 느린 재설정 접속은 궤적 분리, 단조 시계 카운트다운, 진짜 끊김 뒤 궤적 분리, 상태 패널 행. 경계값은 코드 상수가 아니라 ICD 값으로 확인 |
| `receiveText`, `apply`, `freshness`, `needsResync`, `view`, `trackSync` | 순수 함수. 시각을 인자로 넘겨 2000ms 경계·시계 차·계단 변화를 대기 없이 시험. 경로점은 `route` 검증(32개, 좌표 범위), 방문 순서 보관·이전 값 유지, `present().route`의 흐림 범위를 보고, `HmiController`에 가짜 소켓 텍스트(ICD 7.1 형식)로 넣어 화면 판정까지 확인(실제 GW·SIM ROUTE 시연 점검은 두 구현 병합 뒤). `planDraw` 연산을 실행한 결과가 상태 궤적과 같은지 무작위 8000메시지로 확인 |
| `WsConnection` | 가짜 소켓·가짜 타이머로 재접속 간격, 접속·무수신 제한, 예외, stop·재시작, 받은 메시지(텍스트·바이너리)를 그대로 넘김 |
| 영상 | `if04/frame.ts`·`state/video.ts` 순수 함수(규칙 1~4와 경계값, capture_ts double 일치, 짝 열쇠 둘 다, 박스 비율, 0.5s 경계, 결과 먼저 도착, 앞 프레임 버림·역행 없음, 기한 지난 것 중 가장 뒤, 상한 32·8과 버림, 디코드 중 2개·디코드 대기 1개, 새 연결 순서, 단조 시계 기한, 지연 창·최근접 순위·10초 경계)와 `HmiController`(IF-03·IF-04 가짜 소켓과 가짜 디코드, 타이머는 건 연결별로 기록: 재접속 1·2·4·5초, 접속·무수신 제한, 디코드 뒤 표시와 지연, 50ms `videoTick`으로 0.5~0.55초 표시, 폐기 수 분리, 이미지 해제(버림·교체·닫힌 연결의 늦은 디코드·`stop`), 디코드가 D = 50·150·201·250·1000ms 걸리는 5초를 사건 순서대로 돌려 진행 중 디코드 2개 이하·영상 수신 중 유지·표시 수, 닫힌 연결의 디코드도 상한에 셈, 동기로 throw하는 디코드, 벽시계 보정에도 기한 유지, 다시 그리기 횟수(실제 Vue watch), 탐지 노드 경고·신규 표적 풀림 1.0~1.25초). 기대값은 ICD 8장 값을 그대로 적는다. 실제 DET와의 시연 점검은 DET 병합 뒤 |
| 명령 패널 | `state/commands.ts` 순수 함수(확인 없는 기록 불가, 결과 대응, 끊김·재설정 → 결과 미확인과 확인 단계 닫힘, 결과 전 명령은 상한으로 밀리지 않음, 같은 종류 경고, 경로점 입력)와 `HmiController`(가짜 소켓이 받은 텍스트로 송신 여부·req_id 확인: 확인 절차, LOST·GW 끊김·재접속 뒤 link_status 전 차단, 끊김 뒤 10초 동안 재송신 없음, 30초 늦은 결과도 결과 대기 유지, 재설정의 버린 적체에서 잃은 결과는 결과 미확인, 다시 시도는 경고가 붙은 새 명령, 경고한 명령의 결과가 오면 확인 단계 닫힘). 시연 점검은 GW 진단의 `cmd sent` 줄로 실제 송신을 확인한다 |
| 경고 체계 | `state/alerts.ts` 순수 함수(조건별 등급, 받지 않은 값은 경고 아님, 탐지 노드 링크, class별 신규 표적 1.0초 경계, 수명 규칙 전이 전부, 명령 결과 경고, 순서)와 `HmiController`(LOST 경고가 그 메시지로 낸 화면에 있음, 데이터 지연은 tick 하나 안, GW 끊김 중 마지막 값, 확인 동작). 기대값은 SRS 표에서 옮긴다 |
| 화면 | `hmi/e2e/smoke.mjs`: 실제 GW·SIM·HMI(vite)와 Playwright로 시연 점검(STP 수준 D). 화면 속성(`data-level`, `data-stale`, `data-heading`)과 개발 서버 훅(`__ugvcTrackPoints`)으로 판정하고, `--clock-skew`로 시계 차가 있는 배치와, 실행 중 시계 +3초 계단 변화 뒤 회복(GW WebSocket 재접속 정확히 1회, `MutationObserver`로 기록한 배너 변화에 "기준선 재설정 중"이 있고 "GW 연결 끊김"이 없음)도 확인. 명령은 SIM(`python3 -m ugvc_sim`)의 ACK로 확인·취소·ACCEPTED, SIM을 `--drop-first`로 다시 띄워 ACK 없는 상태에서 결과 전 GW 재시작 뒤 재송신 없음과 경고가 붙은 새 명령(새 req_id)·TIMEOUT, LOST·GW 끊김 차단을 확인. 경고는 화면 속성(`data-kind`·`data-state`)으로 해제됨·확인·명령 결과 경고를 확인하고, SIM을 멈춰 차량 LOST 경고 지연(STP 3.23)을 잰다. 1단계는 DET 없이(IF-04는 아무도 듣지 않는 포트) 탐지 노드 LOST CAUTION과 영상 패널 `data-status` DISCONNECTED를, 1b단계는 그 포트로 띄운 DET(`python3 -m ugvc_det`, 결정적 스텁)로 영상 수신 중·표시 프레임별 박스 수(스텁 패턴)·신규 표적 ADVISORY 네 클래스·탐지 지연 p50·p95를, 마지막 단계는 DET를 멈춰 탐지 노드 LOST와 영상 연결 끊김·마지막 프레임 흐림을 확인한다. 2단계는 SIM을 `-v`로 띄워 보낸 TELEMETRY의 헤더 timestamp를 읽고, 상태 패널 차량 섹션의 `data-seq`가 바뀐 화면 프레임(`requestAnimationFrame`)까지의 지연(REQ-PERF-001, STP 3.34, 짝짓기·판정은 `e2e/telemetryLatency.mjs`)을 잰다. 단계 끝마다 IF-03·IF-04 폐기 0을 본다 |

## 9. 미정 사항

| 항목 | 정할 때 |
|---|---|
| 영상-탐지 종단 지연 목표값 (TBD-01, HMI는 측정·표시만 함, 8.8) | 탐지 모델 적용 후(ADR-004). 스텁 기준선은 STR 2장 |

## 10. DET 구조 (REQ-AI-004·005, ICD 6.2·8.1·8.2, ADR-004)

DET는 한 프로세스(`python -m ugvc_det`, `app.run`)다. asyncio 이벤트 루프 하나(단일 스레드)에서 10Hz 프레임 생성, IF-02 DETECTION 송신(UDP, GW 15002), IF-04 영상 서버(WebSocket, 8081 `/video`)가 함께 돈다. 스레드를 나누지 않으므로 프레임 번호·seq·접속 목록을 여러 실행 흐름이 공유하지 않는다. 두 인터페이스가 서로 막지 않는 것(ICD 8.1, ADR-001)은 "프레임 생성 쪽은 IF-04 송신을 기다리지 않는다"는 구조로 보장한다(아래 `publish`).

```mermaid
flowchart LR
    src["FrameSource<br/>JPEG 파일 순환"] --> loop["app.run<br/>Schedule 10Hz"]
    det["Detector.detect<br/>(교체 가능한 자리)"] --> loop
    loop --> rules["to_detection<br/>ICD 6.2 송신 규칙"]
    rules --> udp["IF-02 UDP<br/>DETECTION"]
    loop --> pub["VideoServer.publish<br/>기다리지 않음"]
    pub --> slot1["HMI 1<br/>LatestSlot → 송신 태스크"]
    pub --> slot2["HMI 2..4<br/>LatestSlot → 송신 태스크"]
```

| 모듈 | 책임 | 주요 타입·함수 |
|---|---|---|
| `frames.py` | JPEG 파일 읽기, 크기 해석, 순환 재생 | `JpegFrame`, `jpeg_size`, `FrameSource` |
| `detector.py` | 탐지기 자리와 그 밖의 송신 규칙(순수 함수) | `Detector`(Protocol), `RawObject`, `to_detection` |
| `stub.py` | MVP 결정적 스텁 탐지기 | `StubDetector` |
| `schedule.py` | 10Hz 예정 시각(SIM과 같은 규칙) | `Schedule` |
| `video.py` | IF-04 메시지 형식, HMI별 최신 1프레임, ping 판정, WebSocket 서버 | `video_message`, `LatestSlot`, `PingJudge`, `VideoServer` |
| `app.py` | 명령행, UDP 소켓, 프레임 루프 | `run`, `main` |

### 10.1 프레임 루프 (REQ-AI-004, ICD 6.2)

- 예정 시각은 `Schedule`(시작 시각부터 0.1s 간격, SIM `schedule.py`와 같은 규칙)이 정한다. 처리한 시각이 아니라 예정 시각에 더하므로 늦음이 쌓이지 않고, 한 주기 넘게 늦으면 밀린 주기를 몰아 내지 않고 지금부터 다시 잰다. 건너뛴 주기는 frame_id를 쓰지 않는다. `ugvc_sim`을 import하지 않으려고 같은 10줄짜리 클래스를 따로 둔다(DET가 SIM 패키지에 의존하지 않게).
- 예정 시각마다: `FrameSource.next()`로 JPEG 하나 → capture_ts(DET 벽시계, epoch ms) → `Detector.detect(frame_id, frame)` → `to_detection`으로 DETECTION → UDP 송신 → 같은 frame_id·capture_ts로 IF-04 메시지를 `publish`. frame_id는 0부터 1씩(u32 순환), DETECTION seq는 따로 0부터 센다.
- 시각(단조 시계, 벽시계)과 대기 함수는 `run`의 인자로 주입한다. 시험은 가짜 시계로 10Hz 순서와 늦은 주기 건너뛰기를 대기 없이 본다.
- UDP 송신 실패(OSError)는 기록만 하고 계속 돈다(SIM `_Sender`와 같이 실패 시작·회복 때만 한 줄). GW가 없어도 영상은 계속 나가야 한다(ADR-001).

### 10.2 탐지기 자리와 송신 규칙 (ADR-004)

- **자리.** `Detector.detect(frame_id, frame) -> Sequence[RawObject]` 하나다. `RawObject`는 탐지기가 낸 그대로의 값(클래스 정수, 0~1 신뢰도 실수, 그 프레임 픽셀 좌표 실수 박스)이다. 다른 크기로 추론하는 모델은 이 자리 안에서 박스를 프레임 크기로 환산해 돌려준다.
- **규칙은 자리 밖(`to_detection`, 순수 함수).** 순서: 신뢰도를 0~1로 자른 뒤 LSB로 반올림(0.5 올림) → 5000 미만 제외 → 표 6-3에 없는 클래스는 UNKNOWN(255) → 박스 가장자리를 정수 픽셀로 반올림하고 이미지 안으로 자름, 너비·높이가 0이면 제외 → 32개가 넘으면 신뢰도 높은 32개(같으면 탐지기 순서가 앞인 것). 보내는 순서는 신뢰도 내림차순이다. img_w·img_h는 그 JPEG에서 읽은 크기다. 탐지기를 바꿔도 이 규칙은 그대로다.
- **탐지기 경계.** 탐지기가 낸 값은 믿지 않는다. NaN·inf가 있는 객체는 버리고, 유한하지만 곱하거나 더하면 넘치는 값(신뢰도 1e305, x + w = 1e308 + 1e308)도 반올림 전에 범위로 잘라 예외가 나지 않는다. 경계가 정수라 "자른 뒤 반올림"은 "반올림 뒤 자름"과 결과가 같다. 그 밖의 예외(`detect` 자체가 던지는 것)는 정한 규칙이 없어 DET를 끝낸다.
- 반올림을 임계값보다 먼저 하므로 0.49996은 5000이 되어 나가고 0.49994는 나가지 않는다(ICD 6.2).

### 10.3 스텁 탐지기 패턴 (ADR-004)

`StubDetector`는 영상 내용을 보지 않고 frame_id만으로 결과를 낸다. 주기 50프레임(10Hz로 5초), k = frame_id mod 50, 박스는 640 × 480 기준 픽셀이다.

| k | 내보내는 결과 (`to_detection` 뒤) | 탐지기가 내는 것 중 걸러지는 것 |
|---|---|---|
| 0–9 | count 0 (1.0초) | — |
| 10–24 | PERSON 0.91, 박스가 오른쪽으로 프레임마다 12px 이동 | VEHICLE 0.30 (임계값 미만) |
| 25–29 | count 0 | — |
| 30–44 | VEHICLE 0.82(왼쪽으로 8px씩 이동), ARMORED_VEHICLE 0.67, UNKNOWN 0.55(표에 없는 클래스 9, 오른쪽 끝을 넘는 박스는 너비 40으로 잘림) | — |
| 45–49 | count 0 | — |

- 모든 클래스가 주기마다 1.0초 넘게 사라졌다가 다시 나타나므로, HMI는 5초마다 클래스별 신규 표적 경고(SRS 표 3-1)를 낸다. count 0인 프레임, 임계값 미만 객체, 표에 없는 클래스, 잘리는 박스가 모두 주기 안에 있어 시연과 통합 시험이 ICD 6.2의 모든 규칙을 지난다.
- 실제 모델로 바꾸면 이 표의 값은 사라지고, 시험은 형식·범위·주기로 판정한다(ADR-004 결과).

### 10.4 영상 원본 (JPEG 50장)

- 기본 영상은 `testdata/video/stub/000.jpg`~`049.jpg`(640 × 480 baseline JPEG)이고 `FrameSource`가 이름 순서로 끝없이 순환한다(파일 끝에서 처음으로, frame_id는 이어서 증가, ICD 6.2). 장 수가 스텁 주기와 같아 k번째 그림에 스텁의 k번째 박스 자리 도형이 그려져 있다. 그래서 HMI의 박스가 그림 위 도형에 겹친다. `--frames DIR`로 다른 JPEG 폴더를 재생할 수 있다.
- **외부 패키지를 실행에 쓰지 않으려고 미리 만든 파일을 둔다.** 실행 중 JPEG를 만들려면 Pillow 같은 이미지 라이브러리가 필요하고, 순수 Python 인코더는 640 × 480을 10Hz로 만들기에 느리다. 파일은 개발 도구 `tools/gen_det_frames.py`(Pillow 사용, 실행 의존성 아님)로 만들며, 스텁 패턴을 바꾸면 다시 만든다.
- img_w·img_h는 파일 이름이나 설정이 아니라 JPEG의 SOF0 표식에서 읽는다(`jpeg_size`). 그래서 DETECTION의 크기가 IF-04 JPEG 크기와 어긋날 수 없다(ICD 6.2). 시작할 때 모든 파일을 읽어 baseline이 아니거나 크기가 1~4096 밖이거나 IF-04 메시지가 1 MiB를 넘을 파일이 있으면 실행 전에 오류로 끝낸다(ICD 8.2).
- DET 실행 의존성은 `websockets`(IF-04 서버) 하나다. 통합 시험이 이미 쓰는 패키지이고 순수 Python이다.

### 10.5 IF-04 영상 서버 (REQ-AI-005, ICD 8.1·8.2)

- **형식.** 메시지 하나 = 바이너리 프레임 하나 = frame_id u32 BE + capture_ts u64 BE + JPEG(`video_message`).
- **경로·접속 수.** `websockets` 서버의 `process_request`에서 경로만 비교해(쿼리 무시) 다른 경로는 404, 접속 수가 4를 넘으면 503으로 답한다. 접속 수는 연결 객체가 TCP를 수락할 때(`connection_made`) 세고 닫힐 때(`connection_lost`) 뺀다. 그래서 핸드셰이크 중인 연결도 센다(ICD 8.1).
- **느린 HMI 격리(`LatestSlot`).** HMI마다 슬롯 하나와 송신 태스크 하나를 둔다. `publish`는 모든 슬롯에 새 메시지를 넣기만 하고(대기 중이던 것은 버림) 기다리지 않는다. 프레임 루프·UDP 송신·다른 HMI는 영향을 받지 않는다. 접속 전에 낸 프레임은 슬롯이 없으므로 보내지 않는다.
- **"보내지 못한 프레임"은 DET를 떠나지 않은 프레임이다.** 송신 태스크는 슬롯에서 하나를 꺼내 `send`한 뒤, 그 프레임이 DET를 다 떠날 때까지(`unsent_bytes` = 라이브러리 송신 버퍼 + 커널 송신 큐, Linux `SIOCOUTQ`가 0) 10ms 간격으로(주입한 대기 함수) 기다렸다가 다음 것을 꺼낸다. 이미 닫힌 소켓(fd −1)은 커널 큐를 보지 않는다. 커널 송신 큐는 HMI가 받았다고 응답(ACK)하지 않은 바이트다. 이렇게 하지 않으면 `send`가 라이브러리(32 KiB)·커널 송신 버퍼에 바로 넣고 돌아와 슬롯이 늘 비고, 느린 HMI에는 수 초 분량의 옛 프레임이 쌓여 차례로 가며, ping도 그 뒤로 밀려 응답하는 HMI가 ping timeout으로 끊긴다(PR #74 1차 리뷰 지적 1: 30 KB/s로 읽는 HMI가 늦음 3.3s 뒤 9s에 끊김).
- **늦음 상한.** 그래서 HMI마다 DET 안의 프레임은 "보내는 중 1개 + 슬롯 1개"뿐이다. HMI가 받는 프레임이 DET에서 기다린 시간은 앞 프레임의 전송 시간 + 그 프레임 자신의 전송 시간 + 10ms 이하다(전송 시간 = 프레임 크기 ÷ HMI가 읽는 속도). ping은 보내는 중인 프레임 하나 뒤에만 밀린다. 기본 영상(약 5 KB)을 20·30 KB/s로 읽는 HMI는 끊기지 않고, 받은 프레임의 늦음(HMI 수신 버퍼 4 KiB 포함)이 각각 약 0.7s·0.45s다(TC-AI-005-10은 1.0s 이하로 판정). **한계:**
  - HMI 쪽 커널이 이미 받아 ACK한 바이트(HMI 수신 버퍼, 브라우저 내부 대기열)는 DET가 보지 못한다. 그래서 HMI가 메시지를 늦게 비우면 이 격리가 작동하지 않는다. 옛 프레임이 HMI 쪽에 쌓여 늦음이 계속 커지고, ping도 그 뒤에 밀려 수 초 뒤 `ping timeout`으로 끊긴다. 실제 Chromium에서 `onmessage`가 메시지마다 메인 스레드를 300ms 막으면 늦음이 최대 13.6s까지 커지고 21s에 끊겼다(1000ms면 36s, 41s에 끊김, 막지 않으면 늦음 2ms, PR #74 2차 리뷰). HMI는 IF-04 메시지를 받는 즉시 검증·디코드 대기열(ICD 8.2·8.3, 디코드 중 2개 상한)로 넘기고 메인 스레드를 오래 막지 않아야 한다(HMI 쪽 요구, 이슈 #79). TC-AI-005-10이 HMI 수신 버퍼를 4 KiB로 줄이는 것도 이 경우를 DET 시험에서 빼기 위해서다. ICD 8.1(v0.23)이 이를 HMI 의무("받은 메시지를 바로 비운다")로 정했다. HMI는 `createImageBitmap`으로 비동기 디코드하며, 시연 점검이 실제 Chromium에서 IF-04 `onmessage` 처리 시간을 잰다(STP TC-HMI-008-16, 최대 약 0.7ms).
  - 커널 송신 큐는 HMI가 ACK할 때 줄어든다. 그래서 프레임마다 왕복 시간(RTT)과 HMI 쪽 지연 ACK(Linux 약 40ms, Windows 최대 200ms)가 더해진다. "RTT + HMI 지연 ACK + 전송 시간"이 프레임 간격 100ms보다 짧으면 슬롯이 늘 비어 건너뜀이 없다. DET를 별도 네트워크 네임스페이스(veth, MTU 1500)에 두고 Linux HMI로 잰 결과, 카메라 크기 프레임(약 72 KiB)에서도 건너뛴 프레임 0, 지연은 loopback과 같았다(STR 2장). 인위 RTT와 Windows HMI(지연 ACK 최대 200ms, 이 조건을 넘어 건너뛸 수 있음)는 재지 못했다. 원격 HMI 배치는 MVP 범위 밖이라 실측과 보내지 않은 바이트만 세는 `SIOCOUTQNSD` 검토를 이슈 #82로 남긴다.
  - `SIOCOUTQ`가 없는 플랫폼에서는 라이브러리 송신 버퍼만 본다.
- **ping 판정(`PingJudge`, 순수 상태 기계).** 연결마다 2.0초 주기 태스크가 판정한다: 직전 판정 뒤 받은 것이 있으면 통과, 없고 아직 ping을 보내지 않았으면 ping, ping을 보낸 뒤에도 받은 것이 없으면 끊음. HMI가 보낸 메시지(무시함)와 pong이 모두 "받은 것"이다. ping 송신은 판정 태스크와 따로 돌려, 막힌 연결에 쓰기를 기다리느라 판정이 멈추지 않게 한다. `websockets`의 내장 keepalive는 끄고(내장은 받은 것과 무관하게 ping 주기를 정한다) 이 판정만 쓴다. 판정 주기와 대기 함수는 주입하므로 시험은 짧은 판정 주기로 끊김까지 확인한다.
- **끊기.** 판정으로 끊을 때는 GW(7장)와 같이 close 프레임 없이 TCP를 닫는다(막힌 HMI에는 close 프레임도 닿지 않는다). 수락한 연결이 닫힐 때마다 사유를 stderr에 한 줄 쓴다: `ping timeout`, `send error: ...`, `closed by HMI (code N)`, `closed by DET (code N)`(라이브러리가 닫음: 1009 등), `connection lost`, `server shutdown`(종료로 끊은 핸드셰이크 중 연결 포함), 그리고 `_handle`에 들어가지 못한 연결의 `rejected 404 (경로)`, `rejected 503 (over 4 connections)`, `handshake not completed`(요청 전에 끊김 또는 `websockets`의 핸드셰이크 기한 `open_timeout` 10s).
- **종료.** `stop()`은 새 연결을 받지 않고 남은 연결(핸드셰이크 중 포함)을 모두 바로 끊는다. 핸드셰이크 중인 연결의 `open_timeout`을 기다리지 않는다. 첫 SIGINT·SIGTERM은 이 정상 종료를, 두 번째 신호는 바로 종료(종료 코드 128 + 신호 번호)를 한다.
- 기본 주소는 127.0.0.1:8081이고 `--video-host`·`--video-port`로 바꾼다. 포트 0이면 OS가 고른 포트를 시작 메시지(`IF-04 ws://<host>:<port>/video`, stderr)로 알린다(통합 시험용, GW IF-03과 같은 방식).

### 10.6 시험

| 대상 | 방법 |
|---|---|
| `to_detection`, `StubDetector`, `jpeg_size`, `FrameSource` | 순수 함수. 반올림·임계값 경계, 상위 32개와 동률, 클래스 매핑, 박스 자르기, 스텁 패턴(주기 안에 count 0·네 클래스·임계값 미만·1초 넘는 부재 뒤 재등장), 실제 JPEG 50장의 크기 |
| `app.run` | 가짜 단조 시계·벽시계·대기 함수, 가짜 UDP 소켓·영상 출력으로 10Hz frame_id 순서, 프레임마다 DETECTION 하나, 두 인터페이스의 frame_id·capture_ts 일치, 늦은 주기 건너뛰기 |
| `LatestSlot`, `PingJudge`, `video_message` | 순수 로직. 최신 1개만 남음, 무응답이면 ping 뒤 끊음, 응답하면 유지 |
| `VideoServer` | 실제 소켓(포트 0)과 실제 이벤트 루프(STP 2.2 예외): 404·거절 기록, 핸드셰이크 중 연결 포함 5번째 503, 접속 뒤 프레임만, 읽지 않는 HMI(수신 버퍼 4 KiB)가 있어도 다른 HMI·DETECTION이 10Hz, 20·30 KB/s로 읽는 HMI가 끊기지 않고 최신 프레임을 받음(실제 판정 주기 2.0s), 짧은 판정 주기로 무응답 HMI 끊김, 핸드셰이크 중 연결이 있어도 바로 종료 |
| DET → GW | 통합 시험: 실제 GW와 DET 프로세스, GW IF-03 `detection` 중계·DETECTOR 링크 CONNECTED·오류 없음 |
