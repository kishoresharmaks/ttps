'use client';

import { Button } from '@cloudflare/kumo';
import { ArrowLeftIcon, ArrowRightIcon } from '@phosphor-icons/react';
import type { CursorPaginationDirection, CursorPaginationMeta } from '@ttps/shared';

export interface CursorNavState {
  cursor?: string;
  direction: CursorPaginationDirection;
  limit: number;
}

export function resetCursorNav(limit: number): CursorNavState {
  return { cursor: undefined, direction: 'next', limit };
}

export function stepCursorNext(
  prev: CursorNavState,
  pagination?: Pick<CursorPaginationMeta, 'nextCursor' | 'hasNext'> | null
): CursorNavState {
  if (!pagination?.hasNext || !pagination.nextCursor) return prev;
  return { cursor: pagination.nextCursor, direction: 'next', limit: prev.limit };
}

export function stepCursorPrev(
  prev: CursorNavState,
  pagination?: Pick<CursorPaginationMeta, 'prevCursor' | 'hasPrev'> | null
): CursorNavState {
  if (!pagination?.hasPrev || !pagination.prevCursor) return prev;
  return { cursor: pagination.prevCursor, direction: 'prev', limit: prev.limit };
}

export function buildCursorQueryParams(
  state: CursorNavState,
  extra?: Record<string, string | number | boolean | undefined | null>
): URLSearchParams {
  const params = new URLSearchParams({ limit: String(state.limit) });
  if (state.cursor) {
    params.set('cursor', state.cursor);
    params.set('direction', state.direction);
  }
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        params.set(k, String(v).trim());
      }
    }
  }
  return params;
}

export function CursorPaginationBar({
  itemCount,
  pagination,
  nav,
  loading = false,
  pageSizeOptions = [10, 20, 25, 50],
  onChange,
  itemLabel = 'records',
}: {
  itemCount: number;
  pagination?: CursorPaginationMeta | null;
  nav: CursorNavState;
  loading?: boolean;
  pageSizeOptions?: number[];
  onChange: (next: CursorNavState) => void;
  itemLabel?: string;
}) {
  const totalText =
    typeof pagination?.total === 'number'
      ? ` (Total: ${pagination.total.toLocaleString('en-IN')})`
      : '';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-kumo-subtle">
      <span>
        Showing <strong className="text-kumo-default tabular-nums">{itemCount}</strong> {itemLabel}
        {totalText}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5">
          <span>Rows</span>
          <select
            aria-label={`Rows per page (${itemLabel})`}
            value={nav.limit}
            disabled={loading}
            onChange={(e) => onChange(resetCursorNav(Number(e.target.value)))}
            className="rounded-lg border border-kumo-fill bg-kumo-base px-2 py-1 text-xs text-kumo-default"
          >
            {Array.from(new Set([...pageSizeOptions, nav.limit]))
              .sort((a, b) => a - b)
              .map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
          </select>
        </label>

        {pagination?.hasPrev && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={loading}
            onClick={() => onChange(resetCursorNav(nav.limit))}
          >
            First Page
          </Button>
        )}

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={loading || !pagination?.hasPrev || !pagination.prevCursor}
          icon={<ArrowLeftIcon size={13} />}
          onClick={() => onChange(stepCursorPrev(nav, pagination))}
        >
          Previous
        </Button>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={loading || !pagination?.hasNext || !pagination.nextCursor}
          onClick={() => onChange(stepCursorNext(nav, pagination))}
        >
          <span>Next</span>
          <ArrowRightIcon size={13} />
        </Button>
      </div>
    </div>
  );
}
