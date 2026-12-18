import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  TTPS_PLATFORM,
  USER_ROLES,
  createDddpProfileSchema,
  createDistrictSchema,
  createFarmDraftSchema,
  farmerRegisterSchema,
  formatDddpCode,
  getTranslations,
  healthResponseSchema,
  pickBilingualText,
  replaceFarmActivitiesSchema,
  resolveLocale,
  updateFarmDetailsSchema,
  updateFarmerProfileSchema,
  validateFarmTransition,
} from './index';
import { en } from './i18n/en';
import { ta } from './i18n/ta';

function collectLeafKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe('@ttps/shared baseline', () => {
  it('exposes the 7 TTPS user roles and supported locales', () => {
    expect(USER_ROLES).toHaveLength(7);
    expect(SUPPORTED_LOCALES).toEqual(['en', 'ta']);
    expect(DEFAULT_LOCALE).toBe('en');
    expect(TTPS_PLATFORM.activePhase).toBe(1);
  });

  it('validates a standard API health response', () => {
    const parsed = healthResponseSchema.safeParse({
      status: 'ok',
      service: 'ttps-api',
      phase: 1,
      timestamp: new Date().toISOString(),
      services: {
        database: 'up',
        redis: 'down',
      },
    });
    expect(parsed.success).toBe(true);
  });

  it('maintains identical translation keys across en and ta dictionaries', () => {
    const enKeys = collectLeafKeys(en as unknown as Record<string, unknown>);
    const taKeys = collectLeafKeys(ta as unknown as Record<string, unknown>);
    expect(taKeys).toEqual(enKeys);
    expect(resolveLocale('ta')).toBe('ta');
    expect(resolveLocale('fr')).toBe('en');
    expect(getTranslations('ta').common.languages.ta).toBe('தமிழ்');
  });

  it('falls back cleanly when bilingual farmer content has only one language', () => {
    expect(pickBilingualText({ en: 'Coconut Grove', ta: null }, 'ta')).toBe('Coconut Grove');
    expect(pickBilingualText({ en: null, ta: 'தென்னந்தோப்பு' }, 'en')).toBe('தென்னந்தோப்பு');
    expect(pickBilingualText({ en: 'Coconut Grove', ta: 'தென்னந்தோப்பு' }, 'ta')).toBe(
      'தென்னந்தோப்பு'
    );
  });

  it('validates bilingual district creation payloads', () => {
    expect(
      createDistrictSchema.safeParse({
        code: 'pollachi',
        nameEn: 'Pollachi',
        nameTa: 'பொள்ளாச்சி',
      }).success
    ).toBe(true);
    expect(
      createDistrictSchema.safeParse({
        code: 'Invalid Code!',
        nameEn: 'Pollachi',
        nameTa: 'பொள்ளாச்சி',
      }).success
    ).toBe(false);
  });

  it('requires terms acceptance and phone or email for farmer registration', () => {
    expect(
      farmerRegisterSchema.safeParse({
        phone: '+919876543210',
        password: 'Password123!',
        displayName: 'Muthu Farms',
        acceptedTerms: false,
      }).success
    ).toBe(false);

    expect(
      farmerRegisterSchema.safeParse({
        password: 'Password123!',
        displayName: 'Muthu Farms',
        acceptedTerms: true,
      }).success
    ).toBe(false);

    expect(
      farmerRegisterSchema.safeParse({
        phone: '+919876543210',
        password: 'Password123!',
        displayName: 'Muthu Farms',
        acceptedTerms: true,
      }).success
    ).toBe(true);

    expect(updateFarmerProfileSchema.safeParse({}).success).toBe(false);
    expect(updateFarmerProfileSchema.safeParse({ displayName: 'Updated Name' }).success).toBe(true);
  });

  it('validates farm draft creation, details updates, and bilingual activity items', () => {
    const validUuid = '11111111-1111-4111-8111-111111111111';
    expect(
      createFarmDraftSchema.safeParse({
        districtId: validUuid,
      }).success
    ).toBe(false);

    expect(
      createFarmDraftSchema.safeParse({
        districtId: validUuid,
        nameTa: 'தாத்தா தோட்டம்',
      }).success
    ).toBe(true);

    expect(
      updateFarmDetailsSchema.safeParse({
        publicContactConsent: true,
      }).success
    ).toBe(false);

    expect(
      updateFarmDetailsSchema.safeParse({
        publicContactPhone: '+919876543210',
        publicContactConsent: true,
      }).success
    ).toBe(true);

    expect(
      replaceFarmActivitiesSchema.safeParse({
        items: [{ nameEn: 'Bullock Cart Ride', nameTa: 'மாட்டு வண்டி சவாரி' }],
      }).success
    ).toBe(true);
  });

  it('enforces only listed farm lifecycle transitions and role/reason rules', () => {
    expect(
      validateFarmTransition({
        fromStatus: 'DRAFT',
        toStatus: 'SUBMITTED',
        actorKind: 'FARMER',
        actorUserId: 'f1',
      }).ok
    ).toBe(true);

    // Farmer cannot skip review to PUBLISHED or APPROVED
    expect(
      validateFarmTransition({
        fromStatus: 'DRAFT',
        toStatus: 'PUBLISHED',
        actorKind: 'FARMER',
        actorUserId: 'f1',
      }).ok
    ).toBe(false);
    expect(
      validateFarmTransition({
        fromStatus: 'SUBMITTED',
        toStatus: 'APPROVED',
        actorKind: 'FARMER',
        actorUserId: 'f1',
      }).ok
    ).toBe(false);

    // Staff needs farm.approve to approve, and reason is required for rejection/correction/suspension
    expect(
      validateFarmTransition({
        fromStatus: 'UNDER_REVIEW',
        toStatus: 'APPROVED',
        actorKind: 'STAFF',
        actorUserId: 's1',
        hasApprovePermission: false,
      }).ok
    ).toBe(false);
    expect(
      validateFarmTransition({
        fromStatus: 'UNDER_REVIEW',
        toStatus: 'REJECTED',
        actorKind: 'ADMIN',
        actorUserId: 'a1',
        reason: '',
      }).ok
    ).toBe(false);

    // Farmer cannot resume an Admin-paused farm
    expect(
      validateFarmTransition({
        fromStatus: 'PAUSED',
        toStatus: 'PUBLISHED',
        actorKind: 'FARMER',
        actorUserId: 'f1',
        pausedByUserId: 'admin-1',
      }).ok
    ).toBe(false);
  });

  it('formats sequential TTPS-DDDP IDs and allows omitting dddpCode for auto-generation', () => {
    expect(formatDddpCode(1)).toBe('TTPS-DDDP-000001');
    expect(formatDddpCode(42)).toBe('TTPS-DDDP-000042');
    expect(formatDddpCode(123456)).toBe('TTPS-DDDP-123456');

    const userId = '11111111-1111-4111-8111-111111111111';
    const districtId = '22222222-2222-4222-8222-222222222222';

    const omitted = createDddpProfileSchema.safeParse({ userId, districtId });
    expect(omitted.success).toBe(true);
    if (omitted.success) expect(omitted.data.dddpCode).toBeUndefined();

    const blank = createDddpProfileSchema.safeParse({ userId, districtId, dddpCode: '   ' });
    expect(blank.success).toBe(true);
    if (blank.success) expect(blank.data.dddpCode).toBeUndefined();

    const tooShort = createDddpProfileSchema.safeParse({ userId, districtId, dddpCode: 'AB' });
    expect(tooShort.success).toBe(false);
  });
});
