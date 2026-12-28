# Security checklist

- [ ] Keep `.env` and all real secrets out of Git; configure distinct, strong
  `AUTH_TOKEN_SECRET`, `TICKET_TOKEN_SECRET`, and `STAFF_SIGNUP_SECRET` values.
- [ ] The QR payload contains only the booking reference and issue time, signed
  with HMAC-SHA256; never put attendee names or email addresses in it.
- [ ] Check-in requires a staff account and a valid code for the selected event.
  A single conditional database update admits a paid booking once; cancelled,
  refunded, and already-used tickets are rejected.
- [ ] Apply the Content-Security-Policy without `unsafe-inline` in
  `script-src`, plus `X-Content-Type-Options` and `Referrer-Policy`.
- [ ] Limit login and check-in attempts per client IP and honor the returned
  `Retry-After` header.
- [ ] Run `npm test` locally and rely on the Node 22 GitHub Actions workflow for
  push and pull-request checks.

Generate and set your own secret values before starting the server. The values
in `.env.example` are placeholders, not usable secrets.
