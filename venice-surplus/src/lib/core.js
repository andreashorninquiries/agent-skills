import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status; this.code = code; this.details = details;
  }
}

export const newId = (prefix) => `${prefix}_${randomBytes(12).toString('hex')}`;
export const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

export function openDb(path = ':memory:') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  return db;
}

// Synchronous transaction. Nested calls use savepoints. fn must not be async.
const depth = new WeakMap();
export function tx(db, fn) {
  const d = depth.get(db) ?? 0;
  db.exec(d ? `SAVEPOINT s${d}` : 'BEGIN IMMEDIATE');
  depth.set(db, d + 1);
  try {
    const out = fn();
    if (out && typeof out.then === 'function') throw new Error('tx callback must be synchronous');
    db.exec(d ? `RELEASE s${d}` : 'COMMIT');
    return out;
  } catch (err) {
    db.exec(d ? `ROLLBACK TO s${d}; RELEASE s${d}` : 'ROLLBACK');
    throw err;
  } finally {
    depth.set(db, d);
  }
}
