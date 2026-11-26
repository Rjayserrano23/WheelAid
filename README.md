# WheelAid — Full-Stack Roadside Assistance & Home Tire Service

Full-stack web application built with **HTML/CSS/JavaScript**, **PHP 8 (PDO)**, and **MySQL / MariaDB** for **IT8 – Advanced Database Project / Final Drill**.

## Features & Database Coverage
- **8 Normalized Tables** (`users`, `vehicles`, `shops`, `technicians`, `shop_services`, `service_requests`, `reviews`, `notifications`) with primary keys, foreign keys, `UNIQUE`, and `CHECK` constraints.
- **40–50 Sample Records per Table** in `database/seed.sql` (45 users, 45 vehicles, 40 shops, 45 technicians, 49 shop services, 46 service requests, 42 reviews, 45 notifications).
- **Database-Enforced Business Rules (Triggers)**:
  - Prevent booking home service on a shop's closed weekday (`trg_validate_request_before_insert`)
  - Prevent double-booking the same shop/date/time slot
  - Prevent reopening completed or cancelled requests (`trg_prevent_invalid_status_transition`)
  - Allow reviews only on `completed` requests by the owning customer (`trg_validate_review_before_insert`)
  - Automatically recalculate `shops.avg_rating` and `shops.review_count` (`trg_sync_shop_rating_after_review`)
- **Required SQL Operations** (`database/queries.sql`):
  - Full CRUD (Create, Read, Update, Delete)
  - 5-table `JOIN`
  - Aggregate query with `GROUP BY` and `HAVING`
  - Subquery (shops exceeding platform average rating)
  - Atomic `START TRANSACTION` / `COMMIT` / `ROLLBACK` dispatch & review flows
  - Views (`vw_shop_performance`, `vw_user_request_summary`)
  - Constraint & trigger violation tests (`database/test_constraints.sql`)

---

## Setup & Run Instructions (XAMPP / MySQL + PHP)

### 1. Start MySQL
1. Open **XAMPP Control Panel** and click **Start** on **MySQL**.
2. (Optional) Configure DB credentials in `api/config.php` (defaults to host `127.0.0.1`, port `3306`, user `root`, empty password, database `wheelaid_db`).

### 2. Create Database & Seed Sample Data
Open **phpMyAdmin** (`http://localhost/phpmyadmin`) or run via MySQL CLI:

```sql
SOURCE C:/Users/Admin/.gemini/antigravity/scratch/wheelaid/database/schema.sql;
SOURCE C:/Users/Admin/.gemini/antigravity/scratch/wheelaid/database/seed.sql;
```

Or from Command Prompt / PowerShell:
```powershell
C:\xampp\mysql\bin\mysql.exe -u root < database\schema.sql
C:\xampp\mysql\bin\mysql.exe -u root < database\seed.sql
```

### 3. Run the Application
- **Option A (Quick PHP Server):** Double-click `start_server.bat` or run:
  ```powershell
  C:\xampp\php\php.exe -S localhost:8080
  ```
  Then open `http://localhost:8080` in your browser.
- **Option B (XAMPP Apache):** Copy the `wheelaid` folder into `C:\xampp\htdocs\wheelaid`, start **Apache** in XAMPP, and open `http://localhost/wheelaid`.

### Demo Account
- **Email:** `xen@wheelaid.ph`
- **Password:** `password123`
- Or click **"Use demo account (Xen)"** on the login page.

---

## Project Structure
```text
wheelaid/
├── index.html                  # Frontend SPA views (Auth, Home, Rescue, Service, Activity, Profile)
├── css/styles.css              # Responsive light/dark theme styles
├── js/
│   ├── data.js                 # Fallback sample data & rescue pricing rates
│   └── app.js                  # Frontend logic connected to PHP/MySQL API (+ offline fallback)
├── api/
│   ├── config.php              # MySQL connection settings
│   ├── db.php                  # PDO connection helper
│   └── index.php               # REST JSON API (CRUD & transactions)
├── database/
│   ├── schema.sql              # 8 tables, constraints, 2 views, 4 triggers
│   ├── seed.sql                # 40-50 sample rows per table
│   ├── queries.sql             # CRUD, multi-table join, GROUP BY/HAVING, subquery, transaction, view
│   └── test_constraints.sql    # 6 tests proving DB constraints & triggers reject invalid data
├── docs/
│   ├── er_diagram.md           # Entity-Relationship diagram & key descriptions
│   ├── sequence_diagrams.md    # Application & database flow sequence diagrams
│   ├── business_rules.md       # Database-enforced business rules documentation
│   └── ai_log.md               # AI-use & verification log + video presentation guide
├── start_server.bat            # Windows launcher for PHP built-in server
└── README.md
```
