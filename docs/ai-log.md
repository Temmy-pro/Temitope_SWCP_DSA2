# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 1

### Prompt 1: Build 1 prompt (docs/build-1.md)
- **What I asked:** Implement the terminal-only domain core, secure IDs and references, FIFO waitlist, booking/cancellation rules, demo and lookup benchmark.
- **What came back:** The existing Build 1 implementation, with updates to validation, reference generation, and demo output.
- **What was wrong (or "nothing"):** The ID helper did not export `newReference`, inputs were not consistently validated, failed bookings needed stronger no-mutation checks, the benchmark used `Math.random`, and the demo did not explicitly name the next person. These were corrected and verified.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:** Implement Build 2 event creation, publication, search, stable merge sorting, booking rules, and acceptance tests.
- **What came back:** Added the requested domain behavior, 29 Node tests, the test script, and three S04 criteria agreed for this build.
- **What was wrong (or "nothing"):** Existing event creation and booking behavior did not meet S02/S06; additionally, the first date-sort validation missed single-item lists. Both mismatches were corrected and verified.

### Prompt 2:
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the booking state machine, layered architecture documentation, a Node HTTP server with static-file serving and health checks, configuration, and tests.
- **What came back:** Added the state machine, HTTP router and app, server configuration and entry point, and focused state-machine, router, and HTTP tests. The architecture diagrams and `start` script were already present and were retained.
- **What was wrong (or "nothing"):** No behavior from the existing domain needed changing; all automated tests passed.

## Build 9

### Prompt 1: Build 9 prompt (docs/build-9.md)
- **What I asked:** Add signed QR tickets, staff-only check-in with atomic duplicate prevention, security headers, IP rate limits, CI, security documentation, and tests.
- **What came back:** Added the ticket-token and check-in flow, a vendored QR encoder, security controls, CI configuration, and focused integration tests.
- **What was wrong (or "nothing"):** The QR encoder was absent, and public signup let anyone select the staff role. I vendored an MIT-licensed encoder and required a separate staff invitation secret; all 65 tests and the browser smoke check passed.
