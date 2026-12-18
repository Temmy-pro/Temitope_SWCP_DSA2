import { DomainError } from './errors.js';
import { newId, newReference } from './ids.js';
import { Queue } from './waitlistQueue.js';

const MAX_TICKETS_PER_BOOKING = 10;

function requireRecord(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError(`${label} must be an object.`);
  }
}

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new DomainError(`${label} must be a non-empty string.`);
  }

  return value.trim();
}

function requireStore(store) {
  if (
    store === null ||
    typeof store !== 'object' ||
    !(store.events instanceof Map) ||
    !(store.bookingsByReference instanceof Map)
  ) {
    throw new DomainError('A valid store is required.');
  }
}

function requireEvent(store, eventId) {
  const event = store.events.get(requireNonEmptyString(eventId, 'eventId'));
  if (!event) {
    throw new DomainError('Event not found.', 'NOT_FOUND');
  }

  return event;
}

function requireTier(event, tierId) {
  const tier = event.tiers.get(requireNonEmptyString(tierId, 'tierId'));
  if (!tier) {
    throw new DomainError('Ticket tier not found.', 'NOT_FOUND');
  }

  return tier;
}

function createUniqueReference(store) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const reference = newReference();
    if (!store.bookingsByReference.has(reference)) {
      return reference;
    }
  }

  throw new DomainError('Could not generate a unique booking reference.', 'ID_GENERATION');
}

export function createStore() {
  return {
    events: new Map(),
    bookingsByReference: new Map()
  };
}

export function createEvent(store, details) {
  requireStore(store);
  requireRecord(details, 'Event details');

  const event = {
    id: newId(),
    name: requireNonEmptyString(details.name, 'Event name'),
    tiers: new Map()
  };

  store.events.set(event.id, event);
  return event;
}

export function addTier(store, eventId, details) {
  requireStore(store);
  requireRecord(details, 'Tier details');

  const event = requireEvent(store, eventId);
  const name = requireNonEmptyString(details.name, 'Tier name');
  const { capacity, priceCents } = details;

  if (!Number.isSafeInteger(capacity) || capacity < 1) {
    throw new DomainError('Tier capacity must be a positive whole number.');
  }
  if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
    throw new DomainError('priceCents must be a non-negative whole number of cents.');
  }

  const tier = {
    id: newId(),
    name,
    capacity,
    available: capacity,
    priceCents,
    waitlist: new Queue()
  };

  event.tiers.set(tier.id, tier);
  return tier;
}

export function bookTickets(store, details) {
  requireStore(store);
  requireRecord(details, 'Booking details');

  const event = requireEvent(store, details.eventId);
  const tier = requireTier(event, details.tierId);
  const attendeeName = requireNonEmptyString(details.attendeeName, 'Attendee name');
  const { quantity } = details;

  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_TICKETS_PER_BOOKING) {
    throw new DomainError(`quantity must be a whole number from 1 to ${MAX_TICKETS_PER_BOOKING}.`);
  }
  if (quantity > tier.available) {
    throw new DomainError('Not enough tickets are available.', 'SOLD_OUT');
  }

  const totalCents = tier.priceCents * quantity;
  if (!Number.isSafeInteger(totalCents)) {
    throw new DomainError('Booking total exceeds the safe whole-cent range.');
  }

  const reference = createUniqueReference(store);
  const booking = {
    id: newId(),
    reference,
    eventId: event.id,
    tierId: tier.id,
    attendeeName,
    quantity,
    totalCents,
    status: 'confirmed'
  };

  tier.available -= quantity;
  store.bookingsByReference.set(reference, booking);
  return booking;
}

export function cancelBooking(store, reference) {
  requireStore(store);
  const bookingReference = requireNonEmptyString(reference, 'reference');
  const booking = store.bookingsByReference.get(bookingReference);

  if (!booking) {
    throw new DomainError('Booking not found.', 'NOT_FOUND');
  }
  if (booking.status === 'cancelled') {
    throw new DomainError('Booking has already been cancelled.', 'ALREADY_CANCELLED');
  }

  const event = requireEvent(store, booking.eventId);
  const tier = requireTier(event, booking.tierId);

  booking.status = 'cancelled';
  tier.available += booking.quantity;
  return booking;
}

export function findBookingByReference(store, reference) {
  requireStore(store);
  const bookingReference = requireNonEmptyString(reference, 'reference');
  return store.bookingsByReference.get(bookingReference) ?? null;
}

export function joinWaitlist(store, details) {
  requireStore(store);
  requireRecord(details, 'Waitlist details');

  const event = requireEvent(store, details.eventId);
  const tier = requireTier(event, details.tierId);
  const attendeeName = requireNonEmptyString(details.attendeeName, 'Attendee name');

  if (tier.available > 0) {
    throw new DomainError('The ticket tier is not sold out.', 'NOT_SOLD_OUT');
  }

  const entry = {
    id: newId(),
    eventId: event.id,
    tierId: tier.id,
    attendeeName
  };

  tier.waitlist.enqueue(entry);
  return entry;
}
