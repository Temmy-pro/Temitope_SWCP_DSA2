import { DomainError } from '../domain/errors.js';
import { assertTransition } from '../domain/bookingStateMachine.js';
import { newId, newReference } from '../domain/ids.js';
import { requireInteger, requireRecord, requireText } from './validation.js';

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
    throw new DomainError('Only the attendee who made this booking can change it.', 'FORBIDDEN');
  }
}

export async function createBooking(repository, userId, details) {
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
  if (tier.capacity - tier.sold < details.quantity) {
    throw new DomainError(
      `Only ${tier.capacity - tier.sold} ticket(s) remain in ${tier.name}.`,
      'SOLD_OUT',
    );
  }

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
  };

  tier.sold += booking.quantity;
  await repository.saveTier(tier);
  return repository.saveBooking(booking);
}

export async function payBooking(repository, paymentGateway, userId, reference, details = {}) {
  requireText(userId, 'userId');
  requireText(reference, 'reference');
  requireRecord(details, 'Payment details');

  const booking = await findBooking(repository, reference);
  requireBookingOwner(booking, userId);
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

  booking.status = 'paid';
  return repository.saveBooking(booking);
}

export async function cancelBooking(repository, userId, reference) {
  requireText(userId, 'userId');
  requireText(reference, 'reference');

  const booking = await findBooking(repository, reference);
  requireBookingOwner(booking, userId);
  if (booking.status !== 'pending') {
    throw new DomainError('Only pending bookings can be cancelled in this build.', 'INVALID_TRANSITION');
  }
  assertTransition(booking.status, 'cancelled');

  const tier = await repository.findTierById(booking.tierId);
  if (!tier) {
    throw new DomainError('The booking ticket tier was not found.', 'NOT_FOUND');
  }
  tier.sold -= booking.quantity;
  booking.status = 'cancelled';
  await repository.saveTier(tier);
  return repository.saveBooking(booking);
}
