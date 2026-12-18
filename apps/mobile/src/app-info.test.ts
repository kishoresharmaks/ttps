import { describe, expect, it } from 'vitest';
import { getMobileAppMetadata } from './app-info';

describe('mobile app metadata', () => {
  it('uses shared TTPS Phase 1 metadata and Tamil/English translations', () => {
    const enInfo = getMobileAppMetadata('en');
    const taInfo = getMobileAppMetadata('ta');

    expect(enInfo.name).toBe('TTPS');
    expect(enInfo.activePhase).toBe(1);
    expect(enInfo.defaultLocale).toBe('en');
    expect(enInfo.supportedLocales).toEqual(['en', 'ta']);
    expect(enInfo.translations.mobile.badge).toBe('TTPS Official');
    expect(taInfo.translations.mobile.badge).toBe('TTPS அதிகாரப்பூர்வம்');
  });
});
