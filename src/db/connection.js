import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const directory = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(directory, '..', '..');
const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export const defaultDatabasePath = resolve(projectRoot, 'data', 'event-ticketing.sqlite');

export function createDatabase(databasePath = defaultDatabasePath) {
  if (databasePath !== ':memory:') {
    mkdirSync(dirname(resolve(databasePath)), { recursive: true });
  }
  const database = new DatabaseSync(databasePath);
  database.exec(schema);
  const userColumns = new Set(
    database.prepare('PRAGMA table_info(users)').all().map((column) => column.name),
  );
  if (!userColumns.has('password_hash')) {
    database.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
  }
  if (!userColumns.has('role')) {
    database.exec(`
      ALTER TABLE users
      ADD COLUMN role TEXT NOT NULL DEFAULT 'attendee'
      CHECK (role IN ('attendee', 'organizer', 'staff'))
    `);
  }
  return database;
}
