PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  email TEXT UNIQUE,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'attendee' CHECK (role IN ('attendee', 'organizer', 'staff'))
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  city TEXT NOT NULL CHECK (length(trim(city)) > 0),
  venue TEXT NOT NULL CHECK (length(trim(venue)) > 0),
  date TEXT NOT NULL CHECK (length(trim(date)) > 0),
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'PUBLISHED')),
  organizer_id TEXT NOT NULL REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS ticket_tiers (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  sold INTEGER NOT NULL DEFAULT 0 CHECK (sold >= 0 AND sold <= capacity),
  UNIQUE (id, event_id)
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  reference TEXT NOT NULL UNIQUE,
  event_id TEXT NOT NULL REFERENCES events(id),
  tier_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  attendee_name TEXT NOT NULL CHECK (length(trim(attendee_name)) > 0),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  total_price_cents INTEGER NOT NULL CHECK (total_price_cents >= 0),
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled', 'refunded', 'checked_in')),
  created_at TEXT,
  held_until TEXT,
  cancel_reason TEXT,
  checked_in_at TEXT,
  CHECK (total_price_cents = unit_price_cents * quantity),
  FOREIGN KEY (tier_id, event_id) REFERENCES ticket_tiers(id, event_id)
);

CREATE INDEX IF NOT EXISTS ticket_tiers_event_id ON ticket_tiers(event_id);
CREATE INDEX IF NOT EXISTS bookings_user_id ON bookings(user_id);

CREATE TABLE IF NOT EXISTS waitlist_entries (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  tier_id TEXT NOT NULL REFERENCES ticket_tiers(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 10),
  status TEXT NOT NULL CHECK (status IN ('waiting', 'offered', 'accepted', 'expired')),
  joined_at TEXT NOT NULL,
  offer_expires_at TEXT
);

CREATE INDEX IF NOT EXISTS waitlist_tier_queue
  ON waitlist_entries(tier_id, status, joined_at);
CREATE INDEX IF NOT EXISTS waitlist_user_status
  ON waitlist_entries(user_id, status);
