import cases from '../../../../../shared/polygon-cases.json';
import { sharedConfig } from '../../config';
import type { Point } from '../models/polygon';
import { validateName } from './validate-name';
import { validateGeometry } from './validate-polygon';

const p = (x: number, y: number): Point => ({ x, y });

describe('shared polygon cases', () => {
  it.each(cases)('$id', ({ name, points, expectedName, expectedError }) => {
    const normalized = validateName(name, sharedConfig);
    const geometry = validateGeometry(points, sharedConfig);
    const error = !normalized.valid ? normalized.code : !geometry.valid ? geometry.code : null;
    expect(error).toBe(expectedError);
    if (expectedError === null) {
      expect(normalized).toEqual({ valid: true, value: expectedName ?? name });
      expect(geometry).toEqual({ valid: true, value: points });
    }
  });
});

describe('validateGeometry', () => {
  function errorCode(points: Parameters<typeof validateGeometry>[0]) {
    const result = validateGeometry(points, sharedConfig);
    return result.valid ? null : result.code;
  }

  it.each([
    'concave_l_shape',
    'crossing_implicit_closing_edge',
    'adjacent_backtracking',
    'precedence_independent_touch_before_overlap',
  ])('preserves %s across cyclic starts and both windings', (id) => {
    const fixture = cases.find((c) => c.id === id);
    assert.isDefined(fixture);
    const { points, expectedError } = fixture;
    for (const order of [points, [...points].reverse()]) {
      for (let i = 0; i < order.length; i++) {
        const rotated = [...order.slice(i), ...order.slice(0, i)];
        expect(errorCode(rotated)).toBe(expectedError);
      }
    }
  });

  it.each([NaN, Infinity, -Infinity])('rejects %s before checking bounds', (y) => {
    const points = [p(-1, 0), p(0, 1), p(1, y)];
    expect(errorCode(points)).toBe('invalid_coordinate');
  });

  it('accepts the configured maximum and rejects an extra vertex before checking coordinates', () => {
    const points = Array.from({ length: sharedConfig.maxVertices }, (_, i) => {
      const angle = (2 * Math.PI * i) / sharedConfig.maxVertices;
      return p(10 + Math.cos(angle), 10 + Math.sin(angle));
    });
    expect(errorCode(points)).toBeNull();
    points.push(p(NaN, 0));
    expect(errorCode(points)).toBe('too_many_vertices');
  });
});
