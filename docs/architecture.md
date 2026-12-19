# Build 3 Architecture

These diagrams describe the boundaries for the server skeleton and the intended ticketing domain.

## Layers

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph HttpLayer["HTTP layer"]
        Routes["Routes"]
    end
    subgraph ServiceLayer["Service layer"]
        Services["Services"]
    end
    subgraph DomainLayer["Domain layer"]
        Rules["Business rules"]
    end
    subgraph DataLayer["Data layer"]
        Repositories["Repositories"]
        Database[("Data store")]
    end

    Routes --> Services
    Services --> Rules
    Services --> Repositories
    Repositories --> Database
```

- **HTTP layer:** Routes may validate the HTTP envelope and translate responses, but may not contain business rules or access storage directly.
- **Service layer:** Services may coordinate rules and repositories, but may not handle HTTP details or implement persistence.
- **Domain layer:** Rules may decide whether domain operations are valid, but may not perform I/O or call infrastructure.
- **Data layer:** Repositories may load and save data, but may not make business decisions or call higher layers.

## Data model

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    User["User"]
    Event["Event"]
    Tier["Ticket tier"]
    Booking["Booking"]

    User -->|"organizes"| Event
    Event -->|"has one or more"| Tier
    Tier -->|"has bookings"| Booking
    User -->|"makes"| Booking
```

## Booking life cycle

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    Pending["pending"]
    Paid["paid"]
    Cancelled["cancelled"]
    Refunded["refunded"]
    CheckedIn["checked_in"]

    Pending --> Paid
    Pending --> Cancelled
    Paid --> CheckedIn
    Paid --> Refunded
    Paid --> Cancelled
```

Cancelled, refunded and checked_in are final states; no transition leaves them.
