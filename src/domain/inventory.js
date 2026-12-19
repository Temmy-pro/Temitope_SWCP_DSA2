import { DomainError } from './errors.js';
import { newId, newReference } from './ids.js';
import { Queue } from './waitlistQueue.js';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function requireStore(store) {
  if (
    !isRecord(store)
    || !(store.events instanceof Map)
    || !(store.tiers instanceof Map)
    || !(store.bookings instanceof Map)
    || !(store.bookingsByReference instanceof Map)
    || !(store.waitlists instanceof Map)
  ) {
    throw new DomainError('A valid inventory store is required.', 'VALIDATION');
  }
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new DomainError(`${field} must be a non-empty string.`, 'VALIDATION');
  }
  return value.trim();
}

function requireIsoDate(value, field = 'date') {
  if (
    typeof value !== 'string'
    || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(value)
    || !Number.isFinite(Date.parse(value))
  ) {
    throw new DomainError(`${field} must be a valid ISO date.`, 'VALIDATION');
  }

  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const parsedDate = new Date(0);
  parsedDate.setUTCHours(0, 0, 0, 0);
  parsedDate.setUTCFullYear(year, month - 1, day);
  if (
    parsedDate.getUTCFullYear() !== year
    || parsedDate.getUTCMonth() !== month - 1
    || parsedDate.getUTCDate() !== day
  ) {
    throw new DomainError(`${field} must be a valid ISO date.`, 'VALIDATION');
  }
}

function requireInteger(value, field, minimum) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new DomainError(`${field} must be a whole number of at least ${minimum}.`, 'VALIDATION');
  }
}

function requireInputObject(value, field) {
  if (!isRecord(value)) {
    throw new DomainError(`${field} must be an object.`, 'VALIDATION');
  }
}

function requireEvent(store, eventId) {
  requireText(eventId, 'eventId');
  const event = store.events.get(eventId);
  if (!event) {
    throw new DomainError(`Event ${eventId} was not found.`, 'NOT_FOUND');
  }
  return event;
}

function requireTier(store, eventId, tierId) {
  requireText(tierId, 'tierId');
  const tier = store.tiers.get(tierId);
  if (!tier || tier.eventId !== eventId) {
    throw new DomainError(`Ticket tier ${tierId} was not found for this event.`, 'NOT_FOUND');
  }
  return tier;
}

export function createStore() {
  return {
    events: new Map(),
    tiers: new Map(),
    bookings: new Map(),
    bookingsByReference: new Map(),
    waitlists: new Map(),
  };
}

export function createEvent(store, details) {
  requireStore(store);
  requireInputObject(details, 'Event details');
  const title = requireText(details.title, 'title');
  const city = requireText(details.city, 'city');
  const venue = requireText(details.venue, 'venue');
  requireIsoDate(details.date);

  const event = {
    id: newId(),
    title,
    name: title,
    city,
    venue,
    date: details.date,
    status: 'DRAFT',
  };
  store.events.set(event.id, event);
  return event;
}

export function addTier(store, eventId, details) {
  requireStore(store);
  const event = requireEvent(store, eventId);
  requireInputObject(details, 'Tier details');
  const name = requireText(details.name, 'name');
  requireInteger(details.priceCents, 'priceCents', 0);
  requireInteger(details.capacity, 'capacity', 1);

  const tier = {
    id: newId(),
    eventId: event.id,
    name,
    priceCents: details.priceCents,
    capacity: details.capacity,
    sold: 0,
  };
  store.tiers.set(tier.id, tier);
  return tier;
}

export function publishEvent(store, eventId) {
  requireStore(store);
  const event = requireEvent(store, eventId);
  const hasTiers = Array.from(store.tiers.values()).some((tier) => tier.eventId === event.id);
  if (!hasTiers) {
    throw new DomainError('An event must have at least one ticket tier before publishing.', 'INVALID_STATE');
  }

  event.status = 'PUBLISHED';
  return event;
}

