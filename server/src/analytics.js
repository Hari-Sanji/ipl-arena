// Post-auction squad analysis. Scores come from real IPL performance in the last
// three completed seasons (see lib/ratings.js) and from squad make-up.
// Money spent and fame play no part in any score.

import { TEAM_BY_CODE } from './teams.js';
import { formatLakh } from './auction/money.js';

export const METHOD = {
  summary:
    'Each player gets batting and bowling ratings from their IPL 2024, 2025 and 2026 numbers (2026 counts 50%, 2025 30%, 2024 20%). A squad is compared with the best possible line-up from the same player pool, which scores 100.',
  weights: { batting: 0.3, bowling: 0.3, allRounder: 0.15, balance: 0.25 },
  parts: [
    'Batting (30%): average batting rating of the squad’s best 7 batters. Rating uses runs per innings, strike rate and average.',
    'Bowling (30%): average bowling rating of the squad’s best 6 bowlers. Rating uses wickets per match, economy and bowling average.',
    'All-rounders (15%): the best 3 players who rate at least 25 with both bat and ball.',
    'Balance (25%): a wicketkeeper and a backup keeper, at least 5 batters, 3 pace and 2 spin options, 4 or more overseas players, squad depth, and how many players have played regularly.',
    'Consistency is built into each player rating: the share of matches where they made a useful contribution.',
  ],
  disclaimer:
    'Rankings are based on historical IPL performance from the last three completed seasons. Past performance does not guarantee future match results.',
};

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const topMean = (xs, n) => mean([...xs].sort((a, b) => b - a).slice(0, n).concat(Array(Math.max(0, n - xs.length)).fill(0)));
const r = (x) => Math.round(x * 10) / 10;

function strength(list) {
  return {
    bat: topMean(list.map((p) => p.rating.batting), 7),
    bowl: topMean(list.filter((p) => p.bowlingType || p.rating.bowling > 0).map((p) => p.rating.bowling), 6),
    ar: topMean(list.map((p) => p.rating.allRound), 3),
  };
}

function balance(list) {
  const keepers = list.filter((p) => p.roleCode === 'WK').length;
  const batters = list.filter((p) => p.roleCode === 'BAT' || p.roleCode === 'WK').length;
  const pace = list.filter((p) => p.bowlingType === 'pace' && ['BOWL', 'AR'].includes(p.roleCode)).length;
  const spin = list.filter((p) => p.bowlingType === 'spin' && ['BOWL', 'AR'].includes(p.roleCode)).length;
  const overseas = list.filter((p) => p.overseas).length;
  const regulars = list.filter((p) => !p.rating.limitedData).length;
  const parts = {
    keeper: keepers >= 1 ? 10 : 0,
    backupKeeper: keepers >= 2 ? 5 : 0,
    batters: 15 * Math.min(1, batters / 5),
    pace: 15 * Math.min(1, pace / 3),
    spin: 15 * Math.min(1, spin / 2),
    overseas: 15 * Math.min(1, overseas / 4),
    depth: 15 * Math.min(1, list.length / 18),
    regulars: list.length ? 10 * (regulars / list.length) : 0,
  };
  return { score: Object.values(parts).reduce((a, b) => a + b, 0), parts, keepers, batters, pace, spin, overseas, regulars };
}

