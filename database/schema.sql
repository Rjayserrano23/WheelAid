-- WheelAid Database Schema (MySQL 8.0+ / MariaDB 10.4+)
-- IT8 Advanced Database Project

DROP DATABASE IF EXISTS wheelaid_db;
CREATE DATABASE wheelaid_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE wheelaid_db;

-- 1. Users
CREATE TABLE users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  emergency_contact VARCHAR(160) DEFAULT NULL,
  license_verified TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_users_email UNIQUE (email),
  CONSTRAINT chk_users_phone CHECK (CHAR_LENGTH(REPLACE(phone, ' ', '')) >= 10)
) ENGINE=InnoDB;

-- 2. Vehicles
CREATE TABLE vehicles (
  vehicle_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  label VARCHAR(120) NOT NULL,
  vehicle_type ENUM('Motorcycle', 'Car', 'Van / SUV', 'Truck') NOT NULL,
  plate_number VARCHAR(24) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_vehicles_user FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_vehicles_user_plate UNIQUE (user_id, plate_number)
) ENGINE=InnoDB;

-- 3. Vulcanizing & Tire Shops
CREATE TABLE shops (
  shop_id INT AUTO_INCREMENT PRIMARY KEY,
  shop_name VARCHAR(120) NOT NULL,
  address VARCHAR(200) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  km_distance DECIMAL(5,2) NOT NULL,
  map_x INT NOT NULL DEFAULT 300,
  map_y INT NOT NULL DEFAULT 200,
  route_points VARCHAR(160) NOT NULL DEFAULT '290,215 300,200',
  hours_label VARCHAR(80) NOT NULL,
  is_open TINYINT(1) NOT NULL DEFAULT 1,
  is_24h TINYINT(1) NOT NULL DEFAULT 0,
  is_recommended TINYINT(1) NOT NULL DEFAULT 0,
  closed_weekday TINYINT NOT NULL DEFAULT 0, -- 0=Sun .. 6=Sat
  avg_rating DECIMAL(3,2) NOT NULL DEFAULT 0.00,
  review_count INT NOT NULL DEFAULT 0,
  CONSTRAINT uq_shops_name UNIQUE (shop_name),
  CONSTRAINT chk_shops_km CHECK (km_distance >= 0),
  CONSTRAINT chk_shops_closed_day CHECK (closed_weekday BETWEEN 0 AND 6),
  CONSTRAINT chk_shops_rating CHECK (avg_rating BETWEEN 0.00 AND 5.00),
  CONSTRAINT chk_shops_reviews CHECK (review_count >= 0)
) ENGINE=InnoDB;

