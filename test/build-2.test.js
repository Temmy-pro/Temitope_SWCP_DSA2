import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTier,
  bookTickets,
  cancelBooking,
  createEvent,
  createStore,
  listEventSummaries,
  publishEvent,
  unpublishEvent,
} from '../src/domain/inventory.js';
import { filterEvents, searchEvents, sortEvents } from '../src/domain/eventSearch.js';
import { DomainError } from '../src/domain/errors.js';
import { mergeSort } from '../src/domain/sorting.js';

function createValidEvent(store, overrides = {}) {
  return createEvent(store, {
    title: 'Lagos Tech Meetup',
    city: 'Lagos',
    venue: 'Civic Centre',
    date: '2026-12-05T17:00:00Z',
    ...overrides,
  });
}

function addGeneralTier(store, eventId, overrides = {}) {
  return addTier(store, eventId, {
    name: 'General',
    priceCents: 500000,
    capacity: 100,
    ...overrides,
  });
}

function publishedEvent(store, details = {}, tierDetails = {}) {
  const event = createValidEvent(store, details);
  const tier = addGeneralTier(store, event.id, tierDetails);
  publishEvent(store, event.id);
  return { event, tier };
}

function sampleSummaries() {
  return [
    {
      id: 'lagos',
      title: 'Lagos Tech Meetup',
      city: 'Lagos',
      venue: 'Civic Centre',
      date: '2026-12-05T17:00:00Z',
      tiers: [{ priceCents: 5000, capacity: 10, sold: 7 }],
    },
    {
      id: 'abuja',
      title: 'Abuja Jazz Night',
      city: 'Abuja',
      venue: 'Jazz Hall',
      date: '2026-12-04',
      tiers: [{ priceCents: 3000, capacity: 20, sold: 5 }],
    },
    {
      id: 'no-tiers',
      title: 'Open Gathering',
      city: 'Lagos',
      venue: 'Open Park',
      date: '2026-12-06',
      tiers: [],
    },
  ];
}

test('S02: creates an event as a draft with a new id, hidden from the public list', () => {
  const store = createStore();
  const event = createValidEvent(store);

  assert.ok(event.id);
  assert.equal(event.status, 'DRAFT');
  assert.equal(store.events.get(event.id), event);
  assert.deepEqual(listEventSummaries(store), []);
  assert.equal(listEventSummaries(store, { publishedOnly: false })[0].id, event.id);
});

test('S02: rejects a missing title or city and an invalid date without saving', () => {
  const store = createStore();
  const details = {
    title: 'A valid title',
    city: 'Lagos',
    venue: 'Civic Centre',
    date: '2026-12-05',
  };

  for (const invalid of [
    { ...details, title: '' },
    { ...details, city: ' ' },
    { ...details, date: '2026-02-30' },
  ]) {
    assert.throws(() => createEvent(store, invalid), { code: 'VALIDATION' });
    assert.equal(store.events.size, 0);
  }
});

test('S03: saves a tier with zero sold and the full capacity available', () => {
  const store = createStore();
  const event = createValidEvent(store);
  const tier = addGeneralTier(store, event.id);

  assert.equal(tier.sold, 0);
  assert.equal(tier.capacity - tier.sold, 100);
});

test('S03: rejects non-whole prices and capacities below one', () => {
  const store = createStore();
  const event = createValidEvent(store);

  for (const invalid of [
    { name: 'General', priceCents: 1.5, capacity: 5 },
    { name: 'General', priceCents: 100, capacity: 0 },
  ]) {
    assert.throws(() => addTier(store, event.id, invalid), { code: 'VALIDATION' });
  }
  assert.equal(store.tiers.size, 0);
});

test('S03: rejects adding a tier to a missing event with NOT_FOUND', () => {
  const store = createStore();

  assert.throws(
    () => addTier(store, 'missing-event', { name: 'General', priceCents: 100, capacity: 1 }),
    { code: 'NOT_FOUND' },
  );
});

test('S04: publishing without ticket tiers fails with INVALID_STATE and leaves a draft', () => {
  const store = createStore();
  const event = createValidEvent(store);

  assert.throws(() => publishEvent(store, event.id), { code: 'INVALID_STATE' });
  assert.equal(event.status, 'DRAFT');
});

test('S04: an event with a tier can be published and later unpublished', () => {
  const store = createStore();
  const { event } = publishedEvent(store);

  assert.equal(publishEvent(store, event.id).status, 'PUBLISHED');
  assert.equal(unpublishEvent(store, event.id).status, 'DRAFT');
});

test('S04: the public list contains published events only', () => {
  const store = createStore();
  const draft = createValidEvent(store, { title: 'Draft event' });
  const { event: published } = publishedEvent(store, { title: 'Published event' });

  assert.deepEqual(
    listEventSummaries(store).map((summary) => summary.id),
    [published.id],
  );
  assert.deepEqual(
    listEventSummaries(store, { publishedOnly: false }).map((summary) => summary.id),
    [draft.id, published.id],
  );
});

