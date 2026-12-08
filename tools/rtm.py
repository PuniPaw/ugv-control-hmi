#!/usr/bin/env python3
"""요구사항 추적표(docs/06_RTM.md)와 README "품질 지표"의 시험 수 행을 만든다.

입력은 세 가지다.
- SRS(docs/01_SRS.md) 3장 요구사항 표: ID, 요구사항, 검증 방법, 단계
- STP(docs/04_STP.md) 3장 TC 표: TC ID(→ 요구사항), 수준, "테스트" 열의 시험 이름. TC와 요구사항은 TC ID로 잇는다
- 실제 시험 목록: gtest 실행 파일, pytest --collect-only, vitest list (check_stp_tests.py와 같은 수집)

시험 이름의 REQ ID는 STP를 거치지 않고 요구사항에 닿는 두 번째 길이다(STP 2.7). 두 길이 어긋나는 곳
(TC와 다른 REQ ID를 단 시험, TC 두 개에 적힌 시험)과 TC에 없는 REQ 시험(보조 시험)은 4장에 모은다.
앞의 둘은 check_stp_tests.py가 실패로 막으므로 정상이면 "없음"이다.
커밋 메시지는 읽지 않는다: 추적표가 커밋마다 바뀌면 그 추적표를 담은 커밋이 다시 추적표를 바꾼다.

사용:
  tools/rtm.py <ugvc_tests 실행 파일>          문서와 README를 다시 쓴다
  tools/rtm.py <ugvc_tests 실행 파일> --check  다시 만든 결과가 저장된 것과 다르면 종료 코드 1
"""
import re
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path

import check_stp_tests as stp_check
from check_stp_tests import ROOT, SEPARATOR, STP, SRS, StpRefs, ToolError, split_row

RTM = ROOT / "docs" / "06_RTM.md"
README = ROOT / "README.md"
CREATED = "2026-12-07"  # 최초 작성일 (문서 규칙: 바꾸지 않음)

AREAS = {"COM": "통신", "CMD": "명령", "AI": "탐지", "HMI": "관제 화면", "LOG": "기록", "PERF": "성능", "SAFE": "안전", "QUAL": "품질"}
LEVELS = "UIDR"
PYTEST_GROUPS = {"python": "codec", "sim": "SIM", "detector": "DET", "tests": "통합", "tools": "도구"}


@dataclass(frozen=True)
class Requirement:
    id: str
    text: str
    verify: str  # SRS 검증 방법 T·D·A·I
    stage: str  # MVP·고도화


@dataclass
class Tc:
    id: str
    level: str
    tests: list[str]  # check_stp_tests의 비교 이름 (gtest Suite.name, pytest 함수 이름, vitest "파일 > 이름")
    demo: list[str]  # 시연 점검 스크립트 등 시험 이름이 아닌 참조

    @property
    def req(self) -> str:
        return "REQ-" + "-".join(self.id.split("-")[1:3])


@dataclass
class Collected:
    """실제 시험 목록. names는 STP와 비교하는 이름, 나머지는 README 수"""
    names: set[str]
    gtest: int
    vitest: int
    pytest_by_dir: dict[str, int] = field(default_factory=dict)
    slow: int = 0  # pytest_by_dir["tests"] 중 기본 실행에서 빠지는 slow 시험


def doc_version(path: Path) -> str:
    m = re.search(r"^\| 버전 \| (v[\d.]+)", path.read_text(encoding="utf-8"), re.M)
    if not m:
        raise ToolError(f"{path.name}: 머리 표에서 버전을 찾지 못함")
    return m.group(1)


def parse_srs(text: str) -> list[Requirement]:
    reqs = [Requirement(*m.groups()) for m in
            re.finditer(r"^\| (REQ-[A-Z]+-\d{3}) \| (.+) \| ([TDAI]) \| (MVP|고도화) \|$", text, re.M)]
    if not reqs:
        raise ToolError("SRS에서 요구사항 행을 하나도 읽지 못함 (표 형식 확인)")
    if len(reqs) != len(set(stp_check.srs_ids())):
        raise ToolError("SRS 요구사항 행 중 검증·단계 칸을 읽지 못한 것이 있음 (검증은 T·D·A·I, 단계는 MVP·고도화)")
    return reqs


