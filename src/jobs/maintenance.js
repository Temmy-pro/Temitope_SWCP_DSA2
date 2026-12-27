import { assertTransition } from '../domain/bookingStateMachine.js';
import { BOOKING_HOLD_TIME_MS, WAITLIST_OFFER_TIME_MS } from '../config.js';
import { systemClock } from '../lib/clock.js';
import { releaseSeatsAndOffer } from '../services/seatService.js';
import { expireWaitlistOffers } from '../services/waitlistService.js';

export async function runMaintenance(
  repository,
  {
    clock = systemClock,
    bookingHoldTimeMs = BOOKING_HOLD_TIME_MS,
    offerTimeMs = WAITLIST_OFFER_TIME_MS,
  } = {},
) {
  const now = clock.now();
  const nowIso = now.toISOString();
  let cancelledBookings = 0;
  for (const booking of await repository.listBookings()) {
    if (booking.status !== 'pending') {
      continue;
    }
    const expiresAt = booking.heldUntil
      ? Date.parse(booking.heldUntil)
      : booking.createdAt
        ? Date.parse(booking.createdAt) + bookingHoldTimeMs
        : Number.NEGATIVE_INFINITY;
    if (expiresAt > now.getTime()) {
      continue;
    }
    assertTransition(booking.status, 'cancelled');
    const changed = await repository.compareAndSetBookingStatus(
      booking.reference,
      'pending',
      'cancelled',
      { cancelReason: 'hold_expired' },
    );
    if (!changed) {
      continue;
    }
    await releaseSeatsAndOffer(repository, booking.tierId, booking.quantity, {
      clock,
      offerTimeMs,
    });
    cancelledBookings += 1;
  }
  const expiredOffers = await expireWaitlistOffers(repository, { clock, offerTimeMs });
  return { cancelledBookings, expiredOffers: expiredOffers.length, ranAt: nowIso };
}
