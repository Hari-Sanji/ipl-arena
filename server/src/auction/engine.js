// The auction engine. The server owns all auction state and the countdown clock;
// browsers only display what the server tells them. Every action is validated here.
//
// Node.js runs these handlers one at a time, and each state-changing method below is
// synchronous from validation to update, so two bids that arrive together can never
// both be accepted: the second one sees the first one's result and is rejected as stale.

import crypto from 'node:crypto';
import { collection } from '../store.js';
import { TEAMS, TEAM_BY_CODE } from '../teams.js';
import { SETS, SET_BY_ID, FINAL_ROUND, DEFAULT_SET_ORDER, assignSets } from './sets.js';
import { nextBidAmount, formatLakh } from './money.js';
import { analyzeAuction } from '../analytics.js';
import { allPlayers } from '../players.js';

export class RoomError extends Error {}

// Pause between one player being decided and the next one walking out,
// long enough for everyone to see the SOLD / UNSOLD screen.
const NEXT_PLAYER_DELAY_MS = Number(process.env.NEXT_PLAYER_DELAY_MS) || 4000;
const fail = (msg) => {
  throw new RoomError(msg);
};

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () =>
  Array.from(crypto.randomBytes(6))
    .map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length])
    .join('');

export const DEFAULT_CONFIG = {
  timerSeconds: 10,
  incrementMode: 'ipl', // 'ipl' slabs or 'fixed'
  fixedIncrement: 10,
  purse: 12000, // 120 crore, in lakh
  teamPurses: {}, // optional per-team overrides
  minSquad: 13,
  maxSquad: 22,
  maxOverseas: 8,
  minPlayerPrice: 30, // used to reserve money for the players still needed
  setOrder: DEFAULT_SET_ORDER,
  includedSets: DEFAULT_SET_ORDER,
};

export function cleanConfig(input = {}, base = DEFAULT_CONFIG) {
  const c = { ...base };
  if (input.timerSeconds !== undefined) {
    if (![6, 10].includes(Number(input.timerSeconds))) fail('Countdown must be 6 or 10 seconds.');
    c.timerSeconds = Number(input.timerSeconds);
  }
  if (input.incrementMode !== undefined) {
    if (!['ipl', 'fixed'].includes(input.incrementMode)) fail('Bid increment must be IPL slabs or a fixed amount.');
    c.incrementMode = input.incrementMode;
  }
  if (input.fixedIncrement !== undefined) {
    const v = Number(input.fixedIncrement);
    if (!Number.isInteger(v) || v < 5 || v > 100) fail('Fixed increment must be between 5 and 100 lakh.');
    c.fixedIncrement = v;
  }
  if (input.purse !== undefined) {
    const v = Number(input.purse);
    if (!Number.isInteger(v) || v < 1000 || v > 50000) fail('Starting purse must be between 10 Cr and 500 Cr.');
    c.purse = v;
  }
  if (input.teamPurses !== undefined) {
    const tp = {};
    for (const [code, val] of Object.entries(input.teamPurses || {})) {
      if (!TEAM_BY_CODE[code] || val === '' || val == null) continue;
      const v = Number(val);
      if (!Number.isInteger(v) || v < 1000 || v > 50000) fail(`${code} purse must be between 10 Cr and 500 Cr.`);
      tp[code] = v;
    }
    c.teamPurses = tp;
  }
  if (input.minSquad !== undefined) c.minSquad = Number(input.minSquad);
  if (input.maxSquad !== undefined) c.maxSquad = Number(input.maxSquad);
  if (input.maxOverseas !== undefined) c.maxOverseas = Number(input.maxOverseas);
  if (!Number.isInteger(c.minSquad) || c.minSquad < 1 || c.minSquad > 25) fail('Minimum squad size must be between 1 and 25.');
  if (!Number.isInteger(c.maxSquad) || c.maxSquad < c.minSquad || c.maxSquad > 30) fail('Maximum squad size must be at least the minimum and at most 30.');
  if (!Number.isInteger(c.maxOverseas) || c.maxOverseas < 0 || c.maxOverseas > c.maxSquad) fail('Overseas limit must be between 0 and the maximum squad size.');
  if (input.setOrder !== undefined) {
    const order = input.setOrder.filter((id) => SET_BY_ID[id]);
    if (new Set(order).size !== SETS.length) fail('Set order must list all 9 sets once.');
    c.setOrder = order;
  }
  if (input.includedSets !== undefined) {
    const inc = input.includedSets.filter((id) => SET_BY_ID[id]);
    if (!inc.length) fail('Include at least one set.');
    c.includedSets = inc;
  }
  return c;
}