def parse_tcs(text: str) -> list[Tc]:
    """STP 3장의 TC 행. 표 해석 규칙은 check_stp_tests.StpRefs와 같다(머리 행의 "테스트" 열, 백틱 항목)"""
    lines = text.splitlines()
    tcs: list[Tc] = []
    test_col = level_col = None
    for i, line in enumerate(lines):
        row = line.lstrip()
        if not row.startswith("|"):
            test_col = level_col = None
            continue
        if SEPARATOR.match(row):
            continue
        cells = split_row(row)
        if not cells[0].startswith("TC-"):
            if i + 1 < len(lines) and SEPARATOR.match(lines[i + 1]):
                test_col = cells.index("테스트") if "테스트" in cells else None
                level_col = cells.index("수준") if "수준" in cells else None
            continue
        if test_col is None or level_col is None:
            raise ToolError(f"{cells[0]}: 표에 \"테스트\"나 \"수준\" 열이 없음")
        if max(test_col, level_col) >= len(cells):
            raise ToolError(f"{cells[0]}: 칸 수가 머리 행보다 적음")
        refs = re.findall(r"`([^`]+)`", cells[test_col])
        tests = [k[1] for r in refs if (k := StpRefs._kind(r))]
        demo = [r for r in refs if r in stp_check.NON_TEST_REFS]
        tcs.append(Tc(cells[0], cells[level_col], tests, demo))
    dup = [t for t, n in Counter(t.id for t in tcs).items() if n > 1]
    if dup:
        raise ToolError(f"TC ID가 두 번 이상 나옴: {', '.join(dup)}")
    return tcs


def collect(gtest_binary: str) -> Collected:
    gtest = stp_check.gtest_names(gtest_binary)
    vitest = stp_check.vitest_names()
    nodeids = stp_check.pytest_nodeids((*stp_check.PYTEST_DIRS, "tools"))
    by_dir = Counter(i.split("/")[0] for i in nodeids)
    # 루트에서 한꺼번에 수집하면 tests/pyproject.toml의 기본 제외(-m "not slow")가 적용되지 않는다 → slow는 따로 센다
    slow = len(stp_check.pytest_nodeids(("tests",), "slow"))
    product = {i.split("::")[-1].split("[")[0] for i in nodeids if i.split("/")[0] in stp_check.PYTEST_DIRS}
    return Collected(gtest | vitest | product, len(gtest), len(vitest), {d: by_dir[d] for d in PYTEST_GROUPS}, slow)


def tc_ranges(ids: list[str]) -> str:
    """TC-COM-001-01, -02, -03, -05 → TC-COM-001-01~03, 05 (같은 요구사항의 TC만 받는다)"""
    nums = [int(i.rsplit("-", 1)[1]) for i in ids]
    prefix = ids[0].rsplit("-", 1)[0]
    parts, start = [], 0
    for k in range(1, len(nums) + 1):
        if k == len(nums) or nums[k] != nums[k - 1] + 1:
            parts.append(f"{nums[start]:02d}" if start == k - 1 else f"{nums[start]:02d}~{nums[k - 1]:02d}")
            start = k
    return f"{prefix}-{', '.join(parts)}"


def level_mix(tcs: list[Tc]) -> str:
    c = Counter(t.level for t in tcs)
    return " ".join(f"{lv}{c[lv]}" for lv in LEVELS if c[lv])


STATUS_ORDER = ("추적됨", "**시험 없음**", "**TC 없음**", "범위 밖(고도화)")
SMOKE = "hmi/e2e/smoke.mjs"  # 시연 점검(D)은 시험 이름 대신 이 참조가 증거다


def status(req: Requirement, tcs: list[Tc], missing: set[str]) -> str:
    """시험 없음: STP 이름이 코드에 없거나, 어느 TC에도 시험 이름·시연 점검 참조가 없음(검사 스크립트 참조만 있는 R 등)"""
    if not tcs:
        return "범위 밖(고도화)" if req.stage == "고도화" else "**TC 없음**"
    if any(t in missing for tc in tcs for t in tc.tests) or not any(tc.tests or SMOKE in tc.demo for tc in tcs):
        return "**시험 없음**"
    return "추적됨"


def cell(s: str) -> str:
    return s.replace("|", "\\|")


