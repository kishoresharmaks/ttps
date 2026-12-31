/* global process, console */

import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Pool } = require('pg');

const rootEnv = path.resolve(import.meta.dirname, '../../../.env');
if (existsSync(rootEnv) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnv);
}

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error('DATABASE_URL is not set');
}

const DISTRICTS = [
  { code: 'coimbatore', nameEn: 'Coimbatore', nameTa: 'கோயம்புத்தூர்' },
  { code: 'salem', nameEn: 'Salem', nameTa: 'சேலம்' },
  { code: 'madurai', nameEn: 'Madurai', nameTa: 'மதுரை' },
  { code: 'thanjavur', nameEn: 'Thanjavur', nameTa: 'தஞ்சாவூர்' },
  { code: 'erode', nameEn: 'Erode', nameTa: 'ஈரோடு' },
  { code: 'nilgiris', nameEn: 'The Nilgiris', nameTa: 'நீலகிரி' },
  { code: 'kanyakumari', nameEn: 'Kanyakumari', nameTa: 'கன்னியாகுமரி' },
  { code: 'dindigul', nameEn: 'Dindigul', nameTa: 'திண்டுக்கல்' },
  { code: 'tirunelveli', nameEn: 'Tirunelveli', nameTa: 'திருநெல்வேலி' },
  { code: 'chennai', nameEn: 'Chennai', nameTa: 'சென்னை' },
];

