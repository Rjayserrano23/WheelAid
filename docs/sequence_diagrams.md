# WheelAid Sequence Diagrams

Export these Mermaid diagrams as PNG/SVG for your Google Drive deliverables and video walkthrough.

## 1. Roadside Rescue Dispatch (Database Transaction)

```mermaid
sequenceDiagram
    actor Driver
    participant UI as Frontend (app.js)
    participant API as PHP API (api/index.php)
    participant DB as MySQL (wheelaid_db)

    Driver->>UI: Fill rescue problem, vehicle, GPS location & submit
    UI->>API: POST ?action=rescue_create
    API->>DB: START TRANSACTION
    API->>DB: SELECT available technician ORDER BY km_distance FOR UPDATE
    DB-->>API: Nearest available technician & shop
    API->>DB: INSERT INTO service_requests (...)
    DB-->>API: trg_validate_request_before_insert passes
    API->>DB: UPDATE technicians SET is_available = 0
    API->>DB: INSERT INTO notifications (...)
    API->>DB: COMMIT
    API-->>UI: 200 OK (request + technician details)
    UI-->>Driver: Display live rescue tracker & technician contact
```

## 2. Home Service Booking & Closed-Weekday Rule Check

```mermaid
sequenceDiagram
    actor Driver
    participant UI as Frontend (app.js)
    participant API as PHP API (api/index.php)
    participant DB as MySQL (wheelaid_db)

    Driver->>UI: Select shop, service, date, slot, address & submit
    UI->>API: POST ?action=booking_create
    API->>DB: START TRANSACTION
    API->>DB: INSERT INTO service_requests (home_service...)
    DB->>DB: Trigger trg_validate_request_before_insert
    alt Shop is closed on scheduled_date OR slot already taken
        DB-->>API: SQLSTATE 45000 error
        API->>DB: ROLLBACK
        API-->>UI: 400 Error message
        UI-->>Driver: Show error toast
    else Valid schedule & available slot
        API->>DB: INSERT INTO notifications (...)
        API->>DB: COMMIT
        API-->>UI: 200 OK (booking confirmation)
        UI-->>Driver: Display booking recap
    end
```

## 3. Completing a Service & Submitting a Review (Trigger Sync)

```mermaid
sequenceDiagram
    actor Driver
    participant UI as Frontend (app.js)
    participant API as PHP API (api/index.php)
    participant DB as MySQL (wheelaid_db)

    Driver->>UI: Click "Rate & review" and submit stars + comment
    UI->>API: POST ?action=review_create
    API->>DB: START TRANSACTION
    API->>DB: INSERT INTO reviews (...)
    DB->>DB: BEFORE INSERT trg_validate_review_before_insert (checks status = 'completed')
    DB->>DB: AFTER INSERT trg_sync_shop_rating_after_review (updates shops.avg_rating & review_count)
    API->>DB: COMMIT
    API-->>UI: 200 OK (updated shops & requests)
    UI-->>Driver: Show updated shop rating
```
