"""Static contract for the CI workflow (TASK-0012); the live run is verified in GitHub Actions."""

from __future__ import annotations

import re
import subprocess
import tomllib
from pathlib import Path

from pytest_bdd import given, scenario, then, when

REPO_ROOT = Path(__file__).resolve().parent.parent
WORKFLOWS = REPO_ROOT / ".github" / "workflows"
PLATFORM_CI_REF = re.compile(r"uses:\s*srmccray/platform-ci/[^@\s]+@([0-9a-f]+)")
REQUIRED_GATES = (
    "platform-ci supply-chain",
    "platform-ci dependency-audit",
    "platform-ci invariants --all",
    "npm run check:dist",
    "npm test",
    "uv run pytest",
)


@scenario("gates/ci_dogfood.feature", "platform-cdk CI dogfoods SHA-pinned platform-ci gates")
def test_ci_dogfoods_platform_ci() -> None:
    """Bound scenario (steps below)."""


@given(
    "ci.yml calls srmccray/platform-ci composite actions pinned by 40-char SHA",
    target_fixture="ci_text",
)
def ci_text() -> str:
    text = (WORKFLOWS / "ci.yml").read_text()
    refs = PLATFORM_CI_REF.findall(text)
    assert refs, "ci.yml does not use any platform-ci action"
    assert all(len(ref) == 40 for ref in refs), refs
    return text


@when("a pull request runs CI", target_fixture="workflow_refs")
def workflow_refs(ci_text: str) -> set[str]:
    assert "pull_request:" in ci_text
    refs = {
        ref for wf in WORKFLOWS.glob("*.yml") for ref in PLATFORM_CI_REF.findall(wf.read_text())
    }
    pyproject = tomllib.loads((REPO_ROOT / "pyproject.toml").read_text())
    refs.add(pyproject["tool"]["uv"]["sources"]["platform-ci"]["rev"])
    return refs


@then(
    "supply-chain, dependency-audit, invariants, check:dist, npm test, and pytest gates all run and pass"
)
def gates_present_and_supply_chain_passes(ci_text: str, workflow_refs: set[str]) -> None:
    for gate in REQUIRED_GATES:
        assert gate in ci_text, f"ci.yml is missing gate: {gate}"
    assert "name: CDK TypeScript, Dist & SpecOps Gate" in ci_text, (
        "required status-check name changed"
    )
    assert len(workflow_refs) == 1, f"platform-ci pins disagree: {workflow_refs}"
    proc = subprocess.run(
        ["uv", "run", "platform-ci", "supply-chain"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stdout + proc.stderr