const DEMO_FARMS = [
  {
    slug: 'demo-marudham-coconut-grove',
    districtCode: 'coimbatore',
    partnerType: 'NONE',
    partnerBrandName: null,
    categoryCode: 'COCONUT_ORCHARD',
    name: 'Marudham Coconut & Jaggery Grove',
    nameTa: 'மருதம் தென்னை & வெல்லப் பண்ணை',
    description: 'Walk shaded coconut alleys, taste fresh neera and firewood-cooked Kongu lunch with the host family.',
    descriptionTa: 'நிழல் தென்னைத் தோப்பில் நடைப்பயணம் செய்து கொங்கு பாரம்பரிய மதிய உணவைச் சுவையுங்கள்.',
    story: 'Three generations tending 18 acres of organic coconut and intercropped banana in the Western Ghats foothills.',
    storyTa: 'மேற்கு தொடர்ச்சி மலை அடிவாரத்தில் மூன்று தலைமுறையாக இயற்கை தென்னை விவசாயம்.',
    city: 'Pollachi',
    villageArea: 'Vellalapalayam',
    lat: 10.6609,
    lng: 77.0048,
    hasDining: true,
    hasFarmStay: true,
    capacity: 30,
    imageUrl: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80',
    phone: '9840010001',
    activities: [
      ['Coconut Grove Guided Walk', 'தென்னைத் தோப்பு நடைப்பயணம்'],
      ['Traditional Jaggery Making', 'பாரம்பரிய வெல்லம் தயாரிப்பு'],
    ],
    facilities: [
      ['Shaded Thinnai Dining Hall', 'நிழல் திண்ணை உணவகம்'],
      ['Clean Restrooms & Parking', 'சுத்தமான கழிப்பறை & வாகன நிறுத்தம்'],
    ],
    foods: [
      ['Kongu Chicken / Veg Kuzhambu', 'கொங்கு நாட்டு குழம்பு'],
      ['Fresh Tender Coconut & Elaneer Payasam', 'இளநீர் பாயசம்'],
    ],
    experiences: [
      { titleEn: 'Coconut Walk & Kongu Feast', titleTa: 'தோப்பு நடை & கொங்கு விருந்து', pricePaise: 65000, durationMin: 180, maxGuests: 25, category: 'FARM_VISIT' },
      { titleEn: 'Overnight Thinnai Farm Stay', titleTa: 'இரவு திண்ணை பண்ணைத் தங்குமிடம்', pricePaise: 240000, durationMin: 1440, maxGuests: 12, category: 'FARM_STAY' },
    ],
  },
  {
    slug: 'demo-yercaud-mango-valley',
    districtCode: 'salem',
    partnerType: 'INDEPENDENT',
    partnerBrandName: 'Salem Orchard Collective',
    categoryCode: 'ORCHARD',
    name: 'Malgova Mango Valley Farm',
    nameTa: 'மல்கோவா மாம்பழப் பள்ளத்தாக்கு பண்ணை',
    description: 'Seasonal mango tasting, hillside orchard trails, and wood-fired village breakfast overlooking Salem valley.',
    descriptionTa: 'மல்கோவா மாம்பழச் சுவைப்பு மற்றும் சேலம் பள்ளத்தாக்கு இயற்கைக் காட்சிகள்.',
    story: 'An independent family orchard conserving heirloom Salem mango varieties without synthetic sprays.',
    storyTa: 'பாரம்பரிய சேலம் மாம்பழ வகைகளைப் பாதுகாக்கும் குடும்பப் பண்ணை.',
    city: 'Yercaud Foothills',
    villageArea: 'Karumanthurai',
    lat: 11.7753,
    lng: 78.2093,
    hasDining: true,
    hasFarmStay: false,
    capacity: 25,
    imageUrl: 'https://images.unsplash.com/photo-1464226184884-fa280b87c399?auto=format&fit=crop&w=1200&q=80',
    phone: '9840010002',
    activities: [
      ['Heirloom Mango Orchard Tour', 'பாரம்பரிய மாந்தோப்பு சுற்றுலா'],
      ['Natural Composting Workshop', 'இயற்கை உரம் தயாரிப்பு'],
    ],
    facilities: [
      ['Open-Air Verandah Seating', 'திறந்தவெளி திண்ணை'],
      ['Kids Play Lawn', 'குழந்தைகள் விளையாட்டுப் புல்வெளி'],
    ],
    foods: [
      ['Ragi Kali & Country Tomato Chutney', 'ராகி களி & தக்காளி சட்னி'],
      ['Fresh Mango Lassi', 'மாம்பழ லஸ்ஸி'],
    ],
    experiences: [
      { titleEn: 'Orchard Walk & Village Breakfast', titleTa: 'தோப்பு நடை & காலை உணவு', pricePaise: 55000, durationMin: 150, maxGuests: 20, category: 'FARM_VISIT' },
      { titleEn: 'School Orchard Learning Day', titleTa: 'பள்ளி மாணவர் தோப்பு கல்வி நாள்', pricePaise: 45000, durationMin: 240, maxGuests: 30, category: 'GROUP_PROGRAM' },
    ],
  },
  {
    slug: 'demo-vaigai-jasmine-homestead',
    districtCode: 'madurai',
    partnerType: 'NONE',
    partnerBrandName: null,
    categoryCode: 'FLOWER_FARM',
    name: 'Vaigai Malli & Paddy Homestead',
    nameTa: 'வைகை மல்லி & நெல் பண்ணை',
    description: 'Dawn Madurai jasmine picking, flower garland weaving, and banana-leaf Patti Samayal feast.',
    descriptionTa: 'அதிகாலை மதுரை மல்லிகைப் பறிப்பு மற்றும் வாழை இலை பாட்டி சமையல் விருந்து.',
    story: 'Run by Lakshmi Patti and her sons along the fertile Vaigai basin near Alagar Kovil.',
    storyTa: 'அழகர் கோவில் அருகே வைகைப் படுகையில் லட்சுமி பாட்டி நடத்தும் பண்ணை.',
    city: 'Melur',
    villageArea: 'Alagar Kovil Road',
    lat: 10.0291,
    lng: 78.3382,
    hasDining: true,
    hasFarmStay: true,
    capacity: 28,
    imageUrl: 'https://images.unsplash.com/photo-1501004318641-b39e6451bec6?auto=format&fit=crop&w=1200&q=80',
    phone: '9840010003',
    activities: [
      ['Dawn Jasmine Harvesting', 'அதிகாலை மல்லி பறிப்பு'],
      ['Flower Garland Weaving', 'மல்லிகை மாலை கட்டும் பயிற்சி'],
    ],
    facilities: [
      ['Courtyard Dining Pavilion', 'முற்றத்து உணவகம்'],
      ['Family Guest Cottages', 'குடும்பத் தங்குமிடம்'],
    ],
    foods: [
      ['Madurai Millet Biryani', 'மதுரை சிறுதானிய பிரியாணி'],
      ['Jigarthanda & Palm Jaggery Sweet', 'ஜிகர்தண்டா & கருப்பட்டி இனிப்பு'],
    ],
    experiences: [
      { titleEn: 'Malli Harvest & Banana-Leaf Lunch', titleTa: 'மல்லி அறுவடை & வாழை இலை உணவு', pricePaise: 70000, durationMin: 210, maxGuests: 24, category: 'FARM_VISIT' },
      { titleEn: 'Village Courtyard Weekend Stay', titleTa: 'கிராமிய முற்றத் தங்குமிடம்', pricePaise: 220000, durationMin: 1440, maxGuests: 10, category: 'FARM_STAY' },
    ],
  },
  {
    slug: 'demo-cauvery-delta-paddy-farm',
    districtCode: 'thanjavur',
    partnerType: 'INDEPENDENT',
    partnerBrandName: 'Delta Heritage Farms',
    categoryCode: 'PADDY_HOMESTEAD',
    name: 'Cauvery Delta Heritage Paddy Farm',
    nameTa: 'காவிரி டெல்டா பாரம்பரிய நெல் பண்ணை',
    description: 'Traditional bullock-cart ride, heritage rice nurseries, and slow-cooked Thanjavur temple-style meal.',
    descriptionTa: 'மாட்டு வண்டி சவாரி, பாரம்பரிய நெல் வகைகள் மற்றும் தஞ்சை மதிய விருந்து.',
    story: 'Preserving 14 heirloom rice varieties including Karuppu Kavuni and Mappillai Samba in the Cauvery delta.',
    storyTa: 'கருப்பு கவுனி, மாப்பிள்ளை சம்பா உள்ளிட்ட 14 பாரம்பரிய நெல் வகைகள் பாதுகாப்பு.',
    city: 'Kumbakonam',
    villageArea: 'Swamimalai',
    lat: 10.9574,
    lng: 79.3279,
    hasDining: true,
    hasFarmStay: true,
    capacity: 35,
    imageUrl: 'https://images.unsplash.com/photo-1500937386664-56d1dfef3854?auto=format&fit=crop&w=1200&q=80',
    phone: '9840010004',
    activities: [
      ['Bullock Cart Village Ride', 'மாட்டு வண்டி கிராமச் சவாரி'],
      ['Heritage Rice Seed Walk', 'பாரம்பரிய நெல் விதை அறிமுகம்'],
    ],
    facilities: [
      ['Riverbank Picnic Shade', 'ஆற்றங்கரை நிழல் மண்டபம்'],
      ['Farmhouse Suites', 'பண்ணை வீட்டு அறைகள்'],
    ],
    foods: [
      ['Thanjavur Sambar & Karuppu Kavuni Rice', 'தஞ்சை சாம்பார் & கருப்பு கவுனி'],
      ['Filter Kaapi & Adhirasam', 'ஃபில்டர் காபி & அதிரசம்'],
    ],
    experiences: [
      { titleEn: 'Delta Paddy Walk & Feast', titleTa: 'டெல்டா நெல் நடை & விருந்து', pricePaise: 75000, durationMin: 240, maxGuests: 30, category: 'FARM_VISIT' },
      { titleEn: 'Heritage Delta Overnight Stay', titleTa: 'டெல்டா இரவுப் பண்ணைத் தங்குமிடம்', pricePaise: 260000, durationMin: 1440, maxGuests: 12, category: 'FARM_STAY' },
    ],
  },
  {
    slug: 'demo-bhavani-turmeric-farm',
    districtCode: 'erode',
    partnerType: 'NONE',
    partnerBrandName: null,
    categoryCode: 'ORGANIC_FARM',
    name: 'Bhavani Organic Turmeric & Dairy Farm',
    nameTa: 'பவானி இயற்கை மஞ்சள் & பால் பண்ணை',
    description: 'Discover Erode GI turmeric cultivation, native Kangeyam cattle care, and fresh buttermilk farm lunch.',
    descriptionTa: 'ஈரோடு மஞ்சள் சாகுபடி, காங்கேயம் மாடுகள் பராமரிப்பு மற்றும் மோர் விருந்து.',
    story: 'A sustainable mixed farm powered by biogas and native cattle along the Bhavani canal.',
    storyTa: 'பவானி வாய்க்கால் அருகே இயற்கை எரு மற்றும் நாட்டு மாடுகளுடன் இயங்கும் பண்ணை.',
    city: 'Gobichettipalayam',
    villageArea: 'Kallipatti',
    lat: 11.4549,
    lng: 77.4422,
    hasDining: true,
    hasFarmStay: false,
    capacity: 24,
    imageUrl: 'https://images.unsplash.com/photo-1592982537447-7440770cbfc9?auto=format&fit=crop&w=1200&q=80',
    phone: '9840010005',
    activities: [
      ['Turmeric Curing Demo', 'மஞ்சள் பதப்படுத்தும் விளக்கம்'],
      ['Native Cattle Feeding', 'நாட்டு மாடுகள் உணவளிப்பு'],
    ],
    facilities: [
      ['Farm-to-Table Shed', 'பண்ணை உணவுக் கூடம்'],
      ['Fresh Produce Counter', 'இயற்கை விளைபொருள் மையம்'],
    ],
    foods: [
      ['Spiced Buttermilk & Millet Sadham', 'மசாலா மோர் & சிறுதானிய சாதம்'],
      ['Turmeric Herbal Kashayam', 'மஞ்சள் மூலிகைக் கஷாயம்'],
    ],
    experiences: [
      { titleEn: 'Turmeric & Dairy Morning Visit', titleTa: 'மஞ்சள் & பால் பண்ணை காலைப் பயணம்', pricePaise: 50000, durationMin: 150, maxGuests: 20, category: 'FARM_VISIT' },
      { titleEn: 'Organic Soil Workshop', titleTa: 'இயற்கை மண் வளப் பயிற்சி', pricePaise: 65000, durationMin: 180, maxGuests: 24, category: 'GROUP_PROGRAM' },
    ],
  },
  {
    slug: 'demo-nilgiris-mist-tea-estate',
    districtCode: 'nilgiris',
    partnerType: 'INDEPENDENT',
    partnerBrandName: 'Blue Mountains Tea Guild',
    categoryCode: 'TEA_ESTATE',
    name: 'Kundah Mist Organic Tea & Spice Garden',
    nameTa: 'குந்தா பனி தேயிலை & மசாலாத் தோட்டம்',
    description: 'Walk misty highland tea slopes, pluck two-leaves-and-a-bud, and enjoy freshly brewed orthodox tea.',
    descriptionTa: 'நீலகிரி பனி தேயிலைச் சரிவுகளில் நடந்து, புதிய தேயிலைத் தேநீரைச் சுவையுங்கள்.',
    story: 'High-altitude smallholders cultivating orthodox tea, wild honey, and mountain carrots at 6,200 ft.',
    storyTa: '6,200 அடி உயரத்தில் இயற்கை தேயிலை மற்றும் காட்டுத் தேன் வளர்க்கும் சிறு விவசாயிகள்.',
    city: 'Coonoor',
    villageArea: 'Kundah Valley',
    lat: 11.353,
    lng: 76.7959,
    hasDining: true,
    hasFarmStay: true,
    capacity: 20,
    imageUrl: 'https://images.unsplash.com/photo-1564890369478-c89ca6d9cde9?auto=format&fit=crop&w=1200&q=80',
    phone: '9840010006',
    activities: [
      ['Tea Plucking & Tasting', 'தேயிலை பறிப்பு & சுவைப்பு'],
      ['Highland Spice Trail', 'மலை மசாலா நடைப்பயணம்'],
    ],
    facilities: [
      ['Mountain View Tea Deck', 'மலைக்காட்சி தேநீர் தளம்'],
      ['Cozy Timber Rooms', 'மர அறைத் தங்குமிடம்'],
    ],
    foods: [
      ['Badaga Traditional Feast', 'படகா பாரம்பரிய உணவு'],
      ['Single-Estate Orthodox Tea', 'இயற்கை மலைத் தேநீர்'],
    ],
    experiences: [
      { titleEn: 'Tea Estate Walk & Tasting', titleTa: 'தேயிலைத் தோட்ட நடை & சுவைப்பு', pricePaise: 85000, durationMin: 180, maxGuests: 18, category: 'FARM_VISIT' },
      { titleEn: 'Misty Hill Cabin Stay', titleTa: 'பனி மலைக் குடில் தங்குமிடம்', pricePaise: 320000, durationMin: 1440, maxGuests: 8, category: 'FARM_STAY' },
    ],
  },
  {
    slug: 'demo-nanjil-rubber-spice-farm',
    districtCode: 'kanyakumari',
    partnerType: 'NONE',
    partnerBrandName: null,
    categoryCode: 'SPICE_GARDEN',
    name: 'Nanjil Tropical Spice & Clove Farm',
    nameTa: 'நாஞ்சில் வெப்பமண்டல மசாலா & கிராம்பு பண்ணை',
    description: 'Explore lush clove, nutmeg, black pepper, and jackfruit groves near the Western Ghats.',
    descriptionTa: 'கிராம்பு, ஜாதிக்காய், மிளகு மற்றும் பலாப் பழத் தோட்டங்களைச் சுற்றிப் பாருங்கள்.',
    story: 'Bordering the lush hills of Kanyakumari, this homestead grows organic spices watered by natural springs.',
    storyTa: 'இயற்கை நீரூற்றுகளுடன் வளர்க்கப்படும் கன்னியாகுமரி மசாலாத் தோட்டம்.',
    city: 'Marthandam',
    villageArea: 'Pechiparai Road',
    lat: 8.3081,
    lng: 77.2244,
    hasDining: true,
    hasFarmStay: false,
    capacity: 22,
    imageUrl: 'https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?auto=format&fit=crop&w=1200&q=80',
    phone: '9840010007',
    activities: [
      ['Spice Garden Discovery Walk', 'மசாலாத் தோட்ட அறிமுகம்'],
      ['Wild Honey Harvesting Talk', 'காட்டுத் தேன் சேகரிப்பு விளக்கம்'],
    ],
    facilities: [
      ['Bamboo Gazebo Dining', 'மூங்கில் குடில் உணவகம்'],
      ['Spring Water Footbath', 'நீரூற்று ஓய்வெடுக்கும் பகுதி'],
    ],
    foods: [
      ['Nanjil Tapioca & Coconut Curry', 'நாஞ்சில் மரவள்ளி & தேங்காய் குழம்பு'],
      ['Jackfruit Fritters & Honey Tea', 'பலாப்பழப் பணியாரம் & தேன் தேநீர்'],
    ],
    experiences: [
      { titleEn: 'Tropical Spice Trail & Lunch', titleTa: 'மசாலா நடை & மதிய உணவு', pricePaise: 60000, durationMin: 180, maxGuests: 20, category: 'FARM_VISIT' },
      { titleEn: 'Beekeeping & Honey Session', titleTa: 'தேனீ வளர்ப்புப் பயிற்சி', pricePaise: 55000, durationMin: 120, maxGuests: 16, category: 'GROUP_PROGRAM' },
    ],
  },
  {
    slug: 'demo-sirumalai-banana-coffee-farm',
    districtCode: 'dindigul',
    partnerType: 'INDEPENDENT',
    partnerBrandName: 'Sirumalai Eco Growers',
    categoryCode: 'ORCHARD',
    name: 'Sirumalai Hill Banana & Coffee Farm',
    nameTa: 'சிறுமலை வாழை & காபி பண்ணை',
    description: 'Taste GI-tagged Sirumalai hill bananas, shade-grown coffee, and homemade pepper rasam in cool hill air.',
    descriptionTa: 'சிறுமலை வாழைப்பழம், நிழல் காபி மற்றும் மிளகு ரசம் மதிய உணவைச் சுவையுங்கள்.',
    story: 'A shade-grown forest farm protecting native bird habitats alongside organic coffee and hill banana.',
    storyTa: 'பறவைகள் வாழ்விடத்தைப் பாதுகாக்கும் இயற்கை காபி & மலை வாழைப் பண்ணை.',
    city: 'Sirumalai',
    villageArea: 'Pazhaiya Oor',
    lat: 10.1973,
    lng: 77.9971,
    hasDining: true,
    hasFarmStay: true,
    capacity: 20,
    imageUrl: 'https://images.unsplash.com/photo-1500595046743-cd271d694d30?auto=format&fit=crop&w=1200&q=80',
    phone: '9840010008',
    activities: [
      ['Shade Coffee Roasting Demo', 'காபி வறுக்கும் பயிற்சி'],
      ['Morning Bird Watching Walk', 'காலைப் பறவைகள் கவனிப்பு'],
    ],
    facilities: [
      ['Forest Edge Dining Deck', 'வன ஓர உணவகம்'],
      ['Solar Hill Cabins', 'சூரிய சக்தி மலைக் குடில்கள்'],
    ],
    foods: [
      ['Sirumalai Pepper Rasam Meal', 'சிறுமலை மிளகு ரச உணவு'],
      ['Roasted Estate Filter Coffee', 'பண்ணைக் காபி'],
    ],
    experiences: [
      { titleEn: 'Hill Banana & Coffee Trail', titleTa: 'மலை வாழை & காபி பயணம்', pricePaise: 70000, durationMin: 180, maxGuests: 18, category: 'FARM_VISIT' },
      { titleEn: 'Eco Hill Farm Overnight', titleTa: 'மலைப் பண்ணை இரவுத் தங்குமிடம்', pricePaise: 250000, durationMin: 1440, maxGuests: 10, category: 'FARM_STAY' },
    ],
  },
  {
    slug: 'demo-tamirabarani-palm-farm',
    districtCode: 'tirunelveli',
    partnerType: 'NONE',
    partnerBrandName: null,
    categoryCode: 'PADDY_HOMESTEAD',
    name: 'Tamirabarani Riverbank Palm & Paddy Farm',
    nameTa: 'தாமிரபரணி பனை & நெல் பண்ணை',
    description: 'Walk along palm-lined river fields, taste warm karupatti halwa, and learn traditional palm-leaf craft.',
    descriptionTa: 'பனை மரங்கள் சூழ்ந்த ஆற்றங்கரை வயல்களில் நடந்து கருப்பட்டி அல்வா சுவையுங்கள்.',
    story: 'Situated along the perennial Tamirabarani river, blending paddy farming with palmyra conservation.',
    storyTa: 'தாமிரபரணி ஆற்றங்கரையில் நெல் விவசாயமும் பனைப் பாதுகாப்பும் இணைந்த பண்ணை.',
    city: 'Ambasamudram',
    villageArea: 'Kallidaikurichi',
    lat: 8.6951,
    lng: 77.4563,
    hasDining: true,
    hasFarmStay: false,
    capacity: 26,
    imageUrl: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80&sat=-15',
    phone: '9840010009',
    activities: [
      ['Palm-Leaf Weaving Craft', 'பனையோலைக் கைவினைப் பயிற்சி'],
      ['Riverbank Canal Walk', 'ஆற்றங்கரை வாய்க்கால் நடை'],
    ],
    facilities: [
      ['Mandapam Group Seating', 'மண்டபம் குழு இருக்கை'],
      ['Fresh Palm Drink Kiosk', 'பதநீர் அருந்தகம்'],
    ],
    foods: [
      ['Tirunelveli Sodhi & Appam', 'திருநெல்வேலி சொதி & ஆப்பம்'],
      ['Karupatti Halwa', 'கருப்பட்டி அல்வா'],
    ],
    experiences: [
      { titleEn: 'Palm Craft & Riverbank Feast', titleTa: 'பனைக் கலை & ஆற்றங்கரை விருந்து', pricePaise: 58000, durationMin: 180, maxGuests: 24, category: 'FARM_VISIT' },
      { titleEn: 'Community Group Farm Day', titleTa: 'சமூகக் குழுப் பண்ணை நாள்', pricePaise: 42000, durationMin: 240, maxGuests: 30, category: 'GROUP_PROGRAM' },
    ],
  },
  {
    slug: 'demo-coromandel-urban-organic-farm',
    districtCode: 'chennai',
    partnerType: 'INDEPENDENT',
    partnerBrandName: 'Green Sprout Urban Farms',
    categoryCode: 'ORGANIC_FARM',
    name: 'Coromandel Coastal Organic Farm',
    nameTa: 'கோரமண்டல் கடலோர இயற்கை பண்ணை',
    description: 'Easy weekend escape from Chennai with raised-bed vegetable harvesting, millet baking, and kids farming.',
    descriptionTa: 'சென்னையிலிருந்து எளிதான வார இறுதிப் பயணம் — காய்கறி அறுவடை & குழந்தைகளுக்கான பண்ணை.',
    story: 'A weekend learning farm helping city families reconnect with soil, seeds, and seasonal greens.',
    storyTa: 'நகரக் குடும்பங்கள் மண்ணையும் விதைகளையும் அறிய உதவும் வார இறுதிப் பண்ணை.',
    city: 'Kovalam ECR',
    villageArea: 'Muttukadu',
    lat: 12.8012,
    lng: 80.2414,
    hasDining: true,
    hasFarmStay: false,
    capacity: 30,
    imageUrl: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=1200&q=80',
    phone: '9840010010',
    activities: [
      ['Raised-Bed Harvest Basket', 'காய்கறி அறுவடை அனுபவம்'],
      ['Kids Seed-Ball Making', 'குழந்தைகள் விதைப்பந்து உருவாக்கம்'],
    ],
    facilities: [
      ['Shaded Workshop Pergola', 'நிழல் பயிற்சிக் கூடம்'],
      ['Organic Farm Store', 'இயற்கை அங்காடி'],
    ],
    foods: [
      ['Coastal Millet Thali', 'கடலோர சிறுதானியத் தாலி'],
      ['Nannari Sarbath', 'நன்னாரி சர்பத்'],
    ],
    experiences: [
      { titleEn: 'Weekend Harvest & Farm Lunch', titleTa: 'வார இறுதி அறுவடை & உணவு', pricePaise: 65000, durationMin: 180, maxGuests: 25, category: 'FARM_VISIT' },
      { titleEn: 'Corporate Wellness Farm Retreat', titleTa: 'நிறுவன நலவாழ்வுப் பண்ணை நாள்', pricePaise: 95000, durationMin: 300, maxGuests: 30, category: 'GROUP_PROGRAM' },
    ],
  },
];

