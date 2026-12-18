import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  inject,
  Injector,
  input,
  model,
  output,
} from '@angular/core';
import type { DeleteState } from '../editor.store';
import type { Polygon } from '../models/polygon';
import { polygonColor } from '../polygon-color';

@Component({
  selector: 'app-zone-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './zone-list.component.html',
  styleUrl: './zone-list.component.scss',
})
export class ZoneListComponent {
  readonly polygons = input.required<readonly Polygon[]>();
  readonly highlightedId = input<number | null>(null);
  readonly canDelete = input(false);
  readonly imageReady = input(false);
  readonly deletions = input<ReadonlyMap<number, DeleteState>>(new Map());
  readonly confirmingId = model<number | null>(null);
  readonly deleteZone = output<number>();
  readonly highlightChange = output<number | null>();

  private readonly injector = inject(Injector);
  protected readonly color = polygonColor;
  private hoveredId: number | null = null;
  focusedId: number | null = null;

  protected prompt(row: HTMLElement, id: number | null): void {
    this.confirmingId.set(id);
    // Keep Cancel under the original click even if another prompt collapses above it.
    afterNextRender(() => row.querySelector<HTMLButtonElement>('button:last-of-type')?.focus(), {
      injector: this.injector,
    });
  }

  protected confirm(row: HTMLElement, id: number): void {
    if (!this.canDelete() || this.confirmingId() !== id) return;
    this.confirmingId.set(null);
    row.focus({ preventScroll: true });
    this.deleteZone.emit(id);
  }

  protected preventTouchFocus(event: PointerEvent): void {
    if (event.pointerType === 'touch') event.preventDefault();
  }

  protected hover(event: PointerEvent, id: number | null): void {
    if (event.pointerType === 'touch') return;
    this.hoveredId = id;
    // Tab can scroll rows under a stationary pointer. Wait for actual movement
    // before letting hover take over from a focused row.
    if (event.type === 'pointerenter' && this.focusedId !== null) return;
    if (event.type === 'pointermove' && id === this.highlightedId()) return;
    this.highlightChange.emit(id ?? this.focusedId);
  }

  protected focusRow(id: number | null): void {
    this.focusedId = id;
    this.highlightChange.emit(id ?? this.hoveredId);
  }
}
