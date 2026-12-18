import type { SharedConfig } from '../../config';
import {
  isCollinear,
  pointOnSegment,
  segmentIntersection,
  signedDoubleArea,
} from '../geometry/geometry';
import type { Point } from '../models/polygon';
import type { ValidationErrorCode, ValidationResult } from './validation-result';

type RawPoint = { readonly x: unknown; readonly y: unknown };

function hasFiniteCoordinates(points: readonly RawPoint[]): points is readonly Point[] {
  // Array iteration visits sparse slots that every() would skip.
  for (const point of points) {
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return false;
  }
  return true;
}

interface Edge {
  readonly start: Point;
  readonly end: Point;
  readonly contacts: Map<Point, 'touch' | 'overlap'>;
}

// The other edge incident to this vertex can contribute the same contact.
// An overlap covers only that vertex on this edge, never a separate touch.
function recordContacts(edge: Edge, other: Edge, kind: 'touch' | 'overlap'): void {
  for (const p of [other.start, other.end]) {
    if (p === edge.start || p === edge.end || !pointOnSegment(p, edge.start, edge.end)) continue;
    if (kind === 'overlap' || !edge.contacts.has(p)) edge.contacts.set(p, kind);
  }
}

function edgeError(points: readonly Point[]): ValidationErrorCode | null {
  const edges: Edge[] = [];
  let start = points.at(-1);
  if (!start) return null;
  let overlap = false;
  for (const end of points) {
    const a: Edge = { start, end, contacts: new Map() };
    for (const b of edges) {
      const kind = segmentIntersection(a.start, a.end, b.start, b.end);
      if (kind === 'proper') return 'self_intersection';
      if (kind === 'none') continue;
      if (kind === 'overlap') overlap = true;
      else if (a.start === b.end || a.end === b.start) continue;
      recordContacts(a, b, kind);
      recordContacts(b, a, kind);
    }
    edges.push(a);
    start = end;
  }
  for (const edge of edges) {
    for (const kind of edge.contacts.values()) {
      if (kind === 'touch') return 'self_touching';
    }
  }
  return overlap ? 'overlapping_edges' : null;
}

function geometryError(points: readonly Point[]): ValidationErrorCode | null {
  for (const [i, p] of points.entries()) {
    if (points.findIndex((q) => p.x === q.x && p.y === q.y) !== i) return 'duplicate_vertex';
  }
  if (isCollinear(points)) return 'zero_area';
  return edgeError(points) ?? (signedDoubleArea(points) === 0 ? 'zero_area' : null);
}

export function validateGeometry(
  points: readonly RawPoint[],
  config: Pick<SharedConfig, 'imageWidth' | 'imageHeight' | 'minVertices' | 'maxVertices'>,
): ValidationResult<readonly Point[]> {
  if (points.length < config.minVertices) return { valid: false, code: 'too_few_vertices' };
  if (points.length > config.maxVertices) return { valid: false, code: 'too_many_vertices' };
  if (!hasFiniteCoordinates(points)) return { valid: false, code: 'invalid_coordinate' };
  if (
    points.some(({ x, y }) => x < 0 || y < 0 || x > config.imageWidth || y > config.imageHeight)
  ) {
    return { valid: false, code: 'coordinate_out_of_bounds' };
  }

  const code = geometryError(points);
  return code ? { valid: false, code } : { valid: true, value: points };
}