export class Room {
  constructor(doc, manager) {
    this.s = doc;
    this.manager = manager;
    this.timer = null;
    this.nextTimer = null;
    this.lastBidAt = new Map();
  }

  get code() {
    return this.s.code;
  }

  // ---------- helpers ----------
  log(type, text, extra = {}) {
    this.s.events.push({ id: crypto.randomUUID().slice(0, 8), t: Date.now(), type, text, ...extra });
    if (this.s.events.length > 300) this.s.events.splice(0, this.s.events.length - 300);
  }
  teamOf(userId) {
    return this.s.participants[userId]?.teamCode || null;
  }
  playersMap() {
    return this.manager.players;
  }
  orderedSetIds() {
    return this.s.config.setOrder.filter((id) => this.s.config.includedSets.includes(id));
  }
  pendingIn(setId) {
    return Object.entries(this.s.pool)
      .filter(([, e]) => e.setId === setId && e.status === 'pending')
      .map(([id]) => id);
  }
  changed() {
    this.manager.broadcast(this);
    this.manager.save(this);
  }

  // ---------- lobby ----------
  join(user) {
    const p = this.s.participants[user.sub];
    if (p) {
      p.name = user.name;
    } else {
      this.s.participants[user.sub] = { userId: user.sub, name: user.name, username: user.username, teamCode: null, online: true, joinedAt: Date.now(), lastSeen: Date.now() };
      this.log('join', `${user.name} joined the room`);
    }
    this.changed();
  }

  setOnline(userId, online) {
    const p = this.s.participants[userId];
    if (!p || p.online === online) return;
    p.online = online;
    p.lastSeen = Date.now();
    this.changed();
  }

  selectTeam(userId, code) {
    if (this.s.status !== 'lobby') fail('Teams are locked once the auction starts.');
    const p = this.s.participants[userId];
    if (!p) fail('Join the room first.');
    if (!TEAM_BY_CODE[code]) fail('Unknown team.');
    const owner = Object.values(this.s.participants).find((x) => x.teamCode === code);
    if (owner && owner.userId !== userId) fail(`${TEAM_BY_CODE[code].name} is already taken by ${owner.name}.`);
    p.teamCode = code;
    this.log('team', `${p.name} picked ${TEAM_BY_CODE[code].name}`, { team: code });
    this.changed();
  }

  releaseTeam(userId) {
    if (this.s.status !== 'lobby') fail('Teams are locked once the auction starts.');
    const p = this.s.participants[userId];
    if (p?.teamCode) {
      this.log('team', `${p.name} left ${TEAM_BY_CODE[p.teamCode].name}`);
      p.teamCode = null;
      this.changed();
    }
  }

  updateConfig(input) {
    if (this.s.status === 'completed') fail('This auction is finished.');
    if (this.s.status === 'live') {
      // Only the countdown and increments may change mid-auction, and only between players.
      if (this.s.lot && this.s.lot.phase === 'bidding') fail('Wait until the current player is decided.');
      const allowed = {};
      for (const k of ['timerSeconds', 'incrementMode', 'fixedIncrement']) if (input[k] !== undefined) allowed[k] = input[k];
      this.s.config = cleanConfig(allowed, this.s.config);
    } else {
      this.s.config = cleanConfig(input, this.s.config);
    }
    this.log('config', 'Auction settings updated');
    this.changed();
  }

