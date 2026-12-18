# Polygon Zones Editor

A web application for drawing, saving, and deleting polygon zones on a traffic image.

Each polygon API operation includes an intentional five-second delay. The editor stays
interactive, so you can draw the next zone while the previous one is being saved.

![Drawing a new zone while another zone is being saved](docs/screenshot.png)

## Quick start

You need Docker with Docker Compose v2 and internet access for the first build and the
Picsum background. Docker runs both applications without local installs of Python, Node.js, or uv.

From the repository root, run

```sh
docker compose up --build
```

Open [http://localhost:4200](http://localhost:4200). The backend applies migrations on startup.
A new database has no saved zones.

To try it out, click three or more points on the image, enter a zone name, and select
**Save zone**. Start drawing another zone while the first one is being saved.

Press Ctrl+C to stop. Run `docker compose down` to remove the containers.
The named volume `polygons` keeps the SQLite database across restarts and rebuilds.

## Features

- Click the image to place 3–100 vertices. **Undo** removes the last vertex. **Clear** discards
  the draft after confirmation.
- After placing three points, click the first vertex to focus **Zone name**.
  Enter a name and press Enter or choose **Save zone**.
  The editor checks the name and polygon geometry as you work.
- Start the next draft while the dashed outline shows a pending save. You can also delete
  other zones in parallel.
- Hover over a saved name or focus it with Tab to highlight its outline. The canvas keeps
  outlines aligned as the window resizes.
- If a save is uncertain, use **Check saved zones**. The check refreshes the list but leaves
  the submission available because identical zones are valid.
- Restore a failed save into an empty editor or discard it. Saving an unchanged uncertain
  submission reuses its original key. Changing the trimmed name or ordered points starts a
  new save. Keep the page open while recovering work.

Select the trash icon beside a saved zone. The editor highlights the zone on the image
or shows its ID in the confirmation if the image is unavailable. Choose **Delete**
to confirm or **Cancel** to keep it.

## Architecture

Angular 21 uses strict TypeScript, Signals, SCSS, and Canvas 2D. FastAPI runs on Python 3.13
with Pydantic 2 for validation, async SQLAlchemy 2 for SQLite access, and Alembic for migrations.

In Docker Compose, Nginx serves the production build and forwards API requests to FastAPI.

```mermaid
flowchart LR
    Browser["Angular in the browser"] -->|Background image| Picsum
    Browser -->|App and API requests| Nginx
    Nginx -->|/api/| FastAPI
    FastAPI --> DB[(SQLite)]
```

## Engineering decisions

- Fixing the Picsum image ID at 88 keeps the same intersection across reloads.
  Original image coordinates let the canvas scale the image and zones together.
- The server simulates latency with a five-second asynchronous delay per polygon request.
  Keeping the pending save separate from the next draft prevents late responses from overwriting edits.
- The browser validates drafts for immediate feedback. The server enforces the rules.
  Both test suites run the same [validation cases](shared/polygon-cases.json).
- A UUID identifies each logical save so the API can recognize a repeated POST after a lost response.

See [Engineering decisions](docs/decisions.md) for the validation and recovery rules.

## API

| Method | Path                 | Success | Purpose                                          |
| ------ | -------------------- | ------- | ------------------------------------------------ |
| GET    | `/api/polygons`      | 200     | List zones by ascending ID.                      |
| POST   | `/api/polygons`      | 201     | Save a name and ordered points.                  |
| DELETE | `/api/polygons/{id}` | 204     | Delete a zone by ID.                             |
| GET    | `/health`            | 200     | Check FastAPI without a delay or database query. |

The [OpenAPI schema](http://localhost:4200/api/openapi.json) is available in both setups.
Compose keeps the backend internal. When running Uvicorn locally, open
[Swagger UI](http://127.0.0.1:8000/docs) or the [health check](http://127.0.0.1:8000/health) directly.

Polygon errors include a machine-readable `code`. Malformed JSON returns 400, invalid input
returns 422, and conflicting reuse of an `Idempotency-Key` returns 409. A 404 with
`polygon_not_found` confirms the zone is already absent. The editor never retries
writes automatically.

## Local development

Use Python 3.13 with uv, Node.js `^20.19.0 || ^22.13.0 || ^24.0.0`, and npm 10.9.2.
Start two terminals at the repository root.

### Backend

```sh
cd api
uv sync --locked
uv run --no-sync alembic upgrade head
uv run --locked uvicorn app.main:app --reload
```

The default database is `api/data/polygons.db`. To override it, set `DATABASE_PATH` for both
Alembic and Uvicorn. Relative paths resolve from `api/`.

To start the server without syncing dependencies again, run
`uv run --no-sync uvicorn app.main:app --reload` from `api/`.

### Frontend

```sh
cd web
npm ci
npm start
```

Open [http://localhost:4200](http://localhost:4200). Angular proxies API requests to
`http://127.0.0.1:8000`.

## Testing

After local setup, run these checks from `api/`. The Alembic commands use the migrated database.

```sh
uv lock --check
uv run --no-sync pytest
uv run --no-sync ruff check .
uv run --no-sync ruff format --check .
uv run --no-sync mypy app tests migrations
uv run --no-sync alembic current
uv run --no-sync alembic check
```

**Only test rollback with `DATABASE_PATH` set to a disposable database.**
`uv run --no-sync alembic downgrade base` drops the `polygons` table and all its data.

Run the frontend checks and production build from `web/`.

```sh
npm test -- --watch=false
npm run lint
npm run format:check
npm run typecheck
npm run build
```

## Known limitations

- Drawing requires access to the remote Picsum image.
- Reloading loses drafts and unresolved operation details. Browsers may suppress the
  unsaved-work warning.
- Changes from other clients appear on the next load or manual check.
- Replay protection requires the original key and an existing saved row. Deleting the row
  ends protection. Redrawing the same shape creates a separate zone, even with the same name.
  Requests without a key can also create duplicates.

## Troubleshooting

- **Docker** — Start the Docker daemon and check `docker version` and `docker compose version`.
- **Ports** — Free port 4200 for the editor and, for local development, 8000 for FastAPI.
- **API** — Check the [proxied schema](http://localhost:4200/api/openapi.json). From the
  repository root, run `docker compose logs -f`. For local development, check that migrations
  and Uvicorn use the same database.
- **Image** — Check access to [Picsum image 88](https://picsum.photos/id/88/1920/1080),
  then select **Retry** on the canvas.
- **Reset** — **Running `docker compose down -v` permanently deletes all saved zones in this
  Compose project.** Run it from the repository root, then restart with `docker compose up --build`.

## AI-assisted development

I used Codex for implementation and Claude Code for independent code review. I defined
the architecture, broke the work into vertical slices, and set acceptance criteria and
engineering guidelines for both agents.

I combined automated checks, browser testing, and independent review. I evaluated the
findings and decided which changes to apply. Testing and review exposed a risk of duplicate
zones when the connection failed after a database commit. I chose idempotency keys so the
server could recognize repeated submissions of the same operation.

I used shared fixtures in both test suites to keep TypeScript and Python validation
consistent. A separate complexity audit helped me simplify the implementation and remove
redundant tests. I used the verification and review skills locally and refined them for
this project.

Run `$verify` in Codex for automated checks and `/review-changes` in a separate Claude Code
session for independent review. Both skills require explicit invocation.

### Development resources

- [Engineering guidelines](AGENTS.md)
- [Implementation plan](docs/plan.md)
- [Architecture and trade-offs](docs/decisions.md)
- [Codex verification skill](.agents/skills/verify/SKILL.md)
- [Claude Code review skill](.claude/skills/review-changes/SKILL.md)
