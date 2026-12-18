import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { appConfig } from '../../app.config';
import { PolygonApiService } from './polygon-api.service';
import { PolygonResponseError } from './polygon-response';

const url = '/api/polygons';
const points = [
  { x: 0, y: 0 },
  { x: 1920, y: 1080 },
  { x: 123.456789012345, y: 0.125 },
];
const draft = { name: 'Bus Lane', points };
const polygon = { id: 7, ...draft };
const extended = { ...polygon, color: 'red', points: points.map((p) => ({ ...p, label: 'A' })) };
const created = { status: 201, statusText: 'Created' };

describe('PolygonApiService', () => {
  let service: PolygonApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
    service = TestBed.inject(PolygonApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function submit() {
    const result = firstValueFrom(service.create(draft));
    return { result, request: http.expectOne({ method: 'POST', url }) };
  }

  it('accepts additional polygon and point fields in GET and POST', async () => {
    const list = firstValueFrom(service.getAll());
    const get = http.expectOne({ method: 'GET', url });
    expect(get.request.timeout).toBe(15_000);
    get.flush([extended]);
    await expect(list).resolves.toStrictEqual([polygon]);

    const { result, request } = submit();
    expect(request.request.timeout).toBe(15_000);
    expect(request.request.body).toStrictEqual(draft);
    request.flush(extended, created);
    await expect(result).resolves.toStrictEqual({ status: 'success', polygon });
  });

  it('keeps the UUID for a replay and issues a fresh one for a new save of the same shape', () => {
    const save = service.create(draft);
    const keys = [save, save, service.create(draft)].map((operation) => {
      operation.subscribe();
      const request = http.expectOne({ method: 'POST', url });
      request.flush(polygon, created);
      return request.request.headers.get('Idempotency-Key');
    });
    expect(keys[0]).toMatch(
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i,
    );
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it.each([
    ['duplicate ID', polygon],
    ['unsafe ID', { ...polygon, id: Number.MAX_SAFE_INTEGER + 1 }],
    ['missing name', { id: 8, points }],
    ['too few vertices', { id: 8, name: 'X', points: [] }],
    ['missing coordinate', { id: 8, name: 'X', points: [...points, { x: 0 }] }],
    ['outside image', { id: 8, name: 'X', points: [...points, { x: 0, y: 1081 }] }],
    ['string coordinate', { id: 8, name: 'X', points: [...points, { x: '1', y: 0 }] }],
  ] as const)('rejects the whole collection on %s', async (_, invalid) => {
    const result = firstValueFrom(service.getAll());
    http.expectOne(url).flush([polygon, invalid]);
    await expect(result).rejects.toBeInstanceOf(PolygonResponseError);
  });

  it.each([
    ['invalid ID', { ...polygon, id: 0 }],
    ['different name', { ...polygon, name: 'Other' }],
    ['extra vertex', { ...polygon, points: [...points, { x: 0, y: 1 }] }],
    ['different order', { ...polygon, points: [...points].reverse() }],
    ['changed coordinate', { ...polygon, points: points.map((p) => ({ ...p, y: p.y / 2 })) }],
  ] as const)('leaves a 201 with %s unconfirmed', async (_, body) => {
    const { request, result } = submit();
    request.flush(body, created);
    await expect(result).resolves.toEqual({ status: 'unknown' });
  });

  it.each([
    [400, 'invalid_json'],
    [409, 'idempotency_conflict'],
    [422, 'self_intersection'],
  ] as const)('accepts additional fields on a valid %i rejection', async (status, code) => {
    const { request, result } = submit();
    request.flush(
      {
        code,
        message: 'Invalid',
        trace: 'extra',
        details: [{ field: 'points', message: 'Check', index: 1 }],
      },
      { status, statusText: 'Rejected' },
    );
    await expect(result).resolves.toEqual({ status: 'rejected', code });
  });

  it.each([
    [200, polygon],
    [400, { code: 'invalid_request', message: 'Wrong status' }],
    [422, { code: 'invalid_request' }],
    [422, { code: 'invalid_request', message: 'Invalid', details: [{ field: 'x' }] }],
    [422, { code: 'unrecognized', message: 'Unknown' }],
    [500, { code: 'internal_error', message: 'Failed' }],
  ] as const)('does not infer a rejection from %i %j', async (status, body) => {
    const { request, result } = submit();
    request.flush(body, { status, statusText: 'Unexpected' });
    await expect(result).resolves.toEqual({ status: 'unknown' });
  });
});