  // ---------- auction flow ----------
  async start() {
    if (this.s.status !== 'lobby') fail('The auction has already started.');
    const claimed = Object.values(this.s.participants).filter((p) => p.teamCode);
    if (claimed.length < 2) fail('At least 2 teams need an owner before the auction can start.');
    const players = [...this.playersMap().values()];
    const { assignment } = assignSets(players, this.orderedSetIds());
    this.s.pool = {};
    for (const [pid, setId] of Object.entries(assignment)) this.s.pool[pid] = { setId, status: 'pending', round: 1 };
    this.s.teams = {};
    for (const p of claimed) {
      const purse = this.s.config.teamPurses[p.teamCode] || this.s.config.purse;
      this.s.teams[p.teamCode] = { code: p.teamCode, ownerId: p.userId, ownerName: p.name, startPurse: purse, purse, players: [] };
    }
    this.s.status = 'live';
    this.s.startedAt = Date.now();
    this.s.currentSet = null;
    this.s.completedSets = [];
    this.s.finalRounds = 0;
    this.log('start', `Auction started with ${claimed.length} teams`);
    this.manager.emit(this, 'sound', { kind: 'start' });
    this.changed();
  }

  startSet(setId) {
    this.requireLive();
    if (this.s.lot) fail('Finish the current player first.');
    if (this.s.currentSet && this.pendingIn(this.s.currentSet).length) fail('Complete the current set before starting another one.');
    if (setId !== 'final' && !this.orderedSetIds().includes(setId)) fail('That set is not part of this auction.');
    if (setId === 'final') fail('Use "Start final round" to re-auction unsold players.');
    if (!this.pendingIn(setId).length) fail('That set has no players left.');
    this.s.currentSet = setId;
    this.log('set', `Set ${SET_BY_ID[setId].number}: ${SET_BY_ID[setId].name} is open`);
    this.scheduleNext(1500);
    this.changed();
  }

  endSet() {
    this.requireLive();
    if (this.s.lot) fail('Finish the current player first.');
    const setId = this.s.currentSet;
    if (!setId) fail('No set is open.');
    this.cancelNext();
    for (const pid of this.pendingIn(setId)) this.s.pool[pid].status = 'skipped';
    this.closeSetIfDone(true);
    this.changed();
  }

  closeSetIfDone(force = false) {
    const setId = this.s.currentSet;
    if (!setId) return;
    if (force || !this.pendingIn(setId).length) {
      if (!this.s.completedSets.includes(setId)) this.s.completedSets.push(setId);
      const name = setId === 'final' ? FINAL_ROUND.name : SET_BY_ID[setId].name;
      this.log('set', `${name} complete`);
      this.s.currentSet = null;
    }
  }

  startFinalRound() {
    this.requireLive();
    if (this.s.lot) fail('Finish the current player first.');
    const pendingAnywhere = Object.values(this.s.pool).some((e) => e.status === 'pending');
    if (pendingAnywhere) fail('Finish every set before the final round.');
    const leftovers = Object.entries(this.s.pool).filter(([, e]) => e.status === 'unsold' || e.status === 'skipped');
    if (!leftovers.length) fail('There are no unsold players to re-auction.');
    this.s.finalRounds += 1;
    for (const [, e] of leftovers) {
      e.status = 'pending';
      e.setId = 'final';
      e.round = 1 + this.s.finalRounds;
    }
    this.s.completedSets = this.s.completedSets.filter((s) => s !== 'final');
    this.s.currentSet = 'final';
    this.log('set', `Final round ${this.s.finalRounds}: ${leftovers.length} unsold players return`);
    this.scheduleNext(1500);
    this.changed();
  }

