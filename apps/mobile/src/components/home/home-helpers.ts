import type { SupportedLocale } from '@ttps/shared';
import type { MobileFarmCardItem } from '../../mobile-api';
import type { AppIconName } from '../ui';

export function getCoverMediaUrl(farm?: MobileFarmCardItem | null): string | null {
  if (!farm || !farm.media.length) return null;
  const cover = farm.media.find((item) => item.isCover && item.url);
  return cover?.url ?? farm.media.find((item) => Boolean(item.url))?.url ?? null;
}

export function selectSpotlightFarm(farms: MobileFarmCardItem[]): MobileFarmCardItem | null {
  if (farms.length === 0) return null;
  return farms.find((farm) => Boolean(getCoverMediaUrl(farm))) ?? farms[0] ?? null;
}

export function getPartnerBrandLabel(farm: MobileFarmCardItem): string | null {
  if (farm.partnerType === 'INDEPENDENT') {
    const brand = farm.partnerBrandName?.trim();
    return brand ? brand : null;
  }
  if (farm.partnerType === 'FRANCHISE') {
    const brand = farm.partnerBrandName?.trim();
    return brand ? brand : 'TTPS Franchise';
  }
  return null;
}

export function getCategoryIconName(categoryCode?: string | null): AppIconName {
  const code = (categoryCode ?? '').toLowerCase();
  if (code.includes('food') || code.includes('dining') || code.includes('samayal')) {
    return 'utensils';
  }
  if (code.includes('stay') || code.includes('home') || code.includes('village')) {
    return 'home';
  }
  if (code.includes('group') || code.includes('school') || code.includes('community')) {
    return 'users';
  }
  if (code.includes('heritage') || code.includes('culture') || code.includes('craft')) {
    return 'sparkles';
  }
  return 'leaf';
}

export interface HomeCopy {
  heroBrand: string;
  heroHeadline: string;
  heroDescription: string;
  heroCta: string;
  heroTrustNote: string;
  groupVisitTitle: string;
  groupVisitDesc: string;
  visitPointsTitle: string;
  visitPointsDesc: string;
  searchHeading: string;
  searchAction: string;
  filterLabel: string;
  filterFarmStay: string;
  filterDining: string;
  filterGroup: string;
  categoriesHeading: string;
  activitiesHeading: string;
  districtsHeading: string;
  spotlightHeading: string;
  spotlightSeeAll: string;
  verifiedLabel: string;
  moreFarmsHeading: string;
  viewFarmCta: string;
  groupSuitableLabel: string;
  bannerEyebrow: string;
  bannerTitle: string;
  bannerDesc: string;
  bannerCta: string;
  whyHeading: string;
  whySubtitle: string;
  pillars: Array<{
    key: string;
    icon: AppIconName;
    title: string;
    description: string;
  }>;
  bookingsTitle: string;
  bookingsDesc: string;
  bookingsCta: string;
}

