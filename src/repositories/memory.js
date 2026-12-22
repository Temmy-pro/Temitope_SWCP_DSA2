function copy(value) {
  return value === undefined ? undefined : { ...value };
}

export class MemoryRepository {
  #events = new Map();
  #tiers = new Map();
  #bookings = new Map();
  #bookingsByReference = new Map();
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

  async listBookingsByUserId(userId) {
    return Array.from(this.#bookings.values())
      .filter((booking) => booking.userId === userId)
      .map(copy);
  }
}
