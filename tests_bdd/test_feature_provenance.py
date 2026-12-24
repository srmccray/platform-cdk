"""Every executable scenario must be copied verbatim from a PMaC spec (ADR-0001)."""

from __future__ import annotations

import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SPEC_TEXT = "\n".join(p.read_text() for p in (REPO_ROOT / "docs/project").rglob("*.md"))
SCENARIO = re.compile(r"^\s*Scenario: (.+)$", re.MULTILINE)


def test_feature_scenarios_trace_to_specs() -> None:
    features = sorted((REPO_ROOT / "tests_bdd/features").glob("*.feature"))
    assert features, "no feature files found"
    for feature in features:
        for name in SCENARIO.findall(feature.read_text()):
            assert f"Scenario: {name}" in SPEC_TEXT, f"{feature.name}: '{name}' not in docs/project"
