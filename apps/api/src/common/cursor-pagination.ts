import { BadRequestException } from '@nestjs/common';
import { CursorPaginatedResult, CursorPaginationDirection } from '@ttps/shared';

export interface KeysetCursorPayload {
  v: 1;
  t: 'date' | 'string' | 'number';
  k: string | number;
  id: string;
}

export function encodeKeysetCursor(payload: Omit<KeysetCursorPayload, 'v'>): string {
  const full: KeysetCursorPayload = { v: 1, ...payload };
  return Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
}

export function decodeKeysetCursor(raw: string): KeysetCursorPayload {
  let parsed: unknown;
  try {
    const json = Buffer.from(raw, 'base64url').toString('utf8');
    parsed = JSON.parse(json);
  } catch {
    throw new BadRequestException({
      code: 'INVALID_CURSOR',
      message: 'Pagination cursor is invalid or malformed',
    });
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BadRequestException({
      code: 'INVALID_CURSOR',
      message: 'Pagination cursor is invalid or malformed',
    });
  }

  const obj = parsed as Record<string, unknown>;
  const v = obj['v'];
  const t = obj['t'];
  const k = obj['k'];
  const id = obj['id'];

  if (
    v !== 1 ||
    (t !== 'date' && t !== 'string' && t !== 'number') ||
    typeof id !== 'string' ||
    id.length === 0 ||
    id.length > 160
  ) {
    throw new BadRequestException({
      code: 'INVALID_CURSOR',
      message: 'Pagination cursor is invalid or malformed',
    });
  }

  if (t === 'date') {
    if (typeof k !== 'string' || Number.isNaN(Date.parse(k))) {
      throw new BadRequestException({
        code: 'INVALID_CURSOR',
        message: 'Pagination cursor date key is invalid',
      });
    }
  } else if (t === 'number') {
    if (typeof k !== 'number' || !Number.isFinite(k)) {
      throw new BadRequestException({
        code: 'INVALID_CURSOR',
        message: 'Pagination cursor numeric key is invalid',
      });
    }
  } else if (typeof k !== 'string') {
    throw new BadRequestException({
      code: 'INVALID_CURSOR',
      message: 'Pagination cursor string key is invalid',
    });
  }

  return { v: 1, t, k: k as string | number, id };
}

function buildComparisonWhere(
  field: string,
  idField: string,
  keyValue: Date | string | number,
  idValue: string,
  comparator: 'lt' | 'gt'
): Record<string, unknown> {
  return {
    OR: [
      { [field]: { [comparator]: keyValue } },
      { [field]: keyValue, [idField]: { [comparator]: idValue } },
    ],
  };
}

function combineWhere(
  baseWhere: Record<string, unknown>,
  extraWhere?: Record<string, unknown>
): Record<string, unknown> {
  if (!extraWhere) return baseWhere;
  if (Object.keys(baseWhere).length === 0) return extraWhere;
  return { AND: [baseWhere, extraWhere] };
}

export async function paginateDateIdKeyset<T extends Record<string, unknown>>(params: {
  cursor?: string;
  direction?: CursorPaginationDirection;
  page?: number;
  limit: number;
  sortOrder?: 'desc' | 'asc';
  field?: string;
  idField?: string;
  baseWhere?: Record<string, unknown>;
  findMany: (args: {
    where: Record<string, unknown>;
    orderBy: Array<Record<string, 'asc' | 'desc'>>;
    take: number;
    skip?: number;
  }) => Promise<T[]>;
  findFirst: (args: {
    where: Record<string, unknown>;
  }) => Promise<unknown | null>;
  count?: (args: { where: Record<string, unknown> }) => Promise<number>;
}): Promise<CursorPaginatedResult<T>> {
  const field = params.field ?? 'createdAt';
  const idField = params.idField ?? 'id';
  const sortOrder = params.sortOrder ?? 'desc';
  const direction: CursorPaginationDirection = params.direction ?? 'next';
  const baseWhere = params.baseWhere ?? {};
  const limit = params.limit;
  const extractDate = (item: T): Date => {
    const val = item[field];
    return val instanceof Date ? val : new Date(String(val));
  };
  const extractId = (item: T): string => String(item[idField] ?? '');

  // Backward-compatible offset fallback only when legacy ?page=N is passed without a cursor.
  if (!params.cursor && params.page && params.page > 1) {
    const skip = (params.page - 1) * limit;
    const [rows, total] = await Promise.all([
      params.findMany({
        where: baseWhere,
        orderBy: [{ [field]: sortOrder }, { [idField]: sortOrder }],
        skip,
        take: limit + 1,
      }),
      params.count ? params.count({ where: baseWhere }) : Promise.resolve(undefined),
    ]);
    const hasNext = rows.length > limit;
    const items = rows.slice(0, limit);
    const first = items[0];
    const last = items[items.length - 1];
    return {
      items,
      pagination: {
        limit,
        hasNext,
        hasPrev: true,
        nextCursor:
          hasNext && last
            ? encodeKeysetCursor({ t: 'date', k: extractDate(last).toISOString(), id: extractId(last) })
            : null,
        prevCursor: first
          ? encodeKeysetCursor({ t: 'date', k: extractDate(first).toISOString(), id: extractId(first) })
          : null,
        ...(typeof total === 'number'
          ? { total, page: params.page, totalPages: Math.max(1, Math.ceil(total / limit)) }
          : {}),
      },
    };
  }

  let cursorWhere: Record<string, unknown> | undefined;
  let effectiveSort: 'asc' | 'desc' = sortOrder;
  const forwardComparator: 'lt' | 'gt' = sortOrder === 'desc' ? 'lt' : 'gt';
  const backwardComparator: 'lt' | 'gt' = sortOrder === 'desc' ? 'gt' : 'lt';

  if (params.cursor) {
    const decoded = decodeKeysetCursor(params.cursor);
    if (decoded.t !== 'date') {
      throw new BadRequestException({
        code: 'INVALID_CURSOR',
        message: 'Pagination cursor type mismatch',
      });
    }
    const kDate = new Date(decoded.k as string);
    if (direction === 'prev') {
      effectiveSort = sortOrder === 'desc' ? 'asc' : 'desc';
      cursorWhere = buildComparisonWhere(field, idField, kDate, decoded.id, backwardComparator);
    } else {
      cursorWhere = buildComparisonWhere(field, idField, kDate, decoded.id, forwardComparator);
    }
  }

  const [rawRows, total] = await Promise.all([
    params.findMany({
      where: combineWhere(baseWhere, cursorWhere),
      orderBy: [{ [field]: effectiveSort }, { [idField]: effectiveSort }],
      take: limit + 1,
    }),
    params.count ? params.count({ where: baseWhere }) : Promise.resolve(undefined),
  ]);

  const hasMoreInQueryDir = rawRows.length > limit;
  const sliced = rawRows.slice(0, limit);
  const items = params.cursor && direction === 'prev' ? [...sliced].reverse() : sliced;

  const first = items[0];
  const last = items[items.length - 1];

  let hasNext = false;
  let hasPrev = false;

  if (params.cursor && direction === 'prev') {
    hasPrev = hasMoreInQueryDir;
    if (last) {
      const afterLast = await params.findFirst({
        where: combineWhere(
          baseWhere,
          buildComparisonWhere(field, idField, extractDate(last), extractId(last), forwardComparator)
        ),
      });
      hasNext = Boolean(afterLast);
    }
  } else {
    hasNext = hasMoreInQueryDir;
    hasPrev = Boolean(params.cursor && first);
  }

  return {
    items,
    pagination: {
      limit,
      hasNext,
      hasPrev,
      nextCursor:
        hasNext && last
          ? encodeKeysetCursor({
              t: 'date',
              k: extractDate(last).toISOString(),
              id: extractId(last),
            })
          : null,
      prevCursor:
        hasPrev && first
          ? encodeKeysetCursor({
              t: 'date',
              k: extractDate(first).toISOString(),
              id: extractId(first),
            })
          : null,
      ...(typeof total === 'number'
        ? {
            total,
            page: 1,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          }
        : {}),
    },
  };
}

