#!/bin/bash
# db/tests/verify.sh | end-to-end proof for the DBA deliverables. Needs bash, mysql client, python3.
# Run against a database that already has: bootstrap -> migrations -> security.sql -> seed.
#   MYSQL_CONN="-S /run/mysqld/mysqld.sock"  (or "-h 127.0.0.1 -P 3306")
#   ROOT_PW, MIGRATOR_PW, CUSTOMER_PW, ADMIN_PW   (defaults are the test values used by the rebuild helper)
# Exit code 0 only if every check passed.
set -u
CONN="${MYSQL_CONN:--S /run/mysqld/mysqld.sock}"
DB=grabmyseat
ROOT=(mysql -uroot ${ROOT_PW:+-p$ROOT_PW} $CONN $DB -N -B)
MIG=(mysql -ugms_migrator -p"${MIGRATOR_PW:-mig_test_pw}" $CONN $DB -N -B)
CUS=(mysql -ugms_customer -p"${CUSTOMER_PW:-cust_test_pw}" $CONN --ssl-mode=REQUIRED $DB -N -B)
ADM=(mysql -ugms_admin -p"${ADMIN_PW:-adm_test_pw}" $CONN --ssl-mode=REQUIRED $DB -N -B)
PASS=0; FAIL=0
q()  { local who=$1; shift; "${!who}" -e "$*" 2>&1 | grep -v 'Using a password'; }   # who = ROOT|MIG|CUS|ADM (array name)
ok() { if [ "$2" = "1" ]; then PASS=$((PASS+1)); printf '  PASS  %s\n' "$1"; else FAIL=$((FAIL+1)); printf '  FAIL  %s\n' "$1"; fi; }
has()  { [[ "$1" == *"$2"* ]] && echo 1 || echo 0; }          # has <haystack> <needle>
eq()   { [ "$1" = "$2" ] && echo 1 || echo 0; }
sect() { printf '\n== %s\n' "$1"; }
CUSA=CUS[@]; ADMA=ADM[@]; ROOTA=ROOT[@]; MIGA=MIG[@]
qc() { "${CUS[@]}" -e "$*" 2>&1 | grep -v 'Using a password'; }
qa() { "${ADM[@]}" -e "$*" 2>&1 | grep -v 'Using a password'; }
qr() { "${ROOT[@]}" -e "$*" 2>&1 | grep -v 'Using a password'; }
qm() { "${MIG[@]}" -e "$*" 2>&1 | grep -v 'Using a password'; }

# ---------------------------------------------------------------- fixtures
qr "INSERT IGNORE INTO users (name,email,password_hash) SELECT CONCAT('vt',n),CONCAT('vt',n,'@verify.test'),'x' FROM (WITH RECURSIVE g(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM g WHERE n<60) SELECT n FROM g) q" >/dev/null
U0=$(qr "SELECT MIN(user_id) FROM users WHERE email LIKE 'vt%@verify.test'")
UA=$U0; UB=$((U0+1)); UC=$((U0+2))
# a show far enough away for the 90% refund band, and a fresh one per test (shows are never reused between tests)
nextshow() { qr "SELECT show_id FROM shows WHERE status='SCHEDULED' AND show_datetime > NOW() + INTERVAL 30 HOUR AND show_id > ${LASTSHOW:-0} ORDER BY show_id LIMIT 1"; }
LASTSHOW=100

sect "1. Seed volume"
ok "756 shows"            "$(eq "$(qr 'SELECT COUNT(*) FROM shows')" 756)"
ok "75,600 show_seats"    "$(eq "$(qr 'SELECT COUNT(*) FROM show_seats')" 75600)"
ok "36 tables (34 from the plan + settings + holidays)" "$(eq "$(qr "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB' AND table_type='BASE TABLE'")" 36)"
ok "event scheduler ON"   "$(eq "$(qr 'SELECT @@event_scheduler')" ON)"
ok "ev_release_expired_locks ENABLED" "$(eq "$(qr "SELECT status FROM information_schema.events WHERE event_schema='$DB' AND event_name='ev_release_expired_locks'")" ENABLED)"

sect "1b. Holiday pricing"
ok "2 holiday dates seeded" "$(eq "$(qr 'SELECT COUNT(*) FROM holidays')" 2)"
ok "shows exist on seeded holiday dates" "$([ "$(qr 'SELECT COUNT(*) FROM shows sh JOIN holidays h ON h.holiday_date=DATE(sh.show_datetime)')" -gt 0 ] && echo 1 || echo 0)"
ok "fn_calculate_price applies the HOLIDAY rule on holiday dates" "$(eq "$(qr "SELECT COUNT(*) FROM shows sh JOIN holidays h ON h.holiday_date=DATE(sh.show_datetime) CROSS JOIN seat_tiers t WHERE fn_calculate_price(sh.show_id,t.tier_id) <> ROUND(sh.base_price*t.price_multiplier*(SELECT pr.multiplier FROM pricing_rules pr WHERE pr.day_type='HOLIDAY' AND pr.time_band=CASE WHEN HOUR(sh.show_datetime)<12 THEN 'MORNING' WHEN HOUR(sh.show_datetime)<17 THEN 'AFTERNOON' WHEN HOUR(sh.show_datetime)<21 THEN 'EVENING' ELSE 'NIGHT' END),2)")" 0)"

