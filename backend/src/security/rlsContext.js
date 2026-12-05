import { AsyncLocalStorage } from 'node:async_hooks';

export const rlsContextStorage = new AsyncLocalStorage();

export function runWithRlsContext(context, fn) {
  return rlsContextStorage.run(context, fn);
}

export function getCurrentRlsContext() {
  return rlsContextStorage.getStore() || null;
}

/**
 * Executes `fn(client)` inside a PostgreSQL transaction with transaction-scoped
 * `SET LOCAL` identity variables so connection pooling never leaks identity.
 */
export async function withRlsTransaction(pool, fn, overrideCtx = null) {
  const ctx = overrideCtx || getCurrentRlsContext() || {
    userId: '',
    authorizedProfileIds: [],
    rlsMode: ''
  };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT
         set_config('app.current_user_id', $1, true),
         set_config('app.authorized_profile_ids', $2, true),
         set_config('app.rls_mode', $3, true)`,
      [
        String(ctx.userId || ''),
        Array.isArray(ctx.authorizedProfileIds) ? ctx.authorizedProfileIds.join(',') : '',
        String(ctx.rlsMode || '')
      ]
    );
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
