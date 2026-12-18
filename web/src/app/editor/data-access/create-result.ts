import { HttpErrorResponse } from '@angular/common/http';
import type { HttpResponse } from '@angular/common/http';
import type { SharedConfig } from '../../config';
import type { Polygon, PolygonDraft } from '../models/polygon';
import { VALIDATION_ERROR_CODES } from '../validation/validation-result';
import type { ValidationErrorCode } from '../validation/validation-result';
import { errorCode, parsePolygon, PolygonResponseError } from './polygon-response';

export type CreateResult =
  | { readonly status: 'success'; readonly polygon: Polygon }
  | {
      readonly status: 'rejected';
      readonly code: ValidationErrorCode | 'invalid_json' | 'idempotency_conflict';
    }
  | { readonly status: 'unknown' };

export function parseCreateResponse(
  response: HttpResponse<unknown>,
  submitted: PolygonDraft,
  config: SharedConfig,
): CreateResult {
  if (response.status !== 201) return { status: 'unknown' };

  const polygon = parsePolygon(response.body, config);
  return samePayload(polygon, submitted) ? { status: 'success', polygon } : { status: 'unknown' };
}

export function samePayload(polygon: PolygonDraft, submitted: PolygonDraft): boolean {
  return (
    polygon.name === submitted.name &&
    polygon.points.length === submitted.points.length &&
    polygon.points.every(({ x, y }, index) => {
      const point = submitted.points[index];
      return point?.x === x && point.y === y;
    })
  );
}

export function classifyCreateFailure(error: unknown): CreateResult {
  if (error instanceof PolygonResponseError) return { status: 'unknown' };
  if (!(error instanceof HttpErrorResponse)) throw error;

  const code = errorCode(error.error);
  if (error.status === 400 && code === 'invalid_json') return { status: 'rejected', code };
  if (error.status === 409 && code === 'idempotency_conflict') return { status: 'rejected', code };
  const known = VALIDATION_ERROR_CODES.find((candidate) => candidate === code);
  return error.status === 422 && known
    ? { status: 'rejected', code: known }
    : { status: 'unknown' };
}
