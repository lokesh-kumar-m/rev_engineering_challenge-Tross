import { PoolClient } from 'pg';
import { pool } from './client';
import { DatabaseError } from '../../shared/errors/AppError';
import { config } from '../../../config/config';

const isDev = ['dev', 'test'].includes(config.nodeEnv);

export abstract class BaseDatabase {
  protected async executeTransaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      const message = (error as Error).message;
      throw new DatabaseError(
        isDev ? `Transaction failed: ${message}` : 'Database transaction failed.',
      );
    } finally {
      client.release();
    }
  }

  protected async executeQuery<T>(query: string, params: unknown[] = []): Promise<T[]> {
    try {
      const { rows } = await pool.query(query, params);
      return rows as T[];
    } catch (error) {
      const message = (error as Error).message;
      throw new DatabaseError(isDev ? `Query failed: ${message}` : 'Database query failed.');
    }
  }
}
