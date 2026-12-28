import {
  addTier,
  createEvent,
  getPublishedEvent,
  listOrganizerEvents,
  listEvents,
  publishEvent,
} from '../services/eventService.js';
import {
  cancelBooking,
  createBooking,
  getBooking,
  listBookings,
  payBooking,
} from '../services/bookingService.js';
import { requireRole, requireUser } from './guards.js';
import { checkInBooking } from '../services/checkinService.js';
import { registerAuthRoutes } from '../routes/auth.js';
import {
  acceptWaitlistOffer,
  joinWaitlist,
  listWaitlistOffers,
} from '../services/waitlistService.js';

function sendJson(response, status, value) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

export function registerApiRoutes(
  router,
  {
    repository,
    paymentGateway,
    clock,
    bookingHoldTimeMs,
    offerTimeMs,
  },
) {
  registerAuthRoutes(router, { repository });

  router.add('POST', '/api/events', async (request, response) => {
    const user = requireRole(await requireUser(request, repository), 'organizer');
    const event = await createEvent(repository, user.id, request.body);
    sendJson(response, 201, event);
  });

  router.add('POST', '/api/events/:id/tiers', async (request, response, params) => {
    const user = requireRole(await requireUser(request, repository), 'organizer');
    const tier = await addTier(
      repository,
      user.id,
      params.id,
      request.body,
    );
    sendJson(response, 201, tier);
  });

  router.add('POST', '/api/events/:id/publish', async (request, response, params) => {
    const user = requireRole(await requireUser(request, repository), 'organizer');
    const event = await publishEvent(repository, user.id, params.id);
    sendJson(response, 200, event);
  });

  router.add('GET', '/api/events', async (request, response) => {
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

  router.add('GET', '/api/events/:id', async (_request, response, params) => {
    sendJson(response, 200, await getPublishedEvent(repository, params.id));
  });

  router.add('GET', '/api/organizer/events', async (request, response) => {
    const user = requireRole(await requireUser(request, repository), 'organizer');
    sendJson(response, 200, await listOrganizerEvents(repository, user.id));
  });

  router.add('POST', '/api/bookings', async (request, response) => {
    const user = requireRole(await requireUser(request, repository), 'attendee');
    const booking = await createBooking(repository, user.id, request.body, {
      clock,
      bookingHoldTimeMs,
    });
    sendJson(response, 201, booking);
  });

  router.add('GET', '/api/bookings', async (request, response) => {
    const user = requireRole(await requireUser(request, repository), 'attendee');
    sendJson(response, 200, await listBookings(repository, user.id, { clock }));
  });

  router.add('GET', '/api/bookings/:reference', async (request, response, params) => {
    const user = requireRole(await requireUser(request, repository), 'attendee');
    sendJson(response, 200, await getBooking(repository, user.id, params.reference, { clock }));
  });

  router.add('POST', '/api/bookings/:reference/pay', async (request, response, params) => {
    const user = requireRole(await requireUser(request, repository), 'attendee');
    const booking = await payBooking(
      repository,
      paymentGateway,
      user.id,
      params.reference,
      request.body ?? {},
      { clock, offerTimeMs },
    );
    sendJson(response, 200, booking);
  });

  router.add('POST', '/api/bookings/:reference/cancel', async (request, response, params) => {
    const user = requireRole(await requireUser(request, repository), 'attendee');
    const booking = await cancelBooking(
      repository,
      paymentGateway,
      user.id,
      params.reference,
      { clock, offerTimeMs },
    );
    sendJson(response, 200, booking);
  });

  router.add('POST', '/api/waitlist', async (request, response) => {
    const user = requireRole(await requireUser(request, repository), 'attendee');
    sendJson(response, 201, await joinWaitlist(repository, user.id, request.body, { clock }));
  });

  router.add('GET', '/api/waitlist/offers', async (request, response) => {
    const user = requireRole(await requireUser(request, repository), 'attendee');
    sendJson(response, 200, await listWaitlistOffers(repository, user.id, {
      clock,
      offerTimeMs,
    }));
  });

  router.add('POST', '/api/waitlist/offers/:id/accept', async (request, response, params) => {
    const user = requireRole(await requireUser(request, repository), 'attendee');
    sendJson(response, 201, await acceptWaitlistOffer(
      repository,
      user.id,
      params.id,
      { clock, bookingHoldTimeMs, offerTimeMs },
    ));
  });

  router.add('POST', '/api/checkin', async (request, response) => {
    requireRole(await requireUser(request, repository), 'staff');
    sendJson(response, 200, await checkInBooking(
      repository,
      request.body ?? {},
      { clock },
    ));
  });
}
