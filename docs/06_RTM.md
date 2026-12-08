# 요구사항 추적표 (RTM)

| 항목 | 내용 |
|---|---|
| 문서번호 | UGVC-RTM-001 |
| 시스템 | AI 표적 탐지 기반 UGV 원격 관제 시스템 (가칭 UGVC) |
| 작성일 | 2026-12-07 |
| 입력 | UGVC-SRS-001 v0.18, UGVC-STP-001 v0.49, 실제 시험 목록(gtest·pytest·vitest) |

> 이 문서는 `tools/rtm.py`가 만든다. 손으로 고치지 않는다. 입력 문서나 시험이 바뀌면 다시 만들고, `tools/rtm.py <ugvc_tests> --check`가 저장된 문서가 낡았는지 본다. 생성 문서라 개정 이력을 따로 두지 않는다(입력 문서의 개정 이력과 Git 이력이 대신한다).

## 1. 읽는 법

- 요구사항(SRS 3장) → TC(STP 3장, TC ID의 요구사항 번호로 연결) → 시험(TC 표 "테스트" 열의 이름)으로 잇는다.
- 시험 이름은 실제 시험 목록과 대조했다. STP에 있는데 코드에 없거나, TC가 시험 이름도 시연 점검 참조도 없이 검사 스크립트만 가리키면 "시험 없음"이다.
- 수준: U 단위, I 통합, D 시연 점검(`hmi/e2e/smoke.mjs`), R 검사 (STP 2.1).
- 상태: 추적됨 = TC가 있고 그 시험이 모두 코드에 있으며 시험이나 시연 점검이 하나 이상 있음, TC 없음 = MVP 요구사항인데 TC가 없음, 범위 밖 = 고도화 단계라 아직 TC가 없음. 시험 통과 여부는 STR(05)이 기록한다.

## 2. 요약

| 항목 | 값 |
|---|---|
| 요구사항 | 39개 (MVP 34, 고도화 5) |
| 상태 | **TC 없음** 1, **시험 없음** 1, 범위 밖(고도화) 5, 추적됨 32 |
| TC | 309개 (U250 I41 D17 R1) |
| TC가 가리키는 시험 이름 | 348개, 코드에 없는 이름 0개 |
| 실제 시험 | gtest 147, vitest 119, pytest 267 (도구 자체 시험 포함) |
| 정합성 점검 (4장) | TC와 다른 REQ ID를 단 시험 1, TC 두 개 이상에 적힌 시험 3, STP 밖 REQ 시험 57 |

## 3. 요구사항별 추적

