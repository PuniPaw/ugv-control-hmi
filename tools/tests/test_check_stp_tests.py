"""check_stp_tests.py 자체 시험: 형식이 틀린 REQ ID 판정, SRS에 없는 REQ ID 판정, STP 표 해석.

실행: python3 -m pytest -q tools/tests
(제품 시험이 아니므로 STP·RTM 대상이 아니고, REQ ID를 달지 않는다)
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import check_stp_tests as c  # noqa: E402

AREAS = ("AI", "CMD", "COM", "HMI", "LOG", "PERF", "QUAL", "SAFE")  # 시험은 실제 SRS 내용에 묶이지 않는다


@pytest.mark.parametrize("name", [
    "REQ_HMI_06 short", "REQ_HMI_0067 long", "REQ HMI 006 spaces", "req_hmi_999 lower",
    "REQHMI006 no separator", "REQ.HMI.006 dots", "REQ_HMI_O06 letter O", "REQ_006 no area",
    "test_REQ_CMD006_no_sep", "Req-Com-001 mixed case",
    "REQ_HMI_006 ok then REQ_HMI_7 bad", "testREQ_HMI_06 camelCase",
    "test_REQ_CMD_002_retry_req_cmd_3_times",  # 영역 + 숫자가 붙은 약어는 ID와 구분할 수 없다 (STP 2.7: 쓰지 않음)
])
def test_malformed_req_ids_are_flagged(name):
    assert c.malformed_req(name, AREAS)


@pytest.mark.parametrize("name", [
    "REQ_HMI_006 resync after req_timeout_3 retries", "freq_hz_10 sampling", "test_prereq_step_1",
    "prereq step 1", "test_requires_nothing_1s", "Suite.REQ_COM_003_lost_after_1s", "test_REQ_CMD_006_acks",
    "REQ-HMI-001 hyphen", "plain test without id",
    "WsServer.REQ_COM_008_rejects_HTTP_REQUEST_body", "test_REQ_CMD_006_REQUIRED_fields",
    "REQ_HMI_006 a resync REQUEST is sent once", "REQUIRES nothing", "PREREQ_1", "testREQ_HMI_006 camelCase ok",
    "test_REQ_CMD_002_MAX_REQ_SIZE", "WsServer.REQ_COM_008_rejects_oversized_REQ_header",
    "REQ_HMI_007 rejects oversized REQ header", "REQ_PERF_001 handles 100 REQ/s",
])
def test_well_formed_or_unrelated_names_pass(name):
    assert not c.malformed_req(name, AREAS)


def test_empty_area_list_is_a_tool_error():
    with pytest.raises(c.ToolError):
        c.malformed_req("REQ_HMI_006", ())


def test_req_ids_reads_only_exact_ids():
    assert c.req_ids("REQ_HMI_006 x") == ["REQ-HMI-006"]
    assert c.req_ids("REQ_HMI_0067 x") == []
    assert c.req_ids("no id") == []
    assert c.req_ids("test_REQ_CMD_002_and_REQ_COM_006") == ["REQ-CMD-002", "REQ-COM-006"]
    assert c.req_ids("test_REQ_HMI_006_then_again_REQ_HMI_006") == ["REQ-HMI-006"]  # 같은 ID는 한 번만


@pytest.mark.parametrize("name", ["PREREQ_HMI_999", "test_PREREQ_HMI_999_step", "XREQ_CMD_002"])
def test_req_ids_ignores_req_inside_a_longer_uppercase_word(name):
    assert c.req_ids(name) == []  # req_candidates와 같은 기준: 앞이 대문자인 REQ는 ID가 아니다
    assert not c.malformed_req(name, AREAS)


@pytest.mark.parametrize("name, unknown", [
    ("REQ_HMI_006 ok", []),
    ("REQ_HMI_999 typo", ["REQ-HMI-999"]),
    ("test_REQ_HMI_006_and_REQ_HMI_999", ["REQ-HMI-999"]),  # 이슈 #22: 두 번째 ID도 대조
    ("REQ_HMI_999 then REQ_HMI_006", ["REQ-HMI-999"]),
    ("REQ_CMD_002 and REQ_COM_006 both known", []),
    ("REQ_HMI_998 and REQ_HMI_999", ["REQ-HMI-998", "REQ-HMI-999"]),
    ("plain test without id", []),
])
def test_every_req_id_in_a_name_is_checked_against_srs(name, unknown):
    assert c.unknown_req_ids(name, {"REQ-HMI-006", "REQ-CMD-002", "REQ-COM-006"}) == unknown



@pytest.mark.parametrize("name, multiple", [
    ("test_REQ_CMD_002_and_REQ_COM_006", True),  # 시험 하나는 요구사항 하나의 증거 (STP 2.7)
    ("REQ_HMI_006 and REQ_HMI_007", True),
    ("test_REQ_HMI_006_then_again_REQ_HMI_006", False),  # 같은 ID 반복은 하나로 본다
    ("REQ_HMI_006 only", False),
    ("plain test without id", False),
])
def test_names_with_more_than_one_distinct_req_id_are_flagged(name, multiple):
    assert c.has_multiple_req_ids(name) is multiple


STP_SAMPLE = """
| TC ID | 수준 | 내용 | 기대 결과 | 테스트 |
|---|---|---|---|---|
| TC-A-001-01 | U | a | b | `Suite.REQ_HMI_001_x`, `test_REQ_HMI_001_y`, `a.test.ts > REQ_HMI_001 z` |
| TC-A-001-02 | D | a `x | y` b | c | `hmi/e2e/smoke.mjs` 2단계 (`--clock-skew 3000`) |
| TC-A-001-03 | U | a | b | `gwConnection.test.tsx > REQ_HMI_006 NO` |
| TC-A-001-04 | U | a | b | `hmiController.test.ts> REQ_HMI_006 NO` |
| TC-A-001-05 | U | a | b | 없음 |

