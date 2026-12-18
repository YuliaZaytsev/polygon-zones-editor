import type { Point } from '../models/polygon';

const AMBER = '#F59E0B';
const RED = '#FF4957';
const OUTLINE_WIDTH = 3;
const MARKER_RADIUS = (12 - OUTLINE_WIDTH) / 2;

export function drawDraft(
  context: CanvasRenderingContext2D,
  points: readonly Point[],
  guide: Point | null,
  imageUnitsPerCssPixel: number,
  invalid = false,
): void {
  const last = points.at(-1);
  if (!last) return;

  const unit = imageUnitsPerCssPixel;
  context.save();
  const color = invalid ? RED : AMBER;
  context.strokeStyle = color;
  context.lineJoin = 'round';
  context.lineWidth = OUTLINE_WIDTH * unit;
  context.globalAlpha = 1;
  context.setLineDash([]);

  if (points.length >= 2) {
    context.beginPath();
    for (const [index, point] of points.entries()) {
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    }
    if (points.length >= 3) {
      context.closePath();
      context.fillStyle = color;
      context.globalAlpha = 0.18;
      context.fill();
      context.globalAlpha = 1;
    }
    context.stroke();
  }

  if (guide) {
    context.save();
    context.lineWidth = 2 * unit;
    context.setLineDash([6 * unit, 4 * unit]);
    context.beginPath();
    context.moveTo(last.x, last.y);
    context.lineTo(guide.x, guide.y);
    context.stroke();
    context.restore();
  }

  context.fillStyle = '#fff';
  for (const point of points) {
    context.beginPath();
    context.arc(point.x, point.y, MARKER_RADIUS * unit, 0, 2 * Math.PI);
    context.fill();
    context.stroke();
  }
  context.restore();
}
