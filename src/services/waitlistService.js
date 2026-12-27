import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';
import { BOOKING_HOLD_TIME_MS, WAITLIST_OFFER_TIME_MS } from '../config.js';
import { systemClock } from '../lib/clock.js';
import { requireInteger, requireText } from './validation.js';
import { offerAvailableSeats } from './seatService.js';

function requireWaitlistResult(result) {
  if (result.code) {
    const messages = {
      NOT_SOLD_OUT: 'The ticket tier still has seats available.',
      ALREADY_ON_WAITLIST: 'You are already on this waitlist.',
    };
    throw new DomainError(messages[result.code], result.code);
  }
  return result.entry;
}

export async function joinWaitlist(
  repository,
  userId,
  details,
  { clock = systemClock } = {},
) {
  requireText(userId, 'userId');
  if (details === null || typeof details !== 'object' || Array.isArray(details)) {
    throw new DomainError('Waitlist details must be an object.', 'VALIDATION');
  }
  const eventId = requireText(details.eventId, 'eventId');
  const tierId = requireText(details.tierId, 'tierId');
  const quantity = details.quantity ?? 1;
  requireInteger(quantity, 'quantity', 1);
  if (quantity > 10) {
    throw new DomainError('A waitlist request can contain at most 10 tickets.', 'VALIDATION');
  }
  const event = await repository.findEventById(eventId);
  if (!event || event.status !== 'PUBLISHED') {
    throw new DomainError(`Event ${eventId} was not found.`, 'NOT_FOUND');
  }
  const tier = await repository.findTierById(tierId);
  if (!tier || tier.eventId !== eventId) {
    throw new DomainError(`Ticket tier ${tierId} was not found for this event.`, 'NOT_FOUND');
  }
  const result = await repository.joinWaitlist({
    id: newId(),
    eventId,
    tierId,
    userId,
    quantity,
    joinedAt: clock.now().toISOString(),
  });
  return requireWaitlistResult(result);
}

export async function listWaitlistOffers(
  repository,
  userId,
  options = {},
) {
  await expireWaitlistOffers(repository, options);
  return repository.listWaitlistOffersForUser(userId);
}

export async function expireWaitlistOffers(
  repository,
  {
    clock = systemClock,
    offerTimeMs,
  } = {},
) {
  const now = clock.now().toISOString();
  const expiredIds = await repository.listExpiredWaitlistOffers(now);
  const expired = [];
  for (const id of expiredIds) {
    const entry = await repository.findWaitlistEntry(id);
    if (!entry || !(await repository.expireWaitlistOffer(id, now))) {
      continue;
    }
    expired.push(entry);
    await offerAvailableSeats(repository, entry.tierId, { clock, offerTimeMs });
  }
  return expired;
}

export async function acceptWaitlistOffer(
  repository,
  userId,
  offerId,
  {
    clock = systemClock,
    bookingHoldTimeMs = BOOKING_HOLD_TIME_MS,
    offerTimeMs = WAITLIST_OFFER_TIME_MS,
  } = {},
) {
  requireText(userId, 'userId');
  requireText(offerId, 'offerId');
  const entry = await repository.findWaitlistEntry(offerId);
  if (!entry || entry.userId !== userId) {
    throw new DomainError('The waitlist offer was not found.', 'NOT_FOUND');
  }

  const now = clock.now();
  if (
    entry.status === 'offered'
    && Date.parse(entry.offerExpiresAt) <= now.getTime()
  ) {
    if (await repository.expireWaitlistOffer(entry.id, now.toISOString())) {
      await offerAvailableSeats(repository, entry.tierId, { clock, offerTimeMs });
    }
    throw new DomainError('The waitlist offer has expired.', 'OFFER_EXPIRED');
  }
  if (entry.status !== 'offered') {
    throw new DomainError('The waitlist offer has expired or was already used.', 'OFFER_EXPIRED');
  }

  const tier = await repository.findTierById(entry.tierId);
  if (!tier) {
    throw new DomainError('The ticket tier was not found.', 'NOT_FOUND');
  }
  const totalPriceCents = tier.priceCents * entry.quantity;
  if (!Number.isSafeInteger(totalPriceCents)) {
    throw new DomainError('Booking total exceeds the supported whole-cent range.', 'VALIDATION');
  }
  let reference = newReference();
  while (await repository.findBookingByReference(reference)) {
    reference = newReference();
  }
  const booking = {
    id: newId(),
    reference,
    eventId: entry.eventId,
    tierId: entry.tierId,
    userId,
    attendeeName: userId,
    quantity: entry.quantity,
    unitPriceCents: tier.priceCents,
    totalPriceCents,
    status: 'pending',
    createdAt: now.toISOString(),
    heldUntil: new Date(now.getTime() + bookingHoldTimeMs).toISOString(),
  };
  const accepted = await repository.acceptWaitlistOffer(
    entry.id,
    userId,
    booking,
    now.toISOString(),
  );
  if (!accepted) {
    const currentEntry = await repository.findWaitlistEntry(offerId);
    if (!currentEntry || currentEntry.status !== 'offered') {
      throw new DomainError('The waitlist offer has expired or was already used.', 'OFFER_EXPIRED');
    }
    throw new DomainError('The waitlist offer has expired.', 'OFFER_EXPIRED');
  }
  return repository.findBookingByReference(reference);
}
