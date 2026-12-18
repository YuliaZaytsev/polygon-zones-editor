import {
  isCollinear,
  orientation,
  pointOnSegment,
  segmentIntersection,
  signedDoubleArea,
} from './geometry';

const p = (x: number, y: number) => ({ x, y });
const origin = p(0, 0);

describe('orientation', () => {
  it('distinguishes both signs and exact collinearity', () => {
    expect(orientation(p(1, 1), p(3, 3), p(2, 3))).toBe(1);
    expect(orientation(p(1, 1), p(3, 3), p(3, 2))).toBe(-1);
    expect(orientation(p(1, 1), p(3, 3), p(2, 2))).toBe(0);
  });

  it.each([2 ** -20, 1, 512])('scales the near-cancellation boundary at scale %f', (scale) => {
    const a = p(scale, scale);
    // The products are near scale². Their combined allowance is about 16 ulps.
    const inside = p(scale, scale * (1 + 16 * Number.EPSILON));
    const outside = p(scale, scale * (1 + 17 * Number.EPSILON));
    expect(orientation(origin, a, inside)).toBe(0);
    expect(orientation(origin, a, outside)).toBe(1);
    expect(orientation(origin, outside, a)).toBe(-1);
    expect(isCollinear([origin, inside, a])).toBe(true);
    expect(isCollinear([origin, outside, a])).toBe(false);
  });
});

describe('pointOnSegment', () => {
  it.each([
    ['vertical endpoint', p(2, 1), p(2, 4), p(2, 1), true],
    ['diagonal interior', p(1.25, 1.25), p(3, 3), origin, true],
    ['outside the horizontal endpoint', p(1 + Number.EPSILON, 0), origin, p(1, 0), false],
    ['inside bounds but off the line', p(1, 1.01), origin, p(2, 2), false],
  ] as const)('%s', (_, point, start, end, expected) => {
    expect(pointOnSegment(point, start, end)).toBe(expected);
  });
});

describe('segmentIntersection', () => {
  it('detects a crossing just inside an endpoint when the near-collinear point is outside', () => {
    const e = Number.EPSILON;
    const end = p(1, 1);
    const outside = p(1 + e, 1 - e);
    expect(segmentIntersection(origin, end, p(0.5, 1 - e), outside)).toBe('proper');
    expect(segmentIntersection(origin, end, p(0.5, 1 + e), p(1 + e, 1 + e))).toBe('none');
  });

  it.each([
    ['orthogonal crossing', origin, p(4, 0), p(1, -1), p(1, 1), 'proper'],
    ['endpoint inside', origin, p(0, 4), p(0, 1), p(2, 2), 'touch'],
    ['collinear continuation', origin, p(2, 2), p(2, 2), p(4, 4), 'touch'],
    ['partial diagonal', p(0, 4), p(3, 1), p(2, 2), p(4, 0), 'overlap'],
    ['vertical containment', origin, p(0, 5), p(0, 3), p(0, 1), 'overlap'],
    ['complete overlap', origin, p(3, 0), origin, p(3, 0), 'overlap'],
    ['collinear gap', origin, p(2, 2), p(3, 3), p(4, 4), 'none'],
    ['parallel', origin, p(0, 1), p(1, 0), p(1, 1), 'none'],
  ] as const)('%s', (_label, a, b, c, d, expected) => {
    expect(segmentIntersection(a, b, c, d)).toBe(expected);
    expect(segmentIntersection(d, c, b, a)).toBe(expected);
    expect(segmentIntersection(b, a, c, d)).toBe(expected);
  });
});

describe('signedDoubleArea', () => {
  it('preserves a tiny triangle translated far from zero', () => {
    const side = 2 ** -30;
    const points = [p(1800, 900), p(1800 + side, 900), p(1800, 900 + side)];
    expect(signedDoubleArea(points)).toBe(side * side);
    expect(signedDoubleArea([...points].reverse())).toBe(-side * side);
  });
  it('recovers a small term between cancelling triangle contributions', () => {
    const tiny = 2 ** -55;
    // Successive signed contributions are 1, -tiny and -1.
    expect(signedDoubleArea([origin, p(1, 0), p(0, 1), p(tiny, 1), p(1, 0)])).toBe(-tiny);
  });
});
