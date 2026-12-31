import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));

vi.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: (spec: Record<string, unknown>) => spec['android'] ?? spec['default'],
  },
}));

import { buildPublicFarmsQueryString } from '../../mobile-api';
import {
  formatVerifiedFarmCount,
  getActivityGroup,
  getActivityIconName,
} from './activity-helpers';

describe('ActivityCard helpers', () => {
  it('formats singular and plural verified farm counts in EN and TA', () => {
    expect(formatVerifiedFarmCount(1, 'en')).toBe('1 verified farm');
    expect(formatVerifiedFarmCount(8, 'en')).toBe('8 verified farms');
    expect(formatVerifiedFarmCount(1, 'ta')).toBe('1 பண்ணை');
    expect(formatVerifiedFarmCount(5, 'ta')).toBe('5 பண்ணைகள்');
  });

  it('maps activity codes/labels to semantic icons and groups', () => {
    expect(getActivityIconName('patti-samayal Firewood Village Cooking')).toBe('utensils');
    expect(getActivityGroup('patti-samayal Firewood Village Cooking')).toBe('food-nature');
    expect(getActivityIconName('pottery-craft Village Pottery')).toBe('sparkles');
    expect(getActivityGroup('pottery-craft Village Pottery')).toBe('heritage');
    expect(getActivityIconName('bird-watching Morning Bird Watching')).toBe('leaf');
    expect(getActivityGroup('paddy-harvest Harvest Experience')).toBe('farm-life');
  });

  it('serializes activityId and activityCode into public farms query string', () => {
    const qs = buildPublicFarmsQueryString({
      activityId: 'cdbfe4d7-6904-46a5-af7c-78d54528926a',
      districtId: '11111111-1111-4111-8111-111111111111',
      hasFarmStay: true,
    });
    expect(qs).toContain('activityId=cdbfe4d7-6904-46a5-af7c-78d54528926a');
    expect(qs).toContain('districtId=11111111-1111-4111-8111-111111111111');
    expect(qs).toContain('hasFarmStay=true');

    const codeQs = buildPublicFarmsQueryString({ activityCode: 'bullock-cart' });
    expect(codeQs).toBe('activityCode=bullock-cart');
  });
});
