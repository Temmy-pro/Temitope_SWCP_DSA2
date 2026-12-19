import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createDatabase } from '../src/db/connection.js';
import { SQLiteRepository } from '../src/repositories/sqlite.js';

test('SQLite repository persists events and tiers after closing and reopening the database', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'event-ticketing-'));
  const databasePath = join(directory, 'ticketing.sqlite');
  let database;
  try {
    database = createDatabase(databasePath);
    const repository = new SQLiteRepository(database);
    const event = {
      id: 'persistent-event',
      title: 'Persistent Event',
      name: 'Persistent Event',
      city: 'Lagos',
      venue: 'Civic Centre',
      date: '2027-06-15T17:00:00Z',
      status: 'PUBLISHED',
      organizerId: 'persistent-organizer',
    };
    await repository.saveEvent(event);
    await repository.saveTier({
      id: 'persistent-tier',
      eventId: event.id,
      name: 'General',
      priceCents: 5000,
      capacity: 2,
      sold: 0,
    });
    database.close();

    database = createDatabase(databasePath);
    const reopenedRepository = new SQLiteRepository(database);
    assert.deepEqual(await reopenedRepository.findEventById(event.id), event);
    assert.equal((await reopenedRepository.findTierById('persistent-tier')).capacity, 2);
    assert.throws(
      () => database.prepare('UPDATE ticket_tiers SET sold = ? WHERE id = ?').run(3, 'persistent-tier'),
      /CHECK constraint failed/,
    );
  } finally {
    database?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
