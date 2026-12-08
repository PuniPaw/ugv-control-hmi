#!/usr/bin/env python3
"""STP(docs/04_STP.md)의 "테스트" 열에 적힌 이름이 실제로 존재하는지 확인한다 (STP 2.7: 시험 하나는 TC 하나에만).

- C++: `Suite.REQ_...` 이름을 gtest 실행 파일의 --gtest_list_tests 출력과 비교
- Python: `test_REQ_...` 이름을 `pytest --collect-only`가 python/ sim/ detector/ tests/ 에서 모은 실제 시험과 비교
  (클래스 메서드·async 시험도 포함, 매개변수 `[...]`는 뗀다)
- TypeScript(HMI): `<파일>.test.ts > <시험 이름>`을 `vitest list --json`이 낸 실제 시험 목록과 비교
  (정규식으로 it("...")를 찾지 않는다: 따옴표 종류, test(), it.each 등을 놓치지 않도록. hmi/에서 npm install 필요)

RTM(06)을 grep으로 만들 때 이름이 어긋나면 그 TC가 "시험 없음"으로 보이므로, 어긋나면 실패한다.
시험 하나는 TC 하나에만 속하고, 시험 이름의 REQ ID는 그 시험을 적은 TC의 요구사항과 같아야 한다(STP 2.7).
어긋나면 RTM이 TC ID로 이은 요구사항과 시험 이름으로 이은 요구사항이 달라지므로 실패한다.

반대 방향도 검사한다: 코드의 시험 이름에 붙은 REQ ID 중 하나라도 SRS(docs/01_SRS.md)에 없으면 실패한다
(이름에 ID가 여러 개면 전부 대조한다). 시험 하나는 요구사항 하나의 증거이므로(STP 2.7), 서로 다른 REQ ID가
둘 이상인 이름도 실패한다.
RTM은 이름의 REQ ID로 요구사항을 잇기 때문에, 없는 ID(오타)는 추적표에서 조용히 사라진다.
(ID가 있지만 시험 내용과 맞지 않는 경우는 기계로 못 잡는다. 리뷰에서 본다.)

사용: tools/check_stp_tests.py <ugvc_tests 실행 파일>
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STP = Path(os.environ.get("UGVC_STP", ROOT / "docs" / "04_STP.md"))
SRS = ROOT / "docs" / "01_SRS.md"


# STP 항목의 형식 (이 한 벌만 쓴다)
GTEST_REF = re.compile(r"[A-Za-z0-9]+\.REQ_[A-Za-z0-9_]+")
PYTEST_REF = re.compile(r"(?:\S+::)?(test_REQ_[A-Za-z0-9_]+)")
VITEST_REF = re.compile(r"[^\s`]+\.test\.ts > .+")
# TC 표 "테스트" 칸에 시험 이름 대신 올 수 있는 것: 시연 점검 스크립트와 그 옵션, RTM 생성 스크립트
NON_TEST_REFS = {"hmi/e2e/smoke.mjs", "tools/rtm.py"}
OPTION_REF = re.compile(r"--[a-z][a-z-]*(?: \S+)?")


def split_row(line: str) -> list[str]:
    """마크다운 표 행을 칸으로 나눈다. 백틱 안의 |는 칸 구분자로 보지 않는다."""
    cells, cur, in_code = [], "", False
    for ch in line.strip().strip("|"):
        if ch == "`":
            in_code = not in_code
        if ch == "|" and not in_code:
            cells.append(cur.strip())
            cur = ""
        else:
            cur += ch
    cells.append(cur.strip())
    return cells


SEPARATOR = re.compile(r"^\s*\|\s*:?-{3,}")


class StpRefs:
    """STP를 한 번 읽어 백틱 항목을 gtest·pytest·vitest로 모으고, TC 표의 해석 불가 항목을 찾는다.
    - 시험 이름은 문서의 모든 줄(표 안팎, 체크리스트, 상세 절차)에서 형식에 맞으면 모은다 → 코드에 없으면 불일치
    - 표 행은 앞 공백을 무시하고 |로 시작하는 줄이다. 머리 행은 TC-로 시작하지 않고 다음 줄이 구분선(|---)인 행이다
    - 머리에 "테스트" 열이 있는 표의 TC 행은, 테스트 칸의 모든 항목이 시험 이름이나 시연 점검 참조여야 하고
      시험 이름이나 시연 점검 스크립트가 하나 이상 있어야 한다 (옵션만 있으면 오류)
    - TC-로 시작하는 행인데 속한 표에 "테스트" 열이 없으면 그 행을 오류로 낸다
    - 같은 TC ID가 두 행에 있으면 오류로 낸다 (두 행이 한 TC로 합쳐져 shared 검사를 피하지 않도록)
    - TC 행의 시험 이름마다 그 이름을 적은 TC를 모은다(tc_of) → TC 둘 이상(shared), TC와 다른 REQ ID(mismatched)"""

    def __init__(self, text: str):
        self.cpp: set[str] = set()
        self.py: set[str] = set()
        self.ts: set[str] = set()
        self.unparsed: list[str] = []
        self.tc_of: dict[str, list[str]] = {}
        self._tc_rows: set[str] = set()
        lines = text.splitlines()
        test_col: int | None = None
        for i, line in enumerate(lines):
            for r in re.findall(r"`([^`]+)`", line):
                self._collect(r)
            row = line.lstrip()
            if not row.startswith("|"):
                test_col = None
                continue
            if SEPARATOR.match(row):
                continue
            cells = split_row(row)
            is_tc = cells[0].startswith("TC-")
            if not is_tc and i + 1 < len(lines) and SEPARATOR.match(lines[i + 1]):  # 머리 행
                test_col = cells.index("테스트") if "테스트" in cells else None
                continue
            if is_tc:
                self._check_tc_row(cells, test_col)

    def _check_tc_row(self, cells: list[str], test_col: int | None) -> None:
        tc = cells[0]
        if tc in self._tc_rows:
            self.unparsed.append(f"{tc}: TC ID가 두 행에 있음")
        self._tc_rows.add(tc)
        if test_col is None or test_col >= len(cells):
            self.unparsed.append(f"{tc}: 표에 \"테스트\" 열이 없음")
            return
        refs = re.findall(r"`([^`]+)`", cells[test_col])
        if not any(self._kind(r) or r in NON_TEST_REFS for r in refs):
            self.unparsed.append(f"{tc}: 테스트 칸에 시험 이름이나 시연 점검 참조가 없음")
        for r in refs:
            if not (self._kind(r) or r in NON_TEST_REFS or OPTION_REF.fullmatch(r)):
                self.unparsed.append(f"{tc}: {r}")
            elif (k := self._kind(r)) and tc not in self.tc_of.setdefault(k[1], []):
                self.tc_of[k[1]].append(tc)

    def shared(self) -> dict[str, list[str]]:
        """TC 둘 이상에 적힌 시험 (STP 2.7: 시험 하나는 TC 하나에만)"""
        return {t: tcs for t, tcs in sorted(self.tc_of.items()) if len(tcs) > 1}

    def mismatched(self) -> list[tuple[str, str]]:
        """(TC, 시험): 시험 이름의 REQ ID가 TC ID의 요구사항과 다름. RTM의 두 연결 길이 어긋난다 (STP 2.7)"""
        return [(tc, t) for t, tcs in sorted(self.tc_of.items()) for tc in tcs
                if req_ids(t) != ["REQ-" + "-".join(tc.split("-")[1:3])]]

    @staticmethod
    def _kind(r: str) -> tuple[str, str] | None:
        """시험 이름이면 (종류, 비교할 이름), 아니면 None (세 형식은 여기서 한 번만 검사)"""
        if GTEST_REF.fullmatch(r):
            return "cpp", r
        if (m := PYTEST_REF.fullmatch(r)):
            return "py", m.group(1)
        if VITEST_REF.fullmatch(r):
            return "ts", r
        return None

    def _collect(self, r: str) -> None:
        if (k := self._kind(r)):
            {"cpp": self.cpp, "py": self.py, "ts": self.ts}[k[0]].add(k[1])


class ToolError(Exception):
    """시험 목록을 받지 못함 (STP 불일치와 구분: 종료 코드 2)"""


def run_list(cmd: list[str], cwd: Path | None, hint: str, env: dict[str, str] | None = None) -> str:
    try:
        r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, env=env)
    except OSError as e:  # 없음, 디렉터리, 실행 권한 없음 등
        raise ToolError(f"{' '.join(cmd)}: {e}. {hint}") from e
    if r.returncode != 0:
        # pytest는 수집 오류를 stdout에 쓴다 → stdout 끝부분도 보여 준다
        detail = "\n".join(x for x in (r.stderr.strip(), r.stdout.strip()[-1500:]) if x)
        raise ToolError(f"{' '.join(cmd)} 실패 (종료 코드 {r.returncode}). {hint}\n{detail}")
    return r.stdout


def gtest_names(binary: str) -> set[str]:
    hint = "gateway를 빌드했는지 확인 (cmake --build gateway/build)"
    out = run_list([binary, "--gtest_list_tests"], None, hint)
    names, suite = set(), ""
    for line in out.splitlines():
        if not line.startswith(" "):
            suite = line.strip().rstrip(".")
        else:
            names.add(f"{suite}.{line.split()[0]}")
    if not names:
        raise ToolError(f"{binary}: gtest 시험 목록이 비어 있음 (gtest 실행 파일이 맞는지 확인). {hint}")
    return names


PYTEST_DIRS = ("python", "sim", "detector", "tests")  # 제품 시험. 도구 자체 시험 tools/tests는 STP 대상이 아니다


def pytest_nodeids(dirs: tuple[str, ...] = PYTEST_DIRS, markexpr: str | None = None) -> list[str]:
    """pytest가 수집한 시험 nodeid (매개변수마다 하나). rootdir를 고정해 nodeid가 저장소 기준 경로로 시작하게 한다"""
    env = {**os.environ, "PYTHONPATH": os.pathsep.join([str(ROOT / "python"), str(ROOT / "sim"), str(ROOT / "detector")])}
    out = run_list([sys.executable, "-m", "pytest", "--collect-only", "-q", "-p", "no:cacheprovider", "--rootdir", str(ROOT), *(["-m", markexpr] if markexpr else []), *dirs],
                   ROOT, "pytest 설치 확인 (pip install pytest websockets)", env)
    ids = [line for line in out.splitlines() if "::" in line]
    if not ids:
        raise ToolError("pytest가 시험을 하나도 수집하지 못함")
    return ids


def pytest_names() -> set[str]:
    """pytest가 수집한 시험 함수 이름 (nodeid의 마지막 부분, 매개변수 [...] 제외)"""
    return {i.split("::")[-1].split("[")[0] for i in pytest_nodeids()}


def vitest_names() -> set[str]:
    """vitest가 수집한 시험 → "<파일 이름> > <시험 이름>" (describe가 있으면 "a > b"처럼 이름에 들어간다).
    STP는 파일 이름만 쓰므로, 다른 폴더에 같은 이름의 시험 파일이 생기면 구분할 수 없어 실패시킨다."""
    hint = "hmi/에서 npm install이 필요할 수 있음"
    out = run_list(["npx", "vitest", "list", "--json"], ROOT / "hmi", hint)
    try:
        tests = json.loads(out)
        if not (isinstance(tests, list) and tests and all(isinstance(t, dict) and isinstance(t.get("file"), str)
                                                          and isinstance(t.get("name"), str) for t in tests)):
            raise ValueError("시험 목록 형식이 아님")
    except ValueError as e:  # JSONDecodeError 포함
        raise ToolError(f"vitest list --json 출력을 해석하지 못함: {e}. {hint}\n{out[:300]}") from e
    by_name: dict[str, set[str]] = {}
    for t in tests:
        by_name.setdefault(Path(t["file"]).name, set()).add(t["file"])
    dup = {n: f for n, f in by_name.items() if len(f) > 1}
    if dup:
        raise ToolError(f"이름이 같은 vitest 시험 파일이 여러 폴더에 있음: {dup}")
    return {f"{Path(t['file']).name} > {t['name']}" for t in tests}


def srs_ids() -> set[str]:
    return set(re.findall(r"^\| (REQ-[A-Z]+-\d{3}) \|", SRS.read_text(encoding="utf-8"), re.M))


REQ_STRICT = re.compile(r"(?<![A-Z])REQ[_-]([A-Z]+)[_-](\d{3})(?!\d)")  # 앞 조건은 req_candidates와 같다(PREREQ 제외)


def req_candidates(areas: tuple[str, ...]) -> re.Pattern[str]:
    """REQ ID처럼 생긴 것: REQ + 구분자(없어도 됨) + 알려진 영역 + 구분자(없어도 됨) + 숫자(또는 O),
    또는 REQ 바로 뒤(구분자 허용)에 숫자. 대소문자 무관. 앞 조건: 대문자 REQ는 앞이 대문자가 아니어야 하고
    (PREREQ 제외, testREQ_… camelCase 포함), 소문자 req는 앞이 영문자가 아니어야 한다(freq·prereq 제외).
    → REQ_HMI_O06·REQHMI006·req_hmi_999·REQ_006은 후보, MAX_REQ_SIZE·REQ_header·REQUEST·req_timeout은 아님.
    영역 뒤에 숫자가 바로 오는 일반 약어(req_cmd_3_times)는 ID와 구분할 수 없어 후보로 본다 (STP 2.7: 이런 이름은 쓰지 않음)"""
    if not areas:
        raise ToolError("SRS에서 요구사항 영역을 하나도 읽지 못함 (SRS 표 형식 확인)")
    area = "|".join(areas)
    shape = rf"(?=[\s._-]*(?:(?i:{area})[\s._-]*[0-9Oo]|\d))"
    return re.compile(rf"(?:(?<![A-Z])REQ|(?<![A-Za-z])(?i:req)){shape}")


def malformed_req(test_name: str, areas: tuple[str, ...]) -> bool:
    """REQ ID처럼 생겼는데 정확한 형식(REQ_<영역>_<세 자리>)이 아닌 것. RTM grep이 놓치거나 다른 ID로 모으므로
    실패시킨다. 예: REQ_HMI_06, REQ_HMI_0067, REQ HMI 006, req_hmi_999, REQHMI006, REQ.HMI.006, REQ_006, testREQ_HMI_06"""
    return any(not REQ_STRICT.match(test_name, m.start()) for m in req_candidates(areas).finditer(test_name))


def req_ids(test_name: str) -> list[str]:
    """시험 이름의 REQ ID 전부 (순서대로, 중복 없이)"""
    return list(dict.fromkeys(f"REQ-{m.group(1)}-{m.group(2)}" for m in REQ_STRICT.finditer(test_name)))


def has_multiple_req_ids(test_name: str) -> bool:
    """서로 다른 REQ ID가 둘 이상. RTM grep이 한 시험을 두 요구사항에 잇는다 (STP 2.7)"""
    return len(req_ids(test_name)) > 1


def unknown_req_ids(test_name: str, known: set[str]) -> list[str]:
    return [rid for rid in req_ids(test_name) if rid not in known]


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__.strip().splitlines()[-1])
        return 2
    stp = StpRefs(STP.read_text(encoding="utf-8"))
    cpp, py, ts = stp.cpp, stp.py, stp.ts
    try:
        code = gtest_names(sys.argv[1]) | pytest_names() | vitest_names()
    except ToolError as e:
        print(f"시험 목록을 받지 못함: {e}", file=sys.stderr)
        return 2
    missing = sorted((cpp | py | ts) - code)
    for name in missing:
        print(f"STP에 있지만 코드에 없는 테스트: {name}")
    unparsed = stp.unparsed
    for item in unparsed:
        print(f"STP 테스트 칸에서 해석하지 못한 항목: {item}")
    shared = stp.shared()
    for name, tcs in shared.items():
        print(f"TC 둘 이상에 적힌 테스트: {name} ({', '.join(tcs)})")
    mismatched = stp.mismatched()
    for tc, name in mismatched:
        print(f"TC와 다른 REQ ID를 단 테스트: {tc}: {name}")
    known = srs_ids()  # SRS는 한 번만 읽는다
    try:
        areas = tuple(sorted({rid.split("-")[1] for rid in known}))
        malformed = sorted(n for n in code if malformed_req(n, areas))
    except ToolError as e:
        print(f"SRS를 해석하지 못함: {e}", file=sys.stderr)
        return 2
    for name in malformed:
        print(f"형식이 틀린 REQ ID를 단 테스트: {name}")
    multiple = sorted(n for n in code if has_multiple_req_ids(n))
    for name in multiple:
        print(f"REQ ID가 둘 이상인 테스트: {name} ({', '.join(req_ids(name))})")
    unknown = {n: ids for n in sorted(code) if (ids := unknown_req_ids(n, known))}
    for name, ids in unknown.items():
        print(f"SRS에 없는 REQ ID를 단 테스트: {name} ({', '.join(ids)})")
    print(f"STP 테스트 이름 {len(cpp) + len(py) + len(ts)}개 확인, 불일치 {len(missing)}개. "
          f"코드의 REQ 시험 {sum(1 for n in code if req_ids(n))}개 중 SRS에 없는 ID를 단 시험 {len(unknown)}개")
    return 1 if missing or unknown or unparsed or malformed or multiple or shared or mismatched else 0


if __name__ == "__main__":
    sys.exit(main())
