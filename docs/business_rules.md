# WheelAid Database-Enforced Business Rules

All critical business rules are enforced directly inside MySQL (`database/schema.sql`) using constraints and triggers—not solely in frontend or PHP validation.

| # | Rule | Mechanism | Table(s) |
|---|---|---|---|
| 1 | Unique user emails and shop names | `UNIQUE` (`uq_users_email`, `uq_shops_name`) | `users`, `shops` |
| 2 | User phone numbers must have at least 10 characters (excluding spaces) | `CHECK` (`chk_users_phone`) | `users` |
| 3 | One plate number cannot be duplicated for the same user | `UNIQUE` (`uq_vehicles_user_plate`) | `vehicles` |
| 4 | Service prices must be positive; duration 5–480 mins | `CHECK` (`chk_service_price`, `chk_service_duration`) | `shop_services` |
| 5 | Tire count per request must be between 1 and 4 | `CHECK` (`chk_req_tires`) | `service_requests` |
| 6 | Home service cannot be booked on a shop's `closed_weekday` | `BEFORE INSERT` Trigger (`trg_validate_request_before_insert`) | `service_requests`, `shops` |
| 7 | Same shop, date, and time slot cannot be double-booked while active | `BEFORE INSERT` Trigger (`trg_validate_request_before_insert`) | `service_requests` |
| 8 | Completed or cancelled requests cannot be reopened to `active` | `BEFORE UPDATE` Trigger (`trg_prevent_invalid_status_transition`) | `service_requests` |
| 9 | Only `completed` requests can be reviewed, and only once per request | `UNIQUE` (`uq_review_request`) + `BEFORE INSERT` Trigger (`trg_validate_review_before_insert`) | `reviews`, `service_requests` |
| 10 | Review rating must be 1–5 and automatically recalculates shop average rating | `CHECK` (`chk_rev_rating`) + `AFTER INSERT` Trigger (`trg_sync_shop_rating_after_review`) | `reviews`, `shops` |
