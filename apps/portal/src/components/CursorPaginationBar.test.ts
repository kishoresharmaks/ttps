import { describe, expect, it } from 'vitest';
import {
  buildCursorQueryParams,
  resetCursorNav,
  stepCursorNext,
  stepCursorPrev,
} from './CursorPaginationBar';

describe('CursorPaginationBar navigation helpers', () => {
  it('resets cursor and builds clean cursor query params', () => {
    const initial = resetCursorNav(25);
    expect(initial).toEqual({ cursor: undefined, direction: 'next', limit: 25 });
    expect(buildCursorQueryParams(initial, { status: 'ACTIVE', search: '  hero  ', empty: '' }).toString()).toBe(
      'limit=25&status=ACTIVE&search=hero'
    );
  });

  it('steps next and prev safely using returned cursors', () => {
    const initial = resetCursorNav(20);
    const page2 = stepCursorNext(initial, { hasNext: true, nextCursor: 'cur_next_1' });
    expect(page2).toEqual({ cursor: 'cur_next_1', direction: 'next', limit: 20 });
    expect(buildCursorQueryParams(page2).toString()).toBe(
      'limit=20&cursor=cur_next_1&direction=next'
    );

    const back = stepCursorPrev(page2, { hasPrev: true, prevCursor: 'cur_prev_2' });
    expect(back).toEqual({ cursor: 'cur_prev_2', direction: 'prev', limit: 20 });
    expect(buildCursorQueryParams(back).toString()).toBe(
      'limit=20&cursor=cur_prev_2&direction=prev'
    );

    // No-op when boundary reached
    expect(stepCursorNext(initial, { hasNext: false, nextCursor: null })).toEqual(initial);
    expect(stepCursorPrev(initial, { hasPrev: false, prevCursor: null })).toEqual(initial);
  });
});
