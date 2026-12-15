import { z } from 'zod';
import { AppError } from '../middleware/error-handler.js';

const uuidSchema = z.string().uuid('Invalid resource ID format');

export function parseUuidParam(value: string | string[] | undefined, label = 'ID'): string {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = uuidSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError(`Invalid ${label}`, 400, 'INVALID_UUID');
  }
  return parsed.data;
}
