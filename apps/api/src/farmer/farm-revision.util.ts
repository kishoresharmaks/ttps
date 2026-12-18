import { BadRequestException } from '@nestjs/common';
import type { Farm, Prisma } from '../../generated/prisma/client';
import { normalizePhone } from '../auth/crypto';

const REVISION_STRING_KEYS = [
  'name',
  'nameTa',
  'ownerRelationship',
  'story',
  'storyTa',
  'description',
  'descriptionTa',
  'address',
  'villageArea',
  'city',
  'taluk',
  'pincode',
  'roadAccessInfo',
  'parkingInfo',
  'diningAreaInfo',
  'farmStaySummary',
] as const;

export function buildSafeRevisionFarmUpdate(
  farm: Pick<
    Farm,
    | 'name'
    | 'nameTa'
    | 'ownerRelationship'
    | 'story'
    | 'storyTa'
    | 'description'
    | 'descriptionTa'
    | 'address'
    | 'villageArea'
    | 'city'
    | 'taluk'
    | 'pincode'
    | 'latitude'
    | 'longitude'
    | 'roadAccessInfo'
    | 'parkingInfo'
    | 'diningAreaInfo'
    | 'farmStaySummary'
    | 'publicContactPhone'
    | 'publicContactWhatsapp'
    | 'publicContactConsent'
    | 'publicContactConsentAt'
    | 'suggestedCapacity'
    | 'categoryCode'
  >,
  payload: Record<string, unknown>
): { safeUpdate: Prisma.FarmUpdateInput; oldValues: Record<string, unknown> } {
  const safeUpdate: Prisma.FarmUpdateInput = {};
  const oldValues: Record<string, unknown> = {};

  for (const key of REVISION_STRING_KEYS) {
    if (key in payload && (typeof payload[key] === 'string' || payload[key] === null)) {
      oldValues[key] = farm[key];
      (safeUpdate as Record<string, unknown>)[key] = payload[key];
    }
  }

  if ('publicContactPhone' in payload) {
    oldValues['publicContactPhone'] = farm.publicContactPhone;
    safeUpdate.publicContactPhone =
      typeof payload['publicContactPhone'] === 'string' && payload['publicContactPhone'].trim()
        ? normalizePhone(payload['publicContactPhone'])
        : null;
  }

  if ('publicContactWhatsapp' in payload) {
    oldValues['publicContactWhatsapp'] = farm.publicContactWhatsapp;
    safeUpdate.publicContactWhatsapp =
      typeof payload['publicContactWhatsapp'] === 'string' &&
      payload['publicContactWhatsapp'].trim()
        ? normalizePhone(payload['publicContactWhatsapp'])
        : null;
  }

  if (typeof payload['publicContactConsent'] === 'boolean') {
    const nextPhone =
      'publicContactPhone' in safeUpdate ? safeUpdate.publicContactPhone : farm.publicContactPhone;
    const nextWhatsapp =
      'publicContactWhatsapp' in safeUpdate
        ? safeUpdate.publicContactWhatsapp
        : farm.publicContactWhatsapp;
    if (payload['publicContactConsent'] && !nextPhone && !nextWhatsapp) {
      throw new BadRequestException({
        code: 'PUBLIC_CONTACT_NUMBER_REQUIRED',
        message: 'Public contact phone or WhatsApp is required before enabling consent',
      });
    }
    oldValues['publicContactConsent'] = farm.publicContactConsent;
    safeUpdate.publicContactConsent = payload['publicContactConsent'];
    safeUpdate.publicContactConsentAt = payload['publicContactConsent']
      ? farm.publicContactConsentAt ?? new Date()
      : null;
  }

  if (typeof payload['suggestedCapacity'] === 'number') {
    oldValues['suggestedCapacity'] = farm.suggestedCapacity;
    safeUpdate.suggestedCapacity = payload['suggestedCapacity'];
  }

  if (
    'latitude' in payload &&
    ((typeof payload['latitude'] === 'number' &&
      Number.isFinite(payload['latitude']) &&
      payload['latitude'] >= -90 &&
      payload['latitude'] <= 90) ||
      payload['latitude'] === null)
  ) {
    oldValues['latitude'] = farm.latitude !== null ? Number(farm.latitude) : null;
    safeUpdate.latitude = payload['latitude'];
  }

  if (
    'longitude' in payload &&
    ((typeof payload['longitude'] === 'number' &&
      Number.isFinite(payload['longitude']) &&
      payload['longitude'] >= -180 &&
      payload['longitude'] <= 180) ||
      payload['longitude'] === null)
  ) {
    oldValues['longitude'] = farm.longitude !== null ? Number(farm.longitude) : null;
    safeUpdate.longitude = payload['longitude'];
  }

  if ('categoryCode' in payload) {
    oldValues['categoryCode'] = farm.categoryCode;
    safeUpdate.categoryCode =
      typeof payload['categoryCode'] === 'string' && payload['categoryCode'].trim()
        ? payload['categoryCode'].trim()
        : null;
  }

  return { safeUpdate, oldValues };
}
