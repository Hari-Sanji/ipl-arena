// Builds server/data/players.json from Cricsheet IPL ball-by-ball JSON files.
//
// Usage:
//   1. Download https://cricsheet.org/downloads/ipl_json.zip and unzip it into a folder.
//   2. node scripts/build-players.mjs <path-to-unzipped-folder>
//
// Every statistic is computed from the match files. Bio details (full name, country,
// role, batting hand, bowling style, date of birth, capped status) come from
// scripts/player-bios.txt; blank bio fields are shown as "Not available".

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { playerRating, RATING_SEASONS } from '../server/src/lib/ratings.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.argv[2];
if (!dataDir) {
  console.error('Usage: node scripts/build-players.mjs <cricsheet-ipl-json-folder>');
  process.exit(1);
}

const TEAM_RENAMES = {
  'Royal Challengers Bangalore': 'Royal Challengers Bengaluru',
  'Kings XI Punjab': 'Punjab Kings',
  'Delhi Daredevils': 'Delhi Capitals',
  'Rising Pune Supergiants': 'Rising Pune Supergiant',
};
const teamName = (t) => TEAM_RENAMES[t] || t;

const NOT_BOWLER_WICKETS = new Set(['run out', 'retired hurt', 'retired out', 'obstructing the field']);

const BOWLING_STYLES = {
  RF: 'Right-arm fast',
  RFM: 'Right-arm fast-medium',
  RM: 'Right-arm medium',
  LF: 'Left-arm fast',
  LFM: 'Left-arm fast-medium',
  LM: 'Left-arm medium',
  OB: 'Right-arm off-break',
  LB: 'Right-arm leg-break',
  SLA: 'Slow left-arm orthodox',
  SLW: 'Left-arm wrist-spin',
};
const PACE = new Set(['RF', 'RFM', 'RM', 'LF', 'LFM', 'LM']);
const SPIN = new Set(['OB', 'LB', 'SLA', 'SLW']);
const ROLES = { BAT: 'Batsman', BOWL: 'Bowler', AR: 'All-rounder', WK: 'Wicketkeeper' };

// ---------- read bios ----------
const bios = fs
  .readFileSync(path.join(here, 'player-bios.txt'), 'utf8')
  .split('\n')
  .filter((l) => l.trim() && !l.startsWith('#'))
  .map((l) => {
    const [cs, fullName, country, role, bat, bowl, dob, capped] = l.split('|').map((x) => x.trim());
    return { cs, fullName, country, role, bat, bowl, dob, capped: capped === 'Y' };
  });
const bioByName = new Map(bios.map((b) => [b.cs, b]));

// ---------- aggregate match data ----------
const emptySeason = () => ({
  matches: 0,
  usefulMatches: 0,
  bat: { innings: 0, runs: 0, balls: 0, outs: 0, fours: 0, sixes: 0, fifties: 0, hundreds: 0, highest: 0 },
  bowl: { innings: 0, balls: 0, runs: 0, wickets: 0, best: null },
  field: { catches: 0, stumpings: 0 },
  teams: new Set(),
});

const people = new Map(); // name -> { id, seasons: {yr: season} }
const getP = (name, id) => {
  if (!people.has(name)) people.set(name, { id, seasons: {} });
  return people.get(name);
};
const getS = (p, yr) => (p.seasons[yr] ||= emptySeason());

