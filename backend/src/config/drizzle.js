import dotenv from 'dotenv';
import pkg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from '../db/schema.js';

dotenv.config();

const { Pool } = pkg;

export const drizzlePool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  database: process.env.DB_NAME || 'tiltmeter_db',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  max: parseInt(process.env.DB_POOL_MAX || '10', 10),
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
});

export const db = drizzle(drizzlePool, { schema });

export async function testDrizzleConnection() {
  try {
    await drizzlePool.query('SELECT 1');
    console.log('✅ Drizzle ORM PostgreSQL/TimescaleDB pool ready.');
    return true;
  } catch (err) {
    console.warn('⚠️ Drizzle ORM connection notice:', err.message);
    return false;
  }
}

