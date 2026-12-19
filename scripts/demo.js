import {
  addTier,
  bookTickets,
  cancelBooking,
  createEvent,
  createStore,
  findBookingByReference,
  joinWaitlist,
  publishEvent,
} from '../src/domain/inventory.js';
import { DomainError } from '../src/domain/errors.js';

const store = createStore();
const event = createEvent(store, {
  title: 'Summer Sounds',
  city: 'Lagos',
  venue: 'City Hall',
  date: '2026-12-05',
});
const tier = addTier(store, event.id, {
  name: 'General Admission',
  priceCents: 2500,
  capacity: 3,
});
publishEvent(store, event.id);

console.log(`Event: ${event.name} — ${tier.capacity} ${tier.name} tickets`);

const adaBooking = bookTickets(store, {
  eventId: event.id,
  tierId: tier.id,
  attendeeName: 'Ada',
  quantity: 2,
});
console.log(`Ada books 2 tickets. Reference: ${adaBooking.reference}`);

try {
  bookTickets(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: 'Bayo',
    quantity: 2,
  });
} catch (error) {
  if (!(error instanceof DomainError) || error.code !== 'SOLD_OUT') {
    throw error;
  }
  console.log(`Bayo's request for 2 tickets is refused: ${error.code} (${error.message})`);
}

const chikaBooking = bookTickets(store, {
  eventId: event.id,
  tierId: tier.id,
  attendeeName: 'Chika',
  quantity: 1,
});
console.log(`Chika books the last ticket. The event is sold out.`);

const firstInLine = joinWaitlist(store, {
  eventId: event.id,
  tierId: tier.id,
  attendeeName: 'Dami',
});
joinWaitlist(store, {
  eventId: event.id,
  tierId: tier.id,
  attendeeName: 'Efe',
});
console.log(`Waitlist: ${firstInLine.attendeeName}, then Efe.`);

const foundBooking = findBookingByReference(store, adaBooking.reference);
console.log(`Booking lookup: ${foundBooking.attendeeName} (${foundBooking.reference}).`);

cancelBooking(store, adaBooking.reference);
const nextInLine = store.waitlists.get(tier.id).peek();
console.log(`Ada cancels and releases 2 seats. Next in line: ${nextInLine.attendeeName}.`);
