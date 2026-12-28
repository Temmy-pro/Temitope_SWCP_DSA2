import {
  acceptWaitlistOffer,
  cancelBooking,
  getWaitlistOffers,
  listMyBookings,
  pay,
} from '../api.js';
import { clearSession } from '../session.js';
import { el, formatPrice } from '../ui.js';
import qrcode from '../qr.js';

const list = document.querySelector('#ticket-list');
const offersList = document.querySelector('#waitlist-offers');
const status = document.querySelector('#tickets-status');
const logout = document.querySelector('#logout');
const offerTimers = new Set();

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
  if (booking.status === 'paid' && typeof booking.ticketCode === 'string') {
    const qr = qrcode(0, 'M');
    qr.addData(booking.ticketCode);
    qr.make();
    card.append(el('img', {
      className: 'ticket-qr',
      src: qr.createDataURL(5, 4),
      alt: `QR code for booking ${booking.reference}`,
    }));
  }
  if (booking.status === 'pending') {
    const payButton = el('button', { type: 'button', text: 'Pay now' });
    payButton.addEventListener('click', async () => {
      payButton.disabled = true;
      status.textContent = 'Processing payment...';
      try {
        await pay(booking.reference);
        await loadBookings();
      } catch (error) {
        status.textContent = error.error?.message ?? 'Could not complete payment.';
        payButton.disabled = false;
      }
    });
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
    card.append(payButton, cancel);
  } else if (booking.status === 'paid') {
    const refund = booking.refundCents;
    const preview = el('p', {
      text: refund === null
        ? 'This event has started; this booking cannot be cancelled.'
        : `Refund if cancelled now: ${formatPrice(refund)}.`,
    });
    card.append(preview);
    if (refund !== null) {
      const cancel = el('button', { type: 'button', text: 'Cancel booking' });
      cancel.addEventListener('click', async () => {
        if (!window.confirm(`Cancel this booking and refund ${formatPrice(refund)}?`)) {
          return;
        }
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
  }
  return card;
}

function renderOffer(offer) {
  const card = el('article', { className: 'event-card' }, [
    el('h3', { text: 'A waitlist seat is available' }),
    el('p', { text: `${offer.quantity} ticket${offer.quantity === 1 ? '' : 's'} offered` }),
  ]);
  const countdown = el('p', { className: 'countdown', 'aria-live': 'polite' });
  const accept = el('button', { type: 'button', text: 'Accept offer' });
  const updateCountdown = () => {
    const remaining = Date.parse(offer.offerExpiresAt) - Date.now();
    if (remaining <= 0) {
      countdown.textContent = 'Offer expired';
      accept.disabled = true;
      clearInterval(timer);
      offerTimers.delete(timer);
      return;
    }
    const totalSeconds = Math.floor(remaining / 1000);
    countdown.textContent = `Offer expires in ${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
  };
  const timer = window.setInterval(updateCountdown, 1000);
  offerTimers.add(timer);
  updateCountdown();
  accept.addEventListener('click', async () => {
    accept.disabled = true;
    status.textContent = 'Accepting waitlist offer...';
    try {
      await acceptWaitlistOffer(offer.id);
      await loadBookings();
    } catch (error) {
      status.textContent = error.error?.message ?? 'Could not accept this offer.';
      accept.disabled = false;
      await loadBookings();
    }
  });
  card.append(countdown, accept);
  return card;
}

async function loadBookings() {
  status.textContent = 'Loading your tickets...';
  list.replaceChildren();
  offersList.replaceChildren();
  for (const timer of offerTimers) {
    window.clearInterval(timer);
  }
  offerTimers.clear();
  try {
    const [bookings, offers] = await Promise.all([
      listMyBookings(),
      getWaitlistOffers(),
    ]);
    offers.forEach((offer) => offersList.append(renderOffer(offer)));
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
