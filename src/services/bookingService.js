import { DomainError } from '../domain/errors.js';
import { assertTransition } from '../domain/bookingStateMachine.js';
import { calculateRefund } from '../domain/refundPolicy.js';
import { newId, newReference } from '../domain/ids.js';
import { systemClock } from '../lib/clock.js';
import { signTicketToken } from '../lib/ticketToken.js';
import { BOOKING_HOLD_TIME_MS, WAITLIST_OFFER_TIME_MS } from '../config.js';
import { requireInteger, requireRecord, requireText } from './validation.js';
import { releaseSeatsAndOffer } from './seatService.js';

async function findEvent(repository, eventId) {
  const event = await repository.findEventById(eventId);
  if (!event) {
    throw new DomainError(`Event ${eventId} was not found.`, 'NOT_FOUND');
  }
  return event;
}

async function findBooking(repository, reference) {
  const booking = await repository.findBookingByReference(reference);
  if (!booking) {
    throw new DomainError(`Booking ${reference} was not found.`, 'NOT_FOUND');
  }
  return booking;
}

function requireBookingOwner(booking, userId) {
  if (booking.userId !== userId) {
    throw new DomainError('The requested booking was not found.', 'NOT_FOUND');
  }
}

export async function getBooking(
  repository,
  userId,
  reference,
  { clock = systemClock } = {},
) {
  requireText(userId, 'userId');
  requireText(reference, 'reference');
  const booking = await findBooking(repository, reference);
  requireBookingOwner(booking, userId);
  return addRefundPreview(repository, booking, clock);
}

async function addRefundPreview(repository, booking, clock) {
  if (booking.status !== 'paid') {
    return booking;
  }
  const withTicketCode = {
    ...booking,
    ticketCode: signTicketToken(booking.reference, { now: clock.now().getTime() }),
  };
  const event = await repository.findEventById(booking.eventId);
  if (!event) {
    throw new DomainError('The booking event was not found.', 'NOT_FOUND');
  }
  try {
    return {
      ...withTicketCode,
      refundCents: calculateRefund({
        amountCents: booking.totalPriceCents,
        startsAt: event.date,
        now: clock.now(),
      }),
    };
  } catch (error) {
    if (error.code === 'EVENT_STARTED') {
      return { ...withTicketCode, refundCents: null };
    }
    throw error;
  }
}

export async function listBookings(repository, userId, { clock = systemClock } = {}) {
  requireText(userId, 'userId');
  const bookings = await repository.listBookingsByUserId(userId);
  return Promise.all(bookings.map((booking) => addRefundPreview(repository, booking, clock)));
}

export async function createBooking(
  repository,
  userId,
  details,
  {
    clock = systemClock,
    bookingHoldTimeMs = BOOKING_HOLD_TIME_MS,
  } = {},
) {
  requireText(userId, 'userId');
  requireRecord(details, 'Booking details');
  const eventId = requireText(details.eventId, 'eventId');
  const tierId = requireText(details.tierId, 'tierId');
  const event = await findEvent(repository, eventId);
  if (event.status !== 'PUBLISHED') {
    throw new DomainError('Tickets can only be booked for published events.', 'INVALID_STATE');
  }

  const tier = await repository.findTierById(tierId);
  if (!tier || tier.eventId !== event.id) {
    throw new DomainError(`Ticket tier ${tierId} was not found for this event.`, 'NOT_FOUND');
  }
  requireInteger(details.quantity, 'quantity', 1);
  if (details.quantity > 10) {
    throw new DomainError('A booking can contain at most 10 tickets.', 'VALIDATION');
  }
  requireInteger(tier.priceCents, 'priceCents', 0);

  const totalPriceCents = tier.priceCents * details.quantity;
  if (!Number.isSafeInteger(totalPriceCents)) {
    throw new DomainError('Booking total exceeds the supported whole-cent range.', 'VALIDATION');
  }
  const attendeeName = details.attendeeName === undefined
    ? userId
    : requireText(details.attendeeName, 'attendeeName');
  let reference = newReference();
  while (await repository.findBookingByReference(reference)) {
    reference = newReference();
  }
  const reservedRows = await repository.reserveSeats(tier.id, details.quantity);
  if (reservedRows === 0) {
    throw new DomainError(`There are not enough tickets remaining in ${tier.name}.`, 'SOLD_OUT');
  }

  const createdAt = clock.now();
  const booking = {
    id: newId(),
    reference,
    eventId: event.id,
    tierId: tier.id,
    userId,
    attendeeName,
    quantity: details.quantity,
    unitPriceCents: tier.priceCents,
    totalPriceCents,
    status: 'pending',
    createdAt: createdAt.toISOString(),
    heldUntil: new Date(createdAt.getTime() + bookingHoldTimeMs).toISOString(),
  };

  return repository.saveBooking(booking);
}