def build(reqs: list[Requirement], tcs: list[Tc], code: Collected) -> tuple[str, dict[str, str]]:
    """(06_RTM.md 전체, README 품질 지표 행 {항목: 값})"""
    known = {r.id for r in reqs}
    by_req: dict[str, list[Tc]] = defaultdict(list)
    for tc in tcs:
        by_req[tc.req].append(tc)
    unknown_tc = sorted(tc.id for tc in tcs if tc.req not in known)
    if unknown_tc:
        raise ToolError(f"SRS에 없는 요구사항의 TC: {', '.join(unknown_tc)}")

    stp_names = {t for tc in tcs for t in tc.tests}
    missing = stp_names - code.names
    where: dict[str, list[str]] = defaultdict(list)
    for tc in tcs:
        for t in dict.fromkeys(tc.tests):
            where[t].append(tc.id)
    mismatch = [(tc.id, t, ids) for tc in tcs for t in tc.tests if (ids := stp_check.req_ids(t)) != [tc.req]]
    shared = {t: ids for t, ids in where.items() if len(ids) > 1}
    outside: dict[str, list[str]] = defaultdict(list)
    for name in sorted(code.names - stp_names):
        for rid in stp_check.req_ids(name):
            outside[rid].append(name)
    statuses = {r.id: status(r, by_req[r.id], missing) for r in reqs}
    py_total = sum(code.pytest_by_dir.values())

    o: list[str] = []
    w = o.append
    w("# 요구사항 추적표 (RTM)\n")
    w("| 항목 | 내용 |\n|---|---|")
    w("| 문서번호 | UGVC-RTM-001 |")
    w("| 시스템 | AI 표적 탐지 기반 UGV 원격 관제 시스템 (가칭 UGVC) |")
    w(f"| 작성일 | {CREATED} |")
    w(f"| 입력 | UGVC-SRS-001 {doc_version(SRS)}, UGVC-STP-001 {doc_version(STP)}, 실제 시험 목록(gtest·pytest·vitest) |")
    w("")
    w("> 이 문서는 `tools/rtm.py`가 만든다. 손으로 고치지 않는다. 입력 문서나 시험이 바뀌면 다시 만들고, "
      "`tools/rtm.py <ugvc_tests> --check`가 저장된 문서가 낡았는지 본다. "
      "생성 문서라 개정 이력을 따로 두지 않는다(입력 문서의 개정 이력과 Git 이력이 대신한다. 사용자 결정, PR #86 리뷰).\n")
    w("## 1. 읽는 법\n")
    w("- 요구사항(SRS 3장) → TC(STP 3장, TC ID의 요구사항 번호로 연결) → 시험(TC 표 \"테스트\" 열의 이름)으로 잇는다.")
    w("- 시험 이름은 실제 시험 목록과 대조했다. STP에 있는데 코드에 없거나, TC가 시험 이름도 시연 점검 참조도 없이 "
      "검사 스크립트만 가리키면 \"시험 없음\"이다.")
    w("- 수준: U 단위, I 통합, D 시연 점검(`hmi/e2e/smoke.mjs`), R 검사 (STP 2.1).")
    w("- 상태: 추적됨 = TC가 있고 그 시험이 모두 코드에 있으며 시험이나 시연 점검이 하나 이상 있음, TC 없음 = MVP 요구사항인데 TC가 없음, "
      "범위 밖 = 고도화 단계라 아직 TC가 없음. 시험 통과 여부는 STR(05)이 기록한다.\n")

    w("## 2. 요약\n")
    sc = Counter(statuses.values())
    stage = Counter(r.stage for r in reqs)
    w("| 항목 | 값 |\n|---|---|")
    w(f"| 요구사항 | {len(reqs)}개 (MVP {stage['MVP']}, 고도화 {stage['고도화']}) |")
    w(f"| 상태 | " + ", ".join(f"{k} {v}" for k, v in sorted(sc.items())) + " |")
    w(f"| TC | {len(tcs)}개 ({level_mix(tcs)}) |")
    w(f"| TC가 가리키는 시험 이름 | {len(stp_names)}개, 코드에 없는 이름 {len(missing)}개 |")
    w(f"| 실제 시험 | gtest {code.gtest}, vitest {code.vitest}, pytest {py_total} (도구 자체 시험 포함) |")
    w(f"| 정합성 점검 (4장) | TC와 다른 REQ ID를 단 시험 {len(mismatch)}, TC 두 개 이상에 적힌 시험 {len(shared)}, "
      f"보조 시험 {sum(len(v) for v in outside.values())} |")
    w("")

    w("## 3. 요구사항별 추적\n")
    w("| 요구사항 | 검증 | 단계 | TC | 수준 | 시험 | 보조 시험 | 상태 |\n|---|---|---|---|---|---|---|---|")
    for r in reqs:
        rt = by_req[r.id]
        n_tests = len({t for tc in rt for t in tc.tests})
        w(f"| [{r.id}](#{r.id.lower()}) | {r.verify} | {r.stage} | {tc_ranges([t.id for t in rt]) if rt else '-'} | "
          f"{level_mix(rt) or '-'} | {n_tests} | {len(outside.get(r.id, [])) or '-'} | {statuses[r.id]} |")
    w("")
    for area, title in AREAS.items():
        rs = [r for r in reqs if r.id.split("-")[1] == area]
        if not rs:
            continue
        w(f"### {area} {title}\n")
        for r in rs:
            w(f"#### {r.id}\n")
            w(f"> {r.text}\n")
            w(f"검증 {r.verify}, 단계 {r.stage}, 상태 {statuses[r.id]}\n")
            if by_req[r.id]:
                w("| TC | 수준 | 시험 |\n|---|---|---|")
                for tc in by_req[r.id]:
                    refs = [f"`{cell(t)}`" + (" (코드에 없음)" if t in missing else "") for t in tc.tests]
                    refs += [f"`{d}`" for d in tc.demo]
                    w(f"| {tc.id} | {tc.level} | {'<br>'.join(refs) or '-'} |")
                w("")

    w("## 4. 정합성 점검\n")
    w("STP 2.7은 시험 하나를 요구사항 하나의 증거로 본다. 시험 이름의 REQ ID와 TC 표가 가리키는 요구사항이 같고, "
      "시험 하나가 TC 하나에만 적혀야 두 길이 같은 표를 낸다. 4.1·4.2는 이 규칙을 어긴 곳이며 "
      "`check_stp_tests.py`가 실패로 막는다.\n")
    w("### 4.1 TC와 다른 REQ ID를 단 시험\n")
    w("\n".join(f"- {tc}: `{cell(t)}` ({', '.join(ids) or 'REQ ID 없음'})" for tc, t, ids in mismatch) or "없음")
    w("\n### 4.2 TC 두 개 이상에 적힌 시험\n")
    w("\n".join(f"- `{cell(t)}`: {', '.join(ids)}" for t, ids in sorted(shared.items())) or "없음")
    w("\n### 4.3 보조 시험\n")
    w("이름에 REQ ID가 있지만 TC에 적지 않은 시험이다(STP 2.7). 합격 기준보다 좁은 세부(다른 층의 필드 형식, "
      "경계, 리뷰 결함의 회귀)를 보며, 기준 시험으로 매번 돌고 이름으로 요구사항에 이어진다.\n")
    if outside:
        for rid in sorted(outside):
            w(f"- {rid}: " + ", ".join(f"`{cell(t)}`" for t in outside[rid]))
    else:
        w("없음")
    w("")

    groups = ", ".join(f"{label} {code.pytest_by_dir[d] - (code.slow if d == 'tests' else 0)}"
                       + (f" + slow {code.slow}" if d == "tests" and code.slow else "") for d, label in PYTEST_GROUPS.items())
    readme = {
        "자동 시험": f"{code.gtest + code.vitest + py_total}개: GW ctest {code.gtest}, HMI vitest {code.vitest}, "
                   f"pytest {py_total} ({groups})",
        "TC가 가리키는 시험 이름": f"TC {len(tcs)}개가 가리키는 시험 {len(stp_names)}개, 코드에 없는 이름 {len(missing)}개",
        "요구사항 추적": f"요구사항 {len(reqs)}개 중 "
                    + ", ".join(f"{k.strip('*')} {sc[k]}" for k in STATUS_ORDER if sc[k])
                    + " ([RTM](docs/06_RTM.md))",
    }
    return "\n".join(o), readme


