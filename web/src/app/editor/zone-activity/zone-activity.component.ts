import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { SHARED_CONFIG } from '../../config';
import { EditorStore } from '../editor.store';
import type { FailedCreate } from '../editor.store';
import { validationMessages } from '../zone-form/validation-messages';

type Confirmation = { readonly operationId: number; readonly action: 'restore' | 'discard' };

@Component({
  selector: 'app-zone-activity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './zone-activity.component.html',
  styleUrl: './zone-activity.component.scss',
})
export class ZoneActivityComponent {
  readonly savedName = input.required<string | null>();
  readonly restore = output<number>();
  readonly focusSavedHeading = output<void>();

  protected readonly store = inject(EditorStore);
  private readonly injector = inject(Injector);
  protected readonly messages = {
    ...validationMessages(inject(SHARED_CONFIG)),
    self_intersection: 'Polygon edges cross.',
    overlapping_edges: 'Polygon edges overlap.',
    idempotency_conflict: 'The save key was already used for another zone.',
    invalid_json: 'The server could not read this zone.',
  };
  // A new edit invalidates the open prompt, even if the user then clears the draft.
  protected readonly confirmation = linkedSignal({
    source: this.store.draft,
    computation: (): Confirmation | null => null,
  });

  protected checkZones(heading: HTMLElement): void {
    if (!this.store.canReconcile()) return;
    // With no cards the recovery heading disappears after a successful retry.
    if (this.store.failedCreates().length) heading.focus();
    else this.focusSavedHeading.emit();
    this.store.reconcile();
  }

  protected ask(failure: FailedCreate, action: Confirmation['action'], card: HTMLElement): void {
    if (action === 'restore' && failure.status === 'rejected') {
      this.restore.emit(failure.operationId);
      return;
    }
    this.confirmation.set({ operationId: failure.operationId, action });
    this.focusAction(card, 'cancel');
  }

  protected cancel(card: HTMLElement): void {
    const prompt = this.confirmation();
    if (!prompt) return;
    this.confirmation.set(null);
    this.focusAction(card, prompt.action);
  }

  protected confirm(operationId: number): void {
    const prompt = this.confirmation();
    if (!prompt || prompt.operationId !== operationId) return;
    this.confirmation.set(null);
    if (prompt.action === 'restore') {
      if (this.store.isDraftEmpty()) this.restore.emit(operationId);
    } else {
      this.store.discardFailedCreate(operationId);
      this.focusSavedHeading.emit();
    }
  }

  private focusAction(card: HTMLElement, action: string): void {
    afterNextRender(
      () => card.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)?.focus(),
      {
        injector: this.injector,
      },
    );
  }
}
