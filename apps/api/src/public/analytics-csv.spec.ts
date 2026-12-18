import { describe, expect, it } from 'vitest';
import { escapeAnalyticsCsvCell } from './analytics-csv';

describe('analytics CSV cell escaping', () => {
  it('quotes values and neutralizes spreadsheet formulas', () => {
    expect(escapeAnalyticsCsvCell('farm, "quoted"')).toBe('"farm, ""quoted"""');
    expect(escapeAnalyticsCsvCell('=SUM(A1:A2)')).toBe("\"'=SUM(A1:A2)\"");
    expect(escapeAnalyticsCsvCell('  @cmd')).toBe("\"'  @cmd\"");
  });
});
