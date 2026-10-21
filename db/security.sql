-- db/security.sql | run as root AFTER the migrations (grants need the objects to exist); re-run after any restore. Idempotent.
--   envsubst < db/security.sql | mysql -uroot -p        needs GMS_CUSTOMER_PASSWORD, GMS_ADMIN_PASSWORD  (never committed)
-- Model: ONE least-privilege role per app pool. MySQL has no DENY: the customer's "no access to base tables" is the ABSENCE of any
-- table-level grant. The customer can read data only through DEFINER views and only change data through DEFINER procedures,
-- so even a fully compromised customer pool cannot UPDATE show_seats, read users.password_hash, or touch the payments ledger.
-- admin_role follows the prompt's Phase 2.3 split: catalogue ownership (SELECT/INSERT/UPDATE, DELETE withheld so deletion is
-- soft via is_active), operational tables read-only, and one column-level UPDATE (bookings.checked_in) for the door scanner.
USE grabmyseat;
SET @gms_old_notes = @@sql_notes, sql_notes = 0;   -- DROP ROLE IF EXISTS emits an informational Note on a first run; notes only

DROP ROLE IF EXISTS 'gms_customer_role', 'gms_admin_role';
CREATE ROLE 'gms_customer_role', 'gms_admin_role';

-- ───────────── customer: public read views ─────────────
GRANT SELECT ON grabmyseat.v_show_availability TO 'gms_customer_role';
GRANT SELECT ON grabmyseat.v_show_header       TO 'gms_customer_role';
GRANT SELECT ON grabmyseat.v_cities_public     TO 'gms_customer_role';
GRANT SELECT ON grabmyseat.v_food_public       TO 'gms_customer_role';
GRANT SELECT ON grabmyseat.v_movies_public     TO 'gms_customer_role';
GRANT SELECT ON grabmyseat.v_movie_cast        TO 'gms_customer_role';
GRANT SELECT ON grabmyseat.v_reviews_public    TO 'gms_customer_role';
GRANT SELECT ON grabmyseat.v_movie_ratings     TO 'gms_customer_role';
-- v_seat_status carries locked_by: the Go repository turns it into a boolean "mine" and never serialises it (see Change Log #4).
GRANT SELECT ON grabmyseat.v_seat_status      TO 'gms_customer_role';
GRANT SELECT ON grabmyseat.v_seat_map         TO 'gms_customer_role';

-- ───────────── customer: procedures (every write path) ─────────────
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_register_user              TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_get_user_for_login         TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_store_refresh_token        TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_get_refresh_token          TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_revoke_refresh_token       TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_revoke_refresh_token_family TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_delete_account             TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_lock_seats                 TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_release_my_lock            TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_add_food_to_booking        TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_confirm_booking            TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_cancel_booking             TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_user_bookings              TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_pending_booking            TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_booking_detail             TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_booking_seat_lines         TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_booking_total              TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_booking_payment            TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_refund_preview             TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_idem_claim                 TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_idem_get                   TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_idem_complete              TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_idem_release               TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_join_waitlist              TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_leave_waitlist             TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_user_waitlist              TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_user_notifications         TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_mark_notification_read     TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_add_review                 TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_record_login_attempt       TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_record_security_event      TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_earn_loyalty_points        TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_reverse_loyalty_points     TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_redeem_loyalty_points      TO 'gms_customer_role';
GRANT SELECT ON grabmyseat.v_loyalty_balance                       TO 'gms_customer_role';
-- NOT granted to customers (deliberately): sp_generate_shows, sp_daily_revenue_report, sp_check_integrity, sp_cancel_show,
-- sp_scan_ticket, sp_block_seat, sp_unblock_seat, sp_refresh_daily_summary, sp_verify_audit_chain, sp_send_show_reminders.

-- ───────────── admin = everything the customer pool has, plus staff-only objects ─────────────
GRANT 'gms_customer_role' TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.v_theatre_revenue      TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.v_users_safe           TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.v_user_booking_history TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.v_audit_log            TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.theatre_daily_summary  TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.loyalty_ledger         TO 'gms_admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_generate_shows        TO 'gms_admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_daily_revenue_report  TO 'gms_admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_check_integrity       TO 'gms_admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_cancel_show           TO 'gms_admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_scan_ticket           TO 'gms_admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_block_seat            TO 'gms_admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_unblock_seat          TO 'gms_admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_refresh_daily_summary TO 'gms_admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_verify_audit_chain    TO 'gms_admin_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_send_show_reminders   TO 'gms_admin_role';

-- ───────────── admin: catalogue ownership (prompt Phase 2.3) ─────────────
-- SELECT + INSERT + UPDATE per table, one GRANT per table (MySQL rejects a comma-separated table
-- list). DELETE is WITHHELD on every one of these: deletion is soft via is_active=0, which keeps
-- history intact and makes the revoke demo (Phase 2.3.6) meaningful — a real DELETE attempt is
-- error 1142. cities and holidays join the prompt's list because theatres FK to cities and the
-- pricing calendar is catalogue data.
GRANT SELECT, INSERT, UPDATE ON grabmyseat.cities          TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.theatres        TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.screens         TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.seat_tiers      TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.seats           TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.movies          TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.genres          TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.movie_genres    TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.languages       TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.movie_languages TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.cast_crew       TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.movie_cast      TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.shows           TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.pricing_rules   TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.holidays        TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.refund_policies TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.coupons         TO 'gms_admin_role';
GRANT SELECT, INSERT, UPDATE ON grabmyseat.food_items      TO 'gms_admin_role';

-- ───────────── admin: operational + historical tables are READ-ONLY ─────────────
GRANT SELECT ON grabmyseat.bookings           TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.booking_seats      TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.booking_food       TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.payments           TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.cancellations      TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.coupon_redemptions TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.waitlist           TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.reviews            TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.show_seats         TO 'gms_admin_role';
GRANT SELECT ON grabmyseat.audit_log          TO 'gms_admin_role';

-- The strongest least-privilege talking point in the schema: the door scanner may flip exactly
-- ONE column of a booking and can neither reprice it nor change its status. Everything else on
-- bookings (total_amount, status, user_id, …) stays denied — verify.sh §3 proves both halves.
GRANT UPDATE (checked_in) ON grabmyseat.bookings TO 'gms_admin_role';

-- Still withheld from admin_role: users, refresh_tokens, password_resets, login_attempts,
-- security_events, notifications, settings, idempotency_keys (auth/support data), any DELETE
-- (catalogue is soft-delete; payments/audit_log/cancellations are append-only by trigger),
-- all DDL, and GRANT OPTION.

-- ───────────── accounts: password from the environment, TLS required, caged by host and connection cap ─────────────
-- '172.%' = the Docker network. A role grants nothing until it is the account's DEFAULT ROLE, so that is set explicitly.
-- Caps are the prompt's Phase 2.3.4 values (50/10); both sit above the Go pool sizes (MaxOpen 25/5).
DROP USER IF EXISTS 'gms_app'@'%';
CREATE USER IF NOT EXISTS 'gms_customer'@'172.%' IDENTIFIED BY '${GMS_CUSTOMER_PASSWORD}';
ALTER USER 'gms_customer'@'172.%' IDENTIFIED BY '${GMS_CUSTOMER_PASSWORD}' REQUIRE SSL WITH MAX_USER_CONNECTIONS 50 PASSWORD EXPIRE NEVER;
GRANT 'gms_customer_role' TO 'gms_customer'@'172.%';
SET DEFAULT ROLE 'gms_customer_role' TO 'gms_customer'@'172.%';

CREATE USER IF NOT EXISTS 'gms_admin'@'172.%' IDENTIFIED BY '${GMS_ADMIN_PASSWORD}';
ALTER USER 'gms_admin'@'172.%' IDENTIFIED BY '${GMS_ADMIN_PASSWORD}' REQUIRE SSL WITH MAX_USER_CONNECTIONS 10 PASSWORD EXPIRE NEVER;
GRANT 'gms_admin_role' TO 'gms_admin'@'172.%';
SET DEFAULT ROLE 'gms_admin_role' TO 'gms_admin'@'172.%';
SET sql_notes = @gms_old_notes;
