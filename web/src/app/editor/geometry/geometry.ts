import type { Point } from '../models/polygon';

const ORIENTATION_ERROR_FACTOR = 8 * Number.EPSILON;

export type SegmentIntersection = 'none' | 'proper' | 'touch' | 'overlap';

export function orientation(a: Point, b: Point, c: Point): -1 | 0 | 1 {
  const left = (b.x - a.x) * (c.y - a.y);
  const right = (b.y - a.y) * (c.x - a.x);
  const cross = left - right;
  // Scale the roundoff allowance with the two products. Near cancellation can
  // deliberately classify a small nonzero determinant as collinear.
  const tolerance = ORIENTATION_ERROR_FACTOR * (Math.abs(left) + Math.abs(right));
  if (Math.abs(cross) <= tolerance) return 0;
  return cross < 0 ? -1 : 1;
}

function precedes(a: Point, b: Point): boolean {
  return a.x < b.x || (a.x === b.x && a.y < b.y);
}

function inBounds(p: Point, a: Point, b: Point): boolean {
  return (
    p.x >= Math.min(a.x, b.x) &&
    p.x <= Math.max(a.x, b.x) &&
    p.y >= Math.min(a.y, b.y) &&
    p.y <= Math.max(a.y, b.y)
  );
}

export function pointOnSegment(p: Point, a: Point, b: Point): boolean {
  if (!inBounds(p, a, b)) return false;
  return precedes(b, a) ? orientation(b, a, p) === 0 : orientation(a, b, p) === 0;
}

export function segmentIntersection(a: Point, b: Point, c: Point, d: Point): SegmentIntersection {
  // Use the same origin for each determinant when the winding reverses.
  if (precedes(b, a)) [a, b] = [b, a];
  if (precedes(d, c)) [c, d] = [d, c];
  const abc = orientation(a, b, c);
  const abd = orientation(a, b, d);
  const cda = orientation(c, d, a);
  const cdb = orientation(c, d, b);

  if (abc === 0 && abd === 0 && cda === 0 && cdb === 0) {
    // Lexicographic order also orders vertical segments from low to high.
    const start = precedes(a, c) ? c : a;
    const end = precedes(b, d) ? b : d;
    if (precedes(end, start)) return 'none';
    return precedes(start, end) ? 'overlap' : 'touch';
  }

  if (
    (abc === 0 && inBounds(c, a, b)) ||
    (abd === 0 && inBounds(d, a, b)) ||
    (cda === 0 && inBounds(a, c, d)) ||
    (cdb === 0 && inBounds(b, c, d))
  ) {
    return 'touch';
  }

  // A zero left after the contact checks is outside the segment's bounds.
  // Measure from the other endpoint to resolve cancellation near that end.
  // Reversing the reference segment also reverses the sign.
  const acrossAB = (abc || -orientation(b, a, c)) * (abd || -orientation(b, a, d)) < 0;
  const acrossCD = (cda || -orientation(d, c, a)) * (cdb || -orientation(d, c, b)) < 0;
  return acrossAB && acrossCD ? 'proper' : 'none';
}

export function isCollinear(points: readonly Point[]): boolean {
  const first = points[0];
  if (!first) return true;
  // Stable extremes avoid a short or repeated first edge as the reference line.
  let low = first;
  let high = first;
  for (const p of points) {
    if (precedes(p, low)) low = p;
    if (precedes(high, p)) high = p;
  }
  return points.every((p) => orientation(low, high, p) === 0);
}

export function signedDoubleArea(points: readonly Point[]): number {
  let previous = points.at(-1);
  if (!previous) return 0;
  // A fixed local origin avoids subtracting large absolute-coordinate products.
  // Neumaier summation compensates for addition error. Product rounding remains.
  const origin = points.reduce((min, p) => (precedes(p, min) ? p : min));
  let sum = 0;
  let correction = 0;
  for (const p of points) {
    const term =
      (previous.x - origin.x) * (p.y - origin.y) - (previous.y - origin.y) * (p.x - origin.x);
    const next = sum + term;
    correction += Math.abs(sum) >= Math.abs(term) ? sum - next + term : term - next + sum;
    sum = next;
    previous = p;
  }
  return sum + correction;
}
