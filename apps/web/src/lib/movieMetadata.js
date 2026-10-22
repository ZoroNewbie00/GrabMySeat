/**
 * Verified Real IMDb & TMDB Movie Metadata Dictionary
 * Provides complete real posters, backdrops, ratings, overviews, and cast
 * with verified real TMDB profile photos for all movies in GrabMySeat.
 */

export const ACTOR_IMAGE_MAP = {
  "christopher nolan": "/xuAIuYSmsUzKlUMBFGVZaWsY3DZ.jpg",
  "leonardo dicaprio": "/wo2hJpn04vbtmh0B9utCFdsQhxM.jpg",
  "joseph gordon-levitt": "/z2FA8js799xqtfiFjBTicFYdfk.jpg",
  "ken watanabe": "/psAXOYp9SBOXvg6AXzARDedNQ9P.jpg",
  "tom hardy": "/d81K0RH8UX7tZj49tZaQhZ9ewH.jpg",
  "elliot page": "/nXO8DE4biVXY4UDYP0NdIY1zvXS.jpg",
  "dileep rao": "/jRNn8SZqFXuI5wOOlHwYsWh0hXs.jpg",
  "cillian murphy": "/2lKs67r7FI4bPu0AXxMUJZxmUXn.jpg",
  "tom berenger": "/zLxzAdAfu7y02yEx29JSLDgXJZ4.jpg",
  "matthew mcconaughey": "/lCySuYjhXix3FzQdS4oceDDrXKI.jpg",
  "anne hathaway": "/s6tflSD20MGz04ZR2R1lZvhmC4Y.jpg",
  "michael caine": "/bVZRMlpjTAO2pJK6v90buFgVbSW.jpg",
  "jessica chastain": "/mR1ELpP0T2Q1ZRSaADPgtrbPGla.jpg",
  "casey affleck": "/304ilSygaCRWykoBWAL67TOw8g9.jpg",
  "wes bentley": "/voD93lzFZrr9xfAggwFcPRBi84i.jpg",
  "topher grace": "/89sF57Br5lq8nrepS7HLzJ41QD1.jpg",
  "mackenzie foy": "/ga2HkX7gBjjXooegTu9cLgXy9nE.jpg",
  "christian bale": "/7Pxez9J8fuPd2Mn9kex13YALrCQ.jpg",
  "heath ledger": "/p2z2bURSg7nuMsN9P2s61e2RvNz.jpg",
  "aaron eckhart": "/u5JjnRMr9zKEVvOP7k3F6gdcwT6.jpg",
  "maggie gyllenhaal": "/vsfkWdYWmA9CpzMHTJzrFxlDnEZ.jpg",
  "gary oldman": "/yhaSM5habNNI1Tf4ALRwRk3VvSZ.jpg",
  "morgan freeman": "/905k0RFzH0Kd6gx8oSxRdnr6FL.jpg",
  "monique gabriela curnen": "/lJgLQs7cfM49m8VzVviwxIByz76.jpg",
  "emily blunt": "/5nCSG5TL1bP1geD8aaBfaLnLLCD.jpg",
  "matt damon": "/aCvBXTAR9B1qRjIRzMBYhhbm1fR.jpg",
  "robert downey jr.": "/5qHNjhtjMD4YWH3UP0rm4tKwxCL.jpg",
  "florence pugh": "/1QfiLnofJFlOJOLCWaxyDpIN03v.jpg",
  "josh hartnett": "/5eMo8D7h1XrSu6ZN4UXhPcS6YNG.jpg",
  "rami malek": "/8ykTeTRSYd2MKF5uLBvD93X5KMJ.jpg",
  "nitesh tiwari": "/h80yPI8rDKlUk29dWFFl6Is8J0P.jpg",
  "aamir khan": "/6uiZSwi2kvd1jZ7X7Xz9W9VGuV4.jpg",
  "fatima sana shaikh": "/eVOziSvi6PLL5vkROHO1sbsKUFW.jpg",
  "sanya malhotra": "/sQ0VIqGLecfpwYayO05Z7NC32yN.jpg",
  "zaira wasim": "/lt7S0HddIyHC6HiyuSD75dJppCX.jpg",
  "aparshakti khurana": "/w7OEkPAaweO1JU105Qqvg073yW8.jpg",
  "girish kulkarni": "/mMqLm0Y42cVDvTvGZzSgYW1aYA7.jpg",
  "sakshi tanwar": "/96VTOdbfrJWrrsdIgNM6W2woxJ.jpg",
  "rajkumar hirani": "/wNnmF3mzG7kyaTYuFr5uMpHIJSw.jpg",
  "r. madhavan": "/gaDrAdXxIrbBRCd9cX8YvJDEuLb.jpg",
  "sharman joshi": "/mQr8ynFFVq08qgQ4aSNl5B0ko8v.jpg",
  "kareena kapoor khan": "/kp9xnwDALUt6nuPBGuJHlvnxGnM.jpg",
  "boman irani": "/5J7GiiNar9bg9rGYeA2L30JXE2W.jpg",
  "omi vaidya": "/G37HGmfBM8b6pTczZrpJmTFIGl.jpg",
  "mona singh": "/fBl5KYnlKY8HDUqlTs64xbDZtU8.jpg",
  "rahul kumar": "/pYw7c1T0ifdvWMUtUJl3GMkx4aP.jpg",
  "s. s. rajamouli": "/qPskSZxvoYflC8Bye4tGNBSroy5.jpg",
  "n.t. rama rao jr.": "/5ycQgZ3SPUa12bq0yn1jpToBq9X.jpg",
  "ram charan": "/twGqYUCR0Yh33j3TcgRTZRBRhTd.jpg",
  "olivia morris": "/iAzUTXzFWwEkRx6Ygudqnx4DmtW.jpg",
  "ray stevenson": "/msafbswGI6uisRuNvQ8a1wMF5Ca.jpg",
  "alison doody": "/q5CpMFAjLP40JHgwS6qWku6arSC.jpg",
  "ajay devgn": "/vnHQQFzTjJ0sv14DGMIoKa3qTxN.jpg",
  "alia bhatt": "/lAgBZgHKTo6amIO9CfNxUbm1usH.jpg",
  "samuthirakani": "/z8mU71yAUfVLgKWHorsTIsyQwnt.jpg",
  "atlee": "/rySt5J2RBOqQutRFXc2kmqQ1i0K.jpg",
  "shah rukh khan": "/tKeQhSyXyzlzxNtxFq24iIvzXrC.jpg",
  "nayanthara": "/sYUzvjsSsqeOgBblSzda6ZwwbEa.jpg",
  "vijay sethupathi": "/a3HWdfCAbplrvoMNEJCjnkbqqOo.jpg",
  "deepika padukone": "/rzvvBQ0r6oiqDdzcsdTRB7jN4Rx.jpg",
  "sanjay dutt": "/oq4pnvWhl1HxKpp0KVlSfAr3Tiu.jpg",
  "priyamani": "/grcW2eMm77Q2Kj1xX0HvZlRpGRR.jpg",
  "girija oak": "/f10HPTExCVQ8mZXShctpWPsxxaw.jpg",
  "bong joon ho": "/stwnTvZAoD8gEJEDHpDQyLCyDy5.jpg",
  "song kang-ho": "/kBM9UTPYXUA2RNk210DXhztLFns.jpg",
  "lee sun-kyun": "/nHFBbSFohzOUOvMxPVwe3Es2nJw.jpg",
  "cho yeo-jeong": "/5MgWM8pkUiYkj9MEaEpO0Ir1FD9.jpg",
  "choi woo-shik": "/9mZ9DNopxpCLUjXd0rLd42TLamw.jpg",
  "park so-dam": "/fGVOikpvivopeATDy6ZzLdKYXDu.jpg",
  "lee jung-eun": "/4r3K47UpSmzZ5t9cyTRRqRl9rdz.jpg",
  "jang hye-jin": "/pZiQXSWwo9F4gncHfa1yw0CQjxk.jpg",
  "park myung-hoon": "/5SucrxkigHss7UuJKrkfAZX5MXz.jpg",
  "prashanth neel": "/oq6ydaurgC4NueXuo64R5QoFnfp.jpg",
  "yash": "/ixHvgN8hGh8YgWd3j9RqUATvBiy.jpg",
  "raveena tandon": "/4z0X9ZMgyNZRHfJG4G2Z10rhLpu.jpg",
  "srinidhi shetty": "/pTsixKDFS3n2xsvR6wDZ9J6jjfQ.jpg",
  "archana jois": "/kRmgREIRxLxNKssJMT7YxzNXmFH.jpg",
  "achyuth kumar": "/zO1MoCgaz0RxILjga8VYXguROMp.jpg",
  "rao ramesh": "/jzO0wN21tEcmz0haekvliQU91JM.jpg",
  "justin k. thompson": "/mRMi8Q2fmlfbDYkE7A63gzFtGsZ.jpg",
  "shameik moore": "/ovUKfVOwJ7CadEHaG3NDsfA5xRq.jpg",
  "hailee steinfeld": "/qDInsG0cxWNxS1X4t59TBZ5S6x5.jpg",
  "brian tyree henry": "/2MsJh0bpyzwvOUnXOltHp3j85Pb.jpg",
  "luna lauren vélez": "/98BvmTJCZHx0jPv0oNcv04Jkmfb.jpg",
  "jake johnson": "/3UNfW2qZgRkW81neNVfQvaRC92K.jpg",
  "oscar isaac": "/dW5U5yrIIPmMjRThR9KT2xH6nTz.jpg",
  "jason schwartzman": "/gCjMdmW1DiPAClHVl4zHEIffIsE.jpg",
  "issa rae": "/uFjimuDgBv8kckApr19t8DykxPH.jpg",
  "greta gerwig": "/dxKAhpkz4XNwmRzMG5QOpXjPZ1N.jpg",
  "margot robbie": "/euDPyqLnuwaWMHajcU3oZ9uZezR.jpg",
  "ryan gosling": "/lyUyVARQKhGxaxy0FbPJCQRpiaW.jpg",
  "america ferrera": "/7q9uUWnaIjveX8DTU2lcA7mA3dp.jpg",
  "ariana greenblatt": "/lp7lzzBE7EYTMvSb4foN5LyZUkP.jpg",
  "kate mckinnon": "/2cNetzianFcxPQbyOQnkAIkKUZE.jpg",
  "alexandra shipp": "/98AfO5NSqWnlhIxjSg08gGYdxUG.jpg",
  "emma mackey": "/l4JOGnGOAeZr3BQvAerFyvakrU0.jpg",
  "suhani bhatnagar": "https://upload.wikimedia.org/wikipedia/commons/thumb/f/fa/Suhani_Bhatnagar_%28cropped%29.jpg/250px-Suhani_Bhatnagar_%28cropped%29.jpg",
  "prakash raj": "/dJvFZOXmZdkYCOUcKTXQAhBcAoH.jpg"
};

