import { DomainError } from './errors.js';
import { mergeSort } from './sorting.js';

function requireIsoDate(value, field) {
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

function dateBoundary(value, field, endOfDate = false) {
  if (value === undefined) {
    return undefined;
  }

  requireIsoDate(value, field);
  if (endOfDate && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return Date.parse(`${value}T23:59:59.999Z`);
  }
  return Date.parse(value);
}

function tiersOf(event) {
  return Array.isArray(event.tiers) ? event.tiers : [];
}

function cheapestPrice(event) {
  const tiers = tiersOf(event);
  if (tiers.length === 0) {
    return undefined;
  }
  return tiers.reduce((cheapest, tier) => {
    if (!Number.isSafeInteger(tier.priceCents) || tier.priceCents < 0) {
      throw new DomainError('Tier prices must be whole cents.', 'VALIDATION');
    }
    return Math.min(cheapest, tier.priceCents);
  }, Infinity);
}

function seatsLeft(event) {
  return tiersOf(event).reduce(
    (total, tier) => total + tier.capacity - tier.sold,
    0,
  );
}

function compareText(left, right) {
  const a = String(left ?? '').toLowerCase();
  const b = String(right ?? '').toLowerCase();
  return a < b ? -1 : a > b ? 1 : 0;
}

function compareTitleAndId(left, right) {
  return compareText(left.title, right.title) || compareText(left.id, right.id);
}

function eventTime(event) {
  requireIsoDate(event.date, 'event date');
  return Date.parse(event.date);
}

export function filterEvents(summaries, {
  q,
  city,
  from,
  to,
  maxPriceCents,
  onlyAvailable,
} = {}) {
  const fromTime = dateBoundary(from, 'from');
  const toTime = dateBoundary(to, 'to', true);
  if (
    maxPriceCents !== undefined
    && (!Number.isSafeInteger(maxPriceCents) || maxPriceCents < 0)
  ) {
    throw new DomainError('maxPriceCents must be a whole number of cents.', 'VALIDATION');
  }

  const query = q === undefined ? undefined : String(q).toLowerCase();
  const requestedCity = city === undefined ? undefined : String(city).toLowerCase();

  return summaries.filter((event) => {
    if (
      query !== undefined
      && !String(event.title ?? '').toLowerCase().includes(query)
      && !String(event.venue ?? '').toLowerCase().includes(query)
    ) {
      return false;
    }
    if (
      requestedCity !== undefined
      && String(event.city ?? '').toLowerCase() !== requestedCity
    ) {
      return false;
    }

    const time = fromTime !== undefined || toTime !== undefined ? eventTime(event) : undefined;
    if (fromTime !== undefined && time < fromTime) {
      return false;
    }
    if (toTime !== undefined && time > toTime) {
      return false;
    }
    if (maxPriceCents !== undefined) {
      const price = cheapestPrice(event);
      if (price === undefined || price > maxPriceCents) {
        return false;
      }
    }
    if (onlyAvailable && seatsLeft(event) <= 0) {
      return false;
    }
    return true;
  });
}

export function sortEvents(summaries, sortBy) {
  const comparators = {
    date: (left, right) => (
      eventTime(left) - eventTime(right)
      || compareTitleAndId(left, right)
    ),
    price: (left, right) => {
      const leftPrice = cheapestPrice(left);
      const rightPrice = cheapestPrice(right);
      if (leftPrice === undefined && rightPrice !== undefined) {
        return 1;
      }
      if (rightPrice === undefined && leftPrice !== undefined) {
        return -1;
      }
      return (leftPrice ?? 0) - (rightPrice ?? 0) || compareTitleAndId(left, right);
    },
    availability: (left, right) => (
      seatsLeft(right) - seatsLeft(left)
      || compareTitleAndId(left, right)
    ),
  };
  const compare = Object.hasOwn(comparators, sortBy) ? comparators[sortBy] : undefined;
  if (!compare) {
    throw new DomainError(`Unknown event sort option: ${sortBy}.`, 'VALIDATION');
  }
  if (sortBy === 'date') {
    summaries.forEach(eventTime);
  }
  return mergeSort(summaries, compare);
}

export function searchEvents(summaries, criteria, sortBy) {
  return sortEvents(filterEvents(summaries, criteria), sortBy);
}
