import { Pool } from 'pg';
import { config } from '../../../config/config';
import { logger } from '../../shared/utils/logger';

export const pool = new Pool({
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
  max: 10,
});

pool.on('error', (err) => {
  logger.error(err);
  process.exit(1);
});

export const db = {
  query: (text: string, params?: unknown[]) => pool.query(text, params),
  pool,
};
