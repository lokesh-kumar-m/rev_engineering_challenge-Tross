import { RateLimitConfig } from '../src/shared/types/config.types';

export const rateLimitConfig: RateLimitConfig = {
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests from this IP, please try again after 15 minutes',
  standardHeaders: true,
};
