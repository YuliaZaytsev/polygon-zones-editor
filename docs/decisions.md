# Engineering decisions

## Image and coordinates

A random image could show a different scene on every reload. The editor always requests
[Picsum image 88](https://picsum.photos/id/88/1920/1080) and maps clicks to unrounded
coordinates in the original 1920 × 1080 image. It scales the image and overlays to the same
rounded canvas bitmap dimensions, accounting for device pixel ratio.

The last edge closes implicitly. With at least three vertices, clicking the first marker
focuses the name field without adding a duplicate point or submitting the draft.
You can still add vertices. Enter in the name field and **Save zone** submit the same
form. The editor checks the button state before native Enter submission and ignores
submission during text composition or discard confirmation.

## Validation and precision

POST accepts an `application/json` object with only `name` and `points`. Each point has only
`x` and `y`. Reject line breaks before trimming the name, then require 1–80 Unicode code points.
Coordinates must be finite and within the image, including its boundaries. A polygon needs
3–100 distinct vertices. Separate zones can overlap or share a name.

Both test suites use the same [validation cases](../shared/polygon-cases.json) to check
normalized names, ordered points and error codes.

The TypeScript and Python validators use the same endpoint ordering and arithmetic.
An O(n²) scan covers at most 4,950 edge pairs, including adjacent and closing edges.
To make errors independent of traversal order, apply this priority after checking
for duplicate vertices.

1. A proper crossing gives `self_intersection`, even when signed area cancels out.
2. Isolated contact with a non-adjacent edge gives `self_touching`.
3. A shared segment gives `overlapping_edges`, including adjacent backtracking. Its endpoints
   count as part of the overlap.
4. Zero area gives `zero_area`.

Fully collinear polygons with distinct vertices always give `zero_area` because closing
them necessarily retraces an edge.

For orientation, compare the absolute cross product with eight times machine epsilon times
the sum of the absolute products. This can treat nearly collinear points as collinear.
Compute twice the signed area relative to one vertex with compensated summation to reduce
cancellation. There is no minimum area threshold.

## Requests and storage

Each polygon request waits five seconds asynchronously before acquiring a database connection.
The handler reads POST bodies after the delay so malformed JSON also waits once.
Polygon responses use `Cache-Control: no-store`. An unreadable row fails the entire list request.
Error logs omit stored values. The service wraps each create or delete in a transaction.
An exception rolls it back. The API reports success only after commit.

SQLite stores each ordered point array as JSON. This avoids joins for shapes always read
in full, but limits per-vertex database checks. Migration `438470334fac` sets the name and
vertex limits in SQLite. Changing those limits requires a review of existing data and a new
migration alongside the [shared settings](../shared/config.json) change.

Build the API image from the repository root so Docker can copy both `api/` sources and
`shared/config.json`. Keep secrets and local data out of the build context with `.dockerignore`.

Compose runs Alembic before starting one Uvicorn process. A migration failure stops startup.
Both use `/data/polygons.db` on the named volume. Nginx starts after the backend passes
`/health` and proxies `/api/` unchanged, keeping the editor and API on one origin.

## POST replay protection

A connection can fail after commit but before the browser receives the response. Each save
sends a UUID in `Idempotency-Key`. The editor uses `crypto.randomUUID()` with a UUID v4
fallback built from `crypto.getRandomValues()`. If both fail, the draft stays editable
and no request leaves the browser.

Migration `26f03407d6a2` added a nullable key and unique index, preserving existing rows.
Inserting first lets SQLite resolve concurrent attempts with the same key. On conflict,
the service reads the row and compares the normalized name and exact ordered points.
A match returns the original 201 result. Different valid data returns 409
`idempotency_conflict`. Rollback leaves no new key. Deleting the row removes its key.

Restoring an uncertain save brings its original key and submitted data back into the
editor. A manual retry reuses that key only when the normalized name and every ordered
coordinate still match. Another uncertain response retains the same operation identity.
A changed payload, a restored rejection, or an independent drawing gets a fresh key.
Clearing the draft drops its identity. Reloading loses local keys, and a deleted row
cannot protect against a later replay.

The editor accepts a 201 only if the ID exceeds the highest ID known when the original
save started, even if a later check returns an empty list. If a manual check already
loaded that ID, only a replay can confirm it. Both the receipt and the known row must
match the submission. Checking the list as it stood at retry time keeps a late response
from restoring a row deleted during the retry.

## Editing and recovery

Page-scoped Signals and discriminated unions keep loading, ready and error states distinct.
The canvas and list read the same collection and identify saved zones by server ID.

The image and saved list load and retry independently. Drawing can start as soon as the image
loads. Saving requires both resources. Deletion works with the list alone, so the confirmation
identifies the zone by ID when the image is unavailable.

### One pending save

The editor allows one create request at a time. Users can draw the next zone and delete
other zones in parallel. Supporting concurrent creates would require showing multiple
pending snapshots and associating each with its own recovery actions. One pending save
keeps recovery predictable. Feedback appears below the scrollable list so the existing
delete buttons stay in place.

### Write outcomes

The editor tracks deletions by ID. Successful writes update the latest collection without
refetching or disturbing the next draft. If the client times out after 15 seconds, the
write outcome remains unknown.

- **Save** — Accept a 201 only if the normalized name and ordered points match and the ID
  is a positive safe integer, new except for the matching replay above. Ignore extra response
  fields. Only recognized 400, 409, and 422 errors confirm rejection.
- **Delete** — Require a positive safe integer ID in decimal form. A single
  `DELETE … RETURNING` detects absence. SQLite `AUTOINCREMENT` prevents reuse of committed
  IDs, so retrying cannot target a replacement. Keep the row and outline until 204 or
  404 `polygon_not_found`. A 422 `invalid_request` confirms rejection. Retry requires confirmation.

Other write failures, including 500 responses, leave the outcome unknown. The editor keeps
each rejected or uncertain save under its own local operation ID. Once the request ends,
users can save another draft while earlier failures remain unresolved, provided writes
are enabled. Restoring requires an empty draft. The confirmation explains when a retry
can create a duplicate. Discarding requires confirmation.

When an outcome is unknown, **Check saved zones** becomes available once all writes finish.
Starting a check blocks writes until it succeeds. If it fails, the last list stays visible
and **Retry check** remains available. Success replaces the list and clears deletion statuses.
A matching zone cannot prove which request created it, so the check preserves unresolved saves
and the current draft.

The editor requests a browser exit warning while a draft, pending write, or unresolved
operation exists. The browser controls whether to show it. Reloading clears that local state.
