import { timingSafeEqual } from 'node:crypto';
import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { signToken } from '../lib/token.js';

const ALLOWED_ROLES = new Set(['attendee', 'organizer', 'staff']);

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
  };
}

function accessToken(user) {
  return signToken({ sub: user.id, role: user.role });
}

function requireCredentials(details) {
  if (details === null || typeof details !== 'object' || Array.isArray(details)) {
    throw new DomainError('Credentials must be an object.', 'VALIDATION');
  }

  const email = typeof details.email === 'string' ? details.email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new DomainError('A valid email address is required.', 'VALIDATION');
  }
  if (typeof details.password !== 'string') {
    throw new DomainError('Password must be a string.', 'VALIDATION');
  }
  return { email, password: details.password };
}

function requireStaffInvitation(suppliedSecret) {
  const expectedSecret = process.env.STAFF_SIGNUP_SECRET;
  if (typeof expectedSecret !== 'string' || expectedSecret.length < 32) {
    throw new DomainError(
      'Staff signup is not configured.',
      'AUTH_CONFIGURATION',
    );
  }
  const supplied = typeof suppliedSecret === 'string'
    ? Buffer.from(suppliedSecret)
    : Buffer.alloc(0);
  const expected = Buffer.from(expectedSecret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw new DomainError('A valid staff invitation is required.', 'FORBIDDEN');
  }
}

export async function signup(repository, details) {
  const { email, password } = requireCredentials(details);
  if (password.length < 8) {
    throw new DomainError('Password must be at least 8 characters.', 'VALIDATION');
  }
  const role = details.role ?? 'attendee';
  if (typeof role !== 'string' || !ALLOWED_ROLES.has(role)) {
    throw new DomainError('Role must be attendee, organizer or staff.', 'VALIDATION');
  }
  if (role === 'staff') {
    requireStaffInvitation(details.staffSignupSecret);
  }

  const user = {
    id: newId(),
    email,
    displayName: email.split('@')[0],
    role,
    passwordHash: await hashPassword(password),
  };
  if (!(await repository.createUser(user))) {
    throw new DomainError('An account with this email already exists.', 'EMAIL_TAKEN');
  }
  return { user: publicUser(user), token: accessToken(user) };
}

export async function login(repository, details) {
  const { email, password } = requireCredentials(details);
  const user = await repository.findUserByEmail(email);
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new DomainError('Email or password is incorrect.', 'INVALID_CREDENTIALS');
  }
  return { user: publicUser(user), token: accessToken(user) };
}

export async function getCurrentUser(repository, userId) {
  const user = await repository.findUserById(userId);
  if (!user) {
    throw new DomainError('The authenticated user no longer exists.', 'UNAUTHENTICATED');
  }
  return publicUser(user);
}
