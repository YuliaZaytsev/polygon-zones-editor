---
name: review-changes
description: Independently review changes for correctness, regressions, missing tests and acceptance criteria coverage.
argument-hint: "[path, commit range or review focus]"
disable-model-invocation: true
context: fork
background: false
disallowed-tools: Edit, Write, NotebookEdit
---

# Review changes

Perform an independent, read-only static review. Leave runtime checks to separate verification.

Requested scope or focus: $ARGUMENTS

## Scope

- Read AGENTS.md and docs/plan.md.
- Follow the requested scope or the single active task and its criteria.
  With no active task, review the current changes. Flag ambiguous scope
  and avoid inventing requirements.
- Unless a scope is specified, inspect staged, unstaged
  and untracked files using:
  - git status --short --untracked-files=all
  - git diff
  - git diff --cached
- Read relevant untracked files directly. Git diffs omit their contents.
- Include tests, configuration, migrations and deleted code.
- Skip generated output. Review dependency changes when relevant.
- Read surrounding code and callers of changed functions.
- If there is nothing to review, say so and stop.

## Review checklist

Check relevant areas:

- Functional correctness, edge cases and regressions.
- Data integrity, transactions and persistence.
- Race conditions, duplicate requests and stale responses.
- Error handling, recovery and preservation of user input.
- Geometry, coordinate transformations and resizing.
- UX, accessibility and feedback during slow operations.
- Type safety, separation of concerns and unnecessary complexity.
- Input validation and security.
- Missing tests, weak assertions and untested failure paths.

## Rules

- Do not modify files or Git state, including through shell commands.
- Do not install dependencies or run migrations, builds or auto-fixes.
- Try to disprove each finding before reporting it.
- Trace the execution path and check for existing safeguards.
- Prioritize concrete defects over style preferences.
- Separate pre-existing issues from newly introduced defects.
- Never claim a check passed without evidence.

## Severity

- Critical: data loss, corruption, severe security issues or unusable application.
- High: broken core behavior or acceptance criteria.
- Medium: incorrect behavior in an edge case.
- Low: minor issue with a concrete impact.

## Report

Start with a verdict:

- PASS: no confirmed defects in the reviewed scope.
- FAIL: confirmed defects or unmet acceptance criteria.
- INCOMPLETE: insufficient evidence to review the requested scope.

List findings by severity, highest first.

For each finding include:

- Severity and status: Confirmed or Risk.
- File and line number.
- Problem and impact.
- Reproduction steps or supporting evidence.
- Recommended fix.
- Suggested regression test when applicable.

For risks, explain what would confirm them.

Finish with:

- Acceptance criteria: met, not met or not verified.
- Missing test scenarios.
- Static checks performed and remaining uncertainties, including behavior
  requiring runtime verification.

If no defects are found, state what was reviewed.
