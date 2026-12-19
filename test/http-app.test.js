import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import test from 'node:test';
import { createAppServer } from '../src/http/app.js';

function requestToServer(server, method, requestPath, body, headers = {}) {
  const address = server.address();
  return new Promise((resolve, reject) => {
    const outgoing = request({
      host: '127.0.0.1',
      port: address.port,
      method,
      path: requestPath,
      headers,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    outgoing.on('error', reject);
    if (body !== undefined) {
      outgoing.write(body);
    }
    outgoing.end();
  });
}

async function withServer(run) {
  const server = createAppServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await run(server);
  } finally {
    server.close();
    await once(server, 'close');
  }
}

test('serves GET /health over HTTP as JSON', async () => {
  await withServer(async (server) => {
    const response = await requestToServer(server, 'GET', '/health');

    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /application\/json/);
    assert.deepEqual(JSON.parse(response.body), { status: 'ok' });
  });
});

test('returns JSON errors for unknown API routes and malformed JSON', async () => {
  await withServer(async (server) => {
    const missing = await requestToServer(server, 'GET', '/api/unknown');
    const badJson = await requestToServer(
      server,
      'POST',
      '/api/example',
      '{"invalid":',
      { 'content-type': 'application/json' },
    );

    assert.equal(missing.status, 404);
    assert.deepEqual(Object.keys(JSON.parse(missing.body)), ['error']);
    assert.deepEqual(JSON.parse(missing.body).error, {
      code: 'NOT_FOUND',
      message: 'The requested API route was not found.',
    });
    assert.equal(badJson.status, 400);
    assert.deepEqual(JSON.parse(badJson.body).error, {
      code: 'INVALID_JSON',
      message: 'Request body must contain valid JSON.',
    });
  });
});

test('serves public files and blocks paths that resolve outside public', async () => {
  await withServer(async (server) => {
    const staticPage = await requestToServer(server, 'GET', '/api-docs');
    const openApi = await requestToServer(server, 'GET', '/openapi.json');
    const traversal = await requestToServer(server, 'GET', '/%2e%2e%5cREADME.md');

    assert.equal(staticPage.status, 200);
    assert.match(staticPage.headers['content-type'], /text\/html/);
    assert.match(staticPage.body, /\/openapi\.json/);
    assert.equal(openApi.status, 200);
    assert.match(openApi.headers['content-type'], /application\/json/);
    assert.equal(traversal.status, 404);
    assert.deepEqual(Object.keys(JSON.parse(traversal.body)), ['error']);
  });
});
