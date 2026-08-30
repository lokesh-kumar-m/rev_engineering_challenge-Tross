import { Context, Next } from 'hono';
import { ObjectSchema } from 'joi';
import { ValidationError } from '../../shared/errors/AppError';

type ValidationTarget = 'params' | 'query' | 'body';

const CONTEXT_KEYS: Record<ValidationTarget, string> = {
  params: 'validatedParams',
  query: 'validatedQuery',
  body: 'validatedBody',
};

const readPayload = async (c: Context, type: ValidationTarget): Promise<unknown> => {
  if (type === 'params') return c.req.param();
  if (type === 'query') return c.req.query();

  try {
    return await c.req.json();
  } catch {
    throw new ValidationError('Invalid JSON in request body');
  }
};

export const requestValidator = (schema: ObjectSchema, type: ValidationTarget = 'body') => {
  return async (c: Context, next: Next) => {
    const { error, value } = schema.validate(await readPayload(c, type), {
      abortEarly: false,
      allowUnknown: false,
      stripUnknown: true,
    });

    if (error) {
      throw new ValidationError(error.details.map((d) => d.message).join(', '));
    }

    c.set(CONTEXT_KEYS[type], value);
    await next();
  };
};
