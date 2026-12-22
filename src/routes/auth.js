import { getCurrentUser, login, signup } from '../services/authService.js';
import { requireUser } from '../http/guards.js';

function sendJson(response, status, value) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

export function registerAuthRoutes(router, { repository }) {
  router.add('POST', '/api/auth/signup', async (request, response) => {
    sendJson(response, 201, await signup(repository, request.body));
  });

  router.add('POST', '/api/auth/login', async (request, response) => {
    sendJson(response, 200, await login(repository, request.body));
  });

  router.add('GET', '/api/auth/me', async (request, response) => {
    const user = await requireUser(request, repository);
    sendJson(response, 200, await getCurrentUser(repository, user.id));
  });
}
