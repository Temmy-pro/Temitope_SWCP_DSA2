import { performance } from 'node:perf_hooks';

const BOOKINGS = 100_000;
const LOOKUPS = 500;
const bookings = Array.from({ length: BOOKINGS }, (_, index) => ({
  reference: `REF-${String(index).padStart(6, '0')}`,
}));
const bookingsByReference = new Map(
  bookings.map((booking) => [booking.reference, booking]),
);
const targetReference = bookings[bookings.length - 1].reference;

let mapResult;
const mapStart = performance.now();
for (let index = 0; index < LOOKUPS; index += 1) {
  mapResult = bookingsByReference.get(targetReference);
}
const mapMilliseconds = performance.now() - mapStart;

let arrayResult;
const arrayStart = performance.now();
for (let index = 0; index < LOOKUPS; index += 1) {
  arrayResult = bookings.find((booking) => booking.reference === targetReference);
}
const arrayMilliseconds = performance.now() - arrayStart;

if (!mapResult || !arrayResult || mapResult !== arrayResult) {
  throw new Error('Lookup methods did not return the same booking.');
}

console.log(`Bookings: ${BOOKINGS.toLocaleString()} | lookups: ${LOOKUPS}`);
console.log(`Map.get:    ${mapMilliseconds.toFixed(3)} ms`);
console.log(`Array.find: ${arrayMilliseconds.toFixed(3)} ms`);
