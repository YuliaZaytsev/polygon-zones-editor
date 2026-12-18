import type { AfterViewInit, ElementRef, Signal } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { SHARED_CONFIG } from '../../config';
import { canvasTransform } from '../geometry/canvas-transform';
import { hitsFirstMarker } from '../geometry/first-marker';
import { toImagePoint } from '../geometry/image-coordinates';
import type { Point, Polygon } from '../models/polygon';
import { drawDraft } from './draw-draft';
import { drawPolygons } from './draw-polygons';

const IMAGE_URL = 'https://picsum.photos/id/88/1920/1080';
const IMAGE_TIMEOUT_MS = 10_000;

const errors = {
  load: 'Could not load the image.',
  decode: 'Could not read the image.',
  dimensions: 'The image has unexpected dimensions.',
  timeout: 'The image took too long to load.',
  canvas: 'Unable to display the image on the canvas.',
};

type ImageResult =
  { status: 'ready'; image: HTMLImageElement } | { status: 'error'; reason: keyof typeof errors };

@Component({
  selector: 'app-zone-canvas',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './zone-canvas.component.html',
  styleUrl: './zone-canvas.component.scss',
})
export class ZoneCanvasComponent implements AfterViewInit {
  readonly polygons = input.required<readonly Polygon[]>();
  readonly pendingPoints = input<readonly Point[] | null>();
  readonly highlightedId = input<number | null>(null);
  // Read live signals because consecutive clicks can precede the next parent render.
  readonly points = input<Signal<readonly Point[]>>();
  readonly invalid = input(false);
  readonly vertexLimitReached = input<Signal<boolean>>();
  readonly vertexAdded = output<Point>();
  readonly firstVertexClicked = output<void>();
  readonly retrying = output<void>();

  private readonly draftPoints = computed(() => this.points()?.() ?? []);
  private readonly config = inject(SHARED_CONFIG);
  private readonly imageSize = { width: this.config.imageWidth, height: this.config.imageHeight };
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly renderedContext = signal<CanvasRenderingContext2D | null>(null);
  readonly imageReady = computed(() => this.renderedContext() !== null);
  private cancelLoad?: () => void;
  private frame?: number;
  private pointer: Point | null = null;

  protected readonly state = signal<{ status: 'loading' } | ImageResult>({ status: 'loading' });
  protected readonly messages = errors;
  protected readonly canDraw = computed(() => this.imageReady() && !this.vertexLimitReached()?.());

  constructor() {
    effect(() => {
      // Track the inputs here since the animation frame runs outside this effect.
      this.polygons();
      this.pendingPoints();
      this.highlightedId();
      this.invalid();
      if (!this.draftPoints().length || this.vertexLimitReached()?.()) this.pointer = null;
      this.scheduleDraw();
    });
  }

  ngAfterViewInit(): void {
    const observer = new ResizeObserver(() => {
      this.pointer = null;
      this.scheduleDraw();
    });
    observer.observe(this.canvas().nativeElement);

    let resolution: MediaQueryList;
    const watchResolution = () => {
      if (this.destroyRef.destroyed) return;
      resolution = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      resolution.addEventListener('change', watchResolution, { once: true });
      this.scheduleDraw();
    };
    watchResolution();

    this.destroyRef.onDestroy(() => {
      observer.disconnect();
      resolution.removeEventListener('change', watchResolution);
      if (this.frame !== undefined) cancelAnimationFrame(this.frame);
      this.cancelLoad?.();
    });
    this.loadImage();
  }

  protected addVertex(event: MouseEvent): void {
    if (event.button !== 0 || !this.imageReady()) return;
    const canvas = this.canvas().nativeElement;
    canvas.focus({ preventScroll: true });
    const bounds = canvas.getBoundingClientRect();
    const pointer = { x: event.clientX, y: event.clientY };
    const point = toImagePoint(pointer, bounds, this.imageSize);
    if (!point) return;
    const points = this.draftPoints();
    if (hitsFirstMarker(pointer, points, bounds, this.imageSize, this.config.minVertices)) {
      this.firstVertexClicked.emit();
      return;
    }
    if (this.canDraw()) this.vertexAdded.emit(point);
  }

  protected movePointer(event: PointerEvent): void {
    if (event.pointerType === 'touch' || !this.canDraw() || !this.draftPoints().length) {
      this.clearPointer();
      return;
    }
    this.pointer = { x: event.clientX, y: event.clientY };
    this.scheduleDraw();
  }

  protected clearPointer(): void {
    if (!this.pointer) return;
    this.pointer = null;
    this.scheduleDraw();
  }

  protected retry(): void {
    if (this.state().status !== 'error' || this.destroyRef.destroyed) return;
    this.retrying.emit();
    this.state.set({ status: 'loading' });
    this.loadImage();
  }

  private loadImage(): void {
    const image = new Image();
    let active = true;
    const timer = window.setTimeout(
      () => finish({ status: 'error', reason: 'timeout' }),
      IMAGE_TIMEOUT_MS,
    );

    const cleanup = () => {
      active = false;
      window.clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      this.cancelLoad = undefined;
    };
    this.cancelLoad = () => {
      cleanup();
      image.removeAttribute('src');
    };

    const finish = (result: ImageResult) => {
      // A pending decode can settle after timeout, retry or destruction.
      if (!active) return;
      cleanup();
      if (result.status === 'error') image.removeAttribute('src');
      this.state.set(result);
      if (result.status === 'ready') this.scheduleDraw();
    };

    image.crossOrigin = 'anonymous';
    image.onerror = () => finish({ status: 'error', reason: 'load' });
    image.onload = () => {
      if (!active) return;
      void image.decode().then(
        () => {
          if (
            image.naturalWidth !== this.config.imageWidth ||
            image.naturalHeight !== this.config.imageHeight
          ) {
            finish({ status: 'error', reason: 'dimensions' });
          } else {
            finish({ status: 'ready', image });
          }
        },
        () => finish({ status: 'error', reason: 'decode' }),
      );
    };
    image.src = IMAGE_URL;
  }

  private scheduleDraw(): void {
    if (this.destroyRef.destroyed || this.frame !== undefined || this.state().status !== 'ready') {
      return;
    }
    this.frame = requestAnimationFrame(() => {
      if (this.destroyRef.destroyed) return;
      this.frame = undefined;
      const state = this.state();
      if (state.status === 'ready') this.draw(state.image);
    });
  }

  private draw(image: HTMLImageElement): void {
    const canvas = this.canvas().nativeElement;
    const bounds = canvas.getBoundingClientRect();
    const transform = canvasTransform(this.imageSize, bounds, window.devicePixelRatio);
    if (!transform) return;
    const context = this.renderedContext() ?? canvas.getContext('2d');
    if (!context) {
      this.pointer = null;
      this.state.set({ status: 'error', reason: 'canvas' });
      return;
    }

    const { width, height, scaleX, scaleY } = transform;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.resetTransform();
    context.clearRect(0, 0, width, height);
    context.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    context.drawImage(image, 0, 0);
    drawPolygons(
      context,
      this.polygons(),
      this.highlightedId(),
      transform.imageUnitsPerCssPixel,
      this.pendingPoints(),
    );
    const guide = this.pointer && toImagePoint(this.pointer, bounds, this.imageSize);
    drawDraft(context, this.draftPoints(), guide, transform.imageUnitsPerCssPixel, this.invalid());
    this.renderedContext.set(context);
  }
}
