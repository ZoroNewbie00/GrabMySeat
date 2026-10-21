-- db/seed/real_theatres.sql
-- Idempotently updates theatres in existing databases to realistic PVR, INOX, and Cinepolis multiplexes
USE grabmyseat;

-- Mumbai
UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'PVR ICON, Phoenix Palladium Lower Parel', t.address = 'Senapati Bapat Marg, Lower Parel, Mumbai'
WHERE c.name = 'Mumbai' AND (t.name LIKE 'Galaxy Multiplex%' OR t.name LIKE '%PVR%');

UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'INOX Insignia, Atria Mall Worli', t.address = 'Dr Annie Besant Rd, Worli, Mumbai'
WHERE c.name = 'Mumbai' AND (t.name LIKE 'Starlight Cinemas%' OR t.name LIKE '%INOX%');

UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'Cinepolis VIP, Viviana Mall Thane', t.address = 'Eastern Express Hwy, Thane West, Mumbai'
WHERE c.name = 'Mumbai' AND (t.name LIKE 'Grand Screens%' OR t.name LIKE '%Cinepolis%');

-- Bengaluru
UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'PVR Forum IMAX, Koramangala', t.address = 'Hosur Road, Koramangala, Bengaluru'
WHERE c.name = 'Bengaluru' AND (t.name LIKE 'Galaxy Multiplex%' OR t.name LIKE '%PVR%');

UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'INOX Megaplex, Phoenix Marketcity Whitefield', t.address = 'Whitefield Main Road, Bengaluru'
WHERE c.name = 'Bengaluru' AND (t.name LIKE 'Starlight Cinemas%' OR t.name LIKE '%INOX%');

UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'Cinepolis Cinemas, Orion Mall Rajajinagar', t.address = 'Dr Rajkumar Rd, Rajajinagar, Bengaluru'
WHERE c.name = 'Bengaluru' AND (t.name LIKE 'Grand Screens%' OR t.name LIKE '%Cinepolis%');

-- Delhi
UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'PVR Director\'s Cut, Ambience Mall Vasant Kunj', t.address = 'Nelson Mandela Marg, Vasant Kunj, New Delhi'
WHERE c.name = 'Delhi' AND (t.name LIKE 'Galaxy Multiplex%' OR t.name LIKE '%PVR%');

UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'INOX, Nehru Place', t.address = 'Eros Corporate Tower, Nehru Place, New Delhi'
WHERE c.name = 'Delhi' AND (t.name LIKE 'Starlight Cinemas%' OR t.name LIKE '%INOX%');

UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'Cinepolis, DLF Avenue Saket', t.address = 'Press Enclave Marg, Saket, New Delhi'
WHERE c.name = 'Delhi' AND (t.name LIKE 'Grand Screens%' OR t.name LIKE '%Cinepolis%');

-- Pune
UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'PVR IMAX, Phoenix Marketcity Viman Nagar', t.address = 'Viman Nagar, Pune'
WHERE c.name = 'Pune' AND (t.name LIKE 'Galaxy Multiplex%' OR t.name LIKE '%PVR%');

UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'Cinepolis, Westend Mall Aundh', t.address = 'Near Parihar Chowk, Aundh, Pune'
WHERE c.name = 'Pune' AND (t.name LIKE 'Starlight Cinemas%' OR t.name LIKE '%Cinepolis%');

UPDATE theatres t JOIN cities c ON t.city_id = c.city_id
SET t.name = 'INOX, Amanora Mall Hadapsar', t.address = 'Amanora Park Town, Hadapsar, Pune'
WHERE c.name = 'Pune' AND (t.name LIKE 'Grand Screens%' OR t.name LIKE '%INOX%');