-- 4. Technicians
CREATE TABLE technicians (
  tech_id INT AUTO_INCREMENT PRIMARY KEY,
  shop_id INT NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(25) NOT NULL,
  service_vehicle VARCHAR(80) NOT NULL,
  plate_number VARCHAR(24) NOT NULL,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_tech_shop FOREIGN KEY (shop_id) REFERENCES shops(shop_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_tech_plate UNIQUE (plate_number)
) ENGINE=InnoDB;

-- 5. Shop Services
CREATE TABLE shop_services (
  service_id INT AUTO_INCREMENT PRIMARY KEY,
  shop_id INT NOT NULL,
  service_name VARCHAR(120) NOT NULL,
  price_php DECIMAL(10,2) NOT NULL,
  duration_mins INT NOT NULL,
  icon_key VARCHAR(30) NOT NULL DEFAULT 'i-tire',
  CONSTRAINT fk_services_shop FOREIGN KEY (shop_id) REFERENCES shops(shop_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT uq_shop_service UNIQUE (shop_id, service_name),
  CONSTRAINT chk_service_price CHECK (price_php > 0),
  CONSTRAINT chk_service_duration CHECK (duration_mins BETWEEN 5 AND 480)
) ENGINE=InnoDB;

-- 6. Service Requests (Roadside Rescue & Home Service Bookings)
CREATE TABLE service_requests (
  request_id INT AUTO_INCREMENT PRIMARY KEY,
  request_code VARCHAR(20) NOT NULL,
  request_kind ENUM('rescue', 'home_service') NOT NULL,
  user_id INT NOT NULL,
  vehicle_id INT DEFAULT NULL,
  shop_id INT NOT NULL,
  tech_id INT DEFAULT NULL,
  service_id INT DEFAULT NULL,
  problem_type VARCHAR(60) DEFAULT NULL,
  vehicle_type ENUM('Motorcycle', 'Car', 'Van / SUV', 'Truck') NOT NULL,
  tire_count TINYINT NOT NULL DEFAULT 1,
  location_text VARCHAR(220) NOT NULL,
  landmark VARCHAR(160) DEFAULT NULL,
  contact_phone VARCHAR(25) NOT NULL,
  scheduled_date DATE DEFAULT NULL,
  slot_label VARCHAR(40) DEFAULT NULL,
  payment_method ENUM('Cash', 'GCash', 'Card') NOT NULL DEFAULT 'Cash',
  estimated_amount DECIMAL(10,2) NOT NULL,
  status ENUM('active', 'completed', 'cancelled') NOT NULL DEFAULT 'active',
  stage VARCHAR(50) NOT NULL DEFAULT 'Received',
  notes TEXT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_request_code UNIQUE (request_code),
  CONSTRAINT fk_req_user FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_req_vehicle FOREIGN KEY (vehicle_id) REFERENCES vehicles(vehicle_id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_req_shop FOREIGN KEY (shop_id) REFERENCES shops(shop_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_req_tech FOREIGN KEY (tech_id) REFERENCES technicians(tech_id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT fk_req_service FOREIGN KEY (service_id) REFERENCES shop_services(service_id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT chk_req_tires CHECK (tire_count BETWEEN 1 AND 4),
  CONSTRAINT chk_req_amount CHECK (estimated_amount >= 0)
) ENGINE=InnoDB;

-- 7. Customer Reviews
CREATE TABLE reviews (
  review_id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  user_id INT NOT NULL,
  shop_id INT NOT NULL,
  rating TINYINT NOT NULL,
  comment_text TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_review_request UNIQUE (request_id),
  CONSTRAINT fk_rev_request FOREIGN KEY (request_id) REFERENCES service_requests(request_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_rev_user FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_rev_shop FOREIGN KEY (shop_id) REFERENCES shops(shop_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT chk_rev_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB;

-- 8. Notifications
CREATE TABLE notifications (
  notif_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  request_id INT DEFAULT NULL,
  title VARCHAR(140) NOT NULL,
  message VARCHAR(255) NOT NULL,
  target_hash VARCHAR(40) NOT NULL DEFAULT '#bookings',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_notif_request FOREIGN KEY (request_id) REFERENCES service_requests(request_id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ==========================================================
-- VIEWS
-- ==========================================================

CREATE OR REPLACE VIEW vw_shop_performance AS
SELECT
  s.shop_id,
  s.shop_name,
  s.address,
  s.km_distance,
  s.avg_rating,
  s.review_count,
  COUNT(DISTINCT t.tech_id) AS technician_count,
  COUNT(DISTINCT ss.service_id) AS service_count,
  COUNT(DISTINCT CASE WHEN sr.status = 'completed' THEN sr.request_id END) AS completed_requests,
  COUNT(DISTINCT CASE WHEN sr.status = 'active' THEN sr.request_id END) AS active_requests,
  COALESCE(SUM(CASE WHEN sr.status = 'completed' THEN sr.estimated_amount ELSE 0 END), 0.00) AS total_revenue_php
FROM shops s
LEFT JOIN technicians t ON t.shop_id = s.shop_id
LEFT JOIN shop_services ss ON ss.shop_id = s.shop_id
LEFT JOIN service_requests sr ON sr.shop_id = s.shop_id
GROUP BY s.shop_id, s.shop_name, s.address, s.km_distance, s.avg_rating, s.review_count;

CREATE OR REPLACE VIEW vw_user_request_summary AS
SELECT
  sr.request_id,
  sr.request_code,
  sr.request_kind,
  u.user_id,
  u.full_name AS customer_name,
  s.shop_id,
  s.shop_name,
  t.full_name AS technician_name,
  ss.service_name,
  sr.problem_type,
  sr.vehicle_type,
  sr.tire_count,
  sr.scheduled_date,
  sr.slot_label,
  sr.payment_method,
  sr.estimated_amount,
  sr.status,
  sr.stage,
  CASE WHEN r.review_id IS NOT NULL THEN 1 ELSE 0 END AS is_reviewed,
  r.rating AS review_rating,
  sr.created_at
FROM service_requests sr
INNER JOIN users u ON u.user_id = sr.user_id
INNER JOIN shops s ON s.shop_id = sr.shop_id
LEFT JOIN technicians t ON t.tech_id = sr.tech_id
LEFT JOIN shop_services ss ON ss.service_id = sr.service_id
LEFT JOIN reviews r ON r.request_id = sr.request_id;

-- ==========================================================
-- DATABASE-ENFORCED BUSINESS RULES (TRIGGERS)
-- ==========================================================

DELIMITER $$

-- Business Rule 1 & 2: Home services cannot be booked on a shop's closed weekday,
-- and kind-specific required fields must be present.
CREATE TRIGGER trg_validate_request_before_insert
BEFORE INSERT ON service_requests
FOR EACH ROW
BEGIN
  DECLARE v_closed TINYINT;
  DECLARE v_conflict INT DEFAULT 0;

  IF NEW.request_kind = 'home_service' THEN
    IF NEW.scheduled_date IS NULL OR NEW.slot_label IS NULL OR NEW.service_id IS NULL THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Business rule violation: Home service requires scheduled_date, slot_label, and service_id.';
    END IF;

    SELECT closed_weekday INTO v_closed
    FROM shops
    WHERE shop_id = NEW.shop_id;

    -- DAYOFWEEK(): 1=Sunday .. 7=Saturday -> subtract 1 to match 0=Sunday .. 6=Saturday
    IF (DAYOFWEEK(NEW.scheduled_date) - 1) = v_closed THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Business rule violation: Selected shop is closed on that weekday.';
    END IF;

    IF NEW.status = 'active' THEN
      SELECT COUNT(*) INTO v_conflict
      FROM service_requests
      WHERE shop_id = NEW.shop_id
        AND request_kind = 'home_service'
        AND scheduled_date = NEW.scheduled_date
        AND slot_label = NEW.slot_label
        AND status = 'active';

      IF v_conflict > 0 THEN
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'Business rule violation: This shop time slot is already booked.';
      END IF;
    END IF;
  ELSE
    IF NEW.problem_type IS NULL OR TRIM(NEW.problem_type) = '' THEN
      SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'Business rule violation: Rescue request requires a problem_type.';
    END IF;
  END IF;
END$$

-- Business Rule 3: Prevent reopening completed or cancelled requests
CREATE TRIGGER trg_prevent_invalid_status_transition
BEFORE UPDATE ON service_requests
FOR EACH ROW
BEGIN
  IF OLD.status IN ('completed', 'cancelled') AND NEW.status = 'active' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Business rule violation: Completed or cancelled requests cannot be reopened to active.';
  END IF;
END$$

-- Business Rule 4: Reviews are only allowed for completed requests by the owning customer
CREATE TRIGGER trg_validate_review_before_insert
BEFORE INSERT ON reviews
FOR EACH ROW
BEGIN
  DECLARE v_status VARCHAR(20);
  DECLARE v_user_id INT;
  DECLARE v_shop_id INT;

  SELECT status, user_id, shop_id
    INTO v_status, v_user_id, v_shop_id
  FROM service_requests
  WHERE request_id = NEW.request_id;

  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Business rule violation: Request does not exist.';
  END IF;

  IF v_status <> 'completed' THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Business rule violation: Only completed service requests can be reviewed.';
  END IF;

  IF v_user_id <> NEW.user_id OR v_shop_id <> NEW.shop_id THEN
    SIGNAL SQLSTATE '45000'
      SET MESSAGE_TEXT = 'Business rule violation: Review user_id and shop_id must match the request.';
  END IF;
END$$

-- Business Rule 5: Keep shop rating summary synchronized in the database
CREATE TRIGGER trg_sync_shop_rating_after_review
AFTER INSERT ON reviews
FOR EACH ROW
BEGIN
  UPDATE shops
  SET
    review_count = (SELECT COUNT(*) FROM reviews WHERE shop_id = NEW.shop_id),
    avg_rating = (SELECT COALESCE(ROUND(AVG(rating), 2), 0.00) FROM reviews WHERE shop_id = NEW.shop_id)
  WHERE shop_id = NEW.shop_id;
END$$

DELIMITER ;
