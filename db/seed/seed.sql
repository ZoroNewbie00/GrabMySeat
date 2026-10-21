-- db/seed/seed.sql | run as gms_migrator AFTER migrations. Re-runnable (INSERT IGNORE + sp_generate_shows skips existing slots).
-- DEMO DATA ONLY. The demo password below is public: never load this file into a real environment.
-- Movie rows carry no posters/ratings (the TMDB import fills those). City/theatre names are fictional.
USE grabmyseat;
-- Idempotent DROP/CREATE ... IF [NOT] EXISTS emit informational Notes (1305/1360) on a first apply; suppress NOTES only (never warnings/errors).
SET @gms_old_notes = @@sql_notes, sql_notes = 0;

INSERT IGNORE INTO seat_tiers (name, price_multiplier) VALUES ('Silver', 1.00), ('Gold', 1.25), ('Platinum', 1.60);

INSERT IGNORE INTO pricing_rules (day_type, time_band, multiplier) VALUES
 ('WEEKDAY','MORNING',1.00), ('WEEKDAY','AFTERNOON',1.00), ('WEEKDAY','EVENING',1.15), ('WEEKDAY','NIGHT',1.15),
 ('WEEKEND','MORNING',1.20), ('WEEKEND','AFTERNOON',1.25), ('WEEKEND','EVENING',1.35), ('WEEKEND','NIGHT',1.35),
 ('HOLIDAY','MORNING',1.30), ('HOLIDAY','AFTERNOON',1.35), ('HOLIDAY','EVENING',1.40), ('HOLIDAY','NIGHT',1.40);

-- Holiday calendar: two dates inside the 7-day show window generated below, so fn_calculate_price
-- selects the HOLIDAY rows during a demo. INSERT IGNORE on uq_holiday_date keeps re-runs idempotent.
INSERT IGNORE INTO holidays (holiday_date, name) VALUES
 (CURDATE() + INTERVAL 2 DAY, 'Demo Holiday (day 2)'),
 (CURDATE() + INTERVAL 5 DAY, 'Demo Holiday (day 5)');

-- 24 h or more before the show: 90 %; 6 h: 50 %; 2 h: 25 %; closer than that: nothing.
INSERT IGNORE INTO refund_policies (min_hours_before_show, refund_percent) VALUES (24, 90), (6, 50), (2, 25), (0, 0);

INSERT IGNORE INTO cities (name, state) VALUES ('Mumbai','Maharashtra'), ('Pune','Maharashtra'), ('Bengaluru','Karnataka'), ('Delhi','Delhi');

-- 12 realistic brand theatres (3 per city: PVR, INOX, Cinepolis) x 3 screens x 100 seats
INSERT IGNORE INTO theatres (city_id, name, address)
SELECT c.city_id, t.name, t.address
FROM cities c
JOIN (
  -- Bengaluru
  SELECT 'Bengaluru' AS city, 'PVR Forum IMAX, Koramangala' AS name, 'Hosur Road, Koramangala, Bengaluru' AS address UNION ALL
  SELECT 'Bengaluru', 'INOX Megaplex, Phoenix Marketcity Whitefield', 'Whitefield Main Road, Bengaluru' UNION ALL
  SELECT 'Bengaluru', 'Cinepolis Cinemas, Orion Mall Rajajinagar', 'Dr Rajkumar Rd, Rajajinagar, Bengaluru' UNION ALL
  -- Mumbai
  SELECT 'Mumbai', 'PVR ICON, Phoenix Palladium Lower Parel', 'Senapati Bapat Marg, Lower Parel, Mumbai' UNION ALL
  SELECT 'Mumbai', 'INOX Insignia, Atria Mall Worli', 'Dr Annie Besant Rd, Worli, Mumbai' UNION ALL
  SELECT 'Mumbai', 'Cinepolis VIP, Viviana Mall Thane', 'Eastern Express Hwy, Thane West, Mumbai' UNION ALL
  -- Delhi
  SELECT 'Delhi', 'PVR Director''s Cut, Ambience Mall Vasant Kunj', 'Nelson Mandela Marg, Vasant Kunj, New Delhi' UNION ALL
  SELECT 'Delhi', 'INOX, Nehru Place', 'Eros Corporate Tower, Nehru Place, New Delhi' UNION ALL
  SELECT 'Delhi', 'Cinepolis, DLF Avenue Saket', 'Press Enclave Marg, Saket, New Delhi' UNION ALL
  -- Pune
  SELECT 'Pune', 'PVR IMAX, Phoenix Marketcity Viman Nagar', 'Viman Nagar, Pune' UNION ALL
  SELECT 'Pune', 'Cinepolis, Westend Mall Aundh', 'Near Parihar Chowk, Aundh, Pune' UNION ALL
  SELECT 'Pune', 'INOX, Amanora Mall Hadapsar', 'Amanora Park Town, Hadapsar, Pune'
) t ON c.name = t.city;

