import { Router, type NextFunction, type Request, type Response } from 'express';
import { withoutCredentialLines } from '../ai/safeContext.js';

/** Masks anything shaped like a secret key in a Workspace message, its history and its goal, before any other step
 * reads it. Attached files are untouched; the model egress check still covers every request. */
export function maskKeys(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return withoutCredentialLines(value);
  if (depth > 12 || !value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(item => maskKeys(item, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === 'attachments' ? item : maskKeys(item, depth + 1)]));
}

export function hideTypedKeys(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') req.body = maskKeys(req.body);
  next();
}

const router = Router();
router.post(['/plan', '/chat'], hideTypedKeys);
export default router;
