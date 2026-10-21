USE grabmyseat;

-- 1. Remove duplicate movies (movie_id > 12) if they exist
DELETE FROM movie_genres WHERE movie_id > 12;
DELETE FROM movie_languages WHERE movie_id > 12;
DELETE FROM movie_cast WHERE movie_id > 12;
DELETE FROM reviews WHERE movie_id > 12;
DELETE FROM movies WHERE movie_id > 12;

-- 2. Update all 12 movies with real IMDb & TMDB posters, backdrops, ratings, overviews, certificates, runtimes
UPDATE movies SET
  tmdb_id = 27205,
  rating = 8.8,
  runtime = 148,
  certificate = 'UA',
  poster_path = '/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg',
  backdrop_path = '/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg',
  overview = 'Dom Cobb is a skilled thief, the absolute best in the dangerous art of extraction, stealing valuable secrets from deep within the subconscious during the dream state. Offered a chance at redemption, Cobb must accomplish the impossible: Inception, planting an idea into a target\'s subconscious.'
WHERE title = 'Inception';

UPDATE movies SET
  tmdb_id = 157336,
  rating = 8.7,
  runtime = 169,
  certificate = 'UA',
  poster_path = '/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
  backdrop_path = '/xJHokMbljvjADYdit5fK5VQsXEG.jpg',
  overview = 'When Earth becomes uninhabitable in the future, a farmer and ex-NASA pilot, Joseph Cooper, is tasked to pilot a spacecraft, along with a team of researchers, to find a new planet for humans through a newly discovered wormhole near Saturn.'
WHERE title = 'Interstellar';

UPDATE movies SET
  tmdb_id = 155,
  rating = 9.0,
  runtime = 152,
  certificate = 'UA',
  poster_path = '/qJ2tW6WMUDux911r6m7haRef0WH.jpg',
  backdrop_path = '/dqK9Hag1054tghRQSqLSfrkvQnA.jpg',
  overview = 'When the menace known as the Joker wreaks havoc and chaos on the people of Gotham, Batman must accept one of the greatest psychological and physical tests of his ability to fight injustice with the help of Lieutenant Jim Gordon and DA Harvey Dent.'
WHERE title = 'The Dark Knight';

UPDATE movies SET
  tmdb_id = 872585,
  rating = 8.9,
  runtime = 180,
  certificate = 'A',
  poster_path = '/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',
  backdrop_path = '/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg',
  overview = 'The story of American theoretical physicist J. Robert Oppenheimer, the director of the Manhattan Project\'s Los Alamos Laboratory during World War II, and his role in the development of the atomic bomb.'
WHERE title = 'Oppenheimer';

UPDATE movies SET
  tmdb_id = 360814,
  rating = 8.3,
  runtime = 161,
  certificate = 'U',
  poster_path = 'https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg',
  backdrop_path = 'https://image.tmdb.org/t/p/w1280/l0fNAHLOFReQJsxCOmGWvJDnimn.jpg',
  overview = 'Former wrestler Mahavir Singh Phogat and his two wrestler daughters struggle towards glory at the Commonwealth Games in the face of societal oppression and bureaucratic indifference, proving that daughters are no less than sons.'
WHERE title = 'Dangal';

UPDATE movies SET
  tmdb_id = 20453,
  rating = 8.4,
  runtime = 170,
  certificate = 'U',
  poster_path = '/66A9MqXOyVFCssoloscw79z8Tew.jpg',
  backdrop_path = '/u7kuUaySqXBVAtqEl9vkTkAzHV9.jpg',
  overview = 'Two friends are searching for their long lost companion Rancho. They revisit their college days at Imperial College of Engineering and recall the memories of their friend who inspired them to think differently, challenge the status quo, and follow their true passions.'
WHERE title = '3 Idiots';

UPDATE movies SET
  tmdb_id = 579974,
  rating = 7.8,
  runtime = 187,
  certificate = 'UA',
  poster_path = '/ndRs5lADYm0PeVjuOxaMcInY0o2.jpg',
  backdrop_path = '/zXuGXX6IjWRVjHQqMaxaobqzD8O.jpg',
  overview = 'A fearless revolutionary and an officer in the British force, who once shared a deep bond of brotherhood, join forces and chart out an inspiring path of freedom against the despotic British Raj in 1920s India.'
WHERE title = 'RRR';

UPDATE movies SET
  tmdb_id = 872906,
  rating = 7.0,
  runtime = 169,
  certificate = 'UA',
  poster_path = '/jFt1gS4BGHlK8xt76Y81Alp4dbt.jpg',
  backdrop_path = '/5LtSjMNw6j3LkG29Oa4O0iY5U8.jpg',
  overview = 'A prison warden recruits inmates to commit outrageous acts of vigilante justice to expose corporate malpractice and political corruption, leading to a high-octane confrontation with a ruthless arms dealer while unraveling his past.'
WHERE title = 'Jawan';

