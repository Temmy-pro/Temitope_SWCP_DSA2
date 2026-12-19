import { createBooking } from '../src/services/bookingService.js';
import { createDatabase } from '../src/db/connection.js';
import { SQLiteRepository } from '../src/repositories/sqlite.js';

const database = createDatabase(':memory:');
try {
  const repository = new SQLiteRepository(database);
  const event = {
    id: 'oversell-event',
    title: 'Last Seat Demo',
    name: 'Last Seat Demo',
    city: 'Lagos',
    venue: 'Demo Hall',
    date: '2027-06-15T17:00:00Z',
    status: 'PUBLISHED',
    organizerId: 'demo-organizer',
  };
  await repository.saveEvent(event);
  await repository.saveTier({
    id: 'oversell-tier',
    eventId: event.id,
    name: 'Last Seat',
    priceCents: 1000,
    capacity: 1,
    sold: 0,
  });

  const attempts = await Promise.all(
    Array.from({ length: 50 }, (_, index) => (
      createBooking(repository, `demo-attendee-${index}`, {
        eventId: event.id,
        tierId: 'oversell-tier',
        quantity: 1,
      }).then(
        () => ({ success: true }),
        (error) => ({ success: false, code: error.code }),
      )
    )),
  );
  const successes = attempts.filter((result) => result.success).length;
  const soldOut = attempts.filter((result) => result.code === 'SOLD_OUT').length;
  const tier = await repository.findTierById('oversell-tier');

  console.log(`Bookings succeeded: ${successes}`);
  console.log(`Bookings rejected as SOLD_OUT: ${soldOut}`);
  console.log(`Seats sold: ${tier.sold}/${tier.capacity}`);
} finally {
  database.close();
}
