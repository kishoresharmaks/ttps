import { getTranslations } from '@ttps/shared';
import { describe, expect, it } from 'vitest';
import { GET } from './api/health/route';

describe('portal health & localization', () => {
  it('returns an ok health payload for ttps-portal', async () => {
    const response = GET();
    const body = (await response.json()) as { status: string; service: string; phase: number };

    expect(response.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.service).toBe('ttps-portal');
    expect(body.phase).toBe(1);
  });

  it('provides localized Tamil and English portal labels', () => {
    expect(getTranslations('en').portal.routes.farmer).toBe('Farmer Portal');
    expect(getTranslations('ta').portal.routes.farmer).toBe('விவசாயி தளம்');
  });
});