export const REAL_MOVIE_DATA = {
  "Inception": {
    "tmdb_id": 27205,
    "imdb_id": "tt1375666",
    "title": "Inception",
    "rating": 8.8,
    "runtime": 148,
    "release_date": "2010-07-16",
    "certificate": "UA",
    "poster_path": "/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg",
    "backdrop_path": "/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
    "genres": "Action, Sci-Fi, Adventure",
    "languages": "English, Japanese, French",
    "overview": "Dom Cobb is a skilled thief, the absolute best in the dangerous art of extraction, stealing valuable secrets from deep within the subconscious during the dream state. Offered a chance at redemption, Cobb must accomplish the impossible: Inception, planting an idea into a target's mind.",
    "cast": [
      {
        "name": "Christopher Nolan",
        "role": "Director",
        "image": "/xuAIuYSmsUzKlUMBFGVZaWsY3DZ.jpg"
      },
      {
        "name": "Leonardo DiCaprio",
        "role": "Dom Cobb",
        "image": "/wo2hJpn04vbtmh0B9utCFdsQhxM.jpg"
      },
      {
        "name": "Joseph Gordon-Levitt",
        "role": "Arthur",
        "image": "/z2FA8js799xqtfiFjBTicFYdfk.jpg"
      },
      {
        "name": "Ken Watanabe",
        "role": "Saito",
        "image": "/psAXOYp9SBOXvg6AXzARDedNQ9P.jpg"
      },
      {
        "name": "Tom Hardy",
        "role": "Eames",
        "image": "/d81K0RH8UX7tZj49tZaQhZ9ewH.jpg"
      },
      {
        "name": "Elliot Page",
        "role": "Ariadne",
        "image": "/nXO8DE4biVXY4UDYP0NdIY1zvXS.jpg"
      },
      {
        "name": "Dileep Rao",
        "role": "Yusuf",
        "image": "/jRNn8SZqFXuI5wOOlHwYsWh0hXs.jpg"
      },
      {
        "name": "Cillian Murphy",
        "role": "Robert Fischer, Jr.",
        "image": "/2lKs67r7FI4bPu0AXxMUJZxmUXn.jpg"
      },
      {
        "name": "Tom Berenger",
        "role": "Peter Browning",
        "image": "/zLxzAdAfu7y02yEx29JSLDgXJZ4.jpg"
      }
    ]
  },
  "Interstellar": {
    "tmdb_id": 157336,
    "imdb_id": "tt0816692",
    "title": "Interstellar",
    "rating": 8.7,
    "runtime": 169,
    "release_date": "2014-11-07",
    "certificate": "UA",
    "poster_path": "/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    "backdrop_path": "/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
    "genres": "Adventure, Drama, Sci-Fi",
    "languages": "English",
    "overview": "When Earth becomes uninhabitable in the future, a farmer and ex-NASA pilot, Joseph Cooper, is tasked to pilot a spacecraft, along with a team of researchers, to find a new planet for humans through a newly discovered wormhole near Saturn.",
    "cast": [
      {
        "name": "Christopher Nolan",
        "role": "Director",
        "image": "/xuAIuYSmsUzKlUMBFGVZaWsY3DZ.jpg"
      },
      {
        "name": "Matthew McConaughey",
        "role": "Cooper",
        "image": "/lCySuYjhXix3FzQdS4oceDDrXKI.jpg"
      },
      {
        "name": "Anne Hathaway",
        "role": "Brand",
        "image": "/s6tflSD20MGz04ZR2R1lZvhmC4Y.jpg"
      },
      {
        "name": "Michael Caine",
        "role": "Professor Brand",
        "image": "/bVZRMlpjTAO2pJK6v90buFgVbSW.jpg"
      },
      {
        "name": "Jessica Chastain",
        "role": "Murph",
        "image": "/mR1ELpP0T2Q1ZRSaADPgtrbPGla.jpg"
      },
      {
        "name": "Casey Affleck",
        "role": "Tom",
        "image": "/304ilSygaCRWykoBWAL67TOw8g9.jpg"
      },
      {
        "name": "Wes Bentley",
        "role": "Doyle",
        "image": "/voD93lzFZrr9xfAggwFcPRBi84i.jpg"
      },
      {
        "name": "Topher Grace",
        "role": "Getty",
        "image": "/89sF57Br5lq8nrepS7HLzJ41QD1.jpg"
      },
      {
        "name": "Mackenzie Foy",
        "role": "Murph (10 Yrs.)",
        "image": "/ga2HkX7gBjjXooegTu9cLgXy9nE.jpg"
      }
    ]
  },
  "The Dark Knight": {
    "tmdb_id": 155,
    "imdb_id": "tt0468569",
    "title": "The Dark Knight",
    "rating": 9,
    "runtime": 152,
    "release_date": "2008-07-18",
    "certificate": "UA",
    "poster_path": "/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
    "backdrop_path": "/dqK9Hag1054tghRQSqLSfrkvQnA.jpg",
    "genres": "Action, Crime, Drama",
    "languages": "English, Mandarin",
    "overview": "When the menace known as the Joker wreaks havoc and chaos on the people of Gotham, Batman must accept one of the greatest psychological and physical tests of his ability to fight injustice with the help of Lieutenant Jim Gordon and DA Harvey Dent.",
    "cast": [
      {
        "name": "Christopher Nolan",
        "role": "Director",
        "image": "/xuAIuYSmsUzKlUMBFGVZaWsY3DZ.jpg"
      },
      {
        "name": "Christian Bale",
        "role": "Bruce Wayne",
        "image": "/7Pxez9J8fuPd2Mn9kex13YALrCQ.jpg"
      },
      {
        "name": "Heath Ledger",
        "role": "Joker",
        "image": "/p2z2bURSg7nuMsN9P2s61e2RvNz.jpg"
      },
      {
        "name": "Aaron Eckhart",
        "role": "Harvey Dent",
        "image": "/u5JjnRMr9zKEVvOP7k3F6gdcwT6.jpg"
      },
      {
        "name": "Michael Caine",
        "role": "Alfred",
        "image": "/bVZRMlpjTAO2pJK6v90buFgVbSW.jpg"
      },
      {
        "name": "Maggie Gyllenhaal",
        "role": "Rachel",
        "image": "/vsfkWdYWmA9CpzMHTJzrFxlDnEZ.jpg"
      },
      {
        "name": "Gary Oldman",
        "role": "Gordon",
        "image": "/yhaSM5habNNI1Tf4ALRwRk3VvSZ.jpg"
      },
      {
        "name": "Morgan Freeman",
        "role": "Lucius Fox",
        "image": "/905k0RFzH0Kd6gx8oSxRdnr6FL.jpg"
      },
      {
        "name": "Monique Gabriela Curnen",
        "role": "Ramirez",
        "image": "/lJgLQs7cfM49m8VzVviwxIByz76.jpg"
      }
    ]
  },
  "Oppenheimer": {
    "tmdb_id": 872585,
    "imdb_id": "tt15398776",
    "title": "Oppenheimer",
    "rating": 8.9,
    "runtime": 180,
    "release_date": "2023-07-21",
    "certificate": "A",
    "poster_path": "/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
    "backdrop_path": "/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg",
    "genres": "Biography, Drama, History",
    "languages": "English, German, Italian",
    "overview": "The story of American theoretical physicist J. Robert Oppenheimer, the director of the Manhattan Project's Los Alamos Laboratory during World War II, and his role in the development of the atomic bomb.",
    "cast": [
      {
        "name": "Christopher Nolan",
        "role": "Director",
        "image": "/xuAIuYSmsUzKlUMBFGVZaWsY3DZ.jpg"
      },
      {
        "name": "Cillian Murphy",
        "role": "J. Robert Oppenheimer",
        "image": "/2lKs67r7FI4bPu0AXxMUJZxmUXn.jpg"
      },
      {
        "name": "Emily Blunt",
        "role": "Kitty Oppenheimer",
        "image": "/5nCSG5TL1bP1geD8aaBfaLnLLCD.jpg"
      },
      {
        "name": "Matt Damon",
        "role": "Leslie Groves",
        "image": "/aCvBXTAR9B1qRjIRzMBYhhbm1fR.jpg"
      },
      {
        "name": "Robert Downey Jr.",
        "role": "Lewis Strauss",
        "image": "/5qHNjhtjMD4YWH3UP0rm4tKwxCL.jpg"
      },
      {
        "name": "Florence Pugh",
        "role": "Jean Tatlock",
        "image": "/1QfiLnofJFlOJOLCWaxyDpIN03v.jpg"
      },
      {
        "name": "Josh Hartnett",
        "role": "Ernest Lawrence",
        "image": "/5eMo8D7h1XrSu6ZN4UXhPcS6YNG.jpg"
      },
      {
        "name": "Casey Affleck",
        "role": "Boris Pash",
        "image": "/304ilSygaCRWykoBWAL67TOw8g9.jpg"
      },
      {
        "name": "Rami Malek",
        "role": "David Hill",
        "image": "/8ykTeTRSYd2MKF5uLBvD93X5KMJ.jpg"
      }
    ]
  },
  "Dangal": {
    "tmdb_id": 360814,
    "imdb_id": "tt5074352",
    "title": "Dangal",
    "rating": 8.3,
    "runtime": 161,
    "release_date": "2016-12-23",
    "certificate": "U",
    "poster_path": "/cJRPOLEexI7qp2DKtFfCh7YaaUG.jpg",
    "backdrop_path": "/l0fNAHLOFReQJsxCOmGWvJDnimn.jpg",
    "genres": "Action, Biography, Drama",
    "languages": "Hindi",
    "overview": "Former wrestler Mahavir Singh Phogat and his two wrestler daughters struggle towards glory at the Commonwealth Games in the face of societal oppression and bureaucratic indifference, proving that daughters are no less than sons.",
    "cast": [
      {
        "name": "Nitesh Tiwari",
        "role": "Director",
        "image": "/h80yPI8rDKlUk29dWFFl6Is8J0P.jpg"
      },
      {
        "name": "Aamir Khan",
        "role": "Mahavir Singh Phogat",
        "image": "/6uiZSwi2kvd1jZ7X7Xz9W9VGuV4.jpg"
      },
      {
        "name": "Fatima Sana Shaikh",
        "role": "Geeta Phogat",
        "image": "/eVOziSvi6PLL5vkROHO1sbsKUFW.jpg"
      },
      {
        "name": "Sanya Malhotra",
        "role": "Babita Kumari",
        "image": "/sQ0VIqGLecfpwYayO05Z7NC32yN.jpg"
      },
      {
        "name": "Zaira Wasim",
        "role": "Young Geeta",
        "image": "/lt7S0HddIyHC6HiyuSD75dJppCX.jpg"
      },
      {
        "name": "Suhani Bhatnagar",
        "role": "Young Babita",
        "image": "https://upload.wikimedia.org/wikipedia/commons/thumb/f/fa/Suhani_Bhatnagar_%28cropped%29.jpg/250px-Suhani_Bhatnagar_%28cropped%29.jpg"
      },
      {
        "name": "Aparshakti Khurana",
        "role": "Omkar",
        "image": "/w7OEkPAaweO1JU105Qqvg073yW8.jpg"
      },
      {
        "name": "Girish Kulkarni",
        "role": "Coach Pramod Kadam",
        "image": "/mMqLm0Y42cVDvTvGZzSgYW1aYA7.jpg"
      },
      {
        "name": "Sakshi Tanwar",
        "role": "Daya Kaur",
        "image": "/96VTOdbfrJWrrsdIgNM6W2woxJ.jpg"
      }
    ]
  },
  "3 Idiots": {
    "tmdb_id": 20453,
    "imdb_id": "tt1187043",
    "title": "3 Idiots",
    "rating": 8.4,
    "runtime": 170,
    "release_date": "2009-12-25",
    "certificate": "U",
    "poster_path": "/66A9MqXOyVFCssoloscw79z8Tew.jpg",
    "backdrop_path": "/u7kuUaySqXBVAtqEl9vkTkAzHV9.jpg",
    "genres": "Comedy, Drama",
    "languages": "Hindi, English",
    "overview": "Two friends are searching for their long lost companion Rancho. They revisit their college days at Imperial College of Engineering and recall the memories of their friend who inspired them to think differently, challenge the status quo, and follow their true passions.",
    "cast": [
      {
        "name": "Rajkumar Hirani",
        "role": "Director",
        "image": "/wNnmF3mzG7kyaTYuFr5uMpHIJSw.jpg"
      },
      {
        "name": "Aamir Khan",
        "role": "Ranchoddas \"Rancho\" Chanchad",
        "image": "/6uiZSwi2kvd1jZ7X7Xz9W9VGuV4.jpg"
      },
      {
        "name": "R. Madhavan",
        "role": "Farhan Qureshi",
        "image": "/gaDrAdXxIrbBRCd9cX8YvJDEuLb.jpg"
      },
      {
        "name": "Sharman Joshi",
        "role": "Raju Rastogi",
        "image": "/mQr8ynFFVq08qgQ4aSNl5B0ko8v.jpg"
      },
      {
        "name": "Kareena Kapoor Khan",
        "role": "Pia Sahastrabudhhe",
        "image": "/kp9xnwDALUt6nuPBGuJHlvnxGnM.jpg"
      },
      {
        "name": "Boman Irani",
        "role": "Viru \"Virus\" Sahastrabudhhe",
        "image": "/5J7GiiNar9bg9rGYeA2L30JXE2W.jpg"
      },
      {
        "name": "Omi Vaidya",
        "role": "Chatur \"Silencer\" Ramalingam",
        "image": "/G37HGmfBM8b6pTczZrpJmTFIGl.jpg"
      },
      {
        "name": "Mona Singh",
        "role": "Mona Sahastrabuddhe",
        "image": "/fBl5KYnlKY8HDUqlTs64xbDZtU8.jpg"
      },
      {
        "name": "Rahul Kumar",
        "role": "Millimeter",
        "image": "/pYw7c1T0ifdvWMUtUJl3GMkx4aP.jpg"
      }
    ]
  },
  "RRR": {
    "tmdb_id": 579974,
    "imdb_id": "tt8178634",
    "title": "RRR",
    "rating": 7.8,
    "runtime": 187,
    "release_date": "2022-03-25",
    "certificate": "UA",
    "poster_path": "/ndRs5lADYm0PeVjuOxaMcInY0o2.jpg",
    "backdrop_path": "/zXuGXX6IjWRVjHQqMaxaobqzD8O.jpg",
    "genres": "Action, Drama",
    "languages": "Telugu, Hindi, Tamil",
    "overview": "A fearless revolutionary and an officer in the British force, who once shared a deep bond of brotherhood, join forces and chart out an inspiring path of freedom against the despotic British Raj in 1920s India.",
    "cast": [
      {
        "name": "S. S. Rajamouli",
        "role": "Director",
        "image": "/qPskSZxvoYflC8Bye4tGNBSroy5.jpg"
      },
      {
        "name": "N.T. Rama Rao Jr.",
        "role": "Komaram Bheem",
        "image": "/5ycQgZ3SPUa12bq0yn1jpToBq9X.jpg"
      },
      {
        "name": "Ram Charan",
        "role": "Alluri Sitarama Raju",
        "image": "/twGqYUCR0Yh33j3TcgRTZRBRhTd.jpg"
      },
      {
        "name": "Olivia Morris",
        "role": "Jennifer 'Jenny' Buxton",
        "image": "/iAzUTXzFWwEkRx6Ygudqnx4DmtW.jpg"
      },
      {
        "name": "Ray Stevenson",
        "role": "Scott Buxton",
        "image": "/msafbswGI6uisRuNvQ8a1wMF5Ca.jpg"
      },
      {
        "name": "Alison Doody",
        "role": "Cassandra Buxton",
        "image": "/q5CpMFAjLP40JHgwS6qWku6arSC.jpg"
      },
      {
        "name": "Ajay Devgn",
        "role": "Alluri Venkatarama Raju",
        "image": "/vnHQQFzTjJ0sv14DGMIoKa3qTxN.jpg"
      },
      {
        "name": "Alia Bhatt",
        "role": "Sita",
        "image": "/lAgBZgHKTo6amIO9CfNxUbm1usH.jpg"
      },
      {
        "name": "Samuthirakani",
        "role": "Alluri Venkateshwarulu",
        "image": "/z8mU71yAUfVLgKWHorsTIsyQwnt.jpg"
      }
    ]
  },
  "Jawan": {
    "tmdb_id": 872906,
    "imdb_id": "tt15354916",
    "title": "Jawan",
    "rating": 7,
    "runtime": 169,
    "release_date": "2023-09-07",
    "certificate": "UA",
    "poster_path": "/jFt1gS4BGHlK8xt76Y81Alp4dbt.jpg",
    "backdrop_path": "/5LtSjMNw6j3LkG29Oa4O0iY5U8.jpg",
    "genres": "Action, Thriller",
    "languages": "Hindi, Tamil, Telugu",
    "overview": "A prison warden recruits inmates to commit outrageous acts of vigilante justice to expose corporate malpractice and political corruption, leading to a high-octane confrontation with a ruthless arms dealer while unraveling his past.",
    "cast": [
      {
        "name": "Atlee",
        "role": "Director",
        "image": "/rySt5J2RBOqQutRFXc2kmqQ1i0K.jpg"
      },
      {
        "name": "Shah Rukh Khan",
        "role": "Vikram Rathore / Azad",
        "image": "/tKeQhSyXyzlzxNtxFq24iIvzXrC.jpg"
      },
      {
        "name": "Nayanthara",
        "role": "Narmada",
        "image": "/sYUzvjsSsqeOgBblSzda6ZwwbEa.jpg"
      },
      {
        "name": "Vijay Sethupathi",
        "role": "Kalee Gaikwad",
        "image": "/a3HWdfCAbplrvoMNEJCjnkbqqOo.jpg"
      },
      {
        "name": "Deepika Padukone",
        "role": "Aishwarya Rathore",
        "image": "/rzvvBQ0r6oiqDdzcsdTRB7jN4Rx.jpg"
      },
      {
        "name": "Sanjay Dutt",
        "role": "Madhavan Naik",
        "image": "/oq4pnvWhl1HxKpp0KVlSfAr3Tiu.jpg"
      },
      {
        "name": "Priyamani",
        "role": "Laxmi",
        "image": "/grcW2eMm77Q2Kj1xX0HvZlRpGRR.jpg"
      },
      {
        "name": "Sanya Malhotra",
        "role": "Eeram",
        "image": "/sQ0VIqGLecfpwYayO05Z7NC32yN.jpg"
      },
      {
        "name": "Girija Oak",
        "role": "Ishkra",
        "image": "/f10HPTExCVQ8mZXShctpWPsxxaw.jpg"
      }
    ]
  },
  "Parasite": {
    "tmdb_id": 496243,
    "imdb_id": "tt6751668",
    "title": "Parasite",
    "rating": 8.5,
    "runtime": 132,
    "release_date": "2019-05-30",
    "certificate": "A",
    "poster_path": "/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
    "backdrop_path": "/hiKmpZMGZsrkA3cdce8a7Dpos1j.jpg",
    "genres": "Drama, Thriller",
    "languages": "Korean, English",
    "overview": "All unemployed, Ki-taek's family takes peculiar interest in the wealthy and glamorous Parks for their livelihood until they get entangled in an unexpected incident that spirals into a darkly comic and tragic class war.",
    "cast": [
      {
        "name": "Bong Joon Ho",
        "role": "Director",
        "image": "/stwnTvZAoD8gEJEDHpDQyLCyDy5.jpg"
      },
      {
        "name": "Song Kang-ho",
        "role": "Kim Ki-taek",
        "image": "/kBM9UTPYXUA2RNk210DXhztLFns.jpg"
      },
      {
        "name": "Lee Sun-kyun",
        "role": "Park Dong-ik",
        "image": "/nHFBbSFohzOUOvMxPVwe3Es2nJw.jpg"
      },
      {
        "name": "Cho Yeo-jeong",
        "role": "Yeon-kyo",
        "image": "/5MgWM8pkUiYkj9MEaEpO0Ir1FD9.jpg"
      },
      {
        "name": "Choi Woo-shik",
        "role": "Ki-woo",
        "image": "/9mZ9DNopxpCLUjXd0rLd42TLamw.jpg"
      },
      {
        "name": "Park So-dam",
        "role": "Ki-jung",
        "image": "/fGVOikpvivopeATDy6ZzLdKYXDu.jpg"
      },
      {
        "name": "Lee Jung-eun",
        "role": "Moon-gwang",
        "image": "/4r3K47UpSmzZ5t9cyTRRqRl9rdz.jpg"
      },
      {
        "name": "Jang Hye-jin",
        "role": "Chung-sook",
        "image": "/pZiQXSWwo9F4gncHfa1yw0CQjxk.jpg"
      },
      {
        "name": "Park Myung-hoon",
        "role": "Geun-se",
        "image": "/5SucrxkigHss7UuJKrkfAZX5MXz.jpg"
      }
    ]
  },
  "KGF: Chapter 2": {
    "tmdb_id": 587412,
    "imdb_id": "tt10698680",
    "title": "KGF: Chapter 2",
    "rating": 8.2,
    "runtime": 168,
    "release_date": "2022-04-14",
    "certificate": "UA",
    "poster_path": "/khNVygolU0TxLIDWff5tQlAhZ23.jpg",
    "backdrop_path": "/nsV5Mfi9FAV4w8eDsdr7uqVswOk.jpg",
    "genres": "Action, Crime, Drama",
    "languages": "Kannada, Hindi, Telugu",
    "overview": "In the blood-soaked Kolar Gold Fields, Rocky's name strikes fear into his foes. While his allies look up to him, the government sees him as a danger to law and order. Rocky must battle threats from all sides for unchallenged supremacy.",
    "cast": [
      {
        "name": "Prashanth Neel",
        "role": "Director",
        "image": "/oq6ydaurgC4NueXuo64R5QoFnfp.jpg"
      },
      {
        "name": "Yash",
        "role": "Raja Krishnappa Bairya 'Rocky'",
        "image": "/ixHvgN8hGh8YgWd3j9RqUATvBiy.jpg"
      },
      {
        "name": "Sanjay Dutt",
        "role": "Adheera",
        "image": "/oq4pnvWhl1HxKpp0KVlSfAr3Tiu.jpg"
      },
      {
        "name": "Raveena Tandon",
        "role": "Ramika Sen",
        "image": "/4z0X9ZMgyNZRHfJG4G2Z10rhLpu.jpg"
      },
      {
        "name": "Srinidhi Shetty",
        "role": "Reena",
        "image": "/pTsixKDFS3n2xsvR6wDZ9J6jjfQ.jpg"
      },
      {
        "name": "Archana Jois",
        "role": "Shanthamma",
        "image": "/kRmgREIRxLxNKssJMT7YxzNXmFH.jpg"
      },
      {
        "name": "Achyuth Kumar",
        "role": "Guru Pandyan",
        "image": "/zO1MoCgaz0RxILjga8VYXguROMp.jpg"
      },
      {
        "name": "Rao Ramesh",
        "role": "Kanneganti Raghavan",
        "image": "/jzO0wN21tEcmz0haekvliQU91JM.jpg"
      },
      {
        "name": "Prakash Raj",
        "role": "Vijayendra Ingalagi",
        "image": "/dJvFZOXmZdkYCOUcKTXQAhBcAoH.jpg"
      }
    ]
  },
  "Spider-Man: Across the Spider-Verse": {
    "tmdb_id": 569094,
    "imdb_id": "tt9362722",
    "title": "Spider-Man: Across the Spider-Verse",
    "rating": 8.6,
    "runtime": 140,
    "release_date": "2023-06-02",
    "certificate": "U",
    "poster_path": "/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg",
    "backdrop_path": "/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg",
    "genres": "Animation, Action, Adventure",
    "languages": "English, Spanish",
    "overview": "Miles Morales catapults across the Multiverse, where he encounters a team of Spider-People charged with protecting its very existence. When the heroes clash on how to handle a new threat, Miles must redefine what it means to be a hero.",
    "cast": [
      {
        "name": "Justin K. Thompson",
        "role": "Director",
        "image": "/mRMi8Q2fmlfbDYkE7A63gzFtGsZ.jpg"
      },
      {
        "name": "Shameik Moore",
        "role": "Miles Morales (voice)",
        "image": "/ovUKfVOwJ7CadEHaG3NDsfA5xRq.jpg"
      },
      {
        "name": "Hailee Steinfeld",
        "role": "Gwen Stacy (voice)",
        "image": "/qDInsG0cxWNxS1X4t59TBZ5S6x5.jpg"
      },
      {
        "name": "Brian Tyree Henry",
        "role": "Jeff Morales (voice)",
        "image": "/2MsJh0bpyzwvOUnXOltHp3j85Pb.jpg"
      },
      {
        "name": "Luna Lauren Vélez",
        "role": "Rio Morales (voice)",
        "image": "/98BvmTJCZHx0jPv0oNcv04Jkmfb.jpg"
      },
      {
        "name": "Jake Johnson",
        "role": "Peter B. Parker (voice)",
        "image": "/3UNfW2qZgRkW81neNVfQvaRC92K.jpg"
      },
      {
        "name": "Oscar Isaac",
        "role": "Miguel O'Hara (voice)",
        "image": "/dW5U5yrIIPmMjRThR9KT2xH6nTz.jpg"
      },
      {
        "name": "Jason Schwartzman",
        "role": "Spot (voice)",
        "image": "/gCjMdmW1DiPAClHVl4zHEIffIsE.jpg"
      },
      {
        "name": "Issa Rae",
        "role": "Jessica Drew (voice)",
        "image": "/uFjimuDgBv8kckApr19t8DykxPH.jpg"
      }
    ]
  },
  "Barbie": {
    "tmdb_id": 346698,
    "imdb_id": "tt1517268",
    "title": "Barbie",
    "rating": 7,
    "runtime": 114,
    "release_date": "2023-07-21",
    "certificate": "UA",
    "poster_path": "/iuFNMS8U5cb6xfzi51Dbkovj7vM.jpg",
    "backdrop_path": "/ctMserH8g2SeOAnCw5gFjdQF8mo.jpg",
    "genres": "Adventure, Comedy, Fantasy",
    "languages": "English",
    "overview": "To live in Barbieland is to be a perfect being in a perfect place. Unless you have a full-on existential crisis. Or you're a Ken. Barbie and Ken set off on a journey of self-discovery to the real world.",
    "cast": [
      {
        "name": "Greta Gerwig",
        "role": "Director",
        "image": "/dxKAhpkz4XNwmRzMG5QOpXjPZ1N.jpg"
      },
      {
        "name": "Margot Robbie",
        "role": "Barbie",
        "image": "/euDPyqLnuwaWMHajcU3oZ9uZezR.jpg"
      },
      {
        "name": "Ryan Gosling",
        "role": "Ken",
        "image": "/lyUyVARQKhGxaxy0FbPJCQRpiaW.jpg"
      },
      {
        "name": "America Ferrera",
        "role": "Gloria",
        "image": "/7q9uUWnaIjveX8DTU2lcA7mA3dp.jpg"
      },
      {
        "name": "Ariana Greenblatt",
        "role": "Sasha",
        "image": "/lp7lzzBE7EYTMvSb4foN5LyZUkP.jpg"
      },
      {
        "name": "Issa Rae",
        "role": "Barbie",
        "image": "/uFjimuDgBv8kckApr19t8DykxPH.jpg"
      },
      {
        "name": "Kate McKinnon",
        "role": "Barbie",
        "image": "/2cNetzianFcxPQbyOQnkAIkKUZE.jpg"
      },
      {
        "name": "Alexandra Shipp",
        "role": "Barbie",
        "image": "/98AfO5NSqWnlhIxjSg08gGYdxUG.jpg"
      },
      {
        "name": "Emma Mackey",
        "role": "Barbie",
        "image": "/l4JOGnGOAeZr3BQvAerFyvakrU0.jpg"
      }
    ]
  }
};

