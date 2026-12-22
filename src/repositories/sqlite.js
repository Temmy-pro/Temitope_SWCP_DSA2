function eventFromRow(row) {
  if (!row) {
    return undefined;
  }
  return {
    id: row.id,
    title: row.title,
    name: row.name,
    city: row.city,
    venue: row.venue,
    date: row.date,
    status: row.status,
    organizerId: row.organizer_id,
  };
}

function tierFromRow(row) {
  if (!row) {
    return undefined;
  }
  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    sold: row.sold,
  };
}

function bookingFromRow(row) {
  if (!row) {
    return undefined;
  }
  return {
    id: row.id,
    reference: row.reference,
    eventId: row.event_id,
    tierId: row.tier_id,
    userId: row.user_id,
    attendeeName: row.attendee_name,
    quantity: row.quantity,
    unitPriceCents: row.unit_price_cents,
    totalPriceCents: row.total_price_cents,
    status: row.status,
  };
}

function userFromRow(row) {
  if (!row) {
    return undefined;
  }
  return {
    id: row.id,
    displayName: row.display_name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
  };
}

export class SQLiteRepository {
  #database;

  constructor(database) {
    if (!database || typeof database.prepare !== 'function') {
      throw new TypeError('A SQLite database connection is required.');
    }
    this.#database = database;
  }

  async createUser(user) {
    const result = this.#database.prepare(`
      INSERT OR IGNORE INTO users (id, display_name, email, password_hash, role)
      VALUES (?, ?, ?, ?, ?)
    `).run(user.id, user.displayName, user.email, user.passwordHash, user.role);
    return Number(result.changes) === 1
      ? userFromRow(this.#database.prepare('SELECT * FROM users WHERE id = ?').get(user.id))
      : undefined;
  }

  async findUserByEmail(email) {
    return userFromRow(this.#database.prepare(
      'SELECT * FROM users WHERE email = ?',
    ).get(email));
  }

  async findUserById(id) {
    return userFromRow(this.#database.prepare(
      'SELECT * FROM users WHERE id = ?',
    ).get(id));
  }

  async saveEvent(event) {
    this.#database.prepare(
      'INSERT INTO users (id, display_name) VALUES (?, ?) ON CONFLICT(id) DO NOTHING',
    ).run(event.organizerId, event.organizerId);
    this.#database.prepare(`
      INSERT INTO events (id, title, name, city, venue, date, status, organizer_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        name = excluded.name,
        city = excluded.city,
        venue = excluded.venue,
        date = excluded.date,
        status = excluded.status,
        organizer_id = excluded.organizer_id
    `).run(
      event.id,
      event.title,
      event.name,
      event.city,
      event.venue,
      event.date,
      event.status,
      event.organizerId,
    );
    return eventFromRow(this.#database.prepare(
      'SELECT * FROM events WHERE id = ?',
    ).get(event.id));
  }

  async findEventById(id) {
    return eventFromRow(this.#database.prepare(
      'SELECT * FROM events WHERE id = ?',
    ).get(id));
  }

  async listEvents() {
    return this.#database.prepare('SELECT * FROM events').all().map(eventFromRow);
  }

  async saveTier(tier) {
    this.#database.prepare(`
      INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        event_id = excluded.event_id,
        name = excluded.name,
        price_cents = excluded.price_cents,
        capacity = excluded.capacity,
        sold = excluded.sold
    `).run(
      tier.id,
      tier.eventId,
      tier.name,
      tier.priceCents,
      tier.capacity,
      tier.sold,
    );
    return tierFromRow(this.#database.prepare(
      'SELECT * FROM ticket_tiers WHERE id = ?',
    ).get(tier.id));
  }

  async reserveSeats(id, quantity) {
    const result = this.#database.prepare(`
      UPDATE ticket_tiers
      SET sold = sold + ?
      WHERE id = ? AND sold + ? <= capacity
    `).run(quantity, id, quantity);
    return Number(result.changes);
  }

  async findTierById(id) {
    return tierFromRow(this.#database.prepare(
      'SELECT * FROM ticket_tiers WHERE id = ?',
    ).get(id));
  }

  async listTiersForEvent(eventId) {
    return this.#database.prepare(
      'SELECT * FROM ticket_tiers WHERE event_id = ?',
    ).all(eventId).map(tierFromRow);
  }

  async saveBooking(booking) {
    this.#database.prepare(
      'INSERT INTO users (id, display_name) VALUES (?, ?) ON CONFLICT(id) DO NOTHING',
    ).run(booking.userId, booking.userId);
    this.#database.prepare(`
      INSERT INTO bookings (
        id, reference, event_id, tier_id, user_id, attendee_name,
        quantity, unit_price_cents, total_price_cents, status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        reference = excluded.reference,
        event_id = excluded.event_id,
        tier_id = excluded.tier_id,
        user_id = excluded.user_id,
        attendee_name = excluded.attendee_name,
        quantity = excluded.quantity,
        unit_price_cents = excluded.unit_price_cents,
        total_price_cents = excluded.total_price_cents,
        status = excluded.status
    `).run(
      booking.id,
      booking.reference,
      booking.eventId,
      booking.tierId,
      booking.userId,
      booking.attendeeName,
      booking.quantity,
      booking.unitPriceCents,
      booking.totalPriceCents,
      booking.status,
    );
    return bookingFromRow(this.#database.prepare(
      'SELECT * FROM bookings WHERE id = ?',
    ).get(booking.id));
  }

  async findBookingByReference(reference) {
    return bookingFromRow(this.#database.prepare(
      'SELECT * FROM bookings WHERE reference = ?',
    ).get(reference));
  }

  async listBookingsByUserId(userId) {
    return this.#database.prepare(
      'SELECT * FROM bookings WHERE user_id = ? ORDER BY rowid DESC',
    ).all(userId).map(bookingFromRow);
  }
}
