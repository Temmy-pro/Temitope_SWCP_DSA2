import { createAppServer } from './http/app.js';
import { port } from './config.js';

const server = createAppServer();
server.listen(port, () => {
  console.log(`Event ticketing server listening on port ${server.address().port}`);
});
