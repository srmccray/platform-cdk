"""pytest-bdd bridge to the TypeScript CDK assertion suite (ADR-0006, ADR-0016).

Each Gherkin scenario is bound by its exact title to a `node:test` test of the
same name. The TypeScript test performs the Given/When/Then through public
platform-cdk exports and `Template.fromStack`; this bridge runs the public
`npm run test:tap` frontdoor once per session and asserts the named test passed.
"""

from __future__ import annotations

import re
import subprocess
from dataclasses import dataclass, field
from pathlib import Path

import pytest
from pytest_bdd import given, parsers, then, when

REPO_ROOT = Path(__file__).resolve().parent.parent
_TAP_LINE = re.compile(r"^\s*(not ok|ok) \d+ - (.+?)(?:\s+#\s*(SKIP|TODO).*)?$")


@dataclass
class TapResults:
    returncode: int
    output: str
    passed: set[str] = field(default_factory=set)
    failed: set[str] = field(default_factory=set)


def parse_tap(output: str) -> tuple[set[str], set[str]]:
    """Return (passed, failed) test names from node:test TAP output."""
    passed: set[str] = set()
    failed: set[str] = set()
    for line in output.splitlines():
        match = _TAP_LINE.match(line)
        if not match or match.group(3):
            continue
        (failed if match.group(1) == "not ok" else passed).add(match.group(2).strip())
    return passed, failed - passed


@pytest.fixture(scope="session")
def ts_suite() -> TapResults:
    """Run the public TypeScript test frontdoor once per pytest session."""
    proc = subprocess.run(
        ["npm", "run", "--silent", "test:tap"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    output = proc.stdout + proc.stderr
    passed, failed = parse_tap(output)
    return TapResults(proc.returncode, output, passed, failed)


def pytest_bdd_before_scenario(request, feature, scenario) -> None:
    request.node.stash[SCENARIO_KEY] = scenario.name


SCENARIO_KEY = pytest.StashKey[str]()


@given(parsers.re(r"(?P<text>.+)"))
def given_step(text: str) -> None:
    """Preconditions are established inside the bound TypeScript test."""


@when(parsers.re(r"(?P<text>.+)"))
def when_step(text: str) -> None:
    """Actions are executed inside the bound TypeScript test."""


@then(parsers.re(r"(?P<text>.+)"))
def then_step(text: str, request: pytest.FixtureRequest, ts_suite: TapResults) -> None:
    name = request.node.stash[SCENARIO_KEY]
    assert name not in ts_suite.failed, (
        f"TypeScript scenario failed: {name}\n{ts_suite.output[-4000:]}"
    )
    assert name in ts_suite.passed, f"No passing TypeScript test bound to scenario: {name}"
