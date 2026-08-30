import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { cors } from 'hono/cors';
import { logger as honoLogger } from 'hono/logger';
import { rateLimiter } from 'hono-rate-limiter';
import { config } from './config/config';
import { rateLimitConfig } from './config/rate-limit.config';
import { errorHandler } from './src/presentation/middlewares/errorHandler.middleware';
import indexRoutes from './src/presentation/routes/index.routes';

export const app = new Hono();

app.use('*', honoLogger());
app.use('/api/*', cors({ origin: config.corsOrigin, credentials: true }));
app.use('/api/*', compress());
app.use(
  '/api/*',
  rateLimiter({
    windowMs: rateLimitConfig.windowMs,
    limit: rateLimitConfig.max,
    standardHeaders: rateLimitConfig.standardHeaders,
    keyGenerator: (c) => c.req.header('x-forwarded-for') || 'local',
    message: rateLimitConfig.message,
  }),
);

app.use('*', async (c, next) => {
  await next();
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
  c.res.headers.set('X-Frame-Options', 'DENY');
  c.res.headers.set('Referrer-Policy', 'no-referrer');
});

app.route('/api', indexRoutes);
app.onError(errorHandler);