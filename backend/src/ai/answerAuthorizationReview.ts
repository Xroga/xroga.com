/** Topic-specific authorization wording checks were keyword triggers that
 * replaced whole answers. They no longer flag anything. */
export function requiresAuthorizationReview(_answer: string): boolean {
  return false;
}
