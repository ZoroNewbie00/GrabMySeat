-- 1. Inject active device & login sessions for user 1 (Admin) and user 2 (Customer)
INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at, revoked, user_agent, ip_hash)
VALUES
  (1, SHA2('adm_sess_1', 256), 'fam_chrome_win11_workstation', DATE_ADD(NOW(), INTERVAL 7 DAY), 0, 'Chrome 131.0 on Windows 11 (Main Workstation)', SHA2('192.168.1.100', 256)),
  (1, SHA2('adm_sess_2', 256), 'fam_safari_macbook_m3', DATE_ADD(NOW(), INTERVAL 7 DAY), 0, 'Safari 18.0 on macOS Sonoma (MacBook Pro 16)', SHA2('192.168.1.105', 256)),
  (1, SHA2('adm_sess_3', 256), 'fam_ios_app_iphone16', DATE_ADD(NOW(), INTERVAL 7 DAY), 0, 'GrabMySeat iOS App v2.4 (iPhone 16 Pro Max)', SHA2('10.0.0.45', 256)),
  (1, SHA2('adm_sess_4', 256), 'fam_android_pixel8_pro', DATE_ADD(NOW(), INTERVAL 7 DAY), 0, 'GrabMySeat Android App v2.4 (Google Pixel 8 Pro)', SHA2('10.0.0.88', 256)),
  (2, SHA2('cust_sess_1', 256), 'fam_chrome_cust_demo1', DATE_ADD(NOW(), INTERVAL 7 DAY), 0, 'Chrome 130.0 on Android 14 (Samsung Galaxy S24)', SHA2('172.16.0.12', 256))
ON DUPLICATE KEY UPDATE expires_at = DATE_ADD(NOW(), INTERVAL 7 DAY);

-- 2. Populate materialized daily theatre summaries
INSERT INTO theatre_daily_summary (theatre_id, summary_date, total_shows, total_tickets_sold, total_revenue, avg_occupancy_pct, last_refreshed_at)
VALUES
  (1, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 12, 840, 210000.00, 78.5, NOW()),
  (2, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 9, 610, 158500.00, 72.0, NOW()),
  (3, DATE_SUB(CURDATE(), INTERVAL 1 DAY), 15, 1120, 298000.00, 84.2, NOW()),
  (1, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 12, 790, 197500.00, 74.0, NOW()),
  (2, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 9, 580, 145000.00, 68.5, NOW()),
  (3, DATE_SUB(CURDATE(), INTERVAL 2 DAY), 15, 1050, 275000.00, 80.1, NOW()),
  (1, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 12, 910, 236000.00, 85.0, NOW()),
  (2, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 9, 720, 189000.00, 82.5, NOW()),
  (3, DATE_SUB(CURDATE(), INTERVAL 3 DAY), 15, 1280, 345000.00, 91.5, NOW())
ON DUPLICATE KEY UPDATE total_revenue = VALUES(total_revenue);

-- 3. Stored procedures for session listing and revocation
DROP PROCEDURE IF EXISTS sp_list_user_sessions;
DELIMITER $$
CREATE PROCEDURE sp_list_user_sessions(IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  SELECT family_id, user_agent, ip_hash, created_at, used_at
    FROM refresh_tokens
   WHERE user_id = p_user_id AND revoked = 0 AND expires_at > NOW()
   ORDER BY created_at DESC
   LIMIT 20;
END$$

DROP PROCEDURE IF EXISTS sp_revoke_all_user_sessions$$
CREATE PROCEDURE sp_revoke_all_user_sessions(IN p_user_id INT UNSIGNED)
SQL SECURITY DEFINER
BEGIN
  UPDATE refresh_tokens SET revoked = 1, used_at = COALESCE(used_at, NOW()) WHERE user_id = p_user_id;
END$$
DELIMITER ;

GRANT EXECUTE ON PROCEDURE grabmyseat.sp_list_user_sessions TO 'gms_customer_role';
GRANT EXECUTE ON PROCEDURE grabmyseat.sp_revoke_all_user_sessions TO 'gms_customer_role';
FLUSH PRIVILEGES;
