import Joi from 'joi';
import { sduiSectionKeys } from '../../../config/linkedin.config';

export const sduiFetchSchema = Joi.object({
  url: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .max(512),
  handle: Joi.string().max(200),
  section: Joi.string()
    .valid(...sduiSectionKeys)
    .default('profile'),
  vieweeProfileId: Joi.string().max(200),
  includeRows: Joi.boolean().default(false),
  maxPages: Joi.number().integer().min(1).max(50),
})
  .or('url', 'handle')
  .messages({
    'object.missing': 'Either url or handle is required',
  });

export const sduiProfileSchema = Joi.object({
  url: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .max(512),
  handle: Joi.string().max(200),
  sections: Joi.array()
    .items(Joi.string().valid(...sduiSectionKeys))
    .min(1)
    .max(sduiSectionKeys.length)
    .unique(),
  vieweeProfileId: Joi.string().max(200),
  maxPages: Joi.number().integer().min(1).max(50),
})
  .or('url', 'handle')
  .messages({
    'object.missing': 'Either url or handle is required',
  });
