import { HttpErrorResponse } from '@angular/common/http';
import {
  computed,
  DestroyRef,
  ErrorHandler,
  inject,
  Injectable,
  linkedSignal,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Observable } from 'rxjs';
import { defer, Subject } from 'rxjs';
import { SHARED_CONFIG } from '../config';
import type { CreateResult } from './data-access/create-result';
import { samePayload } from './data-access/create-result';
import { PolygonApiService, saveKey } from './data-access/polygon-api.service';
import { PolygonResponseError } from './data-access/polygon-response';
import type { Point, Polygon, PolygonDraft } from './models/polygon';
import { validateName } from './validation/validate-name';
import { validateGeometry } from './validation/validate-polygon';

export type LoadErrorReason = 'timeout' | 'network' | 'http' | 'invalid' | 'unexpected';
export type DeleteState = 'pending' | 'rejected' | 'unknown';
export type ReconciliationState = 'idle' | 'loading' | 'error';

export interface PendingCreate {
  readonly operationId: number;
  readonly draft: PolygonDraft;
  readonly payload: PolygonDraft;
  readonly key: string;
  readonly previousMaxId: number;
}

export type FailedCreate = PendingCreate &
  Extract<CreateResult, { status: 'rejected' | 'unknown' }>;

type CollectionState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly polygons: readonly Polygon[] }
  | { readonly status: 'error'; readonly reason: LoadErrorReason };

function classifyLoadError(error: unknown): LoadErrorReason {
  if (error instanceof PolygonResponseError) return 'invalid';
  if (!(error instanceof HttpErrorResponse)) return 'unexpected';

  if (error.status === 0) {
    const cause: unknown = error.error;
    return cause instanceof DOMException && cause.name === 'TimeoutError' ? 'timeout' : 'network';
  }
  // HttpClient also reports JSON parse failures as errors with the original 2xx status.
  return error.status >= 200 && error.status < 300 ? 'invalid' : 'http';
}

@Injectable()
export class EditorStore {
  private readonly api = inject(PolygonApiService);
  private readonly config = inject(SHARED_CONFIG);
  private readonly destroyRef = inject(DestroyRef);
  private readonly errorHandler = inject(ErrorHandler);
  private readonly state = signal<CollectionState>({ status: 'loading' });
  private readonly draftState = signal<PolygonDraft>({ name: '', points: [] });
  private readonly pendingState = signal<PendingCreate | null>(null);
  private readonly failedState = signal<readonly FailedCreate[]>([]);
  private readonly deleteState = signal<ReadonlyMap<number, DeleteState>>(new Map());
  readonly deletions = this.deleteState.asReadonly();
  private readonly reconciliationState = signal<ReconciliationState>('idle');
  private readonly created = new Subject<string>();
  readonly createSucceeded = this.created.asObservable();
  private restored?: PendingCreate;
  private nextOperationId = 1;

  readonly collection = this.state.asReadonly();
  readonly reconciliation = this.reconciliationState.asReadonly();
  readonly polygons = computed<readonly Polygon[]>(() => {
    const state = this.collection();
    return state.status === 'ready' ? state.polygons : [];
  });
  readonly count = computed(() => this.polygons().length);

  readonly draft = this.draftState.asReadonly();
  readonly saveStartFailed = linkedSignal({ source: this.draft, computation: () => false });
  readonly draftName = computed(() => this.draft().name);
  readonly draftPoints = computed(() => this.draft().points);
  readonly vertexCount = computed(() => this.draftPoints().length);
  readonly isDraftEmpty = computed(() => this.draftName() === '' && this.vertexCount() === 0);
  readonly canUndo = computed(() => this.vertexCount() > 0);
  readonly isVertexLimitReached = computed(() => this.vertexCount() >= this.config.maxVertices);

  readonly nameValidation = computed(() => validateName(this.draftName(), this.config));
  readonly geometryValidation = computed(() => validateGeometry(this.draftPoints(), this.config));
  readonly geometryError = computed(() => {
    const result = this.geometryValidation();
    return result.valid || result.code === 'too_few_vertices' ? null : result.code;
  });
  readonly isDraftValid = computed(
    () => this.nameValidation().valid && this.geometryValidation().valid,
  );
  readonly pendingCreate = this.pendingState.asReadonly();
  readonly failedCreates = this.failedState.asReadonly();
  readonly isSaving = computed(() => this.pendingCreate() !== null);
  readonly hasUnsavedWork = computed(
    () =>
      !this.isDraftEmpty() ||
      this.isSaving() ||
      this.failedCreates().length > 0 ||
      this.deletions().size > 0,
  );
  readonly writesEnabled = computed(
    () => this.collection().status === 'ready' && this.reconciliation() === 'idle',
  );
  readonly canSave = computed(
    () => this.writesEnabled() && !this.isSaving() && this.isDraftValid(),
  );
  readonly hasUnknownDelete = computed(() => [...this.deletions().values()].includes('unknown'));
  readonly hasUnknown = computed(
    () =>
      this.failedCreates().some((failure) => failure.status === 'unknown') ||
      this.hasUnknownDelete(),
  );
  readonly canReconcile = computed(() => {
    const status = this.reconciliation();
    return (
      this.collection().status === 'ready' &&
      !this.isSaving() &&
      ![...this.deletions().values()].includes('pending') &&
      status !== 'loading' &&
      (status === 'error' || this.hasUnknown())
    );
  });

