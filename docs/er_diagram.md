# WheelAid Entity-Relationship (ER) Diagram

Export this Mermaid diagram as PNG/SVG (e.g., via Mermaid Live Editor) for your Google Drive deliverables.

```mermaid
erDiagram
    USERS ||--o{ VEHICLES : owns
    USERS ||--o{ SERVICE_REQUESTS : places
    USERS ||--o{ REVIEWS : writes
    USERS ||--o{ NOTIFICATIONS : receives

    SHOPS ||--o{ TECHNICIANS : employs
    SHOPS ||--o{ SHOP_SERVICES : offers
    SHOPS ||--o{ SERVICE_REQUESTS : fulfills
    SHOPS ||--o{ REVIEWS : receives

    VEHICLES ||--o{ SERVICE_REQUESTS : "serviced_in (optional)"
    TECHNICIANS ||--o{ SERVICE_REQUESTS : "assigned_to (optional)"
    SHOP_SERVICES ||--o{ SERVICE_REQUESTS : "selected_for (optional)"
    SERVICE_REQUESTS ||--o| REVIEWS : "receives (0..1)"
    SERVICE_REQUESTS ||--o{ NOTIFICATIONS : triggers

    USERS {
        int user_id PK
        varchar full_name
        varchar email UK
        varchar phone
        varchar password_hash
        tinyint license_verified
    }
    VEHICLES {
        int vehicle_id PK
        int user_id FK
        varchar label
        enum vehicle_type
        varchar plate_number
    }
    SHOPS {
        int shop_id PK
        varchar shop_name UK
        varchar address
        decimal km_distance
        tinyint closed_weekday
        decimal avg_rating
        int review_count
    }
    TECHNICIANS {
        int tech_id PK
        int shop_id FK
        varchar full_name
        varchar plate_number UK
        tinyint is_available
    }
    SHOP_SERVICES {
        int service_id PK
        int shop_id FK
        varchar service_name
        decimal price_php
        int duration_mins
    }
    SERVICE_REQUESTS {
        int request_id PK
        varchar request_code UK
        enum request_kind
        int user_id FK
        int vehicle_id FK
        int shop_id FK
        int tech_id FK
        int service_id FK
        tinyint tire_count
        date scheduled_date
        varchar slot_label
        enum payment_method
        decimal estimated_amount
        enum status
    }
    REVIEWS {
        int review_id PK
        int request_id FK_UK
        int user_id FK
        int shop_id FK
        tinyint rating
        text comment_text
    }
    NOTIFICATIONS {
        int notif_id PK
        int user_id FK
        int request_id FK
        varchar title
        varchar message
        tinyint is_read
    }
```
