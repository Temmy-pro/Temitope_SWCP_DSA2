# Build 7 API examples

Set `AUTH_TOKEN_SECRET` to a random value of at least 32 characters before
starting the server. Keep it private and do not commit it. For example:

```powershell
$env:AUTH_TOKEN_SECRET = node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
npm start
```

Sign up or log in first, then use the returned token as `Bearer <token>` on
protected requests. Public event browsing does not require a token.

## 1. Sign up as an organizer

```sh
curl -X POST http://localhost:3000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"organizer@example.test","password":"correct-horse","role":"organizer"}'
```

Copy the returned `token` for the organizer operations below. Sign up an
attendee separately to book tickets.

## 2. Create an event

```sh
curl -X POST http://localhost:3000/api/events \
  -H "Authorization: Bearer <ORGANIZER_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"title":"Lagos Tech Meetup","city":"Lagos","venue":"Civic Centre","date":"2027-06-15T17:00:00Z"}'
```

## 3. Add a ticket tier and publish

```sh
curl -X POST http://localhost:3000/api/events/<EVENT_ID>/tiers \
  -H "Authorization: Bearer <ORGANIZER_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"name":"General","priceCents":5000,"capacity":100}'

curl -X POST http://localhost:3000/api/events/<EVENT_ID>/publish \
  -H "Authorization: Bearer <ORGANIZER_TOKEN>"
```

## 4. Search events and view an event

```sh
curl "http://localhost:3000/api/events?q=Tech&city=Lagos&maxPriceCents=6000&onlyAvailable=true&sortBy=date"
curl http://localhost:3000/api/events/<EVENT_ID>
```

## 5. Book and pay for tickets

```sh
curl -X POST http://localhost:3000/api/bookings \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"eventId":"<EVENT_ID>","tierId":"<TIER_ID>","attendeeName":"Ada","quantity":2}'

curl -X POST http://localhost:3000/api/bookings/<BOOKING_REFERENCE>/pay \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"decline":false}'
```

The mock gateway accepts only the `decline` switch; it does not receive card
details. Set it to `true` to simulate a declined payment.

## 6. View and cancel your bookings

```sh
curl http://localhost:3000/api/bookings \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"

curl http://localhost:3000/api/bookings/<BOOKING_REFERENCE> \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"

curl -X POST http://localhost:3000/api/bookings/<BOOKING_REFERENCE>/cancel \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"
```

Booking read and cancellation routes return `NOT_FOUND` if the booking belongs
to another attendee.

Paid cancellations return a refund in whole cents: 100% at least seven days
before the event, 50% from two days until less than seven days, and 0% under
two days. The tickets page displays the refund estimate before confirmation.

## 7. Join and accept a waitlist offer

Join a waitlist only after the tier sells out. The optional quantity defaults
to one ticket.

```sh
curl -X POST http://localhost:3000/api/waitlist \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"eventId":"<EVENT_ID>","tierId":"<TIER_ID>","quantity":1}'

curl http://localhost:3000/api/waitlist/offers \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"

curl -X POST http://localhost:3000/api/waitlist/offers/<OFFER_ID>/accept \
  -H "Authorization: Bearer <ATTENDEE_TOKEN>"
```

An offer reserves its seats until its deadline. Accepting it creates a pending
booking, which can then be paid from the tickets page. Offers and unpaid
bookings each have a 15-minute default expiry; expired holds are handled by
the server maintenance job.
