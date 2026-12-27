import { DomainError } from '../domain/errors.js';
import { WAITLIST_OFFER_TIME_MS } from '../config.js';
import { systemClock } from '../lib/clock.js';

export async function offerAvailableSeats(
  repository,
  tierId,
  {
    clock = systemClock,
    offerTimeMs = WAITLIST_OFFER_TIME_MS,
  } = {},
) {
  const tier = await repository.findTierById(tierId);
  if (!tier) {
    throw new DomainError('The ticket tier was not found.', 'NOT_FOUND');
  }

  const offers = [];
  for (const entry of await repository.listWaitlistByTier(tierId)) {
    const currentTier = await repository.findTierById(tierId);
    if (currentTier.capacity - currentTier.sold < entry.quantity) {
      break;
    }
    const offeredAt = clock.now();
    const expiresAt = new Date(offeredAt.getTime() + offerTimeMs).toISOString();
    if (await repository.claimWaitlistOffer(entry.id, expiresAt)) {
      offers.push({ ...entry, status: 'offered', offerExpiresAt: expiresAt });
    }
  }
  return offers;
}

export async function releaseSeatsAndOffer(
  repository,
  tierId,
  quantity,
  options = {},
) {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new DomainError('Released seat quantity must be a positive whole number.', 'VALIDATION');
  }
  const released = await repository.releaseSeats(tierId, quantity);
  if (released !== 1) {
    throw new DomainError('The booking seats could not be released.', 'SEAT_RELEASE_FAILED');
  }
  return offerAvailableSeats(repository, tierId, options);
}
