import { createAppServer } from './http/app.js';
import { port } from './config.js';
import { MemoryRepository } from './repositories/memory.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';

const server = createAppServer({
  repository: new MemoryRepository(),
  paymentGateway: createMockPaymentGateway(),
});
server.listen(port, () => {
  console.log(`Event ticketing server listening on port ${server.address().port}`);
});
