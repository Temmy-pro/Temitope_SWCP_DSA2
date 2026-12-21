import { events, bookings } from './mockData.js';

const HOLD_MILLISECONDS = 10 * 60 * 1000;
let referenceCounter = 1000;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function rejectApi(code, message) {
  return Promise.reject({ error: { code, message } });
}

function seatsLeft(tier) {
  return tier.capacity - tier.sold;
}

function compareText(left, right) {
  const a = String(left ?? '').toLowerCase();
  const b = String(right ?? '').toLowerCase();
  return a.localeCompare(b);
}

export async function listEvents(filters = {}) {
  let results = events
    .filter((event) => event.status === 'PUBLISHED')
    .map((event) => ({
      ...clone(event),
      availableSeats: event.tiers.reduce((total, tier) => total + seatsLeft(tier), 0),
    }));

  const q = filters.q?.trim().toLowerCase();
  if (q) {
    results = results.filter((event) =>
      event.title.toLowerCase().includes(q)
      || event.venue.toLowerCase().includes(q));
  }

  if (filters.city) {
    results = results.filter((event) =>
      event.city.toLowerCase() === String(filters.city).toLowerCase());
  }

  if (filters.maxPriceCents !== undefined && filters.maxPriceCents !== '') {
    const maxPrice = Number(filters.maxPriceCents);
    if (!Number.isSafeInteger(maxPrice) || maxPrice < 0) {
      throw { error: { code: 'VALIDATION', message: 'Maximum price must be a whole number of cents.' } };
    }
    results = results.filter((event) => {
      if (!event.tiers.length) return false;
      return Math.min(...event.tiers.map((tier) => tier.priceCents)) <= maxPrice;
    });
  }

  const sortBy = filters.sortBy ?? 'date';
  if (!['date', 'price', 'availability'].includes(sortBy)) {
    throw { error: { code: 'VALIDATION', message: 'Unknown event sort option.' } };
  }

  results.sort((left, right) => {
    let difference = 0;
    if (sortBy === 'date') {
      difference = Date.parse(left.date) - Date.parse(right.date);
    } else if (sortBy === 'price') {
      const leftPrice = Math.min(...left.tiers.map((tier) => tier.priceCents));
      const rightPrice = Math.min(...right.tiers.map((tier) => tier.priceCents));
      difference = leftPrice - rightPrice;
    } else {
      difference = right.availableSeats - left.availableSeats;
    }
    return difference || compareText(left.title, right.title) || compareText(left.id, right.id);
  });

  return results;
}

export async function getEvent(eventId) {
  const event = events.find((item) => item.id === eventId);
  if (!event) {
    throw { error: { code: 'NOT_FOUND', message: `Event ${eventId} was not found.` } };
  }
  return clone(event);
}

export async function createBooking(details) {
  if (!details || typeof details !== 'object') {
    return rejectApi('VALIDATION', 'Booking details are required.');
  }
  const event = events.find((item) => item.id === details.eventId);
  if (!event) {
    return rejectApi('NOT_FOUND', 'Event was not found.');
  }
  const tier = event.tiers.find((item) => item.id === details.tierId);
  if (!tier) {
    return rejectApi('NOT_FOUND', 'Ticket tier was not found.');
  }
  if (!Number.isSafeInteger(details.quantity) || details.quantity < 1) {
    return rejectApi('VALIDATION', 'Quantity must be a whole number of at least 1.');
  }
  if (details.quantity > 10) {
    return rejectApi('VALIDATION', 'A booking can contain at most 10 tickets.');
  }
  if (details.quantity > seatsLeft(tier)) {
    return rejectApi('SOLD_OUT', `There are not enough tickets remaining in ${tier.name}.`);
  }

  tier.sold += details.quantity;
  const reference = `EVT-${referenceCounter++}`;
  const booking = {
    id: `booking-${reference}`,
    reference,
    eventId: event.id,
    tierId: tier.id,
    attendeeName: String(details.attendeeName || '').trim() || 'Attendee',
    quantity: details.quantity,
    unitPriceCents: tier.priceCents,
    totalPriceCents: tier.priceCents * details.quantity,
    status: 'pending',
    heldUntil: new Date(Date.now() + HOLD_MILLISECONDS).toISOString(),
  };
  bookings.set(reference, booking);
  return clone(booking);
}

export async function pay(reference, details = {}) {
  const booking = bookings.get(reference);
  if (!booking) {
    throw { error: { code: 'NOT_FOUND', message: 'Booking was not found.' } };
  }
  if (booking.status !== 'pending') {
    throw { error: { code: 'INVALID_TRANSITION', message: 'This booking cannot be paid again.' } };
  }
  if (details.decline === true) {
    throw { error: { code: 'PAYMENT_DECLINED', message: 'The mock payment was declined. Please try again.' } };
  }
  booking.status = 'paid';
  return clone(booking);
}
