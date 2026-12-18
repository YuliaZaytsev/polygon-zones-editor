import type { Point, Polygon } from '../models/polygon';
import { polygonColor } from '../polygon-color';

export function drawPolygons(
  context: CanvasRenderingContext2D,
  polygons: readonly Polygon[],
  highlightedId: number | null,
  imageUnitsPerCssPixel: number,
  pending?: readonly Point[] | null,
): void {
  let highlighted: Polygon | undefined;
  for (const polygon of polygons) {
    if (polygon.id === highlightedId) highlighted = polygon;
    else draw(polygon.points, polygonColor(polygon.id), 'saved');
  }
  if (highlighted) draw(highlighted.points, polygonColor(highlighted.id), 'highlighted');
  if (pending) draw(pending, '#8EB6FF', 'pending');

  function draw(
    points: readonly Point[],
    color: string,
    kind: 'saved' | 'highlighted' | 'pending',
  ): void {
    const unit = imageUnitsPerCssPixel;
    context.save();
    context.beginPath();
    for (const [index, point] of points.entries()) {
      if (index === 0) context.moveTo(point.x, point.y);
      else context.lineTo(point.x, point.y);
    }
    context.closePath();
    context.fillStyle = color;
    context.globalAlpha = kind === 'highlighted' ? 0.3 : 0.16;
    context.fill();
    context.globalAlpha = 1;
    context.strokeStyle = color;
    context.lineJoin = 'round';
    context.lineWidth = (kind === 'saved' ? 2 : 3) * unit;
    if (kind === 'pending') context.setLineDash([9 * unit, 5 * unit]);
    context.stroke();
    context.restore();
  }
}
