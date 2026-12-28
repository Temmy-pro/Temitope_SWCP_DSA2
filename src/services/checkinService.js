import { assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { systemClock } from '../lib/clock.js';
import { verifyTicketToken } from '../lib/ticketToken.js';

function invalidTicket() {
  return new DomainError('The ticket code is invalid.', 'INVALID');
}

export async function checkInBooking(
  repository,
  { eventId, ticketCode },
  { clock = systemClock } = {},
) {
  if (
    typeof eventId !== 'string'
    || eventId.trim() === ''
    || typeof ticketCode !== 'string'
    || ticketCode.trim() === ''
  ) {
    throw invalidTicket();
  }

  let ticket;
  try {
    ticket = verifyTicketToken(ticketCode);
  } catch (error) {
    if (error.code === 'TICKET_TOKEN_CONFIGURATION') {
      throw error;
    }
    throw invalidTicket();
  }

  assertTransition('paid', 'checked_in');
  const checkedInAt = clock.now().toISOString();
  const booking = await repository.checkInBooking(
    ticket.reference,
    eventId,
    checkedInAt,
  );
  if (booking) {
    return {
      status: 'checked_in',
      bookingReference: booking.reference,
      checkedInAt: booking.checkedInAt,
    };
  }

  const current = await repository.findBookingByReference(ticket.reference);
  if (!current) {
    throw invalidTicket();
  }
  if (current.eventId !== eventId) {
    throw new DomainError('This ticket is for a different event.', 'WRONG_EVENT');
  }
  if (current.status === 'checked_in') {
    throw new DomainError(
      'This ticket was already used.',
      'DUPLICATE_CHECKIN',
      { checkedInAt: current.checkedInAt },
    );
  }
  throw new DomainError(
    'Only an active paid ticket can be checked in.',
    'TICKET_NOT_ACTIVE',
  );
}
