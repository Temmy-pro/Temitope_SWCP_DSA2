import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouter } from '../src/http/router.js';

test('matches a method and path, decoding named parameters', () => {
  const handler = () => {};
  const router = createRouter().add('get', '/events/:eventId/bookings/:bookingId', handler);

  const match = router.match('GET', '/events/event%201/bookings/booking-2');

  assert.equal(match.handler, handler);
  assert.deepEqual(match.params, { eventId: 'event 1', bookingId: 'booking-2' });
});

test('does not match another method, path, segment count, or malformed encoding', () => {
  const router = createRouter().add('GET', '/events/:eventId', () => {});

  assert.equal(router.match('POST', '/events/1'), undefined);
  assert.equal(router.match('GET', '/events/1/bookings'), undefined);
  assert.equal(router.match('GET', '/other/1'), undefined);
  assert.equal(router.match('GET', '/events/%E0%A4%A'), undefined);
});

test('requires absolute route paths and callable handlers', () => {
  assert.throws(() => createRouter().add('GET', 'events', () => {}), TypeError);
  assert.throws(() => createRouter().add('GET', '/events', null), TypeError);
});
