import mysql from 'mysql2/promise';
import { config } from './config.js';
import { schema } from './schema.js';

let pool;

export async function initDb() {
  if (pool) return pool;
  const { database, ...server } = config.db;
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error('DB_NAME may only hold letters, digits and _.');
  const first = await mysql.createConnection(server);
  await first.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await first.end();
  pool = mysql.createPool({
    ...config.db, connectionLimit: 10, charset: 'utf8mb4', timezone: 'Z', decimalNumbers: true
  });
  for (const sql of schema) await pool.query(sql);
  return pool;
}

export async function closeDb() { await pool?.end(); pool = undefined; }

const run = async (conn, sql, params) => (await conn.query(sql, params))[0];
export const q = (sql, params) => run(pool, sql, params);
export const one = async (sql, params) => (await q(sql, params))[0];

/** Runs fn in one transaction. fn gets { q, one } bound to it. */
export async function tx(fn) {
  const conn = await pool.getConnection();
  const bound = {
    q: (sql, p) => run(conn, sql, p),
    one: async (sql, p) => (await run(conn, sql, p))[0]
  };
  try {
    await conn.beginTransaction();
    const result = await fn(bound);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
