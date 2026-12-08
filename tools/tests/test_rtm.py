"""rtm.py 자체 시험: STP TC 표 해석, 요구사항별 상태, 정합성 점검, README 행 갱신.

실행: python3 -m pytest -q tools/tests
(제품 시험이 아니므로 STP·RTM 대상이 아니고, REQ ID를 달지 않는다)
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import rtm  # noqa: E402

STP = """\
| TC ID | 수준 | 내용 | 기대 결과 | 테스트 |
|---|---|---|---|---|
| TC-COM-001-01 | U | a | b | `Codec.REQ_COM_001_decode` |
| TC-COM-001-02 | U | a | b | `Codec.REQ_COM_001_encode`, `test_REQ_COM_001_encode` |
| TC-COM-001-04 | D | a | b | `hmi/e2e/smoke.mjs` `--clock-skew 3` |
| TC-HMI-006-01 | U | a | b | `view.test.ts > REQ_HMI_006 banner state` |
| TC-HMI-006-02 | U | a | b | `view.test.ts > REQ_HMI_006 banner state` |
| TC-HMI-006-03 | U | a | b | `Codec.REQ_QUAL_001_vectors` |
"""

REQS = [
    rtm.Requirement("REQ-COM-001", "파싱", "T", "MVP"),
    rtm.Requirement("REQ-HMI-006", "재접속", "T", "MVP"),
    rtm.Requirement("REQ-PERF-001", "처리량", "T", "MVP"),
    rtm.Requirement("REQ-LOG-002", "재생", "D", "고도화"),
]


def code(*names: str) -> rtm.Collected:
    return rtm.Collected(set(names), gtest=3, vitest=1, pytest_by_dir={d: 1 for d in rtm.PYTEST_GROUPS})


ALL = ("Codec.REQ_COM_001_decode", "Codec.REQ_COM_001_encode", "test_REQ_COM_001_encode",
       "view.test.ts > REQ_HMI_006 banner state", "Codec.REQ_QUAL_001_vectors")


def test_tc_rows_link_to_requirement_by_tc_id_and_keep_demo_refs():
    tcs = rtm.parse_tcs(STP)
    assert [t.id for t in tcs] == ["TC-COM-001-01", "TC-COM-001-02", "TC-COM-001-04",
                                   "TC-HMI-006-01", "TC-HMI-006-02", "TC-HMI-006-03"]
    assert tcs[1].req == "REQ-COM-001"
    assert tcs[1].tests == ["Codec.REQ_COM_001_encode", "test_REQ_COM_001_encode"]
    assert (tcs[2].level, tcs[2].tests, tcs[2].demo) == ("D", [], ["hmi/e2e/smoke.mjs"])


def test_duplicate_tc_id_is_a_tool_error():
    row = "| TC-COM-001-01 | U | a | b | `Codec.REQ_COM_001_decode` |\n"
    with pytest.raises(rtm.ToolError):
        rtm.parse_tcs(STP + row)


def test_tc_ranges_compress_consecutive_numbers():
    assert rtm.tc_ranges(["TC-COM-001-01", "TC-COM-001-02", "TC-COM-001-03", "TC-COM-001-05"]) == "TC-COM-001-01~03, 05"
    assert rtm.tc_ranges(["TC-CMD-002-07"]) == "TC-CMD-002-07"


def test_status_per_requirement():
    doc, _ = rtm.build(REQS, rtm.parse_tcs(STP), code(*ALL))
    row = {line.split(" | ")[0].split("]")[0].lstrip("| ["): line for line in doc.splitlines() if line.startswith("| [REQ-")}
    assert row["REQ-COM-001"].endswith("| 추적됨 |")
    assert row["REQ-PERF-001"].endswith("| **TC 없음** |")  # MVP인데 TC가 없음
    assert row["REQ-LOG-002"].endswith("| 범위 밖(고도화) |")


def test_stp_name_missing_from_code_marks_requirement():
    doc, readme = rtm.build(REQS, rtm.parse_tcs(STP), code(*ALL[1:]))
    assert "`Codec.REQ_COM_001_decode` (코드에 없음)" in doc
    assert "| **시험 없음** |" in doc
    assert readme["TC가 가리키는 시험 이름"].endswith("코드에 없는 이름 1개")
    assert readme["요구사항 추적"].startswith("요구사항 4개 중 추적됨 1, 시험 없음 1, TC 없음 1, 범위 밖(고도화) 1")


def test_tc_pointing_only_at_a_check_script_is_not_evidence():
    stp = STP + "| TC-PERF-001-01 | R | a | b | (스크립트 `tools/rtm.py`) |\n"
    doc, _ = rtm.build(REQS, rtm.parse_tcs(stp), code(*ALL))
    assert "| [REQ-PERF-001](#req-perf-001) | T | MVP | TC-PERF-001-01 | R1 | 0 | - | **시험 없음** |" in doc


def test_short_tc_row_is_a_tool_error():
    with pytest.raises(rtm.ToolError):
        rtm.parse_tcs(STP + "| TC-COM-001-09 | U |\n")


def test_consistency_findings():
    doc, _ = rtm.build(REQS, rtm.parse_tcs(STP), code(*ALL, "test_REQ_HMI_006_outside", "plain_test"))
    findings = doc.split("## 4. 정합성 점검")[1]
    assert "- TC-HMI-006-03: `Codec.REQ_QUAL_001_vectors` (REQ-QUAL-001)" in findings  # TC와 다른 REQ ID
    assert "`view.test.ts > REQ_HMI_006 banner state`: TC-HMI-006-01, TC-HMI-006-02" in findings  # TC 두 개
    assert "- REQ-HMI-006: `test_REQ_HMI_006_outside`" in findings  # STP 밖
    assert "plain_test" not in doc
    assert "- REQ-COM-001:" not in findings  # STP 밖 시험이 없는 요구사항은 적지 않는다


def test_tc_for_requirement_missing_from_srs_is_a_tool_error():
    with pytest.raises(rtm.ToolError):
        rtm.build(REQS[:1], rtm.parse_tcs(STP), code(*ALL))


README = """\
# x

## 품질 지표

| 항목 | 값 |
|---|---|
| 자동 시험 | 1개 |
| 정적 분석 | 손으로 쓴 값 |

## 다음

| 항목 | 값 |
|---|---|
| 요구사항 추적 | 다른 절의 같은 머리 행 |
"""


def test_readme_rows_are_replaced_in_place():
    out = rtm.update_readme(README, {"자동 시험": "2개"})
    assert out.splitlines()[6:8] == ["| 자동 시험 | 2개 |", "| 정적 분석 | 손으로 쓴 값 |"]
    assert rtm.update_readme(out, {"자동 시험": "2개"}) == out  # 다시 돌려도 같다


def test_readme_row_missing_from_quality_section_is_a_tool_error_even_if_a_later_section_has_it():
    with pytest.raises(rtm.ToolError):
        rtm.update_readme(README, {"요구사항 추적": "39개"})


def test_readme_without_quality_section_is_a_tool_error():
    with pytest.raises(rtm.ToolError):
        rtm.update_readme("# x\n", {"자동 시험": "1"})
