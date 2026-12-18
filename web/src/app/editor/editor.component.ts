import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SHARED_CONFIG } from '../config';
import type { LoadErrorReason } from './editor.store';
import { EditorStore } from './editor.store';
import { ZoneActivityComponent } from './zone-activity/zone-activity.component';
import { ZoneCanvasComponent } from './zone-canvas/zone-canvas.component';
import { ZoneFormComponent } from './zone-form/zone-form.component';
import { ZoneListComponent } from './zone-list/zone-list.component';

@Component({
  selector: 'app-editor',
  imports: [ZoneCanvasComponent, ZoneFormComponent, ZoneListComponent, ZoneActivityComponent],
  providers: [EditorStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './editor.component.html',
  styleUrl: './editor.component.scss',
})
export class EditorComponent {
  protected readonly store = inject(EditorStore);
  protected readonly highlightedId = signal<number | null>(null);
  protected readonly confirmingId = linkedSignal({
    source: this.store.writesEnabled,
    computation: (): number | null => null,
  });
  protected readonly savedName = signal<string | null>(null);
  private readonly drawing = viewChild.required(ZoneCanvasComponent);
  protected readonly form = viewChild.required(ZoneFormComponent);
  private readonly list = viewChild(ZoneListComponent);
  private readonly savedHeading = viewChild.required<ElementRef<HTMLElement>>('savedHeading');
  private dismissal?: number;
  private readonly config = inject(SHARED_CONFIG);
  protected readonly imageRatio = `${this.config.imageWidth} / ${this.config.imageHeight}`;
  protected readonly loadErrors: Record<LoadErrorReason, string> = {
    timeout: 'Loading zones took too long.',
    network: 'Unable to connect to the server.',
    http: 'Unable to load zones.',
    invalid: 'The server returned invalid zone data.',
    unexpected: 'Something went wrong while loading zones.',
  };

  constructor() {
    effect((onCleanup) => {
      if (!this.store.hasUnsavedWork()) return;
      const warn = (event: BeforeUnloadEvent) => {
        // Reload can follow a discard before Angular runs the effect cleanup.
        if (this.store.hasUnsavedWork()) event.preventDefault();
      };
      window.addEventListener('beforeunload', warn);
      onCleanup(() => window.removeEventListener('beforeunload', warn));
    });

    // This component effect reads the focused ID before Angular removes the row.
    effect(() => {
      const zones = this.store.polygons();
      const id = this.list()?.focusedId;
      if (id != null && !zones.some((zone) => zone.id === id)) {
        this.savedHeading().nativeElement.focus();
      }
    });
    this.store.createSucceeded.pipe(takeUntilDestroyed()).subscribe((name) => {
      window.clearTimeout(this.dismissal);
      this.savedName.set(name);
      this.dismissal = window.setTimeout(() => this.savedName.set(null), 3000);
    });
    inject(DestroyRef).onDestroy(() => window.clearTimeout(this.dismissal));
  }

  protected save(): void {
    if (!this.drawing().imageReady() || !this.store.canSave()) return;
    window.clearTimeout(this.dismissal);
    this.savedName.set(null);
    this.store.saveDraft();
    if (!this.store.saveStartFailed()) this.form().resetInteraction();
  }

  protected restore(operationId: number): void {
    if (!this.store.isDraftEmpty()) return;
    this.store.restoreFailedCreate(operationId);
    if (!this.store.isDraftEmpty()) this.form().resetInteraction();
  }

  protected onWorkspaceKey(event: KeyboardEvent, workspace: HTMLElement): void {
    const target = event.target;
    if (
      !(target instanceof HTMLElement) ||
      !(
        target === event.currentTarget ||
        target === workspace ||
        target instanceof HTMLCanvasElement ||
        target instanceof HTMLButtonElement
      ) ||
      target.isContentEditable ||
      event.defaultPrevented ||
      event.isComposing ||
      event.key.toLowerCase() !== 'z' ||
      event.ctrlKey === event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      !this.store.canUndo()
    )
      return;
    event.preventDefault();
    // Undo can remove the focused confirmation button or disable the last action.
    if (target instanceof HTMLButtonElement && event.currentTarget instanceof HTMLElement)
      event.currentTarget.focus({ preventScroll: true });
    this.store.undoVertex();
  }
}
