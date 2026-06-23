import { Pool } from "pg";

import { getEnv, requireEnv } from "./env.mjs";

let pool;

function isRetryableDatabaseError(error) {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && (error.code === "40P01" || error.code === "40001");
}

export function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: requireEnv("DATABASE_URL"),
      max: Number(getEnv("PG_POOL_MAX", "5")),
    });
  }

  return pool;
}

export async function withClient(fn) {
  const client = await getPool().connect();
  try {
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function closePool() {
  if (pool) {
    await pool.end();
    pool = undefined;
  }
}

export async function withAdvisoryLock(client, key, fn) {
  await client.query("select pg_advisory_lock($1)", [key]);
  try {
    return await fn();
  } finally {
    await client.query("select pg_advisory_unlock($1)", [key]);
  }
}

export async function withDeadlockRetry(fn, options = {}) {
  const maxAttempts = Number.isFinite(options.maxAttempts) ? Math.max(1, options.maxAttempts) : 3;
  const baseDelayMs = Number.isFinite(options.baseDelayMs) ? Math.max(0, options.baseDelayMs) : 250;

  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;
      if (!isRetryableDatabaseError(error) || attempt >= maxAttempts) {
        throw error;
      }

      const delayMs = baseDelayMs * attempt;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError;
}
