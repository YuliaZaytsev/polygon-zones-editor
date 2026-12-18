import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';
import { catchError, map, of } from 'rxjs';
import { SHARED_CONFIG } from '../../config';
import type { Polygon, PolygonDraft } from '../models/polygon';
import type { CreateResult } from './create-result';
import { classifyCreateFailure, parseCreateResponse } from './create-result';
import { errorCode, parsePolygonResponse } from './polygon-response';

type DeleteResult = 'success' | 'rejected' | 'unknown';

const POLYGONS_URL = '/api/polygons';
const REQUEST_TIMEOUT_MS = 15_000;

export function saveKey(): string {
  try {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // Some browsers expose randomUUID but prevent its use.
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte, index) => {
    if (index === 6) byte = (byte & 0x0f) | 0x40; // UUID version 4
    if (index === 8) byte = (byte & 0x3f) | 0x80; // RFC variant
    const separator = [4, 6, 8, 10].includes(index) ? '-' : '';
    return separator + byte.toString(16).padStart(2, '0');
  }).join('');
}

@Injectable({ providedIn: 'root' })
export class PolygonApiService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(SHARED_CONFIG);

  getAll(): Observable<readonly Polygon[]> {
    return this.http
      .get<unknown>(POLYGONS_URL, { timeout: REQUEST_TIMEOUT_MS })
      .pipe(map((response) => parsePolygonResponse(response, this.config)));
  }

  create(request: PolygonDraft, key = saveKey()): Observable<CreateResult> {
    const payload = {
      name: request.name,
      points: request.points.map(({ x, y }) => ({ x, y })),
    };
    return this.http
      .post<unknown>(POLYGONS_URL, payload, {
        headers: { 'Idempotency-Key': key },
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
      .pipe(
        map((response) => parseCreateResponse(response, payload, this.config)),
        catchError((error: unknown) => of(classifyCreateFailure(error))),
      );
  }

  delete(id: number): Observable<DeleteResult> {
    return this.http
      .delete<unknown>(`${POLYGONS_URL}/${id}`, {
        observe: 'response',
        timeout: REQUEST_TIMEOUT_MS,
      })
      .pipe(
        map((response): DeleteResult => (response.status === 204 ? 'success' : 'unknown')),
        catchError((error: unknown): Observable<DeleteResult> => {
          if (!(error instanceof HttpErrorResponse)) throw error;
          const code = errorCode(error.error);
          if (error.status === 404 && code === 'polygon_not_found') return of('success');
          if (error.status === 422 && code === 'invalid_request') return of('rejected');
          return of('unknown');
        }),
      );
  }
}
