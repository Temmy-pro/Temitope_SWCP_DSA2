import { createBooking, getEvent, joinWaitlist, pay } from '../api.js';
import { el, formatPrice } from '../ui.js';

const detailsRoot = document.querySelector('#event-details');
const eventId = new URLSearchParams(window.location.search).get('id');

let selectedTier = undefined;
let activeBooking = undefined;
let countdownTimer = undefined;

function showError(container, message) {
  container.replaceChildren(el('p', { className: 'error', role: 'alert', text: message }));
}

function updateCountdown(root, heldUntil) {
  if (countdownTimer) {
    window.clearInterval(countdownTimer);
  }

  const update = () => {
    const remainingMilliseconds = Date.parse(heldUntil) - Date.now();
    if (remainingMilliseconds <= 0) {
      window.clearInterval(countdownTimer);
      root.textContent = 'Seat hold expired';
      return;
    }
    const totalSeconds = Math.floor(remainingMilliseconds / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    root.textContent = `Seats held for ${minutes}:${String(seconds).padStart(2, '0')}`;
  };

  update();
  countdownTimer = window.setInterval(update, 1000);
}

function renderCheckout(event, tier) {
  const checkout = document.querySelector('#checkout');
  checkout.replaceChildren();

  const attendeeName = el('input', {
    id: 'attendee-name',
    name: 'attendeeName',
    type: 'text',
    required: true,
  });
  const quantity = el('select', {
    id: 'quantity',
    name: 'quantity',
  });
  const maximum = Math.min(10, tier.capacity - tier.sold);
  for (let value = 1; value <= maximum; value += 1) {
    quantity.append(el('option', { value: String(value), text: String(value) }));
  }

  const bookingForm = el('form', { id: 'booking-form', className: 'checkout-card', 'aria-label': 'Create booking' }, [
    el('h3', { text: 'Checkout' }),
    el('div', { className: 'field' }, [
      el('label', { htmlFor: 'attendee-name', text: 'Attendee name' }),
      attendeeName,
    ]),
    el('div', { className: 'field' }, [
      el('label', { htmlFor: 'quantity', text: 'Quantity' }),
      quantity,
    ]),
    el('p', { id: 'booking-total', className: 'total', text: `Total: ${formatPrice(tier.priceCents)}` }),
    el('button', { type: 'submit', text: 'Reserve tickets' }),
  ]);

  const paymentPanel = el('section', { id: 'payment-panel', className: 'payment-panel' });
  const bookingMessage = el('div', { className: 'status', 'aria-live': 'polite' });

  quantity.addEventListener('change', () => {
    const count = Number(quantity.value);
    document.querySelector('#booking-total').textContent =
      `Total: ${formatPrice(tier.priceCents * count)}`;
  });

  bookingForm.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();
    bookingMessage.textContent = 'Reserving seats...';
    try {
      activeBooking = await createBooking({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: attendeeName.value,
        quantity: Number(quantity.value),
      });
      tier.sold += Number(quantity.value);
      renderPayment(paymentPanel, bookingMessage);
    } catch (error) {
      showError(bookingMessage, error.error?.message ?? 'Could not create the booking.');
    }
  });

  checkout.append(
    bookingForm,
    bookingMessage,
    paymentPanel,
  );
}

function renderPayment(panel, message) {
  panel.replaceChildren();

  const countdown = el('p', { className: 'countdown', 'aria-live': 'polite' });
  if (activeBooking.heldUntil) {
    updateCountdown(countdown, activeBooking.heldUntil);
  } else {
    countdown.textContent = 'Seat reserved';
  }

  const cardChoice = el('select', { id: 'mock-card', name: 'mockCard' }, [
    el('option', { value: 'success', text: '4242 - Payment succeeds' }),
    el('option', { value: 'declined', text: '4000 - Payment is declined' }),
  ]);

  const payForm = el('form', { className: 'checkout-card', 'aria-label': 'Mock payment' }, [
    el('h3', { text: 'Mock payment' }),
    el('p', { text: `Booking ${activeBooking.reference}` }),
    countdown,
    el('p', { className: 'total', text: `Pay ${formatPrice(activeBooking.totalPriceCents)}` }),
    el('div', { className: 'field' }, [
      el('label', { htmlFor: 'mock-card', text: 'Mock card' }),
      cardChoice,
    ]),
    el('button', { type: 'submit', text: 'Pay now' }),
  ]);

  payForm.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();
    message.textContent = 'Processing payment...';
    try {
      const paidBooking = await pay(activeBooking.reference, {
        decline: cardChoice.value === 'declined',
      });
      if (countdownTimer) window.clearInterval(countdownTimer);
      message.replaceChildren(el('p', {
        className: 'success',
        role: 'status',
        text: `Payment confirmed for booking ${paidBooking.reference}.`,
      }));
      panel.replaceChildren();
    } catch (error) {
      showError(message, error.error?.message ?? 'Payment could not be processed.');
    }
  });

  panel.append(payForm);
}

function renderEvent(event) {
  document.title = event.title;
  const header = el('section', { className: 'event-header' }, [
    el('h1', { text: event.title }),
    el('p', { text: `${event.city} - ${event.venue}` }),
    el('p', { text: new Date(event.date).toLocaleString('en-NG', {
      dateStyle: 'full',
      timeStyle: 'short',
    }) }),
  ]);

  const tiers = el('section', { className: 'tier-list', 'aria-label': 'Ticket tiers' }, [
    el('h2', { text: 'Ticket tiers' }),
  ]);
  const checkout = el('section', { id: 'checkout' });

  for (const tier of event.tiers) {
    const remaining = tier.capacity - tier.sold;
    const soldOut = remaining <= 0;
    const tierCard = el('article', { className: soldOut ? 'tier-card sold-out' : 'tier-card' }, [
      el('h3', { text: tier.name }),
      el('p', { className: 'price', text: formatPrice(tier.priceCents) }),
      el('p', { text: soldOut ? 'Sold out' : `${remaining} seat${remaining === 1 ? '' : 's'} left` }),
      el('button', {
        type: 'button',
        text: soldOut ? 'Join waitlist' : 'Choose tier',
      }),
    ]);

    if (soldOut) {
      const joinButton = tierCard.querySelector('button');
      joinButton.addEventListener('click', async () => {
        joinButton.disabled = true;
        try {
          await joinWaitlist({ eventId: event.id, tierId: tier.id });
          tierCard.append(el('p', {
            className: 'success',
            role: 'status',
            text: 'You joined the waitlist.',
          }));
        } catch (error) {
          tierCard.append(el('p', {
            className: 'error',
            role: 'alert',
            text: error.error?.message ?? 'Could not join the waitlist.',
          }));
          joinButton.disabled = false;
        }
      });
    } else {
      tierCard.querySelector('button').addEventListener('click', () => {
        selectedTier = tier;
        renderCheckout(event, tier);
      });
    }
    tiers.append(tierCard);
  }

  detailsRoot.replaceChildren(header, tiers, checkout);
}

async function initialise() {
  if (!eventId) {
    showError(detailsRoot, 'No event was selected.');
    return;
  }
  try {
    renderEvent(await getEvent(eventId));
  } catch (error) {
    showError(detailsRoot, error.error?.message ?? 'Could not load the event.');
  }
}

initialise();
