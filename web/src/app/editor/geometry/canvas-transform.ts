export type Size = { readonly width: number; readonly height: number };

export interface CanvasTransform {
  readonly width: number;
  readonly height: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly imageUnitsPerCssPixel: number;
}

export function canvasTransform(
  image: Size,
  display: Size,
  pixelRatio: number,
): CanvasTransform | null {
  const width = Math.round(display.width * pixelRatio);
  const height = Math.round(display.height * pixelRatio);
  if (width <= 0 || height <= 0) {
    return null;
  }

  // Map the image edges to the rounded pixel grid, even at fractional display sizes.
  return {
    width,
    height,
    scaleX: width / image.width,
    scaleY: height / image.height,
    imageUnitsPerCssPixel: image.width / display.width,
  };
}
