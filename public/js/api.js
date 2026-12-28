import { getToken } from './session.js';

async function request(path, { method = 'GET', body } = {}) {
  const headers = {};
  const token = getToken();
  if (token) {
    headers.authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
  }

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error?.message ?? 'The request could not be completed.');
    error.error = result.error ?? { code: 'REQUEST_FAILED', message: error.message };
    throw error;
  }
  return result;
}

export function signup(details) {
  return request('/api/auth/signup', { method: 'POST', body: details });
}

export function login(details) {
  return request('/api/auth/login', { method: 'POST', body: details });
}

export function getCurrentUser() {
  return request('/api/auth/me');
}

export function listEvents(filters = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '') {
      query.set(key, String(value));
    }
  }
  const suffix = query.size > 0 ? `?${query}` : '';
  return request(`/api/events${suffix}`);
}

export function getEvent(eventId) {
  return request(`/api/events/${encodeURIComponent(eventId)}`);
}

export function createBooking(details) {
  return request('/api/bookings', { method: 'POST', body: details });
}

export function pay(reference, details = {}) {
  return request(`/api/bookings/${encodeURIComponent(reference)}/pay`, {
    method: 'POST',
    body: details,
  });
}

export function cancelBooking(reference) {
  return request(`/api/bookings/${encodeURIComponent(reference)}/cancel`, {
    method: 'POST',
  });
}

export function joinWaitlist(details) {
  return request('/api/waitlist', { method: 'POST', body: details });
}

export function getWaitlistOffers() {
  return request('/api/waitlist/offers');
}

export function acceptWaitlistOffer(offerId) {
  return request(`/api/waitlist/offers/${encodeURIComponent(offerId)}/accept`, {
    method: 'POST',
  });
}

export function checkIn(eventId, ticketCode) {
  return request('/api/checkin', {
    method: 'POST',
    body: { eventId, ticketCode },
  });
}

export function listMyBookings() {
  return request('/api/bookings');
}

export function getBooking(reference) {
  return request(`/api/bookings/${encodeURIComponent(reference)}`);
}

export function createEvent(details) {
  return request('/api/events', { method: 'POST', body: details });
}

export function addTier(eventId, details) {
  return request(`/api/events/${encodeURIComponent(eventId)}/tiers`, {
    method: 'POST',
    body: details,
  });
}

export function publishEvent(eventId) {
  return request(`/api/events/${encodeURIComponent(eventId)}/publish`, {
    method: 'POST',
  });
}

export function listOrganizerEvents() {
  return request('/api/organizer/events');
}
