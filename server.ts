import { serve } from '@hono/node-server';
import { app } from './app';
import { config } from './config/config';
import { assertLinkedInConfig, hasLinkedInSession } from './config/linkedin.config';
import { db } from './src/infrastructure/database/client';
import { setupErrorHandlers } from './src/presentation/middlewares/errorHandler.middleware';
import { logger } from './src/shared/utils/logger';

const startServer = async () => {
  try {
    setupErrorHandlers();
    assertLinkedInConfig();

    if (!hasLinkedInSession()) {
      logger.warn('LINKEDIN_COOKIE / LINKEDIN_CSRF_TOKEN not set: LinkedIn requests will fail');
    }

    // Nothing served today needs Postgres, so a dead database must not block boot.
    try {
      await db.query('SELECT NOW()');
      logger.info('Database connected');
    } catch (error) {
      logger.warn(`Database unavailable, continuing without it: ${(error as Error).message}`);
    }

    serve({ fetch: app.fetch, port: config.port }, () => {
      logger.info(`Server started in ${config.nodeEnv} mode at http://localhost:${config.port}`);
    });
  } catch (error) {
    logger.error(error);
    process.exit(1);
  }
};

startServer();
