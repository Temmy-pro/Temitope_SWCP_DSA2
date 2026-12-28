import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DomainError } from '../domain/errors.js';
import {
  BOOKING_HOLD_TIME_MS,
  WAITLIST_OFFER_TIME_MS,
} from '../config.js';
import { systemClock } from '../lib/clock.js';
import { createRateLimiter } from '../lib/rateLimit.js';
import { setSecurityHeaders } from './securityHeaders.js';
import { registerApiRoutes } from './routes.js';
import { createRouter } from './router.js';

const publicDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../public',
);
const MAX_JSON_BODY_BYTES = 1024 * 1024;
const MIME_TYPES = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.txt', 'text/plain; charset=utf-8'],
]);

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function sendJson(response, status, value) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

function sendError(response, status, code, message, details) {
  sendJson(response, status, {
    error: {
      code,
      message,
      ...(details === undefined ? {} : { details }),
    },
  });
}

function statusForError(error) {
  if (error instanceof HttpError) {
    return error.status;
  }
  if (error instanceof DomainError) {
    if (error.code === 'UNAUTHENTICATED' || error.code === 'UNAUTHORIZED') {
      return 401;
    }
    if (error.code === 'INVALID_CREDENTIALS') {
      return 401;
    }
    if (error.code === 'FORBIDDEN') {
      return 403;
    }
    if (error.code === 'EMAIL_TAKEN') {
      return 409;
    }
    if (error.code === 'PAYMENT_DECLINED') {
      return 402;
    }
    if (error.code === 'NOT_FOUND') {
      return 404;
    }
    if ([
      'INVALID_STATE',
      'INVALID_TRANSITION',
      'ALREADY_CANCELLED',
      'SOLD_OUT',
      'NOT_SOLD_OUT',
      'ALREADY_ON_WAITLIST',
      'OFFER_EXPIRED',
      'BOOKING_EXPIRED',
      'EVENT_STARTED',
      'WRONG_EVENT',
      'DUPLICATE_CHECKIN',
      'TICKET_NOT_ACTIVE',
    ].includes(error.code)) {
      return 409;
    }
    if (error.code === 'TICKET_TOKEN_CONFIGURATION' || error.code === 'AUTH_CONFIGURATION') {
      return 500;
    }
    return 400;
  }
  return 500;
}

async function readJsonBody(request) {
  const contentType = request.headers['content-type'] ?? '';
  if (!/^application\/(?:[\w.-]+\+)?json(?:\s*;|$)/i.test(contentType)) {
    return undefined;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_JSON_BODY_BYTES) {
      throw new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
    }
    chunks.push(chunk);
  }

  if (size === 0) {
    return undefined;
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must contain valid JSON.');
  }
}

function isWithinDirectory(directory, candidate) {
  const relative = path.relative(directory, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

async function serveStatic(request, response, directory) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendError(response, 404, 'NOT_FOUND', 'The requested resource was not found.');
    return;
  }

  let requestedPath;
  try {
    requestedPath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    sendError(response, 400, 'INVALID_PATH', 'The requested path is invalid.');
    return;
  }

  const relativePath = requestedPath === '/'
    ? '/index.html'
    : requestedPath === '/api-docs' || requestedPath === '/api-docs/'
      ? '/api-docs.html'
      : requestedPath;
  const filePath = path.resolve(directory, `.${relativePath}`);
  if (!isWithinDirectory(directory, filePath)) {
    sendError(response, 404, 'NOT_FOUND', 'The requested resource was not found.');
    return;
  }

  try {
    const [realDirectory, realFile] = await Promise.all([
      realpath(directory),
      realpath(filePath),
    ]);
    if (!isWithinDirectory(realDirectory, realFile)) {
      sendError(response, 404, 'NOT_FOUND', 'The requested resource was not found.');
      return;
    }

    const fileInfo = await stat(realFile);
    if (!fileInfo.isFile()) {
      sendError(response, 404, 'NOT_FOUND', 'The requested resource was not found.');
      return;
    }

    response.writeHead(200, {
      'content-length': fileInfo.size,
      'content-type': MIME_TYPES.get(path.extname(realFile).toLowerCase()) ?? 'application/octet-stream',
    });
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    createReadStream(realFile).pipe(response);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      sendError(response, 404, 'NOT_FOUND', 'The requested resource was not found.');
      return;
    }
    throw error;
  }
}

export function createApp({
  staticDirectory = publicDirectory,
  repository,
  paymentGateway,
  clock = systemClock,
  bookingHoldTimeMs = BOOKING_HOLD_TIME_MS,
  offerTimeMs = WAITLIST_OFFER_TIME_MS,
  loginRateLimiter = createRateLimiter({ limit: 10, windowMs: 15 * 60 * 1000 }),
  checkInRateLimiter = createRateLimiter({ limit: 30, windowMs: 5 * 60 * 1000 }),
} = {}) {
  if ((repository === undefined) !== (paymentGateway === undefined)) {
    throw new TypeError('Both a repository and payment gateway are required to configure API routes.');
  }

  const router = createRouter();
  router.add('GET', '/health', (_request, response) => {
    sendJson(response, 200, { status: 'ok' });
  });
  if (repository !== undefined) {
    registerApiRoutes(router, {
      repository,
      paymentGateway,
      clock,
      bookingHoldTimeMs,
      offerTimeMs,
    });
  }

  return async function app(request, response) {
    setSecurityHeaders(response);
    try {
      const pathname = new URL(request.url, 'http://localhost').pathname;
      const limiter = request.method === 'POST' && pathname === '/api/auth/login'
        ? loginRateLimiter
        : request.method === 'POST' && pathname === '/api/checkin'
          ? checkInRateLimiter
          : undefined;
      if (limiter) {
        const decision = limiter(request.socket.remoteAddress ?? 'unknown');
        if (!decision.allowed) {
          response.setHeader('retry-after', String(decision.retryAfterSeconds));
          sendError(response, 429, 'RATE_LIMITED', 'Too many attempts. Try again later.');
          return;
        }
      }
      request.body = await readJsonBody(request);
      const route = router.match(request.method, pathname);
      if (route) {
        await route.handler(request, response, route.params);
        return;
      }
      if (pathname === '/api' || pathname.startsWith('/api/')) {
        sendError(response, 404, 'NOT_FOUND', 'The requested API route was not found.');
        return;
      }
      await serveStatic(request, response, path.resolve(staticDirectory));
    } catch (error) {
      const status = statusForError(error);
      if (status === 500) {
        sendError(response, status, 'INTERNAL_ERROR', 'An unexpected server error occurred.');
      } else {
        sendError(response, status, error.code, error.message, error.details);
      }
    }
  };
}

export function createAppServer(options) {
  return createServer(createApp(options));
}
