import { HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { TestBed } from '@angular/core/testing';
import { throwError } from 'rxjs';
import { appConfig } from '../app.config';
import { SHARED_CONFIG, sharedConfig } from '../config';
import { PolygonApiService } from './data-access/polygon-api.service';
import { EditorComponent } from './editor.component';
import { EditorStore } from './editor.store';
const images: TestImage[] = [];

class TestImage {
  naturalWidth = sharedConfig.imageWidth;
  naturalHeight = sharedConfig.imageHeight;
  onload: (() => void) | null = null;
  decode = vi.fn().mockResolvedValue(undefined);
  onerror: (() => void) | null = null;
  removeAttribute = vi.fn();

  set src(_url: string) {
    images.push(this);
  }
}

function polygon(id: number, name: string) {
  return {
    id,
    name,
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ],
  };
}

describe('EditorComponent', () => {
  let fixture: ComponentFixture<EditorComponent>;
  let resize: () => void;
  let resolution: EventTarget;

  beforeEach(() => {
    vi.stubGlobal('Image', TestImage);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resize = callback;
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    vi.stubGlobal('matchMedia', () => {
      resolution = new EventTarget();
      return resolution;
    });
    TestBed.configureTestingModule({
      imports: [EditorComponent],
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
    images.length = 0;
    TestBed.inject(HttpTestingController).verify();
  });

  function renderEditor(): HTMLElement {
    fixture = TestBed.createComponent(EditorComponent);
    fixture.detectChanges();
    const host: unknown = fixture.nativeElement;
    assert.instanceOf(host, HTMLElement);
    return host;
  }

  function request() {
    return TestBed.inject(HttpTestingController).expectOne({ method: 'GET', url: '/api/polygons' });
  }

  function warnsBeforeUnload() {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }

  describe('drawing', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    async function readyCanvas(host: HTMLElement, unavailable = false) {
      const canvas = host.querySelector('canvas');
      assert.instanceOf(canvas, HTMLCanvasElement);
      const context = {
        resetTransform: vi.fn(),
        setTransform: vi.fn(),
        clearRect: vi.fn(),
        drawImage: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        setLineDash: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        closePath: vi.fn(),
        arc: vi.fn(),

        fill: vi.fn(),
        stroke: vi.fn(),
      };
      const getContext = vi.fn<() => typeof context | null>().mockReturnValue(context);
      Object.defineProperty(canvas, 'getContext', { value: getContext });
      canvas.getBoundingClientRect = () => new DOMRect(20, 10, 768, 432);
      if (unavailable) getContext.mockReturnValueOnce(null);
      images.at(-1)?.onload?.();
      await vi.advanceTimersByTimeAsync(20);
      fixture.detectChanges();
      const store = fixture.debugElement.injector.get(EditorStore);
      const click = (clientX: number, clientY: number) => {
        canvas.dispatchEvent(new MouseEvent('click', { clientX, clientY }));
        fixture.detectChanges();
      };
      const input = host.querySelector('input');
      assert.instanceOf(input, HTMLInputElement);
      const typeName = (name: string) => {
        input.value = name;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();
      };
      const activate = (label: string) => {
        const form = host.querySelector('app-zone-form');
        assert.isNotNull(form);
        button(form, label).click();
        fixture.detectChanges();
      };
      return { canvas, store, context, click, input, typeName, activate };
    }

    function button(root: Element, label: string) {
      const match = Array.from(root.querySelectorAll('button')).find(
        (b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label,
      );
      assert.instanceOf(match, HTMLButtonElement);
      return match;
    }

    async function savingEditor() {
      const host = renderEditor();
      const editor = await readyCanvas(host);
      request().flush([polygon(1, 'Existing')]);
      const save = button(host, 'Save zone');
      const draw = (name: string) => {
        editor.click(101.25, 100);
        editor.click(240, 100);
        editor.click(100, 240);
        editor.typeName(name);
      };
      const submit = (name: string) => {
        draw(name);
        const draft = editor.store.draft();
        save.click();
        save.click();
        fixture.detectChanges();
        const post = TestBed.inject(HttpTestingController).expectOne({
          method: 'POST',
          url: '/api/polygons',
        });
        return { post, draft };
      };
      const choose = (label: string, root: Element = host) => {
        button(root, label).click();
        fixture.detectChanges();
      };
      return { ...editor, host, save, draw, submit, choose };
    }

    it('uses the name form for Enter and blocks invalid, composing and pending submissions', async () => {
      const { input, draw, save } = await savingEditor();
      const form = input.form;
      assert.isNotNull(form);
      expect(save.type).toBe('submit');
      form.requestSubmit();
      draw('');
      input.value = 'West';
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      expect(save.disabled).toBe(false);
      input.dispatchEvent(new CompositionEvent('compositionstart'));
      form.requestSubmit();
      const http = TestBed.inject(HttpTestingController);
      http.expectNone('/api/polygons');
      input.dispatchEvent(new CompositionEvent('compositionend'));
      form.requestSubmit();
      draw('Next');
      form.requestSubmit();
      expect(http.expectOne('/api/polygons').request.body).toMatchObject({ name: 'West' });
      expect(input.value).toBe('Next');
    });

    it('requires a rendered image to save and sends nothing on delete cancellation', async () => {
      const host = renderEditor();
      const store = fixture.debugElement.injector.get(EditorStore);
      request().flush([polygon(1, 'Lane')]);
      store.setDraftName('West');
      for (const point of polygon(1, 'West').points) store.addVertex(point);
      fixture.detectChanges();
      const save = button(host, 'Save zone');
      expect(store.canSave()).toBe(true);
      expect(save.disabled).toBe(true);
      const row = host.querySelector('li');
      assert.isNotNull(row);
      expect(button(row, 'Delete Lane, zone 1').disabled).toBe(false);
      await readyCanvas(host);
      expect(save.disabled).toBe(false);
      button(row, 'Delete Lane, zone 1').click();
      fixture.detectChanges();
      expect(row.textContent).toContain('Delete zone?');
      expect(document.activeElement).toBe(button(row, 'Cancel'));
      expect(row.classList.contains('highlighted')).toBe(true);
      button(row, 'Cancel').click();
      fixture.detectChanges();
      expect(document.activeElement).toBe(button(row, 'Delete Lane, zone 1'));
    });

    it('confirms duplicate names by ID and deletes the selected zone when the image fails', () => {
      const host = renderEditor();
      request().flush([polygon(1, 'Lane'), polygon(42, 'Lane')]);
      images[0]?.onerror?.();
      fixture.detectChanges();
      button(host, 'Delete Lane, zone 42').click();
      fixture.detectChanges();
      expect(host.textContent).toContain('Delete zone #42?');
      button(host, 'Delete').click();
      TestBed.inject(HttpTestingController)
        .expectOne({ method: 'DELETE', url: '/api/polygons/42' })
        .flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      expect(host.querySelectorAll('li')).toHaveLength(1);
      expect(button(host, 'Delete Lane, zone 1').disabled).toBe(false);
    });

    it.each(['delete', 'check'])('refocuses after a %s removes the focused row', async (action) => {
      const { host, choose } = await savingEditor();
      fixture.detectChanges();
      choose('Delete Existing, zone 1');
      choose('Delete');
      expect(document.activeElement).toBe(host.querySelector('li'));
      expect(warnsBeforeUnload()).toBe(true);
      const deletion = TestBed.inject(HttpTestingController).expectOne('/api/polygons/1');
      if (action === 'delete') deletion.flush(null, { status: 204, statusText: 'No Content' });
      else {
        deletion.error(new ProgressEvent('error'));
        fixture.detectChanges();
        expect(warnsBeforeUnload()).toBe(true);
        choose('Check saved zones');
        expect(button(host, 'Retry').disabled).toBe(true);
        host.querySelector('li')?.focus();
        request().flush([polygon(2, 'Another')]);
      }
      fixture.detectChanges();
      expect(document.activeElement).toBe(host.querySelector('#zones-heading'));
      expect(warnsBeforeUnload()).toBe(false);
    });

    it.each(['rejected', 'unknown'])(
      'keeps a %s delete retryable without disturbing edits',
      async (outcome) => {
        const { host, draw, choose, store, input } = await savingEditor();
        draw('Next');
        const next = store.draft();
        const http = TestBed.inject(HttpTestingController);
        const row = host.querySelector('li');
        assert.isNotNull(row);
        choose('Delete Existing, zone 1', row);
        const confirm = button(host, 'Delete');
        confirm.click();
        confirm.click();
        fixture.detectChanges();
        const remove = { method: 'DELETE', url: '/api/polygons/1' };
        const request = http.expectOne(remove);
        expect(row.textContent).toContain('Deleting');
        expect(store.count()).toBe(1);
        input.focus();
        if (outcome === 'unknown') request.error(new ProgressEvent('error'));
        else
          request.flush(
            { code: 'invalid_request', message: 'Invalid' },
            { status: 422, statusText: 'Rejected' },
          );
        fixture.detectChanges();
        expect(document.activeElement).toBe(input);
        expect(row.textContent).toContain(outcome);
        expect(host.textContent?.includes('Check saved zones')).toBe(outcome === 'unknown');
        choose('Retry');
        choose('Delete');
        input.focus();
        http
          .expectOne(remove)
          .flush(
            { code: 'polygon_not_found', message: 'Gone' },
            { status: 404, statusText: 'Missing' },
          );
        fixture.detectChanges();
        expect(host.textContent).toContain('No saved zones yet');
        expect(document.activeElement).toBe(input);
        expect(store.draft()).toEqual(next);
      },
    );

    it('explains an uncertain deletion and why checking must wait for a save', async () => {
      const { host, submit, choose } = await savingEditor();
      const { post, draft } = submit('West');
      choose('Delete Existing, zone 1');
      choose('Delete');
      TestBed.inject(HttpTestingController)
        .expectOne('/api/polygons/1')
        .error(new ProgressEvent('error'));
      fixture.detectChanges();
      const panel = host.querySelector('app-zone-activity');
      assert.isNotNull(panel);
      expect(host.textContent).toMatch(/Saved zones.*Existing.*Saving West/s);
      expect(panel.textContent).toContain('couldn’t confirm a deletion');
      expect(panel.textContent).toContain('Wait for pending saves and deletions');
      expect(button(panel, 'Check saved zones').disabled).toBe(true);

      post.flush({ ...draft, id: 2 }, { status: 201, statusText: 'Created' });
      fixture.detectChanges();
      expect(panel.textContent).not.toContain('Wait for pending');
      expect(button(panel, 'Check saved zones').disabled).toBe(false);
    });

    it('keeps the draft local when secure randomness fails and allows a manual retry', async () => {
      const { host, draw, input, store, activate } = await savingEditor();
      draw('  West  ');
      const draft = store.draft();
      const http = TestBed.inject(HttpTestingController);
      vi.stubGlobal('crypto', {
        getRandomValues: () => {
          throw new Error('Unavailable');
        },
      });
      activate('Save zone');
      http.expectNone('/api/polygons');
      expect(store.draft()).toEqual(draft);
      expect(input.value).toBe(draft.name);
      expect(store.pendingCreate()).toBeNull();
      expect(store.failedCreates()).toEqual([]);
      expect(host.textContent).toContain('Couldn’t start the save');

      vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(0xff) });
      activate('Save zone');
      const post = http.expectOne({ method: 'POST', url: '/api/polygons' });
      expect(post.request.headers.get('Idempotency-Key')).toBe(
        'ffffffff-ffff-4fff-bfff-ffffffffffff',
      );
      expect(post.request.body).toEqual({ name: 'West', points: draft.points });
      expect(host.textContent).not.toContain('Couldn’t start the save');
      post.flush(
        { id: 2, name: 'West', points: draft.points },
        { status: 201, statusText: 'Created' },
      );
      expect(store.count()).toBe(2);
    });

    it.each(['success', 'rejection', 'network'])(
      'keeps editing independent through late %s',
      async (outcome) => {
        const { host, submit, draw, save, input, store, context, typeName, click, activate } =
          await savingEditor();
        const { post, draft } = submit('West');
        expect(host.textContent).toContain('Saving West');
        expect(host.querySelectorAll('li')).toHaveLength(1);
        expect(input.value).toBe('');
        expect(host.textContent).not.toContain('Enter a zone name.');
        draw('East');
        expect(save.disabled).toBe(true);
        expect(host.textContent).toContain('Wait for the current save');
        click(240, 100);
        expect(host.textContent).toContain('Two vertices are in the same position.');
        activate('Undo');
        await vi.advanceTimersByTimeAsync(25);
        context.drawImage.mockClear();
        typeName('  East  ');
        input.focus();
        input.setSelectionRange(2, 5);
        const next = store.draft();
        await vi.advanceTimersByTimeAsync(25);
        expect(context.drawImage).not.toHaveBeenCalled();
        if (outcome === 'success')
          post.flush({ ...draft, id: 2 }, { status: 201, statusText: 'Created' });
        else if (outcome === 'network') post.error(new ProgressEvent('error'));
        else
          post.flush(
            { code: 'self_intersection', message: 'private' },
            { status: 422, statusText: 'Rejected' },
          );
        fixture.detectChanges();
        expect(store.draft()).toEqual(next);
        expect(document.activeElement).toBe(input);
        expect([input.value, input.selectionStart, input.selectionEnd]).toEqual(['  East  ', 2, 5]);
        expect(images).toHaveLength(1);
        expect(save.disabled).toBe(false);
        if (outcome === 'success') {
          expect(host.textContent).toContain('West saved');
          vi.advanceTimersByTime(3000);
          fixture.detectChanges();
          expect(host.textContent).not.toContain('West saved');
        }
        expect(host.querySelector('output')?.textContent).toBe(outcome === 'success' ? '2' : '1');
        expect(host.textContent).not.toContain('private');
        if (outcome !== 'success') expect(button(host, 'Restore').disabled).toBe(true);
      },
    );

    it('warns for pending and unresolved saves until success or explicit discard', async () => {
      const { submit, choose } = await savingEditor();
      const { post, draft } = submit('West');
      expect(warnsBeforeUnload()).toBe(true);
      post.flush({ ...draft, id: 2 }, { status: 201, statusText: 'Created' });
      fixture.detectChanges();
      expect(warnsBeforeUnload()).toBe(false);

      submit('East').post.error(new ProgressEvent('error'));
      fixture.detectChanges();
      expect(warnsBeforeUnload()).toBe(true);
      choose('Check saved zones');
      choose('Discard');
      choose('Discard');
      expect(warnsBeforeUnload()).toBe(false);
      request().flush([]);
    });

    it('keeps confirmations local to the selected snapshot and protects whitespace edits', async () => {
      const { host, submit, choose, typeName, input, store } = await savingEditor();
      const rejected = submit('  West  ');
      rejected.post.flush(
        { code: 'self_intersection', message: 'private' },
        { status: 422, statusText: 'Rejected' },
      );
      submit('East').post.error(new ProgressEvent('error'));
      fixture.detectChanges();
      const [west, east] = host.querySelectorAll('article');
      assert.isDefined(west);
      assert.isDefined(east);
      expect(west.textContent).toContain('Polygon edges cross');
      expect(east.textContent).toContain('Save status unknown');
      expect(east.textContent).toContain('Check saved zones first.');
      choose('Restore', east);
      expect(east.textContent).toContain('may create a duplicate');
      const confirm = button(east, 'Restore anyway');
      typeName(' ');
      confirm.click();
      expect(input.value).toBe(' ');
      expect(button(west, 'Restore').disabled).toBe(true);
      expect(button(east, 'Restore').disabled).toBe(true);
      typeName('');
      choose('Discard', east);
      key(button(east, 'Cancel'), { key: 'Escape' });
      expect(document.activeElement).toBe(button(east, 'Discard'));
      choose('Discard', east);
      choose('Discard', east);
      expect(document.activeElement).toBe(host.querySelector('#zones-heading'));
      expect(host.querySelectorAll('article')).toHaveLength(1);
      expect(warnsBeforeUnload()).toBe(true);
      choose('Restore', west);
      expect(document.activeElement).toBe(input);
      expect(store.draft()).toEqual(rejected.draft);
      expect(host.querySelector('article')).toBeNull();
    });

    it('keeps Retry available after restoring the last unknown and unlocks the next save', async () => {
      const { host, submit, choose, save, store } = await savingEditor();
      const { post, draft } = submit('East');
      post.error(new ProgressEvent('error'));
      fixture.detectChanges();
      const check = button(host, 'Check saved zones');
      check.click();
      check.click();
      fixture.detectChanges();
      expect(host.textContent).toContain('Checking saved zones');
      expect(host.textContent).toContain('Existing');
      request().flush({}, { status: 503, statusText: 'Unavailable' });
      fixture.detectChanges();
      choose('Restore');
      choose('Cancel');
      choose('Restore');
      choose('Restore anyway');
      expect(store.draft()).toEqual(draft);
      expect(host.querySelector('article')).toBeNull();
      expect(host.textContent).toContain('Your draft is safe');
      expect(save.disabled).toBe(true);
      choose('Retry check');
      expect(save.disabled).toBe(true);
      request().flush([polygon(2, 'Refreshed')]);
      fixture.detectChanges();
      expect(host.textContent).toContain('Refreshed');
      expect(document.activeElement).toBe(host.querySelector('#zones-heading'));
      expect(save.disabled).toBe(false);
      host.querySelector('li')?.focus();
      fixture.detectChanges();
      expect(host.querySelector('li.highlighted')?.textContent).toContain('Refreshed');
    });

    function key(target: Element, init: KeyboardEventInit) {
      const event = new KeyboardEvent('keydown', {
        key: 'z',
        bubbles: true,
        cancelable: true,
        ...init,
      });
      target.dispatchEvent(event);
      fixture.detectChanges();
      return event.defaultPrevented;
    }

    it('undoes in the workspace only, even as the focused confirmation disappears', async () => {
      const host = renderEditor();
      const { canvas, input, typeName, click, activate } = await readyCanvas(host);
      request().flush([polygon(1, 'East')]);
      typeName('West');
      click(116, 118);
      click(212, 118);
      expect(key(input, { ctrlKey: true })).toBe(false);
      expect(key(canvas, { ctrlKey: true, shiftKey: true })).toBe(false);
      expect(key(canvas, { metaKey: true, isComposing: true })).toBe(false);
      click(212, 226);
      const workspace = host.querySelector('[aria-label="Image workspace"]');
      assert.instanceOf(workspace, HTMLElement);
      workspace.focus();
      expect(key(workspace, { metaKey: true })).toBe(true);
      expect(host.textContent).toContain('2 vertices');
      activate('Clear');
      expect(document.activeElement).toBe(button(host, 'Cancel'));
      expect(key(button(host, 'Cancel'), { ctrlKey: true })).toBe(true);
      expect(host.textContent).toContain('1 vertex');
      assert.isNotNull(document.activeElement);
      expect(key(document.activeElement, { metaKey: true })).toBe(true);
      expect(button(host, 'Undo').disabled).toBe(true);
      expect(input.value).toBe('West');
      expect(host.querySelector('li bdi')?.textContent).toBe('East');
    });

    it('focuses the name on a first-marker hit and lets drawing continue without validation', async () => {
      const { host, input, click, store, typeName } = await savingEditor();
      click(101, 100);
      click(240, 100);
      click(240, 240);
      const triangle = store.draftPoints();
      click(109, 100);
      expect(document.activeElement).toBe(input);
      expect(store.draftPoints()).toEqual(triangle);
      click(101, 240);
      expect(store.vertexCount()).toBe(4);
      expect(host.textContent).not.toContain('Enter a zone name.');
      typeName('West');
      click(101, 100);
      expect(input.value).toBe('West');
      expect(store.canSave()).toBe(true);
      TestBed.inject(HttpTestingController).expectNone(() => true);
    });

    it('returns focus after Undo without validating an untouched name', async () => {
      const { host, input, click, activate } = await savingEditor();
      click(116, 118);
      button(host, 'Undo').focus();
      activate('Undo');
      expect(document.activeElement).toBe(input);
      input.blur();
      fixture.detectChanges();
      expect(host.textContent).not.toContain('Enter a zone name.');
      input.focus();
      input.blur();
      fixture.detectChanges();
      expect(host.textContent).toContain('Enter a zone name.');
    });

    it('cancels stale confirmation, then discards only the current draft', async () => {
      const host = renderEditor();
      const { canvas, input, typeName, activate } = await readyCanvas(host);
      request().flush([polygon(1, 'East')]);
      typeName('North');
      expect(warnsBeforeUnload()).toBe(true);
      activate('Clear');
      key(button(host, 'Cancel'), { key: 'Escape' });
      expect(document.activeElement).toBe(button(host, 'Clear'));
      activate('Clear');
      const stale = button(host, 'Discard');
      canvas.dispatchEvent(new MouseEvent('click', { clientX: 116, clientY: 118 }));
      stale.click();
      fixture.detectChanges();
      expect(host.textContent).toContain('1 vertex');
      expect(input.value).toBe('North');
      activate('Clear');
      button(host, 'Discard').click();
      expect(warnsBeforeUnload()).toBe(false);
      fixture.detectChanges();
      expect(input.value).toBe('');
      expect(document.activeElement).toBe(input);
      expect(host.textContent).toContain('0 vertices');
      expect(warnsBeforeUnload()).toBe(false);
      expect(host.querySelector('li bdi')?.textContent).toBe('East');
    });

    it('blocks a multiline paste without replacing the selected name', async () => {
      const host = renderEditor();
      const { input, typeName } = await readyCanvas(host);
      request().flush([]);
      typeName('North');
      input.setSelectionRange(1, 4);
      const paste = new Event('paste', { cancelable: true });
      Object.defineProperty(paste, 'clipboardData', { value: { getData: () => 'One\nTwo' } });
      input.dispatchEvent(paste);
      fixture.detectChanges();
      expect(paste.defaultPrevented).toBe(true);
      expect(input.value).toBe('North');
      expect([input.selectionStart, input.selectionEnd]).toEqual([1, 4]);
      expect(host.textContent).toContain('Paste a single line');
      typeName('East');
      expect(input.hasAttribute('aria-invalid')).toBe(false);
    });

    it('shows independent name and geometry errors and re-enables saving after Undo', async () => {
      const { host, draw, click, input, typeName, save, activate } = await savingEditor();
      draw('🚗'.repeat(81));
      click(240, 240);
      expect(host.textContent).toContain('Use 80 characters or fewer.');
      expect(host.textContent).toContain('Polygon edges cross.');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      typeName('🚗'.repeat(80));
      expect(input.hasAttribute('aria-invalid')).toBe(false);
      expect(save.disabled).toBe(true);
      activate('Undo');
      expect(save.disabled).toBe(false);
    });

    it('maps clicks after resize and DPR changes, preserving the draft through a late GET', async () => {
      const host = renderEditor();
      const { canvas, context, click, typeName, store } = await readyCanvas(host);
      typeName('North');
      click(121, 51);
      click(121, 51);
      canvas.getBoundingClientRect = () => new DOMRect(-10, -20, 480, 270);
      resize();
      vi.advanceTimersToNextFrame();
      expect(canvas.width).toBe(480);
      vi.stubGlobal('devicePixelRatio', 1.25);
      resolution.dispatchEvent(new Event('change'));
      vi.advanceTimersToNextFrame();
      expect([canvas.width, canvas.height]).toEqual([600, 338]);
      click(110, 115);
      const draft = store.draft();
      expect(draft.points[0]?.x).toBeCloseTo(252.5, 10);
      expect(draft.points[0]?.y).toBe(102.5);
      expect(draft.points[1]).toEqual({ x: 480, y: 540 });
      request().flush([polygon(2, 'Lane')]);
      fixture.detectChanges();
      vi.advanceTimersToNextFrame();
      expect(context.closePath).toHaveBeenCalled();
      expect(store.draft()).toEqual(draft);
      expect(host.querySelector('li bdi')?.textContent).toBe('Lane');
    });

    it('shows the guide, closes the third vertex and keeps the pending outline while drawing', async () => {
      const { canvas, click, context, typeName, save } = await savingEditor();
      click(116, 118);
      expect(warnsBeforeUnload()).toBe(true);
      canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 404, clientY: 226 }));
      vi.advanceTimersToNextFrame();
      expect(context.lineTo).toHaveBeenCalledWith(960, 540);
      canvas.dispatchEvent(new PointerEvent('pointerleave'));
      click(212, 118);
      vi.advanceTimersToNextFrame();
      context.closePath.mockClear();
      context.arc.mockClear();
      click(212, 226);
      vi.advanceTimersToNextFrame();
      expect(context.closePath).toHaveBeenCalledTimes(2);
      expect(context.arc).toHaveBeenCalledTimes(3);
      typeName('West');
      save.click();
      const post = TestBed.inject(HttpTestingController).expectOne({
        method: 'POST',
        url: '/api/polygons',
      });
      context.setLineDash.mockClear();
      click(120, 120);
      vi.advanceTimersToNextFrame();
      expect(context.setLineDash).toHaveBeenCalledWith(
        expect.arrayContaining([expect.any(Number)]),
      );
      fixture.destroy();
      expect(post.cancelled).toBe(true);
      expect(warnsBeforeUnload()).toBe(false);
    });

    it('ignores a late decode after timeout and manual retry', async () => {
      const host = renderEditor();
      request().flush([polygon(1, 'Saved')]);
      const stale = images[0];
      assert.isDefined(stale);
      let finish: () => void = () => undefined;
      stale.decode.mockReturnValue(
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      );
      stale.onload?.();
      vi.advanceTimersByTime(10_000);
      fixture.detectChanges();
      expect(host.textContent).toContain('too long');
      button(host, 'Retry').click();
      const { context } = await readyCanvas(host);
      finish();
      await vi.advanceTimersByTimeAsync(30);
      fixture.detectChanges();
      expect(context.drawImage).not.toHaveBeenCalledWith(stale, 0, 0);
      expect(context.closePath).toHaveBeenCalled();
      expect(images).toHaveLength(2);
    });

    it.each([
      ['decode', 'Could not read'],
      ['dimensions', 'unexpected dimensions'],
      ['context', 'Unable to display'],
    ])('recovers from a %s error only after retry', async (failure, message) => {
      const host = renderEditor();
      request().flush([]);
      const image = images[0];
      assert.isDefined(image);
      if (failure === 'decode') image.decode.mockRejectedValue(new Error('decode'));
      if (failure === 'dimensions') image.naturalWidth = 1;
      const { click, store, canvas } = await readyCanvas(host, failure === 'context');
      expect(host.textContent).toContain(message);
      click(116, 118);
      expect(store.vertexCount()).toBe(0);
      expect(images).toHaveLength(1);
      button(host, 'Retry').click();
      images.at(-1)?.onload?.();
      await vi.advanceTimersByTimeAsync(25);
      click(116, 118);
      expect(canvas.classList.contains('drawing')).toBe(true);
      expect(store.vertexCount()).toBe(1);
    });

    it('checks the latest vertices and limit even when clicks arrive before the next frame', async () => {
      TestBed.overrideProvider(SHARED_CONFIG, { useValue: { ...sharedConfig, maxVertices: 4 } });
      const host = renderEditor();
      const { canvas, store } = await readyCanvas(host);
      request().flush([]);
      for (const [clientX, clientY] of [
        [116, 118],
        [212, 118],
        [212, 226],
        [124, 118],
        [116, 226],
        [300, 250],
      ] as const) {
        canvas.dispatchEvent(new MouseEvent('click', { clientX, clientY }));
      }
      expect(store.draft().points).toEqual([
        { x: 240, y: 270 },
        { x: 480, y: 270 },
        { x: 480, y: 540 },
        { x: 240, y: 540 },
      ]);
    });

    it('draws after failure and through retry until the injected limit is reached', async () => {
      TestBed.overrideProvider(SHARED_CONFIG, { useValue: { ...sharedConfig, maxVertices: 3 } });
      const host = renderEditor();
      const initial = request();
      const { canvas, store, click, typeName, activate } = await readyCanvas(host);
      typeName('Sidewalk');
      click(116, 118);
      initial.flush({}, { status: 500, statusText: 'Failed' });
      fixture.detectChanges();
      click(212, 118);
      expect(store.vertexCount()).toBe(2);
      TestBed.inject(HttpTestingController).expectNone(() => true);
      const retry = host.querySelector('aside button');
      assert.instanceOf(retry, HTMLButtonElement);
      retry.click();
      const recovery = request();
      click(212, 226);
      const draft = store.draft();
      expect(draft.points).toEqual([
        { x: 240, y: 270 },
        { x: 480, y: 270 },
        { x: 480, y: 540 },
      ]);
      recovery.flush([polygon(1, 'West')]);
      fixture.detectChanges();
      click(420, 226);
      expect(store.draft()).toEqual(draft);
      expect(store.polygons()).toEqual([polygon(1, 'West')]);
      expect(canvas.classList.contains('drawing')).toBe(false);
      expect(store.draft().name).toBe('Sidewalk');
      activate('Undo');
      expect(canvas.classList.contains('drawing')).toBe(true);
      click(420, 226);
      expect(store.vertexCount()).toBe(3);
      expect(store.draft().points.at(-1)?.x).toBeCloseTo(1000, 10);
      expect(host.querySelector('canvas')).toBe(canvas);
      expect(images).toHaveLength(1);
      TestBed.inject(HttpTestingController).expectNone(() => true);
    });
  });

  it('shows only loading feedback until the single request returns an empty collection', () => {
    const host = renderEditor();
    expect(warnsBeforeUnload()).toBe(false);
    const aside = host.querySelector('aside');
    assert.instanceOf(aside, HTMLElement);
    expect(aside.querySelector('[role="status"]')?.textContent).toContain('Loading zones…');
    expect(aside.querySelector('output')).toBeNull();
    expect(aside.textContent).not.toContain('No saved zones yet.');
    fixture.detectChanges();
    fixture.detectChanges();
    request().flush([]);
    fixture.detectChanges();
    expect(aside.querySelector('output')?.textContent).toBe('0');
    expect(aside.textContent).toContain('No saved zones yet.');
    expect(aside.textContent).not.toContain('Loading zones…');
    expect(aside.querySelector('button')).toBeNull();
  });

  it('distinguishes the two Retry buttons and retries only the failed resource selected', () => {
    const host = renderEditor();
    images[0]?.onerror?.();
    request().flush(null, { status: 500, statusText: 'Failed' });
    fixture.detectChanges();

    const imageRetry = host.querySelector('section button');
    const zonesRetry = host.querySelector('aside button');
    assert.instanceOf(imageRetry, HTMLButtonElement);
    assert.instanceOf(zonesRetry, HTMLButtonElement);
    expect(imageRetry.textContent.trim()).toBe('Retry');
    expect(zonesRetry.textContent.trim()).toBe('Retry');
    expect(imageRetry.getAttribute('aria-label')).toBe('Retry loading the image');
    expect(zonesRetry.getAttribute('aria-label')).toBe('Retry loading zones');

    imageRetry.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(host.querySelector('[aria-label="Image workspace"]'));
    expect(images).toHaveLength(2);
    TestBed.inject(HttpTestingController).expectNone('/api/polygons');

    zonesRetry.click();
    request().flush([]);
    fixture.detectChanges();
    expect(document.activeElement).toBe(host.querySelector('#zones-heading'));
    expect(images).toHaveLength(2);
  });

  it.each([
    [
      'timeout',
      new HttpErrorResponse({ status: 0, error: new DOMException('', 'TimeoutError') }),
      'Loading zones took too long.',
    ],
    [
      'network',
      new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }),
      'Unable to connect to the server.',
    ],
    [
      'invalid data',
      new HttpErrorResponse({ status: 200, error: new SyntaxError() }),
      'The server returned invalid zone data.',
    ],
  ] as const)('shows a safe failure message for %s', (_reason, error, message) => {
    vi.spyOn(TestBed.inject(PolygonApiService), 'getAll').mockReturnValue(throwError(() => error));
    const host = renderEditor();
    expect(host.querySelector('aside [role="alert"]')?.textContent).toBe(message);
    expect(host.querySelector('aside button')).toBeTruthy();
    expect(host.querySelector('output')).toBeNull();
    expect(host.textContent).not.toContain('private detail');
  });
});
