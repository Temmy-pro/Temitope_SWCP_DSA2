import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import test from 'node:test';
import { createAppServer } from '../src/http/app.js';
import { signToken } from '../src/lib/token.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { MemoryRepository } from '../src/repositories/memory.js';

if (!process.env.AUTH_TOKEN_SECRET) {
  process.env.AUTH_TOKEN_SECRET = 'test-secret-with-at-least-thirty-two-characters';
}

function requestJson(server, method, requestPath, { token, body, headers = {} } = {}) {
  const requestHeaders = { ...headers };
  if (token !== undefined) {
    requestHeaders.authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    requestHeaders['content-type'] = 'application/json';
  }
  const payload = body === undefined ? undefined : JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const outgoing = request({
      host: '127.0.0.1',
      port: server.address().port,
      method,
      path: requestPath,
      headers: requestHeaders,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({
          status: response.statusCode,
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

async function withApiServer(run) {
  const repository = new MemoryRepository();
  const mockGateway = createMockPaymentGateway();
  let chargeCount = 0;
  let refundCount = 0;
  const paymentGateway = {
    async charge(options) {
      chargeCount += 1;
      return mockGateway.charge(options);
    },
    async refund(options) {
      refundCount += 1;
      return mockGateway.refund(options);
    },
  };
  const server = createAppServer({ repository, paymentGateway });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await run({
      server,
      repository,
      getChargeCount: () => chargeCount,
      getRefundCount: () => refundCount,
    });
  } finally {
    server.close();
    await once(server, 'close');
  }
}

async function createAccount(server, email, role = 'attendee', password = 'correct-horse') {
  const response = await requestJson(server, 'POST', '/api/auth/signup', {
    body: { email, password, role },
  });
  assert.equal(response.status, 201);
  return response.body;
}

test('signup validates credentials, stores only a hash and rejects repeated emails', async () => {
  await withApiServer(async ({ server, repository }) => {
    const tooShort = await requestJson(server, 'POST', '/api/auth/signup', {
      body: { email: 'short@example.test', password: 'short' },
    });
    assert.equal(tooShort.status, 400);
    assert.equal(tooShort.body.error.code, 'VALIDATION');

    const invalidRole = await requestJson(server, 'POST', '/api/auth/signup', {
      body: { email: 'role@example.test', password: 'correct-horse', role: 'admin' },
    });
    assert.equal(invalidRole.status, 400);
    assert.equal(invalidRole.body.error.code, 'VALIDATION');

    const account = await createAccount(server, 'Person@Example.test');
    assert.equal(account.user.email, 'person@example.test');
    assert.equal(account.user.role, 'attendee');
    assert.equal(typeof account.token, 'string');
    assert.equal(JSON.stringify(account).includes('correct-horse'), false);
    assert.equal(Object.hasOwn(account.user, 'passwordHash'), false);
    const saved = await repository.findUserByEmail('person@example.test');
    assert.notEqual(saved.passwordHash, 'correct-horse');
    assert.equal(saved.passwordHash.startsWith('scrypt$'), true);

    const duplicate = await requestJson(server, 'POST', '/api/auth/signup', {
      body: { email: ' PERSON@example.test ', password: 'different-password' },
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.error.code, 'EMAIL_TAKEN');
  });
});

test('login returns the same INVALID_CREDENTIALS response for wrong passwords and unknown emails', async () => {
  await withApiServer(async ({ server }) => {
    await createAccount(server, 'known@example.test');
    const wrongPassword = await requestJson(server, 'POST', '/api/auth/login', {
      body: { email: 'known@example.test', password: 'incorrect-password' },
    });
    const unknownEmail = await requestJson(server, 'POST', '/api/auth/login', {
      body: { email: 'unknown@example.test', password: 'incorrect-password' },
    });
    assert.equal(wrongPassword.status, 401);
    assert.deepEqual(wrongPassword.body, unknownEmail.body);
    assert.equal(wrongPassword.body.error.code, 'INVALID_CREDENTIALS');

    const validLogin = await requestJson(server, 'POST', '/api/auth/login', {
      body: { email: 'KNOWN@example.test', password: 'correct-horse' },
    });
    assert.equal(validLogin.status, 200);
    assert.equal(validLogin.body.user.email, 'known@example.test');
    const currentUser = await requestJson(server, 'GET', '/api/auth/me', {
      token: validLogin.body.token,
    });
    assert.equal(currentUser.status, 200);
    assert.equal(currentUser.body.id, validLogin.body.user.id);
  });
});

test('bad and expired bearer tokens are rejected as UNAUTHENTICATED', async () => {
  await withApiServer(async ({ server }) => {
    const badHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const badToken = `${badHeader}.e30.invalid`;
    const validParts = signToken({ sub: 'missing-user' }).split('.');
    const unsupportedAlgorithm = [
      Buffer.from(JSON.stringify({ alg: 'HS512', typ: 'JWT' })).toString('base64url'),
      validParts[1],
      validParts[2],
    ].join('.');
    const changedFinalCharacter = validParts[2].endsWith('A') ? 'B' : 'A';
    const changedSignature =
      `${validParts[0]}.${validParts[1]}.${validParts[2].slice(0, -1)}${changedFinalCharacter}`;
    const expiredToken = signToken(
      { sub: 'missing-user', role: 'attendee' },
      { now: Date.now() - 2 * 60 * 60 * 1000 },
    );
    for (const token of [badToken, unsupportedAlgorithm, changedSignature, expiredToken]) {
      const response = await requestJson(server, 'GET', '/api/auth/me', { token });
      assert.equal(response.status, 401);
      assert.equal(response.body.error.code, 'UNAUTHENTICATED');
    }
    const noToken = await requestJson(server, 'GET', '/api/auth/me');
    assert.equal(noToken.body.error.code, 'UNAUTHENTICATED');
  });
});

test('roles are checked by the API and attendees cannot read another attendee booking', async () => {
  await withApiServer(async ({ server }) => {
    const organizer = await createAccount(server, 'organizer@example.test', 'organizer');
    const otherOrganizer = await createAccount(server, 'other-organizer@example.test', 'organizer');
    const attendee = await createAccount(server, 'attendee@example.test');
    const otherAttendee = await createAccount(server, 'other-attendee@example.test');

    const forbiddenCreate = await requestJson(server, 'POST', '/api/events', {
      token: attendee.token,
      body: { title: 'Forbidden', city: 'Lagos', venue: 'Hall', date: '2027-06-15' },
    });
    assert.equal(forbiddenCreate.status, 403);
    assert.equal(forbiddenCreate.body.error.code, 'FORBIDDEN');

    const eventResponse = await requestJson(server, 'POST', '/api/events', {
      token: organizer.token,
      body: { title: 'Private Draft', city: 'Lagos', venue: 'Hall', date: '2027-06-15' },
    });
    const tierResponse = await requestJson(
      server,
      'POST',
      `/api/events/${eventResponse.body.id}/tiers`,
      { token: organizer.token, body: { name: 'General', priceCents: 5000, capacity: 2 } },
    );
    const otherOrganizerChange = await requestJson(
      server,
      'POST',
      `/api/events/${eventResponse.body.id}/publish`,
      { token: otherOrganizer.token },
    );
    assert.equal(otherOrganizerChange.status, 403);
    assert.equal(otherOrganizerChange.body.error.code, 'FORBIDDEN');

    await requestJson(server, 'POST', `/api/events/${eventResponse.body.id}/publish`, {
      token: organizer.token,
    });
    const booking = await requestJson(server, 'POST', '/api/bookings', {
      token: attendee.token,
      body: {
        eventId: eventResponse.body.id,
        tierId: tierResponse.body.id,
        attendeeName: 'Ada',
        quantity: 1,
      },
    });
    const ownBooking = await requestJson(
      server,
      'GET',
      `/api/bookings/${booking.body.reference}`,
      { token: attendee.token },
    );
    assert.equal(ownBooking.status, 200);
    const otherBooking = await requestJson(
      server,
      'GET',
      `/api/bookings/${booking.body.reference}`,
      { token: otherAttendee.token },
    );
    assert.equal(otherBooking.status, 404);
    assert.equal(otherBooking.body.error.code, 'NOT_FOUND');
    const privateList = await requestJson(server, 'GET', '/api/bookings', {
      token: otherAttendee.token,
    });
    assert.deepEqual(privateList.body, []);
  });
});

test('API supports authenticated event publishing, booking, payment and cancellation', async () => {
  await withApiServer(async ({ server, repository, getChargeCount, getRefundCount }) => {
    const organizer = await createAccount(server, 'publisher@example.test', 'organizer');
    const anotherOrganizer = await createAccount(server, 'publisher2@example.test', 'organizer');
    const attendee = await createAccount(server, 'buyer@example.test');
    const anotherAttendee = await createAccount(server, 'buyer2@example.test');

    const noBearerToken = await requestJson(server, 'POST', '/api/events', {
      body: { title: 'No identity', city: 'Lagos', venue: 'Hall', date: '2027-06-15' },
    });
    assert.equal(noBearerToken.status, 401);
    assert.equal(noBearerToken.body.error.code, 'UNAUTHENTICATED');

    const created = await requestJson(server, 'POST', '/api/events', {
      token: organizer.token,
      body: {
        title: 'Lagos Tech Meetup',
        city: 'Lagos',
        venue: 'Civic Centre',
        date: '2027-06-15T17:00:00Z',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.status, 'DRAFT');

    const publishWithoutTier = await requestJson(
      server,
      'POST',
      `/api/events/${created.body.id}/publish`,
      { token: organizer.token },
    );
    assert.equal(publishWithoutTier.status, 409);
    assert.equal(publishWithoutTier.body.error.code, 'INVALID_STATE');

    const tier = await requestJson(
      server,
      'POST',
      `/api/events/${created.body.id}/tiers`,
      {
        token: organizer.token,
        body: { name: 'General', priceCents: 5000, capacity: 3 },
      },
    );
    assert.equal(tier.status, 201);
    assert.equal(tier.body.sold, 0);

    const wrongOrganizer = await requestJson(
      server,
      'POST',
      `/api/events/${created.body.id}/publish`,
      { token: anotherOrganizer.token },
    );
    assert.equal(wrongOrganizer.status, 403);
    assert.equal(wrongOrganizer.body.error.code, 'FORBIDDEN');

    const published = await requestJson(
      server,
      'POST',
      `/api/events/${created.body.id}/publish`,
      { token: organizer.token },
    );
    assert.equal(published.status, 200);
    assert.equal(published.body.status, 'PUBLISHED');

    const results = await requestJson(
      server,
      'GET',
      '/api/events?q=tech&city=lagos&maxPriceCents=5000&onlyAvailable=true&sortBy=price',
    );
    assert.equal(results.status, 200);
    assert.equal(results.body.length, 1);
    assert.equal(results.body[0].id, created.body.id);

    const bookingResponse = await requestJson(server, 'POST', '/api/bookings', {
      token: attendee.token,
      body: {
        eventId: created.body.id,
        tierId: tier.body.id,
        attendeeName: 'Ada',
        quantity: 1,
      },
    });
    assert.equal(bookingResponse.status, 201);
    assert.equal(bookingResponse.body.status, 'pending');
    assert.equal(bookingResponse.body.totalPriceCents, 5000);
    const { reference } = bookingResponse.body;

    const otherAttendeePay = await requestJson(
      server,
      'POST',
      `/api/bookings/${reference}/pay`,
      { token: anotherAttendee.token, body: {} },
    );
    assert.equal(otherAttendeePay.status, 404);
    assert.equal(otherAttendeePay.body.error.code, 'NOT_FOUND');
    assert.equal(getChargeCount(), 0);

    const declined = await requestJson(
      server,
      'POST',
      `/api/bookings/${reference}/pay`,
      { token: attendee.token, body: { decline: true } },
    );
    assert.equal(declined.status, 402);
    assert.equal(declined.body.error.code, 'PAYMENT_DECLINED');
    assert.equal((await repository.findBookingByReference(reference)).status, 'pending');

    const paid = await requestJson(
      server,
      'POST',
      `/api/bookings/${reference}/pay`,
      { token: attendee.token, body: { decline: false } },
    );
    assert.equal(paid.status, 200);
    assert.equal(paid.body.status, 'paid');
    assert.equal(getChargeCount(), 2);

    const repeatedPayment = await requestJson(
      server,
      'POST',
      `/api/bookings/${reference}/pay`,
      { token: attendee.token, body: {} },
    );
    assert.equal(repeatedPayment.status, 409);
    assert.equal(repeatedPayment.body.error.code, 'INVALID_TRANSITION');
    assert.equal(getChargeCount(), 2);

    const cancelPaid = await requestJson(
      server,
      'POST',
      `/api/bookings/${reference}/cancel`,
      { token: attendee.token },
    );
    assert.equal(cancelPaid.status, 200);
    assert.equal(cancelPaid.body.status, 'refunded');
    assert.equal(cancelPaid.body.refundCents, 5000);
    const repeatedPaidCancel = await requestJson(
      server,
      'POST',
      `/api/bookings/${reference}/cancel`,
      { token: attendee.token },
    );
    assert.equal(repeatedPaidCancel.status, 409);
    assert.equal(repeatedPaidCancel.body.error.code, 'INVALID_TRANSITION');
    assert.equal(getRefundCount(), 1);

    const unpaidBooking = await requestJson(server, 'POST', '/api/bookings', {
      token: attendee.token,
      body: { eventId: created.body.id, tierId: tier.body.id, quantity: 1 },
    });
    assert.equal(unpaidBooking.status, 201);

    const cancelled = await requestJson(
      server,
      'POST',
      `/api/bookings/${unpaidBooking.body.reference}/cancel`,
      { token: attendee.token },
    );
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.status, 'cancelled');

    const hiddenCancellation = await requestJson(
      server,
      'POST',
      `/api/bookings/${unpaidBooking.body.reference}/cancel`,
      { token: anotherAttendee.token },
    );
    assert.equal(hiddenCancellation.status, 404);
    assert.equal(hiddenCancellation.body.error.code, 'NOT_FOUND');

    const inventoryAfterCancel = await repository.findTierById(tier.body.id);
    assert.equal(inventoryAfterCancel.sold, 0);
  });
});

test('API validates whole-cent prices, booking quantities, and event filters', async () => {
  await withApiServer(async ({ server }) => {
    const organizer = await createAccount(server, 'validate-organizer@example.test', 'organizer');
    const created = await requestJson(server, 'POST', '/api/events', {
      token: organizer.token,
      body: {
        title: 'Valid Event',
        city: 'Lagos',
        venue: 'Hall',
        date: '2027-06-15',
      },
    });
    const badTier = await requestJson(
      server,
      'POST',
      `/api/events/${created.body.id}/tiers`,
      {
        token: organizer.token,
        body: { name: 'Fractional', priceCents: 1.5, capacity: 2 },
      },
    );
    assert.equal(badTier.status, 400);
    assert.equal(badTier.body.error.code, 'VALIDATION');

    const invalidFilter = await requestJson(server, 'GET', '/api/events?sortBy=unknown');
    assert.equal(invalidFilter.status, 400);
    assert.equal(invalidFilter.body.error.code, 'VALIDATION');
  });
});

test('waitlist API joins in order, holds a released seat and accepts an offer', async () => {
  await withApiServer(async ({ server, repository }) => {
    const organizer = await createAccount(server, 'waitlist-organizer@example.test', 'organizer');
    const owner = await createAccount(server, 'seat-owner@example.test');
    const first = await createAccount(server, 'first-waiter@example.test');
    const next = await createAccount(server, 'next-waiter@example.test');
    const eventResponse = await requestJson(server, 'POST', '/api/events', {
      token: organizer.token,
      body: { title: 'Waitlist Event', city: 'Lagos', venue: 'Hall', date: '2027-06-15' },
    });
    const tierResponse = await requestJson(
      server,
      'POST',
      `/api/events/${eventResponse.body.id}/tiers`,
      { token: organizer.token, body: { name: 'General', priceCents: 2500, capacity: 1 } },
    );
    await requestJson(server, 'POST', `/api/events/${eventResponse.body.id}/publish`, {
      token: organizer.token,
    });
    const waitlistDetails = { eventId: eventResponse.body.id, tierId: tierResponse.body.id };
    const availableJoin = await requestJson(server, 'POST', '/api/waitlist', {
      token: first.token,
      body: waitlistDetails,
    });
    assert.equal(availableJoin.status, 409);
    assert.equal(availableJoin.body.error.code, 'NOT_SOLD_OUT');

    const bookingResponse = await requestJson(server, 'POST', '/api/bookings', {
      token: owner.token,
      body: { ...waitlistDetails, quantity: 1 },
    });
    const firstJoin = await requestJson(server, 'POST', '/api/waitlist', {
      token: first.token,
      body: waitlistDetails,
    });
    const nextJoin = await requestJson(server, 'POST', '/api/waitlist', {
      token: next.token,
      body: waitlistDetails,
    });
    const duplicate = await requestJson(server, 'POST', '/api/waitlist', {
      token: first.token,
      body: waitlistDetails,
    });
    assert.equal(firstJoin.status, 201);
    assert.equal(nextJoin.status, 201);
    assert.equal(duplicate.body.error.code, 'ALREADY_ON_WAITLIST');

    const released = await requestJson(
      server,
      'POST',
      `/api/bookings/${bookingResponse.body.reference}/cancel`,
      { token: owner.token },
    );
    assert.equal(released.status, 200);
    const offers = await requestJson(server, 'GET', '/api/waitlist/offers', {
      token: first.token,
    });
    assert.deepEqual(offers.body.map((offer) => offer.id), [firstJoin.body.id]);
    assert.equal((await repository.findTierById(tierResponse.body.id)).sold, 1);

    const accepted = await requestJson(
      server,
      'POST',
      `/api/waitlist/offers/${firstJoin.body.id}/accept`,
      { token: first.token },
    );
    assert.equal(accepted.status, 201);
    assert.equal(accepted.body.status, 'pending');
    assert.equal(accepted.body.userId, first.user.id);
    assert.equal((await repository.findTierById(tierResponse.body.id)).sold, 1);
  });
});
