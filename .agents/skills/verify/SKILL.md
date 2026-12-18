---
name: verify
description: Run project quality checks and assess the requested scope or task. Report failures and missing evidence without changing the project.
---

# Verify

## Scope

Read `AGENTS.md` and `docs/plan.md` from the repository root. Follow the explicit
scope first, otherwise use the single active task. With no active task, verify
general project health. Flag ambiguous tasks and continue independent checks.
Use only applicable acceptance criteria.

## Checks

- Inspect `git status --short --untracked-files=all`, staged and unstaged diffs,
  and relevant untracked files directly. Check for artifacts, secrets, missing
  tests and unhandled failure paths.
- Run `git diff --check` and `git diff --cached --check`.
- Run both stacks unless the requested scope is narrower. Dependencies must
  already be installed. Report unavailable checks as blocked and continue
  independent checks after any failure.
- From `api/`, check `uv lock --check` separately. Use `uv run --no-sync` for
  `pytest`, `ruff check .`, `ruff format --check .` and `mypy app tests migrations`.
- From `web/`, use the test, lint, format check, type check and production build
  commands in `AGENTS.md`. Check installed dependencies with `npm ls` and lockfile
  consistency with `npm ci --dry-run --offline --ignore-scripts --no-audit`.

## Safety

- Preserve project files, Git state and task statuses. Do not install or sync
  dependencies, run fixes, update snapshots or change lockfiles.
- Tests may migrate their own disposable databases. Run separate migration checks
  only when requested, with an explicit temporary `DATABASE_PATH`. Never migrate
  a persistent development database.
- Start servers or browsers only when explicitly requested. Allow ignored build
  output and isolated temporary logs and caches. Preserve existing resources
  and settings. Clean up only resources created by this run.

## Report

Start with FAIL for a failed check or violated criterion, INCOMPLETE for blocked
checks or missing evidence, or PASS when all applicable checks and criteria pass.
Summarize scope, commands, test counts, evidence per criterion, warnings, skips
with reasons and final Git status. Separate this run's results from prior evidence
and unverified behavior. Leave `docs/plan.md` unchanged.
