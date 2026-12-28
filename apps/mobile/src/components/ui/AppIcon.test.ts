import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: (spec: Record<string, unknown>) => spec['android'] ?? spec['default'],
  },
}));

vi.mock('react-native-svg', () => {
  const createSvgTag =
    (tag: string) =>
    (props: Record<string, unknown>) => ({
      type: tag,
      props,
    });
  return {
    default: createSvgTag('Svg'),
    Circle: createSvgTag('Circle'),
    Line: createSvgTag('Line'),
    Path: createSvgTag('Path'),
    Polyline: createSvgTag('Polyline'),
  };
});

import type { MainTabParamList } from '../../navigation/navigation.types';
import { APP_ICON_NAMES, AppIcon, type AppIconName } from './AppIcon';

const REQUIRED_ICONS: AppIconName[] = [
  'home',
  'compass',
  'ticket',
  'users',
  'user',
  'search',
  'sliders',
  'sparkles',
  'shield-check',
  'leaf',
  'utensils',
  'map-pin',
  'arrow-right',
  'award',
  'bell',
  'check-circle',
  'chevron-right',
  'chevron-down',
  'heart',
  'x',
  'calendar',
  'layers',
  'menu',
  'star',
  'target',
  'grid',
];

const TAB_ICON_MAP: Record<keyof MainTabParamList, AppIconName> = {
  Discover: 'home',
  Explore: 'compass',
  MyBookings: 'ticket',
  GroupsRewards: 'users',
  Profile: 'user',
};

describe('AppIcon SVG foundation', () => {
  it('supports every required icon name and renders an SVG element', () => {
    expect([...APP_ICON_NAMES]).toEqual(REQUIRED_ICONS);

    for (const name of REQUIRED_ICONS) {
      const element = AppIcon({ name, size: 22, color: '#133822' });
      expect(element).toBeTruthy();
      expect(element.props.width).toBe(22);
      expect(element.props.height).toBe(22);
      expect(element.props.viewBox).toBe('0 0 24 24');
      expect(element.props.children).toBeTruthy();
    }
  });

  it('uses sensible defaults and accessible props when accessibilityLabel is provided', () => {
    const defaultEl = AppIcon({ name: 'leaf' });
    expect(defaultEl.props.width).toBe(20);
    expect(defaultEl.props.height).toBe(20);
    expect(defaultEl.props.accessibilityElementsHidden).toBe(true);

    const labeledEl = AppIcon({ name: 'shield-check', accessibilityLabel: 'Verified farm' });
    expect(labeledEl.props.accessibilityRole).toBe('image');
    expect(labeledEl.props.accessibilityElementsHidden).toBe(false);
  });

  it('maps all five bottom tabs without a Trips tab', () => {
    expect(Object.keys(TAB_ICON_MAP)).toEqual([
      'Discover',
      'Explore',
      'MyBookings',
      'GroupsRewards',
      'Profile',
    ]);
    expect(Object.values(TAB_ICON_MAP)).toEqual(['home', 'compass', 'ticket', 'users', 'user']);
  });
});
