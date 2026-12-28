import { login, signup } from '../api.js';
import { el } from '../ui.js';
import { saveSession, sessionDestination } from '../session.js';

const form = document.querySelector('#auth-form');
const pageTitle = document.querySelector('#page-title');
const roleField = document.querySelector('#role-field');
const roleSelect = document.querySelector('#role');
const staffSecretField = document.querySelector('#staff-secret-field');
const password = document.querySelector('#password');
const submitButton = document.querySelector('#submit-button');
const status = document.querySelector('#auth-status');
const modeToggle = document.querySelector('#mode-toggle');
let signingUp = false;

function updateMode() {
  pageTitle.textContent = signingUp ? 'Create your account' : 'Log in';
  roleField.hidden = !signingUp;
  staffSecretField.hidden = !signingUp || roleSelect.value !== 'staff';
  password.autocomplete = signingUp ? 'new-password' : 'current-password';
  submitButton.textContent = signingUp ? 'Sign up' : 'Log in';
  modeToggle.textContent = signingUp ? 'Already have an account? Log in' : 'Need an account? Sign up';
  status.textContent = '';
}

modeToggle.addEventListener('click', () => {
  signingUp = !signingUp;
  updateMode();
});

roleSelect.addEventListener('change', () => {
  staffSecretField.hidden = !signingUp || roleSelect.value !== 'staff';
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  submitButton.disabled = true;
  status.textContent = signingUp ? 'Creating your account...' : 'Logging in...';
  status.className = 'status';
  const details = {
    email: form.elements.email.value,
    password: password.value,
  };
  if (signingUp) {
    details.role = form.elements.role.value;
    if (details.role === 'staff') {
      details.staffSignupSecret = form.elements.staffSignupSecret.value;
    }
  }

  try {
    const session = await (signingUp ? signup(details) : login(details));
    saveSession(session);
    window.location.assign(sessionDestination(session.user));
  } catch (error) {
    status.replaceChildren(el('span', {
      className: 'error',
      role: 'alert',
      text: error.error?.message ?? 'Could not authenticate. Please try again.',
    }));
  } finally {
    submitButton.disabled = false;
  }
});

updateMode();
