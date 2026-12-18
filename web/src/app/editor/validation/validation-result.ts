export const VALIDATION_ERROR_CODES = [
  'invalid_request',
  'name_line_break',
  'name_required',
  'name_too_long',
  'too_few_vertices',
  'too_many_vertices',
  'invalid_coordinate',
  'coordinate_out_of_bounds',
  'duplicate_vertex',
  'zero_area',
  'self_intersection',
  'self_touching',
  'overlapping_edges',
] as const;

export type ValidationErrorCode = (typeof VALIDATION_ERROR_CODES)[number];

export type ValidationResult<T> =
  | { readonly valid: true; readonly value: T }
  | { readonly valid: false; readonly code: ValidationErrorCode };
