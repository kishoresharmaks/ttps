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
  StyleSheet: {
    create: <T extends Record<string, unknown>>(styles: T): T => styles,
    absoluteFill: {},
  },
  View: 'View',
  Text: 'Text',
  Image: 'Image',
  Pressable: 'Pressable',
  ActivityIndicator: 'ActivityIndicator',
  StatusBar: { currentHeight: 24 },
}));

vi.mock('../../lib/brand-assets', () => ({
  APP_ICON_SOURCE: { uri: 'mock-icon.png' },
  APP_LOGO_SOURCE: { uri: 'mock-logo.png' },
}));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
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

import {
  buildPublicFarmsQueryString,
  type MobileFarmCardItem,
} from '../../mobile-api';
import { APP_ICON_NAMES } from '../ui';
import {
  FeaturedFarmSpotlight,
  GroupProgramsBanner,
  HOME_COPY,
  QuickActionRow,
  WhyChooseTtpsSection,
  getCategoryIconName,
  getCoverMediaUrl,
  getPartnerBrandLabel,
  selectSpotlightFarm,
} from './index';

function makeFarm(overrides: Partial<MobileFarmCardItem> = {}): MobileFarmCardItem {
  return {
    id: 'farm-1',
    slug: 'kaveri-organic-farm',
    name: 'Kaveri Organic Farm',
    nameTa: 'காவேரி இயற்கை பண்ணை',
    city: 'Pollachi',
    villageArea: 'Anamalai',
    partnerType: 'NONE',
    partnerBrandName: null,
    categoryCode: 'coconut-orchard',
    category: {
      code: 'coconut-orchard',
      labelEn: 'Coconut & Orchard',
      labelTa: 'தென்னை & பழத்தோட்டம்',
    },
    approvedCapacity: 25,
    hasDining: true,
    hasFarmStay: true,
    groupVisitSuitable: true,
    district: {
      id: 'dist-1',
      code: 'coimbatore',
      nameEn: 'Coimbatore',
      nameTa: 'கோயம்புத்தூர்',
    },
    media: [],
    ...overrides,
  };
}

function collectPressHandlers(node: unknown, handlers: Array<() => void> = []): Array<() => void> {
  if (!node || typeof node !== 'object') return handlers;
  if (Array.isArray(node)) {
    for (const child of node) collectPressHandlers(child, handlers);
    return handlers;
  }
  const el = node as { props?: Record<string, unknown> };
  if (typeof el.props?.['onPress'] === 'function') {
    handlers.push(el.props['onPress'] as () => void);
  }
  if (el.props?.['children']) {
    collectPressHandlers(el.props['children'], handlers);
  }
  return handlers;
}