| 항목 | 대응 TC |
|---|---|
| 헤더 | `Codec.REQ_QUAL_001_v`, `Frame.REQ_QUAL_001_*` |

| TC | 내용 | 방법 |
|---|---|---|
| TC-B-001-01 | `Ghost.REQ_COM_001_in_content` | `a.test.ts > REQ_HMI_001 z` |

| TC ID | 수준 | 테스트 |
|---|---|---|
| TC-C-001-01 | U | `Ghost.REQ_COM_001_row_before_separator` |
|---|---|---|
  | TC-C-001-02 | U | `Ghost.REQ_COM_001_indented_row` |
| TC-C-001-03 | U | `--nothing` |

- **자동화**: `tests/x.py::test_REQ_COM_001_outside_table` (`-m slow`)
"""


def test_stp_table_is_parsed_by_header_column():
    r = c.StpRefs(STP_SAMPLE)
    # 시험 이름은 테스트 칸이 아닌 칸·다른 표에 있어도 모은다 (코드에 없으면 불일치로 잡히도록)
    assert r.cpp == {
        "Suite.REQ_HMI_001_x", "Codec.REQ_QUAL_001_v", "Ghost.REQ_COM_001_in_content",
        "Ghost.REQ_COM_001_row_before_separator",  # 다음 줄이 구분선이어도 TC 행은 머리 행이 아니다
        "Ghost.REQ_COM_001_indented_row",  # 앞 공백이 있는 표 행
    }
    assert r.py == {"test_REQ_HMI_001_y", "test_REQ_COM_001_outside_table"}  # 표 밖 줄
    assert r.ts == {"a.test.ts > REQ_HMI_001 z"}
    assert r.unparsed == [
        "TC-A-001-03: 테스트 칸에 시험 이름이나 시연 점검 참조가 없음",
        "TC-A-001-03: gwConnection.test.tsx > REQ_HMI_006 NO",
        "TC-A-001-04: 테스트 칸에 시험 이름이나 시연 점검 참조가 없음",
        "TC-A-001-04: hmiController.test.ts> REQ_HMI_006 NO",
        "TC-A-001-05: 테스트 칸에 시험 이름이나 시연 점검 참조가 없음",
        'TC-B-001-01: 표에 "테스트" 열이 없음',
        "TC-C-001-03: 테스트 칸에 시험 이름이나 시연 점검 참조가 없음",
    ]


SHARED_SAMPLE = """\
| TC ID | 수준 | 내용 | 테스트 |
|---|---|---|---|
| TC-HMI-006-01 | U | a | `view.test.ts > REQ_HMI_006 banner`, `Suite.REQ_HMI_006_x` |
| TC-HMI-006-02 | U | b | `view.test.ts > REQ_HMI_006 banner` |
| TC-HMI-006-03 | U | c | `Suite.REQ_HMI_006_x`, `Suite.REQ_HMI_006_x` |
| TC-CMD-002-07 | U | d | `Codec.REQ_QUAL_001_command`, `Codec.REQ_CMD_002_names` |
| TC-CMD-002-08 | D | e | `hmi/e2e/smoke.mjs` |
| TC-HMI-006-04 | U | f | `view.test.ts > no requirement id` |
"""


def test_test_listed_in_two_tcs_is_shared():
    r = c.StpRefs(SHARED_SAMPLE)
    assert r.shared() == {  # 같은 행에 두 번 적은 것은 TC 하나로 본다
        "Suite.REQ_HMI_006_x": ["TC-HMI-006-01", "TC-HMI-006-03"],
        "view.test.ts > REQ_HMI_006 banner": ["TC-HMI-006-01", "TC-HMI-006-02"],
    }


def test_test_whose_req_id_differs_from_its_tc_is_mismatched():
    assert c.StpRefs(SHARED_SAMPLE).mismatched() == [  # REQ ID가 없는 이름도 TC의 요구사항과 다르다
        ("TC-CMD-002-07", "Codec.REQ_QUAL_001_command"),
        ("TC-HMI-006-04", "view.test.ts > no requirement id"),
    ]


def test_tc_id_in_two_rows_is_an_error():
    r = c.StpRefs(
        "| TC ID | 수준 | 내용 | 테스트 |\n|---|---|---|---|\n"
        "| TC-HMI-006-01 | U | a | `Suite.REQ_HMI_006_x` |\n"
        "| TC-HMI-006-01 | U | b | `Suite.REQ_HMI_006_y` |\n"
    )
    assert r.unparsed == ["TC-HMI-006-01: TC ID가 두 행에 있음"]
