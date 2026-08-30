import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

const NODE_ENV = process.env.NODE_ENV || 'dev';
const envFilePath = path.resolve(process.cwd(), `.env.${NODE_ENV}`);

dotenv.config(fs.existsSync(envFilePath) ? { path: envFilePath } : {});

export const config = {
  nodeEnv: NODE_ENV,
  port: parseInt(process.env.PORT || '3000', 10),
  db: {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
    database: process.env.POSTGRES_DB || 'linkedin',
    user: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'postgres',
  },
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:4200',
};