export function paginateNumberIdInMemory<T>(params: {
  sortedItems: T[];
  cursor?: string;
  direction?: CursorPaginationDirection;
  page?: number;
  limit: number;
  extractNumber: (item: T) => number;
  extractId: (item: T) => string;
}): CursorPaginatedResult<T> {
  const { sortedItems, cursor, page, limit, extractNumber, extractId } = params;
  const direction: CursorPaginationDirection = params.direction ?? 'next';
  const total = sortedItems.length;

  let startIndex = 0;
  if (cursor) {
    const decoded = decodeKeysetCursor(cursor);
    if (decoded.t !== 'number') {
      throw new BadRequestException({
        code: 'INVALID_CURSOR',
        message: 'Pagination cursor type mismatch',
      });
    }
    const cursorNum = decoded.k as number;
    if (direction === 'next') {
      const idx = sortedItems.findIndex((item) => {
        const num = extractNumber(item);
        const id = extractId(item);
        return num < cursorNum || (num === cursorNum && id.localeCompare(decoded.id) > 0);
      });
      startIndex = idx === -1 ? sortedItems.length : idx;
    } else {
      let beforeEnd = 0;
      for (let i = 0; i < sortedItems.length; i += 1) {
        const item = sortedItems[i]!;
        const num = extractNumber(item);
        const id = extractId(item);
        if (num > cursorNum || (num === cursorNum && id.localeCompare(decoded.id) < 0)) {
          beforeEnd = i + 1;
        }
      }
      startIndex = Math.max(0, beforeEnd - limit);
      const items = sortedItems.slice(startIndex, beforeEnd);
      const first = items[0];
      const last = items[items.length - 1];
      const hasPrev = startIndex > 0;
      const hasNext = beforeEnd < sortedItems.length;
      return {
        items,
        pagination: {
          limit,
          hasNext,
          hasPrev,
          nextCursor:
            hasNext && last ? encodeKeysetCursor({ t: 'number', k: extractNumber(last), id: extractId(last) }) : null,
          prevCursor:
            hasPrev && first ? encodeKeysetCursor({ t: 'number', k: extractNumber(first), id: extractId(first) }) : null,
          total,
          page: Math.floor(startIndex / limit) + 1,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    }
  } else if (page && page > 1) {
    startIndex = (page - 1) * limit;
  }

  const items = sortedItems.slice(startIndex, startIndex + limit);
  const first = items[0];
  const last = items[items.length - 1];
  const hasPrev = startIndex > 0 && items.length > 0;
  const hasNext = startIndex + items.length < sortedItems.length;

  return {
    items,
    pagination: {
      limit,
      hasNext,
      hasPrev,
      nextCursor:
        hasNext && last ? encodeKeysetCursor({ t: 'number', k: extractNumber(last), id: extractId(last) }) : null,
      prevCursor:
        hasPrev && first ? encodeKeysetCursor({ t: 'number', k: extractNumber(first), id: extractId(first) }) : null,
      total,
      page: Math.floor(startIndex / limit) + 1,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
