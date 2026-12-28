import type { ImageSourcePropType } from 'react-native';
import event90sLifeImg from '../../../assets/home/event-90s-life.jpg';
import event90sSportsImg from '../../../assets/home/event-90s-sports.jpg';
import eventKedaVirundhuImg from '../../../assets/home/event-keda-virundhu.jpg';
import eventVillageFestivalImg from '../../../assets/home/event-village-festival.jpg';
import featureCorporateImg from '../../../assets/home/feature-corporate.jpg';
import featureFamilyImg from '../../../assets/home/feature-family.jpg';
import featureFriendsImg from '../../../assets/home/feature-friends.jpg';
import heroBannerImg from '../../../assets/home/hero-banner.jpg';
import learnKitchenGardenImg from '../../../assets/home/learn-kitchen-garden.jpg';
import learnNaturalImg from '../../../assets/home/learn-natural.jpg';
import learnOrganicImg from '../../../assets/home/learn-organic.jpg';
import learnTrainingImg from '../../../assets/home/learn-training.jpg';
import type { ExploreInitialParams } from '../../screens/ExploreScreen';
import type { AppIconName } from '../ui';

export const HERO_BANNER_IMAGE: ImageSourcePropType = heroBannerImg;

export interface CuratedTileItem {
  id: string;
  labelEn: string;
  labelTa: string;
  image: ImageSourcePropType;
  exploreParams: ExploreInitialParams;
}

export interface HomeCategoryPill {
  id: 'all' | 'farm-stay' | 'events' | 'learn' | 'features';
  labelEn: string;
  labelTa: string;
  icon: AppIconName;
  iconTint: string;
  exploreParams?: ExploreInitialParams;
}

export const HOME_CATEGORY_PILLS: HomeCategoryPill[] = [
  {
    id: 'all',
    labelEn: 'All',
    labelTa: 'அனைத்தும்',
    icon: 'grid',
    iconTint: '#133822',
  },
  {
    id: 'farm-stay',
    labelEn: 'Farm Stay',
    labelTa: 'பண்ணை தங்குமிடம்',
    icon: 'home',
    iconTint: '#C2591E',
    exploreParams: { hasFarmStay: true },
  },
  {
    id: 'events',
    labelEn: 'Events',
    labelTa: 'நிகழ்வுகள்',
    icon: 'calendar',
    iconTint: '#B42318',
    exploreParams: { groupVisitSuitable: true },
  },
  {
    id: 'learn',
    labelEn: 'Learn',
    labelTa: 'கற்றல்',
    icon: 'leaf',
    iconTint: '#2E7D32',
    exploreParams: { search: 'organic' },
  },
  {
    id: 'features',
    labelEn: 'Features',
    labelTa: 'சிறப்பு',
    icon: 'layers',
    iconTint: '#9A5B13',
    exploreParams: { groupVisitSuitable: true },
  },
];

export const FARM_EVENTS_TILES: CuratedTileItem[] = [
  {
    id: 'event-90s-sports',
    labelEn: "90's Sports\nExperience",
    labelTa: '90ஸ் விளையாட்டு\nஅனுபவம்',
    image: event90sSportsImg,
    exploreParams: { search: 'sports' },
  },
  {
    id: 'event-90s-life',
    labelEn: "90's Life\nExperience",
    labelTa: '90ஸ் கிராமிய\nவாழ்க்கை',
    image: event90sLifeImg,
    exploreParams: { search: 'village' },
  },
  {
    id: 'event-keda-virundhu',
    labelEn: 'கெடா விருந்து\n(Keda Virundhu)',
    labelTa: 'கெடா விருந்து\nசிறப்பு உணவு',
    image: eventKedaVirundhuImg,
    exploreParams: { hasDining: true },
  },
  {
    id: 'event-village-festival',
    labelEn: 'Village\nFestival',
    labelTa: 'கிராமிய\nதிருவிழா',
    image: eventVillageFestivalImg,
    exploreParams: { search: 'bullock' },
  },
];

export const LEARN_FARMING_TILES: CuratedTileItem[] = [
  {
    id: 'learn-organic',
    labelEn: 'Organic\nFarming',
    labelTa: 'இயற்கை\nவிவசாயம்',
    image: learnOrganicImg,
    exploreParams: { search: 'organic' },
  },
  {
    id: 'learn-natural',
    labelEn: 'Natural\nFarming',
    labelTa: 'இயற்கை வழி\nபண்ணை',
    image: learnNaturalImg,
    exploreParams: { search: 'millet' },
  },
  {
    id: 'learn-kitchen-garden',
    labelEn: 'Kitchen\nGarden',
    labelTa: 'வீட்டுத்\nதோட்டம்',
    image: learnKitchenGardenImg,
    exploreParams: { search: 'herbal' },
  },
  {
    id: 'learn-training',
    labelEn: 'Hands-on\nFarm Training',
    labelTa: 'நேரடி பண்ணை\nபயிற்சி',
    image: learnTrainingImg,
    exploreParams: { groupVisitSuitable: true },
  },
];

export const SPECIAL_FEATURES_TILES: CuratedTileItem[] = [
  {
    id: 'feature-workation',
    labelEn: 'Work at Farm\n(Workation)',
    labelTa: 'பண்ணையில்\nபணி (Workation)',
    // Remote fallback while image-gen quota resets; replace with local assets/home/feature-workation.jpg when ready.
    image: {
      uri: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=600&q=80',
    },
    exploreParams: { hasFarmStay: true },
  },
  {
    id: 'feature-corporate',
    labelEn: 'Corporate\nEvents',
    labelTa: 'நிறுவன\nநிகழ்வுகள்',
    image: featureCorporateImg,
    exploreParams: { groupVisitSuitable: true },
  },
  {
    id: 'feature-family',
    labelEn: 'Family\nGathering',
    labelTa: 'குடும்ப\nசந்திப்பு',
    image: featureFamilyImg,
    exploreParams: { hasDining: true },
  },
  {
    id: 'feature-friends',
    labelEn: 'Friends\nGet Together',
    labelTa: 'நண்பர்கள்\nசந்திப்பு',
    image: featureFriendsImg,
    exploreParams: { hasFarmStay: true },
  },
];
