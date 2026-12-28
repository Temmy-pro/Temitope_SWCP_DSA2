import { checkIn, listEvents } from '../api.js';
import { clearSession } from '../session.js';
import { el } from '../ui.js';

const form = document.querySelector('#checkin-form');
const eventSelect = document.querySelector('#event-id');
const ticketCode = document.querySelector('#ticket-code');
const submitButton = document.querySelector('#checkin-button');
const status = document.querySelector('#checkin-status');

document.querySelector('#logout').addEventListener('click', () => {
  clearSession();
  window.location.assign('/index.html');
});

async function loadEvents() {
  try {
    const events = await listEvents();
    eventSelect.replaceChildren(el('option', { value: '', text: 'Choose an event' }));
    events.forEach((event) => {
      eventSelect.append(el('option', {
        value: event.id,
        text: `${event.title} — ${event.city}`,
      }));
    });
    if (events.length === 0) {
      status.textContent = 'There are no published events to check in.';
    }
  } catch (error) {
    status.textContent = error.error?.message ?? 'Could not load events.';
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submitButton.disabled = true;
  status.textContent = 'Checking ticket...';
  status.className = 'status';
  try {
    const result = await checkIn(eventSelect.value, ticketCode.value.trim());
    status.replaceChildren(el('span', {
      className: 'success',
      role: 'status',
      text: `Admitted booking ${result.bookingReference} at ${new Date(result.checkedInAt).toLocaleString()}.`,
    }));
    ticketCode.value = '';
  } catch (error) {
    const duplicateTime = error.error?.details?.checkedInAt;
    const message = duplicateTime
      ? `${error.error.message} First used at ${new Date(duplicateTime).toLocaleString()}.`
      : error.error?.message ?? 'Could not check in this ticket.';
    status.replaceChildren(el('span', {
      className: 'error',
      role: 'alert',
      text: message,
    }));
  } finally {
    submitButton.disabled = false;
  }
});

loadEvents();
