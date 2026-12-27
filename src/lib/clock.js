export function createClock(now = () => Date.now()) {
  if (typeof now !== 'function') {
    throw new TypeError('Clock now must be a function.');
  }
  return {
    now() {
      const value = now();
      const timestamp = value instanceof Date ? value.getTime() : value;
      if (!Number.isFinite(timestamp)) {
        throw new TypeError('Clock now must return a valid date or timestamp.');
      }
      return new Date(timestamp);
    },
  };
}

export const systemClock = createClock();
