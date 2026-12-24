"""Blackbox consumption of the recorded release SHA (TASK-0013, ADR-0014).

Packs `git archive <sha>` with `npm pack --ignore-scripts`, installs the tarball
into a scratch consumer with `--ignore-scripts` (`--prefer-offline`: peer
dependencies may still need the registry on a cold cache), compiles the README
example against the installed package, and synthesizes it the way `cdk synth`
does (running the app with `CDK_OUTDIR` set), which needs no network.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import tarfile
from pathlib import Path

import pytest
from pytest_bdd import given, scenario, then, when

REPO_ROOT = Path(__file__).resolve().parent.parent
RELEASES = REPO_ROOT / "docs" / "reference" / "releases.md"
README = REPO_ROOT / "README.md"
LIFECYCLE = {"preinstall", "install", "postinstall", "prepare", "prepack", "postpack"}
EXAMPLE = re.compile(
    r"<!-- readme-example:start -->\s*```ts\n(.*?)```\s*<!-- readme-example:end -->", re.DOTALL
)


def _run(
    cwd: Path, *cmd: str, env: dict[str, str] | None = None
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(list(cmd), cwd=cwd, capture_output=True, text=True, check=False, env=env)


@scenario(
    "gates/release_consumption.feature",
    "A new project consumes platform-cdk from the documented release SHA",
)
def test_consume_recorded_release() -> None:
    """Bound scenario (steps below)."""


@given("the README example stack and the recorded v0.1.0 SHA", target_fixture="release")
def release(tmp_path: Path) -> dict[str, object]:
    if not (REPO_ROOT / "node_modules").exists():
        pytest.skip("node_modules not installed")
    row = re.search(
        r"^\| 0\.1\.0 \| `v0\.1\.0` \| `([0-9a-f]{40})` \|", RELEASES.read_text(), re.MULTILINE
    )
    assert row, "docs/reference/releases.md does not record a 40-char SHA for v0.1.0"
    sha = row.group(1)
    assert _run(REPO_ROOT, "git", "merge-base", "--is-ancestor", sha, "HEAD").returncode == 0, sha
    example = EXAMPLE.search(README.read_text())
    assert example, "README.md has no readme-example block"
    return {"sha": sha, "example": example.group(1), "tmp": tmp_path}


@when("Dev installs with `npm ci --ignore-scripts` and runs `cdk synth`", target_fixture="synth")
def install_and_synth(release: dict[str, object]) -> dict[str, object]:
    tmp = release["tmp"]
    assert isinstance(tmp, Path)
    src, app = tmp / "src", tmp / "consumer"
    src.mkdir()
    app.mkdir()
    archive = subprocess.run(
        ["git", "archive", str(release["sha"])], cwd=REPO_ROOT, capture_output=True, check=True
    )
    (tmp / "release.tar").write_bytes(archive.stdout)
    with tarfile.open(tmp / "release.tar") as tar:
        tar.extractall(src, filter="data")
    packed = _run(
        src, "npm", "pack", "--ignore-scripts", "--silent", "--pack-destination", str(app)
    )
    assert packed.returncode == 0, packed.stderr
    tarball = packed.stdout.strip().splitlines()[-1]
    with tarfile.open(app / tarball) as tar:
        names = set(tar.getnames())
        manifest = json.load(tar.extractfile("package/package.json"))  # type: ignore[arg-type]
    peers = manifest["peerDependencies"]
    (app / "package.json").write_text(
        json.dumps(
            {
                "name": "consumer",
                "private": True,
                "dependencies": {"@srmccray/platform-cdk": f"file:./{tarball}", **peers},
            }
        )
    )
    install = _run(
        app, "npm", "install", "--ignore-scripts", "--prefer-offline", "--no-audit", "--no-fund"
    )
    assert install.returncode == 0, install.stdout + install.stderr
    ci = _run(app, "npm", "ci", "--ignore-scripts", "--prefer-offline", "--no-audit", "--no-fund")
    assert ci.returncode == 0, ci.stdout + ci.stderr
    (app / "app.ts").write_text(str(release["example"]))
    tsc = REPO_ROOT / "node_modules" / ".bin" / "tsc"
    compiled = _run(
        app,
        str(tsc),
        "app.ts",
        "--strict",
        "--target",
        "ES2022",
        "--module",
        "commonjs",
        "--moduleResolution",
        "node",
        "--esModuleInterop",
        "--skipLibCheck",
        "--types",
        "node",
        "--typeRoots",
        str(REPO_ROOT / "node_modules" / "@types"),
    )
    assert compiled.returncode == 0, compiled.stdout + compiled.stderr
    outdir = tmp / "cdk.out"
    env = {
        **os.environ,
        "CDK_OUTDIR": str(outdir),
        "CDK_DEFAULT_ACCOUNT": "123456789012",
        "CDK_DEFAULT_REGION": "us-east-1",
    }
    synth = _run(app, "node", "app.js", env=env)
    return {"names": names, "manifest": manifest, "synth": synth, "outdir": outdir}


@then("synthesis succeeds offline with zero lifecycle scripts executed")
def synth_succeeds(synth: dict[str, object]) -> None:
    result = synth["synth"]
    assert isinstance(result, subprocess.CompletedProcess)
    assert result.returncode == 0, result.stdout + result.stderr
    names = synth["names"]
    assert isinstance(names, set)
    assert {"package/dist/index.js", "package/dist/index.d.ts"} <= names
    manifest = synth["manifest"]
    assert isinstance(manifest, dict)
    assert not LIFECYCLE & set(manifest.get("scripts", {})), (
        "package declares install-time lifecycle scripts"
    )
    outdir = synth["outdir"]
    assert isinstance(outdir, Path)
    template = json.loads((outdir / "ProjectThreeStack.template.json").read_text())
    outputs = set(template["Outputs"])
    assert {"SiteBucketName", "DistributionId", "LambdaFunctionName", "HttpApiEndpoint"} <= outputs
