import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import test from 'node:test';
import { createDatabase } from '../src/db/connection.js';
import { createClock } from '../src/lib/clock.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createRateLimiter } from '../src/lib/rateLimit.js';
import { signTicketToken, verifyTicketToken } from '../src/lib/ticketToken.js';
import { signToken } from '../src/lib/token.js';
import { MemoryRepository } from '../src/repositories/memory.js';
import { signup } from '../src/services/authService.js';
import { listBookings } from '../src/services/bookingService.js';
import { createAppServer } from '../src/http/app.js';
import { SQLiteRepository } from '../src/repositories/sqlite.js';

const AUTH_SECRET = 'build-nine-auth-secret-32-characters-minimum';
const TICKET_SECRET = 'build-nine-ticket-secret-unique-and-long';
const STAFF_SECRET = 'build-nine-staff-invitation-secret-value';
const NOW = Date.parse('2026-03-01T10:00:00.000Z');

process.env.AUTH_TOKEN_SECRET = AUTH_SECRET;
process.env.TICKET_TOKEN_SECRET = TICKET_SECRET;
process.env.STAFF_SIGNUP_SECRET = STAFF_SECRET;

function requestJson(server, method, requestPath, { token, body } = {}) {
  const headers = {};
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }
  const payload = body === undefined ? undefined : JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const outgoing = request({
      host: '127.0.0.1',
      port: server.address().port,
      method,
      path: requestPath,
      headers,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: response.statusCode,
          headers: response.headers,
          body: text === '' ? undefined : JSON.parse(text),
        });
      });
    });
    outgoing.on('error', reject);
    if (payload !== undefined) {
      outgoing.write(payload);
    }
    outgoing.end();
  });
}

async function withFixture(
  run,
  {
    bookingStatus = 'paid',
    loginLimit = 100,
    checkInLimit = 100,
  } = {},
) {
  const database = createDatabase(':memory:');
  const repository = new SQLiteRepository(database);
  const event = {
    id: 'checkin-event',
    title: 'Check-in Event',
    name: 'Check-in Event',
    city: 'Lagos',
    venue: 'Test Hall',
    date: '2027-06-15T17:00:00Z',
    status: 'PUBLISHED',
    organizerId: 'checkin-organizer',
  };
  await repository.createUser({
    id: 'checkin-staff',
    displayName: 'Staff',
    email: 'staff@example.test',
    passwordHash: 'test-hash',
    role: 'staff',
  });
  await repository.createUser({
    id: 'checkin-attendee',
    displayName: 'Attendee',
    email: 'attendee@example.test',
    passwordHash: 'test-hash',
    role: 'attendee',
  });
  await repository.saveEvent(event);
  await repository.saveTier({
    id: 'checkin-tier',
    eventId: event.id,
    name: 'General',
    priceCents: 5000,
    capacity: 1,
    sold: 1,
  });
  await repository.saveBooking({
    id: 'checkin-booking',
    reference: 'TKT-0001',
    eventId: event.id,
    tierId: 'checkin-tier',
    userId: 'checkin-attendee',
    attendeeName: 'Attendee Name',
    quantity: 1,
    unitPriceCents: 5000,
    totalPriceCents: 5000,
    status: bookingStatus,
  });

  const server = createAppServer({
    repository,
    paymentGateway: createMockPaymentGateway(),
    clock: createClock(() => NOW),
    loginRateLimiter: createRateLimiter({ limit: loginLimit, windowMs: 60_000 }),
    checkInRateLimiter: createRateLimiter({ limit: checkInLimit, windowMs: 60_000 }),
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const staffToken = signToken({ sub: 'checkin-staff', role: 'staff' });
  const attendeeToken = signToken({ sub: 'checkin-attendee', role: 'attendee' });
  const ticketCode = signTicketToken('TKT-0001', { now: NOW });
  try {
    await run({
      server,
      repository,
      event,
      staffToken,
      attendeeToken,
      ticketCode,
    });
  } finally {
    server.close();
    await once(server, 'close');
    database.close();
  }
}

test('ticket codes are HMAC signed and contain only a booking reference and issue time', () => {
  const code = signTicketToken('TKT-0001', { now: NOW });
  const [payloadPart] = code.split('.');
  const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));

  assert.deepEqual(Object.keys(payload).sort(), ['iat', 'reference']);
  assert.deepEqual(verifyTicketToken(code), {
    reference: 'TKT-0001',
    iat: Math.floor(NOW / 1000),
  });
  assert.throws(() => signTicketToken('TKT-0001', { secret: AUTH_SECRET }), {
    code: 'TICKET_TOKEN_CONFIGURATION',
  });
});

test('paid booking lists include ticket codes and public signup requires a staff invitation', async () => {
  await withFixture(async ({ repository }) => {
    const [booking] = await listBookings(repository, 'checkin-attendee', {
      clock: createClock(() => NOW),
    });
    assert.equal(
      verifyTicketToken(booking.ticketCode).reference,
      'TKT-0001',
    );
  });

  const repository = new MemoryRepository();
  await assert.rejects(
    signup(repository, {
      email: 'uninvited-staff@example.test',
      password: 'correct-horse',
      role: 'staff',
    }),
    { code: 'FORBIDDEN' },
  );
  const invited = await signup(repository, {
    email: 'invited-staff@example.test',
    password: 'correct-horse',
    role: 'staff',
    staffSignupSecret: STAFF_SECRET,
  });
  assert.equal(invited.user.role, 'staff');
});

