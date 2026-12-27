import { DomainError } from './errors.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function timestamp(value, field) {
  const result = value instanceof Date
    ? value.getTime()
    : typeof value === 'number'
      ? value
      : Date.parse(value);
  if (!Number.isFinite(result)) {
    throw new DomainError(`${field} must be a valid date.`, 'VALIDATION');
  }
  return result;
}

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new DomainError('amountCents must be a whole number of cents.', 'VALIDATION');
  }
  const startTime = timestamp(startsAt, 'startsAt');
  const nowTime = timestamp(now, 'now');
  const timeUntilStart = startTime - nowTime;
  if (timeUntilStart <= 0) {
    throw new DomainError('An event that has started cannot be cancelled.', 'EVENT_STARTED');
  }
  if (timeUntilStart >= 7 * DAY_MS) {
    return Math.floor(amountCents);
  }
  if (timeUntilStart >= 2 * DAY_MS) {
    return Math.floor(amountCents * 0.5);
  }
  return 0;
}
