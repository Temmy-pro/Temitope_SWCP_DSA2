import { listEvents } from '../api.js';
import { el, formatPrice } from '../ui.js';

const form = document.querySelector('#filters');
const searchInput = document.querySelector('#search');
const citySelect = document.querySelector('#city');
const maxPriceInput = document.querySelector('#max-price');
const sortSelect = document.querySelector('#sort');
const list = document.querySelector('#event-list');
const status = document.querySelector('#results-status');

function eventCard(event) {
  const cheapest = event.tiers.length
    ? Math.min(...event.tiers.map((tier) => tier.priceCents))
    : undefined;

  return el('article', { className: 'event-card' }, [
    el('h2', { text: event.title }),
    el('p', { text: `${event.city} - ${event.venue}` }),
    el('p', { text: new Date(event.date).toLocaleString('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }) }),
    el('p', { className: 'price', text: cheapest === undefined ? 'No tickets' : `From ${formatPrice(cheapest)}` }),
    el('p', { text: `${event.availableSeats} seat${event.availableSeats === 1 ? '' : 's'} available` }),
    el('a', { className: 'button', href: `/event.html?id=${encodeURIComponent(event.id)}`, text: 'View event' }),
  ]);
}

async function renderEvents() {
  list.replaceChildren();
  status.textContent = 'Loading events...';

  try {
    const events = await listEvents({
      q: searchInput.value,
      city: citySelect.value,
      maxPriceCents: maxPriceInput.value,
      sortBy: sortSelect.value,
    });

    status.textContent = `${events.length} event${events.length === 1 ? '' : 's'} found`;
    for (const event of events) {
      list.append(eventCard(event));
    }
  } catch (error) {
    status.textContent = error.error?.message ?? 'Could not load events.';
  }
}

async function initialiseCities() {
  const events = await listEvents();
  const cities = [...new Set(events.map((event) => event.city))].sort();
  for (const city of cities) {
    citySelect.append(el('option', { value: city, text: city }));
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  renderEvents();
});

initialiseCities().catch(() => {
  status.textContent = 'Could not load cities.';
});
renderEvents();