export function unpublishEvent(store, eventId) {
  requireStore(store);
  const event = requireEvent(store, eventId);
  event.status = 'DRAFT';
  return event;
}

export function listEventSummaries(store, { publishedOnly = true } = {}) {
  requireStore(store);
  if (typeof publishedOnly !== 'boolean') {
    throw new DomainError('publishedOnly must be a boolean.', 'VALIDATION');
  }

  return Array.from(store.events.values())
    .filter((event) => !publishedOnly || event.status === 'PUBLISHED')
    .map((event) => {
      const tiers = Array.from(store.tiers.values())
        .filter((tier) => tier.eventId === event.id)
        .map((tier) => ({ ...tier }));
      const availableSeats = tiers.reduce(
        (total, tier) => total + tier.capacity - tier.sold,
        0,
      );
      return {
        ...event,
        published: event.status === 'PUBLISHED',
        tiers,
        availableSeats,
      };
    });
}

export function bookTickets(store, details) {
  requireStore(store);
  requireInputObject(details, 'Booking details');
  const event = requireEvent(store, details.eventId);
  const tier = requireTier(store, event.id, details.tierId);
  if (event.status !== 'PUBLISHED') {
    throw new DomainError('Tickets can only be booked for published events.', 'INVALID_STATE');
  }
  const attendeeName = requireText(details.attendeeName, 'attendeeName');
  requireInteger(details.quantity, 'quantity', 1);
  if (details.quantity > 10) {
    throw new DomainError('A booking can contain at most 10 tickets.', 'VALIDATION');
  }

  const available = tier.capacity - tier.sold;
  if (available < details.quantity) {
    throw new DomainError(
      `Only ${available} ticket(s) remain in ${tier.name}.`,
      'SOLD_OUT',
    );
  }
  const totalPriceCents = tier.priceCents * details.quantity;
  if (!Number.isSafeInteger(totalPriceCents)) {
    throw new DomainError('Booking total exceeds the supported whole-cent range.', 'VALIDATION');
  }

  let reference = newReference();
  while (store.bookingsByReference.has(reference)) {
    reference = newReference();
  }

  const booking = {
    id: newId(),
    reference,
    eventId: event.id,
    tierId: tier.id,
    attendeeName,
    quantity: details.quantity,
    unitPriceCents: tier.priceCents,
    totalPriceCents,
    status: 'PENDING',
  };

  tier.sold += booking.quantity;
  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking);
  return booking;
}

export function cancelBooking(store, reference) {
  requireStore(store);
  requireText(reference, 'reference');
  const booking = store.bookingsByReference.get(reference);
  if (!booking) {
    throw new DomainError(`Booking ${reference} was not found.`, 'NOT_FOUND');
  }
  if (booking.status === 'CANCELLED') {
    throw new DomainError(`Booking ${reference} has already been cancelled.`, 'ALREADY_CANCELLED');
  }

  const tier = store.tiers.get(booking.tierId);
  if (!tier) {
    throw new DomainError('The booking ticket tier was not found.', 'NOT_FOUND');
  }

  booking.status = 'CANCELLED';
  tier.sold -= booking.quantity;
  return booking;
}

export function findBookingByReference(store, reference) {
  requireStore(store);
  requireText(reference, 'reference');
  return store.bookingsByReference.get(reference);
}

export function joinWaitlist(store, details) {
  requireStore(store);
  requireInputObject(details, 'Waitlist details');
  const event = requireEvent(store, details.eventId);
  const tier = requireTier(store, event.id, details.tierId);
  const attendeeName = requireText(details.attendeeName, 'attendeeName');

  let queue = store.waitlists.get(tier.id);
  if (!queue) {
    queue = new Queue();
    store.waitlists.set(tier.id, queue);
  }

  const entry = { id: newId(), eventId: event.id, tierId: tier.id, attendeeName };
  queue.enqueue(entry);
  return entry;
}
