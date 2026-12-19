import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertTransition,
  BOOKING_STATES,
  BOOKING_TRANSITIONS,
  canTransition,
} from '../src/domain/bookingStateMachine.js';
import { DomainError } from '../src/domain/errors.js';

test('allows every declared booking state transition', () => {
  for (const [from, destinations] of Object.entries(BOOKING_TRANSITIONS)) {
    for (const to of destinations) {
      assert.equal(canTransition(from, to), true, `${from} -> ${to}`);
      assert.equal(assertTransition(from, to), true, `${from} -> ${to}`);
    }
  }
});

test('rejects every undeclared transition between booking states', () => {
  for (const from of BOOKING_STATES) {
    for (const to of BOOKING_STATES) {
      if (BOOKING_TRANSITIONS[from].includes(to)) {
        continue;
      }

      assert.equal(canTransition(from, to), false, `${from} -> ${to}`);
      assert.throws(
        () => assertTransition(from, to),
        (error) => error instanceof DomainError && error.code === 'INVALID_TRANSITION',
        `${from} -> ${to}`,
      );
    }
  }
});

test('rejects unknown booking states with INVALID_TRANSITION', () => {
  assert.equal(canTransition('unknown', 'paid'), false);
  assert.throws(() => assertTransition('pending', 'unknown'), {
    name: 'DomainError',
    code: 'INVALID_TRANSITION',
  });
});