test('an edited ticket code is rejected as INVALID', async () => {
  await withFixture(async ({ server, staffToken, ticketCode }) => {
    const [payload, signature] = ticketCode.split('.');
    const editedPayload = Buffer.from(JSON.stringify({
      reference: 'TKT-EDITED',
      iat: Math.floor(NOW / 1000),
    })).toString('base64url');
    const response = await requestJson(server, 'POST', '/api/checkin', {
      token: staffToken,
      body: { eventId: 'checkin-event', ticketCode: `${editedPayload}.${signature}` },
    });

    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'INVALID');
    assert.notEqual(payload, editedPayload);
  });
});

test('a duplicate scan returns the first check-in time', async () => {
  await withFixture(async ({ server, staffToken, ticketCode }) => {
    const first = await requestJson(server, 'POST', '/api/checkin', {
      token: staffToken,
      body: { eventId: 'checkin-event', ticketCode },
    });
    const duplicate = await requestJson(server, 'POST', '/api/checkin', {
      token: staffToken,
      body: { eventId: 'checkin-event', ticketCode },
    });

    assert.equal(first.status, 200);
    assert.equal(first.body.checkedInAt, new Date(NOW).toISOString());
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error.code, 'DUPLICATE_CHECKIN');
    assert.equal(duplicate.body.error.details.checkedInAt, first.body.checkedInAt);
  });
});

test('cancelled bookings and wrong-event ticket codes are rejected', async () => {
  await withFixture(async ({ server, staffToken, ticketCode }) => {
    const wrongEvent = await requestJson(server, 'POST', '/api/checkin', {
      token: staffToken,
      body: { eventId: 'another-event', ticketCode },
    });
    assert.equal(wrongEvent.status, 409);
    assert.equal(wrongEvent.body.error.code, 'WRONG_EVENT');
  });

  await withFixture(async ({ server, staffToken, ticketCode }) => {
    const cancelled = await requestJson(server, 'POST', '/api/checkin', {
      token: staffToken,
      body: { eventId: 'checkin-event', ticketCode },
    });
    assert.equal(cancelled.status, 409);
    assert.equal(cancelled.body.error.code, 'TICKET_NOT_ACTIVE');
  }, { bookingStatus: 'cancelled' });
});

test('non-staff accounts cannot check in tickets', async () => {
  await withFixture(async ({ server, attendeeToken, ticketCode }) => {
    const response = await requestJson(server, 'POST', '/api/checkin', {
      token: attendeeToken,
      body: { eventId: 'checkin-event', ticketCode },
    });

    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'FORBIDDEN');
  });
});

test('simultaneous scans admit exactly one request through the atomic update', async () => {
  await withFixture(async ({ server, staffToken, ticketCode, repository }) => {
    const payload = { eventId: 'checkin-event', ticketCode };
    const results = await Promise.all([
      requestJson(server, 'POST', '/api/checkin', { token: staffToken, body: payload }),
      requestJson(server, 'POST', '/api/checkin', { token: staffToken, body: payload }),
    ]);

    assert.equal(results.filter((result) => result.status === 200).length, 1);
    assert.equal(results.filter((result) => (
      result.status === 409 && result.body.error.code === 'DUPLICATE_CHECKIN'
    )).length, 1);
    assert.equal((await repository.findBookingByReference('TKT-0001')).status, 'checked_in');
  });
});

test('login and check-in attempts are rate limited and responses include security headers', async () => {
  await withFixture(async ({ server, staffToken, ticketCode }) => {
    const login = { email: 'unknown@example.test', password: 'wrong-password' };
    const firstLogin = await requestJson(server, 'POST', '/api/auth/login', { body: login });
    const limitedLogin = await requestJson(server, 'POST', '/api/auth/login', { body: login });
    assert.equal(firstLogin.status, 401);
    assert.equal(limitedLogin.status, 429);
    assert.ok(Number(limitedLogin.headers['retry-after']) > 0);

    const payload = { eventId: 'checkin-event', ticketCode };
    const firstScan = await requestJson(server, 'POST', '/api/checkin', {
      token: staffToken,
      body: payload,
    });
    const limitedScan = await requestJson(server, 'POST', '/api/checkin', {
      token: staffToken,
      body: payload,
    });
    assert.equal(firstScan.status, 200);
    assert.equal(limitedScan.status, 429);
    assert.ok(Number(limitedScan.headers['retry-after']) > 0);
    assert.equal(limitedScan.headers['x-content-type-options'], 'nosniff');
    assert.equal(limitedScan.headers['referrer-policy'], 'strict-origin-when-cross-origin');
    const scriptPolicy = limitedScan.headers['content-security-policy']
      .split('; ')
      .find((directive) => directive.startsWith('script-src '));
    assert.ok(scriptPolicy);
    assert.doesNotMatch(scriptPolicy, /unsafe-inline/);
  }, { loginLimit: 1, checkInLimit: 1 });
});