def update_readme(text: str, rows: dict[str, str]) -> str:
    """"## 품질 지표" 절 안(다음 "## " 앞까지)에서 rows의 항목 행만 바꾼다. 행이 없으면 오류(행은 README에 손으로 둔다)"""
    lines = text.splitlines(keepends=True)
    head = next((i for i, l in enumerate(lines) if l.startswith("## 품질 지표")), None)
    if head is None:
        raise ToolError("README에 \"## 품질 지표\" 절이 없음")
    end = next((i for i in range(head + 1, len(lines)) if lines[i].startswith("## ")), len(lines))
    for key, value in rows.items():
        idx = next((i for i in range(head, end) if lines[i].startswith(f"| {key} |")), None)
        if idx is None:
            raise ToolError(f"README 품질 지표 표에 \"{key}\" 행이 없음")
        lines[idx] = f"| {key} | {value} |\n"
    return "".join(lines)


def main(argv: list[str]) -> int:
    args = [a for a in argv if a != "--check"]
    if len(args) != 1:
        print("\n".join(__doc__.strip().splitlines()[-3:]))
        return 2
    try:
        reqs = parse_srs(SRS.read_text(encoding="utf-8"))
        tcs = parse_tcs(STP.read_text(encoding="utf-8"))
        rtm, rows = build(reqs, tcs, collect(args[0]))
        readme = update_readme(README.read_text(encoding="utf-8"), rows)
    except ToolError as e:
        print(f"추적표를 만들지 못함: {e}", file=sys.stderr)
        return 2
    outputs = {RTM: rtm + "\n", README: readme}
    if "--check" in argv:
        stale = [p.relative_to(ROOT) for p, s in outputs.items() if not p.exists() or p.read_text(encoding="utf-8") != s]
        for p in stale:
            print(f"낡음: {p} (tools/rtm.py로 다시 만든다)")
        return 1 if stale else 0
    for p, s in outputs.items():
        p.write_text(s, encoding="utf-8")
    print(f"{RTM.relative_to(ROOT)}, README 품질 지표를 다시 썼다")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