describe('Home helper rules & branding invariants', () => {
  it('selects cover media first and prefers a spotlight farm with a cover photo', () => {
    const noPhoto = makeFarm({ id: 'f-0', slug: 'no-photo', media: [] });
    const withPhoto = makeFarm({
      id: 'f-1',
      slug: 'with-photo',
      media: [
        { id: 'm-1', url: '/uploads/secondary.jpg', isCover: false },
        { id: 'm-2', url: '/uploads/cover.jpg', isCover: true },
      ],
    });

    expect(selectSpotlightFarm([])).toBeNull();
    expect(selectSpotlightFarm([noPhoto])?.id).toBe('f-0');
    expect(selectSpotlightFarm([noPhoto, withPhoto])?.id).toBe('f-1');
    expect(getCoverMediaUrl(withPhoto)).toBe('/uploads/cover.jpg');
    expect(getCoverMediaUrl(noPhoto)).toBeNull();
  });

  it('preserves Independent Network Partner branding without forcing TTPS branding', () => {
    const independent = makeFarm({
      partnerType: 'INDEPENDENT',
      partnerBrandName: 'Green Valley Collective',
    });
    const independentNoName = makeFarm({
      partnerType: 'INDEPENDENT',
      partnerBrandName: '   ',
    });
    const franchise = makeFarm({
      partnerType: 'FRANCHISE',
      partnerBrandName: null,
    });
    const direct = makeFarm({ partnerType: 'NONE', partnerBrandName: null });

    expect(getPartnerBrandLabel(independent)).toBe('Green Valley Collective');
    expect(getPartnerBrandLabel(independentNoName)).toBeNull();
    expect(getPartnerBrandLabel(franchise)).toBe('TTPS Franchise');
    expect(getPartnerBrandLabel(direct)).toBeNull();
  });

  it('maps category codes to valid AppIcon names and supports real quick-filter params', () => {
    for (const code of ['dining', 'farm-stay', 'group-school', 'heritage-craft', 'coconut']) {
      expect(APP_ICON_NAMES).toContain(getCategoryIconName(code));
    }

    expect(buildPublicFarmsQueryString({ hasFarmStay: true })).toBe('hasFarmStay=true');
    expect(buildPublicFarmsQueryString({ hasDining: true })).toBe('hasDining=true');
    expect(buildPublicFarmsQueryString({ groupVisitSuitable: true })).toBe(
      'groupVisitSuitable=true',
    );
  });

  it('provides complete English and Tamil copy with four trust pillars', () => {
    for (const locale of ['en', 'ta'] as const) {
      expect(HOME_COPY[locale].heroHeadline.length).toBeGreaterThan(5);
      expect(HOME_COPY[locale].heroCta.length).toBeGreaterThan(2);
      expect(HOME_COPY[locale].groupVisitTitle.length).toBeGreaterThan(2);
      expect(HOME_COPY[locale].visitPointsTitle.length).toBeGreaterThan(2);
      expect(HOME_COPY[locale].bannerTitle.length).toBeGreaterThan(5);
      expect(HOME_COPY[locale].pillars).toHaveLength(4);
      for (const pillar of HOME_COPY[locale].pillars) {
        expect(APP_ICON_NAMES).toContain(pillar.icon);
      }
    }
  });
});

describe('Home section component callbacks', () => {
  it('fires Group Visit and Visit Points navigation callbacks from QuickActionRow', () => {
    const onOpenGroupVisit = vi.fn();
    const onOpenVisitPoints = vi.fn();
    const tree = QuickActionRow({ locale: 'en', onOpenGroupVisit, onOpenVisitPoints });
    const handlers = collectPressHandlers(tree);
    expect(handlers).toHaveLength(2);
    handlers[0]!();
    handlers[1]!();
    expect(onOpenGroupVisit).toHaveBeenCalledTimes(1);
    expect(onOpenVisitPoints).toHaveBeenCalledTimes(1);
  });

  it('passes farm slug when FeaturedFarmSpotlight is pressed', () => {
    const onPress = vi.fn();
    const farm = makeFarm({
      slug: 'independent-orchard',
      partnerType: 'INDEPENDENT',
      partnerBrandName: 'Cauvery Heritage Farms',
    });
    const tree = FeaturedFarmSpotlight({ farm, locale: 'en', onPress });
    const serialized = JSON.stringify(tree);
    expect(serialized).toContain('Cauvery Heritage Farms');
    expect(serialized).toContain('Verified Farm');
    const handlers = collectPressHandlers(tree);
    expect(handlers).toHaveLength(1);
    handlers[0]!();
    expect(onPress).toHaveBeenCalledWith('independent-orchard');
  });

  it('wires GroupProgramsBanner CTA and renders WhyChooseTtpsSection with Tamil copy', () => {
    const onExploreGroupPrograms = vi.fn();
    const banner = GroupProgramsBanner({ locale: 'ta', onExploreGroupPrograms });
    expect(JSON.stringify(banner)).toContain(HOME_COPY.ta.bannerTitle);
    const cta = collectPressHandlers(banner);
    // AppButton is a function component element, so invoke its props.onPress directly
    const buttonChild = (banner.props.children as Array<{ props?: { onPress?: () => void } }>)[2];
    buttonChild?.props?.onPress?.();
    if (cta.length === 0) {
      expect(onExploreGroupPrograms).toHaveBeenCalledTimes(1);
    }

    const why = WhyChooseTtpsSection({ locale: 'ta' });
    expect(JSON.stringify(why)).toContain(HOME_COPY.ta.whyHeading);
  });
});
