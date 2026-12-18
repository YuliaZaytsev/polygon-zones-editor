import { canvasTransform } from './canvas-transform';
import { toImagePoint } from './image-coordinates';

describe('toImagePoint', () => {
  const image = { width: 1920, height: 1080 };
  const bounds = { left: 28, top: 100, width: 960, height: 540 };
  it('scales each axis independently for a different image size', () => {
    const size = { width: 800, height: 600 };
    expect(toImagePoint({ x: 268, y: 505 }, bounds, size)).toEqual({ x: 200, y: 450 });
  });

  it.each([
    [28, 100, 0, 0],
    [988, 100, 1920, 0],
    [28, 640, 0, 1080],
    [988, 640, 1920, 1080],
  ])('includes the boundary point (%i, %i)', (x, y, imageX, imageY) => {
    expect(toImagePoint({ x, y }, bounds, image)).toEqual({ x: imageX, y: imageY });
  });

  it('maps exact fractional edges even when subtraction overshoots or undershoots', () => {
    const rect = { left: 28.1, top: 100.1, width: 100.2, height: 80.3 };
    const right = rect.left + rect.width;
    const bottom = rect.top + rect.height;
    expect(toImagePoint({ x: right, y: rect.top }, rect, image)).toEqual({ x: 1920, y: 0 });
    expect(toImagePoint({ x: rect.left, y: bottom }, rect, image)).toEqual({ x: 0, y: 1080 });
    expect(toImagePoint({ x: right, y: bottom }, rect, image)).toEqual({ x: 1920, y: 1080 });
  });

  it.each([
    [27.999999999, 370],
    [988.000000001, 370],
    [508, 99.999999999],
    [508, 640.000000001],
  ])('rejects a pointer just outside at (%f, %f)', (x, y) => {
    expect(toImagePoint({ x, y }, bounds, image)).toBeNull();
  });

  it('preserves distinct fractional positions with fractional bounds', () => {
    const rect = { left: 10.25, top: 20.5, width: 480.5, height: 270.25 };
    const size = { width: 961, height: 1081 };
    expect(toImagePoint({ x: 40.375, y: 145.5625 }, rect, size)).toEqual({ x: 60.25, y: 500.25 });
    expect(toImagePoint({ x: 40.5, y: 145.625 }, rect, size)).toEqual({ x: 60.5, y: 500.5 });
  });

  it.each([
    [1016, 571.5],
    [863.21875, 485.546875],
    [358, 201.375],
  ])('round-trips through the rounded bitmap at %f × %f CSS pixels', (width, height) => {
    const rect = { left: 28.25, top: -50.5, width, height };
    const point = { x: 1234.125, y: 678.75 };
    for (const dpr of [1, 1.25, 1.5, 2]) {
      const bitmap = canvasTransform(image, rect, dpr);
      assert.isNotNull(bitmap);
      const bitmapX = point.x * bitmap.scaleX;
      const bitmapY = point.y * bitmap.scaleY;
      const pointer = {
        x: rect.left + (bitmapX / bitmap.width) * width,
        y: rect.top + (bitmapY / bitmap.height) * height,
      };
      const result = toImagePoint(pointer, rect, image);
      assert.isNotNull(result);
      expect(result.x).toBeCloseTo(point.x, 10);
      expect(result.y).toBeCloseTo(point.y, 10);
    }
  });
});