sect "2. Privilege boundary (customer)"
for stmt in "SELECT * FROM users" "SELECT * FROM show_seats" "SELECT * FROM payments" "SELECT * FROM bookings" "SELECT * FROM refresh_tokens" \
            "UPDATE show_seats SET status='BOOKED'" "DELETE FROM bookings" "INSERT INTO coupons (code) VALUES ('X')" "DROP TABLE users" \
            "SELECT * FROM v_users_safe" "SELECT * FROM v_audit_log" "SELECT * FROM v_theatre_revenue" "SELECT * FROM v_user_booking_history" \
            "CALL sp_generate_shows(1,1)" "CALL sp_check_integrity()" "CALL sp_cancel_show(1,'x')" "CALL sp_scan_ticket('x')" \
            "CALL sp_release_expired_locks()" "CALL sp_notify_waitlist()" "SELECT fn_calculate_price(1,1)"; do
  out=$(qc "$stmt"); ok "customer denied: $stmt" "$(has "$out" 'denied')"
done
ok "customer can read v_show_availability (definer view, no base grant)" "$(eq "$(qc 'SELECT COUNT(*)>0 FROM v_show_availability')" 1)"
ok "customer role is the default role"  "$(has "$(qc 'SELECT CURRENT_ROLE()')" gms_customer_role)"
ok "non-TLS login is refused"  "$(has "$(mysql -ugms_customer -p${CUSTOMER_PW:-cust_test_pw} $CONN --ssl-mode=DISABLED -e 'select 1' 2>&1)" 'Access denied')"
sect "3. Privilege boundary (admin)"
for stmt in "SELECT * FROM users" "UPDATE payments SET amount=1" "DELETE FROM audit_log" "DELETE FROM movies" "UPDATE bookings SET total_amount=0" "DROP TABLE users"; do
  out=$(qa "$stmt"); ok "admin denied: $stmt" "$(has "$out" 'denied')"
done
ok "admin reads v_theatre_revenue / v_audit_log / v_users_safe" "$([ -z "$(qa 'SELECT 1 FROM v_theatre_revenue LIMIT 1; SELECT 1 FROM v_audit_log LIMIT 1; SELECT 1 FROM v_users_safe LIMIT 1' | grep -i error)" ] && echo 1 || echo 0)"
ok "admin can run sp_check_integrity" "$(eq "$(qa 'CALL sp_check_integrity()' | wc -l)" 0)"
ok "admin inherits the customer role (can read the seat map view)" "$(eq "$(qa 'SELECT COUNT(*)>0 FROM v_seat_map')" 1)"
ok "admin reads show_seats / movies / bookings (Phase 2.3 grants)" "$([ -z "$(qa 'SELECT 1 FROM show_seats LIMIT 1; SELECT 1 FROM movies LIMIT 1; SELECT 1 FROM bookings LIMIT 1' | grep -i error)" ] && echo 1 || echo 0)"
BCHK=$(qr "SELECT COALESCE(MIN(booking_id),0) FROM bookings")
ok "admin can UPDATE bookings.checked_in (column-level grant)" "$(eq "$(qa "UPDATE bookings SET checked_in = checked_in WHERE booking_id = $BCHK" | grep -ci denied)" 0)"

sect "4. Backend SQL contract: every statement in queries.sql PREPAREs under the right account"
python3 - "$CONN" "${CUSTOMER_PW:-cust_test_pw}" "${ADMIN_PW:-adm_test_pw}" > /tmp/contract.out <<'PY'
import re, subprocess, sys
conn = sys.argv[1].split(); cpw, apw = sys.argv[2], sys.argv[3]
txt = open('backend/internal/repository/queries.sql').read()
admin_from = txt.index('Admin pool only')
stmts = []
for m in re.finditer(r'-- name: (\w+) :\w+\n(.*?;)[ \t]*\n', txt, re.S):
    sql = '\n'.join(l for l in m.group(2).split('\n') if not l.strip().startswith('--')).strip()
    stmts.append((m.group(1), sql, m.start() > admin_from))
bad = 0
for name, sql, is_admin in stmts:
    user, pw = ('gms_admin', apw) if is_admin else ('gms_customer', cpw)
    esc = sql.replace("\\", "\\\\").replace("'", "''")
    r = subprocess.run(['mysql', f'-u{user}', f'-p{pw}', *conn, '--ssl-mode=REQUIRED', 'grabmyseat', '-e', f"PREPARE s FROM '{esc}'"],
                       capture_output=True, text=True)
    err = [l for l in r.stderr.split('\n') if 'ERROR' in l]
    print(('FAIL ' if err else 'OK   ') + f'{name} ({user})' + (' -> ' + err[0] if err else ''))
    bad += bool(err)
print(f'TOTAL {len(stmts)} statements, {bad} failed')
PY
cat /tmp/contract.out | grep -v '^OK' ; ok "all queries.sql statements prepare" "$(has "$(tail -1 /tmp/contract.out)" ', 0 failed')"

