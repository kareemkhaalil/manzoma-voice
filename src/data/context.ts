import { config } from '../config';
import { ensureSeeded, openDb, type Db } from './db';

/**
 * One process, one database. The server and the CLI scripts both go through here
 * so they see the same file. Tests call setDb() with an in-memory database.
 */
let db: Db | undefined;

export function getDb(): Db {
  if (!db) {
    db = openDb(config.dbPath);
    ensureSeeded(db);
  }
  return db;
}

export function setDb(next: Db | undefined): void {
  db = next;
}