export const HOME_COPY: Record<SupportedLocale, HomeCopy> = {
  en: {
    heroBrand: 'TTPS • Tamil Nadu',
    heroHeadline: 'Discover the Soul of Village Life',
    heroDescription:
      'Experience authentic farm stays, traditional food and beautiful rural traditions.',
    heroCta: 'Explore Farms',
    heroTrustNote: 'Verified Tamil Nadu farms',
    groupVisitTitle: 'Group Visit',
    groupVisitDesc: 'School, corporate & family visits',
    visitPointsTitle: 'Visit Points',
    visitPointsDesc: 'Track & view loyalty rewards',
    searchHeading: 'Find Your Farm Experience',
    searchAction: 'Search',
    filterLabel: 'All filters',
    filterFarmStay: 'Farm Stay',
    filterDining: 'Village Dining',
    filterGroup: 'Group Suitable',
    categoriesHeading: 'Experience Categories',
    activitiesHeading: 'Popular Farm Activities',
    districtsHeading: 'Live Districts',
    spotlightHeading: 'Featured Verified Farm',
    spotlightSeeAll: 'See all',
    verifiedLabel: 'Verified Farm',
    moreFarmsHeading: 'More Verified Farms',
    viewFarmCta: 'View Farm',
    groupSuitableLabel: 'Group Suitable',
    bannerEyebrow: 'SCHOOL & INSTITUTIONAL',
    bannerTitle: 'Bring Your Group Closer to Nature',
    bannerDesc:
      'Plan meaningful farm visits for schools, colleges, corporate teams, and community groups.',
    bannerCta: 'Explore Group Programs',
    whyHeading: 'Why Choose TTPS',
    whySubtitle: 'Grounded in trust, rural heritage, and direct community partnerships.',
    pillars: [
      {
        key: 'verified',
        icon: 'shield-check',
        title: 'Verified Rural Farms',
        description: 'Every public farm listing is reviewed and approved before going live.',
      },
      {
        key: 'farmers',
        icon: 'leaf',
        title: 'Direct Farmer Support',
        description: 'Connect directly with host farmers and independent local partners.',
      },
      {
        key: 'samayal',
        icon: 'utensils',
        title: 'Authentic Patti Samayal',
        description: 'Enjoy traditional village meals at participating rural farms.',
      },
      {
        key: 'passes',
        icon: 'check-circle',
        title: 'Secure Visit Passes',
        description: 'Confirmed bookings include digital QR gate passes for easy check-in.',
      },
    ],
    bookingsTitle: 'Already have a booking?',
    bookingsDesc: 'View your confirmed visits, QR gate passes, and upcoming farm reservations.',
    bookingsCta: 'View My Bookings',
  },
  ta: {
    heroBrand: 'TTPS • தமிழ்நாடு',
    heroHeadline: 'கிராமிய வாழ்வின் ஆன்மாவை உணருங்கள்',
    heroDescription:
      'உண்மையான பண்ணை தங்குமிடங்கள், பாரம்பரிய உணவு மற்றும் அழகிய கிராமிய மரபுகளை அனுபவிக்கவும்.',
    heroCta: 'பண்ணைகளைக் காண்க',
    heroTrustNote: 'சரிபார்க்கப்பட்ட தமிழ்நாடு பண்ணைகள்',
    groupVisitTitle: 'குழு வருகை',
    groupVisitDesc: 'பள்ளி, நிறுவனம் & குடும்ப வருகைகள்',
    visitPointsTitle: 'வருகைப் புள்ளிகள்',
    visitPointsDesc: 'நம்பிக்கைப் பரிசுகளைக் காண்க',
    searchHeading: 'உங்கள் பண்ணை அனுபவத்தைத் தேடுங்கள்',
    searchAction: 'தேடுக',
    filterLabel: 'அனைத்து வடிகட்டிகள்',
    filterFarmStay: 'பண்ணை தங்குமிடம்',
    filterDining: 'கிராமிய உணவு',
    filterGroup: 'குழு வருகைக்கு ஏற்றது',
    categoriesHeading: 'அனுபவ வகைகள்',
    activitiesHeading: 'பிரபல பண்ணைச் செயல்பாடுகள்',
    districtsHeading: 'செயல்பாட்டிலுள்ள மாவட்டங்கள்',
    spotlightHeading: 'சிறப்பு சரிபார்க்கப்பட்ட பண்ணை',
    spotlightSeeAll: 'அனைத்தும்',
    verifiedLabel: 'சரிபார்க்கப்பட்டது',
    moreFarmsHeading: 'மேலும் சரிபார்க்கப்பட்ட பண்ணைகள்',
    viewFarmCta: 'பண்ணையைக் காண்க',
    groupSuitableLabel: 'குழு வருகைக்கு ஏற்றது',
    bannerEyebrow: 'பள்ளி & நிறுவனப் பயணங்கள்',
    bannerTitle: 'உங்கள் குழுவை இயற்கைக்கு அருகே அழைத்துச் செல்லுங்கள்',
    bannerDesc:
      'பள்ளிகள், கல்லூரிகள், நிறுவன அணிகள் மற்றும் சமூகக் குழுக்களுக்கான பண்ணை வருகைகளைத் திட்டமிடுங்கள்.',
    bannerCta: 'குழு திட்டங்களைக் காண்க',
    whyHeading: 'ஏன் TTPS-ஐ தேர்வு செய்ய வேண்டும்',
    whySubtitle: 'நம்பிக்கை, கிராமிய பாரம்பரியம் மற்றும் நேரடி விவசாயக் கூட்டுறவு.',
    pillars: [
      {
        key: 'verified',
        icon: 'shield-check',
        title: 'சரிபார்க்கப்பட்ட பண்ணைகள்',
        description: 'வெளியிடும் முன் ஒவ்வொரு பண்ணையும் முறையாகச் சரிபார்க்கப்படுகிறது.',
      },
      {
        key: 'farmers',
        icon: 'leaf',
        title: 'விவசாயிகளுக்கு நேரடி ஆதரவு',
        description: 'விவசாயிகள் மற்றும் சுயாதீன உள்ளூர் கூட்டாளர்களுடன் நேரடி இணைப்பு.',
      },
      {
        key: 'samayal',
        icon: 'utensils',
        title: 'அசல் பாட்டி சமையல்',
        description: 'வசதி கொண்ட பண்ணைகளில் பாரம்பரிய கிராமிய உணவுகளை ருசியுங்கள்.',
      },
      {
        key: 'passes',
        icon: 'check-circle',
        title: 'பாதுகாப்பான வருகைச் சீட்டு',
        description: 'உறுதியான முன்பதிவுகளுக்கு எளிதான டிஜிட்டல் QR நுழைவுச் சீட்டு.',
      },
    ],
    bookingsTitle: 'ஏற்கனவே முன்பதிவு செய்துள்ளீர்களா?',
    bookingsDesc: 'உறுதியான வருகைகள், QR நுழைவுச் சீட்டுகள் மற்றும் முன்பதிவுகளைக் காண்க.',
    bookingsCta: 'எனது முன்பதிவுகள்',
  },
};
