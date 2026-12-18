import { canvasTransform } from './canvas-transform';

describe('canvasTransform', () => {
  const image = { width: 1920, height: 1080 };

  it.each([
    [1016, 571.5, 1, 1016, 572],
    [863.21875, 485.546875, 1.25, 1079, 607],
    [736, 414, 1.5, 1104, 621],
    [358, 201.375, 2, 716, 403],
  ])('maps %i × %f CSS pixels at DPR %f to the rounded pixel grid', (width, height, dpr, w, h) => {
    const transform = canvasTransform(image, { width, height }, dpr);
    assert.isNotNull(transform);
    expect([transform.width, transform.height]).toEqual([w, h]);
  });

  it.each([
    [0, 100],
    [100, 0],
    [0.1, 0.1],
  ])('skips a %f × %f display', (width, height) => {
    expect(canvasTransform(image, { width, height }, 2)).toBeNull();
  });
});