  presentPlayer(playerId) {
    this.requireLive();
    if (this.s.paused) fail('Resume the auction first.');
    if (this.s.lot) fail('Wait until the current player is sold or unsold.');
    const setId = this.s.currentSet;
    if (!setId) fail('Start a set first.');
    const pending = this.pendingIn(setId);
    if (!pending.length) fail('No players left in this set.');
    // Without a specific choice, the next player is picked at random from the set.
    const pid = playerId || pending[crypto.randomInt(pending.length)];
    this.cancelNext();
    if (!pending.includes(pid)) fail('That player is not waiting in the current set.');
    const player = this.playersMap().get(pid);
    const now = Date.now();
    this.s.lot = {
      playerId: pid,
      basePrice: player.basePrice,
      currentBid: null,
      leader: null,
      bids: [],
      phase: 'bidding',
      startedAt: now,
      endsAt: now + this.s.config.timerSeconds * 1000,
      remainingMs: null,
    };
    this.armTimer();
    this.log('player', `${player.name} is up for auction at base price ${formatLakh(player.basePrice)}`, { playerId: pid });
    this.changed();
  }

  bid(userId, amount) {
    const now = Date.now();
    if (this.s.status !== 'live') fail('The auction is not running.');
    const lot = this.s.lot;
    if (!lot || lot.phase !== 'bidding') fail('Bidding is closed for this player.');
    if (this.s.paused) fail('The auction is paused.');
    if (now >= lot.endsAt) fail('Time is up for this player.');
    const code = this.teamOf(userId);
    if (!code || !this.s.teams[code]) fail('You need a team to bid.');
    const last = this.lastBidAt.get(userId) || 0;
    if (now - last < 250) fail('Slow down: one bid at a time.');
    if (lot.leader === code) fail('You already have the highest bid.');
    const expected = nextBidAmount(lot, this.s.config);
    if (Number(amount) !== expected) fail(`Someone bid first. The next bid is ${formatLakh(expected)}.`);
    const team = this.s.teams[code];
    const player = this.playersMap().get(lot.playerId);
    const cfg = this.s.config;
    if (team.players.length >= cfg.maxSquad) fail(`Your squad is full (${cfg.maxSquad} players).`);
    if (player.overseas && team.players.filter((x) => x.overseas).length >= cfg.maxOverseas) fail(`You already have ${cfg.maxOverseas} overseas players.`);
    if (expected > team.purse) fail(`Not enough purse: you have ${formatLakh(team.purse)} left.`);
    const stillNeeded = Math.max(0, cfg.minSquad - team.players.length - 1);
    const reserve = stillNeeded * cfg.minPlayerPrice;
    if (team.purse - expected < reserve)
      fail(`Keep ${formatLakh(reserve)} for the ${stillNeeded} more players you need. Your highest possible bid is ${formatLakh(team.purse - reserve)}.`);

    // Accept the bid and reset the countdown to its full length.
    this.lastBidAt.set(userId, now);
    lot.currentBid = expected;
    lot.leader = code;
    lot.bids.push({ team: code, amount: expected, t: now, by: this.s.participants[userId].name });
    lot.endsAt = now + cfg.timerSeconds * 1000;
    this.s.bidLog.push({ playerId: lot.playerId, team: code, amount: expected, t: now, by: this.s.participants[userId].name });
    if (this.s.bidLog.length > 5000) this.s.bidLog.shift();
    this.armTimer();
    this.manager.emit(this, 'bid:accepted', { team: code, amount: expected, playerId: lot.playerId });
    this.changed();
    return expected;
  }

  armTimer() {
    clearTimeout(this.timer);
    const lot = this.s.lot;
    if (!lot || lot.phase !== 'bidding' || this.s.paused) return;
    this.timer = setTimeout(() => this.onTimer(), Math.max(0, lot.endsAt - Date.now()));
  }

  onTimer() {
    const lot = this.s.lot;
    if (!lot || lot.phase !== 'bidding' || this.s.paused) return;
    if (Date.now() < lot.endsAt - 5) return this.armTimer(); // a bid moved the deadline
    lot.phase = 'closed';
    lot.closedAt = Date.now();
    this.manager.emit(this, 'lot:closed', { playerId: lot.playerId, leader: lot.leader, amount: lot.currentBid });
    // Time is up: the highest bidder gets the player automatically; no bids means unsold.
    try {
      if (lot.leader) this.sell();
      else this.markUnsold();
    } catch (e) {
      // The sale can only fail if the rules changed mid-lot; fall back to unsold.
      if (!(e instanceof RoomError)) console.error('[auction]', e);
      if (this.s.lot) this.markUnsold();
    }
  }

