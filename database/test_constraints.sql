-- WheelAid Database Constraint & Business Rule Tests
-- Run each statement individually in MySQL / phpMyAdmin to demonstrate
-- that invalid data is rejected by the database itself.
USE wheelaid_db;

-- TEST 1 (CHECK constraint): Tire count must be between 1 and 4
-- Expected error: Check constraint 'chk_req_tires' is violated.
INSERT INTO service_requests (
  request_code, request_kind, user_id, shop_id, problem_type,
  vehicle_type, tire_count, location_text, contact_phone, estimated_amount
)
VALUES (
  'WA-ERR1', 'rescue', 1, 1, 'Flat tire',
  'Car', 6, 'Sample Road', '0917 555 0101', 350.00
);

-- TEST 2 (FOREIGN KEY constraint): Referencing a non-existent shop_id
-- Expected error: Cannot add or update a child row: a foreign key constraint fails (`fk_req_shop`).
INSERT INTO service_requests (
  request_code, request_kind, user_id, shop_id, problem_type,
  vehicle_type, tire_count, location_text, contact_phone, estimated_amount
)
VALUES (
  'WA-ERR2', 'rescue', 1, 9999, 'Flat tire',
  'Car', 1, 'Sample Road', '0917 555 0101', 350.00
);

-- TEST 3 (TRIGGER - Closed weekday rule):
-- Rivera Vulcanizing (shop_id = 1) has closed_weekday = 0 (Sunday).
-- 2026-11-29 is a Sunday.
-- Expected error (SQLSTATE 45000): Business rule violation: Selected shop is closed on that weekday.
INSERT INTO service_requests (
  request_code, request_kind, user_id, shop_id, service_id,
  vehicle_type, tire_count, location_text, contact_phone,
  scheduled_date, slot_label, estimated_amount
)
VALUES (
  'HS-ERR3', 'home_service', 1, 1, 1,
  'Car', 1, '123 Rizal St.', '0917 555 0101',
  '2026-11-29', '8–10 AM', 250.00
);

-- TEST 4 (TRIGGER - Review only allowed for completed requests):
-- request_id = 43 is currently 'active'.
-- Expected error (SQLSTATE 45000): Business rule violation: Only completed service requests can be reviewed.
INSERT INTO reviews (request_id, user_id, shop_id, rating, comment_text)
VALUES (43, 43, 3, 5, 'Trying to review an active request.');

-- TEST 5 (UNIQUE constraint): One review per request
-- request_id = 1 already has a review.
-- Expected error: Duplicate entry '1' for key 'uq_review_request'.
INSERT INTO reviews (request_id, user_id, shop_id, rating, comment_text)
VALUES (1, 1, 1, 5, 'Duplicate review attempt.');

-- TEST 6 (TRIGGER - Invalid status transition):
-- request_id = 1 is 'completed'. Reopening it to 'active' is blocked.
-- Expected error (SQLSTATE 45000): Business rule violation: Completed or cancelled requests cannot be reopened to active.
UPDATE service_requests
SET status = 'active'
WHERE request_id = 1;
