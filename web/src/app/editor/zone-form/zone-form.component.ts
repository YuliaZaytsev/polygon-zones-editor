import type { ElementRef, Signal } from '@angular/core';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { SHARED_CONFIG } from '../../config';
import { EditorStore } from '../editor.store';
import { validationMessages } from './validation-messages';

@Component({
  selector: 'app-zone-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './zone-form.component.html',
  styleUrl: './zone-form.component.scss',
})
export class ZoneFormComponent {
  protected readonly store = inject(EditorStore);
  readonly imageReady = input.required<boolean>();
  readonly save = output<void>();

  private readonly config = inject(SHARED_CONFIG);
  private readonly messages = validationMessages(this.config);
  private readonly injector = inject(Injector);
  private readonly cancelButton = viewChild<ElementRef<HTMLButtonElement>>('cancelButton');
  private readonly clearButton = viewChild<ElementRef<HTMLButtonElement>>('clearButton');
  private readonly nameInput = viewChild.required<ElementRef<HTMLInputElement>>('nameInput');

  // The confirmation is valid only for the exact draft the user saw when opening it.
  protected readonly confirming = linkedSignal({
    source: this.store.draft,
    computation: () => false,
  });
  private readonly touched = signal(false);
  private readonly pasteRejected = signal(false);
  // Enter can arrive before Angular renders the last input's enabled submit button.
  protected readonly view = inject(ChangeDetectorRef);
  protected composing = false;
  protected nameActive = false;
  protected readonly nameError = computed(() => {
    if (this.pasteRejected()) return 'Paste a single line of text.';
    const result = this.store.nameValidation();
    if (result.valid || (result.code === 'name_required' && !this.touched())) return '';
    return this.messages[result.code];
  });

  protected readonly hint = computed(() => {
    const error = this.store.geometryError();
    if (error) return this.messages[error];
    if (!this.imageReady()) return '';
    if (this.store.saveStartFailed())
      return 'Couldn’t start the save. Your draft is safe. Try again.';
    if (this.store.vertexCount() === 0) return 'Click the image to add a vertex.';
    const remaining = this.config.minVertices - this.store.vertexCount();
    if (remaining > 0)
      return `Add at least ${remaining} more ${remaining === 1 ? 'vertex' : 'vertices'}.`;
    const limit = this.store.isVertexLimitReached()
      ? `Maximum of ${this.config.maxVertices} vertices reached.`
      : '';
    if (this.store.isDraftValid() && !this.store.canSave()) {
      const message = this.waitingMessage();
      return limit ? `${limit} ${message}` : message;
    }
    if (limit) return limit;
    if (this.nameError()) return '';
    return this.store.canSave() ? 'Ready to save.' : 'Enter a name for this zone.';
  });

  private waitingMessage(): string {
    if (this.store.isSaving()) return 'Wait for the current save to finish.';
    if (this.store.reconciliation() === 'loading') return 'Checking saved zones…';
    if (this.store.reconciliation() === 'error') return 'Retry the check to enable saving.';
    return this.store.collection().status === 'error'
      ? 'Retry loading saved zones to enable saving.'
      : 'Waiting for saved zones to load…';
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (!this.composing && !this.confirming()) this.save.emit();
  }

  protected onBlur(): void {
    if (this.nameActive) this.touched.set(true);
    this.pasteRejected.set(false);
  }

  protected onPaste(event: ClipboardEvent): void {
    if (/[\r\n]/.test(event.clipboardData?.getData('text/plain') ?? '')) {
      event.preventDefault();
      this.nameActive = true;
      this.confirming.set(false);
      this.pasteRejected.set(true);
    }
  }

  protected onInput(name: string): void {
    this.nameActive = true;
    this.pasteRejected.set(false);
    this.confirming.set(false);
    this.store.setDraftName(name);
  }

  protected undo(): void {
    this.store.undoVertex();
    if (!this.store.canUndo()) this.focusName();
  }

  protected confirmClear(): void {
    this.confirming.set(true);
    this.focusAfterRender(this.cancelButton);
  }

  protected cancel(): void {
    if (!this.confirming()) return;
    this.confirming.set(false);
    this.focusAfterRender(this.clearButton);
  }

  protected discard(): void {
    if (!this.confirming()) return;
    this.store.clearDraft();
    this.resetInteraction();
  }

  resetInteraction(): void {
    this.confirming.set(false);
    this.touched.set(false);
    this.pasteRejected.set(false);
    this.focusName();
  }

  focusName(): void {
    this.nameInput().nativeElement.focus();
    // Programmatic focus alone must not mark the name as touched.
    this.nameActive = false;
  }

  private focusAfterRender(button: Signal<ElementRef<HTMLButtonElement> | undefined>): void {
    afterNextRender(
      () => {
        const target = button()?.nativeElement;
        if (target && !target.disabled) target.focus();
      },
      { injector: this.injector },
    );
  }
}