sect "5. Booking lifecycle (lock -> food -> bad coupon -> coupon -> confirm -> replay -> cancel -> replay)"
S=$(nextshow); LASTSHOW=$S
SEATS=$(qr "SELECT JSON_ARRAYAGG(seat_id) FROM (SELECT seat_id FROM show_seats WHERE show_id=$S ORDER BY seat_id LIMIT 3) x")
out=$(qc "CALL sp_lock_seats($UA,$S,'$SEATS')"); B=$(echo "$out" | head -1 | cut -f1)
ok "lock 3 seats returns booking id + deadline" "$([[ "$B" =~ ^[0-9]+$ ]] && echo 1 || echo 0)"
ok "booking total = sum of frozen seat prices" "$(eq "$(qr "SELECT total_amount=(SELECT SUM(price) FROM show_seats WHERE show_id=$S AND status='LOCKED') FROM bookings WHERE booking_id=$B")" 1)"
ok "same user, same show again -> pending booking error" "$(has "$(qc "CALL sp_lock_seats($UA,$S,'$SEATS')")" 'already have a pending booking')"
ok "other user, same seats -> Seats not available: ids"  "$(has "$(qc "CALL sp_lock_seats($UB,$S,'$SEATS')")" 'Seats not available: ')"
ok "view counts: 3 locked" "$(eq "$(qc "SELECT locked FROM v_show_availability WHERE show_id=$S")" 3)"
ok "food: total re-priced" "$(has "$(qc "CALL sp_add_food_to_booking($UA,$B,1,2)")" '.00')"
ok "food on someone else's booking -> Booking not found" "$(has "$(qc "CALL sp_add_food_to_booking($UB,$B,1,1)")" 'Booking not found')"
ok "11 seats -> more than 10"     "$(has "$(qc "CALL sp_lock_seats($UC,$S,'[1,2,3,4,5,6,7,8,9,10,11]')")" 'more than 10')"
ok "bad coupon keeps seats, no charge" "$(has "$(qc "CALL sp_confirm_booking($UA,$B,'NOPE','MOCK_UPI')")" 'PENDING')"
ok "no payment row after bad coupon"  "$(eq "$(qr "SELECT COUNT(*) FROM payments WHERE booking_id=$B")" 0)"
ok "invalid payment method refused"   "$(has "$(qc "CALL sp_confirm_booking($UA,$B,NULL,'CASH')")" 'Invalid payment method')"
out=$(qc "CALL sp_confirm_booking($UA,$B,'WELCOME100','MOCK_UPI')")
ok "confirm with coupon -> CONFIRMED, discount 100" "$([[ "$out" == *CONFIRMED*100.00* ]] && echo 1 || echo 0)"
ok "seats BOOKED by trigger"  "$(eq "$(qr "SELECT COUNT(*) FROM show_seats WHERE show_id=$S AND status='BOOKED'")" 3)"
ok "confirm replay is idempotent (one payment)" "$(eq "$(qc "CALL sp_confirm_booking($UA,$B,'WELCOME100','MOCK_UPI')" >/dev/null; qr "SELECT COUNT(*) FROM payments WHERE booking_id=$B AND status='SUCCESS'")" 1)"
ok "coupon used_count == redemptions"  "$(eq "$(qr "SELECT used_count FROM coupons WHERE code='WELCOME100'")" "$(qr "SELECT COUNT(*) FROM coupon_redemptions r JOIN coupons c ON c.coupon_id=r.coupon_id WHERE c.code='WELCOME100'")")"
ok "wrong user sees nothing of the booking"  "$(eq "$(qc "CALL sp_booking_detail($B,$UB)" | wc -l)" 0)"
ok "owner sees the booking (12 columns)"     "$(eq "$(qc "CALL sp_booking_detail($B,$UA)" | head -1 | awk -F'\t' '{print NF}')" 12)"
ok "refund preview = 90% of paid"  "$(eq "$(qc "CALL sp_refund_preview($UA,$B)")" "$(qr "SELECT ROUND(SUM(amount)*0.9,2) FROM payments WHERE booking_id=$B")")"
ok "wrong-owner cancel -> Booking not found" "$(has "$(qc "CALL sp_cancel_booking($UB,$B,'x')")" 'Booking not found')"
out=$(qc "CALL sp_cancel_booking($UA,$B,'plans changed')"); ok "cancel -> CANCELLED at 90%" "$(has "$out" 90)"
ok "seats freed by trigger"        "$(eq "$(qr "SELECT COUNT(*) FROM show_seats WHERE show_id=$S AND status='AVAILABLE'")" 100)"
ok "ledger: SUCCESS + REFUNDED rows, nothing updated" "$(eq "$(qr "SELECT GROUP_CONCAT(status ORDER BY payment_id) FROM payments WHERE booking_id=$B")" SUCCESS,REFUNDED)"
ok "audit trail: PENDING->CONFIRMED->CANCELLED"  "$(eq "$(qr "SELECT GROUP_CONCAT(new_status ORDER BY log_id) FROM audit_log WHERE entity='booking' AND entity_id=$B")" CONFIRMED,CANCELLED)"
ok "cancel replay returns the same refund, no 2nd refund row" "$(eq "$(qc "CALL sp_cancel_booking($UA,$B,'again')" >/dev/null; qr "SELECT COUNT(*) FROM payments WHERE booking_id=$B AND status='REFUNDED'")" 1)"

