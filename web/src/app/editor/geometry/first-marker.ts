import type { Point } from '../models/polygon';
import type { Size } from './canvas-transform';
import type { CanvasBounds } from './image-coordinates';

const HIT_RADIUS_CSS_PX = 8;

export function hitsFirstMarker(
  pointer: Point,
  points: readonly Point[],
  bounds: CanvasBounds,
  image: Size,
  minVertices: number,
): boolean {
  const first = points[0];
  if (!first || points.length < minVertices) return false;

  const x = bounds.left + (first.x / image.width) * bounds.width;
  const y = bounds.top + (first.y / image.height) * bounds.height;
  // Projecting a click back to CSS pixels can move an exact radius hit by a few bits.
  const roundoff = Number.EPSILON * Math.max(bounds.width, bounds.height, Math.abs(x), Math.abs(y));
  return Math.hypot(pointer.x - x, pointer.y - y) <= HIT_RADIUS_CSS_PX + roundoff;
}
