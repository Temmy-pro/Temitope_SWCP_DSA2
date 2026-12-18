import { performance } from 'node:perf_hooks';
import { newId, newReference } from '../src/domain/ids.js';

const BOOKINGS = 100_000;
const LOOKUPS = 500;
const bookings = [];
const bookingsByReference = new Map();

for (let index = 0; index < BOOKINGS; index += 1) {
  const booking = { id: newId(), reference: newReference(), attendeeName: `Attendee ${index}` };
  bookings.push(booking);
  bookingsByReference.set(booking.reference, booking);
}

const targets = Array.from({ length: LOOKUPS }, (_, index) => {
  return bookings[index * Math.floor(BOOKINGS / LOOKUPS)].reference;
});

function timeLookups(lookup) {
  const start = performance.now();
  for (const reference of targets) {
    lookup(reference);
  }
  return performance.now() - start;
}

const arrayFindMs = timeLookups((reference) => {
  return bookings.find((booking) => booking.reference === reference);
});
const mapGetMs = timeLookups((reference) => bookingsByReference.get(reference));

console.log(`Bookings: ${BOOKINGS.toLocaleString()} | Lookups: ${LOOKUPS.toLocaleString()}`);
console.log(`Array.find: ${arrayFindMs.toFixed(3)} ms`);
console.log(`Map.get:    ${mapGetMs.toFixed(3)} ms`);