sect "6. Refund bands (hours before show -> percent)"
S=$(nextshow); LASTSHOW=$S
bandshow() { qr "SELECT MIN(show_id) FROM shows WHERE screen_id=$1 AND status='SCHEDULED' AND show_datetime > NOW() + INTERVAL 30 HOUR"; }
i=0
for pair in "48:90" "10:50" "3:25" "1:0"; do
  h=${pair%%:*}; want=${pair##*:}; i=$((i+1))
  S=$(bandshow $((10+i)))
  SE=$(qr "SELECT MIN(seat_id) FROM show_seats WHERE show_id=$S")
  qc "CALL sp_lock_seats($UB,$S,'[$SE]')" >/dev/null; BB=$(qr "SELECT MAX(booking_id) FROM bookings WHERE user_id=$UB")
  qc "CALL sp_confirm_booking($UB,$BB,NULL,'MOCK_CARD')" >/dev/null
  qr "UPDATE shows SET show_datetime = NOW() + INTERVAL $h HOUR + INTERVAL 5 MINUTE WHERE show_id=$S" >/dev/null
  ok "${h}h before the show -> ${want}% refund" "$(eq "$(qc "CALL sp_cancel_booking($UB,$BB,'band test')" | tail -1 | cut -f4)" "$want")"
done
S=$(bandshow 15)
SE=$(qr "SELECT MIN(seat_id) FROM show_seats WHERE show_id=$S")
qc "CALL sp_lock_seats($UB,$S,'[$SE]')" >/dev/null; BB=$(qr "SELECT MAX(booking_id) FROM bookings WHERE user_id=$UB"); qc "CALL sp_confirm_booking($UB,$BB,NULL,'MOCK_CARD')" >/dev/null
qr "UPDATE shows SET show_datetime = NOW() - INTERVAL 10 MINUTE WHERE show_id=$S" >/dev/null
ok "cancel after the show started -> refused" "$(has "$(qc "CALL sp_cancel_booking($UB,$BB,'late')")" 'already started')"

sect "7. Coupons"
S=$(qr "SELECT show_id FROM shows WHERE status='SCHEDULED' AND show_id > $LASTSHOW AND show_datetime > NOW() + INTERVAL 30 HOUR ORDER BY show_id LIMIT 1"); LASTSHOW=$S
SEATS=$(qr "SELECT JSON_ARRAYAGG(seat_id) FROM (SELECT seat_id FROM show_seats WHERE show_id=$S ORDER BY seat_id LIMIT 4) x")
qc "CALL sp_lock_seats($UC,$S,'$SEATS')" >/dev/null; BC=$(qr "SELECT MAX(booking_id) FROM bookings WHERE user_id=$UC")
qr "INSERT IGNORE INTO coupons (code,discount_type,discount_value,min_amount,max_uses,valid_from,valid_to) VALUES ('T_EXPIRED','FLAT',50,0,5,NOW()-INTERVAL 10 DAY,NOW()-INTERVAL 1 DAY),('T_ONCE','FLAT',50,0,1,NOW()-INTERVAL 1 DAY,NOW()+INTERVAL 30 DAY),('T_BIGMIN','FLAT',50,999999,5,NOW()-INTERVAL 1 DAY,NOW()+INTERVAL 30 DAY)" >/dev/null
ok "expired coupon"      "$(has "$(qc "CALL sp_confirm_booking($UC,$BC,'T_EXPIRED','MOCK_UPI')")" COUPON_EXPIRED)"
ok "min amount coupon"   "$(has "$(qc "CALL sp_confirm_booking($UC,$BC,'T_BIGMIN','MOCK_UPI')")" COUPON_MIN_AMOUNT)"
ok "seats still held after 2 bad coupons" "$(eq "$(qr "SELECT COUNT(*) FROM show_seats WHERE show_id=$S AND status='LOCKED'")" 4)"
ok "single-use coupon works once"  "$(has "$(qc "CALL sp_confirm_booking($UC,$BC,'T_ONCE','MOCK_UPI')")" CONFIRMED)"
S2=$(qr "SELECT show_id FROM shows WHERE status='SCHEDULED' AND show_id > $LASTSHOW AND show_datetime > NOW() + INTERVAL 30 HOUR ORDER BY show_id LIMIT 1"); LASTSHOW=$S2
qc "CALL sp_lock_seats($UA,$S2,'[$(qr "SELECT MIN(seat_id) FROM show_seats WHERE show_id=$S2")]')" >/dev/null; BA=$(qr "SELECT MAX(booking_id) FROM bookings WHERE user_id=$UA")
ok "second user: exhausted coupon" "$(has "$(qc "CALL sp_confirm_booking($UA,$BA,'T_ONCE','MOCK_UPI')")" COUPON_EXHAUSTED)"
ok "CHECK(used_count<=max_uses) is the hard backstop" "$(has "$(qr "UPDATE coupons SET used_count=max_uses+1 WHERE code='T_ONCE'")" 'ck_coupon_uses')"
qc "CALL sp_release_my_lock($UA,$BA)" >/dev/null

sect "8. Triggers and constraints hold even for a direct (root) client"
ok "payments UPDATE blocked"   "$(has "$(qr "UPDATE payments SET amount=1")" 'append-only')"
ok "payments DELETE blocked"   "$(has "$(qr "DELETE FROM payments")" 'append-only')"
ok "audit_log UPDATE blocked"  "$(has "$(qr "UPDATE audit_log SET new_status='X'")" 'append-only')"
ok "audit_log DELETE blocked"  "$(has "$(qr "DELETE FROM audit_log")" 'append-only')"
ok "cancellations DELETE blocked" "$(has "$(qr "DELETE FROM cancellations")" 'append-only')"
SEATROW=$(qr "SELECT show_seat_id FROM show_seats WHERE show_id=$S2 AND status='AVAILABLE' LIMIT 1")
ok "AVAILABLE -> BOOKED directly is illegal" "$(has "$(qr "UPDATE show_seats SET status='BOOKED' WHERE show_seat_id=$SEATROW")" 'Illegal seat transition')"
ok "LOCKED without an owner is illegal"       "$(has "$(qr "UPDATE show_seats SET status='LOCKED' WHERE show_seat_id=$SEATROW")" 'Illegal seat transition')"
ok "seat price is frozen"                     "$(has "$(qr "UPDATE show_seats SET price=1 WHERE show_seat_id=$SEATROW")" frozen)"
HELD=$(qr "SELECT bs.show_seat_id FROM booking_seats bs JOIN bookings b ON b.booking_id=bs.booking_id AND b.status='CONFIRMED' LIMIT 1")
ok "freeing a seat held by a CONFIRMED booking is illegal" "$(has "$(qr "UPDATE show_seats SET status='AVAILABLE' WHERE show_seat_id=$HELD")" 'only freed by cancelling')"
ok "11th seat on one booking blocked by trigger" "$(has "$(qr "INSERT INTO booking_seats (booking_id,show_seat_id,price_paid) SELECT $BC, show_seat_id, 1 FROM show_seats WHERE show_id=$S2 LIMIT 11")" 'more than 10')"
ok "overlapping show on the same screen blocked" "$(has "$(qr "INSERT INTO shows (movie_id,screen_id,show_datetime,duration_min,base_price) SELECT movie_id,screen_id,show_datetime + INTERVAL 30 MINUTE,100,100 FROM shows WHERE show_id=$S2")" 'overlaps')"
ok "review without a confirmed booking blocked"  "$(has "$(qr "INSERT INTO reviews (user_id,movie_id,rating) VALUES ($UB,(SELECT MAX(movie_id) FROM movies),5)")" 'requires a confirmed booking')"
MV0=$(qr "SELECT s.movie_id FROM bookings b JOIN shows s ON s.show_id=b.show_id WHERE b.user_id=$UC AND b.status='CONFIRMED' LIMIT 1")
ok "rating 11 rejected by CHECK"                 "$(has "$(qr "INSERT INTO reviews (user_id,movie_id,rating) VALUES ($UC,$MV0,11)")" 'ck_review_rating')"
ok "negative price rejected by CHECK"            "$(has "$(qr "UPDATE shows SET base_price=-5 WHERE show_id=$S2")" 'ck_show_price')"
ok "duplicate email rejected (1062)"             "$(has "$(qc "CALL sp_register_user('x','vt1@verify.test','h',NULL)")" 'Duplicate entry')"
ok "registration can only create CUSTOMER"       "$(eq "$(qc "CALL sp_register_user('New','newbie@verify.test','h',NULL)" >/dev/null; qr "SELECT role FROM users WHERE email='newbie@verify.test'")" CUSTOMER)"
ok "user_id of a deleted-and-anonymised account can't log in" "$(eq "$(qc "CALL sp_delete_account($(qr "SELECT user_id FROM users WHERE email='newbie@verify.test'"))" >/dev/null; qc "CALL sp_get_user_for_login('newbie@verify.test')" | wc -l)" 0)"
ok "admin accounts cannot self-delete"           "$(has "$(qc "CALL sp_delete_account($(qr "SELECT user_id FROM users WHERE role='ADMIN' LIMIT 1"))")" 'cannot be self-deleted')"

sect "9. Refresh-token rotation and reuse detection"
H1=$(printf 'a%.0s' $(seq 64)); H2=$(printf 'b%.0s' $(seq 64)); H3=$(printf 'c%.0s' $(seq 64)); FAM=$(printf 'f%.0s' $(seq 32))
qc "CALL sp_store_refresh_token($UA,'$H1',NOW()+INTERVAL 7 DAY,'$FAM')" >/dev/null
F1=$(qc "CALL sp_get_refresh_token('$H1')" | cut -f3)
ok "login stores a token with a family" "$([ ${#F1} -eq 32 ] && echo 1 || echo 0)"
qc "CALL sp_revoke_refresh_token('$H1')" >/dev/null; qc "CALL sp_store_refresh_token($UA,'$H2',NOW()+INTERVAL 7 DAY,'$FAM')" >/dev/null
ok "rotated token inherits the family"   "$(eq "$(qc "CALL sp_get_refresh_token('$H2')" | cut -f3)" "$F1")"
ok "replayed (used) token reads as used" "$([ "$(qc "CALL sp_get_refresh_token('$H1')" | cut -f4)" != "NULL" ] && echo 1 || echo 0)"
ok "NULL family rejected by the procedure (1048)" "$(has "$(qc "CALL sp_store_refresh_token($UA,'$H3',NOW()+INTERVAL 7 DAY,NULL)")" 'may not be NULL')"
qc "CALL sp_revoke_refresh_token_family('$F1')" >/dev/null
ok "family revocation kills the live token too" "$([ "$(qc "CALL sp_get_refresh_token('$H2')" | cut -f4)" != "NULL" ] && echo 1 || echo 0)"

sect "10. Idempotency procedures"
K=$(cat /proc/sys/kernel/random/uuid)
qc "CALL sp_idem_claim($UA,'lock','$K','h1')" >/dev/null
ok "duplicate claim -> 1062" "$(has "$(qc "CALL sp_idem_claim($UA,'lock','$K','h1')")" 'Duplicate entry')"
qc "CALL sp_idem_complete(200,'{\"ok\":true}',$UA,'lock','$K')" >/dev/null
ok "stored response replays"  "$(has "$(qc "CALL sp_idem_get($UA,'lock','$K')")" '200')"
qc "CALL sp_idem_release($UA,'lock','$K')" >/dev/null
ok "release frees the key"    "$(eq "$(qc "CALL sp_idem_get($UA,'lock','$K')" | wc -l)" 0)"

sect "11. Waitlist, notifications, reviews, admin procedures"
S3=$(qr "SELECT show_id FROM shows WHERE status='SCHEDULED' AND show_id > $LASTSHOW AND show_datetime > NOW() + INTERVAL 30 HOUR ORDER BY show_id LIMIT 1"); LASTSHOW=$S3
TIER=$(qr "SELECT tier_id FROM seat_tiers WHERE name='Platinum'")
ok "waitlist refused while seats exist" "$(has "$(qc "CALL sp_join_waitlist($UB,$S3,$TIER,2)")" 'still available')"
qr "UPDATE show_seats ss JOIN seats s ON s.seat_id=ss.seat_id SET ss.status='LOCKED', ss.locked_by=$UC, ss.locked_until=NOW()+INTERVAL 20 MINUTE WHERE ss.show_id=$S3 AND s.tier_id=$TIER" >/dev/null
qc "CALL sp_join_waitlist($UB,$S3,$TIER,2)" >/dev/null
ok "waitlist joins when the tier is sold out" "$(eq "$(qr "SELECT COUNT(*) FROM waitlist WHERE user_id=$UB AND show_id=$S3")" 1)"
qr "UPDATE show_seats ss JOIN seats s ON s.seat_id=ss.seat_id SET ss.status='AVAILABLE', ss.locked_by=NULL, ss.locked_until=NULL WHERE ss.show_id=$S3 AND s.tier_id=$TIER" >/dev/null
qr "CALL sp_notify_waitlist()" >/dev/null
ok "seats freed -> waitlist user notified"   "$(eq "$(qr "SELECT COUNT(*) FROM notifications WHERE user_id=$UB AND type='WAITLIST'")" 1)"
ok "waitlist entry marked NOTIFIED"          "$(eq "$(qr "SELECT status FROM waitlist WHERE user_id=$UB AND show_id=$S3")" NOTIFIED)"
NID=$(qr "SELECT MAX(notification_id) FROM notifications WHERE user_id=$UB")
qc "CALL sp_mark_notification_read($UA,$NID)" >/dev/null; ok "another user cannot mark my notification read" "$(eq "$(qr "SELECT is_read FROM notifications WHERE notification_id=$NID")" 0)"
qc "CALL sp_mark_notification_read($UB,$NID)" >/dev/null; ok "owner can" "$(eq "$(qr "SELECT is_read FROM notifications WHERE notification_id=$NID")" 1)"
MV=$(qr "SELECT s.movie_id FROM bookings b JOIN shows s ON s.show_id=b.show_id WHERE b.user_id=$UC AND b.status='CONFIRMED' LIMIT 1")
qc "CALL sp_add_review($UC,$MV,9,'great')" >/dev/null
ok "review allowed after a confirmed booking" "$(eq "$(qr "SELECT COUNT(*) FROM reviews WHERE user_id=$UC AND movie_id=$MV")" 1)"
ok "second review for the same movie -> duplicate" "$(has "$(qc "CALL sp_add_review($UC,$MV,8,'again')")" 'Duplicate entry')"
ok "v_reviews_public never exposes email"    "$(eq "$(qr "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema='$DB' AND table_name='v_reviews_public' AND column_name IN ('email','password_hash','user_id')")" 0)"
ok "sp_daily_revenue_report returns one row per theatre" "$(eq "$(qa "CALL sp_daily_revenue_report(CURDATE() + INTERVAL 2 DAY)" | wc -l)" 12)"
ok "v_theatre_revenue is net of refunds"     "$(eq "$(qr "SELECT ROUND(SUM(revenue),2) FROM v_theatre_revenue")" "$(qr "SELECT ROUND(SUM(CASE status WHEN 'SUCCESS' THEN amount WHEN 'REFUNDED' THEN -amount ELSE 0 END),2) FROM payments")")"
scan() { mysql -ugms_admin -p${ADMIN_PW:-adm_test_pw} $CONN --ssl-mode=REQUIRED $DB -vvv -e "CALL sp_scan_ticket('$1')" 2>&1 | sed -n 's/.*OK, \([0-9]*\) rows\? affected.*/\1/p'; }
TCF=$(qr "SELECT b.ticket_code FROM bookings b JOIN shows s ON s.show_id=b.show_id WHERE b.status='CONFIRMED' AND s.show_datetime > NOW() + INTERVAL 1 DAY LIMIT 1")
TCN=$(qr "SELECT b.ticket_code FROM bookings b JOIN shows s ON s.show_id=b.show_id WHERE b.status='CONFIRMED' AND b.checked_in=0 AND NOW() BETWEEN s.show_datetime - INTERVAL 2 HOUR AND s.end_datetime LIMIT 1")
ok "scan: ticket for a show days away is refused (0 rows)"  "$(eq "$(scan "$TCF")" 0)"
ok "scan: ticket for a running show is admitted (1 row)"    "$(eq "$(scan "$TCN")" 1)"
ok "scan: the same ticket twice is refused (0 rows)"        "$(eq "$(scan "$TCN")" 0)"
ok "scan: unknown ticket is refused (0 rows)"               "$(eq "$(scan nope)" 0)"
# cancel a whole show: refunds 100%, expires pending, notifies
S4=$(qr "SELECT show_id FROM shows WHERE status='SCHEDULED' AND show_id > $LASTSHOW AND show_datetime > NOW() + INTERVAL 30 HOUR ORDER BY show_id LIMIT 1"); LASTSHOW=$S4
qc "CALL sp_lock_seats($UA,$S4,'[$(qr "SELECT MIN(seat_id) FROM show_seats WHERE show_id=$S4")]')" >/dev/null; B4=$(qr "SELECT MAX(booking_id) FROM bookings WHERE user_id=$UA"); qc "CALL sp_confirm_booking($UA,$B4,NULL,'MOCK_WALLET')" >/dev/null
qc "CALL sp_lock_seats($UB,$S4,'[$(qr "SELECT MIN(seat_id)+1 FROM show_seats WHERE show_id=$S4")]')" >/dev/null
ok "customer cannot cancel a show"           "$(has "$(qc "CALL sp_cancel_show($S4,'x')")" denied)"
ok "admin cancels a show -> 2 bookings affected" "$(has "$(qa "CALL sp_cancel_show($S4,'projector broke')")" 2)"
ok "show-cancel refunds 100%"                "$(eq "$(qr "SELECT refund_percent FROM cancellations WHERE booking_id=$B4")" 100)"
ok "show is CANCELLED and all seats free"    "$(eq "$(qr "SELECT status FROM shows WHERE show_id=$S4")$(qr "SELECT COUNT(*) FROM show_seats WHERE show_id=$S4 AND status<>'AVAILABLE'")" CANCELLED0)"
ok "cancelled show disappears from the customer view" "$(eq "$(qc "SELECT COUNT(*) FROM v_show_availability WHERE show_id=$S4")" 0)"
ok "cannot lock seats on a cancelled show"   "$(has "$(qc "CALL sp_lock_seats($UC,$S4,'[1]')")" 'not on sale')"
ok "sp_generate_shows rejects bad days"      "$(has "$(qa "CALL sp_generate_shows(1,0)")" 'between 1 and 14')"
qa "CALL sp_generate_shows(1,7)" >/dev/null
ok "sp_generate_shows is re-runnable (2nd run adds 0 shows)" "$(eq "$(qa "CALL sp_generate_shows(1,7)" | wc -l)" 0)"

sect "12. Concurrency: 5 rounds x (20 on one seat + 24 opposite-order overlaps + 10 double-clicks), fresh show each round"
cat > /tmp/vt_lock.sh <<'EOF'
#!/bin/bash
out=$(mysql -ugms_customer -p"$CPW" $CONNS --ssl-mode=REQUIRED grabmyseat -N -B -e "CALL sp_lock_seats($1,$2,'$3')" 2>&1 | grep -v 'Using a password' | head -1)
case "$out" in ERROR*) echo "FAIL ${out#*: }";; *) echo WIN;; esac
EOF
chmod +x /tmp/vt_lock.sh; export CPW="${CUSTOMER_PW:-cust_test_pw}" CONNS="$CONN"
TOTAL_WIN_BAD=0; DEADLOCKS=0
for round in 1 2 3 4 5; do
  SR=$(qr "SELECT show_id FROM shows WHERE status='SCHEDULED' AND show_id > $LASTSHOW AND show_datetime > NOW() + INTERVAL 30 HOUR ORDER BY show_id LIMIT 1"); LASTSHOW=$SR
  read A B C D <<< "$(qr "SELECT GROUP_CONCAT(seat_id ORDER BY seat_id SEPARATOR ' ') FROM (SELECT seat_id FROM show_seats WHERE show_id=$SR ORDER BY seat_id LIMIT 4) x")"
  E=$(qr "SELECT seat_id FROM show_seats WHERE show_id=$SR ORDER BY seat_id LIMIT 1 OFFSET 7")
  F=$(qr "SELECT seat_id FROM show_seats WHERE show_id=$SR ORDER BY seat_id LIMIT 1 OFFSET 9")
  # T1: 20 distinct users, one seat (offset 9)   T2: 24 distinct users, [A,B,C] vs [C,B,D]   T3: ONE user x10 on one seat (offset 7)
  r1=$(seq $((U0+10)) $((U0+29)) | xargs -P 20 -I{} /tmp/vt_lock.sh {} $SR "[$F]" | sort | uniq -c)
  r2=$(for i in $(seq 0 23); do u=$((U0+30+i%24)); [ $((i%2)) -eq 0 ] && echo "$u [$A,$B,$C]" || echo "$u [$C,$B,$D]"; done | xargs -P 24 -L1 bash -c '/tmp/vt_lock.sh $0 '"$SR"' "$1"' | sort | uniq -c)
  r3=$(seq 1 10 | xargs -P 10 -I{} /tmp/vt_lock.sh $((U0+54)) $SR "[$E]" | sort | uniq -c)
  w1=$(echo "$r1" | awk '$2=="WIN"{print $1}'); w3=$(echo "$r3" | awk '$2=="WIN"{print $1}')
  [ "${w1:-0}" = 1 ] && [ "${w3:-0}" = 1 ] || TOTAL_WIN_BAD=$((TOTAL_WIN_BAD+1))
  dl=$(echo "$r1$r2$r3" | grep -c -i deadlock); DEADLOCKS=$((DEADLOCKS+dl))
  held=$(qr "SELECT COUNT(*) FROM (SELECT bs.show_seat_id FROM booking_seats bs JOIN bookings b ON b.booking_id=bs.booking_id AND b.status='PENDING' WHERE b.show_id=$SR GROUP BY bs.show_seat_id HAVING COUNT(*)>1) d")
  [ "$held" = 0 ] || TOTAL_WIN_BAD=$((TOTAL_WIN_BAD+1))
