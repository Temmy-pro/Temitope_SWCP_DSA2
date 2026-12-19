# Build 4 API examples

Start the server with `npm start`. These examples use `localhost:3000`; replace
`<EVENT_ID>`, `<TIER_ID>` and `<BOOKING_REFERENCE>` with values returned by the
preceding requests. Each request includes the temporary Build 4 caller identity.

## 1. Create an event

```sh
curl -X POST http://localhost:3000/api/events \
  -H "x-user-id: organizer-1" \
  -H "Content-Type: application/json" \
  -d '{"title":"Lagos Tech Meetup","city":"Lagos","venue":"Civic Centre","date":"2027-06-15T17:00:00Z"}'
```

## 2. Add a ticket tier

```sh
curl -X POST http://localhost:3000/api/events/<EVENT_ID>/tiers \
  -H "x-user-id: organizer-1" \
  -H "Content-Type: application/json" \
  -d '{"name":"General","priceCents":5000,"capacity":100}'
```

## 3. Publish the event

```sh
curl -X POST http://localhost:3000/api/events/<EVENT_ID>/publish \
  -H "x-user-id: organizer-1"
```

## 4. Search and sort published events

```sh
curl "http://localhost:3000/api/events?q=Tech&city=Lagos&maxPriceCents=6000&onlyAvailable=true&sortBy=date" \
  -H "x-user-id: attendee-1"
```

## 5. Book tickets

```sh
curl -X POST http://localhost:3000/api/bookings \
  -H "x-user-id: attendee-1" \
  -H "Content-Type: application/json" \
  -d '{"eventId":"<EVENT_ID>","tierId":"<TIER_ID>","attendeeName":"Ada","quantity":2}'
```

## 6. Pay for a booking

```sh
curl -X POST http://localhost:3000/api/bookings/<BOOKING_REFERENCE>/pay \
  -H "x-user-id: attendee-1" \
  -H "Content-Type: application/json" \
  -d '{"decline":false}'
```

The mock gateway accepts only the `decline` switch; it does not receive card
details. Set it to `true` to simulate a declined payment.

## 7. Cancel an unpaid booking

```sh
curl -X POST http://localhost:3000/api/bookings/<BOOKING_REFERENCE>/cancel \
  -H "x-user-id: attendee-1"
```
