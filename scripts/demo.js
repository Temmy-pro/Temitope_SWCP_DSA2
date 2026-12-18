import {
  addTier,
  bookTickets,
  cancelBooking,
  createEvent,
  createStore,
  findBookingByReference,
  joinWaitlist
} from '../src/domain/inventory.js';
import { DomainError } from '../src/domain/errors.js';

const store = createStore();
const event = createEvent(store, { name: 'Summer Sounds' });
const tier = addTier(store, event.id, {
  name: 'General admission',
  capacity: 3,
  priceCents: 2500
});

const adaBooking = bookTickets(store, {
  eventId: event.id,
  tierId: tier.id,
  attendeeName: 'Ada',
  quantity: 2
});
console.log(`Ada books 2 of 3 seats (${adaBooking.reference}).`);

try {
  bookTickets(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: 'Bayo',
    quantity: 2
  });
} catch (error) {
  if (!(error instanceof DomainError)) {
    throw error;
  }
  console.log(`Bayo is refused: ${error.code} (${tier.available} seat left).`);
}

const bayoBooking = bookTickets(store, {
  eventId: event.id,
  tierId: tier.id,
  attendeeName: 'Bayo',
  quantity: 1
});
console.log(`Bayo books the last seat (${bayoBooking.reference}); the event is sold out.`);

joinWaitlist(store, { eventId: event.id, tierId: tier.id, attendeeName: 'Chika' });
joinWaitlist(store, { eventId: event.id, tierId: tier.id, attendeeName: 'Dara' });
console.log('Chika and Dara join the waitlist.');
console.log(`Booking lookup: ${findBookingByReference(store, adaBooking.reference).attendeeName}.`);

cancelBooking(store, adaBooking.reference);
console.log(`Ada cancels; ${tier.available} seats are available again.`);
console.log(`Next in line: ${tier.waitlist.peek().attendeeName}.`);
