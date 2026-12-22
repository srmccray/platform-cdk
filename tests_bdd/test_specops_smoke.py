"""Smoke verification that committed dist/ artifacts exist for ignore-scripts consumers."""

from __future__ import annotations

from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent


def test_committed_dist_entrypoint_exists() -> None:
    """Verify compiled TypeScript entrypoint and declarations exist in dist/."""
    assert (REPO_ROOT / "dist" / "index.js").is_file()
    assert (REPO_ROOT / "dist" / "index.d.ts").is_file()