INSERT IGNORE INTO screens (theatre_id, name, total_seats)
SELECT t.theatre_id, CONCAT('Screen ', k.n), 100 FROM theatres t JOIN (SELECT 1 AS n UNION ALL SELECT 2 UNION ALL SELECT 3) k;

INSERT IGNORE INTO seats (screen_id, row_label, seat_number, tier_id)
WITH RECURSIVE num(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM num WHERE n < 10)
SELECT sc.screen_id, CHAR(64 + r.n), s.n,
       (SELECT tier_id FROM seat_tiers WHERE name = CASE WHEN r.n <= 4 THEN 'Silver' WHEN r.n <= 8 THEN 'Gold' ELSE 'Platinum' END)
  FROM screens sc JOIN num r JOIN num s;

INSERT IGNORE INTO genres (name) VALUES ('Action'),('Drama'),('Sci-Fi'),('Comedy'),('Thriller'),('Animation'),('Biography'),('Crime');
INSERT IGNORE INTO languages (name) VALUES ('English'),('Hindi'),('Telugu'),('Kannada'),('Korean');

INSERT IGNORE INTO movies (title, overview, runtime, release_date, certificate) VALUES
 ('Inception',                          'A thief who steals secrets from dreams is offered a chance at redemption.',  148, '2010-07-16', 'UA'),
 ('Interstellar',                       'Explorers travel through a wormhole in search of a new home for humanity.',  169, '2014-11-07', 'UA'),
 ('The Dark Knight',                    'Batman faces the Joker, an agent of chaos, in Gotham City.',                 152, '2008-07-18', 'UA'),
 ('Oppenheimer',                        'The story of the physicist who led the Manhattan Project.',                  180, '2023-07-21', 'A'),
 ('Dangal',                             'A former wrestler trains his daughters to become world-class champions.',    161, '2016-12-23', 'U'),
 ('3 Idiots',                           'Three engineering students navigate friendship, pressure and ambition.',     170, '2009-12-25', 'U'),
 ('RRR',                                'Two revolutionaries form an unlikely friendship in pre-independence India.', 187, '2022-03-25', 'UA'),
 ('Jawan',                              'A man sets out to right wrongs with a team of women.',                       169, '2023-09-07', 'UA'),
 ('Parasite',                           'A poor family schemes its way into a wealthy household.',                    132, '2019-05-30', 'A'),
 ('KGF: Chapter 2',                     'Rocky consolidates his power over the Kolar Gold Fields.',                   168, '2022-04-14', 'UA'),
 ('Spider-Man: Across the Spider-Verse','Miles Morales is catapulted across the multiverse.',                         140, '2023-06-02', 'U'),
 ('Barbie',                             'Barbie leaves Barbieland and discovers the real world.',                     114, '2023-07-21', 'UA');

INSERT IGNORE INTO movie_genres (movie_id, genre_id)
SELECT m.movie_id, g.genre_id FROM (
  SELECT 'Inception' t,'Sci-Fi' g UNION ALL SELECT 'Inception','Action' UNION ALL SELECT 'Interstellar','Sci-Fi' UNION ALL SELECT 'Interstellar','Drama'
  UNION ALL SELECT 'The Dark Knight','Action' UNION ALL SELECT 'The Dark Knight','Crime' UNION ALL SELECT 'Oppenheimer','Biography' UNION ALL SELECT 'Oppenheimer','Drama'
  UNION ALL SELECT 'Dangal','Biography' UNION ALL SELECT 'Dangal','Drama' UNION ALL SELECT '3 Idiots','Comedy' UNION ALL SELECT '3 Idiots','Drama'
  UNION ALL SELECT 'RRR','Action' UNION ALL SELECT 'Jawan','Action' UNION ALL SELECT 'Jawan','Thriller' UNION ALL SELECT 'Parasite','Thriller' UNION ALL SELECT 'Parasite','Drama'
  UNION ALL SELECT 'KGF: Chapter 2','Action' UNION ALL SELECT 'Spider-Man: Across the Spider-Verse','Animation' UNION ALL SELECT 'Barbie','Comedy') x