  cancelNext() {
    clearTimeout(this.nextTimer);
    this.nextTimer = null;
    this.s.nextAt = null;
  }

  // Bring out a random player from the open set after a short pause.
  scheduleNext(delay = NEXT_PLAYER_DELAY_MS) {
    this.cancelNext();
    if (this.s.status !== 'live' || this.s.paused || this.s.lot) return;
    const setId = this.s.currentSet;
    if (!setId || !this.pendingIn(setId).length) return;
    this.s.nextAt = Date.now() + delay;
    this.nextTimer = setTimeout(() => {
      this.nextTimer = null;
      this.s.nextAt = null;
      try {
        this.presentPlayer();
      } catch (e) {
        if (!(e instanceof RoomError)) console.error('[auction]', e);
        this.changed();
      }
    }, delay);
  }

  sell() {
    this.requireLive();
    const lot = this.s.lot;
    if (!lot) fail('No player is on the block.');
    if (!lot.leader) fail('Nobody has bid on this player. Mark them unsold instead.');
    const team = this.s.teams[lot.leader];
    const player = this.playersMap().get(lot.playerId);
    const entry = this.s.pool[lot.playerId];
    if (entry.status === 'sold') fail('This player is already sold.');
    // Re-check the rules at the moment of sale.
    if (team.players.length >= this.s.config.maxSquad) fail(`${team.code} squad is full.`);
    if (lot.currentBid > team.purse) fail(`${team.code} cannot afford this bid.`);
    clearTimeout(this.timer);
    team.purse -= lot.currentBid;
    team.players.push({ playerId: player.id, price: lot.currentBid, overseas: player.overseas, roleCode: player.roleCode, boughtAt: Date.now() });
    entry.status = 'sold';
    entry.soldTo = team.code;
    entry.price = lot.currentBid;
    this.s.lastResult = { playerId: player.id, status: 'sold', team: team.code, price: lot.currentBid, t: Date.now() };
    this.log('sold', `SOLD: ${player.name} to ${TEAM_BY_CODE[team.code].name} for ${formatLakh(lot.currentBid)}`, { playerId: player.id, team: team.code, amount: lot.currentBid });
    this.s.lot = null;
    this.manager.emit(this, 'sound', { kind: 'sold' });
    this.closeSetIfDone();
    this.scheduleNext();
    this.changed();
  }

  markUnsold() {
    this.requireLive();
    const lot = this.s.lot;
    if (!lot) fail('No player is on the block.');
    clearTimeout(this.timer);
    const player = this.playersMap().get(lot.playerId);
    this.s.pool[lot.playerId].status = 'unsold';
    this.s.lastResult = { playerId: player.id, status: 'unsold', t: Date.now() };
    this.log('unsold', `UNSOLD: ${player.name}`, { playerId: player.id });
    this.s.lot = null;
    this.manager.emit(this, 'sound', { kind: 'unsold' });
    this.closeSetIfDone();
    this.scheduleNext();
    this.changed();
  }

  skip() {
    this.requireLive();
    const lot = this.s.lot;
    if (!lot) fail('No player is on the block.');
    clearTimeout(this.timer);
    const player = this.playersMap().get(lot.playerId);
    this.s.pool[lot.playerId].status = 'skipped';
    this.s.lastResult = { playerId: player.id, status: 'skipped', t: Date.now() };
    this.log('skip', `Skipped: ${player.name} (can return in the final round)`, { playerId: player.id });
    this.s.lot = null;
    this.closeSetIfDone();
    this.scheduleNext();
    this.changed();
  }

  pause() {
    this.requireLive();
    if (this.s.paused) return;
    this.s.paused = true;
    this.cancelNext();
    const lot = this.s.lot;
    if (lot && lot.phase === 'bidding') {
      lot.remainingMs = Math.max(1000, lot.endsAt - Date.now());
      clearTimeout(this.timer);
    }
    this.log('pause', 'Auction paused');
    this.changed();
  }

