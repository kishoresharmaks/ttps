import { z } from 'zod';

export const cursorPaginationDirectionSchema = z.enum(['next', 'prev']);
export type CursorPaginationDirection = z.infer<typeof cursorPaginationDirectionSchema>;

export function cursorPaginationQueryFields(defaultLimit = 25, maxLimit = 100) {
  return {
    cursor: z.string().trim().min(1).max(512).optional(),
    direction: cursorPaginationDirectionSchema.default('next'),
    page: z.coerce.number().int().positive().max(1000).optional(),
    limit: z.coerce.number().int().positive().max(maxLimit).default(defaultLimit),
  };
}

export const cursorPaginationQuerySchema = z.object(cursorPaginationQueryFields(25, 100));
export type CursorPaginationQuery = z.infer<typeof cursorPaginationQuerySchema>;

export interface CursorPaginationMeta {
  limit: number;
  hasNext: boolean;
  hasPrev: boolean;
  nextCursor: string | null;
  prevCursor: string | null;
  total?: number;
  page?: number;
  totalPages?: number;
}

export interface CursorPaginatedResult<T> {
  items: T[];
  pagination: CursorPaginationMeta;
}
