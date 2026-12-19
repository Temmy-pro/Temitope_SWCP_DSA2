import { createDatabase } from '../src/db/connection.js';

const database = createDatabase();
try {
  database.prepare(
    'INSERT INTO users (id, display_name, email) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING',
  ).run('seed-organizer', 'Sample Organizer', 'organizer@example.test');
  database.prepare(`
    INSERT INTO events (id, title, name, city, venue, date, status, organizer_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `).run(
    'seed-event',
    'Sample Concert',
    'Sample Concert',
    'Lagos',
    'Civic Centre',
    '2027-06-15T17:00:00Z',
    'PUBLISHED',
    'seed-organizer',
  );
  database.prepare(`
    INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `).run('seed-tier', 'seed-event', 'General', 5000, 100, 0);
  console.log('Seed data is ready.');
} finally {
  database.close();
}
