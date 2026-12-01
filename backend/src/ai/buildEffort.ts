/**
 * How hard the builder thinks. Simple new work starts at once without private reasoning. Work the planner rates as
 * hard, and changes to an existing project (where most debugging happens), think on high effort. A step that already
 * failed is repeated on high effort by its caller.
 */
export function buildEffort(request: { complexity?: string; isUpdate?: boolean }): 'none' | 'high' {
  return request.isUpdate || request.complexity === 'high' ? 'high' : 'none';
}
