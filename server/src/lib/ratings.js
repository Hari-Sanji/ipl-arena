// Transparent player-rating formulas shared by the data build script and the
// post-auction analysis. Everything here works only on real IPL numbers
// computed from Cricsheet ball-by-ball data for the last three completed seasons.

export const RATING_SEASONS = [2026, 2025, 2024];
// The most recent season counts most.
export const SEASON_WEIGHTS = { 2026: 0.5, 2025: 0.3, 2024: 0.2 };

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const scale = (v, lo, hi) => clamp((v - lo) / (hi - lo));

// Batting quality for one season, 0-100, scaled by how much the player batted.
export function battingSeasonScore(s) {
  if (!s || !s.bat || s.bat.innings === 0 || s.bat.balls === 0) return null;
  const { runs, balls, innings, outs } = s.bat;
  const perInnings = runs / innings;
  const sr = (runs / balls) * 100;
  const avg = runs / Math.max(outs, 1);
  const quality = 0.45 * scale(perInnings, 5, 45) + 0.35 * scale(sr, 110, 190) + 0.2 * scale(avg, 10, 50);
  const volume = Math.sqrt(clamp(balls / 150));
  return { score: 100 * quality * volume, volume };
}

// Bowling quality for one season, 0-100, scaled by how much the player bowled.
export function bowlingSeasonScore(s) {
  if (!s || !s.bowl || s.bowl.balls === 0) return null;
  const { balls, runs, wickets, innings } = s.bowl;
  const econ = (runs / balls) * 6;
  const perMatch = wickets / Math.max(innings, 1);
  const avg = wickets ? runs / wickets : 60;
  const quality = 0.45 * scale(perMatch, 0.3, 1.5) + 0.4 * (1 - scale(econ, 7.5, 10.5)) + 0.15 * (1 - scale(avg, 15, 40));
  const volume = Math.sqrt(clamp(balls / 180));
  return { score: 100 * quality * volume, volume };
}

function weighted(seasons, fn) {
  let total = 0;
  let weight = 0;
  for (const yr of RATING_SEASONS) {
    const r = fn(seasons?.[yr]);
    if (r) {
      total += r.score * SEASON_WEIGHTS[yr];
      weight += SEASON_WEIGHTS[yr];
    }
  }
  // Seasons with no data count as zero, so missing seasons pull the score down a little.
  if (!weight) return 0;
  const presence = weight; // 0..1
  return (total / weight) * (0.55 + 0.45 * presence);
}

// Share of matches with a useful contribution across the three seasons.
export function consistencyScore(seasons) {
  let useful = 0;
  let matches = 0;
  for (const yr of RATING_SEASONS) {
    const s = seasons?.[yr];
    if (!s) continue;
    useful += s.usefulMatches || 0;
    matches += s.matches || 0;
  }
  return matches ? (100 * useful) / matches : 0;
}

export function playerRating(player) {
  const seasons = player.stats?.seasons || {};
  const batting = weighted(seasons, battingSeasonScore);
  const bowling = weighted(seasons, bowlingSeasonScore);
  const consistency = consistencyScore(seasons);
  const primary = Math.max(batting, bowling);
  const secondary = Math.min(batting, bowling);
  const allRound = Math.min(100, primary + 0.4 * secondary);
  const overall = 0.85 * allRound + 0.15 * consistency;
  const recentMatches = RATING_SEASONS.reduce((n, yr) => n + (seasons[yr]?.matches || 0), 0);
  return {
    batting: round1(batting),
    bowling: round1(bowling),
    allRound: round1(Math.min(batting, bowling) >= 25 ? (batting + bowling) / 2 : 0),
    consistency: round1(consistency),
    overall: round1(Math.min(100, overall)),
    recentMatches,
    limitedData: recentMatches < 8,
  };
}

const round1 = (n) => Math.round(n * 10) / 10;
