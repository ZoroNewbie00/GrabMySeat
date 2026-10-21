# Dual-Pool Privilege & Security Matrix

This document details the access control separation enforced at the MySQL database tier between `gms_customer` and `gms_admin`.

## Core Separation Model

| Security Attribute | `gms_customer` | `gms_admin` |
|---|---|---|
| **MySQL User Account** | `gms_customer@'%'` | `gms_admin@'%'` |
| **Assigned Role** | `gms_customer_role` | `gms_admin_role` |
| **Triggering JWT Claim** | `role: "CUSTOMER"` | `role: "ADMIN"` |
| **Go Pool Dispatcher** | `database.PoolFor(ctx)` (default fallback for valid JWT) | `database.PoolFor(ctx)` (explicit check for `RoleAdmin`) |
| **Base Table Grants** | **None** (zero SELECT/INSERT/UPDATE/DELETE on base tables) | SELECT/INSERT/UPDATE on catalogue; SELECT on operational |
| **View Access** | SELECT on 10 DEFINER views | Inherits customer views + admin views |
| **Procedure Execution** | EXECUTE on ~30 transactional routines | EXECUTE on catalogue & reporting routines |
| **Enforcement Violation** | Returns MySQL error `1044` (Access Denied) -> HTTP `403 FORBIDDEN` | N/A |

---

## Detailed Grants by Schema Object

### Views (SQL SECURITY DEFINER)

| View | `gms_customer` | `gms_admin` | Purpose |
|---|---|---|---|
| `v_movies_public` | SELECT | SELECT | Active movie catalogue with aggregated genres |
| `v_show_availability` | SELECT | SELECT | Shows with real-time seat availability counts |
| `v_show_header` | SELECT | SELECT | Show, screen, theatre, city metadata |
| `v_seat_map` | SELECT | SELECT | Full seat layout with live status & tier |
| `v_seat_status` | SELECT | SELECT | Computed seat status (evaluates expiry at read time) |
| `v_reviews_public` | SELECT | SELECT | Filtered public reviews (no passwords/emails) |
| `v_movie_ratings` | SELECT | SELECT | Movie average scores & review counts |
| `v_loyalty_balance` | SELECT | SELECT | Customer current points balance |
| `v_admin_revenue_daily` | ❌ No Grant | SELECT | Daily sales and refund aggregations |
| `v_admin_theatre_occupancy` | ❌ No Grant | SELECT | Theatre utilization metrics |

### Core Base Tables

| Table | `gms_customer` | `gms_admin` | Hardcoded Privilege Restrictions |
|---|---|---|---|
| `users` | ❌ (via procedure only) | SELECT | Password hashes never exposed to customer role |
| `cities` | ❌ (via view) | SELECT, INSERT, UPDATE | Hard DELETE blocked; soft retire `is_active=0` |
| `theatres` | ❌ (via view) | SELECT, INSERT, UPDATE | Hard DELETE blocked; soft retire `is_active=0` |
| `screens` | ❌ (via view) | SELECT, INSERT, UPDATE | Hard DELETE blocked |
| `seat_tiers` | ❌ (via view) | SELECT, INSERT, UPDATE | Price multipliers controlled by admin |
| `seats` | ❌ (via view) | SELECT, INSERT, UPDATE | Physical layout master |
| `movies` | ❌ (via view) | SELECT, INSERT, UPDATE | Film catalogue master |
| `pricing_rules` | ❌ (via view) | SELECT, INSERT, UPDATE | Day/time band multiplier rules |
| `shows` | ❌ (via view) | SELECT, INSERT, UPDATE | Generated schedules |
| `show_seats` | ❌ (via view/procedure) | SELECT, INSERT, UPDATE | Inventory with frozen price snapshots |
| `bookings` | ❌ (via procedure) | SELECT, UPDATE (checked_in) | Column grant for door ticket scanner |
| `booking_seats` | ❌ (via procedure) | SELECT | Read-only audit history |
| `payments` | ❌ (via procedure) | SELECT | Append-only ledger; UPDATE/DELETE trigger-blocked |
| `audit_log` | ❌ | SELECT | Immutable trail; UPDATE/DELETE trigger-blocked |
| `coupons` | ❌ (via procedure) | SELECT, INSERT, UPDATE | Max uses capped by table CHECK constraint |
| `food_items` | ❌ (via view) | SELECT, INSERT, UPDATE | Menu master |
