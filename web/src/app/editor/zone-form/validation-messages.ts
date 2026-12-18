import type { SharedConfig } from '../../config';
import type { ValidationErrorCode } from '../validation/validation-result';

export function validationMessages(
  config: SharedConfig,
): Readonly<Record<ValidationErrorCode, string>> {
  return {
    name_required: 'Enter a zone name.',
    name_too_long: `Use ${config.maxNameLength} characters or fewer.`,
    name_line_break: 'Enter a single-line name.',
    duplicate_vertex: 'Two vertices are in the same position.',
    self_intersection: 'Polygon edges cross. Use Undo to adjust.',
    self_touching: 'A vertex touches another edge.',
    overlapping_edges: 'Polygon edges overlap. Use Undo to adjust.',
    zero_area: 'The polygon must enclose an area.',
    too_few_vertices: `Add at least ${config.minVertices} vertices.`,
    too_many_vertices: `Use ${config.maxVertices} vertices or fewer.`,
    invalid_coordinate: 'A vertex has an invalid position.',
    coordinate_out_of_bounds: 'Keep all vertices inside the image.',
    invalid_request: 'Check the zone name and vertices.',
  };
}
