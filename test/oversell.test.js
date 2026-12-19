import assert from 'node:assert/strict';
import test from 'node:test';
import { createDatabase } from '../src/db/connection.js';
import { createBooking } from '../src/services/bookingService.js';
import { SQLiteRepository } from '../src/repositories/sqlite.js';

test('50 concurrent bookings for one seat produce one success and 49 SOLD_OUT errors', async () => {
  const database = createDatabase(':memory:');
  try {
    const repository = new SQLiteRepository(database);
    const event = {
      id: 'oversell-test-event',
      title: 'Concurrency Test',
      name: 'Concurrency Test',
      city: 'Lagos',
      venue: 'Test Hall',
      date: '2027-06-15T17:00:00Z',
      status: 'PUBLISHED',
      organizerId: 'oversell-test-organizer',
    };
    await repository.saveEvent(event);
    await repository.saveTier({
      id: 'oversell-test-tier',
      eventId: event.id,
      name: 'Last Seat',
      priceCents: 1000,
      capacity: 1,
      sold: 0,
    });

    const outcomes = await Promise.all(
      Array.from({ length: 50 }, (_, index) => (
        createBooking(repository, `oversell-test-user-${index}`, {
          eventId: event.id,
          tierId: 'oversell-test-tier',
          quantity: 1,
        }).then(
          () => 'success',
          (error) => error.code,
        )
      )),
    );

    assert.equal(outcomes.filter((result) => result === 'success').length, 1);
    assert.equal(outcomes.filter((result) => result === 'SOLD_OUT').length, 49);
    assert.equal((await repository.findTierById('oversell-test-tier')).sold, 1);
  } finally {
    database.close();
  }
});
