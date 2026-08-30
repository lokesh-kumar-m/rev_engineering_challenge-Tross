import Joi from 'joi';

export const voyagerProfileSchema = Joi.object({
  url: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .max(512),
  handle: Joi.string().max(200),
})
  .or('url', 'handle')
  .messages({
    'object.missing': 'Either url or handle is required',
  });