JOIN movies m ON m.title = x.t JOIN genres g ON g.name = x.g;

INSERT IGNORE INTO movie_languages (movie_id, language_id)
SELECT m.movie_id, l.language_id FROM (
  SELECT 'Inception' t,'English' l UNION ALL SELECT 'Interstellar','English' UNION ALL SELECT 'The Dark Knight','English' UNION ALL SELECT 'Oppenheimer','English'
  UNION ALL SELECT 'Dangal','Hindi' UNION ALL SELECT '3 Idiots','Hindi' UNION ALL SELECT 'RRR','Telugu' UNION ALL SELECT 'RRR','Hindi' UNION ALL SELECT 'Jawan','Hindi'
  UNION ALL SELECT 'Parasite','Korean' UNION ALL SELECT 'KGF: Chapter 2','Kannada' UNION ALL SELECT 'KGF: Chapter 2','Hindi'
  UNION ALL SELECT 'Spider-Man: Across the Spider-Verse','English' UNION ALL SELECT 'Barbie','English') x
JOIN movies m ON m.title = x.t JOIN languages l ON l.name = x.l;

INSERT IGNORE INTO food_items (name, category, price, is_veg) VALUES
 ('Popcorn Combo (Large + 2 Cola)','COMBO',449,1), ('Nachos with Cheese','SNACK',229,1), ('Veg Burger','SNACK',189,1),
 ('Chicken Wrap','SNACK',259,0), ('Cola (500 ml)','BEVERAGE',129,1), ('Cold Coffee','BEVERAGE',169,1);

INSERT IGNORE INTO coupons (code, discount_type, discount_value, min_amount, max_uses, valid_from, valid_to) VALUES
 ('WELCOME100','FLAT',100,300,100, NOW() - INTERVAL 1 DAY, NOW() + INTERVAL 365 DAY),
 ('SAVE15','PERCENT',15,500,50,  NOW() - INTERVAL 1 DAY, NOW() + INTERVAL 365 DAY);

-- Demo accounts. All share the password  Passw0rd!demo  (bcrypt cost 10).
INSERT IGNORE INTO users (name, email, password_hash, role) VALUES
 ('Demo Admin',      'admin@grabmyseat.test', '$2b$10$G3oIgw98YTz4eq.CsvZX8.3UCmCA/1ofWIjQysh00dID1JsOuFsTO', 'ADMIN'),
 ('Demo Customer 1', 'demo1@grabmyseat.test', '$2b$10$G3oIgw98YTz4eq.CsvZX8.3UCmCA/1ofWIjQysh00dID1JsOuFsTO', 'CUSTOMER'),
 ('Demo Customer 2', 'demo2@grabmyseat.test', '$2b$10$G3oIgw98YTz4eq.CsvZX8.3UCmCA/1ofWIjQysh00dID1JsOuFsTO', 'CUSTOMER'),
 ('Demo Customer 3', 'demo3@grabmyseat.test', '$2b$10$G3oIgw98YTz4eq.CsvZX8.3UCmCA/1ofWIjQysh00dID1JsOuFsTO', 'CUSTOMER');

-- 12 movies x 3 screens x 3 slots x 7 days = 756 shows = 75,600 show_seats rows
DELIMITER $$
DROP PROCEDURE IF EXISTS tmp_seed_shows$$
CREATE PROCEDURE tmp_seed_shows()
BEGIN
  DECLARE v_done TINYINT DEFAULT 0;  DECLARE v_id INT UNSIGNED;
  DECLARE cur CURSOR FOR SELECT movie_id FROM movies WHERE is_active = 1 ORDER BY movie_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  OPEN cur;
  l: LOOP FETCH cur INTO v_id; IF v_done = 1 THEN LEAVE l; END IF; CALL sp_generate_shows(v_id, 7); END LOOP;
  CLOSE cur;
END$$
DELIMITER ;
CALL tmp_seed_shows();
DROP PROCEDURE tmp_seed_shows;
SET sql_notes = @gms_old_notes;
