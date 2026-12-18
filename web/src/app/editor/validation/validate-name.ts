import type { SharedConfig } from '../../config';
import type { ValidationResult } from './validation-result';

// Match Python str.splitlines() before applying str.strip() whitespace rules.
const LINE_BREAKS = '\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029';

export function validateName(
  name: string,
  config: Pick<SharedConfig, 'maxNameLength'>,
): ValidationResult<string> {
  const characters = Array.from(name);
  let start = -1;
  let end = 0;
  for (const [index, character] of characters.entries()) {
    if (LINE_BREAKS.includes(character)) return { valid: false, code: 'name_line_break' };
    if (/\p{White_Space}/u.test(character) || character === '\x1f') continue;
    if (start < 0) start = index;
    end = index + 1;
  }
  if (start < 0) return { valid: false, code: 'name_required' };
  if (end - start > config.maxNameLength) return { valid: false, code: 'name_too_long' };
  return { valid: true, value: characters.slice(start, end).join('') };
}