export async function payBooking(
  repository,
  paymentGateway,
  userId,
  reference,
  details = {},
  {
    clock = systemClock,
    offerTimeMs = WAITLIST_OFFER_TIME_MS,
  } = {},
) {
  requireText(userId, 'userId');
  requireText(reference, 'reference');
  requireRecord(details, 'Payment details');

  const booking = await findBooking(repository, reference);
  requireBookingOwner(booking, userId);
  const now = clock.now();
  if (booking.status === 'cancelled' && booking.cancelReason === 'hold_expired') {
    throw new DomainError('The booking hold has expired.', 'BOOKING_EXPIRED');
  }
  if (booking.heldUntil && Date.parse(booking.heldUntil) <= now.getTime()) {
    if (
      booking.status === 'pending'
      && await repository.compareAndSetBookingStatus(
        reference,
        'pending',
        'cancelled',
        { cancelReason: 'hold_expired' },
      )
    ) {
      await releaseSeatsAndOffer(repository, booking.tierId, booking.quantity, {
        clock,
        offerTimeMs,
      });
    }
    if (booking.status === 'pending' || booking.status === 'cancelled') {
      throw new DomainError('The booking hold has expired.', 'BOOKING_EXPIRED');
    }
  }
  assertTransition(booking.status, 'paid');

  const decline = details.decline ?? false;
  if (typeof decline !== 'boolean') {
    throw new DomainError('decline must be a boolean.', 'VALIDATION');
  }
  const payment = await paymentGateway.charge({ decline });
  if (payment.status === 'declined') {
    throw new DomainError('The mock payment was declined.', 'PAYMENT_DECLINED');
  }
  if (payment.status !== 'success') {
    throw new DomainError('The payment gateway returned an invalid result.', 'PAYMENT_FAILED');
  }

  const changed = await repository.compareAndSetBookingStatus(reference, 'pending', 'paid');
  if (!changed) {
    throw new DomainError('The booking can no longer be paid.', 'INVALID_TRANSITION');
  }
  return findBooking(repository, reference);
}

export async function cancelBooking(
  repository,
  paymentGateway,
  userId,
  reference,
  {
    clock = systemClock,
    offerTimeMs = WAITLIST_OFFER_TIME_MS,
  } = {},
) {
  requireText(userId, 'userId');
  requireText(reference, 'reference');

  const booking = await findBooking(repository, reference);
  requireBookingOwner(booking, userId);
  const paid = booking.status === 'paid';
  const nextStatus = paid ? 'refunded' : 'cancelled';
  assertTransition(booking.status, nextStatus);
  let refundCents = 0;
  if (paid) {
    const event = await findEvent(repository, booking.eventId);
    refundCents = calculateRefund({
      amountCents: booking.totalPriceCents,
      startsAt: event.date,
      now: clock.now(),
    });
  }

  const changed = await repository.compareAndSetBookingStatus(
    reference,
    booking.status,
    nextStatus,
  );
  if (!changed) {
    throw new DomainError('The booking has already changed state.', 'INVALID_TRANSITION');
  }

  if (paid) {
    const refund = await paymentGateway.refund({
      amountCents: refundCents,
      bookingReference: booking.reference,
      idempotencyKey: booking.id,
    });
    if (refund.status !== 'success') {
      throw new DomainError('The mock payment refund failed.', 'PAYMENT_FAILED');
    }
  }
  await releaseSeatsAndOffer(repository, booking.tierId, booking.quantity, {
    clock,
    offerTimeMs,
  });
  return { ...booking, status: nextStatus, refundCents };
}
