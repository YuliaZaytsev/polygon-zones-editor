import { validateName } from './validate-name';

describe('validateName', () => {
  const limit = { maxNameLength: 1 };

  it('counts combining marks as separate code points', () => {
    expect(validateName('e\u0301', limit)).toEqual({ valid: false, code: 'name_too_long' });
  });

  it.each([
    ['vertical tab', '\v'],
    ['form feed', '\f'],
    ['file separator', '\x1c'],
    ['group separator', '\x1d'],
    ['record separator', '\x1e'],
    ['next line', '\x85'],
    ['line separator', '\u2028'],
    ['paragraph separator', '\u2029'],
  ])('rejects %s before trimming or length checks', (_, separator) => {
    const error = { valid: false, code: 'name_line_break' };
    expect(validateName(separator, limit)).toEqual(error);
    expect(validateName('ab' + separator, limit)).toEqual(error);
  });

  it('trims Unicode whitespace and the unit separator while preserving a BOM', () => {
    expect(validateName('\x1f\u00a0\ufeff\u3000', limit)).toEqual({ valid: true, value: '\ufeff' });
  });
});
