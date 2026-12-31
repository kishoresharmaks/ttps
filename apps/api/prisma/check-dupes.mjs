/* global process, console */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Pool } = require('pg');
const rootEnv = path.resolve(import.meta.dirname, '../../../.env');
if (existsSync(rootEnv) && typeof process.loadEnvFile === 'function') process.loadEnvFile(rootEnv);

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();

try {
  await client.query('BEGIN');

  const del = await client.query(
    `DELETE FROM reference_catalogue_items
     WHERE (category = 'FARM_CATEGORY' AND code IN ('coconut-orchard', 'paddy-village'))
        OR (category = 'ACTIVITY_TAG' AND code IN ('bullock-cart', 'farm-walk'))
        OR (category = 'FACILITY_PRESET' AND code IN ('village-dining', 'clean-restrooms'))`,
  );

  const upd = await client.query(
    `UPDATE farms
     SET category_code = 'COCONUT_ORCHARD', updated_at = NOW()
     WHERE slug = 'demo-thatha-coconut-farm' AND category_code IS NULL`,
  );

  const counts = await client.query(
    `SELECT category, COUNT(*)::int AS c FROM reference_catalogue_items GROUP BY category ORDER BY category`,
  );
  const nullCats = await client.query(`SELECT COUNT(*)::int AS c FROM farms WHERE category_code IS NULL`);

  await client.query('COMMIT');
  console.log(`DELETED_DUPLICATES: ${del.rowCount}`);
  console.log(`LINKED_LEGACY_FARM: ${upd.rowCount}`);
  console.log('CATALOGUE_COUNTS:', counts.rows.map((r) => `${r.category}=${r.c}`).join(', '));
  console.log('FARMS_WITHOUT_CATEGORY:', nullCats.rows[0].c);
} catch (err) {
  await client.query('ROLLBACK');
  console.error(err);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
