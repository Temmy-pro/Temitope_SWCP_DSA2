import { createAppServer } from './http/app.js';
import { port } from './config.js';
import { createDatabase } from './db/connection.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { SQLiteRepository } from './repositories/sqlite.js';

const database = createDatabase();
const server = createAppServer({
  repository: new SQLiteRepository(database),
  paymentGateway: createMockPaymentGateway(),
});
server.on('close', () => database.close());
server.listen(port, () => {
  console.log(`Event ticketing server listening on port ${server.address().port}`);
});
