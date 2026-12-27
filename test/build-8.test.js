import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { createClock } from '../src/lib/clock.js';
import { createDatabase } from '../src/db/connection.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { runMaintenance } from '../src/jobs/maintenance.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { SQLiteRepository } from '../src/repositories/sqlite.js';
import { cancelBooking, createBooking, payBooking } from '../src/services/bookingService.js';
import { releaseSeatsAndOffer } from '../src/services/seatService.js';
import {
  acceptWaitlistOffer,
  joinWaitlist,
  listWaitlistOffers,
} from '../src/services/waitlistService.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function createTestClock(timestamp) {
  let now = timestamp;
  return {
    clock: createClock(() => now),
    advance(milliseconds) {
      now += milliseconds;
    },
    now() {
      return now;
    },
  };
}

async function createInventory(clock, { capacity = 1, sold = 0, dateOffset = 10 * DAY_MS } = {}) {
  const repository = new MemoryRepository();
  const event = {
    id: 'build-8-event',
    title: 'Build 8 Event',
    name: 'Build 8 Event',
    city: 'Lagos',
    venue: 'Test Hall',
    date: new Date(clock.now() + dateOffset).toISOString(),
    status: 'PUBLISHED',
    organizerId: 'organizer',
  };
  const tier = {
    id: 'build-8-tier',
    eventId: event.id,
    name: 'General',
    priceCents: 101,
    capacity,
    sold,
  };
  await repository.saveEvent(event);
  await repository.saveTier(tier);
  return { repository, event, tier };
}

test('refund thresholds give the exact boundary to the better tier and floor half-cents', () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const refundAt = (offset) => calculateRefund({
    amountCents: 101,
    startsAt: new Date(now.getTime() + offset),
    now,
  });

  assert.equal(refundAt(7 * DAY_MS), 101);
  assert.equal(refundAt(7 * DAY_MS - DAY_MS / 24), 50);
  assert.equal(refundAt(2 * DAY_MS), 50);
  assert.equal(refundAt(2 * DAY_MS - DAY_MS / 24), 0);
  assert.throws(
    () => calculateRefund({ amountCents: 100, startsAt: now, now }),
    { code: 'EVENT_STARTED' },
  );
});

