# Polygon Zones Editor — Implementation plan

Use `[ ]` planned, `[~]` active, `[!]` blocked (record why), or `[x]` verified.
All seven tasks are required. Keep at most one active.

For tasks 02–04, start with the UI and API contract, then implement through SQLite.
Each slice includes automated tests, real browser checks, failure recovery and independent review.

## 01 [x] Project foundation

- Reproduce both installs with uv and npm lockfiles. Run Angular and FastAPI with `/api` proxied to `http://127.0.0.1:8000`.
- Read imageWidth, imageHeight, minVertices, maxVertices and maxNameLength from shared config in both apps.
- Set up Ruff, mypy, pytest, pytest-asyncio, HTTPX, ESLint, Prettier and Vitest. Start the README and keep verified commands current.

## 02 [x] View saved zones

- Load Picsum image #88 directly from https://picsum.photos/id/88/1920/1080 with no local fallback. Keep the URL in one constant.
- Show the loading state and validate the decoded image’s intrinsic dimensions against `shared/config.json`. Report load failures, decoding failures, incorrect dimensions and a 10 s image timeout.
- Load the image independently of polygon requests. Allow manual retry only and ignore stale results from earlier attempts.
- Show all saved outlines and names on a responsive page. Verify alignment after resize, scroll, zoom and device pixel ratio changes.
- Make one initial GET to `/api/polygons`. Return 200, all zones by ascending ID or an empty array, and `Cache-Control: no-store`.
- Distinguish loading, empty and error states. Retry the image and list independently. Test both load orders and a 15 s API timeout.
- Use Alembic and DATABASE_PATH (relative to `api/` unless absolute, default `data/polygons.db`). Store non-reused AUTOINCREMENT IDs, names and ordered JSON points with database constraints.
- Verify the non-blocking delay before DB access and read seeded test data after restart. Use errors with code, message and optional field details.

## 03 [x] Create a zone

Automated checks and independent review passed, including secure UUID fallback, local save failure and key reuse after rollback. Chrome checks against FastAPI confirmed replay protection, independent editing, recovery and persistence across restart.

- Draw by clicking. Show markers, a pointer guide and a closed preview from vertex three. Include a vertex count, Undo, Clear and reasons Save is disabled.
- Allow drawing during slow or failed initial loads. Preserve input through retry. Editing and resizing send no polygon requests.
- Reject line breaks before trimming. Allow duplicate names of 1–80 Unicode code points. Test emoji boundaries and render names as text.
- Accept 3–100 distinct finite numeric pairs within inclusive image bounds. Close implicitly. Allow concavity, either winding and overlap between zones.
- Use pure O(n²) edge checks. Reject zero area, crossings, self-touching and overlapping edges including backtracking. Match client and server error codes on shared cases.
- POST `/api/polygons` accepts only name and points. Return the saved zone with ID and 201 after commit. Test rollback, malformed JSON (400) and invalid input (422).
- Send one UUID in `Idempotency-Key` per logical save. Concurrent matching replays return the same 201 and ID. Reject different validated data for the same key with 409. Accept extra response fields while checking the creation receipt.
- Double submission sends one POST. Show the pending snapshot separately. A successful new save adds one zone. Late responses preserve the next draft and its focus. Verify persistence after reload and restart.
- Keep rejected input recoverable. Restore only into an empty editor and confirm discard. After a lost response, explain replay limits and leave resubmission to the user.

## 04 [x] Delete a zone

Automated checks and independent review passed. Chrome checks against FastAPI confirmed concurrent deletion, recovery, persistence across restart and keyboard focus after deletion.

- Confirm deletion inline. Highlight the target when the image is visible and show the server ID otherwise. Cancel sends no request. Prevent duplicate requests per ID.
- DELETE `/api/polygons/{id}` removes one row atomically. Keep the row and shape until 204 or a verified 404 with `polygon_not_found`.
- Keep other rows usable during deletion. Test both response orders for parallel deletes, per-row retry, unknown outcomes and rollback. Verify deleted zones stay deleted and stale IDs cannot delete newer zones.

## 05 [x] Cross-feature reliability and UX

Automated checks and independent review passed. Chrome checks against FastAPI confirmed overlapping requests, recovery after lost responses, keyboard focus and persistence across restart.

- Combine creates, deletes and editing. Check request counts, response order, keyboard controls, focus, status messages and responsive layout.
- Test timeouts, disconnects and responses lost after commit. Reconcile only without active writes. Block writes during reconciliation and after a failed check until retry succeeds.
- Preserve drafts and unresolved submissions. Keep confirmed data on failed refresh. Never infer POST success from a matching name or shape.
- Measure real five-second waits for all three operations and verify they overlap. Repeat the full browser flow after an API restart.

## 06 [x] Docker and reproducible application setup

Automated checks and independent review passed. Compose served the editor on localhost:4200. The saved zone retained its ID and coordinates across backend recreation.

- Start the production Angular build and internal FastAPI service with `docker compose up --build`. Serve the editor at localhost:4200 and proxy /api/ through Nginx after backend health checks pass.
- Build the API from a clean checkout. Apply migrations at startup and mount a named volume at the SQLite data directory.
- Create two zones and delete one. Restart, then recreate the container with the same volume. Verify only the remaining zone returns with its original ID and points.

## 07 [x] Final verification and documentation

### Final refinements to tasks 02–05

- Once the minimum vertex count is reached, clicking the first marker focuses the name field. Enter submits a valid draft once through Save. Ignore composition and disabled states.
- Keep existing delete controls stable while save feedback changes. Allow deletion by ID without the image. Request a browser exit warning for unsaved work.
- Restore uncertain saves with their original UUID. Reuse it only for unchanged submissions. Check matching IDs after reconciliation and keep edited and independent saves distinct.
- Override the delay in fast endpoint tests. Test the production delay separately by mocking only sleep and asserting one five-second await.
- Verify creation and deletion across fresh application lifecycles on the same migrated SQLite file.

Chrome checks confirmed unchanged retries with and without a manual check, stable delete controls on success and rejection, and persistence across a backend restart.

Independent Claude Code review found two minor issues. After correcting the stale-ID guard and first-marker threshold, all 204 frontend tests and quality checks passed. Chrome confirmed first-marker focus and unchanged replay after reconciliation.

### Release checks

- Follow the README from a clean checkout. Verify local and Docker setup, migrations, build, lint, formatting, type checks and API and UI tests.
- Document the image source, architecture, trade-offs and limitations. Complete independent review and positive and negative browser tests. Fix and retest every known reproducible bug.
