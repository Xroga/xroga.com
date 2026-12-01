/**
 * How hard the builder thinks. Every new build starts at once without private reasoning, however it is worded. When a
 * step fails, its caller repeats it on high effort. Only a change to an existing project that the planner itself rates
 * as genuinely hard, such as difficult debugging, starts on high.
 */
export function buildEffort(request: { complexity?: string; isUpdate?: boolean }): 'none' | 'high' {
  return request.isUpdate && request.complexity === 'high' ? 'high' : 'none';
}
