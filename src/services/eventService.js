import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { searchEvents } from '../domain/eventSearch.js';
import { requireInteger, requireIsoDate, requireRecord, requireText } from './validation.js';

async function findEvent(repository, eventId) {
  const event = await repository.findEventById(eventId);
  if (!event) {
    throw new DomainError(`Event ${eventId} was not found.`, 'NOT_FOUND');
  }
  return event;
}

function requireOwner(event, userId) {
  if (event.organizerId !== userId) {
    throw new DomainError('Only the event organizer can change this event.', 'FORBIDDEN');
  }
}

export async function createEvent(repository, userId, details) {
  requireText(userId, 'userId');
  requireRecord(details, 'Event details');
  const event = {
    id: newId(),
    title: requireText(details.title, 'title'),
    name: requireText(details.title, 'title'),
    city: requireText(details.city, 'city'),
    venue: requireText(details.venue, 'venue'),
    date: details.date,
    status: 'DRAFT',
    organizerId: userId,
  };
  requireIsoDate(event.date);
  return repository.saveEvent(event);
}

export async function addTier(repository, userId, eventId, details) {
  requireText(userId, 'userId');
  requireRecord(details, 'Ticket tier details');
  const event = await findEvent(repository, eventId);
  requireOwner(event, userId);

  const tier = {
    id: newId(),
    eventId: event.id,
    name: requireText(details.name, 'name'),
    priceCents: details.priceCents,
    capacity: details.capacity,
    sold: 0,
  };
  requireInteger(tier.priceCents, 'priceCents', 0);
  requireInteger(tier.capacity, 'capacity', 1);
  return repository.saveTier(tier);
}

export async function publishEvent(repository, userId, eventId) {
  requireText(userId, 'userId');
  const event = await findEvent(repository, eventId);
  requireOwner(event, userId);
  const tiers = await repository.listTiersForEvent(event.id);
  if (tiers.length === 0) {
    throw new DomainError(
      'An event must have at least one ticket tier before publishing.',
      'INVALID_STATE',
    );
  }

  event.status = 'PUBLISHED';
  return repository.saveEvent(event);
}

function parseOnlyAvailable(value) {
  if (value === undefined || value === false || value === 'false') {
    return false;
  }
  if (value === true || value === 'true') {
    return true;
  }
  throw new DomainError('onlyAvailable must be true or false.', 'VALIDATION');
}

function parseMaxPrice(value) {
  if (value === undefined) {
    return undefined;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (typeof value === 'string' && value.trim() === '') {
    throw new DomainError('maxPriceCents must be a whole number of cents.', 'VALIDATION');
  }
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new DomainError('maxPriceCents must be a whole number of cents.', 'VALIDATION');
  }
  return parsed;
}

export async function listEvents(repository, filters = {}) {
  requireRecord(filters, 'Event filters');
  const events = await repository.listEvents();
  const summaries = [];
  for (const event of events) {
    if (event.status !== 'PUBLISHED') {
      continue;
    }
    const tiers = await repository.listTiersForEvent(event.id);
    summaries.push({
      ...event,
      published: true,
      tiers,
      availableSeats: tiers.reduce((total, tier) => total + tier.capacity - tier.sold, 0),
    });
  }

  const criteria = {
    q: filters.q,
    city: filters.city,
    from: filters.from,
    to: filters.to,
    maxPriceCents: parseMaxPrice(filters.maxPriceCents),
    onlyAvailable: parseOnlyAvailable(filters.onlyAvailable),
  };
  return searchEvents(summaries, criteria, filters.sortBy ?? 'date');
}

export async function getPublishedEvent(repository, eventId) {
  const event = await repository.findEventById(eventId);
  if (!event || event.status !== 'PUBLISHED') {
    throw new DomainError(`Event ${eventId} was not found.`, 'NOT_FOUND');
  }
  const tiers = await repository.listTiersForEvent(event.id);
  return {
    ...event,
    published: true,
    tiers,
    availableSeats: tiers.reduce(
      (total, tier) => total + tier.capacity - tier.sold,
      0,
    ),
  };
}

export async function listOrganizerEvents(repository, organizerId) {
  const events = await repository.listEvents();
  const ownedEvents = [];
  for (const event of events) {
    if (event.organizerId !== organizerId) {
      continue;
    }
    const tiers = await repository.listTiersForEvent(event.id);
    ownedEvents.push({
      ...event,
      published: event.status === 'PUBLISHED',
      tiers,
      availableSeats: tiers.reduce(
        (total, tier) => total + tier.capacity - tier.sold,
        0,
      ),
    });
  }
  return ownedEvents;
}