  resume() {
    this.requireLive();
    if (!this.s.paused) return;
    this.s.paused = false;
    const lot = this.s.lot;
    if (lot && lot.phase === 'bidding') {
      lot.endsAt = Date.now() + (lot.remainingMs || this.s.config.timerSeconds * 1000);
      lot.remainingMs = null;
      this.armTimer();
    } else {
      this.scheduleNext(1500);
    }
    this.log('resume', 'Auction resumed');
    this.changed();
  }

  async complete() {
    this.requireLive();
    if (this.s.lot) fail('Wait until the current player is sold or unsold.');
    const short = Object.values(this.s.teams).filter((t) => t.players.length < this.s.config.minSquad);
    if (short.length)
      fail(
        `These teams still need players: ${short.map((t) => `${t.code} (${t.players.length}/${this.s.config.minSquad})`).join(', ')}. Run a final round or keep going.`,
      );
    clearTimeout(this.timer);
    this.cancelNext();
    const players = this.playersMap();
    const analysis = analyzeAuction(this.s, players);
    this.s.status = 'completed';
    this.s.completedAt = Date.now();
    this.s.currentSet = null;
    const historyId = `${this.s.code}-${this.s.completedAt}`;
    this.s.historyId = historyId;
    this.log('complete', 'Auction complete');
    await collection('auctions').insertOne(buildHistory(this.s, players, analysis, historyId));
    this.s.analysis = analysis;
    this.manager.emit(this, 'sound', { kind: 'complete' });
    this.changed();
  }

  chat(userId, text, isAdmin) {
    const body = String(text || '').trim().slice(0, 240);
    if (!body) return;
    const name = isAdmin ? 'Auctioneer' : this.s.participants[userId]?.name;
    if (!name) fail('Join the room to chat.');
    this.s.chat.push({ id: crypto.randomUUID().slice(0, 8), t: Date.now(), name, team: isAdmin ? null : this.teamOf(userId), admin: !!isAdmin, text: body });
    if (this.s.chat.length > 150) this.s.chat.shift();
    this.changed();
  }

  requireLive() {
    if (this.s.status !== 'live') fail(this.s.status === 'lobby' ? 'Start the auction first.' : 'This auction is finished.');
  }

  publicState() {
    const { pool, ...rest } = this.s;
    // Compact pool: [playerId, setId, status, soldTo, price]
    return {
      ...rest,
      pool: Object.entries(pool || {}).map(([id, e]) => [id, e.setId, e.status, e.soldTo || null, e.price || null]),
      serverTime: Date.now(),
      nextBid: this.s.lot && this.s.lot.phase === 'bidding' ? nextBidAmount(this.s.lot, this.s.config) : null,
    };
  }
}

