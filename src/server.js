import { createAppServer } from './http/app.js';
import {
  BOOKING_HOLD_TIME_MS,
  MAINTENANCE_INTERVAL_MS,
  WAITLIST_OFFER_TIME_MS,
  port,
} from './config.js';
import { createDatabase } from './db/connection.js';
import { runMaintenance } from './jobs/maintenance.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { SQLiteRepository } from './repositories/sqlite.js';
import { systemClock } from './lib/clock.js';

const database = createDatabase();
const repository = new SQLiteRepository(database);
const server = createAppServer({
  repository,
  paymentGateway: createMockPaymentGateway(),
});
const maintenanceTimer = setInterval(() => {
  runMaintenance(repository, {
    clock: systemClock,
    bookingHoldTimeMs: BOOKING_HOLD_TIME_MS,
    offerTimeMs: WAITLIST_OFFER_TIME_MS,
  }).catch((error) => {
    console.error('Ticketing maintenance failed:', error);
  });
}, MAINTENANCE_INTERVAL_MS);
server.on('close', () => {
  clearInterval(maintenanceTimer);
  database.close();
});
server.listen(port, () => {
  console.log(`Event ticketing server listening on port ${server.address().port}`);
});
