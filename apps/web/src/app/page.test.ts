import { getTranslations } from '@ttps/shared';
import { describe, expect, it } from 'vitest';
import { GET } from './api/health/route';

describe('web health & localization', () => {
  it('returns an ok health payload for ttps-web', async () => {
    const response = GET();
    const body = (await response.json()) as { status: string; service: string; phase: number };

    expect(response.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.service).toBe('ttps-web');
    expect(body.phase).toBe(1);
  });

  it('provides localized Tamil and English web copy', () => {
    expect(getTranslations('en').web.title).toContain('TTPS');
    expect(getTranslations('ta').web.title).toContain('தாத்தா தோட்டம்');
  });
});
