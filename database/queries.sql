-- WheelAid Required SQL Queries & Operations
-- Covers: CRUD, Multi-table Join, GROUP BY + HAVING, Subquery, Transaction, and View.
USE wheelaid_db;

-- ==========================================================
-- 0. VERIFY SAMPLE DATA COUNTS (40-50 records per table)
-- ==========================================================
SELECT 'users' AS table_name, COUNT(*) AS row_count FROM users
UNION ALL SELECT 'vehicles', COUNT(*) FROM vehicles
UNION ALL SELECT 'shops', COUNT(*) FROM shops
UNION ALL SELECT 'technicians', COUNT(*) FROM technicians
UNION ALL SELECT 'shop_services', COUNT(*) FROM shop_services
UNION ALL SELECT 'service_requests', COUNT(*) FROM service_requests
UNION ALL SELECT 'reviews', COUNT(*) FROM reviews
UNION ALL SELECT 'notifications', COUNT(*) FROM notifications;

-- ==========================================================
-- 1. CRUD OPERATIONS (Create, Read, Update, Delete)
-- ==========================================================
-- CREATE
INSERT INTO vehicles (user_id, label, vehicle_type, plate_number)
VALUES (1, '2024 Honda City · NXY 8821', 'Car', 'NXY 8821');

-- READ
SELECT vehicle_id, label, vehicle_type, plate_number
FROM vehicles
WHERE user_id = 1;

-- UPDATE
UPDATE vehicles
SET label = '2024 Honda City RS · NXY 8821'
WHERE user_id = 1 AND plate_number = 'NXY 8821';

-- DELETE
DELETE FROM vehicles
WHERE user_id = 1 AND plate_number = 'NXY 8821';

-- ==========================================================
-- 2. MULTI-TABLE JOIN (5 tables)
-- Shows customer, vehicle, shop, assigned technician, and service details
-- ==========================================================
SELECT
  sr.request_code,
  sr.request_kind,
  u.full_name AS customer_name,
  COALESCE(v.label, sr.vehicle_type) AS vehicle_info,
  s.shop_name,
  t.full_name AS technician_name,
  COALESCE(ss.service_name, sr.problem_type) AS service_or_problem,
  sr.payment_method,
  sr.estimated_amount,
  sr.status
FROM service_requests sr
INNER JOIN users u ON u.user_id = sr.user_id
INNER JOIN shops s ON s.shop_id = sr.shop_id
LEFT JOIN vehicles v ON v.vehicle_id = sr.vehicle_id
LEFT JOIN technicians t ON t.tech_id = sr.tech_id
LEFT JOIN shop_services ss ON ss.service_id = sr.service_id
ORDER BY sr.request_id DESC
LIMIT 15;

-- ==========================================================
-- 3. AGGREGATE QUERY WITH GROUP BY AND HAVING
-- Top-performing shops with at least 2 completed requests and >= 4.0 avg rating
-- ==========================================================
SELECT
  s.shop_id,
  s.shop_name,
  COUNT(sr.request_id) AS completed_jobs,
  SUM(sr.estimated_amount) AS total_revenue_php,
  ROUND(AVG(sr.estimated_amount), 2) AS avg_ticket_php,
  s.avg_rating
FROM shops s
INNER JOIN service_requests sr ON sr.shop_id = s.shop_id
WHERE sr.status = 'completed'
GROUP BY s.shop_id, s.shop_name, s.avg_rating
HAVING COUNT(sr.request_id) >= 2 AND s.avg_rating >= 4.00
ORDER BY total_revenue_php DESC, s.avg_rating DESC;

-- ==========================================================
-- 4. SUBQUERY
-- Shops whose average rating exceeds the overall platform average rating
-- ==========================================================
SELECT
  s.shop_id,
  s.shop_name,
  s.avg_rating,
  s.review_count,
  (SELECT ROUND(AVG(avg_rating), 2) FROM shops WHERE review_count > 0) AS platform_avg_rating
FROM shops s
WHERE s.review_count > 0
  AND s.avg_rating > (
    SELECT AVG(avg_rating)
    FROM shops
    WHERE review_count > 0
  )
ORDER BY s.avg_rating DESC, s.review_count DESC;

-- ==========================================================
-- 5. TRANSACTION (Atomic Rescue Dispatch + Technician Lock + Notification)
-- ==========================================================
START TRANSACTION;

INSERT INTO service_requests (
  request_code, request_kind, user_id, vehicle_id, shop_id, tech_id,
  problem_type, vehicle_type, tire_count, location_text, contact_phone,
  payment_method, estimated_amount, status, stage
)
VALUES (
  'WA-9901', 'rescue', 1, 1, 1, 1,
  'Flat tire', 'Car', 1, 'Rizal Ave near Km 42, San Jose', '0917 555 0101',
  'Cash', 350.00, 'active', 'Assigned'
);

SET @new_req_id = LAST_INSERT_ID();

UPDATE technicians
SET is_available = 0
WHERE tech_id = 1;

INSERT INTO notifications (user_id, request_id, title, message, target_hash)
VALUES (
  1, @new_req_id, 'Technician assigned',
  'Marco Rivera (Rivera Vulcanizing) accepted request WA-9901.', '#bookings'
);

-- Rollback in standalone demo script so sample data stays clean,
-- or replace ROLLBACK with COMMIT when executing live dispatch.
ROLLBACK;

-- ==========================================================
-- 6. VIEW QUERY
-- ==========================================================
SELECT *
FROM vw_shop_performance
WHERE completed_requests > 0
ORDER BY completed_requests DESC, avg_rating DESC;
