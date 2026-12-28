function copy(value) {
  return value === undefined ? undefined : { ...value };
}

export class MemoryRepository {
  #events = new Map();
  #tiers = new Map();
  #bookings = new Map();
  #bookingsByReference = new Map();
  #waitlistEntries = new Map();
  #users = new Map();
  #usersByEmail = new Map();

  async createUser(user) {
    if (this.#usersByEmail.has(user.email)) {
      return undefined;
    }
    this.#users.set(user.id, copy(user));
    this.#usersByEmail.set(user.email, user.id);
    return copy(user);
  }

  async findUserByEmail(email) {
    const id = this.#usersByEmail.get(email);
    return copy(id === undefined ? undefined : this.#users.get(id));
  }

  async findUserById(id) {
    return copy(this.#users.get(id));
  }

  async saveEvent(event) {
    const saved = copy(event);
    this.#events.set(saved.id, saved);
    return copy(saved);
  }

  async findEventById(id) {
    return copy(this.#events.get(id));
  }

  async listEvents() {
    return Array.from(this.#events.values(), copy);
  }

  async saveTier(tier) {
    const saved = copy(tier);
    this.#tiers.set(saved.id, saved);
    return copy(saved);
  }

  async reserveSeats(id, quantity) {
    const tier = this.#tiers.get(id);
    if (!tier || tier.sold + quantity > tier.capacity) {
      return 0;
    }
    tier.sold += quantity;
    this.#tiers.set(id, tier);
    return 1;
  }

  async releaseSeats(id, quantity) {
    const tier = this.#tiers.get(id);
    if (!tier || tier.sold < quantity) {
      return 0;
    }
    tier.sold -= quantity;
    return 1;
  }

  async findTierById(id) {
    return copy(this.#tiers.get(id));
  }

  async listTiersForEvent(eventId) {
    return Array.from(this.#tiers.values())
      .filter((tier) => tier.eventId === eventId)
      .map(copy);
  }

  async saveBooking(booking) {
    const saved = copy(booking);
    this.#bookings.set(saved.id, saved);
    this.#bookingsByReference.set(saved.reference, saved.id);
    return copy(saved);
  }

  async findBookingByReference(reference) {
    const id = this.#bookingsByReference.get(reference);
    return copy(id === undefined ? undefined : this.#bookings.get(id));
  }

  async checkInBooking(reference, eventId, checkedInAt) {
    const id = this.#bookingsByReference.get(reference);
    const booking = id === undefined ? undefined : this.#bookings.get(id);
    if (!booking || booking.eventId !== eventId || booking.status !== 'paid') {
      return undefined;
    }
    booking.status = 'checked_in';
    booking.checkedInAt = checkedInAt;
    return copy(booking);
  }

  async compareAndSetBookingStatus(
    reference,
    expectedStatus,
    nextStatus,
    { cancelReason } = {},
  ) {
    const id = this.#bookingsByReference.get(reference);
    const booking = id === undefined ? undefined : this.#bookings.get(id);
    if (!booking || booking.status !== expectedStatus) {
      return 0;
    }
    booking.status = nextStatus;
    if (cancelReason !== undefined) {
      booking.cancelReason = cancelReason;
    }
    return 1;
  }

  async listBookings() {
    return Array.from(this.#bookings.values(), copy);
  }

  async listBookingsByUserId(userId) {
    return Array.from(this.#bookings.values())
      .filter((booking) => booking.userId === userId)
      .map(copy);
  }

  async joinWaitlist(entry) {
    const tier = this.#tiers.get(entry.tierId);
    if (!tier || tier.eventId !== entry.eventId || tier.sold < tier.capacity) {
      return { code: 'NOT_SOLD_OUT' };
    }
    const duplicate = Array.from(this.#waitlistEntries.values()).some((current) => (
      current.tierId === entry.tierId
      && current.userId === entry.userId
      && ['waiting', 'offered'].includes(current.status)
    ));
    if (duplicate) {
      return { code: 'ALREADY_ON_WAITLIST' };
    }
    const saved = { ...entry, status: 'waiting', offerExpiresAt: null };
    this.#waitlistEntries.set(saved.id, saved);
    return { entry: copy(saved) };
  }

  async listWaitlistByTier(tierId) {
    return Array.from(this.#waitlistEntries.values())
      .filter((entry) => entry.tierId === tierId && entry.status === 'waiting')
      .sort((left, right) => left.joinedAt.localeCompare(right.joinedAt))
      .map(copy);
  }

  async claimWaitlistOffer(id, expiresAt) {
    const entry = this.#waitlistEntries.get(id);
    const tier = entry ? this.#tiers.get(entry.tierId) : undefined;
    if (
      !entry
      || entry.status !== 'waiting'
      || !tier
      || tier.sold + entry.quantity > tier.capacity
    ) {
      return 0;
    }
    tier.sold += entry.quantity;
    entry.status = 'offered';
    entry.offerExpiresAt = expiresAt;
    return 1;
  }

  async findWaitlistEntry(id) {
    return copy(this.#waitlistEntries.get(id));
  }

  async listWaitlistOffersForUser(userId) {
    return Array.from(this.#waitlistEntries.values())
      .filter((entry) => entry.userId === userId && entry.status === 'offered')
      .map(copy);
  }

  async listExpiredWaitlistOffers(now) {
    return Array.from(this.#waitlistEntries.values())
      .filter((entry) => (
        entry.status === 'offered'
        && Date.parse(entry.offerExpiresAt) <= Date.parse(now)
      ))
      .map((entry) => entry.id);
  }

  async expireWaitlistOffer(id, now) {
    const entry = this.#waitlistEntries.get(id);
    if (
      !entry
      || entry.status !== 'offered'
      || Date.parse(entry.offerExpiresAt) > Date.parse(now)
    ) {
      return 0;
    }
    const tier = this.#tiers.get(entry.tierId);
    if (!tier || tier.sold < entry.quantity) {
      throw new Error('The expired waitlist offer did not have its reserved seats.');
    }
    tier.sold -= entry.quantity;
    entry.status = 'expired';
    return 1;
  }

  async acceptWaitlistOffer(id, userId, booking, now) {
    const entry = this.#waitlistEntries.get(id);
    if (
      !entry
      || entry.userId !== userId
      || entry.status !== 'offered'
      || Date.parse(entry.offerExpiresAt) <= Date.parse(now)
    ) {
      return 0;
    }
    entry.status = 'accepted';
    this.#bookings.set(booking.id, copy(booking));
    this.#bookingsByReference.set(booking.reference, booking.id);
    return 1;
  }
}