export function analyzeAuction(room, players) {
  const poolPlayers = Object.keys(room.pool).map((id) => players.get(id)).filter(Boolean);
  const ref = strength(poolPlayers);
  const rel = (v, refV) => (refV ? Math.min(100, (100 * v) / refV) : 0);

  const teams = Object.values(room.teams).map((t) => {
    const list = t.players.map((x) => ({ ...players.get(x.playerId), price: x.price })).filter((p) => p.id);
    const st = strength(list);
    const bal = balance(list);
    const batting = rel(st.bat, ref.bat);
    const bowling = rel(st.bowl, ref.bowl);
    const allRounder = rel(st.ar, ref.ar);
    const overall = 0.3 * batting + 0.3 * bowling + 0.15 * allRounder + 0.25 * bal.score;
    const spent = t.startPurse - t.purse;
    const roles = { BAT: 0, BOWL: 0, AR: 0, WK: 0 };
    list.forEach((p) => (roles[p.roleCode] += 1));

    const weaknesses = [];
    if (bal.keepers === 0) weaknesses.push('No wicketkeeper in the squad.');
    else if (bal.keepers === 1) weaknesses.push('Only one wicketkeeper, with no backup.');
    if (bal.pace < 3) weaknesses.push(`Only ${bal.pace} pace option${bal.pace === 1 ? '' : 's'}.`);
    if (bal.spin < 2) weaknesses.push(`Only ${bal.spin} spin option${bal.spin === 1 ? '' : 's'}.`);
    if (bal.batters < 5) weaknesses.push(`Thin batting: ${bal.batters} specialist batters.`);
    if (bal.overseas < 4) weaknesses.push(`Few overseas players (${bal.overseas}).`);
    if (batting < 60) weaknesses.push('Top-order batting rates well below the best available.');
    if (bowling < 60) weaknesses.push('Bowling attack rates well below the best available.');
    const limited = list.filter((p) => p.rating.limitedData).length;
    if (limited >= Math.max(3, list.length / 3)) weaknesses.push(`${limited} players have fewer than 8 IPL matches in the last three seasons.`);

    const strengths = [];
    if (batting >= 85) strengths.push('Elite batting line-up.');
    if (bowling >= 85) strengths.push('Elite bowling attack.');
    if (allRounder >= 75) strengths.push('Proven all-rounders.');
    if (bal.score >= 90) strengths.push('Well balanced squad.');

    const best = [...list].sort((a, b) => b.rating.overall - a.rating.overall).slice(0, 3);
    return {
      code: t.code,
      name: TEAM_BY_CODE[t.code].name,
      owner: t.ownerName,
      overall: r(overall),
      batting: r(batting),
      bowling: r(bowling),
      allRounder: r(allRounder),
      balance: r(bal.score),
      balanceParts: Object.fromEntries(Object.entries(bal.parts).map(([k, v]) => [k, r(v)])),
      squadSize: list.length,
      overseas: bal.overseas,
      indian: list.length - bal.overseas,
      roles,
      pace: bal.pace,
      spin: bal.spin,
      spent,
      purseLeft: t.purse,
      startPurse: t.startPurse,
      utilization: r((100 * spent) / t.startPurse),
      limitedData: limited,
      topPlayers: best.map((p) => ({ id: p.id, name: p.name, rating: p.rating.overall, price: p.price })),
      strengths,
      weaknesses,
    };
  });

  teams.sort((a, b) => b.overall - a.overall);
  teams.forEach((t, i) => {
    t.rank = i + 1;
    const lead =
      t.batting >= t.bowling + 10 ? 'Batting is the strength' : t.bowling >= t.batting + 10 ? 'Bowling is the strength' : 'Batting and bowling are evenly matched';
    const stars = t.topPlayers.map((p) => p.name).join(', ');
    const worry = t.weaknesses[0] ? ` Main concern: ${t.weaknesses[0].charAt(0).toLowerCase()}${t.weaknesses[0].slice(1)}` : '';
    t.explanation = `${lead} (batting ${t.batting}, bowling ${t.bowling}), led by ${stars || 'no rated players'}. Balance ${t.balance}/100.${worry}`;
  });

  const by = (k) => (teams.length ? [...teams].sort((a, b) => b[k] - a[k])[0] : null);
  const award = (k, label) => {
    const t = by(k);
    return t && t[k] > 0 ? { team: t.code, name: t.name, value: t[k], label } : null;
  };

  const sold = [];
  for (const t of Object.values(room.teams))
    for (const x of t.players) {
      const p = players.get(x.playerId);
      if (p) sold.push({ playerId: p.id, name: p.name, role: p.role, team: t.code, price: x.price, rating: p.rating.overall });
    }
  const valuePicks = sold
    .filter((s) => s.rating >= 35)
    .map((s) => ({ ...s, valuePerCrore: r(s.rating / (s.price / 100)) }))
    .sort((a, b) => b.valuePerCrore - a.valuePerCrore)
    .slice(0, 5);
  const mostExpensive = [...sold].sort((a, b) => b.price - a.price).slice(0, 5);

  const budget = teams
    .filter((t) => t.spent > 0)
    .map((t) => ({ team: t.code, name: t.name, scorePer10Cr: r(t.overall / (t.spent / 1000)), utilization: t.utilization }))
    .sort((a, b) => (b.utilization >= 50) - (a.utilization >= 50) || b.scorePer10Cr - a.scorePer10Cr);

  return {
    generatedAt: Date.now(),
    method: METHOD,
    teams,
    awards: {
      bestBalanced: award('balance', 'Best balanced squad'),
      strongestBatting: award('batting', 'Strongest batting line-up'),
      strongestBowling: award('bowling', 'Strongest bowling attack'),
      bestAllRounders: award('allRounder', 'Best all-rounder combination'),
      bestBudget: budget[0]
        ? { team: budget[0].team, name: budget[0].name, value: budget[0].scorePer10Cr, label: 'Best budget use', detail: `${budget[0].scorePer10Cr} points per ₹10 Cr, ${budget[0].utilization}% of purse used` }
        : null,
    },
    valuePicks,
    mostExpensive,
    budget,
    totals: {
      playersSold: sold.length,
      moneySpent: sold.reduce((a, s) => a + s.price, 0),
      moneySpentText: formatLakh(sold.reduce((a, s) => a + s.price, 0)),
    },
  };
}