test('S05: searches title and venue case-insensitively', () => {
  const summaries = sampleSummaries();

  assert.deepEqual(filterEvents(summaries, { q: 'JAZZ' }).map((event) => event.id), ['abuja']);
  assert.deepEqual(filterEvents(summaries, { q: 'CIVIC' }).map((event) => event.id), ['lagos']);
});

test('S05: matches a city exactly, ignoring letter case', () => {
  assert.deepEqual(
    filterEvents(sampleSummaries(), { city: 'lagos' }).map((event) => event.id),
    ['lagos', 'no-tiers'],
  );
});

test('S05: filters by maximum cheapest-tier price and sorts cheapest first', () => {
  const summaries = sampleSummaries();

  assert.deepEqual(
    searchEvents(summaries, { maxPriceCents: 4000 }, 'price').map((event) => event.id),
    ['abuja'],
  );
});

test('S05: sorts by date and breaks same-day ties by title', () => {
  const sameDay = [
    { id: 'z', title: 'Zulu', date: '2026-12-05', tiers: [] },
    { id: 'a', title: 'Alpha', date: '2026-12-05', tiers: [] },
    { id: 'earlier', title: 'Later title', date: '2026-12-04', tiers: [] },
  ];

  assert.deepEqual(sortEvents(sameDay, 'date').map((event) => event.id), [
    'earlier',
    'a',
    'z',
  ]);
});

test('S05: a date-only upper bound includes events throughout that day', () => {
  assert.deepEqual(
    filterEvents(sampleSummaries(), { to: '2026-12-05' }).map((event) => event.id),
    ['lagos', 'abuja'],
  );
});

test('S05: date bounds are inclusive and malformed summary dates fail validation', () => {
  const summaries = sampleSummaries();

  assert.deepEqual(
    filterEvents(summaries, { from: '2026-12-05' }).map((event) => event.id),
    ['lagos', 'no-tiers'],
  );
  assert.throws(
    () => filterEvents([{ date: 'not-a-date', tiers: [] }], { from: '2026-12-01' }),
    { code: 'VALIDATION' },
  );
  assert.throws(
    () => sortEvents([{ date: 'not-a-date', tiers: [] }], 'date'),
    { code: 'VALIDATION' },
  );
});

test('S05: invalid dates, fractional prices, and unknown sorts fail with VALIDATION', () => {
  const summaries = sampleSummaries();

  assert.throws(() => filterEvents(summaries, { from: 'not-a-date' }), { code: 'VALIDATION' });
  assert.throws(() => filterEvents(summaries, { maxPriceCents: 10.5 }), {
    code: 'VALIDATION',
  });
  assert.throws(() => sortEvents(summaries, 'popularity'), { code: 'VALIDATION' });
  assert.throws(() => sortEvents([], 'toString'), { code: 'VALIDATION' });
});

test('domain validation errors are DomainError instances with a code', () => {
  assert.throws(
    () => sortEvents([], 'unknown'),
    (error) => error instanceof DomainError && error.code === 'VALIDATION',
  );
});

test('S05: filtering and sorting leave their input list unchanged', () => {
  const summaries = sampleSummaries();
  const original = summaries.slice();
  const filtered = filterEvents(summaries, { city: 'lagos' });
  const sorted = sortEvents(summaries, 'date');

  assert.notStrictEqual(filtered, summaries);
  assert.notStrictEqual(sorted, summaries);
  assert.deepEqual(summaries, original);
});

test('S05: availability sorts most seats left first, then title and id', () => {
  const summaries = [
    { id: 'b', title: 'Same', tiers: [{ capacity: 10, sold: 2 }] },
    { id: 'a', title: 'Same', tiers: [{ capacity: 10, sold: 2 }] },
    { id: 'c', title: 'More', tiers: [{ capacity: 20, sold: 1 }] },
  ];

  assert.deepEqual(sortEvents(summaries, 'availability').map((event) => event.id), [
    'c',
    'a',
    'b',
  ]);
});

test('S05: price sorting puts events without tiers last and breaks ties by title then id', () => {
  const summaries = [
    { id: 'b', title: 'Same', tiers: [{ priceCents: 500, capacity: 1, sold: 0 }] },
    { id: 'none', title: 'No price', tiers: [] },
    { id: 'a', title: 'Same', tiers: [{ priceCents: 500, capacity: 1, sold: 0 }] },
  ];

  assert.deepEqual(sortEvents(summaries, 'price').map((event) => event.id), [
    'a',
    'b',
    'none',
  ]);
});

