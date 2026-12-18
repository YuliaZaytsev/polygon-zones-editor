import { hitsFirstMarker } from './first-marker';
import { toImagePoint } from './image-coordinates';

describe('hitsFirstMarker', () => {
  const image = { width: 1920, height: 1080 };
  const points = [
    { x: 960, y: 540 },
    { x: 100, y: 200 },
    { x: 1200, y: 900 },
  ];
  const bounds = { left: 28, top: -100, width: 960, height: 540 };
  const center = { x: 508, y: 170 };

  it('includes an exact eight-pixel offset after a mobile coordinate round trip', () => {
    const rect = { left: 16, top: 88, width: 358, height: 201.375 };
    const first = toImagePoint({ x: 109, y: 150 }, rect, image);
    assert.isNotNull(first);
    const draft = [first, ...points];
    expect(hitsFirstMarker({ x: 117, y: 150 }, draft, rect, image, 3)).toBe(true);
    expect(hitsFirstMarker({ x: 117.000001, y: 150 }, draft, rect, image, 3)).toBe(false);
  });

  it('only protects the first marker of an implicitly closed draft', () => {
    for (const count of [0, 1, 2]) {
      expect(hitsFirstMarker(center, points.slice(0, count), bounds, image, 3)).toBe(false);
    }
    expect(hitsFirstMarker(center, points, bounds, image, 3)).toBe(true);
    expect(hitsFirstMarker(center, points, bounds, image, 4)).toBe(false);
    expect(hitsFirstMarker({ x: 78, y: 0 }, points, bounds, image, 3)).toBe(false);
  });

  it.each([
    [4, 5, true],
    [0, -8, true],
    [8.001, 0, false],
    [6, 6, false],
  ] as const)('tests the CSS distance at offset (%f, %f)', (dx, dy, hit) => {
    const pointer = { x: center.x + dx, y: center.y + dy };
    expect(hitsFirstMarker(pointer, points, bounds, image, 3)).toBe(hit);
  });

  it('scales axes separately on a fractional display without needing a bitmap or DPR', () => {
    const rect = { left: -10.5, top: 20.25, width: 500.5, height: 400.25 };
    const draft = [...points, { x: 1750, y: 650 }];
    expect(hitsFirstMarker({ x: 247.75, y: 220.375 }, draft, rect, image, 3)).toBe(true);
    expect(hitsFirstMarker({ x: 239.75, y: 228.376 }, draft, rect, image, 3)).toBe(false);
  });
});