done
ok "every round: exactly ONE winner for the single seat and for the double-click" "$(eq $TOTAL_WIN_BAD 0)"
ok "ZERO deadlocks across 5 rounds x 54 sessions" "$(eq $DEADLOCKS 0)"
ok "no seat held by two pending bookings"          "$(eq "$(qr "SELECT COUNT(*) FROM (SELECT bs.show_seat_id FROM booking_seats bs JOIN bookings b ON b.booking_id=bs.booking_id AND b.status='PENDING' GROUP BY bs.show_seat_id HAVING COUNT(*)>1) d")" 0)"

sect "13. Sweep and integrity"
qr "UPDATE show_seats SET locked_until = NOW() - INTERVAL 2 MINUTE WHERE status='LOCKED' AND show_id IN (SELECT show_id FROM shows WHERE show_id>100)" >/dev/null
ok "lapsed locks already read as free BEFORE the sweep" "$(eq "$(qc "SELECT COUNT(*) FROM v_seat_status WHERE effective_status='LOCKED'")" 0)"
qr "CALL sp_release_expired_locks()" >/dev/null
ok "sweep leaves no LOCKED seat behind"   "$(eq "$(qr "SELECT COUNT(*) FROM show_seats WHERE status='LOCKED'")" 0)"
ok "sweep leaves no PENDING booking behind" "$(eq "$(qr "SELECT COUNT(*) FROM bookings WHERE status='PENDING'")" 0)"
ok "sweep is idempotent"                    "$(eq "$(qr "CALL sp_release_expired_locks(); CALL sp_release_expired_locks()" | wc -l)" 0)"
ok "sp_check_integrity is clean after everything above" "$(eq "$(qa 'CALL sp_check_integrity()' | wc -l)" 0)"
qr "UPDATE screens SET total_seats=99 WHERE screen_id=1" >/dev/null
ok "sp_check_integrity DETECTS a planted inconsistency" "$(has "$(qa 'CALL sp_check_integrity()')" SCREEN_SEAT_COUNT_DRIFT)"
qr "UPDATE screens SET total_seats=100 WHERE screen_id=1" >/dev/null

