import {
  addTier,
  createEvent,
  listOrganizerEvents,
  publishEvent,
} from '../api.js';
import { clearSession } from '../session.js';
import { el, formatPrice } from '../ui.js';

const eventForm = document.querySelector('#event-form');
const eventList = document.querySelector('#organizer-events');
const status = document.querySelector('#organizer-status');

document.querySelector('#logout').addEventListener('click', () => {
  clearSession();
  window.location.assign('/index.html');
});

function errorText(error, fallback) {
  if (error.error?.code === 'UNAUTHENTICATED') {
    return 'Please log in with an organizer account to manage events.';
  }
  return error.error?.message ?? fallback;
}

function eventCard(event) {
  const card = el('article', { className: 'event-card' }, [
    el('h2', { text: event.title }),
    el('p', { text: `${event.city} - ${event.venue}` }),
    el('p', { text: new Date(event.date).toLocaleString('en-NG') }),
    el('p', { className: event.published ? 'success' : 'status', text: event.published ? 'Published' : 'Draft' }),
  ]);

  if (!event.published) {
    const tierForm = el('form', { className: 'tier-form' }, [
      el('h3', { text: 'Add a ticket tier' }),
      el('div', { className: 'field' }, [
        el('label', { htmlFor: `tier-name-${event.id}`, text: 'Name' }),
        el('input', { id: `tier-name-${event.id}`, name: 'name', required: true }),
      ]),
      el('div', { className: 'field' }, [
        el('label', { htmlFor: `tier-price-${event.id}`, text: 'Price (cents)' }),
        el('input', { id: `tier-price-${event.id}`, name: 'priceCents', type: 'number', min: '0', step: '1', required: true }),
      ]),
      el('div', { className: 'field' }, [
        el('label', { htmlFor: `tier-capacity-${event.id}`, text: 'Capacity' }),
        el('input', { id: `tier-capacity-${event.id}`, name: 'capacity', type: 'number', min: '1', step: '1', required: true }),
      ]),
      el('button', { type: 'submit', text: 'Add tier' }),
    ]);
    tierForm.addEventListener('submit', async (submitEvent) => {
      submitEvent.preventDefault();
      const button = tierForm.querySelector('button');
      button.disabled = true;
      status.textContent = 'Adding ticket tier...';
      try {
        await addTier(event.id, {
          name: tierForm.elements.name.value,
          priceCents: Number(tierForm.elements.priceCents.value),
          capacity: Number(tierForm.elements.capacity.value),
        });
        await loadEvents();
      } catch (error) {
        status.textContent = errorText(error, 'Could not add the ticket tier.');
        button.disabled = false;
      }
    });
    card.append(tierForm);
  } else {
    event.tiers.forEach((tier) => card.append(el('p', {
      text: `${tier.name}: ${formatPrice(tier.priceCents)} · ${tier.capacity} tickets`,
    })));
  }

  if (!event.published && event.tiers.length > 0) {
    const publish = el('button', { type: 'button', text: 'Publish event' });
    publish.addEventListener('click', async () => {
      publish.disabled = true;
      status.textContent = 'Publishing event...';
      try {
        await publishEvent(event.id);
        await loadEvents();
      } catch (error) {
        status.textContent = errorText(error, 'Could not publish the event.');
        publish.disabled = false;
      }
    });
    card.append(publish);
  }
  return card;
}

async function loadEvents() {
  status.textContent = 'Loading your events...';
  eventList.replaceChildren();
  try {
    const events = await listOrganizerEvents();
    status.textContent = events.length
      ? `${events.length} event${events.length === 1 ? '' : 's'}`
      : 'You have not created any events yet.';
    events.forEach((event) => eventList.append(eventCard(event)));
  } catch (error) {
    status.textContent = errorText(error, 'Could not load your events.');
    if (error.error?.code === 'UNAUTHENTICATED' || error.error?.code === 'FORBIDDEN') {
      eventList.append(el('a', { className: 'button', href: '/login.html', text: 'Log in' }));
    }
  }
}

eventForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = eventForm.querySelector('button');
  button.disabled = true;
  status.textContent = 'Creating event...';
  try {
    await createEvent({
      title: eventForm.elements.title.value,
      city: eventForm.elements.city.value,
      venue: eventForm.elements.venue.value,
      date: new Date(eventForm.elements.date.value).toISOString(),
    });
    eventForm.reset();
    await loadEvents();
  } catch (error) {
    status.textContent = errorText(error, 'Could not create the event.');
  } finally {
    button.disabled = false;
  }
});

loadEvents();
