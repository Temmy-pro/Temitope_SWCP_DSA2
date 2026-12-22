import { createHmac, timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';

const DEFAULT_EXPIRY_SECONDS = 60 * 60;

function tokenError() {
  return new DomainError('The bearer token is invalid or expired.', 'UNAUTHENTICATED');
}

function getSecret(secret) {
  const value = secret ?? process.env.AUTH_TOKEN_SECRET;
  if (typeof value !== 'string' || value.length < 32) {
    throw new Error('AUTH_TOKEN_SECRET must be set to at least 32 characters.');
  }
  return value;
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signature(input, secret) {
  return createHmac('sha256', secret).update(input).digest();
}

export function signToken(
  claims,
  {
    expiresInSeconds = DEFAULT_EXPIRY_SECONDS,
    now = Date.now(),
    secret,
  } = {},
) {
  if (
    claims === null
    || typeof claims !== 'object'
    || Array.isArray(claims)
    || !Number.isSafeInteger(expiresInSeconds)
    || expiresInSeconds <= 0
    || !Number.isFinite(now)
  ) {
    throw new TypeError('Valid token claims, expiry and current time are required.');
  }

  const issuedAt = Math.floor(now / 1000);
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const payload = encode({
    ...claims,
    iat: issuedAt,
    exp: issuedAt + expiresInSeconds,
  });
  const signingInput = `${header}.${payload}`;
  return `${signingInput}.${signature(signingInput, getSecret(secret)).toString('base64url')}`;
}

export function verifyToken(token, { now = Date.now(), secret } = {}) {
  if (typeof token !== 'string' || !Number.isFinite(now)) {
    throw tokenError();
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    throw tokenError();
  }

  let header;
  let payload;
  let suppliedSignature;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    suppliedSignature = Buffer.from(parts[2], 'base64url');
  } catch {
    throw tokenError();
  }

  if (header?.alg !== 'HS256' || header?.typ !== 'JWT') {
    throw tokenError();
  }

  let expectedSignature;
  try {
    expectedSignature = signature(`${parts[0]}.${parts[1]}`, getSecret(secret));
  } catch {
    throw new DomainError('Token authentication is not configured.', 'AUTH_CONFIGURATION');
  }
  if (
    suppliedSignature.length !== expectedSignature.length
    || !timingSafeEqual(suppliedSignature, expectedSignature)
  ) {
    throw tokenError();
  }

  const nowSeconds = Math.floor(now / 1000);
  if (
    payload === null
    || typeof payload !== 'object'
    || Array.isArray(payload)
    || typeof payload.sub !== 'string'
    || payload.sub.length === 0
    || !Number.isSafeInteger(payload.exp)
    || payload.exp <= nowSeconds
  ) {
    throw tokenError();
  }
  return payload;
}