UPDATE movies SET
  tmdb_id = 496243,
  rating = 8.5,
  runtime = 132,
  certificate = 'A',
  poster_path = '/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg',
  backdrop_path = '/hiKmpZMGZsrkA3cdce8a7Dpos1j.jpg',
  overview = 'All unemployed, Ki-taek\'s family takes peculiar interest in the wealthy and glamorous Parks for their livelihood until they get entangled in an unexpected incident that spirals into a darkly comic and tragic class war.'
WHERE title = 'Parasite';

UPDATE movies SET
  tmdb_id = 587412,
  rating = 8.2,
  runtime = 168,
  certificate = 'UA',
  poster_path = '/khNVygolU0TxLIDWff5tQlAhZ23.jpg',
  backdrop_path = '/nsV5Mfi9FAV4w8eDsdr7uqVswOk.jpg',
  overview = 'In the blood-soaked Kolar Gold Fields, Rocky\'s name strikes fear into his foes. While his allies look up to him, the government sees him as a danger to law and order. Rocky must battle threats from all sides for unchallenged supremacy.'
WHERE title = 'KGF: Chapter 2';

UPDATE movies SET
  tmdb_id = 569094,
  rating = 8.6,
  runtime = 140,
  certificate = 'U',
  poster_path = '/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg',
  backdrop_path = '/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg',
  overview = 'Miles Morales catapults across the Multiverse, where he encounters a team of Spider-People charged with protecting its very existence. When the heroes clash on how to handle a new threat, Miles must redefine what it means to be a hero.'
WHERE title = 'Spider-Man: Across the Spider-Verse';

UPDATE movies SET
  tmdb_id = 346698,
  rating = 7.0,
  runtime = 114,
  certificate = 'UA',
  poster_path = '/iuFNMS8U5cb6xfzi51Dbkovj7vM.jpg',
  backdrop_path = '/ctMserH8g2SeOAnCw5gFjdQF8mo.jpg',
  overview = 'To live in Barbieland is to be a perfect being in a perfect place. Unless you have a full-on existential crisis. Or you\'re a Ken. Barbie and Ken set off on a journey of self-discovery to the real world.'
WHERE title = 'Barbie';

-- 3. Populate cast & crew
INSERT IGNORE INTO cast_crew (name) VALUES
  ('Leonardo DiCaprio'), ('Joseph Gordon-Levitt'), ('Elliot Page'), ('Tom Hardy'), ('Christopher Nolan'),
  ('Matthew McConaughey'), ('Anne Hathaway'), ('Jessica Chastain'), ('Michael Caine'),
  ('Christian Bale'), ('Heath Ledger'), ('Aaron Eckhart'), ('Gary Oldman'),
  ('Cillian Murphy'), ('Emily Blunt'), ('Matt Damon'), ('Robert Downey Jr.'),
  ('Aamir Khan'), ('R. Madhavan'), ('Sharman Joshi'), ('Kareena Kapoor'), ('Boman Irani'), ('Rajkumar Hirani'),
  ('Fatima Sana Shaikh'), ('Sanya Malhotra'), ('Nitesh Tiwari'),
  ('N.T. Rama Rao Jr.'), ('Ram Charan'), ('Alia Bhatt'), ('S.S. Rajamouli'),
  ('Shah Rukh Khan'), ('Nayanthara'), ('Vijay Sethupathi'), ('Deepika Padukone'), ('Atlee'),
  ('Song Kang-ho'), ('Lee Sun-kyun'), ('Cho Yeo-jeong'), ('Bong Joon Ho'),
  ('Yash'), ('Sanjay Dutt'), ('Raveena Tandon'), ('Prashanth Neel'),
  ('Shameik Moore'), ('Hailee Steinfeld'), ('Oscar Isaac'), ('Daniel Kaluuya'),
  ('Margot Robbie'), ('Ryan Gosling'), ('America Ferrera'), ('Greta Gerwig');

