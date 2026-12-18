import type { Point } from '../models/polygon';
import type { Size } from './canvas-transform';

export interface CanvasBounds extends Size {
  readonly left: number;
  readonly top: number;
}

// Both the pointer and the displayed canvas bounds are in viewport CSS pixels.
export function toImagePoint(pointer: Point, bounds: CanvasBounds, imageSize: Size): Point | null {
  const x = imageCoordinate(pointer.x, bounds.left, bounds.width, imageSize.width);
  const y = imageCoordinate(pointer.y, bounds.top, bounds.height, imageSize.height);
  return x === null || y === null ? null : { x, y };
}

function imageCoordinate(
  position: number,
  start: number,
  displayLength: number,
  imageLength: number,
): number | null {
  const end = start + displayLength;
  if (
    ![position, start, displayLength, imageLength, end].every(Number.isFinite) ||
    displayLength <= 0 ||
    imageLength <= 0 ||
    position < start ||
    position > end
  ) {
    return null;
  }

  // Subtracting the offset from an exact far edge can lose precision in either direction.
  if (position === end) return imageLength;
  const value = ((position - start) / displayLength) * imageLength;
  return Number.isFinite(value) ? value : null;
}
