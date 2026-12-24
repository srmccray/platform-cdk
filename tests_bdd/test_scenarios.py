"""Bind every feature file under tests_bdd/features to the TypeScript suite."""

from pytest_bdd import scenarios

scenarios("features")
