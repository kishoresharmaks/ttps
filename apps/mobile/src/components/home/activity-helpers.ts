import { SupportedLocale } from '@ttps/shared';
import type { AppIconName } from '../ui';

export type ActivityGroup = 'all' | 'farm-life' | 'heritage' | 'food-nature';

export const ACTIVITY_GROUP_CHIPS: Array<{
  id: ActivityGroup;
  labelEn: string;
  labelTa: string;
}> = [
  { id: 'all', labelEn: 'All', labelTa: 'அனைத்தும்' },
  { id: 'farm-life', labelEn: 'Farm Life', labelTa: 'பண்ணை வாழ்க்கை' },
  { id: 'heritage', labelEn: 'Heritage & Craft', labelTa: 'கைவினை & மரபு' },
  { id: 'food-nature', labelEn: 'Food & Nature', labelTa: 'உணவு & இயற்கை' },
];

export function getActivityIconName(codeOrLabel: string): AppIconName {
  const key = codeOrLabel.toLowerCase();
  if (
    key.includes('cook') ||
    key.includes('patti') ||
    key.includes('samayal') ||
    key.includes('jaggery')
  ) {
    return 'utensils';
  }
  if (
    key.includes('bird') ||
    key.includes('spice') ||
    key.includes('herb') ||
    key.includes('walk')
  ) {
    return 'leaf';
  }
  if (
    key.includes('pottery') ||
    key.includes('clay') ||
    key.includes('palm') ||
    key.includes('weave')
  ) {
    return 'sparkles';
  }
  if (key.includes('cattle') || key.includes('dairy') || key.includes('cow')) {
    return 'heart';
  }
  if (
    key.includes('cart') ||
    key.includes('bullock') ||
    key.includes('harvest') ||
    key.includes('paddy')
  ) {
    return 'compass';
  }
  return 'leaf';
}

export function getActivityGroup(codeOrLabel: string): Exclude<ActivityGroup, 'all'> {
  const key = codeOrLabel.toLowerCase();
  if (
    key.includes('cook') ||
    key.includes('samayal') ||
    key.includes('jaggery') ||
    key.includes('bird') ||
    key.includes('spice') ||
    key.includes('herb')
  ) {
    return 'food-nature';
  }
  if (
    key.includes('pottery') ||
    key.includes('clay') ||
    key.includes('palm') ||
    key.includes('weave') ||
    key.includes('craft') ||
    key.includes('cart')
  ) {
    return 'heritage';
  }
  return 'farm-life';
}

export function formatVerifiedFarmCount(count: number, locale: SupportedLocale): string {
  if (locale === 'ta') {
    return `${count} ${count === 1 ? 'பண்ணை' : 'பண்ணைகள்'}`;
  }
  return `${count} verified ${count === 1 ? 'farm' : 'farms'}`;
}
