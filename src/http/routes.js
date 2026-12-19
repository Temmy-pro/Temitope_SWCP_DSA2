import { DomainError } from '../domain/errors.js';
import {
  addTier,
  createEvent,
  listEvents,
  publishEvent,
} from '../services/eventService.js';
import {
  cancelBooking,
  createBooking,
  payBooking,
} from '../services/bookingService.js';

function sendJson(response, status, value) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

function requireUserId(request) {
  const value = request.headers['x-user-id'];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DomainError('The x-user-id header is required.', 'UNAUTHORIZED');
  }
  return value.trim();
}

export function registerApiRoutes(router, { repository, paymentGateway }) {
  router.add('POST', '/api/events', async (request, response) => {
    const event = await createEvent(repository, requireUserId(request), request.body);
    sendJson(response, 201, event);
  });

  router.add('POST', '/api/events/:id/tiers', async (request, response, params) => {
    const tier = await addTier(
      repository,
      requireUserId(request),
      params.id,
      request.body,
    );
    sendJson(response, 201, tier);
  });

  router.add('POST', '/api/events/:id/publish', async (request, response, params) => {
    const event = await publishEvent(repository, requireUserId(request), params.id);
    sendJson(response, 200, event);
  });

  router.add('GET', '/api/events', async (request, response) => {
    requireUserId(request);
    const url = new URL(request.url, 'http://localhost');
    const events = await listEvents(repository, {
      q: url.searchParams.get('q') ?? undefined,
      city: url.searchParams.get('city') ?? undefined,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
      maxPriceCents: url.searchParams.get('maxPriceCents') ?? undefined,
      onlyAvailable: url.searchParams.get('onlyAvailable') ?? undefined,
      sortBy: url.searchParams.get('sortBy') ?? undefined,
    });
    sendJson(response, 200, events);
  });

  router.add('POST', '/api/bookings', async (request, response) => {
    const booking = await createBooking(repository, requireUserId(request), request.body);
    sendJson(response, 201, booking);
  });

  router.add('POST', '/api/bookings/:reference/pay', async (request, response, params) => {
    const booking = await payBooking(
      repository,
      paymentGateway,
      requireUserId(request),
      params.reference,
      request.body ?? {},
    );
    sendJson(response, 200, booking);
  });

  router.add('POST', '/api/bookings/:reference/cancel', async (request, response, params) => {
    const booking = await cancelBooking(
      repository,
      requireUserId(request),
      params.reference,
    );
    sendJson(response, 200, booking);
  });
}
