const TOKEN_KEY = 'event-ticketing-token';
const USER_KEY = 'event-ticketing-user';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getUser() {
  const stored = localStorage.getItem(USER_KEY);
  return stored ? JSON.parse(stored) : undefined;
}

export function saveSession({ token, user }) {
  if (typeof token !== 'string' || !user || typeof user !== 'object') {
    throw new TypeError('A token and user are required to save a session.');
  }
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function sessionDestination(user) {
  if (user?.role === 'organizer') {
    return '/organizer.html';
  }
  if (user?.role === 'staff') {
    return '/checkin.html';
  }
  if (user?.role === 'attendee') {
    return '/tickets.html';
  }
  return '/index.html';
}