-- Helper to link cast member to movie
INSERT IGNORE INTO movie_cast (movie_id, person_id, role, billing_order)
SELECT m.movie_id, p.person_id, x.role, x.b_order
FROM (
  SELECT 'Inception' t, 'Leonardo DiCaprio' p, 'ACTOR' role, 1 b_order UNION ALL
  SELECT 'Inception', 'Joseph Gordon-Levitt', 'ACTOR', 2 UNION ALL
  SELECT 'Inception', 'Elliot Page', 'ACTOR', 3 UNION ALL
  SELECT 'Inception', 'Tom Hardy', 'ACTOR', 4 UNION ALL
  SELECT 'Inception', 'Christopher Nolan', 'DIRECTOR', 0 UNION ALL

  SELECT 'Interstellar', 'Matthew McConaughey', 'ACTOR', 1 UNION ALL
  SELECT 'Interstellar', 'Anne Hathaway', 'ACTOR', 2 UNION ALL
  SELECT 'Interstellar', 'Jessica Chastain', 'ACTOR', 3 UNION ALL
  SELECT 'Interstellar', 'Michael Caine', 'ACTOR', 4 UNION ALL
  SELECT 'Interstellar', 'Christopher Nolan', 'DIRECTOR', 0 UNION ALL

  SELECT 'The Dark Knight', 'Christian Bale', 'ACTOR', 1 UNION ALL
  SELECT 'The Dark Knight', 'Heath Ledger', 'ACTOR', 2 UNION ALL
  SELECT 'The Dark Knight', 'Aaron Eckhart', 'ACTOR', 3 UNION ALL
  SELECT 'The Dark Knight', 'Gary Oldman', 'ACTOR', 4 UNION ALL
  SELECT 'The Dark Knight', 'Christopher Nolan', 'DIRECTOR', 0 UNION ALL

  SELECT 'Oppenheimer', 'Cillian Murphy', 'ACTOR', 1 UNION ALL
  SELECT 'Oppenheimer', 'Emily Blunt', 'ACTOR', 2 UNION ALL
  SELECT 'Oppenheimer', 'Matt Damon', 'ACTOR', 3 UNION ALL
  SELECT 'Oppenheimer', 'Robert Downey Jr.', 'ACTOR', 4 UNION ALL
  SELECT 'Oppenheimer', 'Christopher Nolan', 'DIRECTOR', 0 UNION ALL

  SELECT '3 Idiots', 'Aamir Khan', 'ACTOR', 1 UNION ALL
  SELECT '3 Idiots', 'R. Madhavan', 'ACTOR', 2 UNION ALL
  SELECT '3 Idiots', 'Sharman Joshi', 'ACTOR', 3 UNION ALL
  SELECT '3 Idiots', 'Kareena Kapoor', 'ACTOR', 4 UNION ALL
  SELECT '3 Idiots', 'Boman Irani', 'ACTOR', 5 UNION ALL
  SELECT '3 Idiots', 'Rajkumar Hirani', 'DIRECTOR', 0 UNION ALL

  SELECT 'Dangal', 'Aamir Khan', 'ACTOR', 1 UNION ALL
  SELECT 'Dangal', 'Fatima Sana Shaikh', 'ACTOR', 2 UNION ALL
  SELECT 'Dangal', 'Sanya Malhotra', 'ACTOR', 3 UNION ALL
  SELECT 'Dangal', 'Nitesh Tiwari', 'DIRECTOR', 0 UNION ALL

  SELECT 'RRR', 'N.T. Rama Rao Jr.', 'ACTOR', 1 UNION ALL
  SELECT 'RRR', 'Ram Charan', 'ACTOR', 2 UNION ALL
  SELECT 'RRR', 'Alia Bhatt', 'ACTOR', 3 UNION ALL
  SELECT 'RRR', 'S.S. Rajamouli', 'DIRECTOR', 0 UNION ALL

  SELECT 'Jawan', 'Shah Rukh Khan', 'ACTOR', 1 UNION ALL
  SELECT 'Jawan', 'Nayanthara', 'ACTOR', 2 UNION ALL
  SELECT 'Jawan', 'Vijay Sethupathi', 'ACTOR', 3 UNION ALL
  SELECT 'Jawan', 'Deepika Padukone', 'ACTOR', 4 UNION ALL
  SELECT 'Jawan', 'Atlee', 'DIRECTOR', 0 UNION ALL

  SELECT 'Parasite', 'Song Kang-ho', 'ACTOR', 1 UNION ALL
  SELECT 'Parasite', 'Lee Sun-kyun', 'ACTOR', 2 UNION ALL
  SELECT 'Parasite', 'Cho Yeo-jeong', 'ACTOR', 3 UNION ALL
  SELECT 'Parasite', 'Bong Joon Ho', 'DIRECTOR', 0 UNION ALL

  SELECT 'KGF: Chapter 2', 'Yash', 'ACTOR', 1 UNION ALL
  SELECT 'KGF: Chapter 2', 'Sanjay Dutt', 'ACTOR', 2 UNION ALL
  SELECT 'KGF: Chapter 2', 'Raveena Tandon', 'ACTOR', 3 UNION ALL
  SELECT 'KGF: Chapter 2', 'Prashanth Neel', 'DIRECTOR', 0 UNION ALL

  SELECT 'Spider-Man: Across the Spider-Verse', 'Shameik Moore', 'ACTOR', 1 UNION ALL
  SELECT 'Spider-Man: Across the Spider-Verse', 'Hailee Steinfeld', 'ACTOR', 2 UNION ALL
  SELECT 'Spider-Man: Across the Spider-Verse', 'Oscar Isaac', 'ACTOR', 3 UNION ALL
  SELECT 'Spider-Man: Across the Spider-Verse', 'Daniel Kaluuya', 'ACTOR', 4 UNION ALL

  SELECT 'Barbie', 'Margot Robbie', 'ACTOR', 1 UNION ALL
  SELECT 'Barbie', 'Ryan Gosling', 'ACTOR', 2 UNION ALL
  SELECT 'Barbie', 'America Ferrera', 'ACTOR', 3 UNION ALL
  SELECT 'Barbie', 'Greta Gerwig', 'DIRECTOR', 0
) x
JOIN movies m ON m.title = x.t
JOIN cast_crew p ON p.name = x.p;
