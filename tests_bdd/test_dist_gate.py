"""Blackbox `npm run check:dist` gate (ADR-0014) on a disposable copy of the repo.

The real worktree is never touched: tracked files are copied into a temp git
repository whose `node_modules` is a symlink to this checkout's.
"""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest
from pytest_bdd import given, scenario, then, when

REPO_ROOT = Path(__file__).resolve().parent.parent
GIT_ENV = {
    "GIT_AUTHOR_NAME": "dist-gate",
    "GIT_AUTHOR_EMAIL": "dist-gate@example.invalid",
    "GIT_COMMITTER_NAME": "dist-gate",
    "GIT_COMMITTER_EMAIL": "dist-gate@example.invalid",
}


def _isolated_env() -> dict[str, str]:
    """os.environ without the GIT_* variables a git hook exports.

    Under pre-push, GIT_DIR / GIT_INDEX_FILE point at the real repository, so a
    fixture repo inheriting them commits onto the branch being pushed instead.
    """
    inherited = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    return {**inherited, **GIT_ENV}


def _run(cwd: Path, *cmd: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        list(cmd),
        cwd=cwd,
        capture_output=True,
        text=True,
        check=False,
        env=_isolated_env(),
    )


def _commit_all(repo: Path, message: str) -> None:
    for cmd in (("git", "add", "-A"), ("git", "commit", "-q", "--no-verify", "-m", message)):
        proc = _run(repo, *cmd)
        assert proc.returncode == 0, proc.stderr


@scenario("gates/dist_drift.feature", "check:dist fails on uncommitted build drift")
def test_check_dist_fails_on_uncommitted_build_drift() -> None:
    """Bound scenario (steps below)."""


@pytest.fixture
def repo_copy(tmp_path: Path) -> Path:
    if not (REPO_ROOT / "node_modules").exists():
        pytest.skip("node_modules not installed")
    tracked = _run(REPO_ROOT, "git", "ls-files", "-z").stdout.split("\0")
    copy = tmp_path / "platform-cdk"
    for rel in filter(None, tracked):
        src = REPO_ROOT / rel
        if src.is_file() and not src.is_symlink():
            dest = copy / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dest)
    (copy / "node_modules").symlink_to((REPO_ROOT / "node_modules").resolve())
    (copy / ".gitignore").write_text("node_modules\n")
    assert _run(copy, "git", "init", "-q").returncode == 0
    # Start from a tree whose dist/ matches src/ (the gate's premise).
    assert _run(copy, "npm", "run", "--silent", "build").returncode == 0
    _commit_all(copy, "baseline")
    return copy


@given("a working tree where src/ changed but dist/ was not rebuilt", target_fixture="drift_repo")
def drift_repo(repo_copy: Path) -> Path:
    index = repo_copy / "src" / "index.ts"
    index.write_text(index.read_text() + '\nexport const DIST_GATE_PROBE = "drift";\n')
    _commit_all(repo_copy, "src change without rebuilt dist")
    return repo_copy


@when("Robin runs `npm run check:dist`", target_fixture="check_result")
def run_check_dist(drift_repo: Path) -> subprocess.CompletedProcess[str]:
    return _run(drift_repo, "npm", "run", "--silent", "check:dist")


@then("the command exits non-zero, and exits 0 after `npm run build` output is committed")
def exits_nonzero_then_zero(
    drift_repo: Path, check_result: subprocess.CompletedProcess[str]
) -> None:
    assert check_result.returncode != 0, check_result.stdout + check_result.stderr
    assert "DIST_GATE_PROBE" in check_result.stdout
    _commit_all(drift_repo, "rebuilt dist")
    clean = _run(drift_repo, "npm", "run", "--silent", "check:dist")
    assert clean.returncode == 0, clean.stdout + clean.stderr
