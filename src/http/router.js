function pathSegments(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) {
    throw new TypeError('Route paths must be absolute paths.');
  }
  if (path === '/') {
    return [];
  }
  return path.slice(1).replace(/\/$/, '').split('/');
}

export class Router {
  #routes = [];

  add(method, path, handler) {
    if (typeof method !== 'string' || method.trim() === '') {
      throw new TypeError('A route method is required.');
    }
    if (typeof handler !== 'function') {
      throw new TypeError('A route handler must be a function.');
    }

    const route = {
      method: method.toUpperCase(),
      segments: pathSegments(path),
      handler,
    };
    this.#routes.push(route);
    return this;
  }

  match(method, path) {
    if (typeof method !== 'string' || typeof path !== 'string') {
      return undefined;
    }

    let segments;
    try {
      segments = pathSegments(path).map((segment) => decodeURIComponent(segment));
    } catch {
      return undefined;
    }

    for (const route of this.#routes) {
      if (route.method !== method.toUpperCase() || route.segments.length !== segments.length) {
        continue;
      }

      const params = {};
      let matches = true;
      for (let index = 0; index < segments.length; index += 1) {
        const routeSegment = route.segments[index];
        if (routeSegment.startsWith(':')) {
          params[routeSegment.slice(1)] = segments[index];
        } else if (routeSegment !== segments[index]) {
          matches = false;
          break;
        }
      }

      if (matches) {
        return { handler: route.handler, params };
      }
    }
    return undefined;
  }
}

export function createRouter() {
  return new Router();
}