  constructor() {
    this.load();
  }

  retry(): void {
    if (this.collection().status !== 'error') return;
    this.state.set({ status: 'loading' });
    this.load();
  }

  setDraftName(name: string): void {
    const draft = this.draft();
    if (draft.name === name) return;
    this.draftState.set({ ...draft, name });
    if (this.isDraftEmpty()) this.restored = undefined;
  }

  addVertex({ x, y }: Point): void {
    if (
      this.isVertexLimitReached() ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < 0 ||
      y < 0 ||
      x > this.config.imageWidth ||
      y > this.config.imageHeight
    ) {
      return;
    }

    const draft = this.draft();
    const last = draft.points.at(-1);
    if (last?.x === x && last.y === y) return;
    this.draftState.set({ ...draft, points: [...draft.points, { x, y }] });
  }

  undoVertex(): void {
    if (!this.canUndo()) return;
    const draft = this.draft();
    this.draftState.set({ ...draft, points: draft.points.slice(0, -1) });
    if (this.isDraftEmpty()) this.restored = undefined;
  }

  clearDraft(): void {
    if (this.isDraftEmpty()) return;
    this.restored = undefined;
    this.draftState.set({ name: '', points: [] });
  }

  saveDraft(): void {
    const name = this.nameValidation();
    if (!this.canSave() || !name.valid) return;

    const draft = this.draft();
    const payload = { name: name.value, points: draft.points };
    const replay =
      this.restored && samePayload(this.restored.payload, payload) ? this.restored : undefined;
    const atStart = this.polygons();
    // HttpClient sends only on subscription. A key generation failure is still local.
    let key: string;
    let request: Observable<CreateResult>;
    try {
      key = replay?.key ?? saveKey();
      request = this.api.create(payload, key);
    } catch {
      this.saveStartFailed.set(true);
      return;
    }
    const pending = {
      operationId: replay?.operationId ?? this.nextOperationId++,
      draft,
      payload,
      key,
      // AUTOINCREMENT rules out every ID already issued before the original save.
      previousMaxId: replay?.previousMaxId ?? atStart.reduce((max, p) => Math.max(max, p.id), 0),
    };
    this.pendingState.set(pending);
    this.clearDraft();

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => this.finishCreate(pending, result, atStart),
      error: (error: unknown) => {
        this.finishCreate(pending, { status: 'unknown' }, atStart);
        this.errorHandler.handleError(error);
      },
    });
  }

  deleteZone(id: number): void {
    if (
      !this.writesEnabled() ||
      this.deletions().get(id) === 'pending' ||
      !this.polygons().some((polygon) => polygon.id === id)
    )
      return;

    this.deleteState.update((states) => new Map(states).set(id, 'pending'));
    this.api
      .delete(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          const states = new Map(this.deletions());
          if (result === 'success') {
            states.delete(id);
            this.state.set({
              status: 'ready',
              polygons: this.polygons().filter((p) => p.id !== id),
            });
          } else states.set(id, result);
          this.deleteState.set(states);
        },
        error: (error: unknown) => {
          this.deleteState.update((states) => new Map(states).set(id, 'unknown'));
          this.errorHandler.handleError(error);
        },
      });
  }

  restoreFailedCreate(operationId: number): void {
    if (!this.isDraftEmpty()) return;
    const failure = this.removeFailedCreate(operationId);
    if (!failure) return;
    this.restored = failure.status === 'unknown' ? failure : undefined;
    this.draftState.set(failure.draft);
  }

  discardFailedCreate(operationId: number): void {
    this.removeFailedCreate(operationId);
  }

  reconcile(): void {
    if (!this.canReconcile()) return;
    this.reconciliationState.set('loading');
    this.load();
  }

  private removeFailedCreate(operationId: number): FailedCreate | undefined {
    const failures = this.failedCreates();
    const match = failures.find((failure) => failure.operationId === operationId);
    if (match) this.failedState.set(failures.filter((failure) => failure !== match));
    return match;
  }

  private finishCreate(
    pending: PendingCreate,
    result: CreateResult,
    atStart: readonly Polygon[],
  ): void {
    this.pendingState.set(null);
    if (result.status !== 'success') {
      this.failedState.update((failed) => [...failed, { ...pending, ...result }]);
      return;
    }

    const { polygon } = result;
    const existing = atStart.find((p) => p.id === polygon.id);
    if (
      polygon.id <= pending.previousMaxId ||
      (existing && !samePayload(existing, pending.payload))
    ) {
      this.failedState.update((failed) => [...failed, { ...pending, status: 'unknown' }]);
      return;
    }
    // A reconciled replay needs no insertion, even if a concurrent delete has since won.
    if (!existing) {
      const polygons = [...this.polygons(), polygon].sort((a, b) => a.id - b.id);
      this.state.set({ status: 'ready', polygons });
    }
    this.created.next(polygon.name);
  }

  private load(): void {
    defer(() => this.api.getAll())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (polygons) => {
          this.state.set({ status: 'ready', polygons });
          this.deleteState.set(new Map());
          this.reconciliationState.set('idle');
        },
        error: (error: unknown) => {
          const reason = classifyLoadError(error);
          // A failed refresh leaves the last confirmed collection visible.
          if (this.reconciliation() === 'loading') this.reconciliationState.set('error');
          else this.state.set({ status: 'error', reason });
          if (reason === 'unexpected') this.errorHandler.handleError(error);
        },
      });
  }
}