async function run() {
  const pool = new Pool({ connectionString: DATABASE_URL });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Ensure all 10 districts exist and are LIVE
    const districtIds = new Map();
    for (const d of DISTRICTS) {
      const res = await client.query(
        `INSERT INTO districts (id, code, name_en, name_ta, state, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 'LIVE', NOW(), NOW())
         ON CONFLICT (code) DO UPDATE
           SET name_en = EXCLUDED.name_en,
               name_ta = EXCLUDED.name_ta,
               state = 'LIVE',
               updated_at = NOW()
         RETURNING id`,
        [crypto.randomUUID(), d.code, d.nameEn, d.nameTa],
      );
      districtIds.set(d.code, res.rows[0].id);
    }

    // 2. Look up existing owner users
    const usersRes = await client.query(
      `SELECT id, email FROM users WHERE email IN ('farmer@ttps.local', 'partner@ttps.local', 'admin@ttps.local')`,
    );
    const userByEmail = new Map(usersRes.rows.map((r) => [r.email, r.id]));
    const farmerUserId = userByEmail.get('farmer@ttps.local');
    const partnerUserId = userByEmail.get('partner@ttps.local') ?? farmerUserId;
    const adminUserId = userByEmail.get('admin@ttps.local') ?? null;

    if (!farmerUserId) {
      throw new Error('Expected farmer@ttps.local to exist in users table');
    }

    const baseDate = new Date();
    baseDate.setUTCHours(0, 0, 0, 0);

    let seededCount = 0;

    for (const f of DEMO_FARMS) {
      const districtId = districtIds.get(f.districtCode);
      const ownerId = f.partnerType === 'INDEPENDENT' ? partnerUserId : farmerUserId;

      const farmRes = await client.query(
        `INSERT INTO farms (
           id, slug, farmer_user_id, district_id, partner_type, partner_brand_name,
           category_code, name, name_ta, description, description_ta, story, story_ta,
           city, village_area, latitude, longitude,
           has_dining, has_farm_stay, group_visit_suitable,
           suggested_capacity, approved_capacity,
           public_contact_phone, public_contact_whatsapp, public_contact_consent, public_contact_consent_at,
           car_access, van_access, bus_access,
           status, submitted_at, approved_at, published_at, created_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10, $11, $12, $13,
           $14, $15, $16, $17,
           $18, $19, true,
           $20, $20,
           $21, $21, true, NOW(),
           true, true, true,
           'PUBLISHED', NOW(), NOW(), NOW(), NOW(), NOW()
         )
         ON CONFLICT (slug) DO UPDATE
           SET district_id = EXCLUDED.district_id,
               partner_type = EXCLUDED.partner_type,
               partner_brand_name = EXCLUDED.partner_brand_name,
               name = EXCLUDED.name,
               name_ta = EXCLUDED.name_ta,
               description = EXCLUDED.description,
               description_ta = EXCLUDED.description_ta,
               has_dining = EXCLUDED.has_dining,
               has_farm_stay = EXCLUDED.has_farm_stay,
               group_visit_suitable = true,
               approved_capacity = EXCLUDED.approved_capacity,
               status = 'PUBLISHED',
               published_at = COALESCE(farms.published_at, NOW()),
               updated_at = NOW()
         RETURNING id`,
        [
          crypto.randomUUID(),
          f.slug,
          ownerId,
          districtId,
          f.partnerType,
          f.partnerBrandName,
          f.categoryCode,
          f.name,
          f.nameTa,
          f.description,
          f.descriptionTa,
          f.story,
          f.storyTa,
          f.city,
          f.villageArea,
          f.lat,
          f.lng,
          f.hasDining,
          f.hasFarmStay,
          f.capacity,
          f.phone,
        ],
      );
      const farmId = farmRes.rows[0].id;

      // Cover image (idempotent)
      const mediaCheck = await client.query(`SELECT id FROM farm_media WHERE farm_id = $1 AND is_cover = true LIMIT 1`, [farmId]);
      if (mediaCheck.rowCount === 0) {
        await client.query(
          `INSERT INTO farm_media (
             id, farm_id, storage_key, url, mime_type, size_bytes,
             is_cover, sort_order, moderation_status, moderated_by_id, created_at, updated_at
           ) VALUES ($1, $2, $3, $4, 'image/jpeg', 245760, true, 0, 'APPROVED', $5, NOW(), NOW())`,
          [crypto.randomUUID(), farmId, `demo/${f.slug}-cover.jpg`, f.imageUrl, adminUserId],
        );
      } else {
        await client.query(
          `UPDATE farm_media SET url = $2, moderation_status = 'APPROVED', updated_at = NOW() WHERE id = $1`,
          [mediaCheck.rows[0].id, f.imageUrl],
        );
      }

      // Activities
      const actCount = await client.query(`SELECT COUNT(*)::int AS c FROM farm_activities WHERE farm_id = $1`, [farmId]);
      if (actCount.rows[0].c === 0) {
        for (const [nameEn, nameTa] of f.activities) {
          await client.query(
            `INSERT INTO farm_activities (id, farm_id, name_en, name_ta, created_at) VALUES ($1, $2, $3, $4, NOW())`,
            [crypto.randomUUID(), farmId, nameEn, nameTa],
          );
        }
      }

      // Facilities
      const facCount = await client.query(`SELECT COUNT(*)::int AS c FROM farm_facilities WHERE farm_id = $1`, [farmId]);
      if (facCount.rows[0].c === 0) {
        for (const [nameEn, nameTa] of f.facilities) {
          await client.query(
            `INSERT INTO farm_facilities (id, farm_id, name_en, name_ta, created_at) VALUES ($1, $2, $3, $4, NOW())`,
            [crypto.randomUUID(), farmId, nameEn, nameTa],
          );
        }
      }

      // Food items
      const foodCount = await client.query(`SELECT COUNT(*)::int AS c FROM farm_food_items WHERE farm_id = $1`, [farmId]);
      if (foodCount.rows[0].c === 0) {
        for (const [nameEn, nameTa] of f.foods) {
          await client.query(
            `INSERT INTO farm_food_items (id, farm_id, name_en, name_ta, created_at) VALUES ($1, $2, $3, $4, NOW())`,
            [crypto.randomUUID(), farmId, nameEn, nameTa],
          );
        }
      }

      // Experiences & future open slots
      const expCount = await client.query(`SELECT COUNT(*)::int AS c FROM experiences WHERE farm_id = $1`, [farmId]);
      if (expCount.rows[0].c === 0) {
        for (const exp of f.experiences) {
          const expId = crypto.randomUUID();
          await client.query(
            `INSERT INTO experiences (
               id, farm_id, title_en, title_ta, price_per_person_paise,
               duration_minutes, min_guests, max_guests, is_active, category,
               duration_days, created_at, updated_at
             ) VALUES ($1, $2, $3, $4, $5, $6, 1, $7, true, $8, $9, NOW(), NOW())`,
            [
              expId,
              farmId,
              exp.titleEn,
              exp.titleTa,
              exp.pricePaise,
              exp.durationMin,
              exp.maxGuests,
              exp.category,
              exp.durationMin >= 1440 ? 1 : 1,
            ],
          );

          const offsets = [7, 10, 14, 18, 22, 28];
          for (const dayOffset of offsets) {
            const d = new Date(baseDate);
            d.setUTCDate(d.getUTCDate() + dayOffset);
            const dateStr = d.toISOString().slice(0, 10);
            await client.query(
              `INSERT INTO availability_slots (
                 id, farm_id, experience_id, slot_date, start_time, end_time,
                 total_capacity, booked_seats, status, created_at, updated_at
               ) VALUES ($1, $2, $3, $4::date, $5, $6, $7, 0, 'OPEN', NOW(), NOW())`,
              [
                crypto.randomUUID(),
                farmId,
                expId,
                dateStr,
                exp.durationMin >= 1440 ? '00:00' : '09:00',
                exp.durationMin >= 1440 ? '23:59' : '13:00',
                exp.maxGuests,
              ],
            );
          }
        }
      }

      seededCount += 1;
    }

    await client.query('COMMIT');
    console.log(`SUCCESS: Seeded ${DISTRICTS.length} LIVE districts and ${seededCount} PUBLISHED demo farms.`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('SEED FAILED:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

void run();
