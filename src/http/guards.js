import { DomainError } from '../domain/errors.js';
import { verifyToken } from '../lib/token.js';

export async function requireUser(request, repository) {
  const authorization = request.headers.authorization;
  const match = typeof authorization === 'string'
    ? /^Bearer ([^\s]+)$/i.exec(authorization)
    : undefined;
  if (!match) {
    throw new DomainError('A bearer token is required.', 'UNAUTHENTICATED');
  }

  const claims = verifyToken(match[1]);
  const user = await repository.findUserById(claims.sub);
  if (!user) {
    throw new DomainError('The bearer token is invalid or expired.', 'UNAUTHENTICATED');
  }
  request.user = user;
  return user;
}

export function requireRole(user, ...roles) {
  if (!roles.includes(user.role)) {
    throw new DomainError('You do not have permission to perform this action.', 'FORBIDDEN');
  }
  return user;
}
