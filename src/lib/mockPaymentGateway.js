export function createMockPaymentGateway() {
  return {
    async charge({ decline = false } = {}) {
      return { status: decline ? 'declined' : 'success' };
    },
    async refund({ amountCents }) {
      return { status: 'success', amountCents };
    },
  };
}
