import { describe, expect, it } from 'vitest';
import { computeRevenueBarWidth, summarizeRevenueTrend } from './RevenueTrendChart';

describe('RevenueTrendChart helpers', () => {
  it('computes safe bounded percentage widths for zero and positive values', () => {
    expect(computeRevenueBarWidth(0, 10_000)).toBe(0);
    expect(computeRevenueBarWidth(10, 10_000)).toBe(2);
    expect(computeRevenueBarWidth(5_000, 10_000)).toBe(50);
    expect(computeRevenueBarWidth(10_000, 10_000)).toBe(100);
    expect(computeRevenueBarWidth(20_000, 10_000)).toBe(100);
  });

  it('reconciles trend totals across daily series points', () => {
    const totals = summarizeRevenueTrend([
      {
        date: '2026-12-16',
        bookingCount: 2,
        grossPaidPaise: 220_000,
        platformEarnedPaise: 22_000,
        poaPendingPaise: 5_000,
        hostNetPaise: 170_000,
      },
      {
        date: '2026-12-17',
        bookingCount: 1,
        grossPaidPaise: 110_000,
        platformEarnedPaise: 11_000,
        poaPendingPaise: 0,
        hostNetPaise: 95_000,
      },
    ]);
    expect(totals).toEqual({
      bookingCount: 3,
      grossPaidPaise: 330_000,
      platformEarnedPaise: 33_000,
      poaPendingPaise: 5_000,
      hostNetPaise: 265_000,
    });
  });
});
