import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  decodeKeysetCursor,
  encodeKeysetCursor,
  paginateDateIdKeyset,
  paginateNumberIdInMemory,
} from './cursor-pagination';

interface TestRow extends Record<string, unknown> {
  id: string;
  createdAt: Date;
}

describe('keyset cursor pagination utility', () => {
  it('encodes, decodes, and rejects tampered cursors cleanly', () => {
    const token = encodeKeysetCursor({
      t: 'date',
      k: '2026-12-17T10:00:00.000Z',
      id: '00000000-0000-4000-8000-000000000001',
    });
    expect(decodeKeysetCursor(token)).toEqual({
      v: 1,
      t: 'date',
      k: '2026-12-17T10:00:00.000Z',
      id: '00000000-0000-4000-8000-000000000001',
    });

    expect(() => decodeKeysetCursor('not-valid-json')).toThrow(BadRequestException);
    const badDate = Buffer.from(
      JSON.stringify({ v: 1, t: 'date', k: 'not-a-date', id: 'abc' }),
      'utf8'
    ).toString('base64url');
    expect(() => decodeKeysetCursor(badDate)).toThrow(BadRequestException);
  });

  it('navigates forward and backward losslessly with tied timestamps', async () => {
    const sameTs = new Date('2026-12-17T10:00:00.000Z');
    const dataset: TestRow[] = [
      { id: '00000000-0000-0000-0000-000000000005', createdAt: new Date('2026-12-17T11:00:00.000Z') },
      { id: '00000000-0000-0000-0000-000000000004', createdAt: sameTs },
      { id: '00000000-0000-0000-0000-000000000003', createdAt: sameTs },
      { id: '00000000-0000-0000-0000-000000000002', createdAt: sameTs },
      { id: '00000000-0000-0000-0000-000000000001', createdAt: new Date('2026-12-17T09:00:00.000Z') },
    ];

    const runPage = (opts: { cursor?: string; direction?: 'next' | 'prev'; limit: number }) =>
      paginateDateIdKeyset<TestRow>({
        cursor: opts.cursor,
        direction: opts.direction,
        limit: opts.limit,
        sortOrder: 'desc',
        count: async () => dataset.length,
        findFirst: async ({ where }) => {
          const matches = filterDataset(dataset, where);
          return matches[0] ?? null;
        },
        findMany: async ({ where, orderBy, take, skip }) => {
          const sorted = [...filterDataset(dataset, where)].sort((a, b) => {
            const dir = orderBy[0]?.['createdAt'] === 'asc' ? 1 : -1;
            const timeDiff = (a.createdAt.getTime() - b.createdAt.getTime()) * dir;
            if (timeDiff !== 0) return timeDiff;
            return a.id.localeCompare(b.id) * dir;
          });
          return sorted.slice(skip ?? 0, (skip ?? 0) + take);
        },
      });

    const p1 = await runPage({ limit: 2 });
    expect(p1.items.map((r) => r.id.slice(-1))).toEqual(['5', '4']);
    expect(p1.pagination.hasPrev).toBe(false);
    expect(p1.pagination.hasNext).toBe(true);
    expect(p1.pagination.total).toBe(5);

    const p2 = await runPage({ cursor: p1.pagination.nextCursor!, direction: 'next', limit: 2 });
    expect(p2.items.map((r) => r.id.slice(-1))).toEqual(['3', '2']);
    expect(p2.pagination.hasPrev).toBe(true);
    expect(p2.pagination.hasNext).toBe(true);

    const p3 = await runPage({ cursor: p2.pagination.nextCursor!, direction: 'next', limit: 2 });
    expect(p3.items.map((r) => r.id.slice(-1))).toEqual(['1']);
    expect(p3.pagination.hasPrev).toBe(true);
    expect(p3.pagination.hasNext).toBe(false);

    // Step backward from page 3 -> page 2
    const backTo2 = await runPage({ cursor: p3.pagination.prevCursor!, direction: 'prev', limit: 2 });
    expect(backTo2.items.map((r) => r.id.slice(-1))).toEqual(['3', '2']);
    expect(backTo2.pagination.hasPrev).toBe(true);
    expect(backTo2.pagination.hasNext).toBe(true);

    // Step backward from page 2 -> page 1
    const backTo1 = await runPage({ cursor: backTo2.pagination.prevCursor!, direction: 'prev', limit: 2 });
    expect(backTo1.items.map((r) => r.id.slice(-1))).toEqual(['5', '4']);
    expect(backTo1.pagination.hasPrev).toBe(false);
    expect(backTo1.pagination.hasNext).toBe(true);
  });

  it('paginates aggregated numeric rankings with cursors forward and backward', () => {
    const ranked = [
      { id: 'u1', unsettledPaise: 50000 },
      { id: 'u2', unsettledPaise: 30000 },
      { id: 'u3', unsettledPaise: 30000 },
      { id: 'u4', unsettledPaise: 10000 },
    ];
    const page1 = paginateNumberIdInMemory({
      sortedItems: ranked,
      limit: 2,
      extractNumber: (r) => r.unsettledPaise,
      extractId: (r) => r.id,
    });
    expect(page1.items.map((r) => r.id)).toEqual(['u1', 'u2']);
    expect(page1.pagination.hasNext).toBe(true);

    const page2 = paginateNumberIdInMemory({
      sortedItems: ranked,
      cursor: page1.pagination.nextCursor!,
      direction: 'next',
      limit: 2,
      extractNumber: (r) => r.unsettledPaise,
      extractId: (r) => r.id,
    });
    expect(page2.items.map((r) => r.id)).toEqual(['u3', 'u4']);
    expect(page2.pagination.hasNext).toBe(false);
    expect(page2.pagination.hasPrev).toBe(true);

    const back = paginateNumberIdInMemory({
      sortedItems: ranked,
      cursor: page2.pagination.prevCursor!,
      direction: 'prev',
      limit: 2,
      extractNumber: (r) => r.unsettledPaise,
      extractId: (r) => r.id,
    });
    expect(back.items.map((r) => r.id)).toEqual(['u1', 'u2']);
    expect(back.pagination.hasPrev).toBe(false);
    expect(back.pagination.hasNext).toBe(true);
  });
});

function filterDataset(rows: TestRow[], where: Record<string, unknown>): TestRow[] {
  if (!where || Object.keys(where).length === 0) return rows;
  const orList = where['OR'] as Array<Record<string, unknown>> | undefined;
  if (!orList) return rows;
  return rows.filter((row) =>
    orList.some((clause) => {
      const c = clause['createdAt'];
      if (c && typeof c === 'object' && !(c instanceof Date)) {
        const cmp = c as { lt?: Date; gt?: Date };
        if (cmp.lt) return row.createdAt.getTime() < cmp.lt.getTime();
        if (cmp.gt) return row.createdAt.getTime() > cmp.gt.getTime();
      }
      if (c instanceof Date) {
        const idClause = clause['id'] as { lt?: string; gt?: string } | undefined;
        if (row.createdAt.getTime() !== c.getTime()) return false;
        if (idClause?.lt) return row.id.localeCompare(idClause.lt) < 0;
        if (idClause?.gt) return row.id.localeCompare(idClause.gt) > 0;
      }
      return false;
    })
  );
}