sect "14. Migrations are re-runnable (idempotent) and data survives"
BEFORE=$(qr "SELECT (SELECT COUNT(*) FROM shows)+(SELECT COUNT(*) FROM show_seats)+(SELECT COUNT(*) FROM bookings)+(SELECT COUNT(*) FROM payments)")
errs=0; for f in db/migrations/0001_schema.sql db/migrations/0002_views.sql db/migrations/0003_procedures.sql db/migrations/0004_triggers.sql; do
  o=$(mysql -ugms_migrator -p"${MIGRATOR_PW:-mig_test_pw}" $CONN < $f 2>&1 | grep -v 'Using a password'); [ -z "$o" ] || { errs=$((errs+1)); echo "    $f: $o" | head -3; }
done
ok "all four migrations re-apply with no error" "$(eq $errs 0)"
ok "no data lost by the re-run"                 "$(eq "$(qr "SELECT (SELECT COUNT(*) FROM shows)+(SELECT COUNT(*) FROM show_seats)+(SELECT COUNT(*) FROM bookings)+(SELECT COUNT(*) FROM payments)")" "$BEFORE")"
# MySQL discards a routine's grants when the routine is dropped, and has no CREATE OR REPLACE PROCEDURE:
# re-running 0003 therefore REVOKES every EXECUTE grant. The contract is "always run security.sql after migrations".
ok "GOTCHA part 1: re-running 0003 deleted every routine grant from mysql.procs_priv" "$(eq "$(qr "SELECT COUNT(*) FROM mysql.procs_priv WHERE Db='$DB' AND User IN ('gms_customer_role','gms_admin_role')")" 0)"
qr "FLUSH PRIVILEGES" >/dev/null     # the server keeps honouring the stale in-memory copy until it reloads; a restart reloads
ok "GOTCHA part 2: after the ACL reload (= a server restart) the customer is denied every procedure" "$(has "$(qc "CALL sp_user_notifications($UA)")" 'denied')"
ok "views are unaffected by the re-run (view grants survive)" "$(eq "$(qc 'SELECT COUNT(*)>0 FROM v_show_availability')" 1)"
export GMS_CUSTOMER_PASSWORD="${CUSTOMER_PW:-cust_test_pw}" GMS_ADMIN_PASSWORD="${ADMIN_PW:-adm_test_pw}"
envsubst < db/security.sql | sed "s/'172\.%'/'${GMS_APP_HOST:-172.%}'/g" | mysql -uroot ${ROOT_PW:+-p$ROOT_PW} $CONN 2>&1 | grep -v 'Using a password' | head -3
ok "security.sql restores every routine grant (31 customer + 5 staff-only = 36 rows in procs_priv)" "$(eq "$(qr "SELECT COUNT(*) FROM mysql.procs_priv WHERE Db='$DB' AND User IN ('gms_customer_role','gms_admin_role')")" 36)"
ok "customer can call procedures again after security.sql" "$(eq "$(qc "CALL sp_user_notifications($UA)" | grep -c denied)" 0)"
ok "customer is STILL denied the staff procedures after the restore" "$(has "$(qc "CALL sp_check_integrity()")" 'denied')"

printf '\n==== %d passed, %d failed ====\n' $PASS $FAIL
[ $FAIL -eq 0 ]