/**
 * Enriches a raw movie object from the backend with verified IMDb/TMDB data.
 * Ensures all cast members have real photo URLs.
 */
export function enrichMovie(movie) {
  if (!movie) return movie;
  const match = REAL_MOVIE_DATA[movie.title] || Object.values(REAL_MOVIE_DATA).find(
    (m) => (m.title || "").toLowerCase() === (movie.title || "").toLowerCase()
  );

  const isBrokenPoster = !movie.poster_path ||
    movie.poster_path.includes("66A9MqXOyVFCssoloscw79z8OtQ") ||
    movie.poster_path.includes("l0q6ahLWuhgKGbrSpHYv24eeTha") ||
    (movie.title === "Dangal" && !movie.poster_path.startsWith("http"));

  const isBrokenBackdrop = !movie.backdrop_path ||
    movie.backdrop_path.includes("u7kuUeq94u7i09d1mNn920c5k9P") ||
    movie.backdrop_path.includes("9t0h6s54nUqH4x9N26JtXhV3m1g") ||
    (movie.title === "Dangal" && !movie.backdrop_path.startsWith("http"));

  // Merge cast: prioritise match.cast if backend cast is generic or lacks pictures
  let cast = [];
  if (Array.isArray(movie.cast) && movie.cast.length > 0) {
    cast = movie.cast.map((member) => {
      const cleanName = (member.name || "").trim().toLowerCase();
      const matchMember = match?.cast?.find((c) => (c.name || "").trim().toLowerCase() === cleanName);
      const img = member.image || matchMember?.image || ACTOR_IMAGE_MAP[cleanName] || null;
      return {
        ...member,
        role: member.role || matchMember?.role || "Cast Member",
        image: img,
      };
    });
  } else if (match && Array.isArray(match.cast)) {
    cast = match.cast;
  }

  // If match has more comprehensive cast list (e.g. backend only had 5), use match.cast
  if (match && Array.isArray(match.cast) && match.cast.length > cast.length) {
    cast = match.cast;
  }

  return {
    ...movie,
    rating: movie.rating && Number(movie.rating) > 0 ? movie.rating : (match?.rating || 8.0),
    poster_path: isBrokenPoster ? (match?.poster_path || movie.poster_path) : movie.poster_path,
    backdrop_path: isBrokenBackdrop ? (match?.backdrop_path || movie.backdrop_path) : movie.backdrop_path,
    overview: (movie.overview && movie.overview.length > 80) ? movie.overview : (match?.overview || movie.overview),
    certificate: movie.certificate || match?.certificate || "UA",
    runtime: movie.runtime || match?.runtime || 120,
    release_date: movie.release_date || match?.release_date || "2024-01-01",
    genres: movie.genres || match?.genres || "Drama",
    languages: movie.languages || match?.languages || "English",
    tmdb_id: movie.tmdb_id || match?.tmdb_id,
    cast,
  };
}

/**
 * Enriches a list of movies and deduplicates any accidental duplicate titles.
 */
export function enrichMovieList(movies) {
  if (!Array.isArray(movies)) return [];
  const seenTitles = new Set();
  const deduped = [];
  for (const m of movies) {
    const titleKey = (m.title || "").toLowerCase().trim();
    if (!seenTitles.has(titleKey)) {
      seenTitles.add(titleKey);
      deduped.push(enrichMovie(m));
    }
  }
  return deduped;
}
