import type { SharedConfig } from '../../config';
import type { Point, Polygon } from '../models/polygon';

export class PolygonResponseError extends Error {}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function coordinate(value: unknown, maximum: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > maximum)
    throw new PolygonResponseError('Invalid coordinate');
  return value;
}

export function parsePolygon(value: unknown, config: SharedConfig): Polygon {
  if (!isObject(value)) throw new PolygonResponseError('Expected a polygon');
  const { id, name, points } = value;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0)
    throw new PolygonResponseError('Invalid polygon ID');
  if (typeof name !== 'string') throw new PolygonResponseError('Invalid polygon name');
  if (
    !Array.isArray(points) ||
    points.length < config.minVertices ||
    points.length > config.maxVertices
  )
    throw new PolygonResponseError('Invalid vertex count');

  return {
    id,
    name,
    points: Array.from(points, (point: unknown): Point => {
      if (!isObject(point)) throw new PolygonResponseError('Expected a point');
      return {
        x: coordinate(point['x'], config.imageWidth),
        y: coordinate(point['y'], config.imageHeight),
      };
    }),
  };
}

export function parsePolygonResponse(value: unknown, config: SharedConfig): readonly Polygon[] {
  if (!Array.isArray(value)) throw new PolygonResponseError('Expected a collection');
  const ids = new Set<number>();
  return Array.from(value, (entry: unknown) => {
    const polygon = parsePolygon(entry, config);
    if (ids.has(polygon.id)) throw new PolygonResponseError('Duplicate polygon ID');
    ids.add(polygon.id);
    return polygon;
  });
}

function isFieldError(value: unknown): boolean {
  return (
    isObject(value) && typeof value['field'] === 'string' && typeof value['message'] === 'string'
  );
}

export function errorCode(body: unknown): string | undefined {
  if (!isObject(body) || typeof body['message'] !== 'string') return undefined;
  const { code, details } = body;
  if (typeof code !== 'string') return undefined;
  return details == null || (Array.isArray(details) && details.every(isFieldError))
    ? code
    : undefined;
}