test('S05: invalid tier prices fail with VALIDATION', () => {
  assert.throws(
    () => filterEvents(
      [{ id: 'bad-price', title: 'Bad', tiers: [{ priceCents: 1.5 }] }],
      { maxPriceCents: 500 },
    ),
    { code: 'VALIDATION' },
  );
});

test('S05: onlyAvailable excludes sold-out events', () => {
  const summaries = [
    { id: 'available', title: 'Available', tiers: [{ capacity: 2, sold: 1 }] },
    { id: 'sold-out', title: 'Sold out', tiers: [{ capacity: 2, sold: 2 }] },
  ];

  assert.deepEqual(
    filterEvents(summaries, { onlyAvailable: true }).map((event) => event.id),
    ['available'],
  );
});

test('S05: an empty event list can be filtered, sorted, and searched', () => {
  assert.deepEqual(filterEvents([], { q: 'anything' }), []);
  assert.deepEqual(sortEvents([], 'price'), []);
  assert.deepEqual(searchEvents([], {}, 'availability'), []);
});

test('mergeSort returns a stable, new ordering without mutating its input', () => {
  const items = [
    { key: 2, label: 'first two' },
    { key: 1, label: 'one' },
    { key: 2, label: 'second two' },
  ];
  const original = items.slice();
  const sorted = mergeSort(items, (left, right) => left.key - right.key);

  assert.notStrictEqual(sorted, items);
  assert.deepEqual(sorted.map((item) => item.label), ['one', 'first two', 'second two']);
  assert.deepEqual(items, original);
});

test('S06: booking two of three remaining seats creates a pending booking priced in cents', () => {
  const store = createStore();
  const { event, tier } = publishedEvent(store, {}, {
    priceCents: 1250,
    capacity: 5,
  });
  tier.sold = 2;

  const booking = bookTickets(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: 'Ada',
    quantity: 2,
  });

  assert.equal(booking.status, 'PENDING');
  assert.equal(booking.quantity, 2);
  assert.equal(booking.unitPriceCents, 1250);
  assert.equal(booking.totalPriceCents, 2500);
  assert.equal(tier.capacity - tier.sold, 1);
});

test('S06: booking more seats than remain fails with SOLD_OUT and changes nothing', () => {
  const store = createStore();
  const { event, tier } = publishedEvent(store, {}, { capacity: 1 });

  assert.throws(
    () => bookTickets(store, {
      eventId: event.id,
      tierId: tier.id,
      attendeeName: 'Ada',
      quantity: 2,
    }),
    { code: 'SOLD_OUT' },
  );
  assert.equal(tier.sold, 0);
  assert.equal(store.bookings.size, 0);
});

test('S06: rejects zero, negative, fractional, and over-limit quantities with VALIDATION', () => {
  const store = createStore();
  const { event, tier } = publishedEvent(store);

  for (const quantity of [0, -1, 1.5, 11]) {
    assert.throws(
      () => bookTickets(store, {
        eventId: event.id,
        tierId: tier.id,
        attendeeName: 'Ada',
        quantity,
      }),
      { code: 'VALIDATION' },
    );
  }
  assert.equal(tier.sold, 0);
  assert.equal(store.bookings.size, 0);
});

test('S06: rejects booking totals outside the safe whole-cent range without changing inventory', () => {
  const store = createStore();
  const { event, tier } = publishedEvent(store, {}, {
    priceCents: Number.MAX_SAFE_INTEGER,
    capacity: 2,
  });

  assert.throws(
    () => bookTickets(store, {
      eventId: event.id,
      tierId: tier.id,
      attendeeName: 'Ada',
      quantity: 2,
    }),
    { code: 'VALIDATION' },
  );
  assert.equal(tier.sold, 0);
  assert.equal(store.bookings.size, 0);
});

test('booking a draft event fails with INVALID_STATE', () => {
  const store = createStore();
  const event = createValidEvent(store);
  const tier = addGeneralTier(store, event.id);

  assert.throws(
    () => bookTickets(store, {
      eventId: event.id,
      tierId: tier.id,
      attendeeName: 'Ada',
      quantity: 1,
    }),
    { code: 'INVALID_STATE' },
  );
});

test('cancelling an unknown booking fails with NOT_FOUND and a repeated cancellation fails with ALREADY_CANCELLED', () => {
  const store = createStore();
  assert.throws(() => cancelBooking(store, 'missing'), { code: 'NOT_FOUND' });

  const { event, tier } = publishedEvent(store);
  const booking = bookTickets(store, {
    eventId: event.id,
    tierId: tier.id,
    attendeeName: 'Ada',
    quantity: 1,
  });
  cancelBooking(store, booking.reference);

  assert.throws(() => cancelBooking(store, booking.reference), {
    code: 'ALREADY_CANCELLED',
  });
});
