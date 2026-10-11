/**
 * Precise Search & Fuzzy Engine for Movies
 *
 * Requirements:
 * 1. Priority 1: Exact character matches (title, word-prefix, acronym).
 * 2. Short queries (<= 2 chars like "ba", "in"): ONLY strict prefix matches allowed.
 *    Never return unrelated movies like "RRR" or "KGF".
 * 3. Typo-tolerance: Only kicks in when no exact match exists or when word shares
 *    the starting characters with the candidate word.
 * 4. If exact/prefix matches exist, filter out low-scoring weak fuzzy noise.
 */

/**
 * Standard Levenshtein distance
 */
export function levenshtein(a, b) {
  const an = a ? a.length : 0;
  const bn = b ? b.length : 0;
  if (an === 0) return bn;
  if (bn === 0) return an;

  const matrix = Array.from({ length: bn + 1 }, (_, i) => [i]);
  for (let j = 0; j <= an; j++) matrix[0][j] = j;

  for (let i = 1; i <= bn; i++) {
    for (let j = 1; j <= an; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }
  return matrix[bn][an];
}

/**
 * Normalizes text to lower-case clean words
 */
function toWords(str) {
  if (!str) return [];
  return String(str)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Scores how well query matches target movie
 * Returns { score: number, matchedField: string }
 */
export function evaluateMovieMatch(query, movie) {
  if (!query || !movie) return { score: 0, matchedField: null };
  const q = query.trim().toLowerCase();
  if (!q) return { score: 0, matchedField: null };

  const title = String(movie.title || "").trim().toLowerCase();
  const titleWords = toWords(title);

  // ── 1. EXACT TITLE MATCH (1000) ──────────────────────────────────────────
  if (title === q) {
    return { score: 1000, matchedField: "title" };
  }

  // ── 2. TITLE PREFIX MATCH (900) ──────────────────────────────────────────
  if (title.startsWith(q)) {
    return { score: 900, matchedField: "title" };
  }

  // ── 3. TITLE WORD PREFIX MATCH (800) ─────────────────────────────────────
  // e.g. "ba" matches "Batman" in "The Batman", "dark" in "The Dark Knight"
  for (const w of titleWords) {
    if (w.startsWith(q)) {
      return { score: 800, matchedField: "title" };
    }
  }

  // ── 4. ACRONYM MATCH (750) ───────────────────────────────────────────────
  // e.g. "tdk" -> "The Dark Knight" (acronym = "tdk"), "rrr" -> "RRR"
  // ONLY match if query length >= 2 and query EXACTLY equals the acronym
  if (q.length >= 2 && titleWords.length > 1) {
    const acronym = titleWords.map((w) => w[0]).join("");
    if (acronym === q) {
      return { score: 750, matchedField: "title" };
    }
  }

  // ── 5. TITLE SUBSTRING MATCH (700) ───────────────────────────────────────
  // e.g. "knight" in "The Dark Knight", only for queries with >= 3 chars
  if (q.length >= 3 && title.includes(q)) {
    return { score: 700, matchedField: "title" };
  }

  // ── 6. CAST & CREW PREFIX MATCH (600) ────────────────────────────────────
  // e.g. "nolan" -> Christopher Nolan, "bale" -> Christian Bale
  if (q.length >= 3 && Array.isArray(movie.cast)) {
    for (const member of movie.cast) {
      const name = typeof member === "string" ? member : member.name || "";
      const actorWords = toWords(name);
      for (const w of actorWords) {
        if (w.startsWith(q)) {
          return { score: 600, matchedField: "cast" };
        }
      }
    }
  }

  // ── 7. GENRE PREFIX MATCH (500) ──────────────────────────────────────────
  // e.g. "action", "comedy", "thriller", only for queries with >= 3 chars
  if (q.length >= 3 && movie.genres) {
    const genreWords = toWords(movie.genres);
    for (const g of genreWords) {
      if (g.startsWith(q)) {
        return { score: 500, matchedField: "genre" };
      }
    }
  }

  // ── 8. SHORT QUERY GUARD ─────────────────────────────────────────────────
  // If query is only 1 or 2 characters ("ba", "in"), DO NOT ALLOW FUZZY TYPOS!
  // "ba" must ONLY match words that actually start with "ba".
  if (q.length <= 2) {
    return { score: 0, matchedField: null };
  }

  // ── 9. TYPO TOLERANCE (Considering previous characters) ───────────────────
  // Only allowed when candidate word shares the initial character(s)
  let bestTypoScore = 0;
  let matchedField = null;

  // Max allowed distance: 1 typo for 3 chars, 2 typos for 4+ chars
  const maxAllowedDist = q.length <= 3 ? 1 : 2;

  // A. Check against title words
  for (const w of titleWords) {
    // Must share first character and have similar length
    if (w[0] === q[0] && Math.abs(w.length - q.length) <= 2) {
      const dist = levenshtein(q, w);
      if (dist > 0 && dist <= maxAllowedDist) {
        const score = 400 - dist * 60;
        if (score > bestTypoScore) {
          bestTypoScore = score;
          matchedField = "title";
        }
      }
    }
  }

  // B. Check against full title for multi-word queries like "3 idiot" vs "3 idiots"
  if (title[0] === q[0] && Math.abs(title.length - q.length) <= 3) {
    const dist = levenshtein(q, title);
    if (dist > 0 && dist <= maxAllowedDist) {
      const score = 400 - dist * 60;
      if (score > bestTypoScore) {
        bestTypoScore = score;
        matchedField = "title";
      }
    }
  }

  // C. Check against cast names (for length >= 4)
  if (q.length >= 4 && bestTypoScore === 0 && Array.isArray(movie.cast)) {
    for (const member of movie.cast) {
      const name = typeof member === "string" ? member : member.name || "";
      const actorWords = toWords(name);
      for (const w of actorWords) {
        if (w[0] === q[0] && Math.abs(w.length - q.length) <= 2) {
          const dist = levenshtein(q, w);
          if (dist > 0 && dist <= maxAllowedDist) {
            const score = 350 - dist * 60;
            if (score > bestTypoScore) {
              bestTypoScore = score;
              matchedField = "cast";
            }
          }
        }
      }
    }
  }

  if (bestTypoScore >= 200) {
    return { score: bestTypoScore, matchedField };
  }

  return { score: 0, matchedField: null };
}

/**
 * Fuzzy search over a collection of movies
 * Ensures exact matches take full precedence and suppresses unrelated matches.
 *
 * @param {string} query
 * @param {Array<Object>} movies
 * @returns {Array<Object>} sorted matches with matchScore
 */
export function fuzzySearchMovies(query, movies = []) {
  if (!query || !query.trim()) return movies;
  const q = query.trim().toLowerCase();

  const scoredList = [];

  for (const movie of movies) {
    if (!movie) continue;
    const { score, matchedField } = evaluateMovieMatch(q, movie);
    if (score >= 200) {
      scoredList.push({
        ...movie,
        matchScore: score,
        matchedField,
      });
    }
  }

  // Result Partitioning:
  // If there are high-confidence exact/prefix matches (score >= 500),
  // ONLY return the exact/prefix matches! Never dilute with weak typo guesses!
  const exactMatches = scoredList.filter((m) => m.matchScore >= 500);

  const finalResults = exactMatches.length > 0 ? exactMatches : scoredList;

  // Sort descending by matchScore, then by IMDb rating
  finalResults.sort((a, b) => {
    if (b.matchScore !== a.matchScore) {
      return b.matchScore - a.matchScore;
    }
    return (Number(b.rating) || 0) - (Number(a.rating) || 0);
  });

  return finalResults;
}
