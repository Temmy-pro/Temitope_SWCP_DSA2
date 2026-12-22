import { cancelBooking, listMyBookings } from '../api.js';
import { clearSession } from '../session.js';
import { el, formatPrice } from '../ui.js';

const list = document.querySelector('#ticket-list');
const status = document.querySelector('#tickets-status');
const logout = document.querySelector('#logout');

logout.addEventListener('click', () => {
  clearSession();
  window.location.assign('/index.html');
});

function renderBooking(booking) {
  const card = el('article', { className: 'event-card' }, [
    el('h2', { text: booking.attendeeName }),
    el('p', { text: `Booking ${booking.reference}` }),
    el('p', { text: `${booking.quantity} ticket${booking.quantity === 1 ? '' : 's'} · ${booking.status}` }),
    el('p', { className: 'price', text: formatPrice(booking.totalPriceCents) }),
  ]);
  if (booking.status === 'pending') {
    const cancel = el('button', { type: 'button', text: 'Cancel booking' });
    cancel.addEventListener('click', async () => {
      cancel.disabled = true;
      status.textContent = 'Cancelling booking...';
      try {
        await cancelBooking(booking.reference);
        await loadBookings();
      } catch (error) {
        status.textContent = error.error?.message ?? 'Could not cancel this booking.';
        cancel.disabled = false;
      }
    });
    card.append(cancel);
  }
  return card;
}

async function loadBookings() {
  status.textContent = 'Loading your tickets...';
  list.replaceChildren();
  try {
    const bookings = await listMyBookings();
    status.textContent = bookings.length
      ? `${bookings.length} booking${bookings.length === 1 ? '' : 's'}`
      : 'You do not have any tickets yet.';
    bookings.forEach((booking) => list.append(renderBooking(booking)));
  } catch (error) {
    status.textContent = error.error?.code === 'UNAUTHENTICATED'
      ? 'Please log in to see your tickets.'
      : error.error?.message ?? 'Could not load your tickets.';
    if (error.error?.code === 'UNAUTHENTICATED') {
      list.append(el('a', { className: 'button', href: '/login.html', text: 'Log in' }));
    }
  }
}

loadBookings();
