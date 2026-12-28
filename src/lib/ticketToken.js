import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

function invalidTicket() {
  return new DomainError('The ticket code is invalid.', 'INVALID');
}

function getSecret(secret) {
  const value = secret ?? process.env.TICKET_TOKEN_SECRET;
  if (
    typeof value !== 'string'
    || value.length < 32
    || value === process.env.AUTH_TOKEN_SECRET
  ) {
    throw new DomainError(
      'TICKET_TOKEN_SECRET must be set to at least 32 characters and differ from AUTH_TOKEN_SECRET.',
      'TICKET_TOKEN_CONFIGURATION',
    );
  }
  return value;
}

function signature(input, secret) {
  return createHmac('sha256', secret).update(input).digest();
}

export function signTicketToken(
  bookingReference,
  {
    now = Date.now(),
    secret,
  } = {},
) {
  if (
    typeof bookingReference !== 'string'
    || bookingReference.trim() === ''
    || !Number.isFinite(now)
  ) {
    throw new TypeError('A booking reference and valid issued-at time are required.');
  }

  const payload = Buffer.from(JSON.stringify({
    reference: bookingReference,
    iat: Math.floor(now / 1000),
  })).toString('base64url');
  return `${payload}.${signature(payload, getSecret(secret)).toString('base64url')}`;
}

export function verifyTicketToken(token, { secret } = {}) {
  if (
    typeof token !== 'string'
    || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)
  ) {
    throw invalidTicket();
  }

  const [payloadPart, signaturePart] = token.split('.');
  let payload;
  let suppliedSignature;
  try {
    payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
    suppliedSignature = Buffer.from(signaturePart, 'base64url');
  } catch {
    throw invalidTicket();
  }

  const expectedSignature = signature(payloadPart, getSecret(secret));
  if (
    suppliedSignature.length !== expectedSignature.length
    || !timingSafeEqual(suppliedSignature, expectedSignature)
  ) {
    throw invalidTicket();
  }

  if (
    payload === null
    || typeof payload !== 'object'
    || Array.isArray(payload)
    || Object.keys(payload).length !== 2
    || typeof payload.reference !== 'string'
    || payload.reference.trim() === ''
    || !Number.isSafeInteger(payload.iat)
    || payload.iat < 0
  ) {
    throw invalidTicket();
  }
  return payload;
}
