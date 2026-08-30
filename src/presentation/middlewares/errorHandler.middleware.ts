import { Context } from 'hono';
import { StatusCodes } from 'http-status-codes';
import { DatabaseError as PostgresError } from 'pg';
import { AppError } from '../../shared/errors/AppError';
import { config } from '../../../config/config';
import { logger } from '../../shared/utils/logger';

interface ErrorResponse {
  success: false;
  error: string;
  message: string;
  code?: string;
}

const GENERIC_MESSAGE = 'Something went wrong! Please try again later.';
const isDev = ['dev', 'test'].includes(config.nodeEnv);

const POSTGRES_ERRORS: Record<string, { statusCode: number; error: string; devMessage: string }> = {
  '23505': {
    statusCode: StatusCodes.CONFLICT,
    error: 'Conflict',
    devMessage: 'Resource already exists',
  },
  '23503': {
    statusCode: StatusCodes.BAD_REQUEST,
    error: 'Bad Request',
    devMessage: 'Related resource not found',
  },
  '42P01': {
    statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
    error: 'Internal Server Error',
    devMessage: 'Database schema error',
  },
};

const buildErrorResponse = (err: Error): { statusCode: number; response: ErrorResponse } => {
  if (err instanceof PostgresError) {
    const mapped = POSTGRES_ERRORS[err.code ?? ''] ?? {
      statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      error: 'Database Error',
      devMessage: err.message,
    };
    return {
      statusCode: mapped.statusCode,
      response: {
        success: false,
        error: mapped.error,
        message: isDev ? mapped.devMessage : GENERIC_MESSAGE,
        code: err.code,
      },
    };
  }

  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      response: { success: false, error: err.name, message: err.message },
    };
  }

  return {
    statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
    response: { success: false, error: 'Internal Server Error', message: GENERIC_MESSAGE },
  };
};

export const errorHandler = (err: Error, c: Context) => {
  const { statusCode, response } = buildErrorResponse(err);
  logger.error(isDev ? err.stack : `${statusCode} | ${err.name}: ${err.message}`);
  return c.json(response, statusCode as never);
};

export const setupErrorHandlers = (): void => {
  const exit = (err: unknown) => {
    logger.error(err);
    process.exit(1);
  };
  process.on('unhandledRejection', exit);
  process.on('uncaughtException', exit);
};
