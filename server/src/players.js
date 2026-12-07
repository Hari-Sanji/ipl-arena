import fs from 'node:fs';
import crypto from 'node:crypto';
import { config } from './config.js';
import { collection } from './store.js';
import { playerRating } from './lib/ratings.js';
import { httpError } from './auth.js';

let cache = null; // id -> player
let meta = null;

export function datasetMeta() {
  if (!meta) {
    const raw = JSON.parse(fs.readFileSync(config.playersFile, 'utf8'));
    meta = { source: raw.source, dataThrough: raw.dataThrough, seasonsRated: raw.seasonsRated };
  }
  return meta;
}

function bundled() {
  return JSON.parse(fs.readFileSync(config.playersFile, 'utf8')).players;
}

export async function seedPlayers({ force = false } = {}) {
  const col = collection('players');
  const count = await col.countDocuments();
  if (count && !force) return;
  if (force) await col.deleteMany({});
  await col.insertMany(bundled().map((p) => ({ ...p, _id: p.id })));
  cache = null;
  console.log(`[players] loaded ${force ? 'fresh ' : ''}player database`);
}

export async function allPlayers() {
  if (!cache) {
    const list = await collection('players').find({});
    cache = new Map(list.map((p) => [p._id, strip(p)]));
  }
  return cache;
}

export async function getPlayer(id) {
  return (await allPlayers()).get(id) || null;
}

const strip = ({ _id, ...p }) => ({ ...p, id: _id });

const ROLE_NAMES = { BAT: 'Batsman', BOWL: 'Bowler', AR: 'All-rounder', WK: 'Wicketkeeper' };
const BASE_PRICES = [20, 30, 40, 50, 75, 100, 125, 150, 200];

// Admin edits: bio fields and base price only. Statistics come from match data
// and are never editable, so nobody can invent numbers through the admin panel.
function cleanEdit(body, existing = {}) {
  const p = { ...existing };
  if (body.name !== undefined) {
    if (!String(body.name).trim()) throw httpError(400, 'Name is required.');
    p.name = String(body.name).trim().slice(0, 60);
  }
  if (body.nationality !== undefined) {
    p.nationality = String(body.nationality).trim().slice(0, 40) || 'India';
    p.overseas = p.nationality !== 'India';
  }
  if (body.capped !== undefined) p.capped = Boolean(body.capped);
  if (body.roleCode !== undefined) {
    if (!ROLE_NAMES[body.roleCode]) throw httpError(400, 'Role must be BAT, BOWL, AR or WK.');
    p.roleCode = body.roleCode;
    p.role = ROLE_NAMES[body.roleCode];
  }
  for (const k of ['battingStyle', 'bowlingStyle']) if (body[k] !== undefined) p[k] = body[k] ? String(body[k]).slice(0, 40) : null;
  if (body.bowlingType !== undefined) p.bowlingType = ['pace', 'spin'].includes(body.bowlingType) ? body.bowlingType : null;
  if (body.dateOfBirth !== undefined) {
    p.dateOfBirth = body.dateOfBirth || null;
    p.age = p.dateOfBirth ? Math.floor((Date.now() - new Date(p.dateOfBirth)) / 31557600000) : null;
  }
  if (body.basePrice !== undefined) {
    const bp = Number(body.basePrice);
    if (!BASE_PRICES.includes(bp)) throw httpError(400, `Base price must be one of ${BASE_PRICES.join(', ')} lakh.`);
    p.basePrice = bp;
  }
  p.category = p.overseas ? 'Overseas' : p.capped ? 'Capped Indian' : 'Uncapped Indian';
  return p;
}

export async function updatePlayer(id, body) {
  const col = collection('players');
  const existing = await col.findOne({ _id: id });
  if (!existing) throw httpError(404, 'Player not found.');
  const next = cleanEdit(body, existing);
  await col.replaceOne({ _id: id }, next);
  cache = null;
  return strip(next);
}

export async function createPlayer(body) {
  const base = {
    _id: `custom-${crypto.randomUUID().slice(0, 8)}`,
    nationality: 'India',
    overseas: false,
    capped: false,
    roleCode: 'BAT',
    role: 'Batsman',
    battingStyle: null,
    bowlingStyle: null,
    bowlingType: null,
    dateOfBirth: null,
    age: null,
    basePrice: 30,
    previousTeams: [],
    iplExperience: { matches: 0, seasons: 0, firstSeason: null, lastSeason: null },
    stats: { career: null, seasons: {} },
    custom: true,
  };
  const p = cleanEdit(body, base);
  if (!p.name) throw httpError(400, 'Name is required.');
  p.rating = playerRating(p);
  await collection('players').insertOne(p);
  cache = null;
  return strip(p);
}

export async function deletePlayer(id) {
  const r = await collection('players').deleteOne({ _id: id });
  cache = null;
  if (!r.deletedCount) throw httpError(404, 'Player not found.');
}

export async function resetPlayers() {
  await seedPlayers({ force: true });
}
