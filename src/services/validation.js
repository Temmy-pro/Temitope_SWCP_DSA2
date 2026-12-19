import { DomainError } from '../domain/errors.js';

export function requireRecord(value, field) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError(`${field} must be an object.`, 'VALIDATION');
  }
}

export function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DomainError(`${field} must be a non-empty string.`, 'VALIDATION');
  }
  return value.trim();
}

export function requireInteger(value, field, minimum) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new DomainError(`${field} must be a whole number of at least ${minimum}.`, 'VALIDATION');
  }
}

export function requireIsoDate(value, field = 'date') {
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