const files = fs.readdirSync(dataDir).filter((f) => f.endsWith('.json'));
let latest = '';
for (const f of files) {
  const m = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
  const info = m.info;
  const yr = Number(info.dates[0].slice(0, 4));
  if (info.dates.at(-1) > latest) latest = info.dates.at(-1);
  const reg = info.registry?.people || {};
  const perMatch = new Map(); // name -> {runs, balls, out, bowlBalls, bowlRuns, wkts, batted, bowled}

  for (const [team, names] of Object.entries(info.players)) {
    for (const n of names) {
      const s = getS(getP(n, reg[n]), yr);
      s.matches += 1;
      s.teams.add(teamName(team));
      perMatch.set(n, { runs: 0, balls: 0, out: false, batted: false, bRuns: 0, bBalls: 0, wkts: 0, bowled: false });
    }
  }
  const pm = (n) => {
    if (!perMatch.has(n)) perMatch.set(n, { runs: 0, balls: 0, out: false, batted: false, bRuns: 0, bBalls: 0, wkts: 0, bowled: false });
    return perMatch.get(n);
  };

  for (const inn of m.innings || []) {
    if (inn.super_over) continue;
    for (const over of inn.overs || []) {
      for (const d of over.deliveries) {
        const ex = d.extras || {};
        const batter = pm(d.batter);
        batter.batted = true;
        pm(d.non_striker).batted = true;
        batter.runs += d.runs.batter;
        if (!ex.wides) batter.balls += 1;
        const s = getS(getP(d.batter, reg[d.batter]), yr);
        if (d.runs.batter === 4 && !d.runs.non_boundary) s.bat.fours += 1;
        if (d.runs.batter === 6) s.bat.sixes += 1;

        const bowler = pm(d.bowler);
        bowler.bowled = true;
        bowler.bRuns += d.runs.batter + (ex.wides || 0) + (ex.noballs || 0);
        if (!ex.wides && !ex.noballs) bowler.bBalls += 1;

        for (const w of d.wickets || []) {
          pm(w.player_out).out = true;
          pm(w.player_out).batted = true;
          if (!NOT_BOWLER_WICKETS.has(w.kind)) bowler.wkts += 1;
          for (const fl of w.fielders || []) {
            if (!fl.name || fl.substitute) continue;
            const fs_ = getS(getP(fl.name, reg[fl.name]), yr);
            if (w.kind === 'stumped') fs_.field.stumpings += 1;
            else if (w.kind === 'caught') fs_.field.catches += 1;
          }
          if (w.kind === 'caught and bowled') getS(getP(d.bowler, reg[d.bowler]), yr).field.catches += 1;
        }
      }
    }
  }

  for (const [n, x] of perMatch) {
    const s = getS(getP(n, reg[n]), yr);
    if (x.batted) {
      s.bat.innings += 1;
      s.bat.runs += x.runs;
      s.bat.balls += x.balls;
      if (x.out) s.bat.outs += 1;
      if (x.runs >= 100) s.bat.hundreds += 1;
      else if (x.runs >= 50) s.bat.fifties += 1;
      s.bat.highest = Math.max(s.bat.highest, x.runs);
    }
    if (x.bowled) {
      s.bowl.innings += 1;
      s.bowl.balls += x.bBalls;
      s.bowl.runs += x.bRuns;
      s.bowl.wickets += x.wkts;
      const b = s.bowl.best;
      if (!b || x.wkts > b.w || (x.wkts === b.w && x.bRuns < b.r)) s.bowl.best = { w: x.wkts, r: x.bRuns };
    }
    const batUseful = x.runs >= 25 || (x.balls >= 8 && x.runs / Math.max(x.balls, 1) >= 1.6);
    const bowlUseful = x.wkts >= 2 || (x.bBalls >= 12 && (x.bRuns / x.bBalls) * 6 <= 8);
    if (batUseful || bowlUseful) s.usefulMatches += 1;
  }
}

// ---------- shape output ----------
const r1 = (n) => Math.round(n * 100) / 100;
function finishSeason(s) {
  const b = s.bat;
  const w = s.bowl;
  return {
    matches: s.matches,
    usefulMatches: s.usefulMatches,
    teams: [...s.teams],
    bat: {
      ...b,
      average: b.outs ? r1(b.runs / b.outs) : null,
      strikeRate: b.balls ? r1((b.runs / b.balls) * 100) : null,
    },
    bowl: {
      innings: w.innings,
      balls: w.balls,
      overs: `${Math.floor(w.balls / 6)}.${w.balls % 6}`,
      runs: w.runs,
      wickets: w.wickets,
      economy: w.balls ? r1((w.runs / w.balls) * 6) : null,
      average: w.wickets ? r1(w.runs / w.wickets) : null,
      strikeRate: w.wickets ? r1(w.balls / w.wickets) : null,
      best: w.best && w.innings ? `${w.best.w}/${w.best.r}` : null,
    },
    field: s.field,
  };
}
function sumSeasons(list) {
  const t = emptySeason();
  const bests = [];
  for (const s of list) {
    t.matches += s.matches;
    t.usefulMatches += s.usefulMatches;
    for (const k of ['innings', 'runs', 'balls', 'outs', 'fours', 'sixes', 'fifties', 'hundreds']) t.bat[k] += s.bat[k];
    t.bat.highest = Math.max(t.bat.highest, s.bat.highest);
    for (const k of ['innings', 'balls', 'runs', 'wickets']) t.bowl[k] += s.bowl[k];
    if (s.bowl.best) bests.push(s.bowl.best);
    t.field.catches += s.field.catches;
    t.field.stumpings += s.field.stumpings;
    s.teams.forEach((x) => t.teams.add(x));
  }
  t.bowl.best = bests.sort((a, b) => b.w - a.w || a.r - b.r)[0] || null;
  return t;
}

