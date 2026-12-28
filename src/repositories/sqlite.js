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
    createdAt: row.created_at,
    heldUntil: row.held_until,
    cancelReason: row.cancel_reason,
    checkedInAt: row.checked_in_at,
  };
}

function waitlistEntryFromRow(row) {
  if (!row) {
    return undefined;
  }
  return {
    id: row.id,
    eventId: row.event_id,
    tierId: row.tier_id,
    userId: row.user_id,
    quantity: row.quantity,
    status: row.status,
    joinedAt: row.joined_at,
    offerExpiresAt: row.offer_expires_at,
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

  async releaseSeats(id, quantity) {
    const result = this.#database.prepare(`
      UPDATE ticket_tiers
      SET sold = sold - ?
      WHERE id = ? AND sold >= ?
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
        quantity, unit_price_cents, total_price_cents, status, created_at, held_until
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        reference = excluded.reference,
        event_id = excluded.event_id,
        tier_id = excluded.tier_id,
        user_id = excluded.user_id,
        attendee_name = excluded.attendee_name,
        quantity = excluded.quantity,
        unit_price_cents = excluded.unit_price_cents,
        total_price_cents = excluded.total_price_cents,
        status = excluded.status,
        created_at = excluded.created_at,
        held_until = excluded.held_until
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
      booking.createdAt ?? null,
      booking.heldUntil ?? null,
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

  async checkInBooking(reference, eventId, checkedInAt) {
    return bookingFromRow(this.#database.prepare(`
      UPDATE bookings
      SET status = 'checked_in', checked_in_at = ?
      WHERE reference = ? AND event_id = ? AND status = 'paid'
      RETURNING *
    `).get(checkedInAt, reference, eventId));
  }

  async compareAndSetBookingStatus(
    reference,
    expectedStatus,
    nextStatus,
    { cancelReason } = {},
  ) {
    const result = this.#database.prepare(`
      UPDATE bookings SET status = ?, cancel_reason = COALESCE(?, cancel_reason)
      WHERE reference = ? AND status = ?
    `).run(nextStatus, cancelReason ?? null, reference, expectedStatus);
    return Number(result.changes);
  }

  async listBookings() {
    return this.#database.prepare(
      'SELECT * FROM bookings ORDER BY rowid',
    ).all().map(bookingFromRow);
  }

  async listBookingsByUserId(userId) {
    return this.#database.prepare(
      'SELECT * FROM bookings WHERE user_id = ? ORDER BY rowid DESC',
    ).all(userId).map(bookingFromRow);
  }

  async joinWaitlist(entry) {
    this.#database.exec('BEGIN IMMEDIATE');
    try {
      const tier = this.#database.prepare(
        'SELECT capacity, sold FROM ticket_tiers WHERE id = ? AND event_id = ?',
      ).get(entry.tierId, entry.eventId);
      if (!tier || tier.sold < tier.capacity) {
        this.#database.exec('COMMIT');
        return { code: 'NOT_SOLD_OUT' };
      }
      const existing = this.#database.prepare(`
        SELECT id FROM waitlist_entries
        WHERE tier_id = ? AND user_id = ? AND status IN ('waiting', 'offered')
      `).get(entry.tierId, entry.userId);
      if (existing) {
        this.#database.exec('COMMIT');
        return { code: 'ALREADY_ON_WAITLIST' };
      }
      this.#database.prepare(`
        INSERT INTO waitlist_entries
          (id, event_id, tier_id, user_id, quantity, status, joined_at)
        VALUES (?, ?, ?, ?, ?, 'waiting', ?)
      `).run(
        entry.id,
        entry.eventId,
        entry.tierId,
        entry.userId,
        entry.quantity,
        entry.joinedAt,
      );
      this.#database.exec('COMMIT');
      return { entry };
    } catch (error) {
      this.#database.exec('ROLLBACK');
      throw error;
    }
  }

  async listWaitlistByTier(tierId) {
    return this.#database.prepare(`
      SELECT * FROM waitlist_entries
      WHERE tier_id = ? AND status = 'waiting'
      ORDER BY joined_at, rowid
    `).all(tierId).map(waitlistEntryFromRow);
  }

  async claimWaitlistOffer(id, expiresAt) {
    this.#database.exec('BEGIN IMMEDIATE');
    try {
      const entry = this.#database.prepare(
        "SELECT * FROM waitlist_entries WHERE id = ? AND status = 'waiting'",
      ).get(id);
      if (!entry) {
        this.#database.exec('COMMIT');
        return 0;
      }
      const reserved = this.#database.prepare(`
        UPDATE ticket_tiers
        SET sold = sold + ?
        WHERE id = ? AND sold + ? <= capacity
      `).run(entry.quantity, entry.tier_id, entry.quantity);
      if (Number(reserved.changes) !== 1) {
        this.#database.exec('COMMIT');
        return 0;
      }
      const offered = this.#database.prepare(`
        UPDATE waitlist_entries
        SET status = 'offered', offer_expires_at = ?
        WHERE id = ? AND status = 'waiting'
      `).run(expiresAt, id);
      if (Number(offered.changes) !== 1) {
        throw new Error('Waitlist entry changed while its offer was being created.');
      }
      this.#database.exec('COMMIT');
      return 1;
    } catch (error) {
      this.#database.exec('ROLLBACK');
      throw error;
    }
  }

  async findWaitlistEntry(id) {
    return waitlistEntryFromRow(this.#database.prepare(
      'SELECT * FROM waitlist_entries WHERE id = ?',
    ).get(id));
  }

  async listWaitlistOffersForUser(userId) {
    return this.#database.prepare(`
      SELECT * FROM waitlist_entries
      WHERE user_id = ? AND status = 'offered'
      ORDER BY offer_expires_at, joined_at
    `).all(userId).map(waitlistEntryFromRow);
  }

  async listExpiredWaitlistOffers(now) {
    return this.#database.prepare(`
      SELECT id FROM waitlist_entries
      WHERE status = 'offered' AND offer_expires_at <= ?
      ORDER BY offer_expires_at
    `).all(now).map((row) => row.id);
  }

  async expireWaitlistOffer(id, now) {
    this.#database.exec('BEGIN IMMEDIATE');
    try {
      const entry = this.#database.prepare(`
        SELECT * FROM waitlist_entries
        WHERE id = ? AND status = 'offered' AND offer_expires_at <= ?
      `).get(id, now);
      if (!entry) {
        this.#database.exec('COMMIT');
        return 0;
      }
      const expired = this.#database.prepare(`
        UPDATE waitlist_entries SET status = 'expired'
        WHERE id = ? AND status = 'offered' AND offer_expires_at <= ?
      `).run(id, now);
      if (Number(expired.changes) !== 1) {
        this.#database.exec('COMMIT');
        return 0;
      }
      const released = this.#database.prepare(`
        UPDATE ticket_tiers SET sold = sold - ?
        WHERE id = ? AND sold >= ?
      `).run(entry.quantity, entry.tier_id, entry.quantity);
      if (Number(released.changes) !== 1) {
        throw new Error('The expired waitlist offer did not have its reserved seats.');
      }
      this.#database.exec('COMMIT');
      return 1;
    } catch (error) {
      this.#database.exec('ROLLBACK');
      throw error;
    }
  }

  async acceptWaitlistOffer(id, userId, booking, now) {
    this.#database.exec('BEGIN IMMEDIATE');
    try {
      const entry = this.#database.prepare(`
        SELECT id FROM waitlist_entries
        WHERE id = ? AND user_id = ? AND status = 'offered' AND offer_expires_at > ?
      `).get(id, userId, now);
      if (!entry) {
        this.#database.exec('COMMIT');
        return 0;
      }
      this.#database.prepare(`
        INSERT INTO bookings (
          id, reference, event_id, tier_id, user_id, attendee_name,
          quantity, unit_price_cents, total_price_cents, status, created_at, held_until
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        booking.createdAt,
        booking.heldUntil,
      );
      const accepted = this.#database.prepare(`
        UPDATE waitlist_entries SET status = 'accepted'
        WHERE id = ? AND user_id = ? AND status = 'offered' AND offer_expires_at > ?
      `).run(id, userId, now);
      if (Number(accepted.changes) !== 1) {
        throw new Error('Waitlist offer changed while it was being accepted.');
      }
      this.#database.exec('COMMIT');
      return 1;
    } catch (error) {
      this.#database.exec('ROLLBACK');
      throw error;
    }
  }
}
