# AI-Use & Verification Log + Presentation Guide

## 1. AI-Use and Verification Log (Fill in Group Details Before Submission)

| Task | AI Tool Used | What Was Accepted / Changed | How Output Was Checked | Problem Found & Corrected |
|---|---|---|---|---|
| Database schema, triggers & views (`schema.sql`) | Antigravity AI | Generated 8 normalized tables, CHECK/FK constraints, 2 views, and 4 triggers; verified weekday numbering (`DAYOFWEEK() - 1`). | Imported/inspected SQL syntax and constraint logic against MySQL 8 / MariaDB rules. | Ensured trigger weekday index (`0=Sun..6=Sat`) aligns with `DAYOFWEEK() - 1` (`1=Sun..7=Sat`). |
| Sample data generation (`seed.sql`) | Antigravity AI | Generated 40–50 records per table (45 users, 45 vehicles, 40 shops, 45 techs, 49 services, 46 requests, 42 reviews, 45 notifications). | Verified row counts and ensured all home-service dates avoid each shop's `closed_weekday`. | Fixed initial user-to-vehicle foreign key alignment and closed-day date conflicts. |
| PHP PDO backend (`api/index.php`) | Antigravity AI | Implemented prepared statements, transactions, and CRUD endpoints. | Checked all PHP files with `php -l` (no syntax errors) and verified HTML/JS element IDs. | Added transaction rollback handling on `PDOException` and `technicians.is_available` lock release on completion/cancellation. |

### Representative Prompt Excerpt
> "Add the missing system functions and implement the IT8 Advanced Database Project requirements: MySQL schema with >= 5 tables, DB-enforced business rules, 40–50 records per table, CRUD, multi-table join, GROUP BY/HAVING, subquery, transaction, view, constraint tests, and full-stack backend integration."

---

## 2. 15–20 Minute Video Presentation Outline (Checklist)
1. **Problem & Intended Users**: Motorists experiencing flat tires/emergencies and nearby vulcanizing shops; walk through `docs/sequence_diagrams.md`.
2. **ER Diagram & Business Rules**: Show `docs/er_diagram.md` and `database/schema.sql`, explaining PKs, FKs, and triggers.
3. **Live App Action -> Database Effect**: Create a rescue request or home service booking in the UI, then show the new row in `service_requests` and `notifications` (and `shops.avg_rating` update after adding a review).
4. **Required Queries**: Run `database/queries.sql` in MySQL / phpMyAdmin to demonstrate the 5-table Join, `GROUP BY + HAVING`, Subquery, Transaction, and `vw_shop_performance` View.
5. **Constraint / Business Rule Test**: Run `database/test_constraints.sql` in MySQL / phpMyAdmin to prove MySQL blocks invalid inserts/updates.
6. **Individual Member Tasks**: Each member states their name and demonstrates their assigned DB modification/query/constraint test on a copy of the database.
7. **AI Use, Verification & Limitation**: Summarize the AI log above and note one project limitation (e.g., map coordinates are sample local coordinates rather than a paid live maps routing API).

---

## 3. Member Contributions (Update with Actual Team Names)
- **Member 1:** Database Schema, Triggers, and Constraints
- **Member 2:** Seed Data (`40–50` rows/table) and Required SQL Queries
- **Member 3:** PHP PDO Backend API & Transactions
- **Member 4:** Frontend Integration, ER/Sequence Diagrams & Documentation
