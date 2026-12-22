import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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

test('SQLite repository persists authenticated users and private bookings', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'event-ticketing-auth-'));
  const databasePath = join(directory, 'ticketing.sqlite');
  let database;
  try {
    database = createDatabase(databasePath);
    const repository = new SQLiteRepository(database);
    await repository.createUser({
      id: 'auth-user',
      displayName: 'person',
      email: 'person@example.test',
      passwordHash: 'scrypt$test-hash',
      role: 'attendee',
    });
    await repository.createUser({
      id: 'auth-organizer',
      displayName: 'organizer',
      email: 'organizer@example.test',
      passwordHash: 'scrypt$test-hash',
      role: 'organizer',
    });
    const event = {
      id: 'auth-event',
      title: 'Auth Event',
      name: 'Auth Event',
      city: 'Lagos',
      venue: 'Civic Centre',
      date: '2027-06-15T17:00:00Z',
      status: 'PUBLISHED',
      organizerId: 'auth-organizer',
    };
    await repository.saveEvent(event);
    await repository.saveTier({
      id: 'auth-tier',
      eventId: event.id,
      name: 'General',
      priceCents: 5000,
      capacity: 2,
      sold: 1,
    });
    await repository.saveBooking({
      id: 'auth-booking',
      reference: 'AUTH-1234',
      eventId: event.id,
      tierId: 'auth-tier',
      userId: 'auth-user',
      attendeeName: 'Ada',
      quantity: 1,
      unitPriceCents: 5000,
      totalPriceCents: 5000,
      status: 'pending',
    });
    assert.equal((await repository.findUserByEmail('person@example.test')).role, 'attendee');
    assert.equal((await repository.listBookingsByUserId('auth-user')).length, 1);
    assert.equal((await repository.listBookingsByUserId('auth-organizer')).length, 0);
  } finally {
    database?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('database setup migrates existing user tables with authentication columns', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'event-ticketing-migration-'));
  const databasePath = join(directory, 'ticketing.sqlite');
  let database;
  try {
    database = new DatabaseSync(databasePath);
    database.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        email TEXT UNIQUE
      );
      INSERT INTO users (id, display_name, email)
      VALUES ('legacy-user', 'Legacy User', 'legacy@example.test');
    `);
    database.close();

    database = createDatabase(databasePath);
    const repository = new SQLiteRepository(database);
    const legacyUser = await repository.findUserById('legacy-user');
    assert.equal(legacyUser.role, 'attendee');
    assert.equal(legacyUser.passwordHash, null);
    const newUser = await repository.createUser({
      id: 'new-user',
      displayName: 'New User',
      email: 'new@example.test',
      passwordHash: 'scrypt$hash',
      role: 'organizer',
    });
    assert.equal(newUser.role, 'organizer');
  } finally {
    database?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
