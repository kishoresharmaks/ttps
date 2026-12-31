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

const CATALOGUE_ITEMS = [
  // FARM_CATEGORY — exact codes used by the 10 demo farms
  { category: 'FARM_CATEGORY', code: 'COCONUT_ORCHARD', labelEn: 'Coconut & Orchard Farm', labelTa: 'தென்னை & பழத்தோட்டம்', sortOrder: 1 },
  { category: 'FARM_CATEGORY', code: 'ORCHARD', labelEn: 'Orchard & Fruit Farm', labelTa: 'பழத்தோட்டப் பண்ணை', sortOrder: 2 },
  { category: 'FARM_CATEGORY', code: 'FLOWER_FARM', labelEn: 'Flower & Jasmine Farm', labelTa: 'பூ & மல்லிகைப் பண்ணை', sortOrder: 3 },
  { category: 'FARM_CATEGORY', code: 'PADDY_HOMESTEAD', labelEn: 'Paddy & Village Homestead', labelTa: 'நெல் & கிராமிய பண்ணை', sortOrder: 4 },
  { category: 'FARM_CATEGORY', code: 'ORGANIC_FARM', labelEn: 'Organic & Mixed Farm', labelTa: 'இயற்கை & கலப்புப் பண்ணை', sortOrder: 5 },
  { category: 'FARM_CATEGORY', code: 'TEA_ESTATE', labelEn: 'Tea & Highland Estate', labelTa: 'தேயிலை & மலைத்தோட்டம்', sortOrder: 6 },
  { category: 'FARM_CATEGORY', code: 'SPICE_GARDEN', labelEn: 'Spice & Herbal Garden', labelTa: 'மசாலா & மூலிகைத் தோட்டம்', sortOrder: 7 },

  // ACTIVITY_TAG — matches demo farm activities
  { category: 'ACTIVITY_TAG', code: 'FARM_WALK', labelEn: 'Guided Farm Walk', labelTa: 'பண்ணை நடைப்பயணம்', sortOrder: 1 },
  { category: 'ACTIVITY_TAG', code: 'JAGGERY_DEMO', labelEn: 'Traditional Jaggery Making', labelTa: 'பாரம்பரிய வெல்லம் தயாரிப்பு', sortOrder: 2 },
  { category: 'ACTIVITY_TAG', code: 'BULLOCK_CART', labelEn: 'Bullock Cart Ride', labelTa: 'மாட்டு வண்டி சவாரி', sortOrder: 3 },
  { category: 'ACTIVITY_TAG', code: 'TEA_PLUCKING', labelEn: 'Tea Plucking & Tasting', labelTa: 'தேயிலை பறிப்பு & சுவைப்பு', sortOrder: 4 },
  { category: 'ACTIVITY_TAG', code: 'SPICE_TRAIL', labelEn: 'Spice Garden Trail', labelTa: 'மசாலா தோட்ட நடை', sortOrder: 5 },
  { category: 'ACTIVITY_TAG', code: 'HARVESTING', labelEn: 'Harvest Experience', labelTa: 'அறுவடை அனுபவம்', sortOrder: 6 },
  { category: 'ACTIVITY_TAG', code: 'BIRD_WATCHING', labelEn: 'Morning Bird Watching', labelTa: 'காலை பறவைகள் கவனிப்பு', sortOrder: 7 },
  { category: 'ACTIVITY_TAG', code: 'PALM_CRAFT', labelEn: 'Palm-Leaf Craft', labelTa: 'பனையோலை கைவினை', sortOrder: 8 },
  { category: 'ACTIVITY_TAG', code: 'COMPOSTING', labelEn: 'Natural Composting Workshop', labelTa: 'இயற்கை உரம் பயிற்சி', sortOrder: 9 },

  // FACILITY_PRESET — matches demo farm facilities
  { category: 'FACILITY_PRESET', code: 'DINING_HALL', labelEn: 'Shaded Dining Hall', labelTa: 'நிழல் உணவகம்', sortOrder: 1 },
  { category: 'FACILITY_PRESET', code: 'PARKING', labelEn: 'Vehicle Parking', labelTa: 'வாகன நிறுத்தம்', sortOrder: 2 },
  { category: 'FACILITY_PRESET', code: 'RESTROOMS', labelEn: 'Clean Restrooms', labelTa: 'சுத்தமான கழிப்பறை', sortOrder: 3 },
  { category: 'FACILITY_PRESET', code: 'FARM_STAY_COTTAGES', labelEn: 'Farm Stay Cottages', labelTa: 'பண்ணைத் தங்குமிடம்', sortOrder: 4 },
  { category: 'FACILITY_PRESET', code: 'KIDS_LAWN', labelEn: 'Kids Play Lawn', labelTa: 'குழந்தைகள் புல்வெளி', sortOrder: 5 },
  { category: 'FACILITY_PRESET', code: 'FARM_STORE', labelEn: 'Organic Farm Store', labelTa: 'இயற்கை அங்காடி', sortOrder: 6 },
];

async function run() {
  const pool = new Pool({ connectionString: DATABASE_URL });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    for (const item of CATALOGUE_ITEMS) {
      await client.query(
        `INSERT INTO reference_catalogue_items (
           id, category, code, label_en, label_ta, is_active, sort_order, created_at, updated_at
         ) VALUES ($1, $2::"CatalogueCategory", $3, $4, $5, true, $6, NOW(), NOW())
         ON CONFLICT (category, code) DO UPDATE
           SET label_en = EXCLUDED.label_en,
               label_ta = EXCLUDED.label_ta,
               is_active = true,
               sort_order = EXCLUDED.sort_order,
               updated_at = NOW()`,
        [crypto.randomUUID(), item.category, item.code, item.labelEn, item.labelTa, item.sortOrder],
      );
    }

    // Verify every demo farm's category_code maps to an active FARM_CATEGORY row
    const unmatched = await client.query(
      `SELECT f.slug, f.category_code
       FROM farms f
       LEFT JOIN reference_catalogue_items c
         ON c.category = 'FARM_CATEGORY' AND c.code = f.category_code AND c.is_active = true
       WHERE f.slug LIKE 'demo-%' AND f.category_code IS NOT NULL AND c.id IS NULL`,
    );

    await client.query('COMMIT');
    console.log(
      `SUCCESS: Upserted ${CATALOGUE_ITEMS.length} catalogue items (7 FARM_CATEGORY, 9 ACTIVITY_TAG, 6 FACILITY_PRESET). Unmatched demo farms: ${unmatched.rowCount}`,
    );
    if (unmatched.rowCount > 0) {
      console.log('UNMATCHED:', unmatched.rows);
    }
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('CATALOGUE SEED FAILED:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

void run();
