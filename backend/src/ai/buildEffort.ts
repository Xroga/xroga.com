/**
 * How hard the builder thinks. Every build and change starts without private reasoning, however it is worded or rated.
 * When a step fails, its caller repeats it on high effort.
 */
export function buildEffort(_request: { complexity?: string; isUpdate?: boolean }): 'none' | 'high' {
  return 'none';
}
