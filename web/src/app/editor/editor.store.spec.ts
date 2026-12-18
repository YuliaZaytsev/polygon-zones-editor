import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { appConfig } from '../app.config';
import { EditorStore } from './editor.store';

const url = '/api/polygons';
const points = [
  { x: 0, y: 0 },
  { x: 10.25, y: 20 },
  { x: 30, y: 0 },
];
const existing = { id: 8, name: 'Crossing', points };
const created = { status: 201, statusText: 'Created' };

describe('EditorStore', () => {
  let store: EditorStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideHttpClientTesting(), EditorStore],
    });
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(EditorStore);
  });
  afterEach(() => http.verify());

  function draw(name: string) {
    store.setDraftName(name);
    for (const point of points) store.addVertex(point);
    return store.draft();
  }

  function save(name: string) {
    const draft = draw(name);
    store.saveDraft();
    return { draft, post: http.expectOne({ method: 'POST', url }) };
  }

  it('blocks writes until loaded and rejects invalid drafts even on direct submission', () => {
    const draft = draw('West');
    store.saveDraft();
    http.expectOne(url).error(new ProgressEvent('error'));
    store.saveDraft();
    expect(store.draft()).toEqual(draft);
    store.retry();
    store.retry();
    http.expectOne(url).flush([]);
    store.setDraftName(' ');
    store.saveDraft();
    store.setDraftName('West');
    store.addVertex({ x: 0, y: 0 });
    store.saveDraft();
    expect(store.pendingCreate()).toBeNull();
  });

  it('ignores invalid positions and consecutive duplicates but preserves nearby points', () => {
    http.expectOne(url).flush([]);
    const first = { x: 0, y: 0 };
    const near = { x: 1e-12, y: 0 };
    for (const point of [first, first, { x: -1, y: 0 }, { x: 0, y: NaN }, near, first])
      store.addVertex(point);
    expect(store.draftPoints()).toEqual([first, near, first]);
    expect(store.geometryError()).toBe('duplicate_vertex');
  });

  it('keeps a conflicting receipt recoverable without replacing a confirmed zone', () => {
    http.expectOne(url).flush([existing]);
    const { post, draft } = save(existing.name);
    post.flush(existing, created);
    expect(store.polygons()).toEqual([existing]);
    expect(store.failedCreates()).toMatchObject([{ status: 'unknown', draft }]);
  });

  it.each(['missing', 'matching', 'conflicting', 'deleted', 'stale'])(
    'reuses the uncertain key with a %s row after checking',
    (state) => {
      http.expectOne(url).flush(state === 'stale' ? [{ ...existing, id: 9 }] : []);
      const { post } = save('  Crossing  ');
      const key = post.request.headers.get('Idempotency-Key');
      expect(key).toBeTruthy();
      post.error(new ProgressEvent('error'));
      store.reconcile();
      const rows =
        state === 'missing' || state === 'stale'
          ? []
          : [state === 'conflicting' ? { ...existing, points: [...points].reverse() } : existing];
      http.expectOne(url).flush(rows);
      const failure = store.failedCreates()[0];
      assert.isDefined(failure);
      store.restoreFailedCreate(failure.operationId);
      store.setDraftName('Crossing');
      store.saveDraft();
      const replay = http.expectOne({ method: 'POST', url });
      expect(replay.request.headers.get('Idempotency-Key')).toBe(key);
      if (state === 'deleted') {
        store.deleteZone(existing.id);
        http.expectOne(url + '/8').flush(null, { status: 204, statusText: 'Deleted' });
      }
      replay.flush(existing, created);
      if (state === 'conflicting' || state === 'stale') {
        expect(store.polygons()).toEqual(rows);
        expect(store.failedCreates()).toMatchObject([
          { status: 'unknown', operationId: failure.operationId },
        ]);
      } else {
        expect(store.polygons()).toEqual(state === 'deleted' ? [] : [existing]);
        expect(store.failedCreates()).toEqual([]);
      }
    },
  );

  it.each(['name', 'vertex', 'cleared', 'independent'])(
    'uses a fresh key for a new operation (%s)',
    (change) => {
      http.expectOne(url).flush([]);
      const { post } = save(existing.name);
      post.error(new ProgressEvent('error'));
      const failure = store.failedCreates()[0];
      assert.isDefined(failure);
      if (change !== 'independent') store.restoreFailedCreate(failure.operationId);
      if (change === 'name') store.setDraftName('West');
      if (change === 'vertex') {
        store.undoVertex();
        store.addVertex({ x: 30.000001, y: 0 });
      }
      if (change === 'cleared') store.clearDraft();
      if (store.isDraftEmpty()) draw(existing.name);
      const draft = store.draft();
      store.saveDraft();
      const next = http.expectOne({ method: 'POST', url });
      expect(next.request.headers.get('Idempotency-Key')).not.toBe(
        post.request.headers.get('Idempotency-Key'),
      );
      next.flush({ ...draft, id: 9 }, created);
      expect(store.failedCreates()).toEqual(change === 'independent' ? [failure] : []);
    },
  );

  it('allows recovery but blocks checks and further saves while a write is pending', () => {
    http.expectOne(url).flush([existing]);
    const previous = save('  West  ');
    expect(previous.post.request.body).toEqual({ name: 'West', points });
    previous.post.error(new ProgressEvent('error'));
    const failure = store.failedCreates()[0];
    assert.isDefined(failure);
    const { draft, post } = save('East');
    store.reconcile();
    store.restoreFailedCreate(failure.operationId);
    store.saveDraft();
    http.expectNone(url);
    post.flush({ ...draft, id: 9 }, created);
    expect(store.draft()).toEqual(previous.draft);
    expect(store.failedCreates()).toEqual([]);
    expect(store.polygons()).toEqual([existing, { ...draft, id: 9 }]);
    expect(store.canSave()).toBe(true);
  });

  it('never infers success from matching data or loses edits during a manual check', () => {
    http.expectOne(url).flush([existing]);
    const { draft, post } = save('West');
    post.error(new ProgressEvent('error'));
    store.reconcile();
    store.reconcile();
    const refresh = http.expectOne({ method: 'GET', url });
    const next = draw('East');
    store.saveDraft();
    expect(store.canSave()).toBe(false);
    expect(store.polygons()).toEqual([existing]);
    const latest = [existing, { id: 9, ...draft }];
    refresh.flush(latest);
    expect(store.polygons()).toEqual(latest);
    expect(store.failedCreates()).toMatchObject([{ draft, status: 'unknown' }]);
    expect(store.draft()).toEqual(next);
    expect(store.canSave()).toBe(true);
  });

  it.each([false, true])('merges parallel deletes and a save (reverse: %s)', (reverse) => {
    const other = { ...existing, id: 9 };
    const kept = { ...existing, id: 10 };
    http.expectOne(url).flush([existing, other, kept]);
    save('Unresolved').post.error(new ProgressEvent('error'));
    store.deleteZone(8);
    store.deleteZone(8);
    const { post, draft } = save('New');
    store.deleteZone(9);
    const next = draw('Next');
    const a = http.expectOne({ method: 'DELETE', url: `${url}/8` });
    const b = http.expectOne({ method: 'DELETE', url: `${url}/9` });
    const first = reverse ? b : a;
    const last = reverse ? a : b;
    expect(store.count()).toBe(3);
    first.flush(null, { status: 204, statusText: 'No Content' });
    expect(store.pendingCreate()?.draft).toEqual(draft);
    const saved = { id: 11, ...draft };
    post.flush(saved, created);
    store.reconcile();
    http.expectNone(url);
    expect(store.polygons()).toEqual([reverse ? existing : other, kept, saved]);
    last.flush(null, { status: 204, statusText: 'No Content' });
    expect(store.polygons()).toEqual([kept, saved]);
    expect(store.draft()).toEqual(next);
    expect(store.failedCreates()).toMatchObject([{ draft: { name: 'Unresolved' } }]);
    expect(store.canReconcile()).toBe(true);
  });

  it.each([
    [200, {}],
    [404, { code: 'not_found', message: 'Unknown path' }],
    [404, { code: 'polygon_not_found' }],
    [500, { code: 'polygon_not_found', message: 'Wrong status' }],
  ])('keeps the row after an unexpected %i %j until a manual check succeeds', (status, body) => {
    http.expectOne(url).flush([existing]);
    store.deleteZone(8);
    http.expectOne(`${url}/8`).flush(body, { status, statusText: 'Unexpected' });
    expect(store.polygons()).toEqual([existing]);
    store.reconcile();
    store.deleteZone(8);
    http.expectOne(url).error(new ProgressEvent('error'));
    store.deleteZone(8);
    expect(store.polygons()).toEqual([existing]);
    store.reconcile();
    http.expectOne(url).flush([]);
    expect(store.count()).toBe(0);
    expect(store.hasUnknown()).toBe(false);
  });
});