| 요구사항 | 검증 | 단계 | TC | 수준 | 시험 | STP 밖 시험 | 상태 |
|---|---|---|---|---|---|---|---|
| [REQ-COM-001](#req-com-001) | T | MVP | TC-COM-001-01~05 | U4 I1 | 6 | 9 | 추적됨 |
| [REQ-COM-002](#req-com-002) | T | MVP | TC-COM-002-01~14 | U14 | 14 | 15 | 추적됨 |
| [REQ-COM-003](#req-com-003) | T | MVP | TC-COM-003-01~09 | U9 | 9 | - | 추적됨 |
| [REQ-COM-004](#req-com-004) | T | MVP | TC-COM-004-01~04 | U4 | 4 | 2 | 추적됨 |
| [REQ-COM-005](#req-com-005) | T | MVP | TC-COM-005-01~09 | U8 I1 | 10 | 5 | 추적됨 |
| [REQ-COM-006](#req-com-006) | T | MVP | TC-COM-006-01~06 | U6 | 6 | 2 | 추적됨 |
| [REQ-COM-007](#req-com-007) | T | MVP | TC-COM-007-01~03 | U1 I2 | 3 | 3 | 추적됨 |
| [REQ-COM-008](#req-com-008) | T | MVP | TC-COM-008-01~15 | I15 | 16 | - | 추적됨 |
| [REQ-CMD-001](#req-cmd-001) | D | MVP | TC-CMD-001-01~13 | U11 D2 | 14 | - | 추적됨 |
| [REQ-CMD-002](#req-cmd-002) | T | MVP | TC-CMD-002-01~10, 12~19 | U12 I6 | 43 | - | 추적됨 |
| [REQ-CMD-003](#req-cmd-003) | T | MVP | TC-CMD-003-01~06 | U4 I2 | 9 | - | 추적됨 |
| [REQ-CMD-004](#req-cmd-004) | D | MVP | TC-CMD-004-01~03 | U2 D1 | 2 | - | 추적됨 |
| [REQ-CMD-005](#req-cmd-005) | T | MVP | TC-CMD-005-01~03 | U2 I1 | 6 | - | 추적됨 |
| [REQ-CMD-006](#req-cmd-006) | T | MVP | TC-CMD-006-01~04 | U4 | 8 | - | 추적됨 |
| [REQ-CMD-007](#req-cmd-007) | T | MVP | TC-CMD-007-01~17 | U15 I2 | 17 | - | 추적됨 |
| [REQ-AI-001](#req-ai-001) | T | MVP | TC-AI-001-01~04 | U3 D1 | 3 | 1 | 추적됨 |
| [REQ-AI-002](#req-ai-002) | T | MVP | TC-AI-002-01~13 | U13 | 13 | - | 추적됨 |
| [REQ-AI-003](#req-ai-003) | D | 고도화 | - | - | 0 | - | 범위 밖(고도화) |
| [REQ-AI-004](#req-ai-004) | T | MVP | TC-AI-004-01~17 | U16 I1 | 17 | - | 추적됨 |
| [REQ-AI-005](#req-ai-005) | T | MVP | TC-AI-005-01~11 | U11 | 11 | - | 추적됨 |
| [REQ-HMI-001](#req-hmi-001) | D | MVP | TC-HMI-001-01~13 | U11 D2 | 15 | - | 추적됨 |
| [REQ-HMI-002](#req-hmi-002) | D | MVP | TC-HMI-002-01~05, 07 | U5 D1 | 5 | - | 추적됨 |
| [REQ-HMI-003](#req-hmi-003) | D | MVP | TC-HMI-003-01~08 | U7 D1 | 7 | - | 추적됨 |
| [REQ-HMI-004](#req-hmi-004) | T | MVP | TC-HMI-004-01~12 | U9 D3 | 10 | - | 추적됨 |
| [REQ-HMI-005](#req-hmi-005) | D | 고도화 | - | - | 0 | - | 범위 밖(고도화) |
| [REQ-HMI-006](#req-hmi-006) | T | MVP | TC-HMI-006-01~22 | U20 D2 | 26 | - | 추적됨 |
| [REQ-HMI-007](#req-hmi-007) | T | MVP | TC-HMI-007-01~08 | U8 | 10 | - | 추적됨 |
| [REQ-HMI-008](#req-hmi-008) | T | MVP | TC-HMI-008-01~16 | U13 D3 | 13 | - | 추적됨 |
| [REQ-LOG-001](#req-log-001) | T | MVP | TC-LOG-001-01~09 | U7 I2 | 9 | - | 추적됨 |
| [REQ-LOG-002](#req-log-002) | D | 고도화 | - | - | 0 | - | 범위 밖(고도화) |
| [REQ-LOG-003](#req-log-003) | T | MVP | TC-LOG-003-01~03, 05~19 | U12 I6 | 18 | - | 추적됨 |
| [REQ-PERF-001](#req-perf-001) | T | MVP | - | - | 0 | - | **TC 없음** |
| [REQ-PERF-002](#req-perf-002) | T | MVP | TC-PERF-002-01~02 | U1 D1 | 1 | - | 추적됨 |
| [REQ-PERF-003](#req-perf-003) | T | 고도화 | - | - | 0 | - | 범위 밖(고도화) |
| [REQ-SAFE-001](#req-safe-001) | T | MVP | TC-SAFE-001-01~08 | U8 | 9 | 3 | 추적됨 |
| [REQ-SAFE-002](#req-safe-002) | T | MVP | TC-SAFE-002-01~09 | U8 I1 | 11 | - | 추적됨 |
| [REQ-SAFE-003](#req-safe-003) | T | MVP | TC-SAFE-003-01~03 | U2 I1 | 3 | - | 추적됨 |
| [REQ-QUAL-001](#req-qual-001) | I | MVP | TC-QUAL-001-01 | R1 | 0 | 17 | **시험 없음** |
| [REQ-QUAL-002](#req-qual-002) | I | 고도화 | - | - | 0 | - | 범위 밖(고도화) |

### COM 통신

#### REQ-COM-001

> GW는 IF-01로 수신한 TELEMETRY 메시지를 ICD에 따라 파싱하여야 하며, 10Hz 입력을 유실 없이 처리하여야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-COM-001-01 | U | `Codec.REQ_COM_001_decode_telemetry` |
| TC-COM-001-02 | U | `Codec.REQ_COM_001_decode_bounds` |
| TC-COM-001-03 | U | `Codec.REQ_COM_001_encode_matches_vector`<br>`test_REQ_COM_001_encode_matches_vector` |
| TC-COM-001-04 | U | `Validator.REQ_COM_001_reserved_bits_ignored` |
| TC-COM-001-05 | I | `test_REQ_COM_001_10hz_no_loss` |

#### REQ-COM-002

> GW는 ICD 9장의 검증 규칙을 위반한 패킷을 폐기하고, 위반 원인별 오류 계수를 유지하여야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-COM-002-01 | U | `Validator.REQ_COM_002_accepts_valid` |
| TC-COM-002-02 | U | `Crc16.REQ_COM_002_standard_vector` |
| TC-COM-002-03 | U | `Validator.REQ_COM_002_rule1_too_short` |
| TC-COM-002-04 | U | `Validator.REQ_COM_002_rule2_bad_sync` |
| TC-COM-002-05 | U | `Validator.REQ_COM_002_rule3_bad_version` |
| TC-COM-002-06 | U | `Validator.REQ_COM_002_rule4_len_mismatch` |
| TC-COM-002-07 | U | `Validator.REQ_COM_002_rule5_bad_crc` |
| TC-COM-002-08 | U | `Validator.REQ_COM_002_rule6_type_not_allowed` |
| TC-COM-002-09 | U | `Validator.REQ_COM_002_rule7_type_length` |
| TC-COM-002-10 | U | `Validator.REQ_COM_002_rule8_telemetry_range` |
| TC-COM-002-11 | U | `Validator.REQ_COM_002_rule8_detection_range` |
| TC-COM-002-12 | U | `Validator.REQ_COM_002_rule8_ack_range` |
| TC-COM-002-13 | U | `Validator.REQ_COM_002_first_failure_only` |
| TC-COM-002-14 | U | `Validator.REQ_COM_002_counters_accumulate` |

#### REQ-COM-003

> GW는 송신원별로 마지막 유효 패킷 수신 후 경과 시간이 0.5초 이상이면 DEGRADED, 1.0초 이상이면 LOST로 링크 상태를 판정하여야 한다. 첫 유효 패킷을 받기 전의 링크 상태는 LOST이다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-COM-003-01 | U | `LinkFixture.REQ_COM_003_initially_lost` |
| TC-COM-003-02 | U | `LinkFixture.REQ_COM_003_connected_before_500ms` |
| TC-COM-003-03 | U | `LinkFixture.REQ_COM_003_degraded_at_500ms` |
| TC-COM-003-04 | U | `LinkFixture.REQ_COM_003_degraded_before_1s` |
| TC-COM-003-05 | U | `LinkFixture.REQ_COM_003_lost_at_1s` |
| TC-COM-003-06 | U | `LinkFixture.REQ_COM_003_valid_packet_resets` |
| TC-COM-003-07 | U | `GatewayFixture.REQ_COM_003_rejected_does_not_reset` |
| TC-COM-003-08 | U | `GatewayFixture.REQ_COM_003_sources_independent` |
| TC-COM-003-09 | U | `GatewayFixture.REQ_COM_003_any_stream_refreshes` |

#### REQ-COM-004

> GW는 LOST 상태에서 유효 패킷을 다시 수신하면 즉시 CONNECTED로 복귀하고, 상태 전이를 이벤트로 기록하여야 한다. 시작 시 초기 상태(LOST)는 전이가 아니므로 기록하지 않는다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-COM-004-01 | U | `LinkFixture.REQ_COM_004_lost_to_connected` |
| TC-COM-004-02 | U | `LinkFixture.REQ_COM_004_transition_events` |
| TC-COM-004-03 | U | `LinkFixture.REQ_COM_004_no_event_without_change` |
| TC-COM-004-04 | U | `LinkFixture.REQ_COM_004_no_event_at_startup` |

#### REQ-COM-005

> GW는 스트림별 seq 누락으로 유실 패킷 수를 산출하고, 송신원별 최근 10초 유실률(유실 / (수신 + 유실), 그 송신원의 모든 스트림 합산, 10초 동안 수신·유실이 없으면 값 없음)을 1Hz로 HMI에 제공하여야 한다. 늦게 도착한 패킷은 유실 수를 줄이지 않는다. ACK 스트림은 seq 누락을 유실로 세지 않는다(SIM 수신부가 다시 시작하면 seq가 0부터 다시 시작해 누락 값이 의미 없다, ICD 9장).

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-COM-005-01 | U | `SeqTracker.REQ_COM_005_contiguous_no_loss` |
| TC-COM-005-02 | U | `SeqTracker.REQ_COM_005_gap_counts_loss` |
| TC-COM-005-03 | U | `SeqTracker.REQ_COM_005_wraparound` |
| TC-COM-005-04 | U | `LossRate.REQ_COM_005_formula` |
| TC-COM-005-05 | U | `LossRate.REQ_COM_005_window_10s` |
| TC-COM-005-06 | U | `LossRate.REQ_COM_005_empty_is_null` |
| TC-COM-005-07 | U | `GatewayFixture.REQ_COM_005_ack_stream_is_not_counted_for_loss` |
| TC-COM-005-08 | I | `test_REQ_COM_005_stats_1hz` |
| TC-COM-005-09 | U | `GatewayFixture.REQ_COM_005_rebase_after_lost`<br>`SeqTracker.REQ_COM_005_rebase_accepts_any_seq` |

#### REQ-COM-006

> GW는 같은 스트림에서 직전에 처리한 seq보다 RFC 1982 순환 비교상 뒤가 아닌 seq(이전이거나 같은 seq)를 가진 패킷을 역순 도착으로 폐기하고 order로 계수하여야 한다. 차이가 정확히 2^31이면 뒤가 아닌 것으로 본다. ACK 스트림은 제외한다(ACK는 cmd_id로 짝을 짓는다, ICD 9장).

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-COM-006-01 | U | `SeqTracker.REQ_COM_006_older_rejected` |
| TC-COM-006-02 | U | `SeqTracker.REQ_COM_006_duplicate_rejected` |
| TC-COM-006-03 | U | `SeqTracker.REQ_COM_006_rfc1982_boundary` |
| TC-COM-006-04 | U | `SeqTracker.REQ_COM_006_late_arrival_keeps_loss` |
| TC-COM-006-05 | U | `SeqTracker.REQ_COM_006_first_packet_is_base` |
| TC-COM-006-06 | U | `GatewayFixture.REQ_COM_006_ack_stream_is_not_order_checked` |

#### REQ-COM-007

> GW는 동작하는 동안 차량 링크 상태와 무관하게 IF-01로 HEARTBEAT를 1Hz로 송신하여야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-COM-007-01 | U | `Heartbeat.REQ_COM_007_emits_1hz` |
| TC-COM-007-02 | I | `test_REQ_COM_007_heartbeat_sent_while_vehicle_lost` |
| TC-COM-007-03 | I | `test_REQ_COM_007_heartbeat_interval` |

#### REQ-COM-008

> GW는 IF-03(WebSocket `/ws`)에 접속한 모든 HMI에 IF-03 메시지(ICD 7.1)를 보내야 하며, 새로 접속한 HMI에는 접속 직후 송신원별 현재 link_status와 stats를 보내야 한다. HMI 하나가 메시지를 읽지 않아도 판정 주기, HEARTBEAT 송신, 다른 HMI로의 전달은 멈추지 않아야 한다 (GW가 보낸 ping에 2.0초 안에 응답하지 않거나 송신 대기열 상한을 넘긴 HMI는 연결을 끊는다. HMI의 화면 처리 지연은 HMI가 `ts`로 감시한다, TBD-04).

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-COM-008-01 | I | `test_REQ_COM_008_ws_relays_same_messages_as_stdout` |
| TC-COM-008-02 | I | `test_REQ_COM_008_new_session_gets_current_link_status` |
| TC-COM-008-03 | I | `test_REQ_COM_008_all_sessions_receive` |
| TC-COM-008-04 | I | `test_REQ_COM_008_other_path_rejected` |
| TC-COM-008-05 | I | `test_REQ_COM_008_hmi_message_does_not_break_session` |
| TC-COM-008-06 | I | `test_REQ_COM_008_stalled_session_is_closed_without_blocking_others` |
| TC-COM-008-07 | I | `test_REQ_COM_008_hmi_text_cannot_forge_diagnostics` |
| TC-COM-008-08 | I | `test_REQ_COM_008_path_with_query_accepted` |
| TC-COM-008-09 | I | `test_REQ_COM_008_session_limit`<br>`test_REQ_COM_008_session_limit_concurrent` |
| TC-COM-008-10 | I | `test_REQ_COM_008_accept_error_backs_off` |
| TC-COM-008-11 | I | `test_REQ_COM_008_stalled_hmi_closed_within_lag_limit` |
| TC-COM-008-12 | I | `test_REQ_COM_008_lag_limit_timing` |
| TC-COM-008-13 | I | `test_REQ_COM_008_hmi_answering_ping_within_limit_stays` |
| TC-COM-008-14 | I | `test_REQ_COM_008_hmi_answering_ping_late_is_closed` |
| TC-COM-008-15 | I | `test_REQ_COM_008_pre_handshake_flood_bounded` |

### CMD 명령

#### REQ-CMD-001

> HMI는 모든 명령(정지, 복귀, 경로점 이동)을 운용자 확인 절차를 거친 뒤에만 송신하여야 한다.

검증 D, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-CMD-001-01 | U | `commands.test.ts > REQ_CMD_001 command text follows ICD 7.2 with coordinates only for WAYPOINT` |
| TC-CMD-001-02 | U | `hmiController.test.ts > REQ_CMD_001 a command button only opens confirmation, cancel sends nothing, confirm sends once` |
| TC-CMD-001-03 | U | `commands.test.ts > REQ_CMD_001 a sent record exists only for a confirmed draft and commands without a result are never pushed out` |
| TC-CMD-001-04 | U | `hmiController.test.ts > REQ_CMD_001 each confirmed command has its own req_id and shows its cmd_result`<br>`commands.test.ts > REQ_CMD_001 results match our req_id once, a disconnect leaves pending commands unconfirmed and closes the confirmation` |
| TC-CMD-001-05 | U | `hmiController.test.ts > REQ_CMD_001 a command whose result was not received is never resent automatically after a disconnect`<br>`commands.test.ts > REQ_CMD_001 results match our req_id once, a disconnect leaves pending commands unconfirmed and closes the confirmation` |
| TC-CMD-001-06 | U | `hmiController.test.ts > REQ_CMD_001 trying again is a new confirmed command with a new req_id, warned while the earlier one has no result`<br>`commands.test.ts > REQ_CMD_001 confirmation warns about an unresolved command of the same kind except STOP` |
| TC-CMD-001-07 | U | `commands.test.ts > REQ_CMD_001 waypoint input accepts decimal degrees within ICD 7.2 ranges only` |
| TC-CMD-001-08 | D | `hmi/e2e/smoke.mjs` |
| TC-CMD-001-09 | D | `hmi/e2e/smoke.mjs` |
| TC-CMD-001-10 | U | `wsConnection.test.ts > REQ_CMD_001 send() writes only to an open socket and never queues or resends` |
| TC-CMD-001-11 | U | `hmiController.test.ts > REQ_CMD_001 a command keeps waiting for its result however late it comes, and a result after a resync still counts` |
| TC-CMD-001-12 | U | `hmiController.test.ts > REQ_CMD_001 a late result of the warned command closes the open confirmation so nothing is sent on it` |
| TC-CMD-001-13 | U | `hmiController.test.ts > REQ_CMD_001 a result lost in the backlog dropped by a baseline resync ends as unconfirmed, and a newer result of the same kind ends the warning`<br>`hmiController.test.ts > REQ_CMD_001 a baseline resync closes an open confirmation so nothing is sent on it` |

#### REQ-CMD-002

> GW는 COMMAND 송신 후 1.0초 안에 ACK를 받지 못하면 같은 cmd_id로 최대 3회 재전송하고, 모두 실패하면 HMI에 TIMEOUT 결과를 전달하여야 한다. GW는 대기 중이거나 최근에 결과를 보낸 req_id로 다시 온 명령을 다시 송신하지 않아야 한다(ICD 7.2 req_id 규칙).

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-CMD-002-01 | U | `CommandTrackerTest.REQ_CMD_002_first_send_is_immediate_attempt_1`<br>`CommandTrackerTest.REQ_CMD_002_cmd_id_skips_0_on_wrap`<br>`CommandTrackerTest.REQ_CMD_002_cmd_id_start_follows_the_clock_so_a_restarted_gw_does_not_reuse_ids` |
| TC-CMD-002-02 | U | `CommandTrackerTest.REQ_CMD_002_resend_at_1000ms_not_before_with_same_cmd_id` |
| TC-CMD-002-03 | U | `CommandTrackerTest.REQ_CMD_002_no_ack_sends_four_times_then_timeout_at_4s` |
| TC-CMD-002-04 | U | `CommandTrackerTest.REQ_CMD_002_ack_before_timeout_gives_accepted_with_attempts_and_stops_resending`<br>`CommandTrackerTest.REQ_CMD_002_ack_results_are_mapped` |
| TC-CMD-002-05 | U | `CommandTrackerTest.REQ_CMD_002_same_req_id_while_pending_is_ignored_and_logged`<br>`CommandTrackerTest.REQ_CMD_002_resubmitted_req_id_gets_the_same_result_without_resending`<br>`CommandTrackerTest.REQ_CMD_002_recent_results_are_bounded`<br>`CommandTrackerTest.REQ_CMD_002_invalid_command_is_rejected_unless_its_req_id_is_in_use`<br>`CommandTrackerTest.REQ_CMD_002_concurrent_commands_have_independent_timers`<br>`CommandTrackerTest.REQ_CMD_002_late_ack_after_timeout_is_unknown_and_gives_no_result` |
| TC-CMD-002-06 | U | `If03Command.REQ_CMD_002_stop_and_rtb_ignore_coordinates`<br>`If03Command.REQ_CMD_002_ts_is_optional`<br>`If03Command.REQ_CMD_002_waypoint_converts_to_e7_with_rounding`<br>`If03Command.REQ_CMD_002_waypoint_accepts_range_limits_and_integers`<br>`If03Command.REQ_CMD_002_waypoint_out_of_range_or_missing_or_non_finite_is_rejected_with_req_id`<br>`If03Command.REQ_CMD_002_overflowing_or_nan_number_is_rejected`<br>`If03Command.REQ_CMD_002_unknown_or_non_string_cmd_type_is_rejected_with_req_id`<br>`If03Command.REQ_CMD_002_bad_req_id_is_rejected_without_req_id`<br>`If03Command.REQ_CMD_002_malformed_input_is_rejected_without_req_id` |
| TC-CMD-002-07 | U | `If03Command.REQ_CMD_002_cmd_result_json_shape`<br>`If03Command.REQ_CMD_002_cmd_result_without_cmd_id_is_null`<br>`If03Command.REQ_CMD_002_cmd_result_names_all_results`<br>`Codec.REQ_QUAL_001_command_matches_vectors`<br>`Codec.REQ_CMD_002_cmd_type_names` |
| TC-CMD-002-08 | I | `test_REQ_CMD_002_command_accepted_on_first_send`<br>`test_REQ_CMD_002_lost_first_send_is_retransmitted_after_1s`<br>`test_REQ_CMD_002_no_ack_times_out_after_three_retransmits`<br>`test_REQ_CMD_002_waypoint_is_relayed` |
| TC-CMD-002-09 | I | `test_REQ_CMD_002_invalid_hmi_command_is_rejected_without_sending` |
| TC-CMD-002-10 | U | `CommandTrackerTest.REQ_CMD_002_resend_schedule_does_not_drift_with_late_polls` |
| TC-CMD-002-12 | I | `test_REQ_CMD_002_restarted_sim_uplink_acks_are_accepted` |
| TC-CMD-002-13 | I | `test_REQ_CMD_002_invalid_command_with_pending_req_id_does_not_give_a_second_result`<br>`test_REQ_CMD_002_same_req_id_from_another_hmi_is_not_sent_and_both_hmis_get_the_result` |
| TC-CMD-002-14 | I | `test_REQ_CMD_002_hmi_resending_after_missing_the_result_does_not_execute_twice` |
| TC-CMD-002-15 | U | `CommandTrackerTest.REQ_CMD_002_rejected_req_id_is_remembered_so_it_has_one_result` |
| TC-CMD-002-16 | U | `CommandTrackerTest.REQ_CMD_002_resend_after_a_poll_stall_still_waits_for_ack` |
| TC-CMD-002-17 | I | `test_REQ_CMD_002_corrected_command_with_a_rejected_req_id_is_not_sent` |
| TC-CMD-002-18 | U | `CommandTrackerTest.REQ_CMD_002_resend_0_9s_late_does_not_shorten_the_next_wait` |
| TC-CMD-002-19 | U | `CommandTrackerTest.REQ_CMD_002_rejects_do_not_push_out_results_of_sent_commands`<br>`CommandTrackerTest.REQ_CMD_002_sent_commands_do_not_push_out_rejects` |

#### REQ-CMD-003

> SIM은 이미 수신한 cmd_id의 COMMAND를 다시 받으면 재실행하지 않고 이전 결과로 ACK만 다시 송신하여야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-CMD-003-01 | U | `test_REQ_CMD_003_duplicate_cmd_id_resends_same_ack_without_executing`<br>`test_REQ_CMD_003_duplicate_of_rejected_command_resends_rejection` |
| TC-CMD-003-02 | U | `test_REQ_CMD_003_different_cmd_ids_are_independent`<br>`test_REQ_CMD_003_memory_is_bounded_and_forgets_oldest` |
| TC-CMD-003-03 | U | `test_REQ_CMD_003_ack_frame_is_valid_and_seq_increments` |
| TC-CMD-003-04 | U | `test_REQ_CMD_003_listen_duplicate_gets_same_ack`<br>`test_REQ_CMD_003_drop_first_ignores_first_command_then_acks_retransmission` |
| TC-CMD-003-05 | I | `test_REQ_CMD_003_retransmitted_command_executes_once` |
| TC-CMD-003-06 | I | `test_REQ_CMD_003_restarted_gw_does_not_reuse_cmd_ids` |

#### REQ-CMD-004

> HMI는 차량 링크가 LOST일 때 명령 버튼을 비활성화하고 그 사유를 표시하여야 한다.

검증 D, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-CMD-004-01 | U | `hmiController.test.ts > REQ_CMD_004 vehicle link LOST or no GW connection disables commands with the reason and confirm sends nothing` |
| TC-CMD-004-02 | D | `hmi/e2e/smoke.mjs` |
| TC-CMD-004-03 | U | `hmiController.test.ts > REQ_CMD_004 after a reconnect commands stay disabled until the new connection reports the vehicle link` |

#### REQ-CMD-005

> GW는 모든 명령의 송신, 재전송, 결과를 이벤트로 기록하여야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-CMD-005-01 | U | `CommandTrackerTest.REQ_CMD_005_events_in_order_sent_resent_result` |
| TC-CMD-005-02 | U | `CommandTrackerTest.REQ_CMD_005_duplicate_ack_is_unknown`<br>`CommandTrackerTest.REQ_CMD_005_ack_with_unassigned_cmd_id_is_unknown_and_keeps_pending`<br>`CommandTrackerTest.REQ_CMD_005_ack_with_undefined_result_is_unknown_and_keeps_pending` |
| TC-CMD-005-03 | I | `test_REQ_CMD_005_sends_retransmits_and_result_are_logged`<br>`test_REQ_CMD_005_req_id_cannot_forge_diagnostic_lines` |

#### REQ-CMD-006

> SIM은 필드 값이 ICD 6.3 범위를 벗어난 COMMAND(cmd_type이 표 6-4에 없음, WAYPOINT 좌표가 범위 밖)를 실행하지 않고 ACK result REJECTED_INVALID로 응답하여야 한다. cmd_id가 0인 COMMAND는 응답 없이 폐기한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-CMD-006-01 | U | `test_REQ_CMD_006_cmd_id_0_is_dropped` |
| TC-CMD-006-02 | U | `test_REQ_CMD_006_out_of_range_command_is_parsed_as_invalid`<br>`test_REQ_CMD_006_acks_rejected_invalid`<br>`test_REQ_CMD_006_invalid_command_is_not_executed` |
| TC-CMD-006-03 | U | `test_REQ_CMD_006_waypoint_bounds_accepted`<br>`test_REQ_CMD_006_valid_command_accepted_and_executed` |
| TC-CMD-006-04 | U | `test_REQ_CMD_006_listen_rejects_invalid_over_udp`<br>`test_REQ_CMD_006_listen_cmd_id_0_gets_no_ack` |

#### REQ-CMD-007

> SIM은 남은 경로점 목록을 ROUTE(ICD 6.6)로 경로가 바뀔 때 즉시, 그리고 1Hz로 보고하여야 한다. SIM은 경로점을 32개까지 가지며, 남은 경로가 32개일 때 받은 WAYPOINT는 실행하지 않고 ACK result REJECTED_STATE로 응답하여야 한다. GW는 유효한 ROUTE를 IF-03 `route`(ICD 7.1)로 모든 HMI에 중계하여야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-CMD-007-01 | U | `Validator.REQ_CMD_007_accepts_route_on_vehicle_port` |
| TC-CMD-007-02 | U | `Validator.REQ_CMD_007_rejects_route_by_rules_6_to_8` |
| TC-CMD-007-03 | U | `Codec.REQ_CMD_007_route_matches_vectors` |
| TC-CMD-007-04 | U | `GatewayFixture.REQ_CMD_007_route_is_own_vehicle_stream` |
| TC-CMD-007-05 | U | `If03.REQ_CMD_007_route_fields` |
| TC-CMD-007-06 | U | `test_REQ_CMD_007_route_reports_remaining_waypoints_as_they_change` |
| TC-CMD-007-07 | U | `test_REQ_CMD_007_failsafe_clears_route` |
| TC-CMD-007-08 | U | `test_REQ_CMD_007_waypoint_rejected_state_when_route_full` |
| TC-CMD-007-09 | U | `test_REQ_CMD_007_route_reporter_sends_on_change_and_every_second` |
| TC-CMD-007-10 | U | `test_REQ_CMD_007_process_sends_route_on_change_and_every_second` |
| TC-CMD-007-11 | I | `test_REQ_CMD_007_route_relayed_from_sim_to_hmi` |
| TC-CMD-007-12 | I | `test_REQ_CMD_007_full_route_rejects_waypoint_with_rejected_state` |
| TC-CMD-007-13 | U | `test_REQ_CMD_007_route_matches_vector` |
| TC-CMD-007-14 | U | `test_REQ_CMD_007_route_length_must_match_count` |
| TC-CMD-007-15 | U | `test_REQ_CMD_007_route_reporter_does_not_burst_after_stall` |
| TC-CMD-007-16 | U | `test_REQ_CMD_007_process_sends_no_stale_route_once_failsafe_holds` |
| TC-CMD-007-17 | U | `test_REQ_CMD_007_process_reports_empty_route_within_one_wait_after_failsafe` |

### AI 탐지

#### REQ-AI-001

> HMI는 탐지 박스를 frame_id와 capture_ts가 모두 같은 영상 프레임(IF-04) 위에만 표시하여야 한다. 박스 좌표는 그 DETECTION의 img_w·img_h를 기준으로 표시된 영상 크기에 비례해 그린다(ICD 8.3).

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-AI-001-01 | U | `video.test.ts > REQ_AI_001 a result is paired only with the frame whose frame_id and capture_ts are both equal` |
| TC-AI-001-02 | U | `video.test.ts > REQ_AI_001 box coordinates are proportional to the displayed size against the detection img_w and img_h` |
| TC-AI-001-03 | U | `watchShownImage.test.ts > REQ_AI_001 the video canvas redraws only when the shown image changes, not on every new view` |
| TC-AI-001-04 | D | `hmi/e2e/smoke.mjs` |

#### REQ-AI-002

> HMI는 영상 프레임을 받으면 같은 프레임의 탐지 결과가 올 때까지 최대 0.5초 보류했다가 박스와 함께 표시하고, 0.5초 안에 오지 않으면 박스 없이 표시하여야 한다(ICD 8.3에 따라 버리는 프레임 제외). 그 프레임을 표시하거나 버린 뒤 온 결과는 그리지 않는다. "받은" 시각, 보류·버림의 세부 규칙은 ICD 8.2·8.3을 따른다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-AI-002-01 | U | `video.test.ts > REQ_AI_002 a frame is held up to 0.5s for its result and then shown without boxes` |
| TC-AI-002-02 | U | `video.test.ts > REQ_AI_002 a result received before the frame shows the frame as soon as it is decoded` |
| TC-AI-002-03 | U | `video.test.ts > REQ_AI_002 showing a frame drops earlier held frames and the screen never goes back` |
| TC-AI-002-04 | U | `video.test.ts > REQ_AI_002 when several held frames pass the deadline only the latest is shown` |
| TC-AI-002-05 | U | `video.test.ts > REQ_AI_002 the result list keeps 32 and held frames 8, dropping the earliest` |
| TC-AI-002-06 | U | `video.test.ts > REQ_AI_002 frames of a new connection come after the shown frame of the previous one` |
| TC-AI-002-07 | U | `videoController.test.ts > REQ_AI_002 a frame from the video socket is shown with its IF-03 result once decoded` |
| TC-AI-002-08 | U | `videoController.test.ts > REQ_AI_002 without a result the frame is shown without boxes by the 50ms video tick 0.5 to 0.55s after it is received` |
| TC-AI-002-09 | U | `video.test.ts > REQ_AI_002 with two decodes in flight a new frame waits as the only latest one and starts when a decode ends` |
| TC-AI-002-10 | U | `video.test.ts > REQ_AI_002 the hold deadline and no-video follow the monotonic clock, while latency uses the wall clock` |
| TC-AI-002-11 | U | `videoController.test.ts > REQ_AI_002 frames keep showing when a decode takes longer than the frame interval` |
| TC-AI-002-12 | U | `videoController.test.ts > REQ_AI_002 the hold deadline in the controller follows the monotonic clock when the wall clock steps back` |
| TC-AI-002-13 | U | `video.test.ts > REQ_AI_002 decodes still running from a closed connection count toward the limit of two until they end` |

#### REQ-AI-003

> HMI는 운용자가 신뢰도 임계값을 조정할 수 있어야 하며, 임계값 미만의 탐지는 표시하지 않아야 한다.

검증 D, 단계 고도화, 상태 범위 밖(고도화)

#### REQ-AI-004

> DET는 송신하는 영상 프레임마다 DETECTION 1개를 IF-02로 송신하여야 하며, 탐지한 객체가 없어도 count 0으로 송신하여야 한다. 한 프레임의 DETECTION과 IF-04 프레임은 같은 frame_id와 capture_ts를 가진다. DET는 신뢰도 0.5 미만 객체를 보내지 않으며(고정 임계값, 운용자 조정은 REQ-AI-003), 남은 객체가 32개를 넘으면 신뢰도가 높은 32개만 보낸다(ICD 6.2).

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-AI-004-01 | U | `test_REQ_AI_004_empty_result_is_count_0` |
| TC-AI-004-02 | U | `test_REQ_AI_004_confidence_rounded_before_threshold` |
| TC-AI-004-03 | U | `test_REQ_AI_004_keeps_top_32_by_confidence_ties_by_order` |
| TC-AI-004-04 | U | `test_REQ_AI_004_unknown_class_maps_to_255` |
| TC-AI-004-05 | U | `test_REQ_AI_004_box_clipped_to_image_and_zero_size_dropped` |
| TC-AI-004-06 | U | `test_REQ_AI_004_image_size_from_jpeg` |
| TC-AI-004-07 | U | `test_REQ_AI_004_stub_is_deterministic_by_frame_id` |
| TC-AI-004-08 | U | `test_REQ_AI_004_stub_pattern_covers_empty_classes_threshold_and_reappearance` |
| TC-AI-004-09 | U | `test_REQ_AI_004_jpeg_size_reads_baseline_sof` |
| TC-AI-004-10 | U | `test_REQ_AI_004_jpeg_size_rejects_invalid` |
| TC-AI-004-11 | U | `test_REQ_AI_004_frame_source_cycles_files` |
| TC-AI-004-12 | U | `test_REQ_AI_004_stub_frames_are_valid_640x480` |
| TC-AI-004-13 | U | `test_REQ_AI_004_frames_every_100ms_from_frame_id_0` |
| TC-AI-004-14 | U | `test_REQ_AI_004_late_periods_skipped_without_frame_id` |
| TC-AI-004-15 | I | `test_REQ_AI_004_det_detections_relayed_by_gw` |
| TC-AI-004-16 | U | `test_REQ_AI_004_send_error_does_not_stop_frames` |
| TC-AI-004-17 | U | `test_REQ_AI_004_overflowing_detector_values_do_not_stop_detection` |

#### REQ-AI-005

> DET는 IF-04(WebSocket `/video`)에 접속한 HMI(최대 4개)에 영상 프레임을 송신하여야 하며, HMI 하나가 느리거나 멈춰도 프레임 생성, DETECTION 송신, 다른 HMI로의 송신은 지연되지 않아야 한다. 아직 보내지 못한 프레임은 HMI마다 가장 최근 1개만 두고 앞의 것은 버린다(ICD 8.1).

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-AI-005-01 | U | `test_REQ_AI_005_video_message_format` |
| TC-AI-005-02 | U | `test_REQ_AI_005_latest_slot_keeps_only_newest` |
| TC-AI-005-03 | U | `test_REQ_AI_005_ping_judge_pings_then_closes_without_reply` |
| TC-AI-005-04 | U | `test_REQ_AI_005_ping_judge_keeps_responsive_client` |
| TC-AI-005-05 | U | `test_REQ_AI_005_other_path_404` |
| TC-AI-005-06 | U | `test_REQ_AI_005_fifth_connection_503_counting_handshaking` |
| TC-AI-005-07 | U | `test_REQ_AI_005_client_gets_only_frames_after_connect` |
| TC-AI-005-08 | U | `test_REQ_AI_005_stalled_client_does_not_delay_others_or_detection` |
| TC-AI-005-09 | U | `test_REQ_AI_005_unresponsive_client_closed_by_ping_timeout` |
| TC-AI-005-10 | U | `test_REQ_AI_005_slow_reading_client_gets_latest_frames_and_stays_connected` |
| TC-AI-005-11 | U | `test_REQ_AI_005_stop_does_not_wait_for_handshaking_connection` |

### HMI 관제 화면

#### REQ-HMI-001

> HMI는 지도 위에 차량의 현재 위치, 진행 방향, 이동 궤적, 경로점을 표시하여야 한다. 경로점은 SIM이 보고한 남은 경로(ICD 6.6 ROUTE)를 방문 순서대로 표시하며, 지금 향하는 경로점을 구분한다.

검증 D, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-HMI-001-01 | U | `hmiState.test.ts > REQ_HMI_001 telemetry updates position and appends to the track` |
| TC-HMI-001-02 | U | `hmiState.test.ts > REQ_HMI_001 track never exceeds TRACK_MAX_POINTS and drops the oldest points in blocks` |
| TC-HMI-001-03 | D | `hmi/e2e/smoke.mjs` |
| TC-HMI-001-04 | U | `hmiState.test.ts > REQ_HMI_001 position without GPS_VALID does not move the vehicle or the track` |
| TC-HMI-001-05 | U | `hmiState.test.ts > REQ_HMI_001 track starts a new segment after GPS loss, vehicle LOST or GW disconnect` |
| TC-HMI-001-06 | U | `trackSync.test.ts > REQ_HMI_001 plans extend, new line and rebuild from successive apply() results`<br>`trackSync.test.ts > REQ_HMI_001 executing the planned ops always draws exactly the state track`<br>`trackSync.test.ts > REQ_HMI_001 rebuilds only when the oldest points are trimmed`<br>`trackSync.test.ts > REQ_HMI_001 chunks share end points so the drawn line has no gaps` |
| TC-HMI-001-07 | U | `hmiState.test.ts > REQ_HMI_001 brief GPS_VALID flicker keeps the segment so the track stays drawable` |
| TC-HMI-001-08 | U | `hmiController.test.ts > REQ_HMI_001 a real IF-03 disconnect starts a new track segment` |
| TC-HMI-001-09 | U | `hmiController.test.ts > REQ_HMI_001 a resync connection that opens after 3s breaks the track`<br>`hmiController.test.ts > REQ_HMI_001 a resync connection that opens at once but skips about 30 seq breaks the track` |
| TC-HMI-001-10 | U | `hmiState.test.ts > REQ_HMI_001 a gap of 10 or more telemetry seq numbers breaks the track, 9 does not` |
| TC-HMI-001-11 | U | `hmiState.test.ts > REQ_HMI_001 the route replaces the remaining waypoints in visit order and survives as the previous value` |
| TC-HMI-001-12 | U | `hmiController.test.ts > REQ_HMI_001 the route from the GW reaches the map view in visit order and stays as the dimmed previous value after a disconnect` |
| TC-HMI-001-13 | D | `hmi/e2e/smoke.mjs` |

#### REQ-HMI-002

> HMI는 속도, 배터리, 운용 모드, 링크 상태, 유실률, 지연 시간을 상태 패널에 표시하여야 한다.

검증 D, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-HMI-002-01 | U | `hmiState.test.ts > REQ_HMI_002 starts with no link state until the GW reports one` |
| TC-HMI-002-02 | U | `hmiState.test.ts > REQ_HMI_002 link_status and stats update per source` |
| TC-HMI-002-03 | D | `hmi/e2e/smoke.mjs` |
| TC-HMI-002-04 | U | `view.test.ts > REQ_HMI_002 link age uses the connection baseline, not the raw GW clock` |
| TC-HMI-002-05 | U | `view.test.ts > REQ_HMI_002 battery color follows BATTERY_LOW and position shows invalid without GPS_VALID` |
| TC-HMI-002-07 | U | `hmiController.test.ts > REQ_HMI_002 the status panel rows come from the same judgement as the banner` |

#### REQ-HMI-003

> HMI는 경고를 WARNING, CAUTION, ADVISORY 3단계로 색과 위치를 구분해 표시하고, WARNING과 CAUTION은 운용자가 확인하기 전까지 유지하여야 한다. 경고의 발생·확인·해제는 표 3-2를 따른다.

검증 D, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-HMI-003-01 | U | `alerts.test.ts > REQ_HMI_003 a warning that clears before acknowledgement stays as cleared until acknowledged` |
| TC-HMI-003-02 | U | `alerts.test.ts > REQ_HMI_003 acknowledging while the condition lasts keeps it as acknowledged until the condition clears` |
| TC-HMI-003-03 | U | `alerts.test.ts > REQ_HMI_003 a condition back while cleared reactivates the same alert, after it is gone it is a new alert` |
| TC-HMI-003-04 | U | `alerts.test.ts > REQ_HMI_003 an advisory needs no acknowledgement and goes away with its condition` |
| TC-HMI-003-05 | U | `alerts.test.ts > REQ_HMI_003 command result alerts are one per command, do not clear, and are gone for good once acknowledged` |
| TC-HMI-003-06 | U | `alerts.test.ts > REQ_HMI_003 rows are WARNING, then CAUTION, then ADVISORY, newest first within a level` |
| TC-HMI-003-07 | U | `hmiController.test.ts > REQ_HMI_003 the operator acknowledges an alert through the controller` |
| TC-HMI-003-08 | D | `hmi/e2e/smoke.mjs` |

#### REQ-HMI-004

> HMI는 표 3-1의 조건에 따라 경고를 발생시켜야 하며, 차량 링크 LOST 경고는 마지막 유효 패킷 수신 후 2.0초 안에 표시되어야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-HMI-004-01 | U | `alerts.test.ts > REQ_HMI_004 each table 3-1 condition in scope raises an alert of its level` |
| TC-HMI-004-02 | U | `alerts.test.ts > REQ_HMI_004 no alert comes from values never received or from the first connection attempt` |
| TC-HMI-004-03 | U | `alerts.test.ts > REQ_HMI_004 vehicle conditions keep the last received values while the GW is down`<br>`hmiController.test.ts > REQ_HMI_004 a GW disconnect raises a warning and the vehicle alerts stay from the last received values` |
| TC-HMI-004-04 | U | `hmiController.test.ts > REQ_HMI_004 the vehicle LOST warning is in the view emitted for the link_status LOST itself` |
| TC-HMI-004-05 | U | `hmiController.test.ts > REQ_HMI_004 the GW delay caution appears within one 250ms tick after the data turns stale` |
| TC-HMI-004-06 | U | `hmiController.test.ts > REQ_HMI_004 a command TIMEOUT and an unconfirmed command each raise a caution` |
| TC-HMI-004-07 | D | `hmi/e2e/smoke.mjs` |
| TC-HMI-004-08 | U | `alerts.test.ts > REQ_HMI_004 the detector link LOST is a caution and DEGRADED an advisory, and a link never received raises nothing` |
| TC-HMI-004-09 | U | `alerts.test.ts > REQ_HMI_004 a new target advisory per class lasts while that class was received within the last 1.0s` |
| TC-HMI-004-10 | U | `videoController.test.ts > REQ_HMI_004 detector link alerts and a new target advisory come through the controller and the target clears by tick` |
| TC-HMI-004-11 | D | `hmi/e2e/smoke.mjs` |
| TC-HMI-004-12 | D | `hmi/e2e/smoke.mjs` |

#### REQ-HMI-005

> HMI는 지도 타일을 로컬에서 제공받아 외부 인터넷 없이 동작하여야 한다.

검증 D, 단계 고도화, 상태 범위 밖(고도화)

#### REQ-HMI-006

> HMI는 IF-03 연결 끊김(GW가 닫음, 5초 안에 열리지 않음, 열린 뒤 4초 동안 수신 없음)을 "GW 연결 끊김"으로 표시하고 1초부터 두 배씩 최대 5초 간격으로 재접속하여야 한다. 연결 중에 GW `stats`가 2.0초 넘게 오지 않거나(연결 후 한 번도 오지 않은 경우 포함), 그 연결의 기준선보다 2.0초 넘게 늦게 도착하면 "GW 데이터 지연"을 표시하여야 하며, 늦은 도착이 5초 이어지면 다시 접속해 기준선을 새로 잡아야 한다(이 재접속은 IF-03 연결 끊김이 아니므로 "GW 연결 끊김"으로 표시하지 않는다). 두 경우와 차량 링크가 CONNECTED가 아닐 때는 마지막으로 받은 값이 현재 값이 아님을 구분해 표시하여야 한다 (GW와 HMI의 시계 차와 무관하게 판정, ICD 7장).

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-HMI-006-01 | D | `hmi/e2e/smoke.mjs` |
| TC-HMI-006-02 | U | `wsConnection.test.ts > REQ_HMI_006 retries with 1s, 2s, 4s, 5s, 5s while the GW is unreachable` |
| TC-HMI-006-03 | U | `wsConnection.test.ts > REQ_HMI_006 resets the delay to 1s after a successful connection` |
| TC-HMI-006-04 | U | `wsConnection.test.ts > REQ_HMI_006 an open connection that receives nothing for 4s is closed and retried`<br>`wsConnection.test.ts > REQ_HMI_006 a connect attempt that does not open within 5s is closed and retried` |
| TC-HMI-006-05 | U | `wsConnection.test.ts > REQ_HMI_006 a socket constructor that throws goes through the same retry path` |
| TC-HMI-006-06 | U | `wsConnection.test.ts > REQ_HMI_006 stop() closes the socket, stops all events and schedules no retry`<br>`wsConnection.test.ts > REQ_HMI_006 calling start() twice keeps a single live socket` |
| TC-HMI-006-07 | U | `hmiState.test.ts > REQ_HMI_006 WAITING before the first stats of a connection, for at most 2s`<br>`hmiState.test.ts > REQ_HMI_006 FRESH within 2s of the last stats, STALE after`<br>`hmiState.test.ts > REQ_HMI_006 STALE when stats arrive more than 2s later than the connection baseline` |
| TC-HMI-006-08 | U | `hmiState.test.ts > REQ_HMI_006 freshness ignores a constant clock difference between GW and HMI` |
| TC-HMI-006-09 | U | `view.test.ts > REQ_HMI_006 banner distinguishes first connect, disconnect with countdown, waiting, stale and ok`<br>`view.test.ts > REQ_HMI_006 dims everything when GW is down or stale, and vehicle values when the vehicle link is not CONNECTED` |
| TC-HMI-006-10 | U | `wsConnection.test.ts > REQ_HMI_006 default URL follows the page host, override wins` |
| TC-HMI-006-11 | D | `hmi/e2e/smoke.mjs` |
| TC-HMI-006-12 | U | `hmiState.test.ts > REQ_HMI_006 data that keeps arriving late asks for a resync, on-time data does not` |
| TC-HMI-006-13 | U | `hmiState.test.ts > REQ_HMI_006 one message with an absurd ts recovers through resync` |
| TC-HMI-006-14 | U | `hmiState.test.ts > REQ_HMI_006 WAITING before the first stats of a connection, for at most 2s` |
| TC-HMI-006-15 | U | `wsConnection.test.ts > REQ_HMI_006 resync() reconnects at once without counting a failure`<br>`view.test.ts > REQ_HMI_006 banner distinguishes first connect, disconnect with countdown, waiting, stale and ok` |
| TC-HMI-006-16 | U | `hmiController.test.ts > REQ_HMI_006 a clock step is recovered by resync 5 to 5.25s after the first late stats and at most 6.25s after the step`<br>`hmiController.test.ts > REQ_HMI_006 after a quick resync the new baseline is FRESH and the track stays one segment`<br>`hmiController.test.ts > REQ_HMI_006 on-time data never triggers a resync` |
| TC-HMI-006-17 | U | `hmiState.test.ts > REQ_HMI_006 GW time converts to HMI time through the connection baseline` |
| TC-HMI-006-18 | U | `wsConnection.test.ts > REQ_HMI_006 connect attempts say why: first, retry with the failure count, resync` |
| TC-HMI-006-19 | U | `hmiController.test.ts > REQ_HMI_006 retry countdown follows the monotonic clock, not wall clock changes` |
| TC-HMI-006-20 | U | `hmiState.test.ts > REQ_HMI_006 the resync clock starts at the first late stats, not at a message that lowered the baseline` |
| TC-HMI-006-21 | U | `view.test.ts > REQ_HMI_006 the last route is dimmed when the vehicle link is not CONNECTED or GW data is not fresh` |
| TC-HMI-006-22 | U | `hmiController.test.ts > REQ_HMI_006 after a reconnect or a resync the previous route stays dimmed until this connection receives a route` |

#### REQ-HMI-007

> HMI는 ICD 7.1의 형식·범위·열거값(ICD 6장 필드 범위를 공학 단위로 옮긴 것)에 맞지 않는 IF-03 메시지를 화면에 반영하지 않고 폐기하며, 폐기한 수를 표시하여야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-HMI-007-01 | U | `if03.test.ts > REQ_HMI_007 accepts every message type the real GW printed` |
| TC-HMI-007-02 | U | `if03.test.ts > REQ_HMI_007 keeps exactly the fields the ICD defines` |
| TC-HMI-007-03 | U | `if03.test.ts > REQ_HMI_007 rejects malformed JSON, unknown types and missing fields`<br>`if03.test.ts > REQ_HMI_007 rejects values outside the ICD ranges and enums` |
| TC-HMI-007-04 | U | `hmiController.test.ts > REQ_HMI_007 binary messages on the IF-03 connection are ignored and not counted` |
| TC-HMI-007-05 | U | `hmiState.test.ts > REQ_HMI_007 text that is not IF-03 is discarded and counted`<br>`hmiController.test.ts > REQ_HMI_007 discarded IF-03 messages are counted for display in the status panel` |
| TC-HMI-007-06 | U | `if03.test.ts > REQ_HMI_007 cmd_result is accepted only in the ICD 7.1 shape` |
| TC-HMI-007-07 | U | `if03.test.ts > REQ_HMI_007 route is accepted only with at most 32 waypoints inside the ICD ranges` |
| TC-HMI-007-08 | U | `hmiController.test.ts > REQ_HMI_007 a route that breaks the ICD is discarded and counted, and the previous route stays` |

#### REQ-HMI-008

> HMI는 IF-04 연결 끊김(DET가 닫음, 5초 안에 열리지 않음, 열린 뒤 4초 동안 수신 없음)을 영상 패널에 "영상 연결 끊김"으로 표시하고 IF-03과 같은 간격(1초부터 두 배씩 최대 5초)으로 재접속하여야 한다. 연결 중에 유효한 프레임을 1.0초 넘게 받지 못하면 영상 패널에 "영상 수신 없음"을 표시하고 마지막 프레임이 현재 영상이 아님을 구분해 표시하여야 한다. HMI는 ICD 8.2의 형식에 맞지 않는 IF-04 메시지를 표시하지 않고 폐기하며, 폐기한 수를 IF-03 폐기 수와 따로 표시하여야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-HMI-008-01 | U | `video.test.ts > REQ_HMI_008 IF-04 messages breaking rules 1 to 3 are discarded and counted without decoding` |
| TC-HMI-008-02 | U | `video.test.ts > REQ_HMI_008 capture_ts becomes the same double as the IF-03 JSON value` |
| TC-HMI-008-03 | U | `video.test.ts > REQ_HMI_008 a frame that fails to decode is discarded and counted and is not a received frame` |
| TC-HMI-008-04 | U | `video.test.ts > REQ_HMI_008 no valid frame for over 1.0s shows no video and dims the last frame` |
| TC-HMI-008-05 | U | `video.test.ts > REQ_HMI_008 a closed connection shows disconnected and drops its held and decoding frames` |
| TC-HMI-008-06 | U | `video.test.ts > REQ_HMI_008 only images still held or shown are kept` |
| TC-HMI-008-07 | U | `wsConnection.test.ts > REQ_HMI_008 passes text and binary messages through unchanged for the boundary parser` |
| TC-HMI-008-08 | U | `videoController.test.ts > REQ_HMI_008 the video connection shows disconnected and reconnects 1s, 2s, 4s, then every 5s` |
| TC-HMI-008-09 | U | `videoController.test.ts > REQ_HMI_008 a video connection that does not open in 5s or receives nothing for 4s is closed and retried` |
| TC-HMI-008-10 | U | `videoController.test.ts > REQ_HMI_008 decode failures and malformed video messages are counted apart from IF-03 discards` |
| TC-HMI-008-11 | U | `videoController.test.ts > REQ_HMI_008 images are released once dropped, replaced or decoded after the connection closed` |
| TC-HMI-008-12 | U | `wsConnection.test.ts > REQ_HMI_008 default video URL is the page host on port 8081 path /video, override wins` |
| TC-HMI-008-13 | D | `hmi/e2e/smoke.mjs` |
| TC-HMI-008-14 | U | `videoController.test.ts > REQ_HMI_008 a decoder that throws synchronously counts as a decode failure and frees its slot` |
| TC-HMI-008-15 | D | `hmi/e2e/smoke.mjs` |
| TC-HMI-008-16 | D | `hmi/e2e/smoke.mjs` |

### LOG 기록

#### REQ-LOG-001

> GW는 유효한 TELEMETRY, DETECTION과 모든 이벤트(링크 상태 전이, 명령, 경고 원인)를 DB에 저장하여야 한다. 경고 원인은 GW가 아는 원인(링크 상태 전이, 명령 송신·재전송·결과, TELEMETRY의 mode·status_flags)이며, 이 기록들을 저장하면 충족한다. HMI만 아는 원인(IF-03 연결 상태, 운용자 확인)은 대상이 아니다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-LOG-001-01 | U | `DbRow.REQ_LOG_001_telemetry_row_keeps_raw_icd_values` |
| TC-LOG-001-02 | U | `DbRow.REQ_LOG_001_detection_row_keeps_every_object` |
| TC-LOG-001-03 | U | `DbRow.REQ_LOG_001_link_transition_is_an_event_with_source` |
| TC-LOG-001-04 | U | `DbRow.REQ_LOG_001_every_command_event_kind_is_stored` |
| TC-LOG-001-05 | U | `DbRow.REQ_LOG_001_nul_in_req_id_is_replaced_before_storing` |
| TC-LOG-001-06 | U | `DbRow.REQ_LOG_001_row_width_matches_insert_statement` |
| TC-LOG-001-07 | I | `test_REQ_LOG_001_valid_telemetry_and_detection_are_stored` |
| TC-LOG-001-08 | I | `test_REQ_LOG_001_link_transitions_and_command_events_are_stored` |
| TC-LOG-001-09 | U | `DbSink.REQ_LOG_001_writes_records_in_order_when_db_is_up` |

#### REQ-LOG-002

> HMI는 저장된 임무를 시간축을 따라 1x, 2x, 4x 배속으로 재생할 수 있어야 한다. (영상은 재생 대상에서 제외, ADR-001 참조)

검증 D, 단계 고도화, 상태 범위 밖(고도화)

#### REQ-LOG-003

> GW는 DB 저장 때문에 패킷 수신·검증·링크 판정·중계·명령 재전송을 지연시키지 않아야 한다. DB에 연결할 수 없거나 저장이 밀려 대기 상한을 넘으면 그 기록을 버리고 버린 수를 원인별로 세어 GW 진단 기록에 남기며, DB 재접속을 계속 시도하여야 한다. DB가 기록 하나의 저장에 실패하면 그 기록만 버리고 원인별로 센 뒤 DB에 다시 접속하여야 하며, 다시 접속하는 동안 대기 중인 기록은 버리지 않고 유지하되(대기 상한을 넘는 기록은 버림) 다시 접속에 실패하면 그때 대기 중인 기록은 연결할 수 없는 것으로 버리고, 그 연결로 한 번도 저장하지 못하고 다시 실패하면 0.5s에서 시작해 5s까지 늘어나는 간격을 두고 다시 접속하여야 한다. DB 저장을 켜지 않았거나 DB가 없어도 GW는 기동하고 중계하여야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-LOG-003-01 | U | `ReconnectSchedule.REQ_LOG_003_first_attempt_is_immediate_and_retry_waits_500ms` |
| TC-LOG-003-02 | U | `ReconnectSchedule.REQ_LOG_003_retry_interval_doubles_up_to_5s_and_never_stops` |
| TC-LOG-003-03 | U | `ReconnectSchedule.REQ_LOG_003_success_resets_retry_interval` |
| TC-LOG-003-05 | U | `DbSink.REQ_LOG_003_publish_does_not_block_while_db_write_hangs` |
| TC-LOG-003-06 | U | `DbSink.REQ_LOG_003_records_while_db_is_down_are_dropped_and_reconnect_continues` |
| TC-LOG-003-07 | U | `DbSink.REQ_LOG_003_write_failure_drops_only_that_record_and_reconnects_at_once` |
| TC-LOG-003-08 | U | `DbSink.REQ_LOG_003_close_does_not_wait_for_a_hung_db_and_counts_what_it_leaves` |
| TC-LOG-003-09 | I | `test_REQ_LOG_003_gateway_relays_without_db_option` |
| TC-LOG-003-10 | I | `test_REQ_LOG_003_unreachable_db_does_not_stop_relay_and_drops_are_counted` |
| TC-LOG-003-11 | I | `test_REQ_LOG_003_db_restart_keeps_relay_and_reconnects` |
| TC-LOG-003-12 | I | `test_REQ_LOG_003_hung_db_does_not_delay_relay` |
| TC-LOG-003-13 | U | `DbSink.REQ_LOG_003_changed_connect_failure_reason_is_reported_again` |
| TC-LOG-003-14 | U | `DbSink.REQ_LOG_003_failure_before_any_write_on_a_connection_backs_off_and_keeps_queueing` |
| TC-LOG-003-15 | I | `test_REQ_LOG_003_failed_record_does_not_cost_other_records` |
| TC-LOG-003-16 | I | `test_REQ_LOG_003_dropped_table_is_recreated_by_reconnecting` |
| TC-LOG-003-17 | U | `DbSink.REQ_LOG_003_exception_in_db_thread_stops_saving_without_crashing` |
| TC-LOG-003-18 | U | `DbSink.REQ_LOG_003_failed_reconnect_after_a_write_failure_drops_the_queue_as_db_down` |
| TC-LOG-003-19 | U | `DbSink.REQ_LOG_003_first_successful_write_resets_the_reconnect_interval` |

### PERF 성능

#### REQ-PERF-001

> 텔레메트리 송신부터 HMI 화면 반영까지의 지연은 단일 PC 환경에서 95퍼센타일 100ms 이하여야 한다.

검증 T, 단계 MVP, 상태 **TC 없음**

#### REQ-PERF-002

> HMI는 영상 캡처부터 탐지 결과 표시까지의 지연을 측정해 상태 패널에 표시하여야 한다. 지연은 HMI가 프레임을 그 프레임의 탐지 결과와 함께 표시한 시각(HMI 시계, JPEG 디코드 시간 포함, ICD 8.3)에서 capture_ts(DET 시계)를 뺀 값이며, DET와 HMI가 한 PC에서 같은 시계를 쓰는 배치를 전제로 한다(시계가 다르면 이 값에 시계 차가 들어가 의미가 없다). 최근 10초 동안 결과와 함께 표시한 프레임의 p50·p95와 표본 수, 같은 10초 동안 결과 없이 표시한 프레임 수를 함께 표시한다(프레임을 받은 시각(디코드 완료)보다 0.5초 넘게 늦게 온 결과는 결과 없이 표시되어 표본에 들어가지 않기 때문이다, ICD 8.3). 목표값은 탐지 모델을 적용한 뒤 잰 값으로 확정한다(TBD-01, ADR-004). 결정적 스텁 탐지기로 잰 값은 추론 시간이 빠진 전달·표시 지연의 기준선으로 STR에 남긴다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-PERF-002-01 | U | `video.test.ts > REQ_PERF_002 latency p50 and p95 by nearest rank over the last 10s with the sample count and frames shown without results` |
| TC-PERF-002-02 | D | `hmi/e2e/smoke.mjs` |

#### REQ-PERF-003

> GW는 정격 입력으로 30분 연속 동작하는 동안 처리 누락 없이 동작하고, 메모리 사용량이 지속적으로 증가하지 않아야 한다.

검증 T, 단계 고도화, 상태 범위 밖(고도화)

### SAFE 안전

#### REQ-SAFE-001

> SIM은 HEARTBEAT를 3.0초 이상 수신하지 못하면 스스로 정지(STOPPED)하고, status_flags의 FAILSAFE_ACTIVE를 설정하여야 한다. 시작 후 한 번도 받지 못한 경우는 시작 시각부터 경과 시간을 잰다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-SAFE-001-01 | U | `test_REQ_SAFE_001_no_heartbeat_since_start_failsafe_at_3s` |
| TC-SAFE-001-02 | U | `test_REQ_SAFE_001_failsafe_3s_after_last_heartbeat` |
| TC-SAFE-001-03 | U | `test_REQ_SAFE_001_failsafe_from_any_mode` |
| TC-SAFE-001-04 | U | `test_REQ_SAFE_001_vehicle_does_not_move_in_failsafe`<br>`test_REQ_SAFE_001_failsafe_is_a_single_transition_per_outage` |
| TC-SAFE-001-05 | U | `test_REQ_SAFE_001_failsafe_again_after_second_outage` |
| TC-SAFE-001-06 | U | `test_REQ_SAFE_001_process_without_heartbeat_reports_failsafe` |
| TC-SAFE-001-07 | U | `test_REQ_SAFE_001_send_failure_does_not_kill_sim_and_failsafe_still_engages` |
| TC-SAFE-001-08 | U | `test_REQ_SAFE_001_stalled_loop_sends_one_failsafe_telemetry_without_burst` |

#### REQ-SAFE-002

> SIM은 Failsafe 정지 후 링크가 복구되어도 운용자 명령 없이 주행을 재개하지 않아야 한다. Failsafe는 HEARTBEAT를 받는 중(마지막 HEARTBEAT 후 3.0초 미만)에 수락한 COMMAND로만 해제하며(FAILSAFE_ACTIVE를 지움), STOP이면 정지를 유지하고 RTB·WAYPOINT이면 그 명령대로 주행한다. HEARTBEAT를 3.0초 이상 받지 못한 동안 받은 RTB·WAYPOINT는 실행하지 않고 ACK result REJECTED_STATE로 응답하여야 한다(STOP은 수락하고 Failsafe를 유지한다).

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-SAFE-002-01 | U | `test_REQ_SAFE_002_heartbeat_recovery_does_not_resume`<br>`test_REQ_SAFE_002_heartbeat_arriving_after_3s_gap_still_enters_failsafe` |
| TC-SAFE-002-02 | U | `test_REQ_SAFE_002_motion_command_after_recovery_resumes_and_clears_flag` |
| TC-SAFE-002-03 | U | `test_REQ_SAFE_002_stop_after_recovery_clears_flag_stays_stopped` |
| TC-SAFE-002-04 | U | `test_REQ_SAFE_002_motion_command_during_outage_rejected_state`<br>`test_REQ_SAFE_002_invalid_command_during_outage_is_rejected_invalid` |
| TC-SAFE-002-05 | U | `test_REQ_SAFE_002_rejected_state_cmd_id_retransmitted_after_recovery_keeps_result` |
| TC-SAFE-002-06 | U | `test_REQ_SAFE_002_process_resumes_only_on_command` |
| TC-SAFE-002-07 | I | `test_REQ_SAFE_002_failsafe_after_gw_outage_resumes_on_hmi_command` |
| TC-SAFE-002-08 | U | `test_REQ_SAFE_002_release_boundary_is_3s_after_recovery_heartbeat` |
| TC-SAFE-002-09 | U | `test_REQ_SAFE_002_rtb_after_recovery_drives_to_simulator_home` |

#### REQ-SAFE-003

> SIM은 기동 직후 STANDBY 상태로 정지해 있어야 하며, 운용자 명령(WAYPOINT·RTB) 없이 주행을 시작하지 않아야 한다.

검증 T, 단계 MVP, 상태 추적됨

| TC | 수준 | 시험 |
|---|---|---|
| TC-SAFE-003-01 | U | `test_REQ_SAFE_003_starts_in_standby_and_does_not_move_without_command` |
| TC-SAFE-003-02 | U | `test_REQ_SAFE_003_process_starts_standby_and_stays_without_command` |
| TC-SAFE-003-03 | I | `test_REQ_SAFE_003_sim_starts_standby_and_does_not_move_without_command` |

### QUAL 품질

#### REQ-QUAL-001

> GW의 메시지 직렬화·역직렬화와 검증 규칙은 GoogleTest 단위 시험으로 모든 규칙을 검증하여야 한다.

검증 I, 단계 MVP, 상태 **시험 없음**

| TC | 수준 | 시험 |
|---|---|---|
| TC-QUAL-001-01 | R | `tools/rtm.py` |

#### REQ-QUAL-002

> GW 소스는 cppcheck 경고 0건이어야 하며, 예외로 처리한 경고는 사유를 문서화하여야 한다.

검증 I, 단계 고도화, 상태 범위 밖(고도화)

## 4. 정합성 점검

STP 2.7은 시험 하나를 요구사항 하나의 증거로 본다. 시험 이름의 REQ ID와 TC 표가 가리키는 요구사항이 같고, 시험 하나가 TC 하나에만 적혀야 두 길이 같은 표를 낸다. 아래는 그렇지 않은 곳이다(이슈 #52).

### 4.1 TC와 다른 REQ ID를 단 시험

- TC-CMD-002-07: `Codec.REQ_QUAL_001_command_matches_vectors` (REQ-QUAL-001)

### 4.2 TC 두 개 이상에 적힌 시험

- `commands.test.ts > REQ_CMD_001 results match our req_id once, a disconnect leaves pending commands unconfirmed and closes the confirmation`: TC-CMD-001-04, TC-CMD-001-05
- `hmiState.test.ts > REQ_HMI_006 WAITING before the first stats of a connection, for at most 2s`: TC-HMI-006-07, TC-HMI-006-14
- `view.test.ts > REQ_HMI_006 banner distinguishes first connect, disconnect with countdown, waiting, stale and ok`: TC-HMI-006-09, TC-HMI-006-15

### 4.3 STP에 없는 REQ 시험

이름에 REQ ID가 있지만 STP TC 표에 없는 시험이다. 요구사항 쪽에서는 이름으로 이어지지만 TC로는 이어지지 않는다.

- REQ-AI-001: `If03.REQ_AI_001_detection_fields`
- REQ-COM-001: `Codec.REQ_COM_001_reserved_bits_preserved_by_decoder`, `GatewayFixture.REQ_COM_001_accepted_rx_time_matches_link`, `If03.REQ_COM_001_engineering_units_reparse_to_nearest_double`, `If03.REQ_COM_001_reserved_bits_not_relayed`, `If03.REQ_COM_001_telemetry_engineering_units`, `Validator.REQ_COM_001_accepted_telemetry_fields`, `test_REQ_COM_001_decode_bounds`, `test_REQ_COM_001_decode_telemetry`, `test_REQ_COM_001_reserved_bits_preserved_by_decoder`
- REQ-COM-002: `Codec.REQ_COM_002_detection_length_must_match_count`, `Codec.REQ_COM_002_telemetry_wrong_length`, `Crc16.REQ_COM_002_empty_input_is_init`, `Crc16.REQ_COM_002_single_bit_flip_changes_crc`, `Frame.REQ_COM_002_crc_field_covers_header_and_payload`, `Frame.REQ_COM_002_short_input_returns_nullopt`, `Frame.REQ_COM_002_vector_file_crc_check`, `Validator.REQ_COM_002_accepted_frame_carries_decoded_message`, `test_REQ_COM_002_check_frame_matches_gateway_rules_1_to_7`, `test_REQ_COM_002_crc_field_covers_header_and_payload`, `test_REQ_COM_002_oversize_datagram_counted_as_length`, `test_REQ_COM_002_short_input_returns_none`, `test_REQ_COM_002_standard_vector`, `test_REQ_COM_002_telemetry_wrong_length`, `test_REQ_COM_002_vector_file_crc_check`
- REQ-COM-004: `GatewayFixture.REQ_COM_004_transitions_carry_source_in_order`, `If03.REQ_COM_004_link_status_fields`
- REQ-COM-005: `GatewayFixture.REQ_COM_005_stats_loss_rate`, `If03.REQ_COM_005_empty_loss_rate_is_null`, `If03.REQ_COM_005_snapshot_reports_each_source`, `If03.REQ_COM_005_stats_fields`, `LossRate.REQ_COM_005_slot_reuse_clears_old_counts`
- REQ-COM-006: `GatewayFixture.REQ_COM_006_no_rebase_while_connected`, `GatewayFixture.REQ_COM_006_order_counted`
- REQ-COM-007: `LineSink.REQ_COM_007_publish_does_not_block_when_reader_stalls`, `test_REQ_COM_007_heartbeat_continues_when_stderr_reader_stalls`, `test_REQ_COM_007_heartbeat_continues_when_stdout_reader_stalls`
- REQ-QUAL-001: `Bytes.REQ_QUAL_001_i32_negative_roundtrip`, `Bytes.REQ_QUAL_001_read_is_big_endian`, `Bytes.REQ_QUAL_001_write_is_big_endian`, `Codec.REQ_QUAL_001_ack_matches_vectors`, `Codec.REQ_QUAL_001_detection_matches_vectors`, `Frame.REQ_QUAL_001_decode_header_matches_vectors`, `Frame.REQ_QUAL_001_encode_matches_vectors`, `Frame.REQ_QUAL_001_header_roundtrip`, `test_REQ_QUAL_001_ack_matches_vector`, `test_REQ_QUAL_001_command_matches_vector`, `test_REQ_QUAL_001_decode_header_matches_vectors`, `test_REQ_QUAL_001_detection_length_must_match_count`, `test_REQ_QUAL_001_detection_matches_vector`, `test_REQ_QUAL_001_encode_matches_vectors`, `test_REQ_QUAL_001_parses_command_vectors`, `test_REQ_QUAL_001_waypoint_fields`, `test_REQ_QUAL_001_wrong_length_returns_none`
- REQ-SAFE-001: `test_REQ_SAFE_001_heartbeat_watch_3s`, `test_REQ_SAFE_001_never_received_expires_from_start`, `test_REQ_SAFE_001_parses_heartbeat`