function buildHistory(s, players, analysis, historyId) {
  const pick = (id) => {
    const p = players.get(id);
    return p ? { id, name: p.name, role: p.role, roleCode: p.roleCode, nationality: p.nationality, overseas: p.overseas, basePrice: p.basePrice } : { id, name: id };
  };
  const sold = [];
  const unsold = [];
  for (const [id, e] of Object.entries(s.pool)) {
    if (e.status === 'sold') sold.push({ ...pick(id), team: e.soldTo, price: e.price });
    else if (e.status === 'unsold') unsold.push(pick(id));
  }
  sold.sort((a, b) => b.price - a.price);
  return {
    _id: historyId,
    roomCode: s.code,
    roomName: s.name,
    createdAt: s.createdAt,
    startedAt: s.startedAt,
    completedAt: s.completedAt,
    config: s.config,
    participants: Object.values(s.participants).map(({ userId, name, teamCode }) => ({ userId, name, teamCode })),
    teams: Object.values(s.teams).map((t) => ({
      code: t.code,
      name: TEAM_BY_CODE[t.code].name,
      ownerName: t.ownerName,
      startPurse: t.startPurse,
      purseLeft: t.purse,
      spent: t.startPurse - t.purse,
      players: t.players.map((x) => ({ ...pick(x.playerId), price: x.price })),
    })),
    sold,
    unsold,
    totalBids: s.bidLog.length,
    bidLog: s.bidLog,
    events: s.events,
    analysis,
  };
}

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.io = null;
    this.players = new Map();
    this.saveTimers = new Map();
  }

  async init(io) {
    this.io = io;
    this.players = await allPlayers();
    const docs = await collection('rooms').find({ status: { $in: ['lobby', 'live'] } });
    for (const doc of docs) {
      const room = new Room(doc, this);
      // After a server restart, pause any player that was mid-bidding so nobody loses time.
      for (const p of Object.values(doc.participants)) p.online = false;
      if (doc.lot && doc.lot.phase === 'bidding') {
        doc.paused = true;
        doc.lot.remainingMs = doc.config.timerSeconds * 1000;
      }
      doc.nextAt = null;
      this.rooms.set(doc.code, room);
      if (doc.status === 'live' && !doc.lot && !doc.paused) room.scheduleNext(3000);
    }
    if (docs.length) console.log(`[rooms] restored ${docs.length} active room(s)`);
  }

  async refreshPlayers() {
    this.players = await allPlayers();
  }

  async create({ name, config }) {
    let code = newCode();
    while (this.rooms.has(code) || (await collection('rooms').findOne({ _id: code }))) code = newCode();
    const doc = {
      _id: code,
      code,
      name: String(name || 'IPL Auction').trim().slice(0, 50) || 'IPL Auction',
      status: 'lobby',
      createdAt: Date.now(),
      config: cleanConfig(config || {}),
      participants: {},
      teams: {},
      pool: {},
      lot: null,
      paused: false,
      currentSet: null,
      completedSets: [],
      finalRounds: 0,
      bidLog: [],
      events: [],
      chat: [],
      lastResult: null,
    };
    const room = new Room(doc, this);
    room.log('create', 'Room created');
    this.rooms.set(code, room);
    await collection('rooms').insertOne(doc);
    return room;
  }

  async get(code) {
    const c = String(code || '').toUpperCase();
    if (this.rooms.has(c)) return this.rooms.get(c);
    const doc = await collection('rooms').findOne({ _id: c });
    if (!doc) return null;
    const room = new Room(doc, this);
    this.rooms.set(c, room);
    return room;
  }

  async remove(code) {
    const room = await this.get(code);
    if (!room) return false;
    clearTimeout(room.timer);
    room.cancelNext();
    this.io?.to(`room:${room.code}`).emit('room:deleted', { code: room.code });
    this.rooms.delete(room.code);
    await collection('rooms').deleteOne({ _id: room.code });
    return true;
  }

  async list() {
    const docs = await collection('rooms').find({}, { sort: { createdAt: -1 } });
    return docs.map((d) => {
      const live = this.rooms.get(d.code)?.s || d;
      return {
        code: live.code,
        name: live.name,
        status: live.status,
        createdAt: live.createdAt,
        participants: Object.values(live.participants).length,
        online: Object.values(live.participants).filter((p) => p.online).length,
        teams: Object.values(live.participants).filter((p) => p.teamCode).map((p) => p.teamCode),
        historyId: live.historyId || null,
      };
    });
  }

  broadcast(room) {
    this.io?.to(`room:${room.code}`).emit('room:state', room.publicState());
  }

  emit(room, event, payload) {
    this.io?.to(`room:${room.code}`).emit(event, { ...payload, serverTime: Date.now() });
  }

  save(room) {
    clearTimeout(this.saveTimers.get(room.code));
    this.saveTimers.set(
      room.code,
      setTimeout(() => {
        collection('rooms')
          .replaceOne({ _id: room.code }, room.s, { upsert: true })
          .catch((e) => console.error('[rooms] save failed', e.message));
      }, 250),
    );
  }
}

export const TEAM_LIST = TEAMS;