function basePrice(rating, india, capped) {
  let lakh = 30;
  if (rating >= 72) lakh = 200;
  else if (rating >= 62) lakh = 150;
  else if (rating >= 52) lakh = 100;
  else if (rating >= 42) lakh = 75;
  else if (rating >= 32) lakh = 50;
  if (india && !capped) lakh = Math.min(lakh, 100);
  return lakh;
}

function ageOn(dob, refDate) {
  if (!dob) return null;
  const d = new Date(dob);
  const r = new Date(refDate);
  let a = r.getFullYear() - d.getFullYear();
  if (r < new Date(r.getFullYear(), d.getMonth(), d.getDate())) a -= 1;
  return a;
}

const out = [];
const missing = [];
for (const bio of bios) {
  const p = people.get(bio.cs);
  if (!p) {
    missing.push(bio.cs);
    continue;
  }
  const years = Object.keys(p.seasons).map(Number).sort();
  const seasonsOut = {};
  for (const yr of RATING_SEASONS) if (p.seasons[yr]) seasonsOut[yr] = finishSeason(p.seasons[yr]);
  const careerRaw = sumSeasons(Object.values(p.seasons));
  const career = finishSeason(careerRaw);

  // previous IPL teams, in the order first played
  const teamOrder = [];
  for (const yr of years) for (const t of p.seasons[yr].teams) if (!teamOrder.includes(t)) teamOrder.push(t);

  const india = bio.country === 'India';
  const pace = PACE.has(bio.bowl);
  const spin = SPIN.has(bio.bowl);
  const player = {
    id: p.id,
    name: bio.fullName,
    scorecardName: bio.cs,
    nationality: bio.country,
    overseas: !india,
    capped: bio.capped,
    category: india ? (bio.capped ? 'Capped Indian' : 'Uncapped Indian') : 'Overseas',
    role: ROLES[bio.role],
    roleCode: bio.role,
    battingStyle: bio.bat === 'L' ? 'Left-hand bat' : bio.bat === 'R' ? 'Right-hand bat' : null,
    bowlingStyle: BOWLING_STYLES[bio.bowl] || (bio.bowl === '-' ? 'Does not bowl' : null),
    bowlingType: pace ? 'pace' : spin ? 'spin' : null,
    dateOfBirth: bio.dob || null,
    age: ageOn(bio.dob, latest),
    iplExperience: {
      matches: career.matches,
      seasons: years.length,
      firstSeason: years[0],
      lastSeason: years.at(-1),
    },
    previousTeams: teamOrder,
    stats: { career, seasons: seasonsOut },
  };
  player.rating = playerRating(player);
  player.basePrice = basePrice(player.rating.overall, india, bio.capped);
  out.push(player);
}

out.sort((a, b) => b.rating.overall - a.rating.overall);
const target = path.join(here, '..', 'server', 'data', 'players.json');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(
  target,
  JSON.stringify(
    {
      source: 'Cricsheet (cricsheet.org) IPL ball-by-ball data, Open Data Commons Attribution License',
      dataThrough: latest,
      seasonsRated: RATING_SEASONS,
      generatedAt: new Date().toISOString(),
      players: out,
    },
    null,
    1,
  ),
);
console.log(`Wrote ${out.length} players to ${target} (data through ${latest}).`);
if (missing.length) console.log('Not found in match data:', missing.join(', '));
