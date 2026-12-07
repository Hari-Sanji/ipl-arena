import express from 'express';
import rateLimit from 'express-rate-limit';
import { registerUser, loginUser, loginAdmin, requireAuth, requireAdmin, isAdminClaims } from './auth.js';
import { allPlayers, datasetMeta, updatePlayer, createPlayer, deletePlayer, resetPlayers } from './players.js';
import { collection, storageKind } from './store.js';
import { TEAMS } from './teams.js';
import { SETS, assignSets, DEFAULT_SET_ORDER } from './auction/sets.js';
import { DEFAULT_CONFIG, RoomError, cleanConfig } from './auction/engine.js';
import { auctionWorkbook } from './exporter.js';
import { METHOD } from './analytics.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function buildRouter(manager) {
  const r = express.Router();
  const authLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Wait a few minutes and try again.' } });

  r.get('/health', (req, res) => res.json({ ok: true, storage: storageKind }));

  r.get('/meta', (req, res) =>
    res.json({
      teams: TEAMS,
      sets: SETS.map(({ id, number, name }) => ({ id, number, name })),
      defaultSetOrder: DEFAULT_SET_ORDER,
      defaults: DEFAULT_CONFIG,
      dataset: datasetMeta(),
      method: METHOD,
      storage: storageKind,
    }),
  );

  // ---- auth ----
  r.post('/auth/register', authLimiter, wrap(async (req, res) => res.json(await registerUser(req.body || {}))));
  r.post('/auth/login', authLimiter, wrap(async (req, res) => res.json(await loginUser(req.body || {}))));
  r.post('/auth/admin/login', authLimiter, wrap(async (req, res) => res.json(await loginAdmin(req.body || {}))));
  r.get('/auth/me', requireAuth, (req, res) => res.json({ user: { id: req.user.sub, name: req.user.name, username: req.user.username, role: req.user.role } }));

  // ---- players ----
  r.get('/players', requireAuth, wrap(async (req, res) => res.json({ players: [...(await allPlayers()).values()], dataset: datasetMeta() })));

  // ---- rooms (any logged-in user) ----
  r.get('/rooms/:code', requireAuth, wrap(async (req, res) => {
    const room = await manager.get(req.params.code);
    if (!room) return res.status(404).json({ error: 'No room with that code. Check the code and try again.' });
    res.json({ code: room.code, name: room.s.name, status: room.s.status });
  }));

  async function historyFor(req, res) {
    const room = await manager.get(req.params.code);
    const id = room?.s.historyId;
    if (!id) {
      res.status(404).json({ error: 'Results are ready once the auction is complete.' });
      return null;
    }
    const h = await collection('auctions').findOne({ _id: id });
    const allowed = isAdminClaims(req.user) || h.participants.some((p) => p.userId === req.user.sub);
    if (!allowed) {
      res.status(403).json({ error: 'Only people in this auction can see its results.' });
      return null;
    }
    return h;
  }

  r.get('/rooms/:code/results', requireAuth, wrap(async (req, res) => {
    const h = await historyFor(req, res);
    if (h) res.json({ history: h });
  }));

  r.get('/rooms/:code/export.xlsx', requireAuth, wrap(async (req, res) => {
    const h = await historyFor(req, res);
    if (h) sendWorkbook(res, h);
  }));

  // ---- admin ----
  const admin = express.Router();
  admin.use(requireAdmin);

  admin.get('/rooms', wrap(async (req, res) => res.json({ rooms: await manager.list() })));
  admin.post('/rooms', wrap(async (req, res) => {
    const room = await manager.create(req.body || {});
    res.json({ code: room.code });
  }));
  admin.delete('/rooms/:code', wrap(async (req, res) => {
    const ok = await manager.remove(req.params.code);
    if (!ok) return res.status(404).json({ error: 'Room not found.' });
    res.json({ ok: true });
  }));

  // Preview how many players land in each set for a given order.
  admin.post('/set-preview', wrap(async (req, res) => {
    const cfg = cleanConfig({ setOrder: req.body.setOrder, includedSets: req.body.includedSets });
    const order = cfg.setOrder.filter((id) => cfg.includedSets.includes(id));
    const players = [...(await allPlayers()).values()];
    const { assignment, counts } = assignSets(players, order);
    const bySet = {};
    for (const [pid, set] of Object.entries(assignment)) (bySet[set] ||= []).push(pid);
    res.json({ counts, bySet, excluded: players.length - Object.keys(assignment).length });
  }));

  admin.get('/history', wrap(async (req, res) => {
    const list = await collection('auctions').find({}, { sort: { completedAt: -1 } });
    res.json({
      auctions: list.map((h) => ({
        id: h._id,
        roomCode: h.roomCode,
        roomName: h.roomName,
        completedAt: h.completedAt,
        startedAt: h.startedAt,
        teams: h.teams.map((t) => t.code),
        sold: h.sold.length,
        unsold: h.unsold.length,
        totalBids: h.totalBids,
        winner: h.analysis?.teams?.[0]?.code || null,
        spent: h.analysis?.totals?.moneySpent || 0,
      })),
    });
  }));
  admin.get('/history/:id', wrap(async (req, res) => {
    const h = await collection('auctions').findOne({ _id: req.params.id });
    if (!h) return res.status(404).json({ error: 'Auction not found.' });
    res.json({ history: h });
  }));
  admin.get('/history/:id/export.xlsx', wrap(async (req, res) => {
    const h = await collection('auctions').findOne({ _id: req.params.id });
    if (!h) return res.status(404).json({ error: 'Auction not found.' });
    await sendWorkbook(res, h);
  }));

  admin.post('/players', wrap(async (req, res) => {
    const p = await createPlayer(req.body || {});
    await manager.refreshPlayers();
    res.json({ player: p });
  }));
  admin.put('/players/:id', wrap(async (req, res) => {
    const p = await updatePlayer(req.params.id, req.body || {});
    await manager.refreshPlayers();
    res.json({ player: p });
  }));
  admin.delete('/players/:id', wrap(async (req, res) => {
    const inUse = [...manager.rooms.values()].some((room) => room.s.status === 'live' && room.s.pool[req.params.id]);
    if (inUse) return res.status(409).json({ error: 'This player is in a live auction. Remove them after it ends.' });
    await deletePlayer(req.params.id);
    await manager.refreshPlayers();
    res.json({ ok: true });
  }));
  admin.post('/players/import', wrap(async (req, res) => {
    const list = Array.isArray(req.body?.players) ? req.body.players : [];
    if (!list.length) return res.status(400).json({ error: 'Send a JSON list of players.' });
    const players = await allPlayers();
    let created = 0;
    let updated = 0;
    for (const item of list.slice(0, 500)) {
      if (item.id && players.has(item.id)) {
        await updatePlayer(item.id, item);
        updated += 1;
      } else {
        await createPlayer(item);
        created += 1;
      }
    }
    await manager.refreshPlayers();
    res.json({ created, updated });
  }));
  admin.post('/players/reset', wrap(async (req, res) => {
    const live = [...manager.rooms.values()].some((room) => room.s.status === 'live');
    if (live) return res.status(409).json({ error: 'Finish or delete live auctions before resetting the player database.' });
    await resetPlayers();
    await manager.refreshPlayers();
    res.json({ ok: true });
  }));

  r.use('/admin', admin);

  // errors
  r.use((err, req, res, next) => {
    if (err instanceof RoomError) return res.status(400).json({ error: err.message });
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
  });
  return r;
}

async function sendWorkbook(res, h) {
  const buf = await auctionWorkbook(h);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="IPL-ARENA-${h.roomCode}-results.xlsx"`);
  res.send(Buffer.from(buf));
}