test('paid cancellation refunds and releases once, including concurrent repeated requests', async () => {
  const time = createTestClock(Date.parse('2026-01-01T00:00:00.000Z'));
  const { repository, event, tier } = await createInventory(time);
  const gateway = createMockPaymentGateway();
  let refundCalls = 0;
  const countingGateway = {
    charge: gateway.charge,
    async refund(details) {
      refundCalls += 1;
      return gateway.refund(details);
    },
  };
  const booking = await createBooking(repository, 'attendee', {
    eventId: event.id,
    tierId: tier.id,
    quantity: 1,
  }, { clock: time.clock });
  await payBooking(repository, countingGateway, 'attendee', booking.reference, {}, {
    clock: time.clock,
  });

  const cancellations = await Promise.allSettled([
    cancelBooking(repository, countingGateway, 'attendee', booking.reference, {
      clock: time.clock,
      offerTimeMs: 1000,
    }),
    cancelBooking(repository, countingGateway, 'attendee', booking.reference, {
      clock: time.clock,
      offerTimeMs: 1000,
    }),
  ]);
  assert.equal(cancellations.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(cancellations.filter((result) => (
    result.status === 'rejected' && result.reason.code === 'INVALID_TRANSITION'
  )).length, 1);
  assert.equal(refundCalls, 1);
  assert.equal((await repository.findTierById(tier.id)).sold, 0);
});

test('joining is sold-out-only, rejects repeats, and offers held seats in FIFO order', async () => {
  const time = createTestClock(Date.parse('2026-01-01T00:00:00.000Z'));
  const { repository, event, tier } = await createInventory(time, { sold: 1 });
  const options = { clock: time.clock, offerTimeMs: 1000 };

  const a = await joinWaitlist(repository, 'A', { eventId: event.id, tierId: tier.id }, options);
  const b = await joinWaitlist(repository, 'B', { eventId: event.id, tierId: tier.id }, options);
  const c = await joinWaitlist(repository, 'C', { eventId: event.id, tierId: tier.id }, options);
  await assert.rejects(
    joinWaitlist(repository, 'A', { eventId: event.id, tierId: tier.id }, options),
    { code: 'ALREADY_ON_WAITLIST' },
  );

  await releaseSeatsAndOffer(repository, tier.id, 1, options);
  assert.equal((await repository.findTierById(tier.id)).sold, 1);
  assert.deepEqual((await listWaitlistOffers(repository, 'A', options)).map((offer) => offer.id), [a.id]);
  assert.deepEqual(await listWaitlistOffers(repository, 'B', options), []);
  assert.deepEqual((await repository.listWaitlistByTier(tier.id)).map((entry) => entry.id), [b.id, c.id]);
});

test('a ticket tier with remaining seats rejects a waitlist join', async () => {
  const time = createTestClock(Date.parse('2026-01-01T00:00:00.000Z'));
  const { repository, event, tier } = await createInventory(time);
  await assert.rejects(
    joinWaitlist(repository, 'attendee', { eventId: event.id, tierId: tier.id }, {
      clock: time.clock,
    }),
    { code: 'NOT_SOLD_OUT' },
  );
});

test('an expired offer is rejected and its held seat is passed to the next attendee', async () => {
  const time = createTestClock(Date.parse('2026-01-01T00:00:00.000Z'));
  const { repository, event, tier } = await createInventory(time, { sold: 1 });
  const options = { clock: time.clock, offerTimeMs: 1000, bookingHoldTimeMs: 5000 };
  const first = await joinWaitlist(repository, 'first', {
    eventId: event.id,
    tierId: tier.id,
  }, options);
  const second = await joinWaitlist(repository, 'second', {
    eventId: event.id,
    tierId: tier.id,
  }, options);
  await releaseSeatsAndOffer(repository, tier.id, 1, options);
  time.advance(1001);

  await assert.rejects(
    acceptWaitlistOffer(repository, 'first', first.id, options),
    { code: 'OFFER_EXPIRED' },
  );
  const nextOffer = await listWaitlistOffers(repository, 'second', options);
  assert.equal(nextOffer[0].id, second.id);
  assert.equal((await repository.findTierById(tier.id)).sold, 1);
});

test('maintenance expires unpaid holds, releases their seats, and offers them onward', async () => {
  const time = createTestClock(Date.parse('2026-01-01T00:00:00.000Z'));
  const { repository, event, tier } = await createInventory(time);
  const options = { clock: time.clock, bookingHoldTimeMs: 1000, offerTimeMs: 5000 };
  const booking = await createBooking(repository, 'expired-attendee', {
    eventId: event.id,
    tierId: tier.id,
    quantity: 1,
  }, options);
  const waiting = await joinWaitlist(repository, 'waiting-attendee', {
    eventId: event.id,
    tierId: tier.id,
  }, options);
  time.advance(1001);

  const result = await runMaintenance(repository, options);
  assert.equal(result.cancelledBookings, 1);
  assert.equal((await repository.findBookingByReference(booking.reference)).status, 'cancelled');
  assert.equal((await repository.findTierById(tier.id)).sold, 1);
  assert.equal((await listWaitlistOffers(repository, 'waiting-attendee', options))[0].id, waiting.id);
  await assert.rejects(
    payBooking(repository, createMockPaymentGateway(), 'expired-attendee', booking.reference, {}, options),
    { code: 'BOOKING_EXPIRED' },
  );
});

test('maintenance leaves paid bookings and their reserved seats unchanged', async () => {
  const time = createTestClock(Date.parse('2026-01-01T00:00:00.000Z'));
  const { repository, event, tier } = await createInventory(time);
  const options = { clock: time.clock, bookingHoldTimeMs: 1000 };
  const gateway = createMockPaymentGateway();
  const booking = await createBooking(repository, 'paid-attendee', {
    eventId: event.id,
    tierId: tier.id,
    quantity: 1,
  }, options);
  await payBooking(repository, gateway, 'paid-attendee', booking.reference, {}, options);
  time.advance(1001);

  const result = await runMaintenance(repository, options);
  assert.equal(result.cancelledBookings, 0);
  assert.equal((await repository.findBookingByReference(booking.reference)).status, 'paid');
  assert.equal((await repository.findTierById(tier.id)).sold, 1);
});

test('SQLite persists waitlist offers and converts an accepted offer into a pending booking', async () => {
  const database = createDatabase(':memory:');
  const repository = new SQLiteRepository(database);
  const time = createTestClock(Date.parse('2026-01-01T00:00:00.000Z'));
  try {
    const { event, tier } = await createInventoryInRepository(repository, time);
    for (const id of ['sqlite-first', 'sqlite-next']) {
      await repository.createUser({
        id,
        displayName: id,
        email: `${id}@example.test`,
        passwordHash: 'test-hash',
        role: 'attendee',
      });
    }
    const options = { clock: time.clock, offerTimeMs: 1000, bookingHoldTimeMs: 5000 };
    const first = await joinWaitlist(repository, 'sqlite-first', {
      eventId: event.id,
      tierId: tier.id,
    }, options);
    await joinWaitlist(repository, 'sqlite-next', { eventId: event.id, tierId: tier.id }, options);
    await releaseSeatsAndOffer(repository, tier.id, 1, options);
    const accepted = await acceptWaitlistOffer(repository, 'sqlite-first', first.id, options);
    assert.equal(accepted.status, 'pending');
    assert.equal(accepted.userId, 'sqlite-first');
    assert.equal((await repository.findTierById(tier.id)).sold, 1);
    assert.equal((await repository.findWaitlistEntry(first.id)).status, 'accepted');
  } finally {
    database.close();
  }
});

async function createInventoryInRepository(repository, clock) {
  const event = {
    id: 'build-8-sqlite-event',
    title: 'Build 8 SQLite Event',
    name: 'Build 8 SQLite Event',
    city: 'Lagos',
    venue: 'Test Hall',
    date: new Date(clock.now() + 10 * DAY_MS).toISOString(),
    status: 'PUBLISHED',
    organizerId: 'sqlite-organizer',
  };
  const tier = {
    id: 'build-8-sqlite-tier',
    eventId: event.id,
    name: 'General',
    priceCents: 101,
    capacity: 1,
    sold: 1,
  };
  await repository.saveEvent(event);
  await repository.saveTier(tier);
  return { event, tier };
}
