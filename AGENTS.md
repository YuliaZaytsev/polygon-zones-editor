# Polygon Zones Editor

Users draw, save and delete polygon zones on a fixed traffic image.

## Repository

- `web/` — Angular 21 standalone components, TypeScript, Signals, SCSS and native Canvas 2D.
- `api/` — Python 3.13, FastAPI, Pydantic 2, async SQLAlchemy 2, aiosqlite, SQLite and Alembic.
- `shared/` — dimensions and limits in `config.json`, validation cases in `polygon-cases.json`.

## Project documentation

- See [README.md](README.md) for setup, migrations, commands and application behavior.
- Before coding or reviewing, read [the plan](docs/plan.md) for scope and acceptance criteria.
- Read [engineering decisions](docs/decisions.md) before changing geometry, validation,
  API contracts, persistence, concurrency or recovery.

## Working agreements

- Run `git status --short --untracked-files=all` before editing. Preserve unrelated changes.
- Follow the requested scope and applicable acceptance criteria.
- Ask before expanding scope. Flag conflicting requirements before changing behavior.
- Keep reviews read-only. During planning, edit only files the user explicitly requests.
- Preserve user files, databases, running processes, logs, caches and settings.
  Clean up only temporary resources you created for this task.
- Stage, commit or push only when explicitly requested.
- Start with the user interaction and existing API contract.
  Propose new or changed contracts and get approval before implementation.
- Build runnable slices from UI through API to SQLite.
  Include validation, loading states, recovery and tests in each slice.

## Engineering constraints

- Prefer small, focused changes. Avoid speculative abstractions and unnecessary dependencies.
- Use strict checks for TypeScript, Angular templates and Python.
  Never suppress TypeScript errors with `any`, double casts or non-null assertions.
  Justify necessary Python `Any`, `cast` and targeted `# type: ignore[code]` at the point of use.
- Isolate geometry from UI, HTTP and storage. Match validation algorithms and precision
  across languages. The server has final authority.
- Preserve vertex order and unrounded original-image coordinates. Scale only for display.
- Use FastAPI dependencies. Keep HTTP in routers, business logic and transactions
  in services, and queries in repositories.
- Use one non-blocking five-second delay per list, create or delete request before
  acquiring a database connection. Commit writes before reporting success.
- Use Alembic for schema changes. Resolve the same SQLite path in migrations and the API.
- Draw and list saved zones from one collection keyed by server ID.
- Keep drafts editable and separate from pending writes. Late saves must preserve input and focus.
- Never retry writes automatically. Preserve idempotency and recovery when changing writes.

## Quality checks

Use existing dependencies. Run backend checks from `api/`.

- `uv lock --check`
- `uv run --no-sync pytest`
- `uv run --no-sync ruff check .`
- `uv run --no-sync ruff format --check .`
- `uv run --no-sync mypy app tests migrations`

Run frontend checks from `web/`.

- `npm test -- --watch=false`
- `npm run lint`
- `npm run format:check`
- `npm run typecheck`
- `npm run build`

## Verification and review

- Prefer concise, parameterized tests of observable behavior, edge cases and failures.
  Avoid duplicate coverage. Run the shared validation cases on both sides.
- Control UI response order and assert request counts.
- Use disposable, migrated databases for integration and failure tests.
  Follow the plan for timing, overlap and restart checks.
- Use `$verify` in Codex for automated checks. Verification alone never changes task statuses.
- Test each slice in a browser against the real API. Get an independent `/review-changes`
  review in a separate Claude Code session before completing it.
- Mark a task verified only after its acceptance criteria are met and relevant checks pass.
- Inspect the final diff and new files. Report results, failures, skipped checks and uncertainties.
- Follow the release checks in task 07. Fix and retest every reproducible bug before release.
