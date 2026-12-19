import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import test from 'node:test';
import { createAppServer } from '../src/http/app.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { MemoryRepository } from '../src/repositories/memory.js';

function requestJson(server, method, requestPath, { userId, body } = {}) {
  const headers = {};
  if (userId !== undefined) {
    headers['x-user-id'] = userId;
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
  const paymentGateway = {
    async charge(options) {
      chargeCount += 1;
      return mockGateway.charge(options);
    },
  };
  const server = createAppServer({ repository, paymentGateway });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await run({ server, repository, getChargeCount: () => chargeCount });
  } finally {
    server.close();
    await once(server, 'close');
  }
}

test('Build 4 API supports event publishing, search, booking, payment and unpaid cancellation', async () => {
  await withApiServer(async ({ server, repository, getChargeCount }) => {
    const noIdentity = await requestJson(server, 'POST', '/api/events', {
      body: { title: 'No caller', city: 'Lagos', venue: 'Hall', date: '2027-06-15' },
    });
    assert.equal(noIdentity.status, 401);
    assert.deepEqual(noIdentity.body.error, {
      code: 'UNAUTHORIZED',
      message: 'The x-user-id header is required.',
    });

    const created = await requestJson(server, 'POST', '/api/events', {
      userId: 'organizer-1',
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
      { userId: 'organizer-1' },
    );
    assert.equal(publishWithoutTier.status, 409);
    assert.equal(publishWithoutTier.body.error.code, 'INVALID_STATE');

    const tier = await requestJson(
      server,
      'POST',
      `/api/events/${created.body.id}/tiers`,
      {
        userId: 'organizer-1',
        body: { name: 'General', priceCents: 5000, capacity: 3 },
      },
    );
    assert.equal(tier.status, 201);
    assert.equal(tier.body.sold, 0);

    const wrongOrganizer = await requestJson(
      server,
      'POST',
      `/api/events/${created.body.id}/publish`,
      { userId: 'organizer-2' },
    );
    assert.equal(wrongOrganizer.status, 403);
    assert.equal(wrongOrganizer.body.error.code, 'FORBIDDEN');

    const published = await requestJson(
      server,
      'POST',
      `/api/events/${created.body.id}/publish`,
      { userId: 'organizer-1' },
    );
    assert.equal(published.status, 200);
    assert.equal(published.body.status, 'PUBLISHED');

    const results = await requestJson(
      server,
      'GET',
      '/api/events?q=tech&city=lagos&maxPriceCents=5000&onlyAvailable=true&sortBy=price',
      { userId: 'attendee-1' },
    );
    assert.equal(results.status, 200);
    assert.equal(results.body.length, 1);
    assert.equal(results.body[0].id, created.body.id);

    const bookingResponse = await requestJson(server, 'POST', '/api/bookings', {
      userId: 'attendee-1',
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
      { userId: 'attendee-2', body: {} },
    );
    assert.equal(otherAttendeePay.status, 403);
    assert.equal(getChargeCount(), 0);

    const declined = await requestJson(
      server,
      'POST',
      `/api/bookings/${reference}/pay`,
      { userId: 'attendee-1', body: { decline: true } },
    );
    assert.equal(declined.status, 402);
    assert.equal(declined.body.error.code, 'PAYMENT_DECLINED');
    assert.equal((await repository.findBookingByReference(reference)).status, 'pending');

    const paid = await requestJson(
      server,
      'POST',
      `/api/bookings/${reference}/pay`,
      { userId: 'attendee-1', body: { decline: false } },
    );
    assert.equal(paid.status, 200);
    assert.equal(paid.body.status, 'paid');
    assert.equal(getChargeCount(), 2);

    const repeatedPayment = await requestJson(
      server,
      'POST',
      `/api/bookings/${reference}/pay`,
      { userId: 'attendee-1', body: {} },
    );
    assert.equal(repeatedPayment.status, 409);
    assert.equal(repeatedPayment.body.error.code, 'INVALID_TRANSITION');
    assert.equal(getChargeCount(), 2);

    const cancelPaid = await requestJson(
      server,
      'POST',
      `/api/bookings/${reference}/cancel`,
      { userId: 'attendee-1' },
    );
    assert.equal(cancelPaid.status, 409);
    assert.equal(cancelPaid.body.error.code, 'INVALID_TRANSITION');

    const unpaidBooking = await requestJson(server, 'POST', '/api/bookings', {
      userId: 'attendee-1',
      body: { eventId: created.body.id, tierId: tier.body.id, quantity: 1 },
    });
    assert.equal(unpaidBooking.status, 201);

    const cancelled = await requestJson(
      server,
      'POST',
      `/api/bookings/${unpaidBooking.body.reference}/cancel`,
      { userId: 'attendee-1' },
    );
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.status, 'cancelled');

    const inventoryAfterCancel = await repository.findTierById(tier.body.id);
    assert.equal(inventoryAfterCancel.sold, 1);
  });
});

test('API validates whole-cent prices, booking quantities, and event filters', async () => {
  await withApiServer(async ({ server }) => {
    const created = await requestJson(server, 'POST', '/api/events', {
      userId: 'organizer-1',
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
        userId: 'organizer-1',
        body: { name: 'Fractional', priceCents: 1.5, capacity: 2 },
      },
    );
    assert.equal(badTier.status, 400);
    assert.equal(badTier.body.error.code, 'VALIDATION');

    const invalidFilter = await requestJson(server, 'GET', '/api/events?sortBy=unknown', {
      userId: 'attendee-1',
    });
    assert.equal(invalidFilter.status, 400);
    assert.equal(invalidFilter.body.error.code, 'VALIDATION');
  });
});
